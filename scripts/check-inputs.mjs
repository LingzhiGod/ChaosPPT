import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { projectFingerprint } from "../src/server.js";
import { buildProject } from "../src/renderer.js";
import { verifyProject } from "../src/verify.js";

const root=await mkdtemp(path.join(tmpdir(),"chaosppt-inputs-"));
const put=(file,content)=>writeFile(path.join(root,file),content);
const pixel=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=","base64");
try {
  const spec={
    title:"Inputs",size:[640,360],
    masters:{base:[{kind:"image",id:"brand",asset:"brand.png",box:[10,10,50,50]}]},
    assets:{icon:"icon.png",unused:"unused.png"},
    slides:[{id:"one",ref:"sketch.png",master:"base",layers:[
      {kind:"image",id:"art",asset:"icon",box:[80,80,50,50]},
    ]},{id:"two",from:"one"}],
  };
  await put("design.json",JSON.stringify(spec));
  for(const name of ["brand.png","icon.png","sketch.png"]) await put(name,pixel);
  const files=new Map();
  const revision=await projectFingerprint(root,files);
  assert.deepEqual([...files.keys()],["brand.png","design.json","icon.png"]);
  await buildProject(root,{boards:true,scale:1});
  await buildProject(root,{formats:["pptx"],pptxMode:"editable",scale:1});
  await put("unused.png",pixel);
  await put("notes.txt","Not rendered");
  assert((await verifyProject(root,{preview:true})).ok);
  await put("sketch.png",Buffer.concat([pixel,Buffer.from("updated")]));
  assert.equal(await projectFingerprint(root),revision);
  assert((await verifyProject(root)).ok);
  await assert.rejects(verifyProject(root,{preview:true}),/source changed/);
  await put("brand.png","replacement");
  assert.notEqual(await projectFingerprint(root),revision);
  await put("brand.png",pixel);
  await put("design.json",JSON.stringify({...spec,title:"Updated"}));
  assert.notEqual(await projectFingerprint(root),revision);
  await put("deck.json",JSON.stringify({version:1,title:"HTML",slides:[{id:"one",file:"a.html"}]}));
  await put("a.html",'<section class="slide">HTML</section>');
  const html=await projectFingerprint(root);
  await put("notes.txt","HTML may read this");
  assert.notEqual(await projectFingerprint(root),html);
  console.log("PASS · JSON, masters, inherited images, reference scope and HTML dependencies");
} finally {
  await rm(root,{recursive:true,force:true});
}
