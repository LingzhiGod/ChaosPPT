---
name: chaosppt
description: Design, reconstruct or refresh visual presentations using host-generated concepts, original assets, editable DSL/JSON or HTML layers and native animation. Preview in a browser and compile PPTX, PDF or offline HTML.
---

# ChaosPPT

Replace `node RUNNER` with `node <skill-dir>/scripts/run.mjs`. Keep source outside generated folders.

## Direct before coding

Choose create, beautify, redesign, reconstruct or adapt from the [task contract](references/workflow.md). Check `node RUNNER capabilities --task MODE` before writing custom tools. Reuse `study` for existing decks and follow [redesign](references/redesign.md). Honor page, content, asset and motion locks. For a new workspace run `node RUNNER init PROJECT --source dsl --visual --task MODE`. Read [visual direction](references/visual-direction.md) and record relationships and changes first.

For creative, complex or high-design work, including substantial redesigns, **complete the [representative design review](references/design-workflow.md) before scaling up**. Read [image generation](references/image-generation.md) and [layer reconstruction](references/visual-reconstruction.md). Default to exploring with available host image tools. Compare two materially different treatments of the same hard passage. Protect original assets and never invent documentary evidence. Record the choice in [the brief](references/visual-system.md). For a small edit or prescribed design, preserve the supplied direction.

## Test the design

Use [scene syntax](references/scene.md), [effects](references/paint.md), [components and layout](references/components.md), [charts](references/design-principles.md) and [motion](references/motion.md) as needed. For rich text, fonts or video see [HTML controls](references/controls.md) and [engine](references/engine.md).

Run `node RUNNER render PROJECT --boards --json`. Inspect the whole theme sequence, representative pages, hidden text and comparisons in art-review.html. Follow [visual review](references/visual-review.md) and [constraints](references/constraints.md). Rework failed relationships before extending the deck. Reuse successful components, vary the composition. Iterate with `render PROJECT --incremental --json`. Repeat boards on the full deck. For live work run `playback PROJECT --json` and inspect actual steps.

## Deliver

```sh
node RUNNER export PROJECT --format pptx --pptx-mode editable --summary --json
node RUNNER verify PROJECT --json
```

For protected projects pass `--original SOURCE.pptx` to both commands. For an edited copy use `verify RESULT.pptx --original SOURCE.pptx --project PROJECT`. Resolve blocking differences, inspect moved animation targets and check delivery.boards before handoff. Select requested formats together. Live offline HTML requires DSL/JSON. Use image slides only on request. Deliver sources, outputs and relevant cues. Disclose fallback objects, approximate effects and unembedded fonts. Leave desktop apps closed by default. Browser and structural checks cannot prove Office playback.
