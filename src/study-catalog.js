import {mkdir,writeFile} from "node:fs/promises";
import path from "node:path";
import {imageSize} from "image-size";

// Generated paths and numeric styles only. Never insert document markup.
function preview(file,use){
  const {l=0,r=0,t=0,b=0}=use.crop||{},w=1-l-r,h=1-t-b;
  const [, ,bw,bh]=use.box||[];
  if(!(bw>0&&bh>0&&w>0&&h>0)) return '<img loading="lazy" src="'+file+'">';
  return '<div style="aspect-ratio:'+bw+'/'+bh+';max-width:'+180*bw/bh+'px">'+
    '<img loading="lazy" src="'+file+'" style="position:absolute;width:'+100/w+'%;height:'+100/h+
    '%;left:'+(-100*l/w)+'%;top:'+(-100*t/h)+'%"></div>';
}

export async function writeCatalog(dest,slides,assets,parts,size,representatives){
  const media=new Map(),pages=[],cards=[];
  for(const [part,file] of assets){
    const item={file,uses:[]};
    try{
      const {width,height}=imageSize(parts[part]);
      item.size=[width,height];
    }catch {item.warning="UNKNOWN_DIMENSIONS";}
    media.set(file,item);
  }
  const counts={tables:0,charts:0,crops:0,vectors:0,notesPages:0,effects:0,warnings:0};
  const write=(file,value)=>writeFile(path.join(dest,file),JSON.stringify(value,null,2));
  await mkdir(path.join(dest,"pages"));
  for(const slide of slides){
    const {id,objects,notes,effects,warnings}=slide;
    const file="pages/"+id+".json";
    const page={id,file,objects:objects.length,effects,notes:!!notes.trim(),tables:[],charts:[],media:[],warnings};
    counts.effects+=effects;
    counts.warnings+=warnings.length;
    if(page.notes) counts.notesPages++;
    for(const obj of objects){
      if(obj.table){page.tables.push(obj.id);counts.tables++;}
      if(obj.chart){page.charts.push(obj.id);counts.charts++;}
      const {asset,vector,box,crop}=obj;
      if(crop) counts.crops++;
      for(const f of new Set([asset,vector].filter(Boolean))){
        media.get(f).uses.push({slide:id,object:obj.id,box,crop,...(f===asset?{vector}:{fallback:asset})});
        if(!page.media.includes(f)) page.media.push(f);
      }
    }
    pages.push(page);
    await write(file,slide);
  }
  for(const {file,size:dims,uses,warning} of media.values()){
    if(file.endsWith(".svg")) counts.vectors++;
    if(warning) counts.warnings++;
    const name=file.slice(6);
    cards.push('<section><img loading="lazy" src="'+file+'"><h3>'+name+' · '+(dims?.join(" × ")||"尺寸未知")+'</h3>'+
      uses.map(u=>'<p><a href="pages/'+u.slide+'.json">'+u.slide+'</a> '+u.object.replace(/[^a-zA-Z0-9_-]/g,'')+
        (u.vector||u.fallback?' ↔ '+(u.vector||u.fallback).slice(6):"")+'</p>'+
        (u.crop?preview(file,u):"")).join("")+'</section>');
  }
  await write("index.json",{size,counts,representatives,pages,media:[...media.values()]});
  await writeFile(path.join(dest,"index.html"),'<!doctype html><html lang="zh"><meta charset="utf-8">'+
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src \'self\' file:; style-src \'unsafe-inline\'">'+
    '<title>原稿素材索引</title><style>body{font:15px system-ui;background:#f2f2ef;padding:3vw;color:#172727}'+
    'main{display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:16px}section{background:white;padding:16px}'+
    'section>img{width:100%;height:180px;object-fit:contain;background:#ddd}div{position:relative;overflow:hidden;width:100%}'+
    'a{color:#025e65}nav{line-height:2}</style><h1>原稿素材索引</h1><p>'+pages.length+' 页 · '+media.size+
    ' 份素材 · '+counts.crops+' 处裁切 · '+counts.warnings+' 条提示　<a href="index.json">对象与尺寸明细</a></p>'+
    '<p>建议先看 '+representatives.map(p=>'<a href="pages/'+p.id+'.json">'+p.id+'</a> '+Object.entries(p.reasons).map(([k,v])=>k+' '+v).join(' · ')).join('　')+'</p>'+
    '<nav>'+pages.map(p=>'<a href="'+p.file+'">'+p.id+'</a>').join("　")+'</nav>'+
    '<p>上方为原图，下方按使用位置展示裁切，未模拟旋转、蒙版和叠放。</p><main>'+cards.join("")+'</main></html>');
  return counts;
}
