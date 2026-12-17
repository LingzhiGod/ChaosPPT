function sample(points,t) {
  const lengths=points.slice(1).map(([x,y],i)=>Math.hypot(x-points[i][0],y-points[i][1]));
  let d=lengths.reduce((a,b)=>a+b)*t;
  for(const [i,len] of lengths.entries()){
    if(len&&(d<=len||i===lengths.length-1))
      return points[i].map((v,j)=>v+(points[i+1][j]-v)*Math.min(1,d/len));
    d-=len;
  }
  return points.at(-1);
}
export function arrange(parent,items,[x,y,w,h],fail) {
  const {flow,gap=0,weights,track,startAngle=-90,depth=.5,justify="start"}=parent;
  const count=items.length, bad=message=>fail(parent.path,message);
  if(flow==="column"||flow==="row"){
    const row=flow==="row";
    const ratios=weights??items.map(()=>1);
    if(ratios.length!==count) bad("One weight per child required");
    const unit=((row?w:h)-gap*(count-1))/ratios.reduce((a,b)=>a+b);
    if(unit<=0) bad("Gap exceeds available space");
    let cursor=0;
    for(const [i,n] of items.entries()){
      const width=ratios[i]*unit;
      n.box=row?[x+cursor,y,width,h]:[x,y+cursor,w,width];
      cursor+=width+gap;
    }
    return;
  }
  if(items.some(n=>!n.box)) bad("This flow requires child sizes");
  if(flow==="wrap"||flow==="distribute"){
    let line=[],used=0,rowHeight=0,top=y;
    function place(){
      const remain=w-used;
      const extra=justify==="space"&&line.length>1?remain/(line.length-1):0;
      let left=x+(justify==="center"?remain/2:justify==="end"?remain:0);
      for(const n of line){
        n.box=[left,top,n.box[2],n.box[3]];
        left+=n.box[2]+gap+extra;
      }
      top+=rowHeight+gap;
      line=[]; used=0; rowHeight=0;
    }
    for(const n of items){
      const [,,a,b]=n.box;
      if(flow==="wrap"&&line.length&&used+gap+a>w) place();
      used+=a+(line.length?gap:0);
      if(used>w||top+b>y+h) bad("Content exceeds flow bounds");
      line.push(n);rowHeight=Math.max(rowHeight,b);
    }
    place();
    return;
  }
  for(const [i,n] of items.entries()){
    let [,,a,b]=n.box;
    let cx=w/2,cy=h/2;
    const t=count===1 ? .5:i/(count-1);
    if(flow==="along"){
      if(!track) bad("along requires a track");
      [cx,cy]=sample(track,t);
    }
    if(flow==="radial"||flow==="orbit"){
      const theta=(startAngle+360*i/count)*Math.PI/180;
      const factor=flow==="radial"?Math.sqrt((i+1)/count):1;
      cx+=(w-a)/2*factor*Math.cos(theta);
      cy+=(h-b)/2*factor*Math.sin(theta);
    }
    if(flow==="perspective"){
      const f=depth+t*(1-depth);
      a*=f;b*=f;
      if(n.kind==="text") n.size=(n.size??32)*f;
      if(n.radius) n.radius*=f;
      cx=a/2+t*(w-a);cy=b/2+t*t*(h-b);
    }
    n.box=[x+cx-a/2,y+cy-b/2,a,b];
  }
}

export function snap(tree,fail) {
  const visited=new Set(),active=new Set();
  function move(n,dx,dy) {
    const [x,y,w,h]=n.box;
    n.box=[x+dx,y+dy,w,h];
    for(const child of tree.children.get(n.id)??[]) move(child,dx,dy);
  }
  function resolve(n) {
    if(visited.has(n)||!n.near) return;
    if(active.has(n)) fail(n.path,"Circular attachment");
    active.add(n);
    const target=tree.byId.get(n.near);
    if(!target||target.parent!==n.parent) fail(n.path,"Expected a sibling near target");
    resolve(target);
    const [x,y,w,h]=target.box,[a,b,c,d]=n.box,[dx,dy]=n.offset??[0,0];
    const gap=n.gap??0;
    let left=x+(w-c)/2,top=y+(h-d)/2;
    switch(n.side??"right") {
      case "left": left=x-gap-c;break;
      case "right": left=x+w+gap;break;
      case "top": top=y-gap-d;break;
      case "bottom": top=y+h+gap;break;
    }
    move(n,left-a+dx,top-b+dy);
    active.delete(n);visited.add(n);
  }
  for(const n of tree.byId.values()) resolve(n);
}
