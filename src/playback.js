import path from "node:path";
import { mkdtemp, open, rm, writeFile } from "node:fs/promises";
import { chromium } from "playwright";
import { browserOptions } from "./browser.js";
import { loadProject } from "./project.js";
import { projectFingerprint, startServer } from "./server.js";
import { publish } from "./renderer.js";
import { contactSheets, writePreviewIndex } from "./preview.js";
import { auditMotion } from "./design/audit.js";
import { validateMotionDeck } from "./motion/resolve.js";

// Runs in the player. Inspect painted text ranges, not entire authored frames.
// Distinct pages may occupy the same space during an ordinary fade, so only
// flag shared-object transitions. All findings are advisory.
function morphRisks() {
  const holder = document.querySelector("#holder");
  const area = holder.getBoundingClientRect();
  const items = [];
  const idOf = e => e.dataset.pptxId || e.dataset.pptxGroup;
  function add(e, side, dx, dy, moving = false, clone = null) {
    if (e.ownerDocument.defaultView.getComputedStyle(e).visibility !== "visible") return;
    const text = e.dataset.pptx === "text";
    if (!text && !moving) return;
    const bounds = e.getBoundingClientRect();
    if (!text && bounds.width*bounds.height > .4*area.width*area.height) return;
    const range = e.ownerDocument.createRange();
    if (text) range.selectNodeContents(e);
    for (const r of text ? range.getClientRects() : [bounds]) {
      if (!r.width || !r.height) continue;
      items.push({side, clone, id:idOf(e), value:text ? e.innerText : null,
        x:r.left+dx, y:r.top+dy, w:r.width, h:r.height});
    }
  }
  for (const [side, frame] of [...holder.querySelectorAll("iframe")].entries()) {
    const rect = frame.getBoundingClientRect();
    for (const e of frame.contentDocument.querySelectorAll('[data-pptx="text"]'))
      add(e,side,rect.left,rect.top);
  }
  for (const clone of holder.querySelectorAll("[data-shared-key]")) {
    const target = clone.matches("[data-pptx]") ? clone : clone.querySelector("[data-pptx]");
    if (!target) continue;
    const moving = clone.getAnimations().some(a=>{
      const keys = a.effect.getKeyframes();
      return ["left","top","width","height","rotate","transform"].some(k=>keys[0][k]!==keys.at(-1)[k]);
    });
    add(target,"shared",0,0,moving,clone);
  }
  const hits = new Map();
  for (const [i,a] of items.entries()) {
    for (let j=i+1;j<items.length;j++) {
      const b = items[j];
      if (a.side===b.side && (a.side!=="shared" || a.id===b.id)) continue;
      if (a.value===b.value || (!a.value && !b.value)) continue;
      if (a.clone && b.clone && (!a.value || !b.value)) {
        // A label painted on top of a moving plate is not occluded by it.
        // Keep checking foreground shapes crossing text, even inside a group.
        const [label, plate] = a.value ? [a,b] : [b,a];
        const behind = plate.clone.compareDocumentPosition(label.clone) & Node.DOCUMENT_POSITION_FOLLOWING;
        const covered = items.some(p=>p.clone && !p.value &&
          p.x <= label.x && p.y <= label.y && p.x+p.w >= label.x+label.w &&
          p.y+p.h >= label.y+label.h &&
          (p.clone.compareDocumentPosition(label.clone) & Node.DOCUMENT_POSITION_FOLLOWING) &&
          (p === plate || plate.clone.compareDocumentPosition(p.clone) & Node.DOCUMENT_POSITION_FOLLOWING) &&
          p.clone.getAnimations().some(a=>{
            const frames = a.effect.getKeyframes();
            const labelFrames = label.clone.getAnimations()[0]?.effect.getKeyframes();
            if (!labelFrames) return false;
            const delta=(list,k)=>parseFloat(list.at(-1)[k])-parseFloat(list[0][k]);
            return ["left","top"].every(k=>Math.abs(delta(frames,k)-delta(labelFrames,k))<2);
          }));
        if (behind && (plate.clone.dataset.sharedKey === label.clone.dataset.sharedKey || covered))
          continue;
      }
      const width = Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x);
      const height = Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y);
      if (width<=2 || height<=2 || width*height < .15*Math.min(a.w*a.h,b.w*b.h)) continue;
      const code = a.value && b.value ? "MORPH_TEXT_OVERLAP" : "MORPH_PATH_OVER_TEXT";
      hits.set([code,a.id,b.id].join("/"),{code,objects:[a.id,b.id]});
    }
  }
  return [...hits.values()];
}

async function play(browser, server, project, temp) {
  const {manifest,design} = project;
  const {width,height} = manifest.size;
  const context = await browser.newContext({
    viewport:{width:width+64,height:height+190}, locale:"zh-CN", timezoneId:"UTC",
    reducedMotion:"no-preference", serviceWorkers:"block", acceptDownloads:false,
  });
  if (!manifest.render.allowRemote) {
    await context.route("**/*",route=>{
      const url=route.request().url();
      return url.startsWith(server.url+"/") || /^(data|blob):/.test(url)
        ? route.continue() : route.abort();
    });
    await context.routeWebSocket(/.*/,ws=>ws.close());
  }
  const page=await context.newPage();
  const frames=[], plans=[], issues=[], review=[];
  let current, clip;
  page.setDefaultTimeout(manifest.render.timeoutMs);
  page.on("pageerror",err=>issues.push({slide:current?.id,message:err.message}));
  async function capture(label, risks=[]) {
    const file="frame-"+String(frames.length+1).padStart(4,"0")+".png";
    await page.screenshot({path:path.join(temp,file),clip});
    for (const risk of risks) review.push({...risk,slide:current.id,label,file});
    const hints = [...new Set(risks.map(r=>r.code))];
    frames.push({id:current.id,label,file,hints});
  }
  await page.exposeBinding("__chaospptSample",async ({frame},percent)=>{
    if (frame!==page.mainFrame() || !clip || ![25,50,75].includes(percent)) return;
    const effect=current.transition?.effect;
    await capture(effect+" "+percent+"%",effect==="morph" ? await page.evaluate(morphRisks) : []);
  });
  await page.goto(server.url);
  await page.click("#present");
  for (const [i,slide] of manifest.slides.entries()) {
    current=slide;
    if (i) await page.click("#next");
    await page.waitForFunction(id=>
      document.querySelector("#error").innerText ||
      (location.hash==="#"+id && !document.querySelector("#next").disabled),
      slide.id,{timeout:manifest.render.timeoutMs+30000});
    const error=await page.locator("#error").innerText();
    if (error) throw Error(slide.id+" · "+error);
    if (!clip) clip=await page.locator("#holder").boundingBox();
    const frame=page.frames().find(f=>f.url()===server.url+"/slide/"+slide.id);
    if (!frame) throw Error("Missing playback frame: "+slide.id);
    const plan=await frame.evaluate(()=>window.ChaosPPT.motion.getPlan());
    if (design) auditMotion(design.pages.get(slide.id),plan);
    plans.push(plan);
    for (let step=0;step<=plan.steps;step++) {
      if (step) await page.click("#next");
      const duration=Math.max(0,...plan.events.filter(e=>e.step===step).map(e=>e.startMs+e.durationMs));
      await frame.waitForFunction(n=>{
        const state=window.ChaosPPT.motion.state();
        return state.step===n && !state.busy;
      },step,{timeout:duration+manifest.render.timeoutMs});
      const visible=await frame.evaluate(async ()=>{
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        const controls=document.querySelectorAll("[data-pptx],[data-pptx-group]");
        return Object.fromEntries([...controls].map(e=>{
          const style=getComputedStyle(e);
          return [e.dataset.pptxId || e.dataset.pptxGroup,
            style.visibility==="visible" && style.display!=="none" && Number(style.opacity)>0];
        }));
      });
      const expected=new Map();
      for (const e of plan.events) {
        if (!expected.has(e.controlId)) expected.set(e.controlId,e.effect.endsWith("-out"));
        if (e.step<=step) expected.set(e.controlId,e.effect.endsWith("-in"));
      }
      for (const [id,value] of expected) if (visible[id]!==value)
        issues.push({slide:slide.id,step,id,code:"PLAYBACK_VISIBILITY",expected:value,actual:visible[id]});
      await capture(step ? "点击 "+step : "入场完成");
    }
  }
  validateMotionDeck(plans);
  await context.close();
  const overview=await contactSheets(browser,temp,frames,manifest,"playback");
  const grouped = new Map();
  for (const {slide,code,file,objects} of review) {
    const key = slide+"/"+code;
    if (!grouped.has(key)) grouped.set(key,{slide,code,firstPair:objects,files:[]});
    const group = grouped.get(key);
    if (!group.files.includes(file)) group.files.push(file);
  }
  const summary={
    ok:!issues.length,pages:plans.length,clicks:plans.reduce((n,p)=>n+p.steps,0),
    effects:plans.reduce((n,p)=>n+p.events.length,0),frames:frames.length,overview,
    viewer:"index.html",issues,review:[...grouped.values()],
  };
  await writePreviewIndex(temp,manifest,frames,summary);
  await writeFile(path.join(temp,"playback.json"),JSON.stringify({...summary,frames,review},null,2));
  return summary;
}

export async function checkPlayback(directory) {
  const project=await loadProject(directory);
  const {root}=project;
  const target=".chaosppt-playback";
  const lockPath=path.join(root,target+".lock");
  const lock=await open(lockPath,"wx");
  let temp,server,browser;
  try {
    const initial=await projectFingerprint(root,undefined,{project});
    temp=await mkdtemp(path.join(root,".chaosppt-playback-"));
    server=await startServer(root);
    browser=await chromium.launch(browserOptions(chromium));
    const result=await play(browser,server,project,temp);
    if (await projectFingerprint(root)!==initial) throw Error("Source changed during playback");
    await writeFile(path.join(temp,".chaosppt-output"),"ChaosPPT playback review\n");
    await publish(root,temp,target);
    temp=null;
    return {...result,output:path.join(root,target)};
  } finally {
    await Promise.allSettled([browser?.close(),server?.close()]);
    await lock.close();
    await rm(lockPath,{force:true});
    if (temp) await rm(temp,{recursive:true,force:true});
  }
}
