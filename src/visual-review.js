const round=v=>Math.round(v*1000)/1000;
const area=n=>n.bounds.width*n.bounds.height;

// Soft spatial distribution of reading material. Small labels still
// contribute even when no single element qualifies as a large subject.
function readingMap(nodes,w,h) {
  const map=Array(48).fill(0);
  for(const n of nodes) {
    if(["title","page-title","h1","footer","page-number"].includes(n.role)) continue;
    const b=n.bounds,text=n.type==="richtext";
    if(!text&&Math.min(b.width/w,b.height/h)<.009) continue;
    const x=Math.max(0,Math.min(5,(b.x+b.width/2)/w*6-.5));
    const y=Math.max(0,Math.min(3,(b.y+b.height/2)/h*4-.5));
    const weight=Math.sqrt(area(n));
    for(const col of new Set([Math.floor(x),Math.ceil(x)]))
      for(const row of new Set([Math.floor(y),Math.ceil(y)]))
        map[(text?0:24)+row*6+col]+=weight*(1-Math.abs(col-x))*(1-Math.abs(row-y));
  }
  const norm=Math.hypot(...map);
  return norm?map.map(n=>round(n/norm)):null;
}

function similarReadings(rows,push) {
  const used=new Set();
  for(const a of rows){
    if(!a.visual.reading||used.has(a)) continue;
    const group=rows.filter(b=>!used.has(b)&&b.visual.reading&&
      a.visual.reading.reduce((score,x,i)=>score+x*b.visual.reading[i],0)>.9);
    if(group.length<3||group.every(b=>b.visual.composition&&b.visual.composition===a.visual.composition)
        ||a.purpose&&group.every(b=>b.purpose===a.purpose)) continue;
    push("SIMILAR_READING_LAYOUT",group);
    group.forEach(b=>used.add(b));
  }
  const list=rows.filter(r=>r.visual.textAndRules);
  if(list.length>=3&&!(list[0].purpose&&list.every(r=>r.purpose===list[0].purpose)))
    push("TEXT_AND_RULES",list);
}

// Signals are weak evidence. Never block export or infer topic or style.
export function composition(scene,design) {
  const {width:w,height:h}=scene.size;
  const nodes=scene.nodes.filter(n=>!n.master&&area(n)>0);
  const words=nodes.filter(n=>n.type==="richtext"&&n.text.trim());
  const letters=words.reduce((sum,n)=>sum+[...n.text].length,0);
  const total=w*h;
  const body=nodes.filter(n=>area(n)<total*.94);
  const mass=body.reduce((a,n)=>a+area(n),0);
  const graphic=body.filter(n=>n.type!=="richtext");
  const textArea=words.reduce((sum,n)=>sum+area(n),0);
  const sizes=words.map(n=>n.style.fontSize).sort((a,b)=>a-b);
  const center=["x","y"].map((k,i)=>round(body.reduce((a,n)=>
    a+area(n)*(n.bounds[k]+n.bounds[i?"height":"width"]/2),0)/(mass||1)/(i?h:w)));
  const dominant=Math.max(0,...body.map(area))/(mass||1);
  const hints=[];
  const hint=(code,metrics)=>hints.push({code,...metrics});
  if(words.length>=4&&letters>60&&sizes.at(-1)<sizes[Math.floor(sizes.length/2)]*1.2)
    hint("LOW_VISUAL_HIERARCHY",{range:[sizes[0],sizes.at(-1)]});
  if(textArea/total>.47&&letters>180&&textArea>mass*.7)
    hint("TEXT_HEAVY",{characters:letters,coverage:round(textArea/total)});
  if(body.length>=5&&dominant<.18&&words.length>1&&nodes.length===body.length)
    hint("WEAK_VISUAL_FOCUS",{largestShare:round(dominant)});
  if(body.length>=3&&nodes.length===body.length&&mass/total>.1&&Math.hypot(center[0]-.5,center[1]-.5)>.32)
    hint("VISUAL_IMBALANCE",{center});
  const decor=graphic.filter(n=>["decoration","ornament"].includes(n.role));
  if(decor.reduce((sum,n)=>sum+area(n),0)>mass*.45&&words.length)
    hint("DECORATION_OVERUSE",{objects:decor.map(n=>n.controlId).slice(0,5)});
  const signature=ns=>ns.map(n=>{
    const {x,y,width,height}=n.bounds;
    return [n.type??"group",...[(x+width/2)/w,(y+height/2)/h,width/w,height/h]
      .map(v=>Math.round(v*5))].join(",");
  }).sort().join("|");
  const main=body.filter(n=>area(n)>total*.035);
  const groups=(scene.groups??[]).filter(n=>!n.master);
  return {hints,center,dominant:round(dominant),
    reading:readingMap(body,w,h),
    textAndRules:words.length>=5&&letters>=40&&graphic.length>0&&
      nodes.length===body.length&&graphic.every(n=>n.type==="shape"&&
        Math.min(n.bounds.width/w,n.bounds.height/h)<.009),
    composition:main.length>=2?signature(main):null,
    components:groups.length>=2?signature(groups):null,
    continuous:design?.transition?.effect==="morph"};
}

export function visualAdvice(rows,partial) {
  const result=[];
  const push=(code,rows,metrics={})=>result.push({code,slides:rows.map(r=>r.id),...metrics});
  for (const r of rows) for (const {code,...extra} of r.visual?.hints??[]) push(code,[r],extra);
  if(partial) return result;
  const active=rows.filter(r=>r.visual&&!r.visual.continuous&&!r.compare);
  similarReadings(active,push);
  for (const [field,code] of [["composition","REPEATED_COMPOSITION"],["components","REPEATED_COMPONENT_PATTERN"]]) {
    const patterns=new Map();
    for(const r of active) {
      const key=r.visual[field];
      if(!key) continue;
      if(!patterns.has(key)) patterns.set(key,[]);
      patterns.get(key).push(r);
    }
    for(const group of patterns.values()) if(group.length>=3&&
      !(group[0].purpose&&group.every(r=>r.purpose===group[0].purpose))) push(code,group);
    const subset=active.filter(r=>r.visual[field]);
    if(field==="composition"&&subset.length>=5&&patterns.size/subset.length<.45&&
       !(subset[0].purpose&&subset.every(r=>r.purpose===subset[0].purpose)))
      push("LOW_LAYOUT_VARIETY",subset,{distinct:patterns.size});
  }
  return result;
}

// Estimate contrast-weighted center and a compact color histogram. The
// reference is only decoded for review and never enters exported assets.
async function measure(data) {
  const img=new Image();
  img.src=data;
  await img.decode();
  const w=64,h=36,canvas=document.createElement("canvas");
  canvas.width=w;canvas.height=h;
  const ctx=canvas.getContext("2d");
  ctx.fillStyle="white";ctx.fillRect(0,0,w,h);
  ctx.drawImage(img,0,0,w,h);
  const pixels=ctx.getImageData(0,0,w,h).data,colors={},zones=Array(12).fill(0);
  let sx=0,sy=0,mass=0;
  for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
    const i=(y*w+x)*4;
    let weight=1,key="";
    for(let k=i;k<i+3;k++) {
      if(x) weight+=Math.abs(pixels[k]-pixels[k-4]);
      if(y) weight+=Math.abs(pixels[k]-pixels[k-4*w]);
      key+=Math.floor(pixels[k]/32).toString(16);
    }
    colors[key]=(colors[key]??0)+1;
    zones[Math.floor(y/12)*4+Math.floor(x/16)]+=weight;
    sx+=(x+.5)*weight; sy+=(y+.5)*weight; mass+=weight;
  }
  return {size:[img.width,img.height],center:[sx/mass/w,sy/mass/h],
    zones:zones.map(v=>v/mass),colors,samples:w*h};
}

export async function compareFrame(page,design,project,step,visible,bytes,mime,png) {
  const {width,height}=project.manifest.size;
  const {id,fidelity="adapt",expect=[]}=design.slide;
  const result={id,step:step??"static",fidelity,objects:[],hints:[]};
  const tolerance={faithful:.045,adapt:.15,free:.32}[fidelity];
  const hint=(code,details)=>result.hints.push({code,slides:[id],step:result.step,...details});
  const nodes=design.nodes.filter(n=>!visible||visible.includes(n.id));
  result.layers=nodes.map(n=>({id:n.id,box:n.box,plane:n.plane,asset:n.file}));
  const palette=data=>Object.entries(data.colors).sort((a,b)=>b[1]-a[1]).slice(0,6)
    .map(([k,v])=>["#"+[...k].map(c=>(Number(c)*32+16).toString(16)).join(""),round(v/data.samples)]);
  if(bytes){
    const ref=await page.evaluate(measure,"data:image/"+mime+";base64,"+bytes.toString("base64"));
    const output=await page.evaluate(measure,"data:image/png;base64,"+png.toString("base64"));
    const delta=round(Math.hypot(...output.center.map((v,i)=>v-ref.center[i])));
    const zones=round(output.zones.reduce((a,v,i)=>a+Math.abs(v-ref.zones[i]),0)/2);
    const color=round(1-Object.entries(ref.colors).reduce((s,[k,v])=>s+Math.min(v,output.colors[k]??0),0)/ref.samples);
    const compact=d=>({size:d.size,center:d.center.map(round),zones:d.zones.map(round),palette:palette(d)});
    result.reference=compact(ref); result.actual=compact(output);
    result.delta={center:delta,composition:zones,palette:color};
    if(delta>tolerance*1.4||zones>tolerance+.19) hint("REFERENCE_STRUCTURE_LOSS",{delta,zones});
    if(color>.48+tolerance) hint("STYLE_DRIFT",{paletteDistance:color});
  }
  let prior=-1;
  for(const item of expect.filter(e=>e.step===step)) {
    const index=nodes.findIndex(n=>n.id===item.id),n=nodes[index];
    const row={expected:item,actual:result.layers[index]??null};
    result.objects.push(row);
    const file=project.design.deck.assets[item.asset]??item.asset;
    if(!n||item.asset&&n.file!==file) hint("REFERENCE_ASSET_LOSS",{element:item.id,expected:file});
    if(!n) continue;
    row.delta=n.box.map((v,i)=>round((v-item.box[i])/(i%2?height:width)));
    row.orderChanged=index<prior;
    prior=Math.max(prior,index);
    if(row.orderChanged||item.plane&&item.plane!==n.plane||row.delta.some(d=>Math.abs(d)>tolerance))
      hint("REFERENCE_STRUCTURE_LOSS",{element:item.id,delta:row.delta,orderChanged:row.orderChanged});
  }
  return result;
}
