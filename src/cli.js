#!/usr/bin/env node
import {capabilities,initWorkflow,protection,workflow} from "./workflow.js";
import {compareSource} from "./source-diff.js";
import {study} from "./study.js";
import { parseArgs } from "node:util";
import { engineVersion, initProject, loadProject } from "./project.js";
import { startServer } from "./server.js";
import { inspectProject, buildProject } from "./renderer.js";
import { verifyProject } from "./verify.js";
import { checkPlayback } from "./playback.js";
const help = `ChaosPPT ${engineVersion} — DSL, JSON and HTML presentation engine

Usage: chaosppt <command> <project-dir> [options]

  capabilities  List supported workflows, optionally --task MODE (no project argument)
  study      Inspect source.pptx --out NEW_DIRECTORY (objects and reusable media)
  init       Create an HTML starter or a minimal JSON/DSL project
  scene      Print normalized design JSON for a DSL or JSON project
  dev        Local preview with keyboard navigation and live reload
  playback   Play the deck headlessly and capture transition frames and click steps
  inspect    Diagnose all slides without writing artifacts
  render     Render PNGs and report to <project>/.chaosppt-preview
  export     Export PNGs plus PDF and/or compatible/editable PPTX to dist
  verify     Check current source fingerprint and generated artifacts

Options:
  --json                Structured output (all commands)
  --task MODE           create | beautify | redesign | reconstruct | adapt
  --project DIR         Apply DIR/workflow.json when verifying a standalone PPTX
  --original FILE       Compare exported PPTX or verify RESULT.pptx against source
  --visual              Add a visual brief to a new project
  --source html|dsl|json  Source type for init (default html)
  --summary             Compact diagnostics and design review (inspect/render/export)
  --incremental         Reuse unchanged static pages on full render, implies --summary
  --boards              Render design comparisons and text-free overviews (implies summary)
  --preview             Verify the last render instead of the exported dist
  --slides id1,id2       Select pages for inspect/render in manifest order
  --scale 1..4           PNG pixel ratio for inspect/render/export
  --format pdf,pptx,html Export formats (default: pdf,pptx)
  --motion-mode native  native (default) or static; PDF/PNG always authored static layout
  --keep-motion-groups  Preserve animated child nesting even if WPS drops child effects
  --pptx-mode editable  editable (DSL/JSON default) or compatible (HTML default)
  --pdf-mode vector     vector (default) or raster
  --port 4173           Dev server port (default: auto)
  --help                Show this help
  --version             Show the engine version

Exit codes: 0 success; 1 diagnostics/verification failure; 2 usage/configuration/runtime error.
Render and export replace separate engine-owned directories. Failed exports preserve prior output.
`;
let json = process.argv.includes("--json");
try {
  const { values: v, positionals: p } = parseArgs({
    allowPositionals: true,
    strict: true,
    options: {
      json: { type: "boolean" },
      project: {type:"string"}, task: { type:"string" }, original: {type:"string"},
      out: { type: "string" },
      visual: { type:"boolean" },
      source: { type: "string" },
      summary: { type: "boolean" },
      incremental: { type: "boolean" },
      boards: { type: "boolean" },
      preview: { type: "boolean" },
      slides: { type: "string" },
      scale: { type: "string" },
      format: { type: "string" },
      "pdf-mode": { type: "string" },
      "pptx-mode": { type: "string" },
      "motion-mode": { type: "string" },
      "keep-motion-groups": { type: "boolean" },
      port: { type: "string" },
      help: { type: "boolean", short: "h" },
      version: { type: "boolean", short: "v" },
    },
  });
  json = !!v.json;
  if (v.version) {
    process.stdout.write((json ? JSON.stringify({ version: engineVersion }) : engineVersion) + "\n");
  } else if (v.help || p.length === 0) {
    process.stdout.write(help);
  } else {
    const [command, root] = p;
    if (command==="capabilities"?p.length!==1:(!root||p.length!==2))
      throw new Error("Expected command and project directory; use --help");
    const allowed = {
      capabilities:["task"],
      study:["out"],
      init: ["source","visual","task"],
      scene: [],
      dev: ["port"],
      playback: [],
      inspect: ["slides", "scale", "summary"],
      render: ["slides", "scale", "summary", "incremental", "boards"],
      export: ["original","format", "pdf-mode", "pptx-mode", "motion-mode", "keep-motion-groups", "scale", "summary"],
      verify: ["preview","original","project"],
    };
    if (!Object.hasOwn(allowed, command))
      throw new Error(`Unknown command: ${command}`);
    for (const key of Object.keys(v))
      if (!["json", "help"].includes(key) && !allowed[command].includes(key))
        throw new Error(`--${key} is not supported by ${command}`);
    const scale = v.scale === undefined ? undefined : Number(v.scale);
    if (
      scale !== undefined &&
      (!Number.isFinite(scale) || scale < 1 || scale > 4)
    )
      throw new Error("--scale must be between 1 and 4");
    const ids = v.slides?.split(",");
    if (ids && (ids.some((s) => !s) || new Set(ids).size !== ids.length))
      throw new Error("--slides requires unique, nonempty IDs");
    if(v.original!==undefined&&!v.original.trim()) throw Error("Expected a nonempty --original path");
    if(v.preview&&v.original) throw Error("--original compares PPTX, not preview");
    let result;
    if(command==="capabilities") result=capabilities(v.task);
    if (command === "playback") result = await checkPlayback(root);
    if (command === "study") result = await study(root,v.out);
    if (command === "init") {
      if(v.task!==undefined) capabilities(v.task);
      result={ok:true,...await initProject(root,v.source,v.visual)};
      if(v.task){await initWorkflow(root,v.task);result.task=v.task;}
    }
    if (command === "scene") {
      const { design } = await loadProject(root);
      if (!design) throw Error("scene requires design.json or design.dsl");
      result = { ok:true, design:design.deck };
    }
    if (command === "dev") {
      const port = v.port === undefined ? 0 : Number(v.port);
      if (!Number.isInteger(port) || port < 0 || port > 65535)
        throw new Error("--port must be an integer from 0 to 65535");
      const s = await startServer(root, { port });
      result = { ok: true, url: s.url };
      for (const signal of ["SIGINT", "SIGTERM"])
        process.once(signal, () => {
          s.close().then(() => process.exit(0));
        });
    }
    if (command === "inspect")
      result = await inspectProject(root, { ids, scale, summary: v.summary });
    if (command === "render") result = await buildProject(root, {
      ids, scale, summary: v.summary || v.incremental || v.boards,
      incremental: v.incremental, boards: v.boards,
    });
    if (command === "export")
      result = await buildProject(root, {
        original:v.original,
        formats: (v.format || "pdf,pptx").split(","),
        pdfMode: v["pdf-mode"] || "vector",
        pptxMode: v["pptx-mode"],
        motionMode: v["motion-mode"] || "native",
        keepMotionGroups: v["keep-motion-groups"],
        summary: v.summary,
        scale,
      });
    if(command==="verify"){
      if(v.project&&(!v.original||!/\.pptx$/i.test(root))) throw Error("--project requires verify RESULT.pptx --original SOURCE.pptx");
      if(v.original&&/\.pptx$/i.test(root)){
        const plan=v.project?await workflow(v.project):{};
        if(v.project&&!plan.task) throw Error("Missing workflow.json in --project");
        result=await compareSource(v.original,root,protection(plan,v.original));
      }
      else result=await verifyProject(root,{preview:v.preview,original:v.original});
    }
    process.stdout.write(JSON.stringify(result, null, json ? 0 : 2) + "\n");
    if (!result.ok) process.exitCode = 1;
  }
} catch (e) {
  const result = {
    ok: false,
    error: e.message,
    ...(e.report ? { report: e.report } : {}),
  };
  (json ? process.stdout : process.stderr).write(
    JSON.stringify(result, null, json ? 0 : 2) + "\n",
  );
  process.exitCode =
    e.report || e.message.startsWith("Verification failed") ? 1 : 2;
}
