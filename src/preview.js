import path from "node:path";
import {compareFrame} from "./visual-review.js";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { engineRoot, safeFile } from "./project.js";

const hash = bytes => createHash("sha256").update(bytes).digest("hex");

// HTML may depend on any project resource. Generated pages have explicit assets.
export async function previewCache(project, files, temp, scale) {
  const { root, manifest } = project;
  const pages = new Set(manifest.slides.map(s => s.file));
  const resources=page=>[...new Set(page.nodes.flatMap(n=>[n.file,...(n.resources??[])].filter(Boolean)))];
  const assets = new Set();
  if (project.design) for (const page of project.design.pages.values())
    for (const file of resources(page)) assets.add(file);
  if ([...assets].some(name => !files.has(name))) assets.clear();
  const shared = [...files].filter(([file]) => !pages.has(file) && !assets.has(file));
  const engine = await Promise.all([
    "assets/runtime.css", "src/browser-runtime.js", "src/renderer.js", "src/server.js",
    "src/preview.js", "src/review.js", "src/diagnostics.js", "src/editable/controls.js",
    "src/motion/contract.js", "src/motion/browser.js", "src/project.js",
    "src/design/compile.js", "src/design/schema.js", "src/design/dsl.js", "src/design/audit.js",
    "src/visual-review.js","src/theme-review.js","src/design/arrange.js", "src/design/templates.js", "src/design/paint.js", "src/design/repeat.js", "src/design/geometry.js",
  ].map(async f => hash(await readFile(path.join(engineRoot, f)))));
  const common = hash(JSON.stringify([shared, manifest, engine, scale]));
  const prior = new Map();
  try {
    const load = async f => readFile(await safeFile(root, ".chaosppt-preview/" + f));
    const build = JSON.parse(await load("build.json"));
    if (build.ok && build.previewCache === common) {
      const data = await load("report.json");
      if (hash(data) === build.reportHash) {
        const reports = JSON.parse(data).slides;
        for (const image of build.slides) {
          const report = reports.find(s => s.slideId === image.id);
          if (report?.cacheKey) prior.set(image.id, { image, report });
        }
      }
    }
  } catch { /* A missing or unreadable cache is a cold build. */ }
  function key(slide, browser) {
    const page = project.design?.pages.get(slide.id);
    const inputs = page && resources(page).map(file=>[file,files.get(file)]);
    return hash(JSON.stringify([common, browser.version(), page ? [page.html,page.slide,inputs] : files.get(slide.file),
      slide.master && files.get(manifest.masters[slide.master])]));
  }
  return {
    common, pages, key, reused: new Set(),
    async reuse(slide, browser, name) {
      const hit = prior.get(slide.id);
      if (!hit || hit.image.file !== name || hit.report.cacheKey !== key(slide, browser))
        return null;
      const png = await safeFile(root, ".chaosppt-preview/" + name)
        .then(file => readFile(file)).catch(() => null);
      if (!png || hash(png) !== hit.image.sha256) return null;
      await writeFile(path.join(temp, name), png);
      this.reused.add(slide.id);
      return hit;
    },
  };
}

// Serialized into Chromium. Recompute dynamic pages on every preview.
export function staticPage() {
  if (document.querySelector("iframe,object,embed,canvas,video,audio")) return false;
  for (const script of document.scripts) {
    if (script.src.startsWith(location.origin + "/__engine/")) continue;
    if (!script.src && script.textContent.startsWith("window.__CHAOSPPT_CONFIG__=")) continue;
    return false;
  }
  return ![...document.querySelectorAll("*")].some(e =>
    e.getAttributeNames().some(k => k.startsWith("on")));
}

export async function writePreviewIndex(temp, manifest, images, summary) {
  const template = await readFile(path.join(engineRoot, "assets/review.html"), "utf8");
  // Reference coverage applies to the deck, not to the page filter.
  const entries = [...summary.issues, ...summary.review].filter(e=>e.code!=="NO_REFERENCE_IMAGE");
  const pages = images.map(({ id, file, label:frame, hints:frameHints }) => {
    const i = manifest.slides.findIndex(s => s.id === id);
    const title = manifest.slides[i].title;
    const label = [i + 1, title, id, frame].filter(Boolean).join(" · ");
    const hints = new Set(frameHints ?? entries.filter(e => e.slides.includes(id)).map(e => e.code));
    return { file, label, hints: [...hints] };
  });
  const data = JSON.stringify({ title: manifest.title, pages, boards: !!summary.direction, playback: !!summary.frames }).replaceAll("<", "\\u003c");
  await writeFile(path.join(temp, "index.html"), template.replace("__REVIEW_DATA__", () => data));
}

// Draw from the actual preview PNGs in a blank context. No second slide visit,
// external image tooling or author scripts. Bound sheet size for large decks.
export async function contactSheets(browser, temp, images, manifest, prefix = "overview") {
  if (!images.length || (images.length < 2 && prefix === "overview")) return [];
  const page = await browser.newPage();
  const sheets = [];
  const { width, height } = manifest.size;
  const w = Math.min(360, Math.round(300 * width / height));
  const h = Math.round(w * height / width);
  const cols = ["compare","structure"].includes(prefix) ? 2 : Math.min(4, Math.ceil(Math.sqrt(images.length)));
  try {
    for (let i = 0; i < images.length; i += 24) {
      const batch = images.slice(i, i + 24);
      await page.evaluate(({ width, height }) => {
        const canvas = document.createElement("canvas");
        document.body.replaceChildren(canvas);
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#17191e";
        ctx.fillRect(0, 0, width, height);
      }, { width: (w + 16) * cols + 16, height: (h + 44) * Math.ceil(batch.length / cols) + 16 });
      for (const [j, image] of batch.entries()) {
        const data = (await readFile(path.join(temp, image.file))).toString("base64");
        const number = manifest.slides.findIndex(s => s.id === image.id) + 1;
        await page.evaluate(async ({ data, label, x, y, w, h, mime }) => {
          const img = new Image();
          img.src = "data:image/" + mime + ";base64," + data;
          await img.decode();
          const ctx = document.querySelector("canvas").getContext("2d");
          ctx.imageSmoothingQuality = "high";
          const ratio = Math.min(w/img.width,h/img.height);
          const iw = img.width*ratio, ih = img.height*ratio;
          ctx.drawImage(img, x+(w-iw)/2, y+(h-ih)/2, iw, ih);
          ctx.fillStyle = "#e0e4ef";
          ctx.font = "14px system-ui";
          ctx.fillText(label, x, y + h + 21, w);
        }, { data, label: [number,image.id,image.label].filter(Boolean).join("   "), w, h,
          mime:image.mime || "png",
          x: 16 + (j % cols) * (w + 16), y: 16 + Math.floor(j / cols) * (h + 44) });
      }
      const file = prefix + "-" + (sheets.length + 1) + ".png";
      const encoded = await page.evaluate(() => document.querySelector("canvas").toDataURL().split(",")[1]);
      await writeFile(path.join(temp, file), Buffer.from(encoded, "base64"));
      sheets.push(file);
    }
    return sheets;
  } finally {
    await page.close();
  }
}

export async function captureBoard(page, temp, project, image, options, boards) {
  const file = "no-text-" + image.id + ".png";
  const mask = await page.addStyleTag({ content:
    '[data-pptx="text"],[data-pptx="text"] *,[data-design-kind="artwork"]{visibility:hidden!important}' });
  try {
    await writeFile(path.join(temp,file), await page.screenshot(options));
    boards.layout.push({ id:image.id, file });
  } finally {
    await mask.evaluate(node => node.remove());
  }
  const design=project.design?.pages.get(image.id);
  if(!design) return [];
  const slide=design.slide,results=[];
  const stages=slide.ref||slide.expect?.some(e=>e.step==null)?[{file:slide.ref}]:[];
  const steps=new Set();
  for(const stage of slide.frames??[]){
    if(steps.has(stage.step)) throw Error("Repeated reference step "+stage.step);
    steps.add(stage.step);
    stages.push(stage);
  }
  for (const {step} of slide.expect??[]) if(step!=null&&!steps.has(step)) {
    steps.add(step);
    stages.push({step});
  }
  for(const stage of stages) {
    const {file:ref,step}=stage;
    const label=step==null?"":" · "+step;
    const suffix=image.id+(step==null?"":"-step"+step);
    const actual=step==null?image.file:"state-"+suffix+".png";
    const layout=step==null?file:"layout-"+suffix+".png";
    let visible;
    if(step!=null) {
      try {
        visible=await page.evaluate(async step=>{
          const m=window.ChaosPPT.motion;
          await m.initialize({autoplay:false});
          if(step>m.state().steps) throw Error("No reference step "+step);
          m.start();m.finishStep();
          for(let i=0;i<step;i++){m.next();m.finishStep();}
          return [...document.querySelectorAll("[data-pptx-id],[data-pptx-group]")].filter(e=>
            getComputedStyle(e).visibility==="visible").map(e=>e.dataset.pptxId||e.dataset.pptxGroup);
        },step);
        await writeFile(path.join(temp,actual),await page.screenshot(options));
        const style=await page.addStyleTag({content:'[data-pptx="text"],[data-pptx="text"] *,[data-design-kind="artwork"]{visibility:hidden!important}'});
        try{await writeFile(path.join(temp,layout),await page.screenshot(options));}
        finally{await style.evaluate(e=>e.remove());}
      } finally {await page.evaluate(()=>window.ChaosPPT.motion.canonical());}
    }
    const mime=ref&&path.extname(ref).slice(1).toLowerCase().replace(/^jpg$/,"jpeg");
    const actualBytes=await readFile(path.join(temp,actual));
    let bytes;
    if(ref) {
      if(!["png","jpeg","webp"].includes(mime)) throw Error("Use a local PNG, JPEG or WebP design reference");
      const copy="ref-"+suffix+"."+mime;
      bytes=await readFile(await safeFile(project.root,ref));
      await writeFile(path.join(temp,copy),bytes);
      const left={id:image.id,file:copy,mime,label:"参考图"+label};
      boards.compare.push(left,{id:image.id,file:actual,label:"实渲"+label});
      boards.structure.push(left,{id:image.id,file:layout,label:"隐藏文字"+label});
    }
    results.push(await compareFrame(page,design,project,step,visible,bytes,mime,actualBytes));
  }
  return results;

}
