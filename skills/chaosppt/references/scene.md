# 设计源

用 `node RUNNER init PROJECT --source dsl` 创建最小项目，直接改根目录的 `design.dsl`。结构化生成可用 `--source json` 和 `design.json`。二选一。复杂网页效果、富文本、视频和自定义字体文件用 HTML 项目。已有 `deck.json` 优先，保持原项目入口。

按需查阅[组件、主题和空间布局](components.md)、[视觉属性和素材变体](paint.md)、[参考帧和审阅信号](visual-review.md)。

## 两页样例

```text
deck "林地调查" 1600 900 #142F24
style title size=62 weight=700 color=#FFFFFF
style note size=34 color=#DEFA80
master base
text number 1340 60 180 64 "{{page}} / {{total}}" role=note align=right
page map "林地" master=base purpose=overview
text title 90 60 1120 100 "东侧样区" role=title
shape land 160 240 560 360 fill=#56876A rotate=-8
shape site 420 410 30 30 fill=#DEFA80
page detail "样点" from=map purpose=detail
transition morph 950
change land move=80,80 scale=1.5 rotate=0
change site follow=land
change title text="回到同一个样点"
text caption 1020 420 450 90 "每月复测一次" role=note
animate caption reveal-in direction=left trigger=after-previous durationMs=380
```

- 一行一条，文本用双引号。样式名用 `role` 引用，层可覆盖 `font size weight line color fill align valign radius`。单行标签用 `align=center valign=center`。同角色变化有意时标 `page` 的 `variant`，可比页面标相同 `compare`。
- 图层从后往前，位置为画布像素 x y w h。用 `anchor=center|left|right|top|bottom` 时前两项为锚定后的偏移。用 `group pair 80 220 1440 500 flow=row gap=40` 到 `end` 等分子层，子层省略位置。纵向用 `column`。自由组内坐标仍按画布。普通叶子 ID 可写 `_` 自动编号，改稿和动效对象用稳定 ID。
- `from` 继承之前一页的图层、母版、背景。可追加图层、`remove id` 或 `change id box=80,180,840,600`。每页单独写动作。相邻 Morph 页顶层同名同类叶子自动匹配，跳过母版与有页内动画的对象。组用显式 `shared=key`。详见[动效](motion.md)。
- 顶层叶子可用 `move=dx,dy` 平移、`scale=1.2` 围绕中心缩放框。各层不同位移形成视差。`follow=id` 按目标未旋转框的相对坐标同步位移与尺寸，可再偏移。字号与角度独立设置。检查转场中途与终点。

## 组件、网格与错峰动作

```text
deck "铺砖" 1600 900 #F6F2E6
style zh size=60 weight=700 color=#151D2A
component tile 100 100
shape leg 0 0 46 100 fill=#264CE3
shape arm 46 54 54 46 fill=#264CE3
text label 0 54 46 46 "{{index}}" size=22 color=#FFFFFF align=center valign=center
page count "21 块骨牌"
text title 100 60 1280 100 "每块三格，正好 21 块" style=zh role=title
grid pieces 100 240 1380 570 rows=3 cols=7 gap=30 component=tile
animate pieces-* fade-in trigger=on-click durationMs=240 staggerMs=60
page board "棋盘"
grid cells 120 100 680 680 rows=8 cols=8 gap=4 skip=10 fill=#DFDED2 radius=6
use hero tile 940 300 240 240
animate cells-1,cells-9,cells-11 reveal-in direction=up trigger=after-previous staggerMs=80
```

- `style=zh role=title` 分开指定视觉样式和内容用途。省略 style 时仍可按 role 查找同名样式。同一风格的页面复用同一 variant，勿逐页生成变体名。
- `component 名 宽 高` 定义局部坐标。到下一个 component、master 或 page 为止。内部使用有明确 ID 和位置的文字、图片、艺术字或形状。组件实例导出为原生组，`use 实例ID 组件名 x y w h` 放置单个实例。子层随外框缩放，字号和圆角用较小的缩放比。子层名形如 `hero-leg`。
- 顶层 `grid` 用 fill 铺形状，或用 component 铺组件。按行从 1 编号，`skip=2,5` 留空且不重排。文字中的 `{{index}}`、`{{row}}`、`{{col}}` 对应序号、行、列。网格本身只算位置，各单元独立可编辑。单个网格最多 4096 个位置。
- 批量目标用逗号列举 ID，或用 `前缀-*` 按数字顺序选中编号对象。首个目标按 trigger 和 delayMs 开始，后续每个比上一个晚 staggerMs 毫秒开始，默认同时开始。展开后每页最多 256 个效果。
- JSON 用 `components` 按名称声明 `{"size":[100,100],"layers":[...]}`，层用 `kind: "use"` 或 `kind: "grid"`，skip 为数字数组。用 `scene PROJECT --json` 读取以上示例的完整 JSON。

## 数据动画、路径与图布局

网格可以从本地 JSON 读取带距离和前驱的单元。下面的 `maze.json` 使用从 1 开始的行优先序号。

```json
[{"index":1,"distance":0,"fill":"#FF602F"},{"index":2,"distance":1,"parent":1},{"index":4,"distance":1,"parent":1},{"index":5,"distance":2,"parent":2},{"index":6,"distance":3,"parent":5}]
```

```text
deck "分层搜索" 1600 900 #08142F
page wave
grid maze 350 150 900 600 rows=2 cols=3 gap=12 skip=3 data=maze.json fill=#3164E8
animate maze-* reveal-in direction=from-parent groupBy=distance intervalMs=400 clickEvery=2 durationMs=320
page trace from=wave
path trail grid=maze end=6 color=#FF602F width=20
animate trail draw direction=reverse durationMs=1800
```

- 距离 0 和没有数据的格子保持可见。正距离按数值分层，同层同步。每隔 intervalMs 启动下一层，clickEvery 指定每几层等待一次点击。parent 指向已声明且距离更小的单元，from-parent 按前驱方位擦入。算法和距离由作者提供。数据文件变更会触发重新校验。JSON 入口也可直接写 data 数组。
- `path` 可从已声明网格的 end 回溯到距离 0。也可用 `path road points=100,200|400,200|400,500 color=#FF602F width=8` 或 `points=route.json` 提供坐标对数组。draw 按段长分配总时长，沿线段逐段擦入，默认正向。每段一个原生矩形，一个效果。单页仍有 256 个效果的上限。
- 直线连接用 `connect bar from=a to=b width=6 color=#446688`。端点引用同页图层 ID，按圆或轴对齐外框求交。移动端点后重新计算连线，旋转的非圆形仍按未旋转外框计算。导出后手动移动节点不会自动重算。

```text
deck "队列" 1600 900 #FFF6DE
page overview
graph net 400 250 800 400 nodes=S,A,B,C edges=S-A,S-B,A-C,B-C diameter=80
page focus from=overview
transition morph 1150
change net-A move=12,24 fill=#FF602F
camera focus=net-A scale=1.25 move=0,-80
```

- graph 依据边的入度选起点，按相邻关系分列，节点 ID 为 net-A，文字 ID 为 net-A-label。短标签效果最佳。JSON 中 nodes 是字符串数组，edges 是二元数组列表。DSL 边用连字符分隔两个节点名。
- camera 将焦点移到画布中心后平移，也可省略 focus 围绕中心缩放。只作用于当页非母版图层，继承的是原始设计坐标。让跨页共享对象实现平移和缩放，检查放大后的画布边界和字形。镜头不会自动裁切超出页面的内容。

## 素材与审阅

- `asset coast images/coast.png` 注册可复用原图。`photo sea 0 0 1600 900 asset=coast focus=0.8,0.5` 默认覆盖裁切，焦点是 CSS object-position 比例。`image` 和 `artwork` 默认完整放入。可指定 `fit=cover|contain|fill`。用 `source` 标原图来源，`status=reuse|upgrade|generate` 记录下一步，预览仍需可用的本地文件。
- `artwork logo 80 60 380 120 "山间来信" asset=logo.png visible=true` 按非透明边界排版。原文用于核对，默认保留整句，必要时拆成独立层并注明 `unit=word|character`。普通标题和可编辑说明仍用 text。
- 页面可标 `ref=sketch.png`，仅用于视觉审阅。用 `render PROJECT --boards --json` 查看 `compare-*.png` 参考对照和 `layout-*.png` 隐字总览。预览目录还有 `assets.json` 与 `design-spec.md`。只重做有问题的素材层。

## JSON

```json
{"title":"调查","slides":[{"id":"map","layers":[{"kind":"text","id":"title","box":[90,60,1120,100],"text":"东侧样区","size":62}]}]}
```

`scene PROJECT --json` 的 `design` 字段就是同构的设计 JSON，用于迁移或排错。组的子层用 `parent` 指向先声明的组。页面用 `changes` 按 ID 指定修改，值为 null 表示移除。日常无需读取编译目录里的内部 Scene。
