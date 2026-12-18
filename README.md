# ChaosPPT

**用浏览器设计幻灯片，导出可编辑的 PowerPoint、单文件离线放映稿和静态 PDF。**

ChaosPPT 包含一个给 Agent 用的设计 Skill 和一套可独立运行的本地引擎。Agent 决定讲什么、画面如何构成、观众该跟随哪个变化。引擎负责计算布局、生成预览、检查问题，并把文字、形状、图片、编组和动画写入 PPTX。

**v0.7.2 · preview** · Node.js 20+ · Playwright · 预览与编译无需启动 PowerPoint 或 WPS

[安装 Skill](#安装-skill) · [快速开始](#快速开始) · [两页动效示例](#两页动效示例) · [预览与改稿](#预览与改稿) · [导出模式](#导出模式) · [更新日志](CHANGELOG.md)

## 0.7 预览版

先建立视觉目标，再编写页面。Agent 可以使用宿主生图能力探索整套方向、代表页或独立素材，也可直接使用原稿与品牌资源。引擎本地运行，无需模型密钥。普通文字和数据优先做成可编辑控件，艺术字、插画与复杂材质单独分层。

1. 用 `init ../my-deck --source dsl --visual` 建立项目。在根目录的 `design-spec.md` 记录视觉系统、差异化方案和关键动作。参见[艺术指导](skills/chaosppt/references/visual-direction.md)与[生图协作](skills/chaosppt/references/image-generation.md)。
2. 翻新时用 `node src/cli.js study original.pptx --out ../study --json` 提取原稿对象与图片。输出目录需要尚未创建。参考[原稿分析](skills/chaosppt/references/redesign.md)和[分层重建](skills/chaosppt/references/visual-reconstruction.md)选择保留项。
3. 用[参数组件与空间布局](skills/chaosppt/references/components.md)复用内容和动画。用[图形与素材属性](skills/chaosppt/references/paint.md)表达渐变、贝塞尔轮廓、光影、纹理、图集和九宫格拉伸。
4. 用 `render ../my-deck --boards --json` 对比参考、实渲、隐藏文字的构图和点击状态。[视觉审阅](skills/chaosppt/references/visual-review.md)提供可量化提示，审美和内容取舍由设计者判断。

### 0.7.2 的原稿保护与整稿审阅

```sh
node src/cli.js capabilities --task beautify
node src/cli.js study original.pptx --out ../source-study --json
node src/cli.js init ../restyle --source dsl --visual --task beautify
node src/cli.js verify edited.pptx --original original.pptx --project ../restyle --json
```

- **先确定编辑范围。** `--task` 支持 create、beautify、redesign、reconstruct、adapt。项目根目录的 [workflow.json 配置](skills/chaosppt/references/workflow.md) 管理保护项和主题约定。不带此选项的既有工程保持原流程。
- **先看难页。** `study` 推荐有代表性的原稿页，处理嵌套编组的旋转和翻转。逐页 JSON 可查动画目标、路径和画布外对象。动画关联仅表示文件记录。
- **先验再交付。** 上例用于比对已编辑的副本。当前没有直接改写原稿的增量编辑器。`beautify` 默认核对页序、文字、图片及裁切、对象关系、表格、图表、超链接、备注和动画。段落变化另报，`motionReview` 标出需复看的动画目标。严格比对可能报告应用重写的对象 ID，范围不含母版继承和实际 Office 播放。
- **工程编译。** 对受保护工程，`export` 和 `verify` 都要传 `--original original.pptx`，导出格式包含 PPTX。交付验证失败会保留原 dist。局部视觉建议不拦截导出。
- **按顺序看整套。** `render --boards` 在 `art-review.html` 显示主题序列，检查跨页亮度、单页跳变和项目指定颜色。补充中文孤字、紧邻文字和纯色低对比度提示。用 `export --summary` 查看复看材料是否过期，结合 [视觉审阅](skills/chaosppt/references/visual-review.md) 做最终判断。

### 0.7.1 的翻新与录课工作流

- **先试难页。** 对创作与翻新任务，用同一段内容比较两种构图，先验证核心关系与动作。已有指定方案和局部修改可选 `fixed`。参见[代表页审阅](skills/chaosppt/references/design-workflow.md)。
- **按页读原稿。** `study` 输出 `index.html` 素材索引、`index.json` 和 `pages/sN.json`。可定位表格、图表缓存、讲稿、SVG 与备用位图、源图裁切。缺失的图表缓存会标明，不会联网读取工作簿。
- **看实图再扩稿。** `render --boards` 输出 `art-review.html`，显示候选图、实渲、隐字图和参考覆盖。`direction.pending` 列出缺失的材料。阅读路径近似、文字与细线集中、单拍揭示和字幕占位均为提示。旧工程可继续编译。
- **按讲稿试播。** 动态导出附 `cues.md`，`verify` 对照源文件核验新导出 PPTX 的讲稿。离线 `deck.html` 按 C 隐藏控件，Esc 恢复，方向键推进。也可在地址末尾添加 `?clean=1`。视口和幻灯片比例一致时铺满画面。

**迁移提示**　DSL 和 JSON 导出 PPTX 默认使用 editable。若旧流程依赖整页图片，请显式传 `--pptx-mode compatible`。自定义 HTML 项目沿用原默认值。原生光影可能与浏览器有差异。`visualEffects.approximations` 列出近似转换，`localImages` 列出单独栅格化的效果层。

## 选择设计入口

| 你要做什么 | 创建项目 | 修改哪里 |
| --- | --- | --- |
| 让 Agent 起稿、调整构图、编排跨页动画 | `init ../my-deck --source dsl` | `design.dsl`，一行写一个图层或动作 |
| 从结构化数据批量生成页面 | `init ../my-deck --source json` | `design.json`，与 DSL 共用布局和校验 |
| 使用富文本、视频、Canvas 或自定义字体文件 | `init ../my-deck --source html` | `deck.json`、页面 HTML、`theme.css` 和素材 |

表中的命令省略了 `node src/cli.js`。新稿推荐从 DSL 开始。为兼容已有用法，省略 `--source` 时仍创建两页 HTML 模板。

每个项目选择一种入口。引擎优先读取 `deck.json`。没有它时，根目录只能有一个 `design.dsl` 或 `design.json`。DSL 会在内存中转成统一的设计 JSON，日常改稿直接编辑源文件即可。

## 安装 Skill

在已安装 Node.js 和 npm 的环境中获取仓库。只想使用命令行也从这里获取代码。

```sh
git clone --branch preview https://github.com/LingzhiGod/ChaosPPT.git
cd ChaosPPT
```

在 Codex 中使用时，运行以下安装命令。只用本地引擎可直接跳到[快速开始](#快速开始)。

```sh
npm run install-skill
```

默认安装到 `$CODEX_HOME/skills/chaosppt`，未设置 `CODEX_HOME` 时使用 `~/.codex/skills/chaosppt`。安装器会复制 Skill、引擎、模板与锁文件，并安装运行依赖。Windows 上若缺少对应的 Chromium 且已有 Microsoft Edge，可自动使用无头 Edge。

**已有安装需要单独更新。** 拉取仓库不会更新已安装的副本。安装器会保留现有目录。可用 `node scripts/install-skill.mjs /path/to/new/chaosppt` 安装到一个尚不存在的目录，验证后备份并替换旧副本。手动复制 Skill 时，可将 `CHAOSPPT_ENGINE` 指向装好依赖的仓库。

在新会话中可以这样交代任务。

> 使用 $chaosppt，把我的材料做成 8 页产品演示。先做封面和一组从总览推进到细节的页面，边设计边安排动画。沿用我给的参考图风格，保留可编辑的标题和数据，最后交付源文件、可编辑 PPTX 和 PDF。

## 快速开始

以下命令在仓库根目录运行。首次使用本地引擎时安装依赖和浏览器。Windows 已配置可用的 Edge 时可以跳过 Chromium 下载。

```sh
npm ci
npx playwright install chromium
node src/cli.js --version
node src/cli.js init ../my-deck --source dsl
```

项目目录需要为空。打开 `../my-deck/design.dsl`，保留初始标题页试运行，或用[两页示例](#两页动效示例)替换文件内容。

### 设计与预览

```sh
node src/cli.js render ../my-deck --incremental --json
```

打开 `../my-deck/.chaosppt-preview/index.html` 离线查看整稿和单页。图片显示静态排版。要检查转场和点击顺序，运行 `node src/cli.js dev ../my-deck --port 4173`，打开终端返回的网址，用方向键翻页。保存源文件后页面会刷新，按 Ctrl+C 停止服务。

### 编译与验证

```sh
node src/cli.js export ../my-deck --format pdf,pptx --pptx-mode editable --summary --json
node src/cli.js verify ../my-deck --json
```

成品在 `../my-deck/dist/deck.pptx` 和 `../my-deck/dist/deck.pdf`。交付可修改的工程时，一并保留设计源和它使用的本地素材。

## 数据与动效

`v0.6.1` 修复了 WPS 导入后错峰动画挤在一起的问题。编译器按每次点击写入启动时间，`verify` 根据原始触发顺序独立复算。已有 PPTX 需要从源文件重新导出。

- 用 `grid` 读取距离和前驱，按层播放搜索过程。用 `path` 从终点回溯，按线段长度分配动画时长。
- 用 `graph` 分层排布节点，`connect` 跟随两端位置，`camera` 在相邻 Morph 页面之间推近或平移。参见[数据动画示例](skills/chaosppt/references/scene.md#数据动画路径与图布局)。
- `playback` 区分同步移动的标签底色和前景遮挡。审阅保留原始效果总数，按动画序列判断效果是否过度集中。

## 两页动效示例

把下面的内容保存为 `design.dsl`，无需额外图片。第一页展示三个观鸟点。翻到第二页时，“潮间带”从中间移到左边，右侧再擦入观察提示。

```text
deck "观鸟路线" 1600 900 #102D29
style title size=68 weight=700 color=#F6F4E8
style stop size=38 weight=700 align=center valign=center fill=#28524A color=#FFFFFF
page route "路线总览"
text title 100 100 1380 120 "沿着河口，找三处观鸟点" role=title
shape line 260 448 1080 4 fill=#A0BBAE
text woods 100 390 360 120 "防风林" role=stop
text shore 620 390 360 120 "潮间带" role=stop fill=#D6F873 color=#102D29
text bay 1140 390 360 120 "内湾" role=stop
page detail "潮间带" from=route
transition morph 900
remove line
remove woods
remove bay
change title text="退潮后，留意泥滩上的足迹"
change shore move=-520,0
text note 550 395 950 110 "先找浅水边缘，再沿水线观察" size=46 color=#F6F4E8 valign=center
animate note reveal-in direction=left trigger=after-previous durationMs=400
```

- 坐标依次为左、上、宽、高，单位为画布像素。`style` 定义共享样式，`role` 让控件引用样式。单行标签用 `align=center valign=center` 居中。
- `from=route` 继承第一页的图层。`change` 只写变化，`remove` 移除不再需要的对象。相邻 Morph 页中符合条件的同名对象会自动匹配。
- `transition morph 900` 指定 900 毫秒转场。`animate` 控制页内动作。示例中的提示在到达第二页后自动出现。需要讲者点击时改成 `trigger=on-click`。

### 用 JSON 生成页面

运行 `node src/cli.js init ../my-json-deck --source json`，将 `../my-json-deck/design.json` 替换为下面的内容。这个最小示例把一行标题放在画布中心。

```json
{
  "title": "观鸟路线",
  "slides": [{
    "id": "cover",
    "layers": [{
      "kind": "text", "id": "title", "text": "沿着河口，找三处观鸟点",
      "box": [0, 0, 1320, 150], "anchor": "center",
      "size": 68, "align": "center", "valign": "center"
    }]
  }]
}
```

运行 `node src/cli.js render ../my-json-deck --incremental --json` 查看结果。要获取前面两页动效示例对应的完整 JSON，运行 `node src/cli.js scene ../my-deck --json`，取返回值中的 `design` 字段。编译目录中的 `*-scene.json` 记录浏览器实测结果，不能直接用作设计源。

[完整设计语法与 JSON 示例](skills/chaosppt/references/scene.md) · [动效设计与旋转平滑](skills/chaosppt/references/motion.md)

## 推荐设计流程

### 先安排讲述节奏

放映稿在大纲阶段就选出值得演示的变化。例如，从照片墙里选中一张照片，放大后再揭示构图说明。生成素材前先确定哪些图层会动、动作停在哪里、何时等待讲者点击。用封面和一组复杂内容页验证视觉方向，第一轮就播放关键段落。固定页数时优先利用相邻页或页内动画。静读稿可以直接并排展示证据。

### 让程序计算重复布局

下面的独立示例用一套母版和一个等分组排出三个观鸟点。修改组宽或间距，子项会一起重新排列。

```text
deck "观鸟路线" 1600 900 #102D29
style stop size=38 weight=700 align=center valign=center fill=#28524A color=#FFFFFF
master base
text counter 1300 50 200 60 "{{page}} / {{total}}" size=26 color=#FFFFFF align=right
page route "路线总览" master=base
group stops 0 0 1400 120 anchor=center flow=row gap=40
text woods "防风林" role=stop
text shore "潮间带" role=stop fill=#D6F873 color=#102D29
text bay "内湾" role=stop
end
```

- `anchor=center` 将组放在画布中心，前两个数变成相对偏移。`flow=row` 横向等分，`flow=column` 纵向等分。自由摆放时直接写坐标。
- 跨页复用的品牌标记和页码放进 `master`。用样式角色统一字号、色彩与对齐。章节变体可标 `variant`，刻意保持相同构图的对照页可标同一个 `compare`。
- 按内容选择构图。流程页强调顺序，对照页对齐同一证据，细节页让主体占据更多空间。保留必要的数据口径和来源，删掉只重复标题的图注。

**重复控件与错峰动画**　同一个对象需要几十份时，用 `component` 定义局部图层，`use` 放单个实例，`grid` 按行和列分布实例。以下片段在已有页面中生成 63 个独立方格，保留第 10 格空位。一次点击触发所有方格依次出现。

```text
grid cells 120 100 680 680 rows=8 cols=8 gap=4 skip=10 fill=#264CE3 radius=6
animate cells-* fade-in trigger=on-click durationMs=200 staggerMs=30
```

[完整的组件与批量动画示例](skills/chaosppt/references/scene.md#组件网格与错峰动作)包含一组由原生图形和文字组成的骨牌。用 `style=zh role=title` 可分别指定共享样式和语义角色。对同一风格的页面复用变体名，便于跨页比较。

### 用生图模型准备分层素材

1. **先定构图。** 用生图模型生成参考图，或直接使用已有设计稿。把参考图保存在项目内，用 `ref` 标记。它只参与预览对照。
2. **再准备图层。** 用外部工具拆出或单独生成背景、主体、装饰和透明艺术字。普通文字、数据和标注用原生控件重建。定制艺术字默认保留整句透明图并关联准确原文，需要单字独立运动时再拆分。
3. **按需补清晰度。** 比较预览和参考图，检查实际裁切与放大倍数。只替换清晰度不足的图层，保留已确认的素材和对象 ID。

下面是一个摄影封面示例，运行前需在项目的 `assets/` 目录放入对应的三张本地图片。

```text
deck "河口观察" 1600 900 #102D29
asset coast assets/coast.jpg
page cover "河口观察" ref=assets/sketch.png
photo background 0 0 1600 900 asset=coast focus=0.8,0.5
artwork headline 100 160 880 190 "潮水退去之后" asset=assets/title.png visible=true
text subtitle 108 390 900 88 "河口观鸟手记" size=42 color=#FFFFFF
```

`photo` 默认覆盖裁切，`focus` 按比例调整取景位置。`image` 和 `artwork` 默认完整放入框内。`visible=true` 按非透明边界排版。素材可标记 `status=reuse`、`status=upgrade` 或 `status=generate`。这些标记只记录制作计划，预览仍需要可用的本地文件。引擎不会自动调用生图模型或把整页图片拆成可编辑控件。

### 动画与跨页平滑过渡

| 设计意图 | DSL 写法 | 注意事项 |
| --- | --- | --- |
| 从总览推进到特写 | `change hero move=180,0 scale=1.4 rotate=-8` | 围绕中心缩放外框并设置角度，字号单独设置 |
| 制造前后景视差 | 远景用 `move=-30,0`，近景用 `move=-160,0` | 两层共用转场时长，检查边缘是否露底 |
| 焦点框跟随主体 | `change frame follow=hero` | 跟随未旋转外框的位置与大小，旋转需要单独声明 |
| 落点后揭示说明 | `animate note reveal-in direction=left trigger=after-previous` | 进入、退出可使用淡化、飞入飞出或擦除 |

跨页示例中的 `change` 用在带 `from` 的页面上。用 `transition morph 900` 声明目标页转场。顶层同名同类的非组对象可自动匹配，母版和带页内动作的对象除外。组需要显式声明 `shared=key`。平移、缩放和跟随指令适用于顶层非组对象。

[设计流程](skills/chaosppt/references/design-workflow.md) · [图表选型](skills/chaosppt/references/design-principles.md) · [内容与版面约束](skills/chaosppt/references/constraints.md) · [动画与编组](skills/chaosppt/references/motion.md)

## 预览与改稿

在仓库根目录按需选择命令。表中的 `detail` 来自上面的两页示例。

| 任务 | 命令 |
| --- | --- |
| 无头播放及转场采样 | `node src/cli.js playback ../my-deck --json` |
| 全稿增量预览 | `node src/cli.js render ../my-deck --incremental --json` |
| 查看参考对照和隐字构图 | `node src/cli.js render ../my-deck --boards --json` |
| 仅看指定页面 | `node src/cli.js render ../my-deck --slides detail --summary --json` |
| 强制全稿重新测量 | `node src/cli.js render ../my-deck --summary --json` |
| 只检查控件和布局 | `node src/cli.js inspect ../my-deck --summary --json` |
| 校验最近一次预览 | `node src/cli.js verify ../my-deck --preview --json` |

`--incremental` 和 `--boards` 都会返回摘要，两者分开使用。增量模式只适用于全稿。连续增量预览可复用未变化的本地静态控件页，DSL 和 JSON 项目更换已引用的图片时可只刷新使用它的页面。修改共享清单或截图倍率可能刷新全稿。更换系统字体后请强制重新测量。正式编译始终处理全稿。

DSL 和 JSON 项目的编译校验与播放刷新跟踪设计源和已引用的图层素材。无关的截图或日志不会重置当前放映步骤。参考图文件参与 `--boards` 的预览校验。旧构建沿用原指纹规则，重新编译后启用新规则。HTML 项目仍可能动态读取项目文件，将额外输出放在项目外。

### 怎么读预览结果

- **先看全稿。** 在 `.chaosppt-preview/` 打开 `index.html`，多页项目还会生成 `overview-*.png`，每张最多 24 页。
- **再看构图。** `--boards` 生成 `layout-*.png`，隐藏显式文字和标为 `artwork` 的图层。标有 `ref` 的页面另有 `compare-*.png`，并排显示参考图和浏览器实渲图。普通图片中已有的字仍然可见。
- **按问题改稿。** 摘要里的 `issues` 合并相同问题并列出受影响页面。`review` 提醒重复图注、小字、孤行、角色样式漂移、雷同构图、图片放大和透明留白。三页及以上的完整稿件还会提示缺少动画或全稿只用淡化。审阅提示由设计者判断取舍。
- **按需查细节。** DSL 和 JSON 项目预览时自动生成 `design-spec.md` 和 `assets.json`。改稿时编辑设计源和原始素材。摘要模式保存 `summary.json`，完整诊断见 `report.json`。

- **看检查覆盖范围。** `reviewCoverage` 统计实际参与标题、背景和角色对比的页数。样本不足、动效类型集中和连续相同的动作序列会收到提示。根据讲述需要判断是否调整。
- **检查动画。** `playback` 通过同一个浏览器播放器推进全稿，记录每步落点和转场 25%、50%、75% 的画面。打开 `.chaosppt-playback/index.html` 查看关键帧。Morph 的文字交叠与运动路径提示依赖采样，仍需检查演示节奏。详见[放映检查说明](skills/chaosppt/references/motion.md#无头放映检查)。

**预览与成品彼此独立。** 每次 `render` 都替换 `.chaosppt-preview/`，单页预览后目录里只剩所选页面。它会保留已有的 `dist/`。

## 导出模式

| 输出 | 选择 | 得到什么 |
| --- | --- | --- |
| 可编辑 PPTX | `--pptx-mode editable`，DSL 和 JSON 默认 | 支持的原生文本框、形状、图片、嵌套编组和声明式动画 |
| 兼容 PPTX | `--pptx-mode compatible`，自定义 HTML 默认 | 每页使用浏览器截图，另保留显式媒体。含控件动画或共享 Morph 时需明确选择静态化 |
| 离线放映 | `--format html` | DSL 和 JSON 项目输出含图片和动画的单文件 `deck.html`。自定义 HTML 源项目可用 `--motion-mode static` 导出截图式放映稿 |
| PDF | `--format pdf` | 默认尽量保留文字和矢量。需要截图式 PDF 时加 `--pdf-mode raster` |

**每次成功编译都会替换整个 `dist/`。** 同时需要 PPTX 和 PDF 时，用快速开始中的 `--format pdf,pptx` 一次生成。另做兼容版前，先把需要保留的成品复制到项目目录之外。失败时会保留上一次成功导出。

```sh
# 同时生成离线放映稿、可编辑演示和 PDF
node src/cli.js export ../my-deck --format html,pptx,pdf --pptx-mode editable

# 仅在需要静态兼容版时运行
node src/cli.js export ../my-deck --format pptx --pptx-mode compatible --motion-mode static
```

PDF 和 PNG 呈现设计时的静态排版。若入场和退场对象在同一位置叠放，请单独检查静态版的可读性。

### 编译后检查什么

- **可编辑范围。** `--summary` 返回 `editability` 和 `pictures`。查看文字、形状、编组、原图和局部渲染数量。无需裁切、留边或效果处理的本地 PNG 和无 EXIF 的 JPEG 可直接嵌入，交付前留意原图元数据。
- **转换记录。** 可编辑版的 `dist/conversion.json` 列出字体、图片处理原因、栅格化对象与解除的编组。DSL 和 JSON 项目的 `audit` 还记录对象数量、角度、共享名和动画时间。引擎会核对设计源和实测控件，发现缺失对象或时序不符时中止编译。
- **放映效果。** 含动效的 PPTX 导出会生成 `dist/motion.json`。部分 WPS 版本会遗漏组内独立动画，默认导出会解除相关祖先组并记录在 `ungroupedForMotion`。给顶层组整体加动画可保留组。使用 `--keep-motion-groups` 时应在目标软件测试。
- **文件完整性。** `verify` 检查源指纹、产物哈希、页序、尺寸、控件、媒体关系和原生动画等。浏览器预览和文件校验无法证明目标电脑的字体、换行及播放效果。

## 项目与输出目录

```text
my-deck/
  design.dsl           设计源。JSON 项目改用 design.json
  assets/              自备的图片、参考图等素材
  .chaosppt-preview/   render 生成的审阅结果
  .chaosppt-playback/  playback 生成的关键帧、总览和播放记录
  dist/                export 生成的成品与记录
    deck.pptx          按所选格式生成
    deck.html
    deck.pdf
    slides/            浏览器静态 PNG
    report.json        布局与资源诊断
    build.json         引擎版本、源指纹和产物记录
    conversion.json    可编辑 PPTX 的转换清单
    editable/          编译 Scene 和图片资源
```

HTML 模板用 `deck.json` 管理页面、主题、字体、可选母版和讲稿。页面路径由清单指定，默认示例为 `controls.html` 和 `raster.html`。预览、放映和成品目录都由引擎管理，请将源文件放在目录之外。

## 控件模型

需要 HTML 时，在页面上声明 `data-pptx-layout="controls"`，为每个控件提供页面内唯一的 ID。以下示例把带局部强调和换行的文字保存在一个文本框里。

```html
<section class="slide" data-pptx-layout="controls">
  <div data-pptx="text" data-pptx-id="note" style="font-size:36px;line-height:1.5">
    先找<b>浅水边缘</b><br />再沿水线观察
  </div>
</section>
```

| HTML 标记 | 可编辑模式的输出 |
| --- | --- |
| `data-pptx="text"` | 一个富文本框，保留段落、内联样式与换行 |
| `data-pptx="shape"` | 原生矩形、圆角矩形或椭圆 |
| `data-pptx="image"` | 可替换的独立图片 |
| `data-pptx="group"` | 原生编组，可嵌套。也可用 `data-pptx-group="card"` 同时声明组和 ID |
| `data-pptx="media"` | 嵌入 MP4 或 GIF，另需 `data-pptx-media` |
| `data-pptx="raster"` | 将 Canvas、SVG 或复杂效果局部渲染为按透明边界裁紧的图片 |

未标记容器可用 Grid 或 Flex 布局，可见内容需独立声明。单行标签可用 `text-align: center; align-content: center; white-space: nowrap` 配合对称内边距。非法控件会报 `CONTROL_INVALID`。旧版未标记 HTML 仍可走推断路径，文字可能拆成多个片段。

## MP4/GIF 与异步内容

本地 MP4 需配 PNG 或 JPEG 封面。PDF 和 PNG 使用视频封面或 GIF 首帧。HTML 的自动播放、静音和循环设置不会自动映射到 PPTX。媒体优先放在页面顶层，部分客户端导入组内媒体时可能丢失播放或封面。

异步取数和绘制应在脚本初始化时用 `ChaosPPT.waitUntil(promise)` 注册，在 `ChaosPPT.onCapture(callback)` 中停止自定义动画循环。详见[控件契约](skills/chaosppt/references/controls.md)和[引擎、媒体与异步示例](skills/chaosppt/references/engine.md)。

## 命令与检查

- `node src/cli.js --help` 查看完整参数。`--json` 返回机器可读结果。退出码 0 表示成功，1 表示诊断或验证失败，2 表示参数、配置或运行错误。
- `--slides id1,id2` 仅用于 `inspect` 和 `render`，按原页序处理。`--scale 1` 到 `--scale 4` 控制截图倍率，逻辑布局不变。
- `TEXT_OVERLAP` 会列出相交的显式文本控件。它不会检查图片遮挡。HTML 中的刻意叠字可用 `data-allow-overlap` 标记。
- 在仓库运行 `npm test` 或 `node scripts/check-all.mjs` 执行八套回归检查，包含动画时间、图布局、数据动画和断网放映。单独运行 `node scripts/check-design.mjs`，用临时项目检查双语法、居中、旋转、共享动画、编组、静态导出和预览隔离。运行 `node scripts/check-inputs.mjs`、`node scripts/check-review.mjs`、`node scripts/check-playback.mjs` 和 `node scripts/check-repeat.mjs` 可分别复测输入依赖、审阅、放映和组件布局。

## 能力边界

- 字体不会内嵌进可编辑 PPTX。目标电脑需要安装相应字体。尚无原生数据图表、表格、任意 SVG 路径、公式或 WordArt 控件。
- 支持 Fade、Fly、Wipe 和对象级 Morph。图片、形状和文字框支持中心旋转。整组旋转、按字词平滑、复杂路径、任意 CSS 动画和媒体播放命令尚未映射。Morph 需要客户端支持。
- 引擎不提供拖拽编辑器，JSX 和 TypeScript 需要自行预编译。渲染默认阻止远程 HTTP 和 WebSocket。服务只监听本机，项目脚本仍需信任，请勿在项目中存放凭据。
- 依赖和本地素材就绪后可离线编译，无需模型 API Key。外部生图服务有各自的使用条件。

默认 HTML 模板随附 [Noto Sans SC 字体的 OFL 许可](templates/controls/assets/OFL.txt)，分发字体时请保留该文件。引擎依赖的许可由各依赖包提供。
