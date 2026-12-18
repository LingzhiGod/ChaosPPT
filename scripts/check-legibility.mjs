import assert from "node:assert/strict";
import {chromium} from "playwright";
import {browserOptions} from "../src/browser.js";
import {inspectDOM} from "../src/diagnostics.js";
import {compactReport} from "../src/review.js";
const browser=await chromium.launch(browserOptions(chromium));
try{
  const page=await browser.newPage();
  await page.setContent(`<style>body{margin:0}.slide{width:800px;height:600px;background:white}
  .slide div{font:32px/1 sans-serif;position:absolute;word-break:break-all}</style>
  <div class="slide">
    <div data-pptx="text" data-pptx-id="weak" style="width:134px;color:#eee">案例<span>分析题</span></div>
    <div data-pptx="text" data-pptx-id="fixed" style="top:150px">案例分析<br>题</div>
    <div data-pptx="text" data-pptx-id="a" style="top:280px">案例</div>
    <div data-pptx="text" data-pptx-id="b" style="top:318px">数据</div>
    <div data-pptx="text" data-pptx-id="image" style="top:460px;background:linear-gradient(white,black);color:white">示意</div>
  </div>`);
  await page.evaluate(()=>{
    window.__CHAOSPPT_CONFIG__={size:{width:800,height:600},slide:{id:"s1"}};
    const a=document.querySelector('[data-pptx-id="a"]'),r=document.createRange();
    r.selectNodeContents(a);
    document.querySelector('[data-pptx-id="b"]').style.top=(280+r.getBoundingClientRect().height+1)+"px";
  });
  const slide=await page.evaluate(inspectDOM,true);
  const {review}=compactReport({slides:[slide],ok:true});
  assert.deepEqual(review.filter(h=>h.code==="CJK_ORPHAN").map(h=>h.element),["weak"]);
  assert.deepEqual(review.filter(h=>h.code==="LOW_TEXT_CONTRAST").map(h=>h.element),["weak"]);
  assert(review.some(h=>h.code==="TIGHT_TEXT_GAP"&&h.element==="a"&&h.other==="b"));
  assert.equal((await page.evaluate(inspectDOM,false)).layoutHints,undefined);
  console.log("PASS · CJK wrapping, explicit breaks, measured gaps and solid contrast");
}finally{await browser.close();}
