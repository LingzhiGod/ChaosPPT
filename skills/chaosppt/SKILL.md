---
name: chaosppt
description: Use when designing presentations through design.dsl, design.json or HTML/CSS with the ChaosPPT engine, or delivering PDF and compatible/editable PPTX from user materials. Also use for editing an existing deck.json project, choosing between visual fidelity and editable objects, or adding declared control animations and shared transitions.
---

# ChaosPPT

Design in a headless browser, then compile the confirmed layout to PPTX or PDF. Use `node <skill-dir>/scripts/run.mjs` wherever the examples say `node RUNNER`. PROJECT is the source directory. Keep original assets outside generated output.

## Design

- For a new deck, start with [the design workflow](references/design-workflow.md). Start with [DSL or JSON](references/scene.md) via `node RUNNER init PROJECT --source dsl`. Choose `--source html` for web-specific effects, rich text and video. Use components, grids and staggered batches for repeated objects. See [data and motion](references/scene.md) for graph layout, links, search waves, paths and camera moves. For edits, preserve the existing design.
- Plan motion with the outline for live presentations, even without an explicit animation request. Pick a change the audience should follow. Plan layers before generating artwork and play the key sequence in the first draft. Use [native motion](references/motion.md) for effects, shared objects and timing. Honor static output, fixed page counts and reading pauses.
- Apply [content and layout constraints](references/constraints.md) to visible copy. Use [chart guidance](references/design-principles.md) for data. Read [explicit controls](references/controls.md) before writing HTML. Give each editable object a stable ID. Keep text native, including whole paragraphs with inline runs. Use local replaceable images for artwork, explicit raster for complex visuals and real groups for components.
- Consult [engine details](references/engine.md) when changing the manifest, fonts, masters, media, async work or export options. Keep project paths relative. Register async work immediately with `ChaosPPT.waitUntil(promise)` and stop custom animation loops in `onCapture`.

## Preview and revise

```sh
node RUNNER render PROJECT --incremental --json
```

This checks controls and layout, creates PNGs and returns a compact review. Inspect `.chaosppt-preview/overview-*.png` for rhythm and `slides/` for detail. For reference comparisons and a text-free overview use `render PROJECT --boards --json`. Resolve errors and review flagged exceptions. For selected pages use `render PROJECT --slides a,b --summary --json` instead. That replaces the preview with a partial set. Recheck the whole deck before delivery.

For live decks run `node RUNNER playback PROJECT --json` on the first sequence and final draft. Inspect flagged frames in `.chaosppt-playback/index.html`. Check reading time and pacing with `dev`. Static PNGs show the complete layout.

## Compile and verify

```sh
node RUNNER export PROJECT --format pdf,pptx --pptx-mode editable --summary --json
node RUNNER verify PROJECT --json
```

Choose requested formats only. Add `html` for a single-file offline player with live DSL/JSON motion. Custom HTML sources require static mode for this format. Editable mode preserves supported native objects. The CLI default `compatible` uses slide images. Use `--motion-mode static` only for intentionally static delivery. Review font requirements, raster exceptions and groups lifted for WPS playback. Use `dist/conversion.json` or `report.json` only for details. Check delivered PDF pages when present.

Deliver source and requested outputs. State export mode and material limitations. Fonts are not embedded. Browser preview and file verification do not establish Office playback. Keep desktop apps closed by default and report client tests only when performed.
