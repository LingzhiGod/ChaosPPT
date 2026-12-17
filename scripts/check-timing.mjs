// A minimal PPTX slide exercises the native writer without a browser or Office.
import assert from "node:assert/strict";
import {mkdtemp, readFile, rm, writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {strFromU8, strToU8, unzipSync, zipSync} from "fflate";
import {DOMParser} from "@xmldom/xmldom";
import {applyNativeMotion} from "../src/motion/pptx.js";
import {verifyNativeMotion} from "../src/motion/verify.js";
import {compileTimeline} from "../src/motion/contract.js";

const dir = await mkdtemp(path.join(tmpdir(),"chaos-timing-"));
try {
  const file = path.join(dir,"sample.pptx"), key="ppt/slides/slide1.xml";
  const records = [
    ["after-previous", 20], ["after-previous", 40],
    ["on-click", 0], ["with-previous",185], ["with-previous",0],
    ["with-previous",185], ["with-previous",185], ["after-previous",15],
    ["on-click",80], ["with-previous",30],
  ].map(([trigger,delayMs],i)=>({controlId:"item"+i,
    motion:{trigger, delayMs, durationMs:210, effect:"reveal-in",direction:"left"}}));
  const events = compileTimeline(records).events.map(e=>({...e,objectName:e.controlId}));
  const plan = {slideId:"sample",events,shared:[],transition:{effect:"none"}};
  const names = records.map(({controlId},i)=>'<p:cNvPr id="'+(i+2)+'" name="'+controlId+'"/>').join("");
  await writeFile(file,zipSync({[key]:strToU8('<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld>'+names+'</p:cSld></p:sld>')}));
  await applyNativeMotion(file,[plan]);
  const xml=strFromU8(unzipSync(await readFile(file))[key]);
  verifyNativeMotion(xml,plan);
  const doc=new DOMParser().parseFromString(xml,"application/xml");
  const presets=[...doc.getElementsByTagName("p:cTn")].filter(n=>n.hasAttribute("presetID"));
  // WPS imports per-preset delays and does not preserve outer parallel offsets.
  assert.deepEqual(presets.map(n=>Number(n.getElementsByTagName("p:cond")[0].getAttribute("delay"))),
    [20,270,0,185,185,370,555,780,80,110]);
  assert.deepEqual(presets.map(n=>n.getAttribute("nodeType").replace("Effect","")),
    ["after","with","click","with","with","with","with","with","click","with"]);
  assert.throws(()=>verifyNativeMotion(xml.replace('delay="555"','delay="185"'),plan),/delay/);
  const bad=structuredClone(plan);
  bad.events[6].startMs=185;
  assert.throws(()=>verifyNativeMotion(xml.replace('delay="555"','delay="185"'),bad),/computed start/);
  console.log("PASS · flat native timing, mixed triggers, cumulative delays and click resets");
} finally {await rm(dir,{recursive:true,force:true});}
