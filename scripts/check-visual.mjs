// A self-contained reconstruction, shared resources and editable round trip.
import assert from "node:assert/strict";
import {mkdtemp,readFile,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {unzipSync,strFromU8} from "fflate";
import {compileDesign} from "../src/design/compile.js";
import {buildProject} from "../src/renderer.js";
import {verifyProject} from "../src/verify.js";
import {study} from "../src/study.js";
import {composition,visualAdvice} from "../src/visual-review.js";

const source=`deck "Review" 800 450 #FFFFFF
asset tile low.png hd=paper.png
theme accent=#445566 selected=tile-hd
style base size=28 color=$accent
style title extends=base weight=700
record entry title="Layers" image=$selected
component seal 45 45 tone=$accent
shape dot 0 0 45 45 radius=22 fill=$tone
component card 260 auto slot=seal title="Title" image=tile tone=$accent
variant hot tone=#008877
image photo 0 0 160 160 asset=$image
use mark $slot 180 50 45 45 tone=$tone
text label 0 170 auto auto "{{title}}" role=title
animate label fade-in trigger=on-click
page first ref=ref.png fidelity=faithful
expect a-photo 60 50 160 160 asset=tile-hd
expect absent 400 50 100 100
frame ref.png step=0
expect a-label 60 220 100 40 step=1
use a card 60 50 auto auto bind=entry variant=hot
shape leaf 440 80 190 190 gradient=60,#004488,#440077 curve="M0 100 Q0 0 100 0 C95 50 70 100 0 100 Z"
shape edge 440 300 200 80 fill=#DD7744 corners=16,8,18,2 opacity=0.7
page surfaces
expect texture 400 20 145 130 plane=foreground
shape texture 30 20 145 130 texture=tile-hd blend=multiply mask=tile-hd plane=background fill=#D59155 bevel=6
image stamp 245 20 150 130 asset=low.png clip=ellipse region=0,0,0.5,0.5
image stretch 450 20 240 130 asset=low.png slice=1,1,1,1
shape box 40 230 180 130 fill=#DD4422 shadow=2,3,9,#112233,0.7 stroke=4,#550000
shape disc 300 230 140 140 radius=70 fill=#1177CC glow=8,#4400FF,0.6 innerShadow=4,5,10,#334455,0.8
shape flag 550 230 150 130 fill=#228844 polygon=0,5|90,40|0,100
page spatial
group g 50 50 500 80 flow=row weights=1,2 gap=20
shape x fill=$accent
shape y fill=#111111
end
shape tag 0 0 50 50 near=g side=right gap=10 offset=5,0 fill=#AA6655`;
const compile=s=>compileDesign(s,"design.dsl");
const legacy=compile("page test\ngraph g 100 100 610 350 nodes=A,B edges=A-B stroke=#559911");
assert(legacy.pages.get("test").nodes.some(n=>n.fill==="#559911"));
const fit=compile("component c auto auto\nshape dot 0 0 50 50 fill=#444\npage test\nuse a c 100 100 80 80");
assert.deepEqual(fit.pages.get("test").byId.get("a-dot").box,[100,100,80,80]);
const {deck,pages}=compile(source);
const normalized=compileDesign(JSON.stringify(deck),"design.json");
for (const [id,p] of pages) assert.equal(p.html,normalized.pages.get(id).html);
const get=id=>pages.get("first").byId.get(id);
assert.equal(get("a-mark-dot").fill,"#008877");
assert.equal(get("a-label").text,"Layers");
assert.equal(get("a-label").weight,700);
assert.equal(get("a-photo").file,"paper.png");
assert.deepEqual(pages.get("spatial").byId.get("tag").box,[565,65,50,50]);
assert.deepEqual(pages.get("spatial").byId.get("y").box,[230,50,320,80]);
for(const [from,to,pattern] of [
  ["hd=paper.png","hd=paper.png\nasset tile-hd extra.png",/Duplicate asset/],
  ["mask=tile-hd","mask=ref.png",/reference/],
  ["Q0 0","Q0 110",/percentages/],
  ["variant=hot","variant=missing",/Unknown variant/],
  ["slot=seal","slot=card",/Recursive/],
  ["extends=base","extends=title",/base style/],
  ["near=g","near=tag",/Circular/],
]) assert.throws(()=>compile(source.replace(from,to)),pattern);
for(const flow of ["wrap","stack","distribute","orbit","radial","perspective","along track=20,20|120,20|120,120"]) {
  const p=compile("page test\ngroup g 0 0 200 200 flow="+flow+
    "\nshape a 0 0 40 40 fill=#024\nshape b 0 0 40 40 fill=#456\nend").pages.get("test");
  const b=p.byId.get("b").box;
  assert(b.every(Number.isFinite));
  if(flow.startsWith("along")) assert.deepEqual(b,[100,100,40,40]);
}
const words=Array.from({length:8},(_,i)=>({type:"richtext",text:"x".repeat(40),
  bounds:{x:i*2,y:i*4,width:300,height:80},style:{fontSize:22}}));
const visual=composition({size:{width:800,height:450},nodes:words,groups:words});
const advice=visualAdvice(Array.from({length:5},(_,i)=>({id:"p"+i,visual})),false);
for(const code of ["LOW_VISUAL_HIERARCHY","TEXT_HEAVY","VISUAL_IMBALANCE","WEAK_VISUAL_FOCUS",
  "REPEATED_COMPOSITION","REPEATED_COMPONENT_PATTERN","LOW_LAYOUT_VARIETY"])
  assert(advice.some(a=>a.code===code),code);
assert(composition({size:{width:800,height:450},nodes:[words[0],{role:"decoration",type:"shape",
  bounds:{x:10,y:10,width:600,height:300}}]}).hints.some(a=>a.code==="DECORATION_OVERUSE"));

const root=await mkdtemp(path.join(tmpdir(),"chaos-visual-"));
const file=f=>path.join(root,f);
const json=async f=>JSON.parse(await readFile(file(f),"utf8"));
const pixel=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=","base64");
try {
  await writeFile(file("design.dsl"),source);
  for(const name of ["paper.png","ref.png","low.png"]) await writeFile(file(name),pixel);
  const brief=["- 模式 = redesign","- 交付 = live","- 代表页 = first","- 方案 A = ref.png","- 方案 B = low.png"].join("\n");
  await writeFile(file("design-spec.md"),brief);
  const boards=await buildProject(root,{boards:true,scale:1});
  assert(boards.ok);
  const review=await json(".chaosppt-preview/summary.json");
  assert.equal(review.direction.coverage.referencePages,1);
  assert.equal(review.direction.completeDeck,true);
  assert.match(await readFile(file(".chaosppt-preview/art-review.html"),"utf8"),/整稿节奏/);
  assert(review.direction.pending.includes("两个方案文件内容相同"));
  const html=await readFile(file(".chaosppt-preview/art-review.html"),"utf8");
  assert.match(html,/隐藏文字/);
  for(const [,src] of html.matchAll(/<img [^>]*src="([^"]+)"/g))
    assert((await readFile(file(".chaosppt-preview/"+src))).length>0,src);
  assert.match(await readFile(file(".chaosppt-preview/cues.md"),"utf8"),/点击 1/);
  await writeFile(file("design-spec.md"),brief+"\n- 选择依据 = revised");
  await assert.rejects(verifyProject(root,{preview:true}),/visual brief/);
  const comparison=await json(".chaosppt-preview/comparisons.json");
  assert.deepEqual(comparison.map(c=>c.step),["static",0,1,"static"]);
  assert(!comparison[1].layers.some(l=>l.id==="a-label"));
  assert(comparison[2].objects[0].actual);
  for(const code of ["REFERENCE_ASSET_LOSS","REFERENCE_STRUCTURE_LOSS","STYLE_DRIFT"])
    assert(comparison.some(c=>c.hints.some(h=>h.code===code)),code);
  const result=await buildProject(root,{formats:["pptx","html"],summary:true,scale:1});
  assert.equal(result.delivery.boards,"stale-or-invalid");
  assert.equal(result.pptxMode,"editable");
  assert.equal(result.editability.text,1);
  assert.equal(result.visualEffects.localImages.length,3);
  assert.equal(result.visualEffects.native,5);
  assert((await verifyProject(root)).ok);
  const zip=unzipSync(await readFile(file("dist/deck.pptx")));
  const xml=[1,2].map(i=>strFromU8(zip["ppt/slides/slide"+i+".xml"])).join("");
  for(const tag of ["gradFill","outerShdw","innerShdw","glow","custGeom","quadBezTo","cubicBezTo","alpha"])
    assert(xml.includes("<a:"+tag),tag);
  assert.match(xml,/<a:innerShdw [^>]*dir="1[1-6]\d{6}"/);
  assert.equal(result.visualEffects.approximations.length,3);
  const out=file("inspection");
  const report=await study(file("dist/deck.pptx"),out);
  assert.equal(report.pages,3);
  assert(report.assets>0);
  assert((await json("inspection/study.json")).slides[0].objects.some(o=>o.text==="Layers"));
  await assert.rejects(study(file("dist/deck.pptx"),out),/EEXIST/);
  const render=()=>buildProject(root,{incremental:true,scale:1});
  await render();
  await writeFile(file("paper.png"),Buffer.concat([pixel,Buffer.from("revision")]));
  assert.equal((await render()).reused,1);
  console.log("Visual systems, reference comparison and editable reconstruction passed");
} finally {
  await rm(root,{recursive:true,force:true});
}
