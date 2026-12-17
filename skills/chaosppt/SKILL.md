---
name: chaosppt
description: Design, reconstruct or refresh visual presentations with host-generated artwork, editable DSL/JSON or HTML layers and native animation. Preview in a browser and compile PPTX, PDF or offline HTML.
---

# ChaosPPT

Use `node <skill-dir>/scripts/run.mjs` for `node RUNNER`. PROJECT is the source directory. Keep inputs outside generated folders.

## Direct

- Read [visual direction](references/visual-direction.md) before designing. For existing work use [redesign](references/redesign.md). Define the audience, visual subject and motion beats before drawing. Honor static and fixed-page requests.
- For high-design work, establish a visual target first. Use [image generation](references/image-generation.md) when useful, then [reconstruct layers](references/visual-reconstruction.md). Record shared decisions in the project's [visual system](references/visual-system.md). Avoid turning reference pages into slide backgrounds.
- Start with `node RUNNER init PROJECT --source dsl --visual`. Read [scene syntax](references/scene.md), [visual effects and assets](references/paint.md) or [components and layout](references/components.md) as needed. For rich runs, custom fonts or video read [HTML controls](references/controls.md) and [engine details](references/engine.md). Apply [constraints](references/constraints.md), [chart guidance](references/design-principles.md) for data and [motion](references/motion.md) for live decks.

## Design and review

Run `node RUNNER render PROJECT --incremental --json`. Inspect the overview and individual slides. Use `render PROJECT --boards --json` for [visual review](references/visual-review.md). Check a representative sequence early and the entire deck before delivery. For live work run `node RUNNER playback PROJECT --json` and inspect flagged frames. Static PNGs show complete layouts.

## Compile and verify

```sh
node RUNNER export PROJECT --format pptx --pptx-mode editable --summary --json
node RUNNER verify PROJECT --json
```

Select requested formats together. DSL/JSON supports interactive offline HTML. Custom HTML sources require static mode for HTML export. Check delivered PDF pages, fonts, effect conversions and lifted groups. Use compatible image slides only for explicit requests. Deliver source and outputs. Disclose fallback objects and unembedded fonts. Browser and structural checks do not prove Office playback. Leave desktop apps closed by default.
