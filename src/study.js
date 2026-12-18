import {readFile,writeFile,mkdir} from "node:fs/promises";
import path from "node:path";
import {unzipSync} from "fflate";
import {parsePart,children,child,attr,descendants,internalLinks,speakerNotes,bodyText} from "./presentation-parts.js";
import {writeCatalog} from "./study-catalog.js";
import {readMotion,representativePages} from "./study-motion.js";
import {geometry} from "./study-geometry.js";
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
  const assets=new Map(),slides=[],vectors=[];
  function register(src){
    if(!assets.has(src)) assets.set(src,"media/image-"+(assets.size+1)+path.posix.extname(src).toLowerCase());
    return assets.get(src);
  }
  for(const entry of children(child(doc,"sldIdLst"),"sldId")) {
    const file=rels.get(attr(entry,"r:id")),slide=parse(file),relationships=internalLinks(parts,file),links=targets(relationships);
    const warnings=[];
    const objects=[];
    function walk(parent,transform,group) {
      for(const shape of children(parent)) {
        if(!["sp","pic","grpSp","graphicFrame","cxnSp"].includes(shape.localName)) continue;
        const props=descendants(shape,"cNvPr")[0], id="o"+attr(props,"id");
        const geo=child(shape,"spPr")||child(shape,"grpSpPr")||shape;
        const placement=geometry(child(geo,"xfrm"),transform);
        const text=bodyText(child(shape,"txBody"));
        const item={id,group,name:attr(props,"name"),type:shape.localName,...placement.info,text:text||undefined,
          geometry:attr(child(geo,"prstGeom"),"prst")||undefined,
          colors:[...new Set(descendants(geo,"srgbClr").map(c=>attr(c,"val")))]};
        objects.push(item);
        if(shape.localName==="grpSp") {
          walk(shape,placement.children,id);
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
        const blip=descendants(shape,"blip")[0];
        if(blip){
          const src=links.get(attr(blip,"r:embed"));
          if(src&&parts[src]&&/\.(png|jpe?g|webp|gif|svg)$/i.test(src)) item.asset=register(src);
          else if(attr(blip,"r:embed")||attr(blip,"r:link")) warnings.push({id,code:"IMAGE_UNAVAILABLE"});
          const svg=descendants(blip,"svgBlip")[0];
          if(svg){
            const target=links.get(attr(svg,"r:embed"));
            if(target&&parts[target]&&/\.svg$/i.test(target)) vectors.push({item,target});
            else warnings.push({id,code:"SVG_UNAVAILABLE"});
          }
          const rect=child(blip.parentNode,"srcRect");
          if(rect){
            const crop={};
            for(const side of ["l","t","r","b"]){
              const raw=attr(rect,side)||"0";
              crop[side]=raw.endsWith("%")?Number(raw.slice(0,-1))/100:Number(raw)/100000;
            }
            if(Object.values(crop).every(Number.isFinite)) {
              if(Object.values(crop).some(Boolean)) item.crop=crop;
            } else warnings.push({id,code:"INVALID_CROP"});
          }
        }
        item.fonts=[...new Set(["latin","ea"].flatMap(tag=>descendants(shape,tag).map(n=>attr(n,"typeface"))))];
      }
    }
    walk(descendants(slide,"spTree")[0],[unit,0,0,unit,0,0]);
    const motion=readMotion(slide,objects,size,warnings);
    slides.push({motion,id:"s"+(slides.length+1),objects,notes:speakerNotes(parts,file,relationships),warnings,
      colors:[...new Set(descendants(slide,"srgbClr").map(c=>attr(c,"val")))],
      effects:motion.effects.length});
  }
  if (!slides.length) throw Error("No slides");
  // Keep existing bitmap IDs stable when a vector alternative is available.
  for(const {item,target} of vectors) item.vector=register(target);
  const dest=path.resolve(out);
  await mkdir(dest);
  await mkdir(path.join(dest,"media"));
  for(const [part,name] of assets) await writeFile(path.join(dest,name),parts[part],{flag:"wx"});
  const representatives=representativePages(slides);
  await writeFile(path.join(dest,"study.json"),JSON.stringify({size,slides,representatives},null,2));
  const counts=await writeCatalog(dest,slides,assets,parts,size,representatives);
  return {ok:true,output:dest,representatives,...counts,pages:slides.length,assets:assets.size,
    objects:slides.reduce((sum,s)=>sum+s.objects.length,0)};
}
