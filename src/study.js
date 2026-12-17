import {readFile,writeFile,mkdir} from "node:fs/promises";
import path from "node:path";
import {unzipSync} from "fflate";
import {parsePart,children,child,attr,descendants,internalLinks,speakerNotes,bodyText} from "./presentation-parts.js";
import {readTable,readChart} from "./study-data.js";

// Read the package in presentation order. Do not execute macros, resolve
// external relationships, or use archive filenames as output paths.
export async function study(input,out) {
  if (!out) throw Error("Use study source.pptx --out NEW_DIRECTORY");
  let total=0;
  const parts=unzipSync(await readFile(input),{filter:f=>{
    if (!/^ppt\//.test(f.name)) return false;
    total+=f.originalSize;
    if (total>512*1024*1024) throw Error("Presentation exceeds 512 MiB unpacked");
    return true;
  }});
  const parse=file=>parsePart(parts,file);
  const targets=links=>new Map(links.map(r=>[r.id,r.target]));
  const main="ppt/presentation.xml",doc=parse(main),rels=targets(internalLinks(parts,main));
  const dim=child(doc,"sldSz"), width=1600, unit=width/Number(attr(dim,"cx"));
  if (!Number.isFinite(unit)||unit<=0) throw Error("Missing slide dimensions");
  const size=[width,Math.round(unit*Number(attr(dim,"cy")))];
  const assets=new Map(),slides=[];
  for(const entry of children(child(doc,"sldIdLst"),"sldId")) {
    const file=rels.get(attr(entry,"r:id")),slide=parse(file),relationships=internalLinks(parts,file),links=targets(relationships);
    const warnings=[];
    const objects=[];
    function walk(parent,transform,group) {
      for(const shape of children(parent)) {
        if(!["sp","pic","grpSp","graphicFrame","cxnSp"].includes(shape.localName)) continue;
        const props=descendants(shape,"cNvPr")[0], id="o"+attr(props,"id");
        const geo=child(shape,"spPr")||child(shape,"grpSpPr")||shape;
        const xf=child(geo,"xfrm"), off=child(xf,"off"),ext=child(xf,"ext");
        const [x,y,sx,sy]=transform;
        const box=off&&ext?[x+sx*attr(off,"x"),y+sy*attr(off,"y"),sx*attr(ext,"cx"),sy*attr(ext,"cy")]:undefined;
        const text=bodyText(child(shape,"txBody"));
        const item={id,group,name:attr(props,"name"),type:shape.localName,box:box?.map(Math.round),
          rotate:Number(attr(xf,"rot")||0)/60000,text:text||undefined,
          geometry:attr(child(geo,"prstGeom"),"prst")||undefined,
          colors:[...new Set(descendants(geo,"srgbClr").map(c=>attr(c,"val")))]};
        objects.push(item);
        if(shape.localName==="grpSp") {
          const o=child(xf,"chOff"),e=child(xf,"chExt");
          if(box&&+attr(e,"cx")&&+attr(e,"cy")){
            const a=box[2]/attr(e,"cx"),b=box[3]/attr(e,"cy");
            walk(shape,[box[0]-a*attr(o,"x"),box[1]-b*attr(o,"y"),a,b],id);
          } else walk(shape,transform,id);
          continue;
        }
        if(shape.localName==="graphicFrame"){
          const table=descendants(shape,"tbl")[0],chart=descendants(shape,"chart")[0];
          if(table) item.table=readTable(table);
          if(chart){
            const part=links.get(attr(chart,"r:id"));
            if(part&&parts[part]) item.chart=readChart(parse(part),warning=>warnings.push({id,...warning}));
            else warnings.push({id,code:"CHART_PART_MISSING"});
          }
        }
        const src=links.get(attr(descendants(shape,"blip")[0],"r:embed"));
        if(src&&parts[src]&&/\.(png|jpe?g|webp|gif|svg)$/i.test(src)){
          if(!assets.has(src)) assets.set(src,"media/image-"+(assets.size+1)+path.posix.extname(src).toLowerCase());
          item.asset=assets.get(src);
        }
        item.fonts=[...new Set(["latin","ea"].flatMap(tag=>descendants(shape,tag).map(n=>attr(n,"typeface"))))];
      }
    }
    walk(descendants(slide,"spTree")[0],[0,0,unit,unit]);
    slides.push({id:"s"+(slides.length+1),objects,notes:speakerNotes(parts,file,relationships),warnings,
      colors:[...new Set(descendants(slide,"srgbClr").map(c=>attr(c,"val")))],
      effects:descendants(slide,"cTn").filter(n=>n.hasAttribute("presetID")).length});
  }
  if (!slides.length) throw Error("No slides");
  const dest=path.resolve(out);
  await mkdir(dest);
  await mkdir(path.join(dest,"media"));
  for(const [part,name] of assets) await writeFile(path.join(dest,name),parts[part],{flag:"wx"});
  await writeFile(path.join(dest,"study.json"),JSON.stringify({size,slides},null,2));
  return {ok:true,output:dest,pages:slides.length,assets:assets.size,
    objects:slides.reduce((sum,s)=>sum+s.objects.length,0)};
}
