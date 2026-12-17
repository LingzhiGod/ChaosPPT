// Headless end-to-end smoke test. No customer files or Office installation.
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { unzipSync, strFromU8 } from "fflate";
import { buildProject } from "../src/renderer.js";
import { verifyProject } from "../src/verify.js";
import { projectFingerprint } from "../src/server.js";
import { engineVersion } from "../src/project.js";
import { compileDesign } from "../src/design/compile.js";
import { auditScene } from "../src/design/audit.js";

const source = `deck "Check" 800 450 #FFFFFF
page first "Plan"
text label 70 36 240 64 "CENTER" size=24 align=center valign=center fill=#EDEDED
image banner 140 190 180 60 asset=bar.svg rotate=-15
image pixel 440 190 40 40 asset="100% pixel.png" fit=fill
shape spot 200 200 12 12 fill=#111111
page second "Detail" from=first
transition morph 900
change spot follow=banner
change banner move=80,40 rotate=0
group notes 420 300 340 100
text note 420 300 340 100 "Detail" size=30
end
animate note reveal-in direction=left trigger=after-previous durationMs=380`;
const design = compileDesign(source,"design.dsl");
assert.deepEqual(compileDesign(JSON.stringify(design.deck),"design.json").deck,design.deck);
assert.deepEqual(design.pages.get("second").byId.get("spot").box,[280,240,12,12]);
assert.throws(()=>compileDesign(source.replace("follow=banner","follow=spot"),"design.dsl"),/Circular/);
assert.throws(()=>compileDesign(source.replace('page first "Plan"', 'page first "Plan" ref="100% pixel.png"'),"design.dsl"),/reference/);
const project = await mkdtemp(path.join(tmpdir(),"chaosppt-check-"));
const put = (file,data)=>writeFile(path.join(project,file),data);
const read = file=>readFile(path.join(project,"dist",file));
const pixel = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=","base64");
try {
  await put("design.dsl",source);
  await put("100% pixel.png",pixel);
  await put("bar.svg",'<svg xmlns="http://www.w3.org/2000/svg" width="180" height="60"><rect width="60" height="60" fill="red"/><rect x="60" width="120" height="60" fill="blue"/></svg>');
  const options = { formats:["pptx"], pptxMode:"editable", summary:true, scale:1 };
  const build = await buildProject(project,options);
  assert.equal(build.ok,true);
  const revision = await projectFingerprint(project);
  await put("overview.png",pixel);
  assert.equal(await projectFingerprint(project),revision);
  assert((await verifyProject(project)).ok);
  await put("100% pixel.png",Buffer.concat([pixel,Buffer.from("changed")]));
  assert.notEqual(await projectFingerprint(project),revision);
  await assert.rejects(verifyProject(project),/source changed/);
  await put("100% pixel.png",pixel);
  assert.equal(JSON.parse(await read("build.json")).engine,engineVersion);
  assert.equal(build.editability.text,3);
  assert.equal(build.editability.pictures,4);
  assert.equal(build.pictures.originals,2);
  const bytes = await read("deck.pptx");
  const zip = unzipSync(bytes);
  const xml = strFromU8(zip["ppt/slides/slide1.xml"]);
  assert.match(xml,/anchor="ctr"/);
  assert.match(xml,/algn="ctr"/);
  assert.match(xml,/rot="-900000"/);
  assert(Object.values(zip).some(b=>pixel.equals(b)));
  const first = JSON.parse(await read("editable/first-scene.json"));
  const second = JSON.parse(await read("editable/second-scene.json"));
  const banner = scene=>scene.nodes.find(n=>n.controlId==="banner");
  assert.equal(banner(first).asset.sha256,banner(second).asset.sha256);
  assert.equal(banner(first).rotation,-15);
  assert.deepEqual(second.summary.ungroupedForMotion,["notes"]);
  assert.equal(auditScene(design,second,"native").timeline[0].durationMs,380);
  second.motion.events[0].durationMs++;
  assert.throws(()=>auditScene(design,second,"native"),/durationMs/);
  banner(first).rotation = 0;
  assert.throws(()=>auditScene(design,first,"native"),/rotation/);
  first.nodes.shift();
  assert.throws(()=>auditScene(design,first,"native"),/missing/);
  const preview = async()=>buildProject(project,{incremental:true,scale:1});
  assert.equal((await preview()).reused,0);
  assert.equal((await preview()).reused,2);
  await put("design.dsl",source.replace('"Detail" size','"Changed" size'));
  assert.equal((await preview()).reused,1);
  assert(bytes.equals(await read("deck.pptx")));
  await buildProject(project,{...options,motionMode:"static"});
  const { slides } = JSON.parse(await read("conversion.json"));
  assert.equal(slides[1].audit.timeline.length,0);
  assert.equal(slides[1].audit.transition.effect,"none");
  assert.equal(slides[1].counts.group,1);
  const flat = await buildProject(project,{...options,pptxMode:"compatible",motionMode:"static"});
  assert.equal(flat.editability,"slide-images");
  console.log("PASS · design sources, alignment, original images, rotation, Morph, timing, groups, static export and preview isolation");
} finally {
  await rm(project,{recursive:true,force:true});
}
