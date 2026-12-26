# 公开机型目录

登录前和登录后使用同一个 `GET /api/catalog`。不提供配置时只有 H3C。每个站点同时只有一个接收任务的活动机型，其他机型用于展示。点击展示中的另一台设备不会改变实际队列和打印目标。若需多台机器并行运行，可为每台机器部署独立站点和数据目录。

## 查看设备外观

登录页可切换已公开的机型。工作台始终展示当前接单机型。站点默认只列 H3C，增加其他机型请按下文配置。16 个内置型号均提供本站绘制的外观示意、静态图和旋转模型。自定义设备使用通用静态图。屏幕、头位、背板、供料系统和配色都经过简化，不能用来确认实机的配件、接口、尺寸或上盘情况。

- 横向拖动或点旋转按钮查看侧面。焦点在旋转按钮上时，可按左右方向键转动，按 Home 键恢复初始角度。也可以双击机身复位。
- 全屏时点放大、缩小或按 `+`、`-`，可放大到 250%。放大后点手掌切换平移和旋转，点百分比或按 `0` 同时恢复缩放与视角。按 Esc 退出。
- 首屏只取当前示意图。首次旋转时按需加载三维资源。登录后，H3C 上报可用颜色时也会加载模型，灰色代表未识别的料位。仅展示的机型不读取上盘数据。
- 网络中断、资源超时或 WebGL 不可用时仍可放大已有静态图。恢复后点 `2D` 重试，无需刷新登录表单。减少动态效果设置会关闭旋转按钮动画和图像淡入，仍可手动操作。

## 首次配置

选择一个公开配置文件，例如在服务外创建 `catalog.json`，将 `PRINTROOM_CATALOG_FILE` 设为其绝对路径。运行 Studio 交接工具时也应指定同一份配置。只用内置机型时可以直接填 ID。

```json
{
  "activeId": "p2s",
  "models": [
    { "id": "p2s", "slotDiameters": [1.75, 1.75, 1.75, 1.75], "nozzles": [0.4] },
    "h3c",
    "a1-mini",
    { "id": "example", "brand": "Example", "model": "FDM 220", "volume": [220, 220, 250] }
  ]
}
```

上述站点只有 P2S 可接单。示例假设机主确认有四个普通料位和 0.4 mm 喷嘴。若只有一个外置料架，写成 `"p2s"` 即可使用单槽默认值。若只想展示自有机型，仅将该项放入 models 中，并设置活动 ID。

- 所有配置项均用于公开展示，切勿填入个人信息、序列号、内部称呼、位置或认证信息。程序只解析明确列出的字段。文件限 64 KiB，条目限 32 个，不接受重复 ID、冲突的内置名称或在目录外的活动机型。配置有误时启动会停止，请核查再启动。
- 自定义 ID 使用小写英文字母开头，之后可用小写字母、数字和短横线，合计最多 32 个字符。brand 和 model 各限 32 个字符。volume 是 X、Y、Z 三个正数，单位毫米。自定义设备默认使用一个 1.75 mm 料位和 0.4 mm 喷嘴，按手动流程工作。
- slotDiameters 依次描述机主实际开放的料位线径，可配置 1–16 个 1.75 或 2.85 mm 料位。H3C 保留原厂九槽和 8 号柔性线材直入位，不能覆盖。其余内置设备均从一个 1.75 mm 料位起步。此设置不代表设备自动识别材料、获得额外进料能力或能混打各种线径。
- nozzles 为允许申请的喷嘴直径列表，可从 0.2、0.4、0.6、0.8 mm 中选择。内置机型默认列出切片软件提供的四种规格。建议机主按实际持有的喷嘴缩减。上机前由操作人核对材料和热端。
- 启动时读取配置。变更前请处理完当前队列、暂缓任务和清台，再备份数据、重新启动。更换机型不会将历史订单迁到另一台设备。登录前只读展示资料，设备连接、上盘、队列和库存仍需登录。
- 响应中的 activeId 对应 models 中唯一的 active 项。`support` 为 `h3c` 时可配置[设备状态和切片交接](printer.md)，仍需单独完成配对。`manual` 表示人工处理，机主自行切片、送打和核对打印结果。`display` 只用于展示。外观是示意，不能作为配件兼容凭据。

## 16 个内置型号

尺寸参考公开规格，型号和可选喷嘴与 [Bambu Studio 2.9.2.65](https://github.com/bambulab/BambuStudio/releases/tag/v02.09.02.65) 的 BBL 机型预设交叉核对。旧机型也可登记，收录并不表示仍在售。尺寸检查按模型当前摆放的轴对齐边界进行。裙边、支撑、夹具、切料避让区和机头行程都会改变可用范围，机主应在准确的机型预设下重新切片。

| ID | 机型与依据 | X × Y × Z，mm | 适用范围 |
|---|---|---|---|
| h3c | [H3C](https://bambulab.cn/zh-cn/h3c/specs) | 330 × 320 × 325 | 默认配置见[出厂打印头说明](https://bambulab.cn/zh-cn/h3c/faq) |
| p3c | [P3C](https://bambulab.cn/zh-cn/p3c/specs) | 256 × 256 × 260 | 料位按实际套装登记 |
| p2s | [P2S](https://bambulab.cn/zh-cn/p2s/specs) | 256 × 256 × 256 | 按实际供料方式登记 |
| a2l | [A2L](https://bambulab.cn/zh-cn/a2l/specs) | 330 × 320 × 325 | 核对热床运动空间 |
| a1 | [A1](https://cdn1.bambulab.com/documentation/quick-start-a75adcb1d5d5e/Quick%20Start%20Guide%20for%20A1.pdf#page=22) | 256 × 256 × 256 | 料架或 AMS lite 配置按实物 |
| a1-mini | [A1 mini](https://cdn1.bambulab.com/documentation/Quick%20Start%20Guide%20for%20A1%20mini%20Combo.pdf#page=22) | 180 × 180 × 180 | 小型热床 |
| h2c | [H2C](https://bambulab.cn/zh-cn/h2c/specs) | 325 × 320 × 320 | 取左头。右头 305 × 320 × 325，双头交集 300 × 320 × 320 |
| h2d | [H2D](https://cdn1.bambulab.com/documentation/h2d/en/H2D_Laser_Full_Combo_20250305.pdf#page=34) | 325 × 320 × 325 | 单头，双头交集 300 × 320 × 325 |
| h2d-pro | [H2D Pro 产品规格转载](https://www.brule.co.jp/learn/wp-content/uploads/2025/10/Bambu-Lab-H2D-Pro-Tech-Spec.pdf#page=1) | 325 × 320 × 325 | 单头，双头交集 300 × 320 × 325 |
| h2s | [H2S](https://blog.bambulab.com/h2s-the-ultimate-single-nozzle-3d-printer-now-bigger-than-ever/) | 340 × 320 × 340 | 单头 |
| x2d | [X2D](https://bambulab.cn/zh-cn/x2d/specs) | 256 × 256 × 260 | 主热端，双头交集 235.5 × 256 × 256 |
| p1p / p1s | [P1P](https://public-cdn.bambulab.com/store/bambulab-P1P-tech-specs.pdf) · [P1S](https://cdn1.bambulab.com/documentation/quick-start-2024-01-17/Quick-Start-P1S_en.pdf#page=13) | 256 × 256 × 256 | 核对切料避让和可用高度 |
| x1 / x1c / x1e | [X1 和 X1 Carbon](https://cdn1.bambulab.com/documentation/Quick%20Start%20Guide%20for%20X1%20Combo%26X1-Carbon%20Combo-v1.pdf#page=17) · [X1E](https://cdn1.bambulab.com/x1e/spec/X1E%20Spec%28EN%29.pdf) | 256 × 256 × 256 | 核对切料避让和可用高度 |

双头并集是两个喷嘴各自能触及区域的总和。若同一件模型需要两种喷嘴覆盖相同位置，请先核对交集范围。本站通用表单按表内单头尺寸初筛，不能代替双头切片验证。


## 重建设备插图

日常构建直接使用随包的 WebP 与 GLB。H3C 单独由 [h3c-studio.py](../scripts/h3c-studio.py) 生成。其他 15 个型号复用同一组材质和几何函数，以 [printer-gallery.py](../scripts/printer-gallery.py) 生成。GLB 保留原图相机、合并相同材质，通过 [gltfpack](https://meshoptimizer.org/gltf/) 进行 16 位位置量化。Three.js 直接解析，无需下载额外解码器。每份新增模型限制在 512 KiB 内。

修改插图后，使用 Blender 5.3.1 和 gltfpack 1.3.0 重新生成并检查。后两条 Blender 命令可在末尾指定型号，如 `p3c h2d-pro`。不指定则重建该组所有文件。运行前请确认输出目录没有未保存的修改。

```sh
blender -b --factory-startup -t 3 --python-exit-code 1 -P scripts/h3c-studio.py
blender -b --factory-startup -t 3 --python-exit-code 1 -P scripts/printer-gallery.py --
npm exec --yes --ignore-scripts --package=gltfpack@1.3.0 -- blender -b --factory-startup -t 3 --python-exit-code 1 -P scripts/printer-gallery.py -- --glb
node --test tests/catalog.test.mjs
```

在宽屏和窄屏上分别检查静态图、旋转、复位和全屏放大，确认各个视角都能看清设备。公开导出前需单独复核变更文件和版权，并同步已确认的资源摘要。
