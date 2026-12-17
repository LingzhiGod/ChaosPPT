# 参数化组件与空间布局

按项目建立视觉语法。重复出现的是同一角色、同类关系或同一种操作时，再抽出组件。不同的信息关系可以换构图。

```text
deck "比较" 1600 900 #FAF9F4
theme ink=#1A2433 accent=#9C321A
asset sample art.png hd=art-large.png
style body size=36 color=$ink
style lead extends=body weight=700
record entry title="折痕" image=sample-hd
component seal 60 60 tone=$accent
shape disc 0 0 60 60 radius=30 fill=$tone
component figure 460 auto title="观察" image=sample badge=seal tone=$accent
variant quiet tone=#157477
image plate 0 0 460 320 asset=$image
use icon $badge 0 352 60 60 tone=$tone
text label 82 352 372 auto "{{title}}" role=lead
animate label fade-in trigger=on-click
page view
use first figure 100 180 auto auto bind=entry variant=quiet
use second figure 810 210 575 515 title="背光"
```

- 先准备本地文件。`$name` 替换完整值，`{{name}}` 用于文字插值。优先级从低到高为 theme、组件默认值、variant、record、实例参数。避免使用引擎保留字段作参数名。仅替换数据，不执行表达式。跨页可再次 use。
- JSON 中，顶层 `theme`、`records` 是键值表。`components.figure` 包含 `size`、`layers`、`props`、`variants` 和 `animations`。实例写成 `{"kind":"use","id":"first","component":"figure","box":[100,180,"auto","auto"],"bind":"entry","variant":"quiet","props":{"title":"新标题"}}`。
- 组件内坐标相对左上角。组件声明的 auto 按子项范围取值，use 的 auto 取实例设计尺寸。文字宽高 auto 按字符、字号和行高估算，必须检查换行。需要精确框时直接指定宽高。等比缩放能更好地保留内部比例。
- `first-label` 是第一实例的文字。页内实例的内部动画按声明顺序先于页面动画展开。嵌套槽用 use 传子组件名。避免同时动画父子。母版与 grid 不展开内部动画，可改为页面级批量动作。WPS 兼容模式可能提升带独立动画的子项，见导出摘要。

## 从数据到可编辑图形

先画一个有代表性的关系。相同语义用 `component` 和 `record` 传参，共用标识与背景用母版，重复单元用 `grid`。不要把每一个图元和坐标都交给生成脚本抄写。

同一量纲的正数可用 `flow=row` 的 `weights` 分割定长容器。下例以 100 为总量，前段占 37，余量 63，间距为零。多行共用同一基线与上限。缺失值不绘制，不要为了让零值可见而伪造宽度。需要精确查询时保留可编辑数值。形状组合不会自动生成 Excel 数据源。

```text
page ratio
group bar 120 360 1100 58 flow=row weights=37,63 gap=0
shape measured fill=#12595F
shape remainder fill=#E2E5E0
end
text value 0 0 180 58 "37%" near=bar side=right gap=28 size=42
```

## 组合布局

```text
page flow
group pair 100 180 1200 350 flow=row weights=1,2 gap=60
shape left fill=#17405A
shape right fill=#CC5830
end
text note 0 0 auto auto "右侧宽度是左侧的两倍" near=pair side=bottom gap=34 size=36
```

- `row|column` 按顺序分配剩余空间。其余 flow 需提供子项宽高，写 `0 0 w h` 即可。`stack` 中心层叠，`wrap` 超宽换行，`distribute` 单行。后两种用 `justify=start|center|end|space`。
- `orbit` 椭圆分布，`radial` 半径随序号增长，`startAngle=-90` 从顶部开始。`along track=20,30|300,80|600,40` 沿组内折线等距安排中心。`perspective depth=0.5` 在二维画布上由小到大排列。
- 组可嵌套。`offset=12,-8` 微调流布局子项。`near=同级ID side=left|right|top|bottom|center gap=16` 让图形、文字等跟随邻项，支持链式定位。`anchor` 相对容器定位。跨页跟随、自由坐标与镜头见 [Scene](scene.md)。
