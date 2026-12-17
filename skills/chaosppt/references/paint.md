# 视觉属性与输出边界

按对象选择表示方式。下表的参数为 DSL 写法。JSON 中的多值参数用数组，点列用二元数组的列表，路径用字符串。命名样式可继承这些属性。

| 可编辑 PPTX | 示例与范围 |
| --- | --- |
| 原生形状 | `stroke=3,#513322` 实线描边，`opacity=0.7` 不透明度取 (0,1]。文字也支持这两项，描边作用于文本框 |
| 原生线性渐变 | `gradient=115,#FDE19B,#912915` 按 CSS 角度给两端色。编译时补三个中间色标，减少客户端插值偏差 |
| 原生形状光影 | `shadow=2,8,18,#112233,0.5` 依次为偏移、模糊、颜色和强度。`innerShadow` 同格式，`glow=18,#FF8844,0.5` 省略偏移。原生光影与浏览器存在差异 |
| 原生自由形状 | `polygon=0,0|100,30|40,100` 或 `curve="M0 100 Q0 0 100 0 C95 50 70 100 0 100 Z"`。坐标为框内百分数 0–100，仅支持绝对 M/L/Q/C 和闭合 Z。`corners=60,0,20,0` 从左上顺时针按像素设二次曲线角 |
| 对象级 PNG | 形状 `texture=grain.png fill=#9B4128 blend=multiply bevel=8`。纹理在本对象内与填充混合，可选 multiply、screen、overlay、lighten、darken、soft-light。斜面用内侧明暗近似 |
| 对象级 PNG | `mask=alpha.png` 以透明度遮罩，`clip=ellipse` 或 `diamond` 局部裁切。图片上的 opacity、自定义轮廓、图集、拉伸也按图层渲染，可单独移动、动画及替换 |

每个对象选择一种轮廓，自定义轮廓不叠加描边、阴影或光晕。外部投影与局部栅格化对象分层。空间标注 `plane` 不改变实际层序。独立矢量源可以保留在项目中，不保证作为可编辑 SVG 写入 PPTX。当前没有跨对象混合、任意 SVG 路径解释、真三维投影或原生立体斜面。

## 素材

```text
asset art art.png hd=art-large.png dark=art-night.png
theme chosen=art-hd
page sample
photo view 50 60 640 360 asset=$chosen focus=0.8,0.5
image icon 740 60 160 160 asset=art region=0.5,0,0.5,0.5
image banner 200 500 1120 150 asset=art-dark slice=24,48,24,48
```

- JSON 支持 `"art":{"file":"art.png","variants":{"hd":"art-large.png"}}`。变体展开为 `art-hd` 等普通别名。按实际分辨率调整引用，复用文件无需复制。可用 `visible=true` 按透明边界适配。
- `region` 在图集里取 x、y、宽、高，全部为 0–1 比例，取出后铺满目标框。`slice` 按上右下左指定原图像素，保留角部并拉伸中部。只想横向延展时上下设为 0。region、slice、visible 三选一。
- 编译后看 `summary.visualEffects` 的 native、approximations、localImages 和 `dist/conversion.json`。原生近似、局部图片与未知控件回退分别报告。保留设计源以便重编译，字体和客户端放映效果需单独确认。
