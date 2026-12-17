// Resolve tokens before schema validation. No JavaScript or expressions.
const own=(o,k)=>Object.hasOwn(o??{},k);
function resolve(v,env,stack=[]) {
  if(Array.isArray(v)) return v.map(t=>resolve(t,env,stack));
  if(v&&typeof v==="object")
    return Object.fromEntries(Object.entries(v).map(([k,t])=>[k,resolve(t,env,stack)]));
  if(typeof v!=="string") return v;
  function get(name) {
    if(stack.includes(name)) throw Error("Circular variable "+name);
    return resolve(env[name],env,[...stack,name]);
  }
  const key=/^\$(\w+)$/.exec(v)?.[1];
  if(key&&own(env,key)) {
    const value=get(key);
    return typeof value==="string"&&/^-?\d+(\.\d+)?$/.test(value)?Number(value):value;
  }
  return v.replace(/\{\{(\w+)\}\}/g,(m,k)=>own(env,k)?String(get(k)):m);
}

export function templates(raw) {
  // Flatten named variants to ordinary local assets before schema validation.
  if (raw?.assets && Object.values(raw.assets).some(a=>a && typeof a==="object")) {
    const assets=Object.create(null);
    const add=(key,value)=>{
      if(own(assets,key)) throw Error("Duplicate asset "+key);
      assets[key]=value;
    };
    for (const [id,asset] of Object.entries(raw.assets)) {
      if(typeof asset==="string") {add(id,asset);continue;}
      if(!asset || typeof asset.variants!=="object" || !asset.variants || Array.isArray(asset.variants) ||
        Object.keys(asset).some(k=>!["file","variants"].includes(k))) throw Error("Invalid asset "+id);
      add(id,asset.file);
      for (const [variant,file] of Object.entries(asset.variants)) add(id+"-"+variant,file);
    }
    raw={...raw,assets};
  }
  const {theme={},records={},components={},...deck}=raw;
  const styles=raw.styles??{};
  const dynamic=raw.theme||raw.records||Object.values(styles).some(s=>s.extends)||
    Object.values(components).some(c=>c.props||c.variants||c.animations||c.size?.includes("auto")||
      c.layers?.some(l=>l.kind==="use"||l.box?.includes("auto")))||
    raw.slides?.some(s=>s.layers?.some(l=>l.props||l.bind||l.box?.includes("auto")));
  if(!dynamic) return raw;
  function inherit(k,chain=[]) {
    if(chain.includes(k)||!own(styles,k)) throw Error("Invalid base style "+k);
    const {extends:base,...props}=styles[k];
    return {...(base?inherit(base,[...chain,k]):{}),...props};
  }
  deck.styles=resolve(Object.fromEntries(Object.keys(styles).map(k=>[k,inherit(k)])),theme);
  for(const k of ["background","assets"]) if(deck[k]) deck[k]=resolve(deck[k],theme);
  deck.components=Object.create(null);
  let serial=0;
  function expand(layers,env,actions,prefix="",stack=[]) {
    return (layers??[]).map(layer=>{
      const n=resolve(layer,env);
      if(n.kind==="text"||n.kind==="artwork") n.text=String(n.text??"");
      if(n.kind==="text"&&n.box?.includes("auto")) autoText(n,deck.styles);
      if(n.kind!=="use"&&!(n.kind==="grid"&&n.component)) return n;
      const {component:name,variant,bind,props:values={},...use}=n;
      if(!own(components,name)) throw Error("Unknown component "+name);
      if(stack.includes(name)||stack.length>15||serial>=10000) throw Error("Recursive or oversized component "+name);
      const {props={},variants={},animations=[],size,layers:parts,...extra}=components[name];
      if(Object.keys(extra).length) throw Error("Unknown component option "+Object.keys(extra)[0]);
      if(bind&&!own(records,bind)) throw Error("Unknown record "+bind);
      if(variant&&!own(variants,variant)) throw Error("Unknown variant "+variant);
      const local={...theme,...props,...(variant?variants[variant]:{}),...(bind?records[bind]:{}),...values};
      const base=prefix+n.id+"-";
      const id="instance"+(++serial);
      const children=expand(parts,local,n.kind==="grid"?null:actions,base,[...stack,name]);
      const dims=resolve(size,local).map((v,i)=>v==="auto"?
        Math.max(...children.map(c=>c.box[i]+c.box[i+2])):v);
      deck.components[id]={size:dims,layers:children};
      if(animations.length){
        if(!actions||n.kind==="grid") throw Error("Use an animated component as a page instance");
        for(const a of resolve(animations,local))
          actions.push({...a,target:a.target.split(",").map(t=>base+t).join(",")});
      }
      return {...use,component:id,box:use.box?.map((v,i)=>v==="auto"&&i>1?dims[i-2]:v)};
    });
  }
  if(deck.masters) deck.masters=Object.fromEntries(Object.entries(deck.masters).map(([k,v])=>[k,expand(v,theme,null)]));
  deck.slides=deck.slides.map(({layers,animations=[],...s})=>{
    const actions=[];
    return {...resolve(s,theme),layers:expand(layers,theme,actions),animations:[...actions,...resolve(animations,theme)]};
  });
  return deck;
}

// Estimate content extents for planning. The browser still checks overflow.
function autoText(n,styles) {
  const t={...styles[n.style??n.role],...n},size=t.size??32;
  const lines=n.text.split("\n").map(line=>[...line].reduce((sum,c)=>
    sum+(/[\u0020-\u007e]/.test(c)?0.66:1.03)*size,0));
  if(n.box[2]==="auto") n.box[2]=Math.ceil(Math.max(...lines)+size*.3);
  if(n.box[3]==="auto") n.box[3]=Math.ceil(size*(t.line??1.3)*
    lines.reduce((sum,width)=>sum+Math.max(1,Math.ceil(width/n.box[2])),0));
}
