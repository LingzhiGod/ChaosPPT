# 任务和保护范围

执行 `node RUNNER capabilities --task MODE` 查询当前能力。先复用原稿索引、布局和检查工具，缺失的部分再局部处理。以下命令省略 `node RUNNER`。

| MODE | 工作目标 |
| --- | --- |
| create | 新稿。探索视觉方向与运动关系 |
| beautify | 美化原稿。默认逐页保护内容、图片、对象和行为 |
| redesign | 重设计。确认可变范围后重组织视觉关系 |
| reconstruct | 按参考重建。优先对齐原有层次、结构与对象位置 |
| adapt | 场景适配。根据录课、演讲等使用需求调整 |

用户要求只美化或不得删改时选 beautify。先做 `study SOURCE.pptx --out NEW_DIR --json`，用 representatives 选需要解决的难页。禁止用拆页、改文案或替换照片来解决排版。不要仅因要录课就切换内容保护范围。

`init PROJECT --source dsl --task MODE --visual` 建立项目和 workflow.json。设计简报写艺术指导与代表页，workflow.json 管工程约束。未设置 --task 的旧项目可继续使用。示例适用于统一浅色的美化任务，具体色值按项目确定。

```json
{
  "task": "beautify",
  "preserve": {"paragraphs": false},
  "theme": {"policy": "single", "variants": ["paper"], "palette": ["FFFFFF", "112E57", "1B57A5"]}
}
```

- beautify 默认锁定 slideCount、slideOrder、text、objects、images、imageCrop、tables、charts、animations、hyperlinks、notes。paragraphs 默认只报告段落与手动换行的差异。其余模式按显式 preserve 选择保护项。使用 --original 且未指定 preserve 时默认严格比对。不要为通过检查自行关闭用户要求的保护项。
- theme.policy 选 auto、single、section 或 free。boundaries 是允许切换的目标页 ID 数组，例如 ["s07","s14"]。variants 列出允许的变体名，无变体用 default。palette 可选，检查背景和文字主色，图片内部颜色不参与。色彩提示不阻止导出。
- 直接改已有 PPTX 时，0.7.2 提供分析和对照，尚无原稿增量编辑器。保留原件，用能保留对象的编辑工具改副本。不要用初始化的示例页覆盖原稿。对副本运行 `verify RESULT.pptx --original SOURCE.pptx --project PROJECT --json`。省略 --project 使用默认严格比较。
- 从设计工程编译时，受保护交付必须包含 PPTX。原件放在生成目录之外。`export PROJECT --format pptx --summary --original SOURCE.pptx` 在发布前比对，失败保留上次 dist。用相同原件运行 `verify PROJECT --original SOURCE.pptx`。原始对象 ID、关系和图表部件均可能在重建时改变，严格美化宜直接编辑副本。

先处理 changes 中 blocking 为真的项目，再检查 motionReview 中移动或缩放的目标。coincident 标出新增的完全重合对象组，其中至少有一个动画目标。逐步确认是有意替换还是意外遮挡。对象标识、页序关系和 XML 比较偏严格，即使应用重写编号也可能报差异。仅比较页面直接对象和所列关联，未验证母版继承、媒体实际播放、字体替代和 Office 动态画面。缺少这些验证时不能宣称视觉完全一致。
