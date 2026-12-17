import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { checkPlayback } from "../src/playback.js";

const root=await mkdtemp(path.join(tmpdir(),"chaosppt-play-"));
const source=`deck "Motion" 800 450 #ffffff
page start
text old 240 70 360 60 "BEFORE" size=40
text note 270 240 300 60 "Read this" size=32
shape tile 10 230 100 100 fill=#FF8800
page next from=start
transition morph 100
remove old
change tile move=680,0
text new 240 70 360 60 "AFTER" size=40
text answer 24 355 700 65 "Answer" size=40
animate answer reveal-in trigger=on-click durationMs=80`;
try {
  const write=src=>writeFile(path.join(root,"design.dsl"),src);
  await write(source);
  const first=await checkPlayback(root);
  assert(first.ok);
  assert.equal(first.frames,6);
  assert.equal(first.clicks,1);
  assert(first.review.some(r=>r.code==="MORPH_PATH_OVER_TEXT"));
  assert(first.review.some(r=>r.code==="MORPH_TEXT_OVERLAP"));
  const detail=JSON.parse(await readFile(path.join(first.output,"playback.json")));
  assert.deepEqual(detail.frames.slice(1,4).map(f=>f.label),["morph 25%","morph 50%","morph 75%"]);
  await write(source.replace("270 240","270 150")+'\nanimate new fade-in trigger=after-previous durationMs=80');
  const second=await checkPlayback(root);
  assert(second.ok);
  assert.deepEqual(second.review,[]);
  await write(`deck "Paired" 800 450 #ffffff
page one
group chip 40 50 100 80 shared=chip
shape plate 40 50 100 80 fill=#333333
text label 40 50 100 80 "A" size=32 color=#ffffff align=center valign=center
end
page two
transition morph 100
group chip 580 50 100 80 shared=chip
shape plate 580 50 100 80 fill=#333333
text label 580 50 100 80 "A" size=32 color=#ffffff align=center valign=center
end`);
  assert.deepEqual((await checkPlayback(root)).review,[]);
  console.log("PASS · short transitions, moving shapes, overlapping text and click steps");
} finally {
  await rm(root,{recursive:true,force:true});
}
