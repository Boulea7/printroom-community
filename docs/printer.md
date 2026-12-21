# 活动设备、H3C 接入与机主操作

上传、排队、交接、实际开打和清台是五个不同事件。网站不会因为切片成功就启动加热，也不会把队列计时器当成实机反馈。机主在现场检查机器，用拓竹官方软件发送，最后确认清台。客人不需要也不应持有拓竹账号、设备配对码或家庭网络权限。

## 多机型与唯一活动设备

每个服务实例一次只操作目录中的一台活动设备。网站的其他机型仅供比较。切换设备前请清空所有待打印和待清台任务。管理员交接单绑定任务的 printer_id，换机后不能用旧单。建议机主按设备分开保存申请与资料。自定义目录需在操作脚本和服务里使用同一份 PRINTROOM_CATALOG_FILE，交接前会校验两端机型。

- H3C 支持下文的本机 Studio 预估和 AMS 3H 传感器。只有机型编号 h3c、型号 H3C 和支持级别 h3c 同时一致才可使用其预设。
- manual 设备按当前型号生成人工交接单。机主可用 inspect 核对现场要求，在对应软件中手工导入并切片。open 和 slice 会拒绝这类交接单。默认不接入 H3C 的 Home Assistant 或 AMS 状态。若有机主授权的本地实时快照，需同时提供与活动目录一致的 printerId 和 model；只读取状态、进度和剩余时间，不套用 H3C 的料槽。
- display 仅供展示，不能交接。未连接时显示离线，不能据此认定打印机可用。

## 在 Mac 上把模型交给 Bambu Studio

1. 按[拓竹中国 FAQ](https://bambulab.cn/zh-cn/h3c/faq)和随箱说明完成首次校准。安装[正式版 Bambu Studio](https://github.com/bambulab/BambuStudio/releases/latest)，在「设备」里按机上指引绑定或使用支持的局域网模式。H3C 支持见[2.9.1 发布说明](https://github.com/bambulab/BambuStudio/releases/tag/v02.09.01.70)。先用自带小件验证第一次完整打印和取件。
2. 确认当前没有其他人正在控制实机，热床空、板就位、无残料和故障。审核队首任务与材料，使用管理员的「交接」。如遥测已报忙或报错，交接会被拒绝。离线时只能由机主现场核实。系统仅落一张私有交接单，不向网页共享文件路径。
3. 在机主的 Mac、项目根目录下运行以下命令。数据目录须与服务一致，默认使用项目的 `.data`。请把交接编号替换为 inspect 显示的当次编号。该输出含私密任务要求，只在本机看。

```sh
export PRINTROOM_DATA="$HOME/.printroom-data"
node scripts/printer-studio.mjs inspect
node scripts/printer-studio.mjs slice 交接编号
node scripts/printer-studio.mjs open 交接编号
```

4. `slice` 为可选的本地预估。`open` 只请求桌面 Studio 打开 STL 或 OBJ 几何，**不会自动导入网页参数**。多色、多个副本、软料和特殊模型直接按交接单在 Studio 操作。3MF 只提示位置，手动选择仅导入几何，禁止直接执行外来切片。核对朝向、缩放百分比、数量、喷嘴、层高、墙圈、支撑、填充、板面、各部件颜色和实物槽位。看逐层预览、边界、耗材总重和耗时。重新交接或调序后旧编号作废。
5. 机主确认后在 Studio 发送。等机器已实际开打，再在队列确认开始，并填写 Studio 的估算分钟。队列「暂停」或「恢复」只记录现场结果，先通过实机或官方应用操作。失败也要先停止实际任务、冷却和清理，安全取件并确认板已归位，再点「清台」。不要在网页状态滞后时重复发送。

### 预估支持范围

脚本读取本机 Studio 的 H3C 预设，展开继承与机器模板，调用[官方 CLI](https://github.com/bambulab/BambuStudio/wiki/Command-Line-Usage)。仅支持 macOS、单份单色 STL、原厂 0.4 mm 喷嘴、纹理 PEI 和 1.75 mm PLA Basic。使用标准 0.20 mm 工艺为基准，再传递申请的层高、填充比例、墙圈、支撑及缩放。它不自动识别摆放方向。材料与 Studio 的实际摆放、温度和上盘状态仍需人工检查。

默认先找用户 Applications，再找系统 Applications，可指定 `PRINTROOM_STUDIO_APP` 为应用包绝对路径。离线预估在单独临时目录中运行，禁止网络、用户文件夹数据读取（应用包除外）和桌面交互，临时目录用完清理。若环境不支持 sandbox-exec、预设不匹配或命令失败，直接走本机 Studio。

在 Apple Silicon、Studio 2.9.2.65 下，用自制 10 mm 立方体（12 个三角面，100% 缩放，0.20 mm 层高，2 圈，15% 填充，免支撑）验证了 CLI 模型检查、配置导出与离线预估。该样件返回约 658 秒、0.694 g，同时产生 T65535 解析诊断，不能据此确认实体打印。3MF 缩略图生成需要图形环境，因此无头脚本只读切片统计，不导出可执行打印文件。以上不代表实机已绑定、已接收或成功打印。

### 在队列里采用预估

先让新版服务初始化同一个数据目录。运行上面的 `slice` 后，脚本会将预估秒数、向上取整的分钟数、克重和固定诊断提示写回本机数据库。回执只保留核对所需的编号、摘要和时间等字段，不复制备注、模型、路径或原始日志。它仅对应这一次交接。

1. 机主在队首页面打开任务详情，找到「Studio 预切」并点击「刷新回执」。比较桌面切片与回执中的层高、喷嘴、时间和重量。若出现 T65535 或其他诊断，先在桌面 Studio 核对切片，无法确认时跳过采用。
2. 在实际发送前勾选核对项，再点击显示新旧用时的按钮。队列会更新预计分钟数。要测算费用可点击「填入成本试算」。这两步都不会记实耗、扣库存、收费或开打。
3. 采用前重新运行预切会生成新版本，旧版本不能确认。已采用的回执不能覆盖。如需重算，请重新交接并使用新编号。任务调序、模型或设置变化时，刷新队列并重新核对。

仅管理员可用 `GET /api/admin/studio/:jobId` 查看当前回执。采用时向同一路径提交 `POST`，只传 `handoffId`、`version` 和 `confirmed: true`。服务会复核队首状态、交接编号、机型、任务设置及 STL 文件摘要。冲突时返回 409，不允许网页直接上传预估数据。

在装有 Studio 的 Mac 上可用独立临时数据目录复验立方体与回执流程，测试自行创建任务和模型，不需要实机。

```sh
PRINTROOM_TEST_H3C_APP="$HOME/Applications/BambuStudio.app" node --test tests/printer.test.mjs
```

## 接入实际状态

默认没有设备数据，网站显示离线。下列来源选一个，修改服务环境变量后在维护窗口重新加载。配置和快照保存在仓库外，普通文件、运行服务的同用户所有、权限 0600、最大 32 KiB。使用 UTC 时间。只公开打印状态、进度、预计剩余分钟及受限的槽位摘要。不返回任务名、序列号、设备地址、原始报错、摄像头与家庭自动化配置。

### 已有授权的状态提供方

将 `PRINTROOM_PRINTER_FILE` 设为绝对路径。如有自定义目录，请为此脚本和服务提供相同的 `PRINTROOM_CATALOG_FILE`。由受信任的本地适配器在实际采样时输出以下格式，经标准输入传给 `node scripts/printer-snapshot.mjs` 原子写入。样例故意使用过期时间，不能拿它模拟在线。脚本不会自己续写时间戳。

```json
{
  "model": "H3C",
  "connected": true,
  "state": "printing",
  "updatedAt": "2000-01-01T00:00:00.000Z",
  "progress": 25,
  "remainingMin": 60,
  "slots": [{"slot":1,"material":"PLA Basic","hex":"#000000","grams":680}]
}
```

`state` 支持 idle、printing、paused、error。断线发送 connected=false 或停止写入。超过 90 秒、未来超过 5 秒、格式不合规或文件不可用即离线。槽号为 1–9，优先传共享库存中的 materialId，否则按系列和色值精确匹配，不按近似色猜卷。8 号出厂为 2.85 mm 软料专用，换过头需先调整库存映射规则。槽位 grams 是独立的设备读值，不直接修改私人账本。

### 已配对的 Home Assistant

[ha-bambulab 支持列表](https://github.com/greghesp/ha-bambulab/blob/main/docs/index.mdx)列有 H3C 和 AMS 3H。这是社区集成，需机主先在自己的 Home Assistant 中配对并确认[传感器](https://github.com/greghesp/ha-bambulab/blob/main/docs/entities.mdx)可读。Printroom 只使用 [HA REST](https://developers.home-assistant.io/docs/api/rest/) 的指定状态 GET 接口，不发控制命令。

把 `PRINTROOM_HA_FILE` 指向私有配置文件。顶层 url 为 HTTPS 根地址（同机可用 http://127.0.0.1:8123），token 由机主在本机安全配置，尽量使用权限受限的专用账户。不要在聊天、仓库、命令行或浏览器前端填写该值。配置中另一个字段 entities 结构如下，实体 ID 需在本机核实替换。

```json
{
  "status":"sensor.h3c_print_status",
  "progress":"sensor.h3c_print_progress",
  "remaining":"sensor.h3c_remaining_time",
  "heartbeat":"binary_sensor.h3c_online",
  "slots":["sensor.ams_3h_tray_1",null,"sensor.ams_3h_tray_3"]
}
```

只有 status 必填。每 20 秒轮询，可选 heartbeat 须实际持续上报且状态为 on。未设置时以 status 的 last_reported 或 last_updated 判新鲜度。若 HA 仅在状态变化时更新且没有持续心跳，长任务会保守显示离线。剩余时间按实体单位 s、min、h 换算，未知留空。槽位数组依实际顺序排列，缺项留 null，避免错位。状态丢失时在官方应用核对。

登录用户 GET /api/printer，管理员可 POST /api/admin/printer/refresh 主动刷新。打印机本体、HA、MQTT、摄像头及 Studio 服务无需暴露公网。[厂商关于 Connect 和第三方授权的说明](https://blog.bambulab.com/updates-and-third-party-integration-with-bambu-connect/)涉及多个机型，不能据此认定 H3C 支持特定远程控制命令。本项目未接入无人值守控制通道。
