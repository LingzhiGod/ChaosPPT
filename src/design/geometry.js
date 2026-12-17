// Declarative geometry is lowered to ordinary editable shapes and text.
const center=([x,y,w,h])=>[x+w/2,y+h/2];
function segment([ax,ay],[bx,by],width,path,fail) {
  const length=Math.hypot(bx-ax,by-ay);
  if (length<1 || length>32768) fail(path,"Invalid segment length");
  return {box:[(ax+bx-length)/2,(ay+by-width)/2,length,width],
    rotate:Math.atan2(by-ay,bx-ax)*180/Math.PI};
}

export function expandGeometry(item,path,fail,emit,existing) {
  const {kind,id,width,color}=item;
  if (kind==="path") {
    if (item.grid || item.end) {
      if (item.points || !item.grid || !item.end)
        fail(path,"Use either points or grid and end for a path");
      const chain=[];
      let at=item.end;
      while(at) {
        const node=existing.get(item.grid+"-"+at);
        if (node?.cell?.grid!==item.grid || chain.length>=4096)
          fail(path,"Missing path cell "+at);
        chain.push(node.id);
        if (!node.cell.parent && node.cell.distance!==0)
          fail(path,"Incomplete predecessor chain at cell "+at);
        at=node.cell.parent;
      }
      if (chain.length<2) fail(path,"Path must span at least two cells");
      chain.reverse();
      for (let i=1;i<chain.length;i++) {
        emit({id:id+"-"+i,kind:"shape",fill:color,route:id,
          box:[0,0,1,width],link:[chain[i-1],chain[i]]},path);
      }
      return true;
    }
    if (!item.points) fail(path,"Missing path points");
    if (typeof item.points==="string") fail(path,"Load points through loadProject");
    for (let i=1;i<item.points.length;i++) {
      emit({id:id+"-"+i,kind:"shape",fill:color,route:id,
        ...segment(item.points[i-1],item.points[i],width,path,fail)},path);
    }
    return true;
  }
  if (kind==="connect") {
    emit({kind:"shape",id,fill:color,box:[0,0,1,width],link:[item.from,item.to]},path);
    return true;
  }
  if (kind!=="graph") return false;
  const {nodes,edges,box:[x,y,w,h],diameter:d}=item;
  const adj=new Map(nodes.map(n=>[n,new Set()]));
  if (adj.size!==nodes.length) fail(path,"Duplicate graph node");
  const degree=new Map(nodes.map(n=>[n,0]));
  for (const [a,b] of edges) {
    if (!adj.has(a)||!adj.has(b)||a===b||adj.get(a).has(b))
      fail(path,"Invalid graph edge "+a+"-"+b);
    adj.get(a).add(b);
    adj.get(b).add(a);
    degree.set(b,degree.get(b)+1);
  }
  // Multi-source breadth first layout. Seed cyclic/disconnected components
  // from their first unplaced vertex, preserving the declared order.
  const depth=new Map(), columns=[];
  let queue=nodes.filter(n=>!degree.get(n));
  while(depth.size<nodes.length) {
    if (!queue.length) queue=[nodes.find(n=>!depth.has(n))];
    for(const n of queue) depth.set(n,0);
    for(const n of queue) {
      const level=depth.get(n);
      (columns[level] ??= []).push(n);
      for(const neighbor of adj.get(n)) if (!depth.has(neighbor)) {
        depth.set(neighbor,level+1);
        queue.push(neighbor);
      }
    }
    queue=[];
  }
  if (w<columns.length*d || h<Math.max(...columns.map(c=>c.length))*d)
    fail(path,"Graph box too small for node diameter");
  for (const [i,[a,b]] of edges.entries()) {
    emit({kind:"shape",id:id+"-edge-"+(i+1),fill:item.stroke,
      box:[0,0,1,width],link:[id+"-"+a,id+"-"+b]},path);
  }
  for (const [col,names] of columns.entries()) {
    const left=x+(w-d)*(columns.length===1 ? .5 : col/(columns.length-1));
    for (const [row,name] of names.entries()) {
      const node=id+"-"+name;
      const top=y+h*(row+.5)/names.length-d/2;
      emit({kind:"shape",id:node,box:[left,top,d,d],fill:item.fill,radius:d/2},path);
      emit({kind:"text",id:node+"-label",box:[left,top,d,d],labelFor:node,
        text:name,color,align:"center",valign:"center",weight:700,
        size:Math.min(d*.48,d*1.2/name.length)},path);
    }
  }
  return true;
}

// Intersection of a center ray with a circle or axis-aligned frame.
function endpoint(node,other,path,fail) {
  const [x,y]=center(node.box),[tx,ty]=center(other.box);
  const dx=tx-x,dy=ty-y,w=node.box[2],h=node.box[3];
  if (!dx&&!dy) fail(path,"Coincident connector endpoints");
  const ratio=node.radius>=Math.max(w,h)/2
    ? .5/Math.hypot(dx/w,dy/h)
    : .5/Math.max(Math.abs(dx)/w,Math.abs(dy)/h);
  return [x+dx*ratio,y+dy*ratio,ratio];
}

export function positionGeometry(tree,camera,size,fail) {
  const nodes=[...tree.byId.values()];
  if (camera) {
    const {scale,move:[dx,dy],focus}=camera;
    const target=tree.byId.get(focus);
    if (focus && (!target || target.master || target.link)) fail("camera","Invalid focus "+focus);
    const [cx,cy]=size.map(v=>v/2);
    const [ax,ay]=target?center(target.box):[cx,cy];
    for (const n of nodes) {
      if (n.master) continue;
      const [x,y,w,h]=n.box;
      n.box=[cx+dx+(x-ax)*scale,cy+dy+(y-ay)*scale,w*scale,h*scale];
      if (n.radius) n.radius*=scale;
      if (n.kind==="text") n.size=(n.size ?? 32)*scale;
    }
  }
  for(const n of nodes) if(n.labelFor) {
    const parent=tree.byId.get(n.labelFor);
    if (!parent) fail(n.path,"Missing graph node "+n.labelFor);
    n.size*=Math.min(parent.box[2]/n.box[2],parent.box[3]/n.box[3]);
    n.box=[...parent.box];
  }
  for(const n of nodes) if(n.link) {
    const [a,b]=n.link.map(id=>tree.byId.get(id));
    if (!a||!b||a.link||b.link) fail(n.path,"Invalid connector "+n.link.join(" - "));
    if (n.route) {
      Object.assign(n,segment(center(a.box),center(b.box),n.box[3],n.path,fail));
      continue;
    }
    const start=endpoint(a,b,n.path,fail),end=endpoint(b,a,n.path,fail);
    if (start[2]+end[2]>=1) fail(n.path,"Overlapping connector endpoints");
    Object.assign(n,segment(start,end,n.box[3],n.path,fail));
  }
}
