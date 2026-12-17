import { z } from "zod";
import {templates} from "./templates.js";
import { parseDSL } from "./dsl.js";
import { normalizeMotion, normalizeTransition } from "../motion/contract.js";

const id = z.string().regex(/^(?!__proto__$|constructor$|prototype$)[A-Za-z0-9_-]{1,64}$/);
const color = z.string().regex(/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i);
const file = z.string().min(1).refine(s => !/[:\\?#\0]/.test(s) &&
  s.split("/").every(part => part && !part.startsWith(".") && !["node_modules", "dist"].includes(part)),
  "Expected a local asset path");
const px = z.number().positive().max(32768);
const fraction=z.number().min(0).max(1);
const corners=z.array(z.number().min(0).max(32768)).length(4);
const shade=z.tuple([z.number(),z.number(),px,color,fraction]);
const style = z.strictObject({
  opacity:fraction,stroke:z.tuple([px,color]),gradient:z.tuple([z.number(),color,color]),
  shadow:shade,innerShadow:shade,glow:z.tuple([px,color,fraction]),
  polygon:z.array(z.tuple([z.number(),z.number()])).min(3).max(512),
  curve:z.string().max(16384),corners,
  texture:file,mask:file,clip:z.enum(["ellipse","diamond"]),bevel:px,
  blend:z.enum(["multiply","screen","overlay","darken","lighten","soft-light"]),
  slice:corners,region:z.tuple([fraction,fraction,fraction,fraction]),
  plane:z.enum(["background","middle","foreground"]),
  font: z.string().regex(/^[\p{L}\p{N} _-]+$/u), size: px, weight: z.number().int().min(1).max(1000),
  line: z.number().positive().max(10), color, fill: color,
  align: z.enum(["left", "center", "right"]), valign: z.enum(["top", "center"]), radius: z.number().nonnegative(),
}).partial();
const layer = z.strictObject({
  ...style.shape,
  kind: z.enum(["text", "shape", "image", "artwork", "photo", "group"]),
  id: id.optional(), box: z.tuple([z.number(), z.number(), px, px]).optional(),
  parent: id.optional(), role: id.optional(), style: id.optional(), asset: file.optional(),
  text: z.string().min(1).optional(), unit: z.enum(["phrase","word","character"]).optional(),
  rotate: z.number().optional(), shared: id.optional(),
  fit: z.enum(["contain","cover","fill"]).optional(),
  focus: z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]).optional(),
  flow: z.enum(["row","column","stack","orbit","radial","along","wrap","distribute","perspective"]).optional(),
  weights:z.array(px).optional(),startAngle:z.number().optional(),depth:z.number().positive().max(1).optional(),
  track:z.array(z.tuple([z.number(),z.number()])).min(2).optional(),
  justify:z.enum(["start","center","end","space"]).optional(),
  near:id.optional(),side:z.enum(["center","left","right","top","bottom"]).optional(),
  offset:z.tuple([z.number(),z.number()]).optional(), gap: z.number().nonnegative().optional(),
  anchor: z.enum(["center","top","bottom","left","right"]).optional(),
  visible: z.boolean().optional(),
  source: z.string().optional(), status: z.enum(["reuse","generate","upgrade"]).optional(),
});
const slot=z.strictObject({kind:z.literal("use"),component:id,id,box:layer.shape.box.unwrap()});
const component = z.strictObject({
  size: z.tuple([px,px]),
  layers: z.array(z.union([slot,layer.extend({
    kind:z.enum(["shape","text","image","photo","artwork"]),
    id, box:layer.shape.box.unwrap(),
  }).omit({ parent:true, flow:true, gap:true, shared:true })])).min(1),
});
const instance = z.strictObject({
  kind:z.literal("use"), id, component:id, box:layer.shape.box.unwrap(),
  anchor:layer.shape.anchor, shared:layer.shape.shared, parent:layer.shape.parent,
});
const index = z.number().int().positive().max(4096);
export const gridData = z.array(z.strictObject({
  index, distance:z.number().int().nonnegative(), parent:index.optional(), fill:color.optional(),
})).min(1).max(4096);
export const points = z.array(z.tuple([z.number(),z.number()])).min(2).max(4097);
const route = z.strictObject({
  kind:z.literal("path"),id,points:z.union([points,file]).optional(),
  grid:id.optional(),end:index.optional(),width:px.default(6),color,
});
const connector = z.strictObject({
  kind:z.literal("connect"),id,from:id,to:id,width:px.default(4),color,
});
const graph = z.strictObject({
  kind:z.literal("graph"),id,box:layer.shape.box.unwrap(),layout:z.literal("layered").default("layered"),
  nodes:z.array(id).min(1).max(256),edges:z.array(z.tuple([id,id])).max(4096),
  fill:color.default("#214BD0"),color:color.default("#FFFFFF"),
  stroke:color.default("#8597BC"),diameter:px.default(72),width:px.default(4),
});
const grid = instance.omit({parent:true}).extend({
  kind:z.literal("grid"), data:z.union([gridData,file]).optional(), component:id.optional(), rows:z.number().int().positive(),
  cols:z.number().int().positive(), gap:layer.shape.gap,
  skip:z.array(z.number().int().positive()).optional(),
  fill:style.shape.fill, radius:style.shape.radius,
});
const layers = z.array(z.discriminatedUnion("kind",[layer, instance, grid, route, connector, graph]));
const animation = z.strictObject({
  target: z.union([id,z.string().regex(/^[A-Za-z0-9_-]+-\*$/),
    z.string().regex(/^[A-Za-z0-9_-]+(?:,[A-Za-z0-9_-]+)+$/)]),
  groupBy:z.literal("distance").optional(),
  intervalMs:z.number().int().min(1).max(10000).optional(),
  clickEvery:index.optional(),
  staggerMs:z.number().int().min(0).max(10000).optional(),
  effect: z.string(), direction: z.string().optional(),
  trigger: z.string().optional(), duration: z.number().optional(), delay: z.number().optional(),
  durationMs: z.number().optional(), delayMs: z.number().optional(), order: z.number().optional(),
});
const page = z.strictObject({
  id, title: z.string().optional(), purpose: z.string().optional(), message: z.string().optional(),
  notes: z.string().optional(), sources: z.array(z.string()).optional(),
  background: color.optional(), master: id.optional(), variant: id.optional(), compare: id.optional(),
  camera:z.strictObject({
    focus:id.optional(),scale:px.default(1),move:z.tuple([z.number(),z.number()]).default([0,0]),
  }).optional(),
  ref: file.optional(), from: id.optional(),
  fidelity:z.enum(["faithful","adapt","free"]).optional(),
  frames:z.array(z.strictObject({file,step:z.number().int().min(0).max(256)})).max(30).optional(),
  expect:z.array(z.strictObject({id,box:layer.shape.box.unwrap(),plane:style.shape.plane,
    asset:file.optional(),step:z.number().int().min(0).max(256).optional()})).optional(),
  changes: z.record(id, layer.omit({ kind:true, id:true, parent:true }).extend({
    move: z.tuple([z.number(),z.number()]), scale: z.number().positive(), follow: id,
  }).partial().nullable()).optional(),
  layers: layers.default([]), animations: z.array(animation).default([]),
  transition: z.strictObject({ effect: z.string(), durationMs: z.number().optional() }).optional(),
});
const schema = z.strictObject({
  version: z.literal(1).default(1), title: z.string().min(1).default("Presentation"),
  size: z.tuple([z.number().int().min(320).max(7680), z.number().int().min(240).max(4320)]).default([1600,900]),
  background: color.default("#ffffff"), styles: z.record(id, style).default({}),
  assets: z.record(id, file).default({}), masters: z.record(id, layers).default({}),
  components: z.record(id,component).optional(),
  slides: z.array(page).min(1).max(500),
});

function action(a, index) {
  const wipe = /^wipe\((left|right|up|down)\)$/.exec(a.effect);
  const draw = a.effect==="draw", wave = a.groupBy==="distance";
  if (draw && (a.direction && !["forward","reverse"].includes(a.direction) ||
      wave || a.staggerMs!=null)) throw Error("draw requires a path and forward or reverse direction");
  if (!wave && (a.intervalMs!=null || a.clickEvery!=null || a.direction==="from-parent"))
    throw Error("Use groupBy=distance for layer timing");
  if (wave && (a.staggerMs!=null || !a.target.endsWith("-*")))
    throw Error("Distance batches require grid-* without staggerMs");
  const motion = normalizeMotion({
    effect: draw ? "reveal-in" : wipe ? "reveal-in" : a.effect === "fade" ? "fade-in" : a.effect,
    direction: draw || a.direction==="from-parent" ? "left" : wipe?.[1] ?? a.direction,
    trigger: a.trigger === "withEffect" ? "with-previous" : a.trigger,
    durationMs: a.durationMs ?? a.duration, delayMs: a.delayMs ?? a.delay, order: a.order ?? index,
  });
  if (draw) return {target:a.target,...motion,effect:"draw",direction:a.direction ?? "forward"};
  if (wave && !motion.direction) delete motion.direction;
  if (wave) return {target:a.target,...motion,groupBy:"distance",intervalMs:a.intervalMs ?? 200,
    ...(a.clickEvery ? {clickEvery:a.clickEvery}:{}),
    ...(a.direction==="from-parent"?{direction:a.direction}:{})};
  if (!motion.direction) delete motion.direction;
  return { target: a.target, ...motion, ...(a.staggerMs == null ? {} : {staggerMs:a.staggerMs}) };
}

export function readDesign(source, filename) {
  source = source.replace(/^\uFEFF/, "");
  let raw, lines;
  if (filename.endsWith(".dsl")) {
    ({deck: raw, lines} = parseDSL(source));
  } else {
    try { raw = JSON.parse(source); }
    catch (e) { throw Error(filename + ": " + e.message); }
    if (raw?.layers && !raw.slides) {
      const { layers, animations, ...deck } = raw;
      raw = { ...deck, slides: [{ id: "cover", layers, animations }] };
    }
  }
  function fail(key, message) {
    let where = key;
    while (lines && where && !lines.has(where)) where = where.split(".").slice(0,-1).join(".");
    const line = lines?.get(where);
    throw Error(filename + (line ? ":" + line : "") + " $." + key + " " + message);
  }
  try {raw=templates(raw);} catch(err){fail("",err.message);}
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    fail(issue.path.join("."), issue.message);
  }
  const deck = parsed.data;
  for (const list of [...Object.values(deck.masters), ...Object.values(deck.components ?? {}).map(c=>c.layers),
    ...deck.slides.map(s => s.layers)]) {
    for (const n of list) {
      if (n.kind === "artwork") n.unit ??= "phrase";
      if (["artwork","image","photo"].includes(n.kind) && n.id && n.id !== "_")
        n.asset ??= Object.hasOwn(deck.assets, n.id) ? n.id : n.id + ".png";
    }
  }
  const ids = new Set();
  for (const [i, s] of deck.slides.entries()) {
    const key = "slides." + i;
    if (ids.has(s.id)) fail(key, "Duplicate page " + s.id);
    if (s.from && !ids.has(s.from)) fail(key, "Unknown earlier page " + s.from);
    if (s.changes && !s.from) fail(key, "Changes require from");
    if (s.master && !Object.hasOwn(deck.masters, s.master)) fail(key, "Unknown master " + s.master);
    ids.add(s.id);
    if (s.transition) {
      try { s.transition = normalizeTransition(s.transition); }
      catch (e) { fail(key + ".transition", e.message); }
    }
    s.animations = s.animations.map((a, j) => {
      try { return action(a, j); }
      catch (e) { fail(key + ".animations." + j, e.message); }
    });
  }
  return { deck, fail };
}
