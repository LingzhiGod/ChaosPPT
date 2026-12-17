import assert from "node:assert/strict";
import { compileDesign } from "../src/design/compile.js";
import { compileTimeline } from "../src/motion/contract.js";
import { buildProject } from "../src/renderer.js";
import { verifyProject } from "../src/verify.js";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const source=`deck "21 块骨牌" 1600 900 #F6F2E6
style zh size=62 color=#151D2A weight=700
component tile 100 100
shape leg 0 0 46 100 fill=#254AE0
shape arm 46 54 54 46 fill=#254AE0
text label 0 54 46 46 "{{index}}" color=#FFFFFF size=22 align=center valign=center
page count "骨牌总数"
text title 100 60 1280 100 "每块三格，正好 21 块" role=title style=zh
grid pieces 100 240 1400 580 rows=3 cols=7 gap=30 component=tile
animate pieces-* fade-in trigger=on-click durationMs=240 staggerMs=60
page board "棋盘"
transition fade 300
grid cells 120 100 680 680 rows=8 cols=8 gap=4 skip=10 fill=#DFDED2 radius=6
use hero tile 940 300 240 240
text title 920 80 620 120 "少了一格" role=title style=zh
animate cells-1,cells-9,cells-11 reveal-in direction=up trigger=after-previous durationMs=300 staggerMs=80`;
const compile=s=>compileDesign(s,"design.dsl");
const {pages,deck}=compile(source);
const one=source.replace("pieces-*","pieces-1");
assert.deepEqual(compile(one.replace("staggerMs=60","staggerMs=0")).pages.get("count").nodes,
  compile(one.replace("staggerMs=60","")).pages.get("count").nodes);
assert.throws(()=>compile(one),/requires a batch/);
const roundTrip=compileDesign(JSON.stringify(deck),"design.json");
for (const [id,p] of pages) assert.equal(p.html,roundTrip.pages.get(id).html);
const count=pages.get("count"), board=pages.get("board");
assert.equal(count.nodes.length,21*4+1);
assert.equal(count.byId.get("pieces-21-label").text,"21");
assert.equal(count.byId.get("pieces-1-label").motion,undefined);
assert(!board.byId.has("cells-10"));
assert.equal(board.nodes.filter(n=>n.id.startsWith("cells-")).length,63);
const timeline=p=>compileTimeline(p.nodes.flatMap(n=>(n.motion||[]).map(motion=>({motion,controlId:n.id}))));
const run=timeline(count);
assert.equal(run.events.length,21);
assert.equal(run.steps,1);
assert.deepEqual(run.events.map(e=>e.startMs),Array.from({length:21},(_,i)=>i*60));
assert.deepEqual(timeline(board).events.map(e=>e.startMs),[0,80,160]);
const revised=compile(source+'\npage moved from=board\nchange hero box=240,220,100,100\nremove cells-1');
assert.deepEqual(revised.pages.get("moved").byId.get("hero-arm").box,[286,274,54,46]);
assert.equal(board.byId.get("hero-label").text,"1");
assert.deepEqual(board.byId.get("hero-arm").box.map(v=>Number(v.toFixed(2))),[1050.4,429.6,129.6,110.4]);
const centered=compile("page a\ngrid x 0 0 220 200 rows=1 cols=2 gap=20 anchor=center fill=#FC0");
assert.deepEqual(centered.pages.get("a").byId.get("x-2").box,[810,350,100,200]);
for (const [change,to,error] of [
  ["skip=10","skip=65",/skip/],["gap=30","gap=300",/gap/],
  ["component=tile","component=absent",/Unknown component/],
  ["pieces-*","absent-*",/No matching/],["pieces-*","title,title",/Duplicate/],
  ["cols=7","cols=0",/design.dsl:9/],
]) assert.throws(()=>compile(source.replace(change,to)),error);
const root=await mkdtemp(path.join(tmpdir(),"chaosppt-grid-"));
try {
  await writeFile(path.join(root,"design.dsl"),source);
  const result=await buildProject(root,{formats:["pptx"],pptxMode:"editable",scale:1,summary:true});
  assert.equal(result.motion.effects,24);
  assert.equal(result.editability.groups,22);
  assert.equal(result.editability.shapes,107);
  assert((await verifyProject(root)).ok);
  console.log("PASS · 21 component instances, 63 cells, batch timing, JSON and native export");
} finally {
  await rm(root,{recursive:true,force:true});
}
