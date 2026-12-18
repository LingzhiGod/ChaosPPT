import path from "node:path";
import {readFile} from "node:fs/promises";
import {unzipSync,strFromU8} from "fflate";
import {DOMParser} from "@xmldom/xmldom";

export const children=(e,tag)=>Array.from(e?.childNodes ?? []).filter(n=>n.nodeType===1 && (!tag||n.localName===tag));
export const child=(e,tag)=>children(e,tag)[0];
export const descendants=(e,tag)=>Array.from(e?.getElementsByTagNameNS("*",tag) ?? []);
export const attr=(e,key)=>e?.getAttribute(key);
export const bodyText=body=>children(body,"p").map(p=>children(p)
  .map(n=>n.localName==="br"?"\n":descendants(n,"t").map(t=>t.textContent).join("")).join("")).join("\n");

export async function readPresentation(input) {
  let total=0;
  return unzipSync(await readFile(input),{filter:f=>{
    if (!/^ppt\//.test(f.name)) return false;
    total+=f.originalSize;
    if(total>512*1024*1024) throw Error("Presentation exceeds 512 MiB unpacked");
    return true;
  }});
}

export function parsePart(parts,file,{allBranches=false}={}) {
  if (!parts[file]) throw Error("Missing presentation part "+file);
  const doc=new DOMParser().parseFromString(strFromU8(parts[file]),"application/xml").documentElement;
  if(allBranches) return doc;
  // A compatibility fallback and its choice describe the same content.
  // Process nested containers first, preserving repeated events in one branch.
  for(const node of descendants(doc,"AlternateContent").reverse()){
    const selected=child(node,"Fallback")||child(node,"Choice");
    if(!selected) continue;
    for(const member of children(selected)) node.parentNode.insertBefore(member,node);
    node.parentNode.removeChild(node);
  }
  return doc;
}

export function relationships(parts,file) {
  const name=path.posix.join(path.posix.dirname(file),"_rels",path.posix.basename(file)+".rels");
  return (parts[name]?children(parsePart(parts,name),"Relationship"):[])
    .filter(r=>attr(r,"Target"))
    .map(r=>({id:attr(r,"Id"),type:attr(r,"Type"),
      external:attr(r,"TargetMode")==="External",
      target:attr(r,"TargetMode")==="External"?attr(r,"Target"):path.posix.resolve("/",path.posix.dirname(file),attr(r,"Target")).slice(1)}));
}

export function internalLinks(parts,file) {
  return relationships(parts,file).filter(r=>!r.external);
}

export function speakerNotes(parts,file,links=internalLinks(parts,file)) {
  const rel=links.find(r=>r.type?.endsWith("/notesSlide"));
  if(!rel) return "";
  return descendants(parsePart(parts,rel.target),"sp")
    .filter(sp=>attr(descendants(sp,"ph")[0],"type")==="body")
    .map(sp=>bodyText(child(sp,"txBody"))).filter(Boolean).join("\n");
}

export const notesText=({notes,sources=[]})=>[notes,...sources.map(s=>"Source: "+s)].join("\n");
export const normalizeNotes=s=>s.replace(/\r\n?/g,"\n").trim();
