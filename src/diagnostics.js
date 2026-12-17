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
  // A narrow final line after a long one is a review hint. Ignore deliberate
  // line breaks, rotated labels and rich runs whose individual fragments lie.
  const orphans = [];
  if (review && root) {
    for (const e of root.querySelectorAll('[data-pptx="text"]')) {
      if (e.childElementCount || e.textContent.trim().length < 5) continue;
      const s = getComputedStyle(e);
      if (s.rotate !== "none" || s.visibility !== "visible") continue;
      const range = document.createRange();
      range.selectNodeContents(e);
      const rects = [...range.getClientRects()].filter(r => r.width > 0);
      const em = parseFloat(s.fontSize);
      if (rects.length > 1 && rects.at(-1).width <= em * 1.25 &&
          rects.at(-2).width >= em * 3)
        orphans.push(e.dataset.pptxId);
    }
  }
  return {
    slideId: slide.id,
    title: slide.title || slide.id,
    issues,
    elements,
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
