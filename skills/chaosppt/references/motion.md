# 控件动画与共享过渡

使用 DSL 或 JSON 时先看[跨页状态与跟随](scene.md)。下文的 HTML 标记供网页入口使用。

## 录课复看

先说出每个停顿后观众应当看懂的变化。对需要持续跟随的主体，保留稳定 ID，先试连续状态，再安排局部揭示。只让装饰线移动、同一拍出现全部信息时，检查是否把关键关系留给口播独自解释。需要同时比较的内容可保持静态。

`render --boards` 与动态导出生成的 `cues.md` 记录讲稿首行、页内点击、自动动作、对象及本步计划结束时间。实际口播停顿由讲者决定。用 `playback` 看每次揭示前后，打开离线 `deck.html` 按 C 进入纯净模式，方向键推进，Esc 恢复。`?clean=1` 可直接进入。画布保持纵横比，浏览器外框需另用全屏隐藏。

## 从内容选择动作

从大纲中找出观众要跟随的变化，同时设计起点、运动路径和停顿处的构图。每个 Morph 落点占一张真实幻灯片，需翻页推进。只为讲解需要停留的状态加页。

| 要让观众看懂什么 | 可以怎样编排 |
| --- | --- |
| 从整体中选中了哪一项 | 在总览中把选中项做成独立图片。下一页让它放大到讲解区，背景稍退。等画面稳定，再揭示旁边的标注 |
| 主体怎样被持续跟踪 | 固定取景器，让主体和焦点框按同一偏移量移动。若要讲跟踪延迟，才把“主体已动、框还没跟上”做成独立状态 |
| 顺序或归属发生了什么变化 | 排名互换时按实体绑定 key，勿按行号绑定。让标签随实体移动，固定轴和刻度。路径交叉遮挡时改用并排对照 |
| 两张图究竟差在哪 | 可配准的前后图原位叠放，点击擦入上图。需要同时比较或交付静态版时并排放图，只移动强调标记 |

同一段可用连续两次 Morph 串起“总览 → 选中 → 细节”。**视差**靠同一时长内各层的位移差。例如 1600 宽画布上，远景左移 30px、近景左移 160px，检查边缘是否露底。移动距离改变速度，不改变起动时间。要让文字晚出现，把它放在独立控件上，使用下面的自动入场。无连续关系的章节可直接切换。

浏览器用 WAAPI 预览，PPTX 使用原生动画。顺序播放检查中途遮挡、落点和下一次点击，分别核对静态输出。两端插值可能不同。

## 无头放映检查

用 `node RUNNER playback PROJECT --json` 自动顺播、推进点击步骤并检查对象可见性。打开 `.chaosppt-playback/index.html` 筛选待审帧。`playback.json` 记录帧文件与可疑控件 ID。每个转场采集 25%、50%、75%，另存每页入场和每次点击结束的画面。

Morph 检查按文字范围和移动对象外框估算交叠，普通淡化不报交叠提示。采样可能漏掉短暂遮挡，也可能提示刻意叠放。真实节奏仍需用 dev 检查。批量动作见[组件和网格](scene.md)。

## 效果映射

| effect | 网页实现 | PowerPoint 原生效果 |
| --- | --- | --- |
| fade-in | 从透明到原有透明度 | Fade / entrance |
| fade-out | 从原有透明度到透明 | Fade / exit |
| fly-in | 从指定画布边缘平移到原位 | Fly In + 对应方向 |
| fly-out | 从原位平移到指定画布边缘 | Fly Out + 对应方向 |
| reveal-in | 从指定边开始揭示控件，尺寸本身不变 | Wipe / entrance |
| reveal-out | 从指定边开始擦除控件 | Wipe / exit |

方向为 `left`、`right`、`up`、`down`；飞入表示起始边，飞出表示目标边；揭示/擦除表示开始发生变化的边。Fade 不接受 direction。条形可以每根声明一个 shape，然后独立配置 reveal-in 和顺序；Canvas 图表不会自动分解成可逐系列动画的原生柱子。

## 参数与步骤

`data-pptx-motion` 接受一个 JSON 对象，或同一控件的一组对象：

```html
<div data-pptx="text" data-pptx-id="message"
     data-pptx-motion='[
       {"effect":"fade-in","durationMs":500,"trigger":"on-click","order":1},
       {"effect":"fade-out","durationMs":400,"trigger":"on-click","order":5}
     ]'>一个控件的进入与离场</div>
```

- `durationMs`：整数 1–10000，默认 500
- `delayMs`：整数 0–10000，默认 0
- `trigger`：`on-click`（默认）、`with-previous`、`after-previous`
- `order`：整数 0–10000，默认 0；全页按 order 排序，相同值按 DOM/声明顺序
- directional 效果省略 direction 时默认 left
- 未知字段、未知效果、非法值（含 null）、同控件重叠或无效显隐序列均报错

`on-click` 开始新点击步骤；`with-previous` 从前一动作的开始时刻加 delay；`after-previous` 从前一动作的结束时刻加 delay。第一项若为 with/after-previous，则在页面转场结束后自动开始。每个点击组最多 60 秒，每页最多 256 个动作。对同一控件，进入和退出应交替，不能连续给已可见对象再做一次进入。

网页右箭头/空格/下一步按钮先推进动画，再翻页。播放中再按一次会完成当前点击组，下一次再推进。左箭头返回上一页，重新进入页面会重置该页动画；跨多页跳转使用普通过渡。系统减少动态效果偏好下，网页保留点击步骤但跳过插值。

## 编组与约束

- 动画可挂在 text、shape、image、raster 或 group 上
- 组作为一个整体运动，原生目标是组的 shape ID，组内文字和形状仍可编辑
- 同时给一个组及其后代声明动画会报错；选择组级或子控件级的一种粒度
- 媒体控件以及包含媒体的组，当前不作为动画/共享目标；播放控制属于媒体系统
- alpha-trimmed raster 不支持 reveal，使用 fade/fly；reveal 的原生边界必须与作者布局一致
- 不额外用 CSS/JS 覆盖动画正在控制的 opacity、transform、clip-path、visibility
- 任意 CSS keyframes、弹簧、路径、循环、音效、触发某个指定按钮的交互动画暂不映射

## 跨页相同元素的平滑过渡

图片（含透明艺术字）可等比缩放，形状可改变位置和大小。优先复用同源、同裁切的高清图。共享文字和含文字的组优先平移，保持框宽高、字号、行距和内部布局稳定。改写标题时可保留不变的关键词，另设控件承接新文案。当前只支持对象匹配，不能指定按字、按词平滑或跨类型变形。

例如从缩略图推近到人像，以下两段分别放在相邻页面。第二页标注在转场结束后自动展开。

```html
<!-- 前页 -->
<img data-pptx="image" data-pptx-id="sample" data-pptx-shared="portrait"
     src="portrait.png" style="position:absolute;left:720px;top:200px;width:144px;height:144px;object-fit:cover">

<!-- 后页 -->
<img data-pptx="image" data-pptx-id="sample" data-pptx-shared="portrait"
     src="portrait.png" style="position:absolute;left:100px;top:200px;width:500px;height:500px;object-fit:cover">
<div data-pptx="text" data-pptx-id="note" style="position:absolute;left:660px;top:400px"
     data-pptx-motion='{"effect":"reveal-in","direction":"left","trigger":"after-previous","durationMs":350}'>视线前方留白</div>
```

在**后一页**的 deck.json 页面项中声明：

```json
{
  "id": "detail",
  "file": "slides/detail.html",
  "transition": {"effect":"morph", "durationMs":900}
}
```

- transition 支持 none、fade、morph；默认 none。Fade/Morph 时长为 100–5000ms，默认 600；none 的时长为 0
- key 每页唯一，支持字母/数字/_/-，最多 64 个字符
- Morph 需要前一页具有相同 key；首张页、无匹配、控件类型/形状类型变化或组子控件 ID/类型结构变化会报错
- 浏览器对匹配控件的位置、尺寸和样式插值；相同文字保持单一实例，内容变化时交叉淡化；PPTX 使用原生 Morph byObject
- 导出器设置 `!!chaosppt-shared-*` 强制匹配名称，共享组内成员也使用稳定匹配名，其他控件使用页面唯一名称避免误匹配；不要随意改掉这些原生对象名称
- 共享组不再标记共享后代，也不与组树内的页内动画混用
- 共享目标暂不包含 raster 或媒体；包含这些内容的组也不作为共享目标
- Morph 的中间帧由目标软件实现；不支持 Morph 的软件走文件中明确写入的 Fade 兼容分支

### 旋转平滑

照片从堆叠展开时，可让两侧照片分别从 −25°、25° 转正并移开，保持阅读文字水平。相邻两页复用同一张图和 shared key，后一页设置 Morph。每页只写落点。

```html
<!-- 前页 -->
<img data-pptx="image" data-pptx-id="coast" data-pptx-shared="coast"
     src="coast.png" style="position:absolute;left:480px;top:300px;width:420px;height:280px;rotate:-25deg">
<!-- 后页 -->
<img data-pptx="image" data-pptx-id="coast" data-pptx-shared="coast"
     src="coast.png" style="position:absolute;left:96px;top:240px;width:600px;height:400px;rotate:0deg">
```

使用独立 CSS 属性 `rotate`，绕图片、形状或文字框中心旋转。需要相框随照片转动时，给相框单独的 key，保持两者中心与角度一致。浏览器按较短方向插值，PPTX 写入原生对象角度，由播放器决定路径。避免依赖整圈旋转、指定转向、3D 翻转或整组旋转。

## WPS 时间线与离线放映

从 0.6.1 起，每次点击对应一个并行容器，每个效果记录相对这次点击的启动时间。源文件中的 after-previous 和 staggerMs 先换算成时间，再写入 PPTX。WPS 动画窗格中的后续动作可能显示为“与上一动画同时”，实际先后顺序由延迟控制。修改时长后请重新编译以更新后续动作。

DSL 和 JSON 项目可用 `node RUNNER export PROJECT --format html,pptx --pptx-mode editable` 同时生成可编辑 PPTX 和 `dist/deck.html`。离线稿复用浏览器播放器，内嵌本地图片，字体依赖放映电脑。空格或右方向键推进，F 切换目录。自定义 HTML 源项目仅支持显式静态放映导出。

## WPS 组内独立动画兼容性

在本机 WPS 的对比验证中，同一份 Demo 的顶层编组效果可导入，但嵌套组内条形/数值的独立效果未出现在动画窗格；仅移除这两层图表编组后，条形和数值效果恢复显示。这是已观察到的导入兼容问题，不代表所有 PowerPoint/WPS 版本均不支持组内动画。

- 面向 WPS 的逐条图表，使用无绘制样式的普通 div 排版，每个条形和数值仍显式声明为 shape/text，并独立声明动画；不要把这类排版容器标成原生 group
- 需要整体入场的组件仍保留真实 group，并把效果加在顶层组上；不全局取消编组，也不把可编辑对象转成图片
- inspect/export 对组内独立动画给出 `MOTION_GROUP_CHILD_COMPATIBILITY` 警告。可编辑原生动画导出默认解除独立动画目标的上层编组，保持对象层叠顺序；`conversion.json` 的 `ungroupedForMotion` 记录被解除的组 ID。静态导出和不含独立动画目标的组不受影响。
- 若必须保留原始组层级，导出时传 `--keep-motion-groups`，并说明 WPS 的组内动画限制。
- 动画窗格能识别效果，不等于已完成所有软件的实际放映验收

## 导出与静态参考

```sh
node RUNNER export PROJECT --pptx-mode editable --motion-mode native
node RUNNER verify PROJECT --json

# 明确放弃动画，制作静态兼容版
node RUNNER export PROJECT --pptx-mode compatible --motion-mode static
```

`--motion-mode` 默认为 native。只有页面 Fade 的情况下兼容模式也可保留原生转场；若声明了控件动画或共享元素，兼容模式要求明确选择 static，不能悄悄丢弃动作。

PDF/PNG 始终显示作者的完整静态布局，不是动画第一帧或最后一帧。导出前恢复原始样式，再提取控件和截图；动画保持为 PPTX 行为，不烘焙进图片。

`motion.json` 记录声明与实际应用的计划、时间线、控件/组 ID 和转场。verify 检查原生 preset、方向、目标、时长、延迟、点击分组、共享匹配名与 Morph/Fade 分支，并核对声明与输出对应关系。结构检查、浏览器播放和 LibreOffice 导入检查不能代替 PowerPoint/WPS 的实际放映验收。

## 实现依据

- [平滑动画设计参考](https://www.imyppt.com.cn/learn/ppt-smooth-animation-tips/)（连续构图、分层视差与对象配对）
- [Microsoft：Morph 匹配与 !! 名称](https://support.microsoft.com/en-us/powerpoint/morph-transition-tips-and-tricks)
- [Microsoft：animEffect 兼容说明](https://learn.microsoft.com/en-us/openspecs/office_standards/ms-oe376/a96dab70-2e72-4319-928d-0eb4b275ce58)
- [PPT Master 的 PowerPoint 原生预设记录](https://github.com/hugohe3/ppt-master/blob/604ecdec8dd6a0405e1abdb49565430902373276/skills/ppt-master/scripts/pptx_animation_presets.json)：参考预设编号和方向的互操作行为；ChaosPPT 的共享合同、浏览器播放器和 XML 构建器在本项目实现
