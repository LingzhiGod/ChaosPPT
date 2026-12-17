const keys=["opacity","stroke","gradient","shadow","innerShadow","glow","polygon",
  "curve","corners","texture","mask","clip","bevel","blend","slice","region"];
export function urlPath(file) {
  return file.split("/").map(s=>encodeURIComponent(s).replace(/[()']/g,c=>"%"+c.charCodeAt(0).toString(16))).join("/");
}
function rgba(hex,opacity) {
  const value=hex.slice(1);
  const full=value.length===3?[...value].map(c=>c+c).join(""):value;
  return "rgba("+full.match(/../g).map(v=>parseInt(v,16)).join(",")+","+opacity+")";
}
function outline(n,bad) {
  const [,,w,h]=n.box;
  if(n.corners) {
    const [a,b,c,d]=n.corners.map(v=>Math.min(v,w/2,h/2));
    return [["M",a,0],["L",w-b,0],["Q",w,0,w,b],["L",w,h-c],["Q",w,h,w-c,h],
      ["L",d,h],["Q",0,h,0,h-d],["L",0,a],["Q",0,0,a,0],["Z"]];
  }
  if(n.polygon) return [...n.polygon.map(([x,y],i)=>[i?"L":"M",x*w/100,y*h/100]),["Z"]];
  if(n.curve!=null) {
    const tokens=n.curve.match(/[MLQCZ]|-?(?:\d+\.?\d*|\.\d+)/g)??[];
    if(n.curve.replace(/[MLQCZ]|-?(?:\d+\.?\d*|\.\d+)|[\s,]/g,"")) bad("Invalid curve syntax");
    const commands=[];
    while(tokens.length){
      const op=tokens.shift(), count={M:2,L:2,Q:4,C:6,Z:0}[op];
      if(count===undefined||(!commands.length&&op!=="M")) bad("Use absolute M L Q C Z commands");
      const coords=tokens.splice(0,count).map(Number);
      if(coords.length!==count||coords.some(v=>!Number.isFinite(v)||v<0||v>100))
        bad("Curve coordinates must be percentages in 0..100");
      commands.push([op,...coords.map((v,i)=>v*(i%2?h:w)/100)]);
    }
    if(commands.length<3||commands.at(-1)[0]!=="Z") bad("Close a filled curve with Z");
    return commands;
  }
}

// Select an explicit representation before browser layout. Native geometry
// and the preview share the same commands in local CSS pixels.
export function planPaint(n,deck,fail) {
  const props=Object.fromEntries(keys.filter(k=>n[k]!=null).map(k=>[k,n[k]]));
  if(!Object.keys(props).length) return;
  const bad=msg=>fail(n.path,n.id+": "+msg);
  const image=!!n.file,shape=n.kind==="shape";
  if(!shape&&!image&&!(n.kind==="text"&&Object.keys(props).every(k=>k==="opacity"||k==="stroke")))
    bad("Use a separate shape or image for visual effects");
  if(n.opacity===0) bad("Remove invisible objects or use an entrance animation");
  if(n.blend&&!n.texture) bad("blend requires an object-local texture");
  if((n.slice||n.region)&&!image) bad("slice and region require an image");
  if(image&&(n.texture||n.gradient||n.shadow||n.glow||n.innerShadow||n.stroke||n.bevel))
    bad("Use a separate backing shape for image surface effects");
  if(n.slice&&n.region||n.visible&&(n.region||n.slice)) bad("Choose one of slice, region or visible");
  if([n.polygon,n.curve,n.corners,n.clip,n.radius].filter(Boolean).length>1)
    bad("Use one contour per object");
  if(n.region) {
    const [x,y,w,h]=n.region;
    if(!w||!h||x+w>1.000001||y+h>1.000001) bad("Atlas region exceeds image bounds");
  }
  const commands=outline(n,bad);
  if(n.polygon?.some(p=>p.some(v=>v<0||v>100))) bad("Use percentage polygon coordinates");
  if((commands||n.clip)&&(n.shadow||n.glow||n.innerShadow||n.stroke||n.bevel))
    bad("Put contour effects on a separate layer");
  const raster=!!(image||n.texture||n.mask||n.clip||n.bevel);
  if(raster&&(n.shadow||n.glow)) bad("Put exterior shadows on a separate native shape");
  const css={}, alpha=n.opacity??1;
  if(n.opacity!=null) {
    if(image||raster) css.opacity=alpha;
    else {
      if(n.fill) css["background-color"]=rgba(n.fill,alpha);
      if(n.kind==="text") css.color=rgba(n.color??"#172522",alpha);
    }
  }
  if(n.stroke) css.border=n.stroke[0]+"px solid "+rgba(n.stroke[1],raster?1:alpha);
  if(n.gradient) {
    const [angle,a,b]=n.gradient;
    css["background-image"]="linear-gradient("+angle+"deg,"+a+","+b+")";
    if(!raster&&alpha<1) {
      css.opacity=alpha;
      if(n.stroke) css.border=n.stroke[0]+"px solid "+n.stroke[1];
    }
  }
  const shadows=[];
  for(const k of ["shadow","innerShadow"]) if(n[k]){
    const [x,y,r,c,o]=n[k];
    shadows.push((k==="innerShadow"?"inset ":"")+x+"px "+y+"px "+r+"px "+rgba(c,o));
  }
  if(n.glow) shadows.push("0 0 "+n.glow[0]+"px "+rgba(n.glow[1],n.glow[2]));
  if(n.bevel) shadows.push("inset "+n.bevel+"px "+n.bevel+"px "+n.bevel+"px #ffffff88",
    "inset -"+n.bevel+"px -"+n.bevel+"px "+n.bevel+"px #00000055");
  if(shadows.length) css["box-shadow"]=shadows.join(",");
  if(commands) css["clip-path"]="path('"+commands.map(c=>c.join(" ")).join(" ")+"')";
  if(n.clip) css["clip-path"]=n.clip==="ellipse"?"ellipse(50% 50%)":"polygon(50% 0,100% 50%,50% 100%,0 50%)";
  const resources=[];
  function url(ref) {
    const file=Object.hasOwn(deck.assets,ref)?deck.assets[ref]:ref;
    resources.push(file);
    return "url("+urlPath(file)+")";
  }
  if(n.texture) {
    css["background-image"]=[url(n.texture),css["background-image"]].filter(Boolean).join(",");
    css["background-blend-mode"]=n.blend||"normal";
  }
  if(n.mask) {css["mask-image"]=url(n.mask);css["mask-size"]="100% 100%";}
  if(n.slice) {
    css["border-style"]="solid";
    css["border-width"]=n.slice.map(v=>v+"px").join(" ");
    css["border-image"]=urlPathImage(n.file)+" "+n.slice.join(" ")+" fill stretch";
  }
  if(n.region) {
    const [x,y,w,h]=n.region;
    css["background-image"]=urlPathImage(n.file);
    css["background-size"]=100/w+"% "+100/h+"%";
    css["background-position"]=(w===1?0:100*x/(1-w))+"% "+(h===1?0:100*y/(1-h))+"%";
  }
  function urlPathImage(file){resources.push(file);return "url("+urlPath(file)+")";}
  n.resources=resources;
  n.paint={mode:raster?"local-image":"native",props,commands};
  n.css=css;
}
