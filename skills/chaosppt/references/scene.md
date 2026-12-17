# 设计源

用 `node RUNNER init PROJECT --source dsl` 创建最小项目，直接改根目录的 `design.dsl`。结构化生成可用 `--source json` 和 `design.json`。二选一。复杂网页效果、富文本、视频和自定义字体文件用 HTML 项目。已有 `deck.json` 优先，保持原项目入口。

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

## 素材与审阅

- `asset coast images/coast.png` 注册可复用原图。`photo sea 0 0 1600 900 asset=coast focus=0.8,0.5` 默认覆盖裁切，焦点是 CSS object-position 比例。`image` 和 `artwork` 默认完整放入。可指定 `fit=cover|contain|fill`。用 `source` 标原图来源，`status=reuse|upgrade|generate` 记录下一步，预览仍需可用的本地文件。
- `artwork logo 80 60 380 120 "山间来信" asset=logo.png visible=true` 按非透明边界排版。原文用于核对，默认保留整句，必要时拆成独立层并注明 `unit=word|character`。普通标题和可编辑说明仍用 text。
- 页面可标 `ref=sketch.png`，仅用于视觉审阅。用 `render PROJECT --boards --json` 查看 `compare-*.png` 参考对照和 `layout-*.png` 隐字总览。预览目录还有 `assets.json` 与 `design-spec.md`。只重做有问题的素材层。

## JSON

```json
{"title":"调查","slides":[{"id":"map","layers":[{"kind":"text","id":"title","box":[90,60,1120,100],"text":"东侧样区","size":62}]}]}
```

`scene PROJECT --json` 的 `design` 字段就是同构的设计 JSON，用于迁移或排错。组的子层用 `parent` 指向先声明的组。页面用 `changes` 按 ID 指定修改，值为 null 表示移除。日常无需读取编译目录里的内部 Scene。
