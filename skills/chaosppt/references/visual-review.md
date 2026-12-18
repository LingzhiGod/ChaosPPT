# 从参考到实渲

完整执行 `render PROJECT --boards --json`，从 `art-review.html` 顶部按翻页顺序看明暗，再点进具体页面。`summary.json` 中 `theme.measured` 是相邻底色可比较的对数，`theme.changes` 列出切换前后、亮度差和例外。`direction.recheck` 列出建议复看的页。局部预览不会推断全稿节奏。
- `THEME_SWITCH_FREQUENCY`、`BACKGROUND_LUMINANCE_JUMP` 和 `ISOLATED_THEME_PAGE` 提醒连续跳变。先查整套的主题约定，再看相邻三页。统一感可来自字形、形状、材质和运动，允许主体位置、留白和阅读路径发生变化。
- `UNPLANNED_VARIANT`、`GLOBAL_PALETTE_DRIFT` 对照 [workflow.json](workflow.md) 的主题和颜色范围。底色来自场景属性，满版摄影、渐变与透明叠加仍需看图。
- `CJK_ORPHAN`、`TIGHT_TEXT_GAP`、`LOW_TEXT_CONTRAST` 给出浏览器文字控件的局部线索。检查换行、留白和实际底色。对比度仅采样可识别的实色，不能替代 WPS 放映复核。

再看 `direction.coverage`。没有绑定参考图会提示 `NO_REFERENCE_IMAGE`。打开 `art-review.html` 比较候选和实渲，拿掉文字后再看内容关系是否还成立。
- `SIMILAR_READING_LAYOUT` 按文字与图像的空间分布聚类。检查连续换标题却没改变阅读路径的页面。
- `TEXT_AND_RULES` 提醒复看主要靠文字与细线承载的段落。若留白服务于讲述，可以保留。
- `SINGLE_BEAT_MOTION` 提醒复看多数动作同时出现的整稿。按 `cues.md` 逐次推进，核对讲述、对象变化和停顿。无需为消除提示添加无关效果。
- `export --summary` 的 `delivery.boards` 记录复看材料状态。`missing`、`partial`、`not-boards`、`stale-or-invalid` 时重新做整稿 boards，`pending` 时看 `direction.pending`，`recorded` 仍需人或 Agent 判断效果。
- `SUBTITLE_AREA` 只核对已声明的底部预留区内的文本框。另看原图、图表及运动途中是否被遮挡。

```text
page start ref=goal.png fidelity=faithful
expect photo 0 0 1600 900 asset=clean.png plane=background
expect title 120 90 790 128 plane=foreground
frame opening.png step=0
frame reveal.png step=1
expect title 120 90 790 128 step=1
photo photo 0 0 1600 900 asset=clean.png plane=background
text title 120 90 790 128 "风从哪里来" size=84 plane=foreground
animate title fade-in trigger=on-click
```

用本地 PNG、JPEG 或 WebP 作为审阅参考，最终素材另存。JSON 页面使用 `ref`、`frames:[{file,step}]`、`expect:[{id,box,asset,plane,step}]`。预期框由 Agent 根据原稿或 `study.json` 标注，按从后向前的顺序列出。plane 可取 background、middle、foreground，实际叠放取决于声明顺序。省略 step 比较静态完整页，0 是自动入场完成，1 是第一次点击的动作完成。没有图片也可仅写 expect。

运行 `node RUNNER render PROJECT --boards --json`。按需读取 `.chaosppt-preview` 下的文件。

- `compare-*.png` 并排看参考与实际，`structure-*.png` 对比原参考与隐藏原生文字和 artwork 后的构图，`layout-*.png` 看全稿隐字总览。参考图片里的文字仍保留。
- `comparisons.json` 给出对象框、层次、可见对象、主要色块、对比度重心及分区差异。像素指标基于 64 × 36 采样。`faithful`、`adapt`（默认）、`free` 的单轴位置及尺寸差异阈值分别为画布的 4.5%、15%、32%。不做自动分割、语义识别或审美评分。
- `REFERENCE_STRUCTURE_LOSS` 先查遮挡、层序和对象位置。`REFERENCE_ASSET_LOSS` 查身份、引用及出现时刻。`STYLE_DRIFT` 查色彩及跨页角色。重绘素材可以保留原有 ID，按目标调整约束。
- `REPEATED_COMPOSITION`、`REPEATED_COMPONENT_PATTERN`、`LOW_LAYOUT_VARIETY` 提醒对比阅读路径。连续 Morph 和刻意安排的比较要保持连贯。`WEAK_VISUAL_FOCUS`、`VISUAL_IMBALANCE`、`LOW_VISUAL_HIERARCHY`、`TEXT_HEAVY`、`DECORATION_OVERUSE` 提醒检查表达。装饰占比只统计显式标注的 `role=decoration|ornament`。

先看 `art-review.html`。它把候选稿、每页完整与隐字画面、已绑定的分时对照和提示放在一起。简报中的代表页 ID 应包含最难讲的关系。翻新时每个代表页都要绑定参考图或预期对象，按需说明偏离理由。只有 expect 时为几何检查。没有图片对照将出现 NO_REFERENCE_IMAGE，不能据此声称已对照原稿。SUBTITLE_AREA 提示越过自定字幕边界的文本框，需确认实际字形。

信号只给建议。Agent 必须看图，判断主体、隐喻、事实、品牌、阅读距离、空间关系及变化是否有效。优先修局部，在相同输入下复看，再用 playback 检查运动中途。无需为消除提示强加插画或装饰。
