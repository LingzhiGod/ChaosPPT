// Sequence is intentional information. Variant-level majorities cannot see a flash.
export function luminance(value){
  if(!/^#?[0-9a-f]{6}$/i.test(value)) return null;
  const [r,g,b]=value.replace("#","").match(/../g).map(pair=>{
    const x=parseInt(pair,16)/255;
    return x<=.04045?x/12.92:((x+.055)/1.055)**2.4;
  });
  return .2126*r+.7152*g+.0722*b;
}
const hex=c=>c.replace(/^#/,"").toUpperCase();
export function themeReview(rows,{policy="auto",boundaries=[],variants=[],palette=[]}={}){
  const planned=new Set(boundaries);
  const colors=new Set(palette.map(hex));
  const pages=rows.map(r=>{
    const light=luminance(r.background);
    return {...r,light,tone:light==null?null:light<.28?"dark":"light"};
  });
  const changes=[],isolated=[],drift=[],unknown=[],unexpected=[];
  let measured=0;
  for(const [i,p] of pages.entries()){
    const prev=pages[i-1],next=pages[i+1];
    if(variants.length&&!variants.includes(p.variant??"default")) unknown.push(p.id);
    const observed=[p.background,...(p.textColors||[])].filter(c=>luminance(c)!=null).map(hex);
    const outside=observed.filter(c=>!colors.has(c));
    if(colors.size&&outside.length) drift.push({id:p.id,colors:[...new Set(outside)]});
    if(!prev||p.index!==prev.index+1) continue;
    const delta=p.tone&&prev.tone?Math.abs(p.light-prev.light):null;
    if(delta!==null) measured++;
    const switched=(p.variant??"default")!==(prev.variant??"default")||
      (delta!=null&&p.tone!==prev.tone&&delta>.18);
    if(!switched&&!(delta>.42)) continue;
    const allowed=policy==="free"||planned.has(p.id);
    changes.push({from:prev.id,to:p.id,delta:delta==null?null:+delta.toFixed(3),allowed});
    if(allowed) continue;
    if(policy==="single"||policy==="section") unexpected.push(p.id);
    if(delta>.42&&next?.index===p.index+1&&next.tone&&prev.tone===next.tone&&
       p.tone!==next.tone&&Math.abs(p.light-next.light)>.42&&!planned.has(next.id)) isolated.push(p.id);
  }
  const advice=[];
  const push=(code,slides,extra={})=>{if(slides.length) advice.push({code,slides,...extra});};
  const unplanned=changes.filter(c=>!c.allowed);
  const visible=unplanned.filter(c=>c.delta>.18);
  if(visible.length>=3&&visible.length/Math.max(1,pages.length-1)>.3)
    push("THEME_SWITCH_FREQUENCY",visible.map(c=>c.to),{count:visible.length});
  push("BACKGROUND_LUMINANCE_JUMP",unplanned.filter(c=>c.delta>.42).map(c=>c.to));
  push("ISOLATED_THEME_PAGE",isolated);
  push("UNPLANNED_VARIANT",[...new Set([...unknown,...unexpected])]);
  push("GLOBAL_PALETTE_DRIFT",drift.map(d=>d.id),{observed:drift});
  return {advice,summary:{policy,measured,switches:changes.length,changes}};
}
