import {workflow,protection} from "./workflow.js";
import {compareSource} from "./source-diff.js";
import {notesText,normalizeNotes} from "./presentation-parts.js";
import {brief,directionBoard,presenterCues} from "./direction.js";
import path from "node:path";
import {
  readFile,
  writeFile,
  mkdir,
  mkdtemp,
  rename,
  rm,
  lstat,
  open,
} from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import { chromium } from "playwright";
import { browserOptions } from "./browser.js";
import { PDFDocument } from "pdf-lib";
import {offlineDeck} from "./offline.js";
import pptxgen from "pptxgenjs";
import { engineVersion, loadProject, safeFile } from "./project.js";
import { startServer, projectFingerprint } from "./server.js";
import { prepareMedia, captureMedia, captureBackground } from "./media.js";
import { inspectDOM, matchingStyles } from "./diagnostics.js";
import { pageReview, compactReport } from "./review.js";
import { auditMotion, auditScene } from "./design/audit.js";
import { describeDesign } from "./design/compile.js";
import { previewCache, contactSheets, captureBoard, staticPage, writePreviewIndex } from "./preview.js";
import { extractControls } from "./editable/controls.js";
import { captureEditableScene } from "./editable/capture.js";
import { finalizeEditablePackage } from "./editable/package.js";
import { writeEditableScene } from "./editable/write.js";
import { validateMotionDeck } from "./motion/resolve.js";
import { applyNativeMotion } from "./motion/pptx.js";
import { verifyDirectory, verifyProject } from "./verify.js";
const sha = (buffer) => createHash("sha256").update(buffer).digest("hex");
function withDeadline(promise, ms, message) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}
function summarize(slides) {
  const issues = slides.flatMap((s) => s.issues);
  return {
    ok: !issues.some((i) => i.severity === "error"),
    errors: issues.filter((i) => i.severity === "error").length,
    warnings: issues.filter((i) => i.severity === "warning").length,
    slides,
  };
}
export async function visitSlides(
  root,
  { ids, scale, onPage, validateControls = false, summary = false,
    cache, onReuse, onComplete } = {},
) {
  const project = await loadProject(root),
    d = project.manifest;
  if (ids?.some((id) => !d.slides.some((s) => s.id === id)))
    throw new Error("Unknown slide ID in --slides");
  const selected = d.slides.filter((s) => !ids || ids.includes(s.id));
  const server = await startServer(root);
  let browser;
  const reports = [];
  try {
    browser = await chromium.launch(browserOptions(chromium));
    for (const slide of selected) {
      if (cache) {
        const hit = await onReuse(slide, browser);
        if (hit) {
          reports.push(hit);
          continue;
        }
      }
      const context = await browser.newContext({
        viewport: d.size,
        deviceScaleFactor: scale ?? d.render.scale,
        locale: "zh-CN",
        timezoneId: "UTC",
        colorScheme: "light",
        reducedMotion: "reduce",
        serviceWorkers: "block",
        acceptDownloads: false,
      });
      const issues = [];
      const issue = (code, message) =>
        issues.push({
          slideId: slide.id,
          elementId: null,
          severity: "error",
          code,
          message,
        });
      await context.route("**/*", async (route) => {
        const url = route.request().url();
        if (
          !d.render.allowRemote &&
          !url.startsWith(server.url + "/") &&
          !/^(data|blob):/.test(url)
        ) {
          issue("REMOTE_RESOURCE_BLOCKED", url);
          await route.abort();
        } else await route.continue();
      });
      // WebSockets bypass ordinary HTTP routing; disable them in the default offline mode.
      if (!d.render.allowRemote)
        await context.routeWebSocket(/.*/, (ws) => ws.close());
      const page = await context.newPage();
      const inflight = new Set();
      let cacheable = !!cache && !d.render.allowRemote;
      page.on("request", (r) => {
        inflight.add(r);
        if (!cacheable) return;
        const url = new URL(r.url());
        if (url.pathname.startsWith("/files/")) {
          try {
            if (cache.pages.has(decodeURIComponent(url.pathname.slice(7)))) cacheable = false;
          } catch { cacheable = false; }
        } else if (url.pathname !== "/slide/" + slide.id &&
                   !url.pathname.startsWith("/__engine/") && url.protocol !== "data:")
          cacheable = false;
      });
      page.on("requestfinished", (r) => inflight.delete(r));
      page.on("requestfailed", (r) => inflight.delete(r));
      page.setDefaultTimeout(d.render.timeoutMs);
      page.on("pageerror", (e) => issue("SCRIPT_ERROR", e.message));
      page.on("console", (m) => {
        if (m.type() === "error") issue("CONSOLE_ERROR", m.text());
      });
      page.on("response", (r) => {
        if (r.status() >= 400)
          issue("RESOURCE_FAILED", `${r.status()} ${r.url()}`);
      });
      page.on("requestfailed", (r) =>
        issue("REQUEST_FAILED", `${r.url()}: ${r.failure()?.errorText}`),
      );
      page.on("dialog", (dialog) => dialog.dismiss());
      let report = {
        slideId: slide.id,
        title: slide.title || slide.id,
        elements: [],
        issues: [],
      };
      let ready = false;
      let media = [];
      let motion;
      let controls;
      try {
        await withDeadline(
          (async () => {
            const response = await page.goto(
              `${server.url}/slide/${slide.id}`,
              { waitUntil: "load", timeout: d.render.timeoutMs },
            );
            if (!response?.ok())
              throw new Error("Slide document failed to load");
            const prepared = await page.evaluate(() =>
              window.ChaosPPT.prepare(),
            );
            for (const failure of prepared.failures)
              issue(
                failure.split(":")[0].includes("_")
                  ? failure.split(":")[0]
                  : "ASYNC_TASK_FAILED",
                failure,
              );
            const preparedMedia = await prepareMedia(page, root);
            media = preparedMedia.media;
            for (const item of preparedMedia.issues)
              issues.push({ ...item, slideId: slide.id });
            // Tasks can trigger CSS background requests after the load event. Drain these too.
            let quietSince = Date.now();
            while (inflight.size || Date.now() - quietSince < 120) {
              if (inflight.size) quietSince = Date.now();
              await new Promise((r) => setTimeout(r, 25));
            }
            await page.evaluate(
              () =>
                new Promise((resolve) =>
                  requestAnimationFrame(() => requestAnimationFrame(resolve)),
                ),
            );
            report = await page.evaluate(inspectDOM, summary);
            if (validateControls || summary) {
              const specs = project.design?.pages.get(slide.id).nodes;
              controls = await page.evaluate(extractControls,specs?.filter(n=>n.paint).map(n=>[n.id,n.paint]));
              if (summary) report.review = pageReview(controls?.scene, slide, d.slides.indexOf(slide),
                project.design?.pages.get(slide.id).slide);
            }
            if (validateControls) {
              for (const i of controls?.errors || [])
                issues.push({ ...i, slideId: slide.id });
            }
            try {
              motion = await page.evaluate(() =>
                window.ChaosPPT.motion.collect(),
              );
              if (project.design) auditMotion(project.design.pages.get(slide.id), motion);
              for (const warning of motion.compatibilityWarnings || [])
                issues.push({ ...warning, slideId: slide.id });
            } catch (e) {
              issue("MOTION_INVALID", e.message);
            }
            ready = true;
          })(),
          d.render.timeoutMs,
          `RENDER_TIMEOUT: ${slide.id} exceeded ${d.render.timeoutMs}ms; check waitUntil tasks and resource loading`,
        );
        if (onPage)
          await withDeadline(
            onPage({ page, slide, manifest: d, report, issues, media, motion, controls }),
            d.render.timeoutMs * 2,
            "CAPTURE_TIMEOUT",
          );
      } catch (e) {
        issue(
          e.message.startsWith("RENDER_TIMEOUT")
            ? "RENDER_TIMEOUT"
            : "RENDER_FAILED",
          e.message,
        );
      } finally {
        if (summary) {
          const all = [...report.issues, ...issues];
          const targets = [...new Set(all.map(i => i.elementId).filter(Boolean))];
          if (targets.length && ready) {
            const styles = new Map(await page.evaluate(matchingStyles, targets).catch(() => []));
            for (const i of all) if (styles.has(i.elementId)) i.styles = styles.get(i.elementId);
          }
          if (cacheable && ready && !media.length && report.review &&
              await page.evaluate(staticPage).catch(() => false))
            report.cacheKey = cache.key(slide, browser);
        }
        reports.push({
          ...report,
          ready,
          ...(motion ? { motion } : {}),
          issues: [...report.issues, ...issues],
        });
        await context.close();
      }
    }
    if (selected.length === d.slides.length && reports.every((r) => r.motion)) {
      try {
        validateMotionDeck(reports.map((r) => r.motion));
      } catch (e) {
        reports.at(-1).issues.push({
          slideId: reports.at(-1).slideId,
          elementId: null,
          severity: "error",
          code: "MOTION_INVALID",
          message: e.message,
        });
      }
    }
    if (onComplete) await onComplete(browser);
    return { project, ...summarize(reports) };
  } finally {
    if (browser) await browser.close();
    await server.close();
  }
}
export async function inspectProject(root, options = {}) {
  const { project, ...report } = await visitSlides(root, {
    ...options,
    validateControls: true,
  });
  const result = { project: project.root, ...report };
  if (options.summary)
    return compactReport({ ...result, themePolicy:(await workflow(project.root)).theme, partial: report.slides.length < project.manifest.slides.length });
  return result;
}
export async function publish(root, temp, target) {
  const out = path.join(root, target),
    backup = path.join(root, `.chaosppt-previous-${randomUUID()}`);
  let exists = false;
  try {
    const s = await lstat(out);
    if (s.isSymbolicLink() || !s.isDirectory())
      throw new Error(
        target + " must be an engine-owned directory, not a symlink or file",
      );
    await readFile(path.join(out, ".chaosppt-output"));
    exists = true;
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
    const s = await lstat(out).catch(() => null);
    if (s)
      throw new Error(
        "Refusing to overwrite " + target + " without .chaosppt-output marker",
      );
  }
  if (exists) await rename(out, backup);
  try {
    await rename(temp, out);
  } catch (e) {
    if (exists) await rename(backup, out);
    throw e;
  }
  if (exists) await rm(backup, { recursive: true, force: true });
  return out;
}
export async function buildProject(
  root,
  {
    original,
    formats = [],
    pdfMode = "vector",
    pptxMode,
    motionMode = "native",
    keepMotionGroups = false,
    incremental = false,
    boards = false,
    summary = incremental || boards,
    ids,
    scale,
  } = {},
) {
  if (incremental && (formats.length || ids || !summary))
    throw new Error("--incremental requires a full render without --slides");
  if (boards && (incremental || formats.length))
    throw new Error("--boards requires a fresh render without --incremental");
  if (formats.some((f) => !["pdf", "pptx", "html"].includes(f)))
    throw new Error("Supported export formats: pdf,pptx,html");
  if (!["vector", "raster"].includes(pdfMode))
    throw new Error("PDF mode must be vector or raster");
  if (pptxMode !== undefined && !["compatible", "editable"].includes(pptxMode))
    throw new Error("PPTX mode must be compatible or editable");
  if (!["native", "static"].includes(motionMode))
    throw new Error("Motion mode must be native or static");
  const project = await loadProject(root);
  pptxMode ??= project.design && formats.includes("pptx") ? "editable" : "compatible";
  root = project.root;
  const policy=await workflow(root);
  const preserve=formats.length?protection(policy,original):undefined;
  if(preserve&&!formats.includes("pptx")) throw Error("Protected delivery requires PPTX in --format");
  if(original&&path.resolve(original).toLowerCase().startsWith(path.join(root,"dist").toLowerCase()+path.sep))
    throw Error("Keep the original outside generated dist");
  const originalHash=preserve?sha(await readFile(original)):undefined;
  if (formats.includes("html") && !project.design && motionMode !== "static")
    throw Error("Live offline export requires design.dsl or design.json. For custom HTML use --motion-mode static.");
  const lockPath = path.join(root, ".chaosppt-build.lock");
  const lock = await open(lockPath, "wx").catch((e) => {
    throw new Error(
      e.code === "EEXIST"
        ? "Another build holds .chaosppt-build.lock. Remove only after confirming no build is running."
        : e.message,
    );
  });
  let temp;
  try {
    await lock.writeFile(String(process.pid));
    const files = incremental ? new Map() : undefined;
    const plan = boards ? await brief(root) : null;
    const fingerprint = await projectFingerprint(root, files, {project, boards});
    temp = await mkdtemp(path.join(root, ".chaosppt-build-"));
    await mkdir(path.join(temp, "slides"));
    if (project.design && !formats.length) {
      const { specification, assets } = describeDesign(project.design);
      await writeFile(path.join(temp,"design-spec.md"),specification);
      await writeFile(path.join(temp,"assets.json"),JSON.stringify(assets,null,2));
    }
    const pdf = await PDFDocument.create();
    pdf.setTitle(project.manifest.title);
    pdf.setCreator("ChaosPPT");
    const images = [];
    const cache = incremental
      ? await previewCache(project, files, temp, scale ?? project.manifest.render.scale)
      : null;
    let overview;
    const panels = { layout:[], compare:[], structure:[] }, comparisons=[];
    const imageName = id => `slides/${String(images.length + 1).padStart(3, "0")}-${id}.png`;
    const scenes = new Map();
    const requestedMotion = [],
      effectiveMotion = [];
    const conversion = { version: 1, mode: pptxMode, slides: [] };
    const result = await visitSlides(root, {
      validateControls: pptxMode === "editable" || (!formats.length && summary),
      summary, cache,
      onReuse: async (slide, browser) => {
        const hit = await cache.reuse(slide, browser, imageName(slide.id));
        if (!hit) return null;
        images.push(hit.image);
        return hit.report;
      },
      onComplete: summary && !formats.length ? async browser => {
        overview = await contactSheets(browser, temp, images, project.manifest);
        if (boards) for (const [prefix, pages] of Object.entries(panels))
          overview.push(...await contactSheets(browser,temp,pages,project.manifest,prefix));
      } : undefined,
      ids,
      scale,
      onPage: async ({
        page,
        slide,
        manifest: d,
        report,
        issues,
        media,
        motion,
        controls,
      }) => {
        if (motion) {
          requestedMotion.push(motion);
          const effective =
            motionMode === "static"
              ? {
                  ...motion,
                  events: [],
                  shared: [],
                  steps: 0,
                  transition: { effect: "none", durationMs: 0 },
                }
              : motion;
          if (
            formats.includes("pptx") &&
            pptxMode === "compatible" &&
            (effective.events.length ||
              effective.shared.length ||
              effective.transition.effect === "morph")
          )
            throw new Error(
              "Control animations/shared Morph require --pptx-mode editable, or explicit --motion-mode static",
            );
          effectiveMotion.push(effective);
        }
        const index = images.length + 1,
          name = imageName(slide.id);
        // Screen media keeps PDF layout consistent with screenshot; @page still sets physical size.
        await page.emulateMedia({ media: "screen" });
        const png = await page.screenshot({
          type: "png",
          clip: { x: 0, y: 0, width: d.size.width, height: d.size.height },
          timeout: d.render.timeoutMs,
        });
        await writeFile(path.join(temp, name), png);
        if (boards) comparisons.push(...await captureBoard(page,temp,project,{ id:slide.id, file:name },{
          type:"png", clip:{x:0,y:0,width:d.size.width,height:d.size.height},
          timeout:d.render.timeoutMs,
        },panels));
        const capturedMedia = await captureMedia(page, media, temp, slide.id);
        let background;
        if (media.length) {
          const bg = await captureBackground(page, media, {
            type: "png",
            clip: { x: 0, y: 0, width: d.size.width, height: d.size.height },
            timeout: d.render.timeoutMs,
          });
          const file = `slides/${String(index).padStart(3, "0")}-${slide.id}-background.png`;
          await writeFile(path.join(temp, file), bg);
          background = { file, sha256: sha(bg) };
        }
        images.push({
          ...(background ? { background, media: capturedMedia } : {}),
          id: slide.id,
          file: name,
          sha256: sha(png),
          notes: slide.notes,
          sources: slide.sources,
        });
        const hasErrors = () =>
          [...report.issues, ...issues].some((i) => i.severity === "error");
        if (formats.includes("pdf") && !hasErrors()) {
          if (pdfMode === "vector") {
            const bytes = await page.pdf({
              printBackground: true,
              preferCSSPageSize: true,
              width: `${d.size.width}px`,
              height: `${d.size.height}px`,
              margin: { top: 0, left: 0, bottom: 0, right: 0 },
              scale: 1,
            });
            const part = await PDFDocument.load(bytes);
            if (part.getPageCount() !== 1)
              throw new Error(
                `Expected one PDF page for ${slide.id}, got ${part.getPageCount()}`,
              );
            const [copied] = await pdf.copyPages(part, [0]);
            pdf.addPage(copied);
          } else {
            const image = await pdf.embedPng(png);
            const p = pdf.addPage([d.size.width * 0.75, d.size.height * 0.75]);
            p.drawImage(image, {
              x: 0,
              y: 0,
              width: p.getWidth(),
              height: p.getHeight(),
            });
          }
        }
        if (
          formats.includes("pptx") &&
          pptxMode === "editable" &&
          !hasErrors()
        ) {
          const exported = await captureEditableScene(
            page,
            media,
            temp,
            slide.id,
            effectiveMotion.at(-1),
            keepMotionGroups,
            controls,
            root,
          );
          scenes.set(slide.id, exported.scene);
          effectiveMotion[effectiveMotion.length - 1] = exported.scene.motion;
          images.at(-1).editable = exported.receipt;
          const audit = project.design ? auditScene(project.design,exported.scene,motionMode) : undefined;
          conversion.slides.push({ ...exported.summary, audit });
        }
      },
    });
    const { project: _, ...report } = result;
    if (summary) {
      report.partial = report.slides.length < project.manifest.slides.length;
      if (cache) {
        report.reused = cache.reused.size;
        if (report.reused)
          report.refreshed = report.slides.map(s => s.slideId).filter(id => !cache.reused.has(id));
      }
      if (overview?.length) report.overview = overview;
      if(boards) {
        report.comparisons=comparisons;
        await writeFile(path.join(temp,"comparisons.json"),JSON.stringify(comparisons,null,2));
      }
    }
    if (formats.length && !report.ok) {
      const error = new Error(
        "Export stopped by diagnostic errors; run inspect --json or render to review",
      );
      error.report = summary ? compactReport(report) : report;
      throw error;
    }
    if ((await projectFingerprint(root, undefined, {boards})) !== fingerprint)
      throw new Error(
        "Project changed during build; retry after saving all source files",
      );
    const motionActive = requestedMotion.some(
      (p) =>
        p.events.length || p.shared.length || p.transition.effect !== "none",
    );
    if (motionMode === "native" && (formats.includes("pptx") || formats.includes("html")))
      validateMotionDeck(effectiveMotion);
    const artifacts = [];
    if (formats.includes("html")) {
      const bytes = await offlineDeck(project,temp,images,motionMode === "static");
      await writeFile(path.join(temp,"deck.html"),bytes);
      artifacts.push({file:"deck.html",format:"html",sha256:sha(bytes)});
    }
    let motionReceipts;
    if (formats.includes("pdf")) {
      const bytes = await pdf.save();
      await writeFile(path.join(temp, "deck.pdf"), bytes);
      artifacts.push({ file: "deck.pdf", format: "pdf", sha256: sha(bytes) });
    }
    if (formats.includes("pptx")) {
      const pptx = new pptxgen(),
        d = project.manifest;
      pptx.defineLayout({
        name: "CHAOSPPT",
        width: d.size.width / 96,
        height: d.size.height / 96,
      });
      pptx.layout = "CHAOSPPT";
      pptx.author = "ChaosPPT";
      pptx.subject = "Rendered HTML slides";
      pptx.title = d.title;
      pptx.lang = "zh-CN";
      for (const image of images) {
        const s = pptx.addSlide();
        if (pptxMode === "editable")
          writeEditableScene(s, scenes.get(image.id), temp);
        else
          s.addImage({
            path: path.join(temp, image.background?.file || image.file),
            x: 0,
            y: 0,
            w: d.size.width / 96,
            h: d.size.height / 96,
            altText: image.id,
          });
        for (const m of image.media || []) {
          const b = m.bounds,
            position = {
              x: b.x / 96,
              y: b.y / 96,
              w: b.width / 96,
              h: b.height / 96,
              objectName: m.objectName,
            };
          if (m.kind === "mp4")
            s.addMedia({
              ...position,
              type: "video",
              path: path.join(temp, m.file),
              extn: "mp4",
              cover:
                "image/png;base64," +
                (await readFile(path.join(temp, m.poster.file))).toString(
                  "base64",
                ),
            });
          else
            s.addImage({
              ...position,
              path: path.join(temp, m.file),
              altText: m.elementId || "Animated GIF",
            });
        }
        s.addNotes(notesText(image));
      }
      await pptx.writeFile({
        fileName: path.join(temp, "deck.pptx"),
        compression: true,
      });
      if (pptxMode === "editable")
        await finalizeEditablePackage(
          path.join(temp, "deck.pptx"),
          images.map((image) => scenes.get(image.id)),
        );
      if (motionActive)
        motionReceipts = await applyNativeMotion(
          path.join(temp, "deck.pptx"),
          effectiveMotion,
        );
      artifacts.push({
        file: "deck.pptx",
        format: "pptx",
        sha256: sha(await readFile(path.join(temp, "deck.pptx"))),
      });
    }
    const reportBytes = Buffer.from(JSON.stringify(report, null, 2));
    await writeFile(path.join(temp, "report.json"), reportBytes);
    let motionAsset;
    if (motionActive && formats.includes("pptx")) {
      const bytes = Buffer.from(
        JSON.stringify(
          {
            version: 2,
            mode: motionMode,
            requested: requestedMotion,
            applied: motionReceipts,
          },
          null,
          2,
        ),
      );
      await writeFile(path.join(temp, "motion.json"), bytes);
      motionAsset = { file: "motion.json", sha256: sha(bytes) };
    }
    let conversionAsset;
    if (formats.includes("pptx") && pptxMode === "editable") {
      const bytes = Buffer.from(JSON.stringify(conversion, null, 2));
      await writeFile(path.join(temp, "conversion.json"), bytes);
      conversionAsset = { file: "conversion.json", sha256: sha(bytes) };
    }
    const build = {
      version: 1,
      engine: engineVersion,
      sourceFingerprint: fingerprint,
      ...(originalHash?{originalHash}:{}),
      ...(plan ? {directionFingerprint:plan.digest} : {}),
      ...(project.design ? { inputScope: boards ? "design-boards" : "design" } : {}),
      ...(cache ? { previewCache: cache.common, reportHash: sha(reportBytes) } : {}),
      createdAt: new Date().toISOString(),
      size: project.manifest.size,
      scale: scale ?? project.manifest.render.scale,
      pdfMode,
      pptxMode,
      motionMode,
      ...(motionAsset ? { motion: motionAsset } : {}),
      ...(conversionAsset ? { conversion: conversionAsset } : {}),
      ok: report.ok,
      slides: images.map(({ notes, sources, ...image }) => formats.includes("pptx")
        ? {...image,notesSha256:sha(normalizeNotes(notesText({notes,sources})))} : image),
      artifacts,
    };
    await writeFile(
      path.join(temp, "build.json"),
      JSON.stringify(build, null, 2),
    );
    await writeFile(
      path.join(temp, ".chaosppt-output"),
      "ChaosPPT generated output\n",
    );
    if (report.ok) await verifyDirectory(temp);
    let preservation;
    if(preserve){
      preservation=await compareSource(original,path.join(temp,"deck.pptx"),preserve);
      if(originalHash!==sha(await readFile(original))) throw Error("Original changed during export");
      if(!preservation.ok) throw Object.assign(Error("Verification failed: protected source changes"),{report:preservation});
      await writeFile(path.join(temp,"preservation.json"),JSON.stringify(preservation,null,2));
    }
    const target = formats.length ? "dist" : ".chaosppt-preview";
    const out = path.join(root, target);
    const response = {
      ...report,
      output: out,
      pptxMode,
      motionMode,
      ...(motionAsset
        ? { motionReport: path.join(out, motionAsset.file) }
        : {}),
      ...(conversionAsset
        ? { conversionReport: path.join(out, conversionAsset.file) }
        : {}),
      artifacts: artifacts.map((a) => path.join(out, a.file)),
      images: images.map((i) => path.join(out, i.file)),
    };
    const payload = summary ? compactReport({
      ...response, themePolicy:policy.theme, motionMode: (formats.includes("pptx") || formats.includes("html")) ? motionMode : undefined,
    }, conversion.slides) : response;
    if((boards||formats.includes("pptx")||formats.includes("html"))&&effectiveMotion.length&&motionMode!=="static"){
      await writeFile(path.join(temp,"cues.md"),presenterCues(project.manifest,effectiveMotion,project.design));
      payload.cues="cues.md";
    }
    if(preservation) payload.preservation=preservation;
    if(formats.length&&(summary||policy.task)){
      // Never count a stale or partial board as coverage for the current export.
      let boardsStatus="missing";
      try{
        const preview=await verifyProject(root,{preview:true});
        const folder=path.join(root,".chaosppt-preview");
        const manifest=JSON.parse(await readFile(await safeFile(folder,"build.json"),"utf8"));
        if(preview.partial) boardsStatus="partial";
        else if(!manifest.directionFingerprint) boardsStatus="not-boards";
        else{
          await safeFile(folder,"art-review.html");
          const board=JSON.parse(await readFile(await safeFile(folder,"summary.json"),"utf8"));
          boardsStatus=board.direction?.status==="recorded"?"recorded":"pending";
        }
      }catch(e){if(e.code!=="ENOENT") boardsStatus="stale-or-invalid";}
      payload.delivery={task:policy.task,boards:boardsStatus,reviewSignals:payload.review?.length,
        source:preservation?"compared":"not-compared",motionReviewPages:preservation?.motionReview.length,
        officePlayback:"not-tested"};
    }
    if (boards) await directionBoard(temp,project,images,report,payload,plan);
    if (summary && !formats.length) {
      await writePreviewIndex(temp, project.manifest, images, payload);
      payload.viewer = "index.html";
    }
    if (summary)
      await writeFile(path.join(temp, "summary.json"), JSON.stringify(payload, null, 2));
    await publish(root, temp, target);
    temp = null;
    return payload;
  } finally {
    if (temp) await rm(temp, { recursive: true, force: true });
    await lock.close();
    await rm(lockPath, { force: true });
  }
}
