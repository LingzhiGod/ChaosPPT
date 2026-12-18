import {attr,child,children,descendants} from "./presentation-parts.js";

// Preserve each authored effect, even if several effects share a target.
// Only the nearest enclosing preset owns a behavior. Do not simulate playback.
export function readMotion(slide,objects,size,warnings){
  const byId=new Map(objects.map(o=>[o.id,o]));
  const presets=descendants(slide,"cTn").filter(n=>n.hasAttribute("presetID"));
  const effects=new Map(presets.map((p,index)=>[p,{
    index:index+1,id:attr(p,"id"),preset:attr(p,"presetID"),kind:attr(p,"presetClass"),
    trigger:attr(p,"nodeType"),targets:[]
  }]));
  const paths=[];
  for(const target of descendants(slide,"spTgt")){
    const id="o"+attr(target,"spid");
    let path,owner,behavior;
    for(let n=target.parentNode;n;n=n.parentNode){
      if(n.localName==="cBhvr") behavior=n;
      if(n.localName==="animMotion") path=n;
      if(effects.has(n)){owner=effects.get(n);break;}
      if(n.localName==="cond") break; // trigger source, not the animated shape
    }
    if(!owner&&!path) continue;
    const obj=byId.get(id);
    if(!obj) {
      warnings.push({id,code:"MOTION_TARGET_MISSING"});
      continue;
    }
    const motion=obj.motion??={effects:[],paths:[]};
    const box=obj.visualBox??obj.box;
    if(box){
      const [x,y,w,h]=box;
      motion.authoredOffCanvas=x>=size[0]||y>=size[1]||x+w<=0||y+h<=0;
    }
    if(owner&&!owner.targets.includes(id)){
      owner.targets.push(id);
      motion.effects.push(owner.index);
    }
    if(path){
      const duration=attr(child(behavior,"cTn"),"dur");
      const item={target:id,effect:owner?.index,path:attr(path,"path"),origin:attr(path,"origin"),
        editMode:attr(path,"pathEditMode"),durationMs:/^\d+$/.test(duration)?Number(duration):undefined};
      for(const p of children(path)) if(["by","from","to"].includes(p.localName))
        item[p.localName]=[attr(p,"x"),attr(p,"y")];
      paths.push(item);
      motion.paths.push(item);
    }
  }
  return {effects:[...effects.values()],paths};
}

// Select actual source pages by distinct challenges, then break ties by source order.
export function representativePages(slides){
  const stats=slides.map(({id,objects,effects,motion})=>{
    const depths=new Map();
    for(const o of objects) depths.set(o.id,(depths.get(o.group)??0)+1);
    return {id,objects:objects.length,text:objects.reduce((n,o)=>n+(o.text?.length||0),0),
      pictures:objects.filter(o=>o.asset||o.vector).length,
      tables:objects.reduce((n,o)=>n+(o.table?.rows.flat().length||0),0),
      tableText:objects.reduce((n,o)=>n+(o.table?.rows.flat().reduce((m,c)=>m+c.text.length,0)||0),0),
      charts:objects.filter(o=>o.chart).length,
      depth:objects.reduce((n,o)=>Math.max(n,depths.get(o.id)-1),0),effects,paths:motion.paths.length};
  });
  const picks=new Map();
  for(const key of ["tables","tableText","charts","paths","depth","effects","pictures","text","objects"]){
    const best=stats.reduce((a,b)=>a[key]>=b[key]?a:b);
    if(best[key]<=0) continue;
    if(!picks.has(best.id)) picks.set(best.id,{id:best.id,reasons:{}});
    picks.get(best.id).reasons[key]=best[key];
  }
  return [...picks.values()];
}
