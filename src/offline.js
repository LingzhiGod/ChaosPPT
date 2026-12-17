import {readFile} from "node:fs/promises";
import path from "node:path";
import {engineRoot,safeFile} from "./project.js";

const read = file=>readFile(path.join(engineRoot,file),"utf8");
const uri = (type,bytes)=>"data:"+type+";base64,"+Buffer.from(bytes).toString("base64");
const types={".png":"png",".jpeg":"jpeg",".jpg":"jpeg",".webp":"webp",
  ".gif":"gif",".svg":"svg+xml",".avif":"avif",".bmp":"bmp"};

// Package the live player and its actual motion module. Images are stored
// once per input path and referenced by index, even across inherited pages.
export async function offlineDeck(project, temp, images, isStatic) {
  const {root, design}=project;
  const {title,size,render}=project.manifest;
  const manifest={title,size,render,fonts:[],slides:project.manifest.slides.map(
    ({id,title,transition})=>({id,title,transition:isStatic?undefined:transition}))};
  const contract=uri("text/javascript",await read("src/motion/contract.js"));
  const browser=(await read("src/motion/browser.js")).replace('"./contract.js"', '"'+contract+'"');
  const player=(await read("assets/player.js")).replace('"/__engine/motion/contract.js"', '"'+contract+'"');
  const head='<style>'+await read("assets/runtime.css")+
    ':root{--slide-width:'+size.width+'px;--slide-height:'+size.height+'px}</style>'+
    '<script>'+await read("src/browser-runtime.js")+'</script>'+
    '<script type="module">'+browser+'</script>';
  const assets=[],slides=[],files=new Map();
  for(const image of images) {
    if(isStatic) {
      const idx=assets.push(uri("image/png",await readFile(path.join(temp,image.file))))-1;
      slides.push('<section class="slide" style="padding:0"><img src="asset:'+idx+
        '" style="width:100%;height:100%"></section>');
      continue;
    }
    const page=design.pages.get(image.id);
    for(const file of page.nodes.flatMap(n=>[n.file,...(n.resources||[])])) {
      if(!file || files.has(file)) continue;
      const type=types[path.extname(file).toLowerCase()];
      if(!type) throw Error("Unsupported offline image: "+file);
      files.set(file,assets.length);
      assets.push(uri("image/"+type,await readFile(await safeFile(root,file))));
    }
    // Only compiler-owned image tags are rewritten. Text was HTML-escaped.
    slides.push(page.html.replace(/^<!doctype html>/i,"")
      .replace(/style="[^"]+"/g,style=>style.replace(/url\(([^)]+)\)/g,(_,src)=>
        "url(asset:"+files.get(decodeURIComponent(src))+")"))
      .replace(/<img ([^>]*?)src="([^"]+)"/g,(_,attrs,src)=>{
        const index=files.get(decodeURIComponent(src));
        if(index===undefined) throw Error("Missing offline image "+src);
        return '<img src="asset:'+index+'" '+attrs;
      }));
  }
  const data=JSON.stringify({manifest,assets,slides,head}).replaceAll("<","\\u003c");
  const html=(await read("assets/player.html"))
    .replace("<body>",'<body class="present">')
    .replace("演示 / F","目录 / F")
    .replace("</head>",'<style>body{grid-template-rows:minmax(0,1fr) 54px}header{display:none}'+
      '@media(max-width:800px){#status{display:none}}</style></head>')
    .replace('<script type="module" src="/__engine/player.js"></script>',()=>
      '<script id="offline-deck" type="application/json">'+data+'</script>'+
      '<script type="module">'+player.replaceAll("</script","<\\/script")+'</script>');
  return Buffer.from(html);
}
