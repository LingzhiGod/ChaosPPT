// Expand into ordinary editable controls. No expressions or template code run.
function instance(item, deck, path, fail, emit, values={index:1,row:1,col:1}) {
  if (!Object.hasOwn(deck.components ?? {},item.component))
    fail(path,"Unknown component " + item.component);
  const {size,layers}=deck.components[item.component];
  const {id,box,anchor,shared,parent}=item;
  emit({kind:"group",id,box,anchor,shared,parent,localSize:size},path);
  for (const [i,child] of layers.entries()) {
    let text=child.text;
    if (text)
      for (const [key,value] of Object.entries(values))
        text=text.replaceAll("{{"+key+"}}",String(value));
    emit({...child,text,parent:id,id:id+"-"+child.id},
      "components."+item.component+".layers."+i);
  }
}

export function expandLayer(item,deck,path,fail,emit) {
  if (item.kind==="use") return instance(item,deck,path,fail,emit);
  if (item.kind!=="grid") return emit(item,path);
  const {rows,cols,gap=0,skip=[],component,fill,radius,anchor}=item;
  const [x,y,w,h]=item.box;
  if (rows*cols>4096) fail(path,"Grid exceeds 4096 positions");
  if (component ? fill || radius!=null : !fill)
    fail(path,"Use either a component or a shape fill for grid cells");
  const omitted=new Set(skip);
  if (omitted.size!==skip.length || skip.some(n=>n>rows*cols) || omitted.size===rows*cols)
    fail(path,"Expected distinct in-range skip positions and at least one visible cell");
  const width=(w-(cols-1)*gap)/cols, height=(h-(rows-1)*gap)/rows;
  if (width<=0 || height<=0) fail(path,"Grid gap exceeds available space");
  // Anchors apply to the outside of the grid, not each individual item.
  const dx=!anchor || anchor==="left" ? 0 : (w-width)*(anchor==="right" ? 1 : .5);
  const dy=!anchor || anchor==="top" ? 0 : (h-height)*(anchor==="bottom" ? 1 : .5);
  for (let i=0;i<rows*cols;i++) {
    const index=i+1;
    if (omitted.has(index)) continue;
    const row=Math.floor(i/cols), col=i%cols;
    const cell={
      id:item.id+"-"+index,anchor,shared:item.shared && item.shared+"-"+index,
      box:[x-dx+col*(width+gap),y-dy+row*(height+gap),width,height],
    };
    if (component) instance({...cell,component},deck,path,fail,emit,{index,row:row+1,col:col+1});
    else emit({...cell,kind:"shape",fill,radius},path);
  }
}

// Resolve only numbered direct instances. A group and its children must never
// become simultaneous animation targets just because their IDs share a prefix.
export function assignActions(slide,tree,key,fail) {
  const batches=slide.animations.map(({target,staggerMs,...motion},i)=>{
    const path=key+".animations."+i;
    const prefix=target.endsWith("-*") ? target.slice(0,-1) : null;
    const targets=prefix ? [...tree.byId.keys()].filter(id=>
      id.startsWith(prefix) && /^[1-9]\d*$/.test(id.slice(prefix.length)))
      .sort((a,b)=>Number(a.slice(prefix.length))-Number(b.slice(prefix.length))) : target.split(",");
    if (!targets.length) fail(path,"No matching targets for " + target);
    if (targets.length!==new Set(targets).size) fail(path,"Duplicate animation target");
    if (staggerMs!=null && !prefix && targets.length===1)
      fail(path,"staggerMs requires a batch of targets");
    return {targets,staggerMs:staggerMs ?? 0,motion,path};
  });
  const expand=batches.some(b=>b.targets.length>1);
  if (expand) batches.sort((a,b)=>a.motion.order-b.motion.order);
  let count=0;
  for (const {targets,staggerMs,motion,path} of batches) {
    for (const [j,id] of targets.entries()) {
      const node=tree.byId.get(id);
      if (!node) fail(path,"Unknown animation target " + id);
      if (count>=256) fail(path,"At most 256 effects per page");
      const event={...motion};
      if (expand) event.order=count;
      // with-previous delays accumulate from the previous start, not step zero.
      if (j>0) Object.assign(event,{trigger:"with-previous",delayMs:staggerMs});
      (node.motion ??= []).push(event);
      count++;
    }
  }
}
