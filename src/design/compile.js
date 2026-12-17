import {arrange,snap} from "./arrange.js";
import {planPaint,urlPath} from "./paint.js";
import {positionGeometry} from "./geometry.js";
import { readDesign } from "./schema.js";
import { assignActions, expandLayer } from "./repeat.js";

const escape = value => String(value).replaceAll("&","&amp;").replaceAll("<","&lt;")
  .replaceAll(">","&gt;").replaceAll('"',"&quot;");
const pictures = new Set(["image", "artwork", "photo"]);

function layout(nodes, size, fail) {
  const children = new Map(), byId = new Map();
  for (const n of nodes) {
    if (byId.has(n.id)) fail(n.path, "Duplicate layer " + n.id);
    if (n.parent && byId.get(n.parent)?.kind !== "group")
      fail(n.path, "Expected an earlier parent group " + n.parent);
    if (!children.has(n.parent)) children.set(n.parent, []);
    children.get(n.parent).push(n);
    byId.set(n.id, n);
  }
  function place(parent, [x,y,w,h]) {
    const items = children.get(parent?.id) || [];
    if (parent && !items.length) fail(parent.path, "Empty group " + parent.id);
    if (parent?.flow) arrange(parent,items,[x,y,w,h],fail);
    for (const [i,n] of items.entries()) {
      if (parent?.localSize) {
        const sx=w/parent.localSize[0], sy=h/parent.localSize[1];
        const [left,top,width,height]=n.box;
        n.box=[left*sx+(n.anchor ? 0 : x),top*sy+(n.anchor ? 0 : y),width*sx,height*sy];
        if (n.radius) n.radius*=Math.min(sx,sy);
        if (n.kind==="text") n.size=(n.size ?? 32)*Math.min(sx,sy);
      }
      if (!n.box) fail(n.path, "Missing box for " + n.id);
      if(parent?.flow && n.offset && !n.near)
        n.box=[n.box[0]+n.offset[0],n.box[1]+n.offset[1],...n.box.slice(2)];
      const [dx,dy,width,height] = n.box;
      if (n.anchor) {
        const left = n.anchor === "left" ? x : n.anchor === "right" ? x+w-width : x+(w-width)/2;
        const top = n.anchor === "top" ? y : n.anchor === "bottom" ? y+h-height : y+(h-height)/2;
        n.box = [left+dx,top+dy,width,height];
      }
      if (n.kind === "group") place(n,n.box);
    }
  }
  place(null, [0,0,...size]);
  return { children, byId };
}

// Resolve relative changes against the prior design. Freeze the resulting box
// so that later pages inherit the endpoint without applying the delta twice.
function updatePositions(slide, previous, tree, definitions, fail) {
  const pending = new Map(Object.entries(slide.changes ?? {}).filter(([,v]) =>
    v && (v.move || v.scale || v.follow)));
  const active = new Set();
  function resolve(id) {
    if (!pending.has(id)) return;
    const n = tree.byId.get(id);
    const change = pending.get(id);
    const { move:[dx,dy]=[0,0], scale=1, follow } = change;
    const path = definitions.get(id)?.path ?? "slides";
    if (!n || n.parent || n.kind === "group" || change.box || change.anchor)
      fail(path, "Use move, scale or follow on a top-level leaf without box or anchor changes");
    if (active.has(id)) fail(path, "Circular follow link at " + id);
    active.add(id);
    const [x,y,w,h] = previous.byId.get(id).box;
    let cx = x+w/2, cy = y+h/2, sx = scale, sy = scale;
    if (follow) {
      const a = previous.byId.get(follow), b = tree.byId.get(follow);
      if (!a || !b) fail(path, "Missing follow target " + follow);
      resolve(follow);
      const [ax,ay,aw,ah] = a.box, [bx,by,bw,bh] = b.box;
      cx = bx + (cx-ax)*bw/aw;
      cy = by + (cy-ay)*bh/ah;
      sx *= bw/aw;
      sy *= bh/ah;
    }
    n.box = [cx+dx-w*sx/2,cy+dy-h*sy/2,w*sx,h*sy];
    if (!n.box.every(Number.isFinite) || n.box.slice(2).some(v=>v<=0 || v>32768))
      fail(path,"Invalid transformed dimensions");
    delete n.anchor;
    definitions.set(id,{ ...definitions.get(id), box:n.box, anchor:undefined });
    pending.delete(id);
    active.delete(id);
  }
  for (const id of pending.keys()) resolve(id);
}

function htmlFor(page, index, total) {
  function draw(n, px = 0, py = 0) {
    const [x,y,w,h] = n.box;
    const style = {
      position: "absolute", left: x-px+"px", top: y-py+"px",
      width: w+"px", height: h+"px", "max-width": "none",
    };
    if (n.rotate) style.rotate = n.rotate+"deg";
    const image = pictures.has(n.kind) && !n.slice && !n.region;
    const attrs = {
      "data-pptx": image || n.paint?.mode==="local-image" ? "image" : n.kind,
      "data-pptx-id": n.id, "data-pptx-shared": n.shared,
      "data-pptx-motion": n.motion ? JSON.stringify(n.motion) : undefined,
      "data-design-role": n.role,
      "data-design-kind": n.kind, "data-design-plane":n.plane,
      "data-design-master": n.master,
    };
    let content = "";
    if (image) {
      // Design paths are filenames. Keep literal percent signs and spaces
      // distinct from URL escapes, including in reference-only filenames.
      attrs.src = n.file.split("/").map(encodeURIComponent).join("/");
      if (n.visible) attrs["data-trim-alpha"] = "true";
      attrs.alt = n.text || n.id;
      style["object-fit"] = n.fit ?? (n.kind === "photo" ? "cover" : "contain");
      if (n.focus) style["object-position"] = n.focus.map(v => v*100+"%").join(" ");
    } else if (n.kind === "group") {
      content = page.children.get(n.id).map(c => draw(c,x,y)).join("");
    } else {
      if (n.fill) style.background = n.fill;
      if (n.radius) style["border-radius"] = n.radius+"px";
      if (n.kind === "text") {
        const label = n.text.replaceAll("{{page}}",String(index+1)).replaceAll("{{total}}",String(total));
        content = escape(label).replace(/\r?\n/g, "<br>");
        if (n.font) style["font-family"] = '"'+n.font+'"';
        style.color = n.color || "#172522";
        style["font-size"] = (n.size ?? 32)+"px";
        style["font-weight"] = n.weight ?? 400;
        style["line-height"] = n.line ?? 1.3;
        style["text-align"] = n.align ?? "left";
        if (n.valign === "center") {
          style["align-content"] = "center";
          if (!label.includes("\n")) style["white-space"] = "nowrap";
        }
      }
    }
    Object.assign(style,n.css);
    attrs.style = Object.entries(style).map(([k,v])=>k+":"+v).join(";");
    const props = Object.entries(attrs).filter(([,v])=>v!==undefined)
      .map(([k,v])=>k+'="'+escape(v)+'"').join(" ");
    return image ? "<img "+props+">" : "<div "+props+">"+content+"</div>";
  }
  const preloads=[...new Set(page.nodes.flatMap(n=>n.resources||[]))].map(file=>
    '<img src="'+urlPath(file)+'" hidden alt="">').join("");
  return '<!doctype html><section class="slide" data-pptx-layout="controls" style="padding:0;background:' +
    page.background + '">' + (page.children.get(undefined) || []).map(n => draw(n)).join("") + "</section>"+preloads;
}

export function compileDesign(source, filename, parsed = readDesign(source, filename)) {
  const { deck, fail } = parsed;
  const refs = new Set(deck.slides.flatMap(s=>[s.ref,...(s.frames??[]).map(f=>f.file)])
    .filter(Boolean).map(name=>name.toLowerCase()));
  const pages = new Map();
  for (const [index, slide] of deck.slides.entries()) {
    const key = "slides." + index;
    const previous = pages.get(slide.from);
    const master = slide.master ?? previous?.master;
    const definitions = new Map(previous?.definitions);
    const removed = new Set();
    for (const [id, changes] of Object.entries(slide.changes ?? {})) {
      const path = key + ".changes." + id;
      if (!definitions.has(id)) fail(path,"Unknown layer " + id);
      if (!changes) removed.add(id);
      else {
        const { move, scale, follow, ...overrides } = changes;
        definitions.set(id, { ...definitions.get(id), ...overrides, path });
      }
    }
    for (const [id,n] of definitions) {
      if (removed.has(id) || removed.has(n.parent)) {
        removed.add(id);
        definitions.delete(id);
      }
    }
    function add(list, prefix, target) {
      function emit(item,path) {
        let id = item.id;
        if (!id || id === "_") {
          if (item.kind === "group") fail(path,"Groups need a stable ID");
          const base = (item.role || item.kind).slice(0,54);
          let k = 1;
          do { id = base + "-" + k++; } while (target.has(id));
        }
        if (id.length>64 || item.shared?.length>64) fail(path,"Expanded ID or shared key exceeds 64 characters");
        if (target.has(id)) fail(path,"Duplicate layer " + id);
        if (target.size>=10000) fail(path,"Too many expanded layers on a page");
        target.set(id, { ...item, id, path });
      }
      for (const [j,item] of list.entries())
        expandLayer(item,deck,prefix+"."+j,fail,emit,target);
    }
    add(slide.layers, key+".layers", definitions);
    const fixed = new Map();
    if (master) add(deck.masters[master], "masters."+master, fixed);
    const nodes = [...fixed.values(), ...definitions.values()].map(item => {
      const style = item.style ?? item.role;
      if (item.style && !Object.hasOwn(deck.styles,item.style))
        fail(item.path,"Unknown style " + item.style);
      const n = { ...(style && Object.hasOwn(deck.styles,style) ? deck.styles[style] : {}), ...item };
      if (fixed.has(n.id)) n.master = master;
      if (pictures.has(n.kind)) {
        const asset = n.asset ?? n.id;
        n.file = Object.hasOwn(deck.assets,asset) ? deck.assets[asset] : n.asset ?? n.id+".png";
        if (refs.has(n.file.toLowerCase())) fail(n.path,"Preview reference cannot be a final asset");
        if (n.fill || n.radius) fail(n.path,"Use a separate shape for image decoration");
      } else if (n.asset || n.visible || n.fit || n.focus || n.status) {
        fail(n.path,"Image options require photo, image or artwork");
      }
      if (["text","artwork"].includes(n.kind) && !n.text) fail(n.path, "Missing text for " + n.id);
      if (n.kind === "shape" && !n.fill && !n.gradient && !n.texture && !n.stroke) fail(n.path,"Shape requires a fill");
      if (n.kind === "group" && (n.rotate || n.fill || n.radius))
        fail(n.path,"Rotate and paint individual controls within the group");
      if (n.kind !== "group" && n.flow) fail(n.path,"Only groups support flow");
      return n;
    });
    if (!nodes.length) fail(key,"Page requires visible layers");
    const tree = layout(nodes,deck.size,fail);
    updatePositions(slide, previous?.world ?? previous, tree, definitions, fail);
    snap(tree,fail);
    // Relative edits always use design coordinates, independent of camera.
    const world = slide.camera ? {byId:new Map(nodes.map(n=>[n.id,{box:[...n.box]}]))} : null;
    positionGeometry(tree,slide.camera,deck.size,fail);
    for(const n of nodes) {
      planPaint(n,deck,fail);
      for(const file of n.resources||[]) if(refs.has(file.toLowerCase()))
        fail(n.path,"Preview reference cannot be a final asset");
    }
    assignActions(slide,tree,key,fail);
    const page = { ...tree, world, nodes, definitions, master, slide,
      background: slide.background ?? previous?.background ?? deck.background };
    if (slide.transition?.effect === "morph") {
      const prior = pages.get(deck.slides[index-1]?.id);
      if (!prior) fail(key, "First page cannot Morph");
      for (const n of nodes) {
        const before = prior.byId.get(n.id);
        if (!before || n.kind !== before.kind || n.master || n.parent || n.kind === "group" ||
            n.motion || before.motion || n.shared || before.shared && before.shared !== n.id) continue;
        before.shared = n.shared = n.id;
      }
    }
    pages.set(slide.id, page);
  }
  const slides = deck.slides.map(({id,title,purpose,message,notes,sources,transition},i) => {
    const page = pages.get(id);
    page.html = htmlFor(page,i,deck.slides.length);
    return { id, file:filename, title, purpose, message, notes, sources, transition };
  });
  const [width,height] = deck.size;
  return { deck, pages, manifest: { version:1,title:deck.title,size:{width,height},slides } };
}

// Human-readable specifications and asset relationships are derived, never
// written into the source project or exposed as slide content.
export function describeDesign(design) {
  const { deck, pages } = design;
  const lines = ["# " + deck.title, "", deck.size.join(" × ") + " · " + deck.background, "", "## Styles"];
  for (const [name,style] of Object.entries(deck.styles))
    lines.push("- " + name + " · " + Object.entries(style).map(([k,v]) => k+"="+v).join(" "));
  const assets = [];
  for (const [id, page] of pages) {
    lines.push("", "## " + id + " · " + (page.slide.title || page.slide.purpose || ""),
      "", [page.slide.message, page.slide.variant, page.background, page.slide.transition?.effect]
        .filter(Boolean).join(" · "));
    if (page.slide.ref) assets.push({ slide:id, kind:"reference", file:page.slide.ref, previewOnly:true });
    for (const frame of page.slide.frames??[]) assets.push({slide:id,...frame,previewOnly:true});
    for (const n of page.nodes) {
      if (n.file) assets.push({
        slide:id, id:n.id, kind:n.kind, file:n.file, source:n.source, status:n.status ?? "reuse",
        text:n.text, unit:n.unit, fit:n.fit ?? (n.kind==="photo"?"cover":"contain"),
        focus:n.focus, box:n.box, trim:n.visible, plane:n.plane, region:n.region, slice:n.slice,
      });
      for (const kind of ["texture","mask"]) if (n[kind]) {
        const file=Object.hasOwn(deck.assets,n[kind])?deck.assets[n[kind]]:n[kind];
        assets.push({slide:id,id:n.id,kind,file,box:n.box,plane:n.plane});
      }
      if (n.motion || n.shared)
        lines.push("- " + n.id + " · " + (n.shared || n.motion.map(a=>a.effect).join(", ")));
    }
  }
  return { specification: lines.join("\n") + "\n", assets };
}
