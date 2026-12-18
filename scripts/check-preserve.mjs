import assert from "node:assert/strict";
import path from "node:path";
import {tmpdir} from "node:os";
import {mkdtemp,writeFile,readFile,rm,copyFile} from "node:fs/promises";
import {zipSync,strToU8} from "fflate";
import {compareSource} from "../src/source-diff.js";
import {initProject} from "../src/project.js";
import {buildProject} from "../src/renderer.js";
import {verifyProject} from "../src/verify.js";
import {initWorkflow,workflow,capabilities} from "../src/workflow.js";

const dir=await mkdtemp(path.join(tmpdir(),"chaos-preserve-"));
const original=path.join(dir,"source.pptx"),copy=path.join(dir,"copy.pptx");
const xml='<sld xmlns:r="r"><cSld><spTree><sp><cNvPr id="1"><hlinkClick r:id="H"/></cNvPr>'+
  '<spPr><xfrm><off x="1"/></xfrm></spPr><txBody><p><r><t>甲</t></r><r><t>乙</t></r></p></txBody></sp>'+
  '<pic><cNvPr id="2"/><blipFill><blip r:embed="I"/><srcRect l="1"/></blipFill></pic>'+
  '<graphicFrame><cNvPr id="3"/><tbl><tr><tc><txBody><p><r><t>99</t></r></p></txBody></tc></tr></tbl></graphicFrame>'+
  '<graphicFrame><cNvPr id="4"/><chart r:id="C"/></graphicFrame></spTree></cSld>'+
  '<timing><cTn dur="1000"/><spTgt spid="1"/></timing></sld>';
const fixture=(slide=xml,picture="image",url="https://example.invalid",chart="chart",order="1")=>zipSync({
  "ppt/presentation.xml":strToU8('<presentation xmlns:r="r"><sldIdLst><sldId id="'+order+'" r:id="s"/></sldIdLst></presentation>'),
  "ppt/_rels/presentation.xml.rels":strToU8('<Relationships><Relationship Id="s" Target="slides/x.xml"/></Relationships>'),
  "ppt/slides/x.xml":strToU8(slide),
  "ppt/slides/_rels/x.xml.rels":strToU8('<Relationships><Relationship Id="H" TargetMode="External" Target="'+url+'"/>'+
    '<Relationship Id="I" Target="../media/i.png"/><Relationship Id="C" Target="../charts/c.xml"/></Relationships>'),
  "ppt/media/i.png":strToU8(picture),"ppt/charts/c.xml":strToU8(chart)
});
try{
  await writeFile(original,fixture());
  for(const [field,bytes] of [
    ["text",fixture(xml.replace("乙","甲"))],["images",fixture(xml,"changed")],
    ["imageCrop",fixture(xml.replace('l="1"','l="3"'))],
    ["tables",fixture(xml.replace("99","98"))],["animations",fixture(xml.replace("1000","2000"))],
    ["charts",fixture(xml,undefined,undefined,"other")],["hyperlinks",fixture(xml,undefined,"https://other.invalid")],
    ["slideOrder",fixture(xml,undefined,undefined,undefined,"2")],
    ["objects",fixture(xml.replace('id="4"','id="9"'))]
  ]){
    await writeFile(copy,bytes);
    const result=await compareSource(original,copy);
    assert(!result.ok&&result.changes.some(c=>c.field===field&&c.blocking),field);
  }
  await writeFile(copy,fixture(xml.replace("</r><r>","</r></p><p><r>").replace('x="1"','x="2"')));
  const result=await compareSource(original,copy);
  assert(result.ok);
  assert.deepEqual(result.changes,[{slide:1,field:"paragraphs",blocking:false}]);
  assert.deepEqual(result.motionReview,[{slide:1,ids:["o1"]}]);
  assert(!(await compareSource(original,copy,{paragraphs:true})).ok);
  const frame='<spPr><xfrm><off x="1" y="1"/><ext cx="10" cy="10"/></xfrm></spPr>';
  const pair=xml.replace('<spPr><xfrm><off x="1"/></xfrm></spPr>',frame).replace("<blipFill>",frame+"<blipFill>");
  await writeFile(copy,fixture(pair));
  assert.deepEqual((await compareSource(original,copy)).motionReview[0].coincident,[["o1","o2"]]);
  assert.deepEqual((await compareSource(copy,copy)).motionReview,[]);
  const root=path.join(dir,"project");
  await initProject(root,"dsl");
  await initWorkflow(root,"beautify");
  assert((await workflow(root)).preserve.images);
  assert.equal(capabilities("beautify").source.nativePatch,false);
  await assert.rejects(buildProject(root,{formats:["pptx"]}),/--original/);
  const policy=path.join(root,"workflow.json");
  await writeFile(policy,JSON.stringify({task:"adapt",preserve:{typo:true}}));
  await assert.rejects(workflow(root));
  await writeFile(policy,JSON.stringify({task:"adapt"}));
  const settings={formats:["pptx"],summary:true};
  await buildProject(root,settings);
  const output=path.join(root,"dist","deck.pptx");
  const bytes=await readFile(output);
  await assert.rejects(buildProject(root,{...settings,original}),e=>e.report?.ok===false);
  assert.deepEqual(await readFile(output),bytes);
  await copyFile(output,copy);
  assert((await verifyProject(root,{original:copy})).preservation.ok);
  await writeFile(policy,JSON.stringify({task:"adapt",preserve:{text:true}}));
  await assert.rejects(verifyProject(root),/source changed/);
  const next=await buildProject(root,{...settings,original:copy});
  assert(next.preservation.ok);
  assert((await verifyProject(root,{original:copy})).ok);
  await assert.rejects(verifyProject(root),/--original/);
  console.log("PASS · source protection, animation movement, workflow policy and failed export rollback");
}finally{await rm(dir,{recursive:true,force:true});}
