// Computed CSS gives a stack, not the font that painted each script.
// Probe the actual characters separately so Latin and CJK can share one run.
export async function resolveFonts(page, scene) {
  const probes = new Map();
  function add(style, key, chars) {
    if (!chars) return;
    const font = [
      style.italic ? "italic" : "normal",
      style.fontWeight,
      style.fontSize + "px",
      style.fontFamily,
    ].join(" ");
    const id = key + ":" + font;
    if (!probes.has(id)) probes.set(id, { font, key, chars: new Set(), styles: [] });
    const probe = probes.get(id);
    probe.styles.push(style);
    for (const char of chars) if (probe.chars.size < 64) probe.chars.add(char);
  }
  for (const node of scene.nodes) {
    if (node.type !== "richtext") continue;
    for (const { text, style } of [node, ...node.paragraphs.flatMap((p) => p.runs)]) {
      add(style, "eastAsianFont", text.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu));
      add(style, "fontFace", text.match(/[\p{Script=Latin}0-9]/gu));
    }
  }
  if (!probes.size) return;
  const samples = [...probes.values()];
  const session = await page.context().newCDPSession(page);
  const id = "chaosppt-font-" + crypto.randomUUID();
  try {
    await page.evaluate(async ({ id, samples }) => {
      const box = document.createElement("div");
      box.id = id;
      box.style.cssText = "position:fixed;top:0;left:-10000px;white-space:nowrap";
      for (const { font, text } of samples) {
        const span = document.createElement("span");
        span.style.cssText = "all:initial";
        span.style.font = font;
        span.textContent = text;
        box.append(span);
      }
      document.body.append(box);
      box.getBoundingClientRect();
      await document.fonts.ready;
    }, { id, samples: samples.map(({ font, chars }) => ({ font, text: [...chars].join("") })) });
    await session.send("DOM.enable");
    await session.send("CSS.enable");
    const { root } = await session.send("DOM.getDocument");
    const { nodeIds } = await session.send("DOM.querySelectorAll", {
      nodeId: root.nodeId, selector: "#" + id + " > span",
    });
    await Promise.all(nodeIds.map(async (nodeId, i) => {
      const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
      const face = fonts.sort((a, b) => b.glyphCount - a.glyphCount)[0];
      if (!face?.familyName) return;
      for (const style of samples[i].styles) {
        // Chromium can report an instance name ("Noto Sans SC Thin") for
        // every weight of a variable web font. Office needs the family name.
        const declared = style.fontFamily.split(",")[0].trim().replace(/^['"]|['"]$/g, "");
        style[samples[i].key] =
          face.isCustomFont && face.familyName.startsWith(declared + " ")
            ? declared
            : face.familyName;
      }
    }));
  } finally {
    await session.detach();
    await page.evaluate((id) => document.getElementById(id)?.remove(), id);
  }
}
