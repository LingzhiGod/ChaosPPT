import path from "node:path";
import { createRequire } from "node:module";
import { readFile, writeFile, realpath, stat, mkdir, readdir, cp } from "node:fs/promises";
import {readDesign,gridData,points} from "./design/schema.js";
import { compileDesign } from "./design/compile.js";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { normalizeTransition } from "./motion/contract.js";
export const engineVersion = createRequire(import.meta.url)("../package.json").version;
export const engineRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const relative = z
  .string()
  .min(1)
  .refine(
    (s) =>
      !path.isAbsolute(s) &&
      !s.split(/[\\/]/).includes("..") &&
      !/[\\\x00?#]/.test(s),
    "Use a project-relative file path without traversal, query, or fragment",
  );
const id = z.string().regex(/^[a-zA-Z0-9_-]+$/);
const font = z
  .object({
    family: z.string().min(1),
    file: relative,
    weight: z
      .string()
      .regex(/^(normal|bold|[1-9][0-9]{0,2}|1000)( (?:[1-9][0-9]{0,2}|1000))?$/)
      .default("400"),
    style: z.enum(["normal", "italic", "oblique"]).default("normal"),
    sample: z.string().default("ABC中文123"),
  })
  .strict();
const transition = z
  .object({
    effect: z.enum(["none", "fade", "morph"]),
    durationMs: z.number().int().min(0).max(5000).optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    try {
      normalizeTransition(value);
    } catch (e) {
      ctx.addIssue({ code: "custom", message: e.message });
    }
  });
const slide = z
  .object({
    id,
    file: relative,
    title: z.string().optional(),
    message: z.string().optional(),
    purpose: z.string().optional(),
    sources: z.array(z.string()).default([]),
    notes: z.string().default(""),
    master: id.optional(),
    transition: transition.optional(),
  })
  .strict();
const schema = z
  .object({
    version: z.literal(1),
    title: z.string().min(1),
    size: z
      .object({
        width: z.number().int().min(320).max(7680),
        height: z.number().int().min(240).max(4320),
      })
      .strict()
      .default({ width: 1600, height: 900 }),
    theme: relative.optional(),
    fonts: z.array(font).default([]),
    masters: z.record(id, relative).default({}),
    slides: z.array(slide).min(1).max(500),
    render: z
      .object({
        timeoutMs: z.number().int().min(1000).max(120000).default(15000),
        scale: z.number().min(1).max(4).default(2),
        allowRemote: z.boolean().default(false),
        seed: z.number().int().default(42),
      })
      .strict()
      .default({ timeoutMs: 15000, scale: 2, allowRemote: false, seed: 42 }),
  })
  .strict()
  .superRefine((d, ctx) => {
    const ids = new Set();
    for (const s of d.slides) {
      if (ids.has(s.id))
        ctx.addIssue({
          code: "custom",
          message: `Duplicate slide id: ${s.id}`,
        });
      ids.add(s.id);
      if (s.master && !d.masters[s.master])
        ctx.addIssue({
          code: "custom",
          message: `Unknown master: ${s.master}`,
        });
    }
  });
export function validateManifest(value) {
  return schema.parse(value);
}
export async function safeFile(root, relativePath) {
  if (
    path.isAbsolute(relativePath) ||
    relativePath.includes("\0") ||
    relativePath.includes("\\")
  )
    throw new Error("Unsafe project path");
  const base = await realpath(root),
    target = path.resolve(base, relativePath);
  if (target !== base && !target.startsWith(base + path.sep))
    throw new Error("Path leaves project root");
  const actual = await realpath(target);
  if (actual !== base && !actual.startsWith(base + path.sep))
    throw new Error("Symlink leaves project root");
  if (!(await stat(actual)).isFile()) throw new Error("Expected a file");
  return actual;
}
export async function loadProject(root) {
  root = await realpath(root);
  const names = await readdir(root);
  const designs = ["design.json","design.dsl"].filter(f => names.includes(f));
  if (designs.length && !names.includes("deck.json")) {
    if (designs.length > 1) throw Error("Choose one design source: design.json or design.dsl");
    const file = designs[0];
    const source = await readFile(await safeFile(root, file), "utf8");
    const parsed = readDesign(source,file);
    const inputs = new Map();
    const lists = [...Object.values(parsed.deck.masters),...parsed.deck.slides.map(s=>s.layers)];
    for (const list of lists) for (const layer of list) {
      const name = layer.data ?? layer.points;
      if (typeof name !== "string") continue;
      const input = inputs.get(name) ?? await readFile(await safeFile(root,name),"utf8");
      inputs.set(name,input);
      try {
        const data = JSON.parse(input.replace(/^\uFEFF/,""));
        if (layer.kind==="grid") layer.data=gridData.parse(data);
        else layer.points=points.parse(data);
      } catch (err) { throw Error(name+" · "+err.message); }
    }
    const design = compileDesign(source,file,parsed);
    design.inputs = inputs;
    design.input = { file, source };
    return { root, manifest: validateManifest(design.manifest), design };
  }
  const manifest = validateManifest(
    JSON.parse(await readFile(await safeFile(root, "deck.json"), "utf8")),
  );
  // Font/image failures are diagnosed by the browser. Page/theme/master failures are configuration errors.
  for (const f of [
    manifest.theme,
    ...Object.values(manifest.masters),
    ...manifest.slides.map((s) => s.file),
  ].filter(Boolean))
    await safeFile(root, f);
  return { root, manifest };
}
export async function initProject(destination, source = "html", visual=false) {
  if (!["html", "dsl", "json"].includes(source)) throw Error("--source expects html, dsl or json");
  const root = path.resolve(destination);
  await mkdir(root, { recursive: true });
  if ((await readdir(root)).length)
    throw new Error("Init destination must be empty");
  if (visual) await cp(path.join(engineRoot,"assets/design-spec.md"),path.join(root,"design-spec.md"));
  if (source !== "html") {
    const file = "design." + source;
    const dsl = 'deck "Presentation" 1600 900 #ffffff\nstyle title size=72 weight=700 align=center valign=center\npage cover\ntext title 0 0 1320 150 "Presentation" role=title anchor=center\n';
    const content = source === "dsl" ? dsl : JSON.stringify(compileDesign(dsl,"design.dsl").deck,null,2);
    await writeFile(path.join(root,file),content,{flag:"wx"});
    return { root, manifest:file };
  }
  await cp(path.join(engineRoot, "templates/controls"), root, {
    recursive: true,
  });
  return { root, manifest: "deck.json" };
}
export function fileUrl(p) {
  return "/files/" + p.split("/").map(encodeURIComponent).join("/");
}
