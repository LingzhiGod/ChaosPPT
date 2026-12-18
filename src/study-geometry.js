import {attr,child} from "./presentation-parts.js";

// [a,b,c,d,e,f] maps (x,y) to (ax+cy+e,bx+dy+f). Apply right first.
function multiply([a,b,c,d,e,f],[g,h,i,j,k,l]){
  return [a*g+c*h,b*g+d*h,a*i+c*j,b*i+d*j,a*k+c*l+e,b*k+d*l+f];
}
const translate=(x,y)=>[1,0,0,1,x,y];
const flag=v=>["1","true","on"].includes(v);
function bounds([a,b,c,d,e,f],w,h){
  const x=[0,a*w,c*h,a*w+c*h],y=[0,b*w,d*h,b*w+d*h];
  return [e+Math.min(...x),f+Math.min(...y),Math.max(...x)-Math.min(...x),
    Math.max(...y)-Math.min(...y)].map(Math.round);
}

export function geometry(xf,parent){
  const off=child(xf,"off"),ext=child(xf,"ext");
  const rotate=Number(attr(xf,"rot")||0)/60000;
  const flipH=flag(attr(xf,"flipH")),flipV=flag(attr(xf,"flipV"));
  const info={rotate,...(flipH?{flipH}:{}),...(flipV?{flipV}:{})};
  if(!off||!ext) return {info,children:parent};
  const x=+attr(off,"x"),y=+attr(off,"y"),w=+attr(ext,"cx"),h=+attr(ext,"cy");
  const angle=rotate*Math.PI/180,s=Math.sin(angle),c=Math.cos(angle);
  const dx=flipH?-1:1,dy=flipV?-1:1;
  const local=multiply(translate(x+w/2,y+h/2),
    multiply([c*dx,s*dx,-s*dy,c*dy,0,0],translate(-w/2,-h/2)));
  const world=multiply(parent,local);
  // Preserve the object's unrotated frame. Supply post-rotation bounds separately.
  info.box=bounds(multiply(parent,translate(x,y)),w,h);
  info.visualBox=bounds(world,w,h);
  const o=child(xf,"chOff"),e=child(xf,"chExt");
  if(!(+attr(e,"cx")&&+attr(e,"cy"))) return {info,children:parent};
  const scale=[w/attr(e,"cx"),0,0,h/attr(e,"cy"),0,0];
  return {info,children:multiply(world,multiply(scale,translate(-attr(o,"x"),-attr(o,"y"))))};
}
