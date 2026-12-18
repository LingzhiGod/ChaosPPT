import {createHash} from "node:crypto";
import {geometry} from "./study-geometry.js";
import {attr,child,children,descendants,parsePart,readPresentation,relationships,speakerNotes} from "./presentation-parts.js";

const hash=data=>createHash("sha256").update(data).digest("hex");
const digest=data=>hash(JSON.stringify(data));
const canonical=node=>[node.namespaceURI,node.localName,
  Array.from(node.attributes).filter(a=>!a.name.startsWith("xmlns"))
    .map(a=>[a.namespaceURI,a.localName,a.value]).sort(),
  children(node).length?children(node).map(canonical):node.textContent];
const signatures=(node,name)=>descendants(node,name).map(n=>digest(canonical(n)));
const shapeTags=new Set(["sp","grpSp","pic","graphicFrame","cxnSp"]);
const ancestor=(node,tags)=>{
  for(let p=node?.parentNode;p;p=p.parentNode) if(tags.has(p.localName)) return p;
};
const id=node=>attr(descendants(node,"cNvPr")[0],"id");
const relAttr=(n,name)=>attr(n,"r:"+name)||Array.from(n.attributes)
  .find(a=>a.localName===name&&a.namespaceURI?.endsWith("/relationships"))?.value;

function snapshot(parts){
  const main="ppt/presentation.xml",pres=parsePart(parts,main);
  const links=file=>new Map(relationships(parts,file).map(r=>[r.id,r]));
  const deck=links(main),cache=new Map();
  function media(link){
    if(!link) throw Error("Missing source relationship");
    if(link.external) return ["external",link.target];
    if(!parts[link.target]) throw Error("Missing source part "+link.target);
    if(!cache.has(link.target)) cache.set(link.target,hash(parts[link.target]));
    return cache.get(link.target);
  }
  const slides=children(child(pres,"sldIdLst"),"sldId");
  if(!slides.length) throw Error("No slides to compare");
  return slides.map(entry=>{
    const file=deck.get(relAttr(entry,"id"))?.target;
    const slide=parsePart(parts,file,{allBranches:true}),rels=links(file);
    const tree=child(child(slide,"cSld"),"spTree")??descendants(slide,"spTree")[0];
    if(!tree) throw Error("Missing spTree in "+file);
    const owner=n=>id(ancestor(n,shapeTags))??"slide";
    const target=(node,key="id")=>rels.get(relAttr(node,key));
    const shapes=descendants(tree,"cNvPr").map(n=>ancestor(n,shapeTags)).filter(Boolean);
    const objects=shapes.map(o=>[id(o),o.localName,owner(o)]);
    const bodies=descendants(tree,"txBody");
    const text=bodies.map(b=>[owner(b),descendants(b,"t").map(n=>n.textContent).join("")]);
    const paragraphs=bodies.map(b=>[owner(b),children(b,"p").map(p=>
      children(p).map(run=>run.localName==="br"?"\n":descendants(run,"t").map(t=>t.textContent).join("")).join(""))]);
    const images=["blip","svgBlip"].flatMap(tag=>descendants(slide,tag).map(n=>
      [owner(n),tag,...["embed","link"].map(k=>relAttr(n,k)?media(target(n,k)):null)]));
    const imageCrop=descendants(slide,"srcRect").map(n=>[owner(n),canonical(n)]);
    const tables=descendants(tree,"tbl").map(tbl=>[owner(tbl),children(tbl,"tr").map(row=>
      children(row,"tc").map(c=>[["gridSpan","rowSpan","vMerge","hMerge"].map(k=>attr(c,k)),
        descendants(c,"t").map(t=>t.textContent).join("")]))]);
    const charts=["chart","chartEx"].flatMap(tag=>descendants(tree,tag).map(n=>{
      const r=target(n);
      return [owner(n),media(r),r.external?[]:relationships(parts,r.target).map(link=>[link.id,media(link)])];
    }));
    const hyperlinks=["hlinkClick","hlinkHover","hlinkMouseOver"].flatMap(tag=>
      descendants(slide,tag).map(n=>{
        const r=target(n);
        if(relAttr(n,"id")&&!r) throw Error("Missing hyperlink relationship in "+file);
        return [owner(n),tag,canonical(n),r?.target,r?.external];
      }));
    const animations=[...signatures(slide,"timing"),...signatures(slide,"transition")];
    const targets=new Set(descendants(slide,"spTgt").map(n=>attr(n,"spid")));
    const moved={},frames=new Map();
    // Equal frames can be intentional replacements. Flag only new coincidences
    // involving an animated object, never treat this as proof of a playback bug.
    function locate(parent,matrix){
      for(const o of children(parent).filter(n=>shapeTags.has(n.localName))){
        const xf=child(child(o,"spPr")??child(o,"grpSpPr")??o,"xfrm");
        const placement=geometry(xf,matrix);
        if(o.localName==="grpSp") locate(o,placement.children);
        const box=placement.info.visualBox;
        if(!box||!box[2]||!box[3]) continue;
        const key=box.join(",");
        if(!frames.has(key)) frames.set(key,new Set());
        frames.get(key).add(id(o));
      }
    }
    locate(tree,[1,0,0,1,0,0]);
    const coincidences=[...frames.values()].filter(g=>g.size>1&&[...g].some(k=>targets.has(k)))
      .map(g=>[...g].map(k=>"o"+k).sort());
    for(const o of shapes){
      if(!targets.has(id(o))) continue;
      const transforms=[];
      for(let p=o;p;p=ancestor(p,shapeTags)){
        const xf=child(child(p,"spPr")??child(p,"grpSpPr")??p,"xfrm");
        if(xf) transforms.push(canonical(xf));
      }
      moved["o"+id(o)]=digest(transforms);
    }
    const fields={slideOrder:[attr(entry,"id"),file],text,paragraphs,objects,images,imageCrop,
      tables,charts,animations,hyperlinks,notes:speakerNotes(parts,file)};
    return {fields:Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,digest(v)])),
      moved,coincidences,counts:{objects:objects.length,pictures:shapes.filter(o=>o.localName==="pic").length,
        tables:tables.length,charts:charts.length,hyperlinks:hyperlinks.length}};
  });
}

export const strictPreserve=Object.freeze({slideCount:true,slideOrder:true,text:true,paragraphs:false,
  objects:true,images:true,imageCrop:true,tables:true,charts:true,animations:true,hyperlinks:true,notes:true});

export async function compareSource(original,output,preserve=strictPreserve){
  const a=snapshot(await readPresentation(original));
  const b=snapshot(await readPresentation(output));
  const changes=[],motionReview=[];
  const total=slides=>slides.reduce((sum,s)=>{
    for(const [k,v] of Object.entries(s.counts)) sum[k]=(sum[k]??0)+v;
    return sum;
  },{pages:slides.length});
  if(a.length!==b.length) changes.push({field:"slideCount",before:a.length,after:b.length});
  for(let i=0;i<Math.max(a.length,b.length);i++){
    const slide=i+1;
    for(const key of Object.keys(a[i]?.fields??b[i].fields)){
      if(a[i]?.fields[key]!==b[i]?.fields[key]) changes.push({slide,field:key});
    }
    if(!a[i]||!b[i]) continue;
    const ids=Object.keys(a[i].moved).filter(k=>a[i].moved[k]!==b[i].moved[k]);
    const before=new Set(a[i].coincidences.map(g=>g.join(",")));
    const coincident=b[i].coincidences.filter(g=>!before.has(g.join(",")));
    if(ids.length||coincident.length) motionReview.push({slide,ids,...(coincident.length?{coincident}:{})});
  }
  for(const change of changes) change.blocking=!!preserve[change.field];
  return {ok:!changes.some(c=>c.blocking),original:total(a),output:total(b),
    protected:Object.keys(preserve).filter(k=>preserve[k]),changes,motionReview,
    scope:"Direct slide objects and relationships. No master inheritance or playback simulation."};
}
