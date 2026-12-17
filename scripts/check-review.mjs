import assert from "node:assert/strict";
import { compactReport, pageReview } from "../src/review.js";
import { compileDesign } from "../src/design/compile.js";

const deck = compileDesign('style zh size=40\npage a\ntext label 0 0 320 80 "A" role=title style=zh',"design.dsl");
assert.equal(deck.pages.get("a").nodes[0].size,40);
assert.throws(()=>compileDesign('page a\ntext label 0 0 320 80 "A" style=missing',"design.dsl"),/Unknown style/);
const spans = ["title","footer"].map((controlId,i)=>({
  role:"zh", controlId, type:"richtext", bounds:{x:0,y:i*50,width:100,height:40},
  text:"Sample", style:{fontFace:"Arial",fontSize:30,color:{color:"ffffff"}},
}));
const measured = pageReview({size:{width:1600,height:900},nodes:spans},{id:"a"},0);
assert(measured.heading && measured.notes[0].echo);
const slides = Array.from({length:5},(_,i)=>{
  const id = "p"+i;
  return {slideId:id,issues:[],review:{id,index:i,variant:id,roles:[],notes:[],background:"fff"},
    motion:{slideId:id,transition:{effect:"none"},events:[
      {effect:"fade-in",trigger:"on-click"},{effect:i===4?"fly-in":"fade-in",trigger:"with-previous"},
    ]}};
});
const report = {slides,ok:true};
const codes = r=>compactReport(r).review.map(s=>s.code);
assert.deepEqual(codes(report),["LIMITED_STYLE_COVERAGE","DOMINANT_MOTION","REPEATED_MOTION"]);
assert.equal(compactReport(report).reviewCoverage.headingCompared,0);
assert.deepEqual(codes({...report,partial:true}),[]);
assert.deepEqual(codes({...report,motionMode:"static"}),["LIMITED_STYLE_COVERAGE"]);
for (const s of slides) {
  s.review.variant="body";
  s.review.heading="A";
  s.review.roles=[{role:"label",style:"small"}];
}
slides[4].review.heading="B";
assert.equal(compactReport(report).reviewCoverage.headingCompared,5);
assert.deepEqual(codes({...report,motionMode:"static"}),["TITLE_VARIANT"]);
const waves=slides.map((s,i)=>({...s,motion:{...s.motion,events:Array.from({length:100},
  (_,j)=>({effect:"reveal-in",trigger:j?"with-previous":"on-click",step:1,
    durationMs:240,startMs:j*(i+20)}))}}));
const waveReport=compactReport({slides:waves,ok:true});
assert.equal(waveReport.motion.distribution.reveal,500);
assert.equal(waveReport.motion.sequences,5);
assert(!waveReport.review.some(r=>r.code.endsWith("_MOTION")));
console.log("PASS · review coverage, style names, motion repetition and intentional static output");
