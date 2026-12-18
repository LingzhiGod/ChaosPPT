// Serialized by Playwright: keep this function dependency-free.
export function inspectDOM(review = false) {
  const { size, slide } = window.__CHAOSPPT_CONFIG__;
  const issues = [], elements = [], lines = [];
  const ownId = (e) =>
    e?.dataset?.elementId || e?.dataset?.pptxId || e?.dataset?.pptxGroup || e?.id || null;
  const ownerId = (e) => ownId(e) ||
    ownId(e?.closest("[data-element-id],[data-pptx-id],[data-pptx-group]"));
  const issue = (e, code, message, severity = "error", extra = {}) =>
    issues.push({
      slideId: slide.id,
      elementId: ownerId(e),
      code,
      severity,
      message,
      ...extra,
    });
  const hints=[];
  const contrastSamples=new Set();
  // One sample per visible text run. Never assume white behind photos or gradients.
  function contrast(element,control,box){
    if(contrastSamples.has(element)) return;
    contrastSamples.add(element);
    const stack=document.elementsFromPoint(box.x+box.width/2,box.y+box.height/2);
    if(!stack.includes(element)) return;
    for(const layer of stack.slice(stack.indexOf(element))){
      const style=getComputedStyle(layer);
      if(style.opacity!=="1"||style.mixBlendMode!=="normal"||style.filter!=="none"||
          style.backgroundImage!=="none"||layer.matches("img,svg,svg *,canvas,video")) return;
      if(style.backgroundColor==="rgba(0, 0, 0, 0)") continue;
      const rgb=v=>v.match(/^rgb\((\d+), (\d+), (\d+)\)$/)?.slice(1).map(n=>Number(n).toString(16).padStart(2,"0")).join("");
      const fg=rgb(getComputedStyle(element).color),bg=rgb(style.backgroundColor);
      if(fg&&bg) hints.push({code:"CONTRAST_SAMPLE",element:ownerId(control),fg,bg});
      break;
    }
  }
  const roots = document.querySelectorAll(".slide");
  if (roots.length !== 1)
    issue(
      null,
      "SLIDE_ROOT",
      `Expected one .slide root, found ${roots.length}`,
    );
  const root = roots[0];
  if (root) {
    const r = root.getBoundingClientRect();
    if (
      Math.abs(r.width - size.width) > 1 ||
      Math.abs(r.height - size.height) > 1 ||
      Math.abs(r.x) > 1 ||
      Math.abs(r.y) > 1
    )
      issue(
        root,
        "SLIDE_SIZE",
        "Slide root must match the fixed canvas at origin",
      );
  }
  for (const e of document.querySelectorAll("body *")) {
    if (["SCRIPT", "STYLE", "LINK", "TEMPLATE"].includes(e.tagName)) continue;
    const s = getComputedStyle(e),
      r = e.getBoundingClientRect();
    if (
      s.display === "none" ||
      s.visibility === "hidden" ||
      !r.width ||
      !r.height
    )
      continue;
    const elementId = ownId(e);
    if (elementId)
      elements.push({
        elementId,
        tag: e.tagName,
        bounds: { x: r.x, y: r.y, width: r.width, height: r.height },
        fontSize: s.fontSize,
        fontFamily: s.fontFamily,
      });
    // Mark intentionally bleeding decoration; do not suppress diagnostics on its siblings.
    if (e.closest("[data-allow-overflow]")) continue;
    if (
      r.left < -0.75 ||
      r.top < -0.75 ||
      r.right > size.width + 0.75 ||
      r.bottom > size.height + 0.75
    )
      issue(
        e,
        "OUT_OF_BOUNDS",
        "Element extends beyond slide canvas",
        "error",
        { bounds: { x: r.x, y: r.y, width: r.width, height: r.height } },
      );
    if (
      e.namespaceURI === "http://www.w3.org/1999/xhtml" &&
      ((/hidden|clip|auto|scroll/.test(s.overflowX) &&
        e.scrollWidth > e.clientWidth + 2) ||
        (/hidden|clip|auto|scroll/.test(s.overflowY) &&
          e.scrollHeight > e.clientHeight + 2)) &&
      s.display !== "inline"
    ) {
      issue(e, "CONTENT_OVERFLOW", "Content exceeds element box", "error", {
        overflowPx: {
          x: Math.max(0, e.scrollWidth - e.clientWidth),
          y: Math.max(0, e.scrollHeight - e.clientHeight),
        },
        suggestions: [
          "Increase container space",
          "Rebalance the layout",
          "Shorten text without dropping evidence",
        ],
      });
    }
    const directText = [...e.childNodes].filter(
      (n) => n.nodeType === Node.TEXT_NODE && n.textContent.trim(),
    );
    if (directText.length && parseFloat(s.fontSize) < 14)
      issue(e, "SMALL_TEXT", "Text is below 14 CSS px", "warning");
    // Inline text does not expose meaningful client dimensions; measure its text ranges instead.
    const control = e.closest('[data-pptx="text"]');
    const checkOverlap = control && !e.closest("[data-allow-overlap]");
    for (const n of directText) {
      const range = document.createRange();
      range.selectNodeContents(n);
      for (const t of range.getClientRects()) {
        if (checkOverlap && t.width && t.height)
          lines.push({ control, rect: t });
        if(review&&control&&t.width&&t.height) contrast(e,control,t);
        let ancestor = e;
        while (ancestor && ancestor !== document.body) {
          const a = getComputedStyle(ancestor),
            ar = ancestor.getBoundingClientRect();
          if (
            /hidden|clip|auto|scroll/.test(a.overflowX + " " + a.overflowY) &&
            (t.right > ar.right + 2 ||
              t.bottom > ar.bottom + 2 ||
              t.left < ar.left - 2 ||
              t.top < ar.top - 2)
          ) {
            issue(e, "TEXT_CLIPPED", "Text is clipped by an ancestor");
            ancestor = null;
            break;
          }
          ancestor = ancestor.parentElement;
        }
      }
    }
  }
  // Compare rendered text lines, not box backgrounds, padding or sibling runs.
  lines.sort((a, b) => a.rect.top - b.rect.top);
  const reported = new Set();
  for (let i = 0; i < lines.length; i++) {
    const { control, rect: a } = lines[i];
    for (let j = i + 1; j < lines.length; j++) {
      const { control: other, rect: b } = lines[j];
      if (b.top >= a.bottom) break;
      if (control === other) continue;
      const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const height = Math.min(a.bottom, b.bottom) - b.top;
      if (width < 3 || height < Math.min(a.height, b.height) * 0.25) continue;
      const key = [control.dataset.pptxId, other.dataset.pptxId].sort().join(":");
      if (reported.has(key)) continue;
      reported.add(key);
      issue(control, "TEXT_OVERLAP", "Text overlaps another text control", "warning", {
        otherElementId: ownerId(other),
        bounds: { x: Math.max(a.left, b.left), y: b.top, width, height },
      });
    }
  }
  // Compare nearest text fragments of different controls. Positive, tiny gaps
  // are suggestions only. Explicit overlaps and already intersecting runs are excluded.
  if(review){
    const seen=new Set();
    for(let i=0;i<lines.length;i++){
      const {control,rect:a}=lines[i];
      for(let j=i+1;j<lines.length;j++){
        const {control:other,rect:b}=lines[j];
        if(b.top>a.bottom+a.height*.16) break;
        if(control===other) continue;
        const key=[control.dataset.pptxId,other.dataset.pptxId].sort().join(":");
        if(seen.has(key)||reported.has(key)) continue;
        const size=Math.min(a.height,b.height);
        const dx=Math.max(a.left,b.left)-Math.min(a.right,b.right),dy=b.top-a.bottom;
        const gap=dx<-size*.65?dy:dy<-size*.65?dx:Infinity;
        if(gap<0||gap>=size*.14) continue;
        seen.add(key);
        hints.push({code:"TIGHT_TEXT_GAP",element:ownerId(control),other:ownerId(other),px:+gap.toFixed(1)});
      }
    }
  }
  // A narrow final line after a long one is a review hint. Ignore deliberate
  // line breaks, rotated labels and rich runs whose individual fragments lie.
  const orphans = [];
  if (review && root) {
    for (const e of root.querySelectorAll('[data-pptx="text"]')) {
      if(e.querySelector("br")||e.textContent.trim().length<4) continue;
      const s=getComputedStyle(e);
      if(s.rotate!=="none"||s.visibility!=="visible"||s.writingMode!=="horizontal-tb"||
        (s.whiteSpace.startsWith("pre")&&e.textContent.includes("\n"))) continue;
      const rows=[];
      const walker=document.createTreeWalker(e,NodeFilter.SHOW_TEXT);
      const range=document.createRange();
      for(let node=walker.nextNode();node;node=walker.nextNode()){
        if(!node.textContent.trim()) continue;
        range.selectNodeContents(node);
        for(const rect of range.getClientRects()){
          if(!rect.width) continue;
          const prev=rows.at(-1);
          if(prev&&rect.top<prev.bottom-rect.height*.5) prev.width+=rect.width;
          else rows.push({width:rect.width,bottom:rect.bottom});
        }
      }
      const em=parseFloat(s.fontSize);
      if(rows.length>1&&rows.at(-1).width<=em*1.25&&rows.at(-2).width>=em*2.9){
        if(/\p{Script=Han}$/u.test(e.textContent.trim()))
          hints.push({code:"CJK_ORPHAN",element:ownerId(e)});
        else orphans.push(e.dataset.pptxId);
      }
    }
  }
  return {
    slideId: slide.id,
    title: slide.title || slide.id,
    issues,
    elements,
    ...(hints.length?{layoutHints:hints}:{}),
    ...(orphans.length ? { orphans } : {}),
  };
}

// Serialized into Chromium only for diagnostics with a known target.
export function matchingStyles(ids) {
  const result = [];
  for (const el of document.querySelectorAll("[data-element-id],[data-pptx-id],[data-pptx-group],[id]")) {
    const id = [el.dataset.elementId, el.dataset.pptxId, el.dataset.pptxGroup, el.id]
      .find(v => v && ids.includes(v));
    if (!id) continue;
    const selectors = [];
    for (const sheet of document.styleSheets) {
      try {
        const file = sheet.href ? new URL(sheet.href).pathname.replace(/^\/files\//, "") : "inline";
        if (file.startsWith("/__engine/")) continue;
        for (const rule of sheet.cssRules) {
          if (!rule.selectorText || !el.matches(rule.selectorText)) continue;
          const display = rule.style.display ? " display=" + rule.style.display : "";
          selectors.push(file + " " + rule.selectorText + display);
        }
      } catch { /* Cross-origin stylesheets can be opaque. */ }
    }
    result.push([id, { classes: [...el.classList], selectors: [...new Set(selectors)].slice(-4) }]);
  }
  return result;
}
