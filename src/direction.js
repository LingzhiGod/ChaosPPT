import path from "node:path";
import {readFile,writeFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {imageSize} from "image-size";
import {safeFile} from "./project.js";

const escape=s=>String(s??"").replaceAll("&","&amp;").replaceAll("<","&lt;")
  .replaceAll(">","&gt;").replaceAll('"',"&quot;");
const hash=b=>createHash("sha256").update(b).digest("hex");

// Derive presenter cues from actual click groups. Never invent cue text.
export function presenterCues(manifest,plans,design) {
  const lines=["# 放映提示","","页内点击与翻页分开计算。时间是本步最后一个效果的计划结束时间。",""];
  for(const p of plans){
    const slide=manifest.slides.find(s=>s.id===p.slideId);
    const page=design?.pages.get(p.slideId);
    lines.push("## "+p.slideId+"  "+(slide?.title??""),
      "",p.steps+" 次页内点击"+(p.transition&&p.transition.effect!=="none"?" · "+p.transition.effect:""),"");
    if(slide?.notes) lines.push(slide.notes.split(/\r?\n/)[0],"");
    for(let i=0;i<=p.steps;i++){
      const batch=p.events.filter(e=>e.step===i);
      if(!batch.length) continue;
      const end=Math.max(...batch.map(e=>e.startMs+e.durationMs));
      const targets=batch.map(e=>page?.byId.get(e.controlId)?.text?.replace(/\s+/g," ")||e.controlId);
      lines.push("- "+(i?"点击 "+i:"自动")+" · "+end+" ms · "+batch.length+" 个对象 · "+
        [...new Set(batch.map(e=>e.effect))].join(" / ")+" · "+targets.slice(0,4).map(v=>v.slice(0,40)).join("、")+
        (targets.length>4?" 等":""));
    }
    lines.push("");
  }
  return lines.join("\n");
}

// This is a record of evidence, never a score or an export requirement.
export async function brief(root) {
  const fields=new Map(),concepts=[],pending=[];
  let source="";
  try {source=await readFile(await safeFile(root,"design-spec.md"),"utf8");}
  catch(e){if(e.code!=="ENOENT") throw e;}
  for(const line of source.split(/\r?\n/)){
    const m=/^\s*-\s*([^=]+?)\s*=\s*(.+?)\s*$/.exec(line);
    if(m&&m[2].trim()) fields.set(m[1].trim(),m[2].trim());
  }
  const mode=fields.get("模式");
  if(!["explore","create","beautify","redesign","reconstruct","adapt","fixed"].includes(mode)) pending.push("模式");
  if(!["live","static"].includes(fields.get("交付"))) pending.push("交付");
  for(const key of ["核心关系","保留依据","代表页","选择依据","独立复看"])
    if(!fields.has(key)) pending.push(key);
  if(fields.get("交付")==="live"&&!fields.has("动作与停顿")) pending.push("动作与停顿");
  if(mode==="explore"||mode==="create"||mode==="redesign"){
    if(!fields.has("构图差异")) pending.push("构图差异");
    for(const key of ["方案 A","方案 B"]) {
      const file=fields.get(key);
      if(!file||!/\.(png|webp|jpe?g)$/i.test(file)||file.split("/").some(p=>!p||p.startsWith(".")||p==="dist")) {
        pending.push(key);continue;
      }
      try{
        const bytes=await readFile(await safeFile(root,file));
        let type;
        try {type=imageSize(bytes).type;} catch { /* Keep an invalid draft out of the viewer. */ }
        if(!["png","jpg","webp"].includes(type)){
          pending.push(key+" 图片格式无效");continue;
        }
        const digest=hash(bytes);
        if(concepts.some(c=>c.digest===digest)) pending.push("两个方案文件内容相同");
        concepts.push({key,file,bytes,digest});
      }catch(e){
        if(e.code!=="ENOENT") throw e;
        pending.push(key+" 文件缺失");
      }
    }
  }
  return {fields,concepts,pending,digest:hash(JSON.stringify([source,concepts.map(c=>c.digest)]))};
}

export async function directionBoard(temp,project,images,report,summary,plan) {
  const {fields,concepts,pending}=plan;
  const ids=images.map(i=>i.id),sample=(fields.get("代表页")||"").split(/[,，\s]+/).filter(Boolean);
  for(const id of sample) if(!ids.includes(id)) pending.push("代表页未渲染 "+id);
  const pairs=report.comparisons??[],refs=pairs.filter(c=>c.reference);
  const referenced=[...new Set(refs.map(c=>c.id))];
  const matched=[...new Set(pairs.filter(c=>c.objects.length).map(c=>c.id))];
  const coverage={pages:images.length,referencePages:referenced.length,referenceFrames:refs.length,
    objectPages:matched.length,uncompared:ids.filter(id=>!referenced.includes(id)&&!matched.includes(id))};
  if(["beautify","redesign","reconstruct","adapt"].includes(fields.get("模式"))) for(const id of sample)
    if(!referenced.includes(id)&&!matched.includes(id)) pending.push("代表页缺少原稿或预期对象 "+id);
  const reserve=Number(fields.get("字幕预留")??0);
  if(!(reserve>=0&&reserve<project.manifest.size.height)) pending.push("字幕预留超出画布范围");
  else if(reserve) for(const s of report.slides) {
    const bottom=project.manifest.size.height-reserve;
    const items=s.review?.textBoxes?.filter(t=>t.bottom>bottom)??[];
    if(items.length) summary.review.push({code:"SUBTITLE_AREA",slides:[s.slideId],bottom,items});
  }
  summary.direction={status:pending.length?"pending":"recorded",pending,coverage,viewer:"art-review.html"};
  if(!refs.length) summary.review.push({code:"NO_REFERENCE_IMAGE",slides:ids});
  const reviewIds=new Set(summary.review.flatMap(h=>h.slides||[]));
  const theme=summary.theme;
  const switches=new Set(theme?.changes.filter(c=>!c.allowed).map(c=>c.to));
  const strip=report.slides.map(s=>{
    const bg=s.review?.background;
    const color=/^[0-9a-f]{6}$/i.test(bg)?"#"+bg:"transparent";
    const label=escape(s.slideId);
    return '<a href="#page-'+label+'"><span style="display:block;height:24px;border:1px solid #aaa;background:'+color+
      '"></span>'+label+(switches.has(s.slideId)?" ↕":"")+'</a>';
  }).join("");
  summary.direction.recheck=ids.filter(id=>reviewIds.has(id));
  summary.direction.completeDeck=!summary.partial;
  const figure=(file,label)=>'<figure><figcaption>'+escape(label)+'</figcaption><a href="'+escape(file)+
    '"><img loading="lazy" src="'+escape(file)+'"></a></figure>';
  const drafts=[];
  for(const [i,c] of concepts.entries()){
    const file="concept-"+i+path.extname(c.file).toLowerCase();
    await writeFile(path.join(temp,file),c.bytes);
    drafts.push(figure(file,c.key));
  }
  const blocks=[];
  for(const {id,file} of images){
    const refFiles=refs.filter(c=>c.id===id);
    const hints=summary.review.filter(h=>h.slides?.includes(id)).map(h=>h.code);
    const scan=report.slides.find(s=>s.slideId===id)?.review?.visual;
    blocks.push('<section id="page-'+escape(id)+'"><h2>'+escape(id)+(sample.includes(id)?" · 代表页":"")+
      '</h2><div class="row">'+figure(file,"静态全貌")+figure("no-text-"+id+".png","隐藏文字")+'</div>'+
      refFiles.map(c=>{
        const end=c.step==="static"?id:id+"-step"+c.step;
        const slide=project.design.pages.get(id).slide;
        const src=c.step==="static"?slide.ref:slide.frames.find(f=>f.step===c.step).file;
        const ext=path.extname(src).toLowerCase().replace(/^\.jpg$/,".jpeg");
        return '<div class="row">'+figure("ref-"+end+ext,"参考 · "+c.step)+
          figure(c.step==="static"?file:"state-"+end+".png","实渲 · "+c.step)+'</div>';
      }).join("")+'<p>'+(refFiles.length?"有参考图":"未做图片对照")+
      (matched.includes(id)?" · 已核对标注对象":" · 未标注关键对象")+
      (scan?.composition?"":" · 大对象构图样本不足")+'</p><small>'+escape([...new Set(hints)].join(" · "))+'</small></section>');
  }
  const html='<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
    '<title>视觉复看</title><style>body{font:16px/1.65 system-ui;color:#203138;background:#f7f7f3;max-width:1480px;margin:auto;padding:3vw}section{border-top:1px solid #bbb;padding:1em 0;margin-top:1em}.row{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(420px,100%),1fr));gap:16px}figure{margin:0}img{width:100%;display:block}small{overflow-wrap:anywhere;color:#80531e}details{margin:20px 0}</style>'+
    '<h1>先看画面，再核对设计意图</h1><p>主体在哪里？隐藏文字后还有哪些关系？动作改变了什么？</p>'+
    '<p>共 '+ids.length+' 页，图片对照 '+referenced.length+' 页，对象核对 '+matched.length+' 页。'+
    (pending.length?"待补充 · "+escape(pending.join("、")):"材料已登记，仍需看图判断。")+'</p>'+
    '<h2>整稿节奏</h2><p>'+(theme?'相邻背景可比较 '+theme.measured+' 对，主题或亮度切换 '+theme.switches+
      ' 次。↕ 标出未声明的切换。':'当前为局部预览，完整渲染后再看跨页节奏。')+'</p>'+
    '<nav style="display:grid;grid-template-columns:repeat(auto-fit,minmax(60px,1fr));gap:6px">'+strip+'</nav>'+
    '<p>待复看 · '+escape(summary.direction.recheck.join("、")||"暂无程序提示")+'</p>'+
    '<div class="row">'+drafts.join("")+'</div><details><summary>看完后展开设计记录</summary>'+
    [...fields].map(([k,v])=>'<p>'+escape(k)+' · '+escape(v)+'</p>').join("")+'</details>'+blocks.join("")+'</html>';
  await writeFile(path.join(temp,"art-review.html"),html);
}
