import assert from "node:assert/strict";
import {mkdtemp,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {compileDesign} from "../src/design/compile.js";
import {loadProject} from "../src/project.js";
import {buildProject} from "../src/renderer.js";
import {compileTimeline} from "../src/motion/contract.js";
import {verifyProject} from "../src/verify.js";

const source=`deck "Search" 1000 600 #FFFFFF
page graph
graph net 230 160 540 280 nodes=S,A,B,C edges=S-A,S-B,A-C,B-C diameter=60
page closer from=graph
transition morph 720
change net-A move=12,15
camera focus=net-A scale=1.25 move=0,-60
page reset from=closer
transition morph 500
change net-A move=-12,-15
page link
shape a 210 210 80 80 fill=#0088FF
shape b 710 210 80 80 fill=#0088FF
connect bar from=a to=b width=6 color=#FF8844
page shift from=link
transition morph 600
change b move=0,100
page wave
grid maze 160 100 680 400 rows=2 cols=4 gap=8 fill=#234AAA data=maze.json
animate maze-* reveal-in direction=from-parent groupBy=distance intervalMs=350 clickEvery=2
page follow from=wave
path trail grid=maze end=4 width=8 color=#FFAA00
animate trail draw direction=reverse durationMs=2000
page trace
path line points=120,160|420,160|420,430|880,430 color=#FF8844 width=16
animate line draw direction=reverse durationMs=3000`;
const grid=[{index:1,distance:0,fill:"#FF8800"},{index:5,distance:1,parent:1},
  {index:2,distance:1,parent:1},{index:3,distance:2,parent:2},{index:4,distance:3,parent:3}];
const root=await mkdtemp(path.join(tmpdir(),"chaos-geometry-"));
try {
  await writeFile(path.join(root,"design.dsl"),source);
  const setGrid=rows=>writeFile(path.join(root,"maze.json"),JSON.stringify(rows));
  await setGrid(grid);
  const {design:{pages,deck}}=await loadProject(root);
  const json=compileDesign(JSON.stringify(deck),"design.json");
  for (const [id,p] of pages) assert.equal(p.html,json.pages.get(id).html);
  const box=(id,n)=>pages.get(id).byId.get(n).box;
  assert.deepEqual(box("graph","net-A"),box("reset","net-A"));
  assert.deepEqual(box("closer","net-A"),box("closer","net-A-label"));
  assert.deepEqual(box("closer","net-A"),[462.5,202.5,75,75]);
  assert.deepEqual(box("link","bar"),[290,247,420,6]);
  assert(pages.get("shift").byId.get("bar").rotate>10);
  const timeline=id=>compileTimeline(pages.get(id).nodes.flatMap(n=>
    (n.motion||[]).map(motion=>({controlId:n.id,motion})))).events;
  assert.deepEqual(timeline("wave").map(e=>[e.step,e.startMs,e.direction]),
    [[1,0,"left"],[1,0,"up"],[1,350,"left"],[2,0,"left"]]);
  assert.deepEqual(timeline("follow").map(e=>e.controlId),["trail-3","trail-2","trail-1"]);
  const trace=timeline("trace");
  assert.deepEqual(trace.map(e=>e.controlId),["line-3","line-2","line-1"]);
  assert.equal(trace.at(-1).startMs+trace.at(-1).durationMs,3000);
  assert(trace.every(e=>e.direction==="right"));
  await buildProject(root,{formats:["pptx","html"],pptxMode:"editable",scale:1});
  await verifyProject(root);
  await setGrid(grid.filter(c=>c.index!==5));
  await assert.rejects(()=>verifyProject(root),/Verification failed/);
  await setGrid([...grid,grid[0]]);
  await assert.rejects(()=>loadProject(root),/duplicate data/);
  console.log("PASS · graph, tracking, camera, external grid, draw, native export and validation");
} finally {await rm(root,{recursive:true,force:true});}
