import {mkdtemp,writeFile,rm,copyFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {pathToFileURL} from "node:url";
import path from "node:path";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {browserOptions} from "../src/browser.js";
import {buildProject} from "../src/renderer.js";
import {verifyProject} from "../src/verify.js";
const root=await mkdtemp(path.join(tmpdir(),"chaos-html-"));
const browser=await chromium.launch(browserOptions(chromium));
try {
  await writeFile(path.join(root,"a %.svg"),'<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="blue"/></svg>');
  await writeFile(path.join(root,"design.dsl"),`deck "Offline </script>" 800 450 #ffffff
page a
image icon 20 20 50 50 asset="a %.svg"
text msg 20 180 720 80 "Example </script>" size=30
animate msg fade-in trigger=on-click durationMs=90
page b from=a
transition morph 120
change icon move=210,0`);
  for(const motionMode of ["native","static"]) {
    await buildProject(root,{formats:["html"],motionMode,scale:1});
    await verifyProject(root);
    const file=path.join(root,"standalone.html");
    await copyFile(path.join(root,"dist/deck.html"),file);
    const page=await browser.newPage({offline:true});
    const errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    page.on("request",r=>{if(/^https?:/.test(r.url())) errors.push(r.url());});
    await page.goto(pathToFileURL(file).href);
    page.setDefaultTimeout(5000);
    const waitFor=async id=>page.waitForFunction(id=>location.hash==="#"+id &&
        !document.querySelector("#next").disabled,id);
    await waitFor("a");
    await page.setViewportSize({width:1920,height:1080});
    await page.keyboard.press("c");
    assert.deepEqual(await page.locator("#holder").boundingBox(),{x:0,y:0,width:1920,height:1080});
    assert(await page.locator("footer").isHidden());
    const frame=page.frames()[1];
    assert(await frame.locator("img").evaluate(e=>e.naturalWidth>0));
    assert.equal(await frame.evaluate(()=>ChaosPPT.motion.state().steps),motionMode==="native"?1:0);
    if(motionMode==="native") {
      await page.keyboard.press("ArrowRight");
      await frame.waitForFunction(()=>!ChaosPPT.motion.state().busy);
      assert(await frame.locator('[data-pptx-id="msg"]').isVisible());
    }
    await page.keyboard.press("ArrowRight");
    await waitFor("b");
    await page.keyboard.press("Escape");
    assert(await page.locator("footer").isVisible());
    assert((await page.locator("#holder").boundingBox()).width<1920);
    assert.deepEqual(errors,[]);
    await page.close();
  }
  console.log("PASS · disconnected single-file player, assets, click, Morph and static export");
} finally {
  await browser.close();
  await rm(root,{recursive:true,force:true});
}
