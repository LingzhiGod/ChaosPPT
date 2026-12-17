import {attr,child,children,descendants,bodyText} from "./presentation-parts.js";

export function readTable(table) {
  const rows=children(table,"tr");
  return {
    columnWidthsEmu:children(child(table,"tblGrid"),"gridCol").map(n=>+attr(n,"w")),
    rowHeightsEmu:rows.map(r=>+attr(r,"h")),
    rows:rows.map(row=>children(row,"tc").map(cell=>({
      text:bodyText(child(cell,"txBody")),
      gridSpan:Number(attr(cell,"gridSpan")||1),rowSpan:Number(attr(cell,"rowSpan")||1),
      hMerge:["1","true"].includes(attr(cell,"hMerge")),vMerge:["1","true"].includes(attr(cell,"vMerge"))
    })))
  };
}

export function readChart(xml,warn) {
  const chart=child(xml,"chart"), plot=child(chart,"plotArea");
  const label=node=>bodyText(child(node,"rich"))||child(node,"v")?.textContent||
    descendants(node,"pt").map(p=>child(p,"v")?.textContent).join(" ");
  const title=label(child(child(chart,"title"),"tx"));
  const axes=children(plot).filter(n=>n.localName.endsWith("Ax")).map(n=>({
    id:attr(child(n,"axId"),"val"),title:label(child(child(n,"title"),"tx")),
    formatCode:attr(child(n,"numFmt"),"formatCode"),
    unit:attr(child(child(n,"dispUnits"),"builtInUnit"),"val")||attr(child(child(n,"dispUnits"),"custUnit"),"val")
  }));
  // Store indexed points directly. A missing cache entry is not zero.
  function cache(node,series,field) {
    if(!node) return;
    const formula=descendants(node,"f")[0]?.textContent;
    const pts=descendants(node,"pt"),points=new Map();
    if(!pts.length) warn({code:"CHART_CACHE_MISSING",series,field,formula});
    const numeric=field==="values"||descendants(node,"numCache").length||descendants(node,"numLit").length;
    for(const pt of pts) {
      const index=+attr(pt,"idx"),raw=child(pt,"v")?.textContent;
      if(!Number.isSafeInteger(index)||index<0) continue;
      points.set(index,numeric&&raw?.trim()&&Number.isFinite(+raw)?+raw:raw??null);
    }
    return {formula,count:Number(attr(descendants(node,"ptCount")[0],"val")||pts.length),
      formatCode:descendants(node,"formatCode")[0]?.textContent,points};
  }
  const series=descendants(plot,"ser").map((s,i)=>{
    const tx=child(s,"tx"),name=label(tx);
    if(!name&&descendants(tx,"f").length) warn({code:"CHART_CACHE_MISSING",series:i,field:"name",formula:descendants(tx,"f")[0].textContent});
    const cats=cache(child(s,"cat")||child(s,"xVal"),i,"categories");
    const vals=cache(child(s,"val")||child(s,"yVal"),i,"values");
    const ids=new Set([...(cats?.points.keys()??[]),...(vals?.points.keys()??[])]);
    return {name,type:s.parentNode.localName,categoryFormula:cats?.formula,valueFormula:vals?.formula,
      formatCode:vals?.formatCode,count:vals?.count,
      points:[...ids].sort((a,b)=>a-b).map(index=>({index,category:cats?.points.get(index)??null,value:vals?.points.get(index)??null}))};
  });
  if(!series.length) warn({code:"CHART_UNSUPPORTED"});
  return {title,axes,series};
}
