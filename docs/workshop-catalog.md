# 创意工坊的站内模型

[使用工坊](workshop.md) · [模型目录](../src/workshop/catalog.mjs) · [几何检查](../tests/workshop-catalog.test.mjs)

在「站内模型」中搜索表内名称，点「查看 3D」检查比例和方向。选择「设置打印」前先核对材料和打印板可用范围。配对件需要分别选取。

## 先打小件，确认合适再打整件

| 想解决的问题 | 建议顺序 |
| --- | --- |
| 存储卡会不会卡住 | 先用备用卡试「存储卡槽试片」，松紧合适再打「三分区存储卡座」。 |
| 设计卡扣要留多少间隙 | 「五档配合试板」和「配合测试钥匙」用相同材料与参数各打一件，保持 100% 比例。从标有 0.5 的一列往小试，分别记下圆柱、方柱和卡扣的配合。数字表示单侧间隙，不能直接当成直径差。 |
| 抽屉里可以放几格 | 先量净宽和深度，按 42 mm 一格留余量。用「Gridfinity 轻型底板」和「Gridfinity 标签盒」试装，再确定整层数量。 |
| 软管压扁后能否顺利通过 | 先打「窄槽试片」，检查槽口有没有粘连。再拿压平的管尾试 1.6 和 1.0 mm 两档，选能滑动的宽度。 |

## 来源和估算

项目提供 8 件 [MIT](../LICENSE) 原创模型。国际象棋三件组改自 [0x3b29 的 CC0 文件](https://github.com/0x3b29/3D-Printable-Chess/tree/cf2d27287d7241051c0fed786f7dba015f3891ca/Pieces)，调整了摆放并连接象的底座。

下表 19 件取自 [Grab3D 打印模型库](https://grab3d.com/3d-printing/)，按其[授权说明](https://grab3d.com/license/)以 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) 分发。2026 年 12 月 26 日核对各系列与单件文件，原始 STL 只改文件名，封面由 Printroom 使用 Blender 从相同几何重新渲染。点击作品名可查原站系列和配置，点击编号可核原始文件。

**表中分钟数和克数均为原站单色切片参考。** 各系列标注 0.4 mm 喷嘴、0.2 mm 层高。桌边理线夹和便携绕线板使用 4 道墙、30% 填充，其余为 3 道墙、15% 填充。材料一栏为原站选用的材料。请按实际设备和材料重新切片，核对支撑、换料和打印时间。参考值不计入库存、排队和实际费用。

| 作品 | 原件 | 材料 | 分钟 | 克 |
| --- | --- | --- | ---: | ---: |
| [折面小狐狸](https://grab3d.com/3d-printing/low-poly-animal-sculptures/) | [`fox`](https://grab3d.com/m/print/low-poly-animal-sculptures/stl/low-poly-animal-sculptures-fox.stl) | PLA | 38 | 20.4 |
| [Gridfinity 标签盒](https://grab3d.com/3d-printing/gridfinity/) | [`bin`](https://grab3d.com/m/print/gridfinity/stl/gridfinity-bin-2x2x3u-label-scoop.stl) | PLA | 46 | 37.1 |
| [Gridfinity 轻型底板](https://grab3d.com/3d-printing/gridfinity/) | [`grid`](https://grab3d.com/m/print/gridfinity/stl/gridfinity-baseplate-2x2-lite.stl) | PLA | 9 | 6.1 |
| [桌边理线夹](https://grab3d.com/3d-printing/cable-clips/) | [`edge`](https://grab3d.com/m/print/cable-clips/stl/cable-clip-desk-edge-25mm.stl) | PETG | 15 | 4.1 |
| [吉他拨片](https://grab3d.com/3d-printing/guitar-picks/) | [`pick`](https://grab3d.com/m/print/guitar-picks/stl/guitar-pick-standard-10mm.stl) | PLA | 2 | 0.7 |
| [方形育苗盆](https://grab3d.com/3d-printing/seed-starter-pots/) | [`seedling`](https://grab3d.com/m/print/seed-starter-pots/stl/seed-starter-pots-pot.stl) | PETG | 50 | 15.9 |
| [五档配合试板](https://grab3d.com/3d-printing/tolerance-fit-gauge/) | [`fit`](https://grab3d.com/m/print/tolerance-fit-gauge/stl/tolerance-gauge.stl) | PLA | 33 | 19.8 |
| [配合测试钥匙](https://grab3d.com/3d-printing/tolerance-fit-gauge/) | [`key`](https://grab3d.com/m/print/tolerance-fit-gauge/stl/tolerance-tester.stl) | PLA | 8 | 3.2 |
| [跃尾鲸摆件](https://grab3d.com/3d-printing/low-poly-animal-sculptures/) | [`whale`](https://grab3d.com/m/print/low-poly-animal-sculptures/stl/low-poly-animal-sculptures-whale.stl) | PLA | 25 | 13.9 |
| [便携绕线板](https://grab3d.com/3d-printing/cable-clips/) | [`wind`](https://grab3d.com/m/print/cable-clips/stl/cable-winder-80mm.stl) | PETG | 7 | 4.1 |
| [双槽挤管器](https://grab3d.com/3d-printing/tube-squeezer/) | [`slide`](https://grab3d.com/m/print/tube-squeezer/stl/tube-squeezer-slider-10-16.stl) | PLA | 17 | 12.4 |
| [三分区存储卡座](https://grab3d.com/3d-printing/sd-card-holder/) | [`cards`](https://grab3d.com/m/print/sd-card-holder/stl/sd-card-holder.stl) | PLA | 48 | 31.3 |
| [存储卡槽试片](https://grab3d.com/3d-printing/sd-card-holder/) | [`slots`](https://grab3d.com/m/print/sd-card-holder/stl/sd-card-holder-fit-test.stl) | PLA | 8 | 3.8 |
| [叶形植物标签](https://grab3d.com/3d-printing/seed-starter-pots/) | [`leaf`](https://grab3d.com/m/print/seed-starter-pots/stl/seed-starter-pots-label-leaf.stl) | PETG | 6 | 4 |
| [六格零件盘](https://grab3d.com/3d-printing/board-game-organizer/) | [`tray`](https://grab3d.com/m/print/board-game-organizer/stl/organizer-resources-6-3x2.stl) | PLA | 68 | 62.9 |
| [六角骰盘](https://grab3d.com/3d-printing/dice-tray-collection/) | [`dice`](https://grab3d.com/m/print/dice-tray-collection/stl/dice-tray-hexagon.stl) | PLA | 139 | 121.4 |
| [窄槽试片](https://grab3d.com/3d-printing/tube-squeezer/) | [`gaps`](https://grab3d.com/m/print/tube-squeezer/stl/tube-squeezer-gap-gauge.stl) | PLA | 16 | 10.3 |
| [走线手机底座](https://grab3d.com/3d-printing/modular-desk-organizer/) | [`dock`](../public/workshop/dock.stl) | PLA | 94 | 97.6 |
| [拼图移片铲](https://grab3d.com/3d-printing/puzzle-sorting-trays/) | [`puzzle`](https://grab3d.com/m/print/puzzle-sorting-trays/stl/puzzle-lifter.stl) | PLA | 49 | 42.7 |

## 文件复核

在仓库根目录运行 `node --test tests/workshop-catalog.test.mjs tests/workshop-import.test.mjs`。测试按二进制 STL 顶点重算外廓尺寸与面数，检查底面位置、边的闭合与朝向、退化三角形和总体积，并用站内预览和导入逻辑核对文件。几何检查无法替代实际切片和试打。

原件摘要与封面摘要见[公开版导出清单](../scripts/export-public.mjs)。核对时可对 `public/workshop/编号.stl` 和下载的对应原件分别计算 SHA-256，再与清单比较。
