import assert from "node:assert/strict";
import {mkdtemp,readFile,rm,writeFile} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {zipSync,strToU8} from "fflate";
import {study} from "../src/study.js";

const root=await mkdtemp(path.join(os.tmpdir(),"chaos-study-"));
const part=(name,contents)=>[name,strToU8(contents)];
const body=s=>'<txBody><p><r><t>'+s+'</t></r></p></txBody>';
const shape=(id,content)=>'<graphicFrame><cNvPr id="'+id+'"/>'+content+'</graphicFrame>';
const event='<cTn presetID="4"/>';
const rels=(...entries)=>'<Relationships>'+entries.map(([Id,Target,type,mode="Internal"])=>
  '<Relationship Id="'+Id+'" Target="'+Target+'" Type="test/'+type+'" TargetMode="'+mode+'"/>').join("")+'</Relationships>';
const files=Object.fromEntries([
  part("ppt/presentation.xml",'<presentation xmlns:r="r"><sldIdLst><sldId r:id="A"/></sldIdLst><sldSz cx="1600" cy="900"/></presentation>'),
  part("ppt/_rels/presentation.xml.rels",rels(["A","slides/s.xml","slide"])),
  part("ppt/slides/_rels/s.xml.rels",rels(["C","../charts/z.xml","chart"],["N","../notes/odd.xml","notesSlide"],
    ["I","../media/b.png","image"],["V","../media/a.svg","image"],
    ["X","http://example.invalid","notesSlide","External"])),
  part("ppt/slides/s.xml",'<slide xmlns:r="r" xmlns:mc="mc"><spTree>'+
    shape(2,'<tbl><tblGrid><gridCol w="12"/><gridCol w="34"/></tblGrid><tr h="9"><tc gridSpan="2">'+
      body("A &amp; B</t></r><br/><r><t>C")+'</tc><tc hMerge="1"/></tr></tbl>')+
    shape(3,'<chart r:id="C"/>')+
    '<pic><cNvPr id="4"/><blipFill><blip r:embed="I"><svgBlip r:embed="V"/></blip><srcRect l="-25000" r="5%"/></blipFill></pic>'+
    '</spTree><mc:AlternateContent><mc:Choice>'+event.repeat(2)+'</mc:Choice><mc:Fallback>'+event.repeat(2)+'</mc:Fallback></mc:AlternateContent></slide>'),
  part("ppt/charts/z.xml",'<chartSpace><chart><plotArea><barChart><ser><tx><v>Q</v></tx>'+
    '<cat><strRef><f>uncached</f></strRef></cat><val><numLit><formatCode>0%</formatCode>'+
    '<ptCount val="3"/><pt idx="2"><v>0</v></pt></numLit></val></ser></barChart></plotArea></chart></chartSpace>'),
  ["ppt/media/b.png",Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=","base64")],
  part("ppt/media/a.svg",'<svg xmlns="http://www.w3.org/2000/svg" width="60" height="90"/>'),
  part("ppt/notes/odd.xml",'<notes><sp><ph type="sldNum"/>'+body("8")+'</sp><sp><ph type="body"/>'+body("Speaker")+'</sp></notes>')
]);
try {
  const src=path.join(root,"source.pptx"),out=path.join(root,"out");
  await writeFile(src,zipSync(files));
  await study(src,out);
  const [page]=JSON.parse(await readFile(path.join(out,"study.json"),"utf8")).slides;
  assert.equal(page.effects,2);
  assert.equal(page.notes,"Speaker");
  const [a,b,c]=page.objects;
  assert.deepEqual(c.crop,{l:-.25,t:0,r:.05,b:0});
  assert.equal(c.asset,"media/image-1.png");
  assert.equal(c.vector,"media/image-2.svg");
  const index=JSON.parse(await readFile(path.join(out,"index.json"),"utf8"));
  assert.deepEqual(index.media[1].size,[60,90]);
  assert.equal(index.media[1].uses[0].fallback,c.asset);
  assert.deepEqual(JSON.parse(await readFile(path.join(out,"pages/s1.json"),"utf8")),page);
  assert.deepEqual(a.table.columnWidthsEmu,[12,34]);
  assert.equal(a.table.rows[0][0].text,"A & B\nC");
  assert.equal(a.table.rows[0][0].gridSpan,2);
  assert(a.table.rows[0][1].hMerge);
  assert.equal(b.chart.series[0].formatCode,"0%");
  assert.deepEqual(b.chart.series[0].points,[{index:2,value:0,category:null}]);
  assert.equal(page.warnings[0].formula,"uncached");
  console.log("PASS · original tables, chart caches, notes and alternate timing");
} finally {await rm(root,{recursive:true,force:true});}
