// The text syntax only constructs data. Expressions and executable CSS are not accepted.
const number = /^-?(?:\d+\.?\d*|\.\d+)$/;
function tokens(line) {
  const result = [];
  let i = 0;
  while (i < line.length) {
    if (/\s/.test(line[i])) { i++; continue; }
    let value = "";
    while (i < line.length && !/\s/.test(line[i])) {
      if (line[i] !== '"') { value += line[i++]; continue; }
      const start = i++;
      while (i < line.length && line[i] !== '"') i += line[i] === "\\" ? 2 : 1;
      if (i >= line.length) throw Error("Unclosed quoted string");
      value += JSON.parse(line.slice(start, ++i));
    }
    result.push(value);
  }
  return result;
}

function fields(args, camera=false) {
  const out = Object.create(null);
  for (const token of args) {
    const at = token.indexOf("=");
    if (at < 1) throw Error("Expected key=value, got " + token);
    const key = token.slice(0, at), v = token.slice(at + 1);
    if (!/^[a-zA-Z]\w*$/.test(key) || Object.hasOwn(out, key))
      throw Error("Invalid or duplicate key " + key);
    if (key==="polygon") out[key]=v.split("|").map(pair=>pair.split(",").map(Number));
    else if (["stroke","gradient","shadow","innerShadow","glow","corners","region","slice"].includes(key))
      out[key]=v.split(",").map(t=>number.test(t)?Number(t):t);
    else if (camera && key==="focus") out[key]=v;
    else if (key==="nodes") out[key]=v.split(",");
    else if (key==="edges") out[key]=v.split(",").map(edge=>edge.split("-"));
    else if (key==="points" && v.includes("|")) out[key]=v.split("|").map(pair=>pair.split(",").map(Number));
    else if (["box", "focus", "move", "skip"].includes(key)) out[key] = v.split(",").map(n => number.test(n) ? Number(n) : NaN);
    else if (["bevel","opacity","end","width","diameter","intervalMs","clickEvery","rows", "cols", "staggerMs", "scale", "gap", "rotate", "size", "weight", "line", "radius", "durationMs", "delayMs", "order"].includes(key))
      out[key] = Number(v);
    else if (key === "visible") out[key] = v === "true" ? true : v === "false" ? false : v;
    else out[key] = v;
  }
  return out;
}

export function parseDSL(source) {
  const deck = { slides: [], styles: Object.create(null), assets: Object.create(null), masters: Object.create(null) };
  const lines = new Map();
  let current, currentPath, stack = [], started = false;
  for (const [i, raw] of source.split(/\r?\n/).entries()) {
    const line = raw.trim();
    if (!line || line.startsWith("//")) continue;
    try {
      const [op, ...args] = tokens(line);
      const take = () => {
        if (!args.length) throw Error("Missing argument for " + op);
        return args.shift();
      };
      const mark = key => lines.set(key, i + 1);
      if (op === "deck") {
        if (started || current) throw Error("Declare the deck once, before pages");
        started = true;
        deck.title = take();
        if (args.length) deck.size = [Number(take()), Number(take())];
        if (args.length) deck.background = take();
        mark("");
      } else if (op === "style" || op === "asset") {
        const id = take(), key = op === "style" ? "styles" : "assets";
        if (Object.hasOwn(deck[key], id)) throw Error("Duplicate " + op + " " + id);
        deck[key][id] = op === "asset" ? take() : fields(args.splice(0));
        mark(key + "." + id);
      } else if (op === "page" || op === "master" || op === "component") {
        if (stack.length) throw Error("Close the previous group with end");
        if (op === "page" && !started && !current && number.test(args[0])) {
          deck.size = [Number(take()), Number(take())];
          deck.background = take();
          args.unshift("cover");
        }
        const id = take();
        if (op === "component") {
          deck.components ??= Object.create(null);
          if (Object.hasOwn(deck.components,id)) throw Error("Duplicate component " + id);
          current = { size:[Number(take()),Number(take())], layers:[] };
          deck.components[id] = current;
          currentPath = "components." + id;
        } else if (op === "master") {
          if (Object.hasOwn(deck.masters, id)) throw Error("Duplicate master " + id);
          current = { layers: [] };
          deck.masters[id] = current.layers;
          currentPath = "masters." + id;
        } else {
          current = { id, layers: [], animations: [] };
          if (args.length && !args[0].includes("=")) current.title = take();
          const opts = fields(args.splice(0));
          if (Object.hasOwn(opts, "id")) throw Error("Page ID already specified");
          Object.assign(current, opts);
          currentPath = "slides." + deck.slides.length;
          deck.slides.push(current);
        }
        mark(currentPath);
      } else if (!current) throw Error("Declare a page or master first");
      else if (op === "end") {
        if (!stack.pop()) throw Error("Unexpected end");
      } else if (op==="camera") {
        if (!current.id || current.camera) throw Error("Expected one camera per page");
        current.camera=fields(args.splice(0),true);
      } else if (["animate", "transition", "change", "remove"].includes(op)) {
        if (!current.id) throw Error(op + " requires a slide");
        if (op === "transition") {
          mark(currentPath + ".transition");
          current.transition = { effect: take(), ...(args.length ? { durationMs: Number(take()) } : {}) };
        } else if (op === "animate") {
          const target = take(), effect = take();
          mark(currentPath + ".animations." + current.animations.length);
          const options = args.length && !args[0].includes("=")
            ? { trigger: take(), duration: Number(take()), delay: args.length ? Number(take()) : 0 }
            : fields(args.splice(0));
          current.animations.push({ target, effect, ...options });
        } else {
          const id = take();
          mark(currentPath + ".changes." + id);
          current.changes ??= Object.create(null);
          if (Object.hasOwn(current.changes, id)) throw Error("Duplicate change " + id);
          current.changes[id] = op === "remove" ? null : fields(args.splice(0));
        }
      } else {
        const id = take();
        const layer = { kind: op, id };
        if (op === "use") layer.component = take();
        if (args.length >= 4 && args.slice(0,4).every(n => number.test(n)))
          layer.box = Array.from({ length: 4 }, () => Number(take()));
        if (["text", "artwork"].includes(op)) layer.text = take();
        const opts = fields(args.splice(0));
        if (["id", "kind", "parent", "text"].some(k => Object.hasOwn(opts, k)))
          throw Error("Use positional arguments and group nesting");
        Object.assign(layer, opts);
        if (stack.length) layer.parent = stack.at(-1);
        if (op === "group") stack.push(id);
        if (op==="use" && opts.component) throw Error("Use the positional component name");
        mark(currentPath + (current.id || current.size ? ".layers." : ".") + current.layers.length);
        current.layers.push(layer);
      }
      if (args.length) throw Error("Unexpected argument " + args[0]);
    } catch (e) {
      throw Error("design.dsl:" + (i + 1) + " " + e.message);
    }
  }
  if (stack.length) throw Error("design.dsl: unclosed group " + stack.at(-1));
  return { deck, lines };
}
