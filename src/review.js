import {themeReview,luminance} from "./theme-review.js";
import {composition,visualAdvice} from "./visual-review.js";
// Design hints never change diagnostic status. Keep measurements in the local report.
function groups(items, key) {
  const map = new Map();
  for (const item of items) {
    const k = key(item);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(item);
  }
  return [...map.values()];
}

function normalize(text) {
  return text.normalize("NFKC").toLowerCase()
    .replace(/^(?:图表?|figure|fig\.?)\s*[\d.-]+/iu, "")
    .replace(/[\s\p{P}\p{S}]/gu, "");
}

export function pageReview(scene, slide, index, design) {
  if (!scene) return null;
  const { width, height } = scene.size;
  const texts = scene.nodes.filter(n => n.type === "richtext");
  const titleRole = /^(title|page-title|h1)$/i;
  const title = texts.find(n => titleRole.test(n.role)) ||
    texts.find(n => titleRole.test(n.controlId) || /(?:Title|[-_]title)$/.test(n.controlId)) ||
    texts.find(n => slide.title && normalize(n.text) === normalize(slide.title));
  const notes = texts.filter(n => n !== title &&
    (/caption|footer|footnote|source|credit|注释|图注|来源/i.test([n.role,n.controlId].join(" ")) ||
      (n.bounds.y >= height * .78 && n.style.fontSize < height * .026 &&
       !/^\d+$/.test(n.text.trim()))));
  const body = scene.nodes.filter(n => !n.master && n !== title && !notes.includes(n) &&
    n.bounds.width * n.bounds.height < width * height * .94 &&
    (!n.style || n.style.fontSize >= height * .022));
  const top = body.reduce((y, n) => Math.min(y, n.bounds.y), height);
  const grid = body.map(({ type, bounds: b }) =>
    [type, ...[b.x / width, (b.y - top) / height, b.width / width, b.height / height]
      .map(v => Math.round(v * 10))].join(",")).sort().join("|");
  return {
    visual:composition(scene,design),
    textBoxes:texts.map(n=>({id:n.controlId,bottom:Math.ceil(n.bounds.y+n.bounds.height)})),
    id: slide.id, index, purpose: slide.purpose,
    variant: design?.variant, compare: design?.compare,
    pictures: scene.nodes.filter(n=>n.picture).flatMap(n=>{
      const {enlargement,clearMargin,emptySample} = n.picture;
      const hints = [];
      if (enlargement > 1) hints.push({code:"IMAGE_UPSCALED",factor:enlargement});
      if (clearMargin || emptySample)
        hints.push({code:emptySample ? "CHECK_TRANSPARENCY" : "CLEAR_MARGIN"});
      return hints.map(h=>({...h,element:n.controlId}));
    }),
    roles: texts.filter(n=>n.role && n!==title).map(n=>({
      element:n.controlId, role:n.role,
      style:[n.style.fontFace,n.style.fontSize,n.style.bold,n.style.color.color].join("/"),
    })),
    layout: body.length >= 3 ? grid : null,
    background: scene.background?.color,
    textColors:[...new Set(texts.map(n=>n.style.color.color))],
    heading: title && title.bounds.y < height * .25 ?
      [title.style.fontFace, title.style.fontSize, title.style.bold, title.style.color.color].join("/") : null,
    notes: notes.map(n => ({
      element: n.controlId, text: n.text.trim(),
      small: n.style.fontSize < height * .02 ? n.style.fontSize : undefined,
      echo: Boolean(title && normalize(n.text) && normalize(n.text) === normalize(title.text)),
    })),
  };
}

function reviewDeck(slides, summary) {
  const rows = slides.map(s => s.review).filter(Boolean);
  const notes = rows.flatMap(r => r.notes.map(n => ({ ...n, id: r.id })));
  const ids = group => [...new Set(group.map(r => r.id))];
  const advice = [];
  const add = (code, group, extra) => advice.push({ code, slides: ids(group), ...extra });
  for (const g of groups(rows.flatMap(r=>(r.pictures || []).map(p=>({...p,id:r.id}))),
    p=>[p.code,p.element,p.factor].join("/"))) {
    const {code,element,factor} = g[0];
    add(code,g,{element,factor});
  }
  for(const page of slides){
    const seen=new Set();
    for(const hint of page.layoutHints||[]){
      let item=hint;
      if(hint.code==="CONTRAST_SAMPLE"){
        const values=[luminance(hint.fg),luminance(hint.bg)];
        const ratio=(Math.max(...values)+.05)/(Math.min(...values)+.05);
        if(ratio>=3) continue;
        item={...hint,code:"LOW_TEXT_CONTRAST",ratio:+ratio.toFixed(2)};
      }
      const key=JSON.stringify(item);
      if(!seen.has(key)) advice.push({...item,slides:[page.slideId]});
      seen.add(key);
    }
  }
  for (const g of groups(notes.filter(n => n.echo), n => n.element))
    add("CAPTION_REPEATS_TITLE", g, { element: g[0].element });
  for (const g of groups(notes.filter(n => n.small), n => [n.element, n.small].join("/")))
    add("SMALL_NOTE", g, { element: g[0].element, px: g[0].small });
  for (const g of groups(notes.filter(n => n.text.length >= 6), n => n.text))
    if (ids(g).length >= 3) add("REPEATED_NOTE", g, { text: g[0].text.slice(0, 80) });
  for (const g of groups(slides.flatMap(s => (s.orphans || []).map(element =>
    ({ id: s.slideId, element }))), n => n.element))
    add("SHORT_LAST_LINE", g, { element: g[0].element });
  for (let i = 0; i < rows.length;) {
    let j = i + 1;
    while (j < rows.length && rows[i].layout && rows[i].layout === rows[j].layout &&
           rows[j].index === rows[j - 1].index + 1) j++;
    const run = rows.slice(i, j);
    if (run.length >= 3 && !(run[0].compare && run.every(r => r.compare === run[0].compare))
        && !(run[0].purpose && run.every(r => r.purpose === run[0].purpose)))
      add("REPEATED_LAYOUT", run);
    i = j;
  }
  const variants = groups(rows, r=>r.variant);
  const coverage = {
    measured:rows.length, variants:variants.length,
    largeObjectLayouts:rows.filter(r=>r.visual?.composition).length,
    readingLayouts:rows.filter(r=>r.visual?.reading).length,
    componentLayouts:rows.filter(r=>r.visual?.components).length,
    titles:rows.filter(r=>r.heading).length, headingCompared:0, backgroundCompared:0,
    roleCompared:0,
  };
  const rolePages = new Set();
  for (const variant of variants) {
    for (const key of ["heading", "background"]) {
      const candidates = variant.filter(r => r[key]);
      const [common, ...rest] = groups(candidates, r => r[key]).sort((a, b) => b.length - a.length);
      if (candidates.length < 4 || common.length <= candidates.length / 2) continue;
      coverage[key+"Compared"] += candidates.length;
      for (const g of rest)
        add(key === "heading" ? "TITLE_VARIANT" : "BACKGROUND_VARIANT", g,
          { common: common[0][key], observed: g[0][key] });
    }
    const roles = variant.flatMap(r => r.roles.map(n => ({...n,id:r.id})));
    for (const items of groups(roles, r=>r.role)) {
      const [base,...rest] = groups(items,r=>r.style).sort((a,b)=>b.length-a.length);
      if (ids(items).length < 3 || base.length <= items.length/2) continue;
      for (const item of items) rolePages.add(item.id);
      for (const g of rest)
        add("ROLE_VARIANT",g,{role:g[0].role,common:base[0].style,observed:g[0].style});
    }
  }
  coverage.roleCompared = rolePages.size;
  if (!summary.partial && slides.length >= 4) {
    summary.reviewCoverage = coverage;
    const limited = ["heading","background","role"].filter(k =>
      coverage[k+"Compared"] < slides.length/2);
    if (limited.length) advice.push({code:"LIMITED_STYLE_COVERAGE", checks:limited,
      slides:slides.map(s=>s.slideId)});
  }
  const drift=advice.filter(n=>["TITLE_VARIANT","ROLE_VARIANT","BACKGROUND_VARIANT"].includes(n.code));
  if (drift.length>1) {
    const affected=[...new Set(drift.flatMap(n=>n.slides))].filter(id=>drift.filter(n=>n.slides.includes(id)).length>=2);
    if(affected.length) advice.push({code:"STYLE_DRIFT",slides:affected});
  }
  return [...advice,...visualAdvice(rows,summary.partial)];
}

function motionReview(plans, summary) {
  // Count a coordinated run of simultaneous/staggered marks once. Keep
  // raw totals for diagnostics and separate click beats and effect changes.
  const rows = plans.filter(Boolean).map(p=>{
    const beats = [];
    for (const e of p.events) {
      const last = beats.at(-1);
      const series = e.controlId?.match(/^(.+)-\d+$/)?.[1];
      const pathRun = series && e.trigger === "after-previous" &&
        last?.controlId?.match(/^(.+)-\d+$/)?.[1] === series;
      if (last && e.effect === last.effect && e.step === last.step &&
          (pathRun || e.trigger === "with-previous" && e.durationMs === last.durationMs))
        last.run.push(e);
      else beats.push({...e,run:[e]});
    }
    const units = beats.flatMap(b=>b.run.length >= 4 ? [b] : b.run);
    const pattern = beats.map(b=>[b.effect,b.trigger,b.run.map(e=>
      [e.direction,e.startMs,e.durationMs])]);
    return {id:p.slideId,events:p.events,units,
      pattern:JSON.stringify([p.transition?.effect,pattern])};
  });
  // Inspect what changes per page, independently of the raw effect count.
  const animated=rows.filter(r=>r.events.length);
  const simple=animated.filter(r=>r.events.every(e=>e.step===r.events[0].step&&
    e.startMs===r.events[0].startMs&&["fade-in","reveal-in"].includes(e.effect)));
  summary.motion.animatedPages=animated.length;
  summary.motion.clicks=plans.reduce((sum,p)=>sum+(p?.steps??0),0);
  if(simple.length>=3&&simple.length>=animated.length*.7&&!summary.motion.transitions&&
      !summary.motion.review&&plans.every(p=>Number.isInteger(p?.steps)))
    summary.review.push({code:"SINGLE_BEAT_MOTION",slides:simple.map(r=>r.id),animated: animated.length});
  const events = rows.flatMap(r=>r.events);
  const familyOf = e=>e.effect.split("-")[0];
  summary.motion.distribution = Object.fromEntries(groups(events,familyOf)
    .map(g=>[familyOf(g[0]),g.length]));
  const units = rows.flatMap(r=>r.units);
  summary.motion.sequences = units.length;
  const families = groups(units,familyOf).sort((a,b)=>b.length-a.length);
  const dominant = families[0];
  if (units.length >= 10 && dominant.length >= .8*units.length && !summary.motion.review) {
    const family = dominant[0].effect.split("-")[0];
    const affected = rows.filter(p=>p.events.some(e=>e.effect.startsWith(family+"-")));
    if (affected.length >= 3) summary.review.push({
      code:"DOMINANT_MOTION",family,count:dominant.length,total:units.length,slides:affected.map(p=>p.id),
    });
  }
  for (let i=0;i<rows.length;) {
    let j=i+1;
    while (j<rows.length && rows[j].pattern===rows[i].pattern) j++;
    if (j-i>=3 && rows[i].events.length>=2)
      summary.review.push({code:"REPEATED_MOTION",slides:rows.slice(i,j).map(p=>p.id)});
    i=j;
  }
}

export function compactReport(report, conversion = []) {
  const { slides, ok, errors, warnings, output, artifacts, overview, partial, reused } = report;
  const issues = slides.flatMap(s => s.issues.map(i => ({ ...i, slideId: s.slideId })));
  const summary = {
    ok, pages: slides.length, partial, errors, warnings, output, artifacts, overview, reused,
    refreshed: report.refreshed,
    issues: groups(issues, i => JSON.stringify(
      [i.severity, i.code, i.elementId, i.otherElementId, i.message],
    )).map(g => {
      const { severity, code, elementId, otherElementId, message, bounds, styles } = g[0];
      return { severity, code, elementId, otherElementId, message,
        slides: [...new Set(g.map(i => i.slideId))], firstBounds: bounds, firstStyles: styles };
    }),
  };
  summary.review = reviewDeck(slides, summary);
  if(!partial){
    const theme=themeReview(slides.map(s=>s.review).filter(Boolean),report.themePolicy);
    summary.theme=theme.summary;
    summary.review.push(...theme.advice);
  }
  if(report.comparisons?.length) {
    summary.comparisons="comparisons.json";
    summary.review.push(...report.comparisons.flatMap(c=>c.hints));
  }
  const plans = slides.map(s => s.motion).filter(Boolean);
  if (plans.length) {
    const active = report.motionMode === "static" ? [] : plans;
    const effects = active.flatMap(p => p.events.map(e => e.effect));
    const transitions = active.map(p => p.transition.effect).filter(e => e !== "none");
    summary.motion = {
      effects: effects.length, transitions: transitions.length,
      morph: transitions.filter(e => e === "morph").length,
      mode: report.motionMode,
    };
    if (slides.length >= 3 && !partial && report.motionMode !== "static" &&
        effects.every(e => e.startsWith("fade")) && transitions.every(t => t === "fade"))
      summary.motion.review = effects.length || transitions.length ? "FADE_ONLY" : "NO_MOTION";
    if (!partial && report.motionMode !== "static" && plans.length===slides.length)
      motionReview(active,summary);
  }
  if (report.artifacts?.some(file => file.endsWith(".pptx"))) {
    summary.pptxMode = report.pptxMode;
    if (report.pptxMode === "compatible") summary.editability = "slide-images";
  }
  if (conversion.length) {
    const sum = key=>conversion.reduce((total,s)=>total+(s.counts[key] || 0),0);
    summary.editability = {
      text:sum("text")+sum("richtext"), shapes:sum("shape"), groups:sum("group"),
      pictures:sum("image"), fallbacks:sum("fallback"), media:sum("media"),
    };
    const pictures = conversion.flatMap(s => s.pictures || []);
    const originals = pictures.filter(p => p.reason === "original-picture").length;
    summary.pictures = { originals, rendered:pictures.length-originals };
    const effects=conversion.flatMap(s=>(s.visualEffects||[]).map(e=>({...e,slide:s.slideId})));
    if(effects.length) summary.visualEffects={
      native:effects.filter(e=>e.mode==="native").length,
      approximations:effects.filter(e=>e.approximations?.length).map(e=>[e.slide,e.id,e.approximations]),
      localImages:effects.filter(e=>e.mode==="local-image").map(e=>[e.slide,e.id,e.effects]),
    };
    summary.fonts = [...new Set(conversion.flatMap(s => s.fontRequirements))];
    summary.rasters = conversion.flatMap(s => s.fallbacks.map(n =>
      [s.slideId, n.sourceId || n.objectName, n.reason]));
    summary.ungrouped = conversion.filter(s => s.ungroupedForMotion.length)
      .map(s => [s.slideId, s.ungroupedForMotion]);
  }
  return summary;
}
