# 活动设备、H3C 接入与机主操作

上传、排队、交接、实际开打和清台是五个不同事件。网站不会因为切片成功就启动加热，也不会把队列计时器当成实机反馈。机主在现场检查机器，用拓竹官方软件发送，最后确认清台。客人不需要也不应持有拓竹账号、设备配对码或家庭网络权限。

## 多机型与唯一活动设备

每个服务实例一次只操作目录中的一台活动设备。网站的其他机型仅供比较。切换设备前请清空所有待打印和待清台任务。管理员交接单绑定任务的 printer_id，换机后不能用旧单。建议机主按设备分开保存申请与资料。自定义目录需在操作脚本和服务里使用同一份 PRINTROOM_CATALOG_FILE，交接前会校验两端机型。

- H3C 支持下文的本机 Studio 预估和 AMS 3H 传感器。只有机型编号 h3c、型号 H3C 和支持级别 h3c 同时一致才可使用其预设。
- manual 设备按当前型号生成人工交接单。机主可用 inspect 核对现场要求，在对应软件中手工导入并切片。open、slice 和 prepare 会拒绝这类交接单。默认不接入 H3C 的 Home Assistant 或 AMS 状态。若有机主授权的本地实时快照，需同时提供与活动目录一致的 printerId 和 model；只读取状态、进度和剩余时间，不套用 H3C 的料槽。
- display 仅供展示，不能交接。未连接时显示离线，不能据此认定打印机可用。

## 可选的本机命令

管理员可以在机主 Mac 的 PATH 中放置一个仅自己可执行的 `printroom-studio` 包装脚本，切到项目目录后设置服务使用的 `PRINTROOM_DATA`，按需设定 `PRINTROOM_CATALOG_FILE` 和 `PRINTROOM_STUDIO_APP`，再以 `exec node scripts/printer-studio.mjs "$@"` 转交参数。核对 `printroom-studio inspect` 能读到正确的交接单，再用 `VITE_PRINTROOM_STUDIO_LAUNCHER=1` 构建前端。机主看到的预切和排版命令将使用这个短名称。默认显示项目内命令。网页只提供复制，不读取本机路径、执行命令或发起打印。

## 在 Mac 上把模型交给 Bambu Studio

1. 按[拓竹中国 FAQ](https://bambulab.cn/zh-cn/h3c/faq)和随箱说明完成首次校准。安装[正式版 Bambu Studio](https://github.com/bambulab/BambuStudio/releases/latest)，在「设备」里按机上指引绑定或使用支持的局域网模式。H3C 支持见[2.9.1 发布说明](https://github.com/bambulab/BambuStudio/releases/tag/v02.09.01.70)。先用自带小件验证第一次完整打印和取件。
2. 确认当前没有其他人正在控制实机，热床空、板就位、无残料和故障。审核队首任务与材料，使用管理员的「交接」。如遥测已报忙或报错，交接会被拒绝。离线时只能由机主现场核实。系统仅落一张私有交接单，不向网页共享文件路径。
3. 在机主的 Mac、项目根目录下运行以下命令。数据目录须与服务一致，默认使用项目的 `.data`。请把交接编号替换为 inspect 显示的当次编号。该输出含私密任务要求，只在本机看。

```sh
export PRINTROOM_DATA="$HOME/.printroom-data"
node scripts/printer-studio.mjs inspect
node scripts/printer-studio.mjs slice 交接编号
```

4. `slice` 在本机离线切片，保存预估回执。接着选一种方式把几何交给桌面 Studio。
   - 需要沿用缩放和相对排版时，运行 `node scripts/printer-studio.mjs prepare 交接编号`。脚本重新预切，把每份导出的 STL 与各自的预切位置、尺寸、面数逐一核对。合并文件仅保存在本机数据目录的 `handoffs/交接编号.stl`，权限 0600，已有文件不覆盖。请在 Studio **按毫米导入 1 件，缩放保持 100%**。文件已包含所有份数和缩放，请勿再复制或放大。桌面端可能重新居中，仍应检查边界与间距。此操作不会写回回执。
   - 需要重新摆放、分件或换色时，`node scripts/printer-studio.mjs open 交接编号` 只请求打开原始 STL 或 OBJ。请按任务设置缩放与份数。3MF 和 STEP 只提示文件位置。3MF 在 Studio 内选择仅导入几何，勿执行外来切片。
5. **两个入口都需在桌面 Studio 手动设置工艺和材料**。逐项核对机型、喷嘴、板面、层高、墙圈、支撑、填充、颜色和实物料位。重新切片检查朝向、底面、逐层预览、耗时和用料。重新交接或调序后旧编号作废，旧的本地 STL 也不能再用于当前交接。
6. 机主确认后在 Studio 发送。等机器实际开打，再在队列确认开始，并填写 Studio 的估算分钟。队列「暂停」或「恢复」只记录现场结果，先通过实机或官方应用操作。失败时先停止实际任务、冷却和清理，安全取件并确认板已归位，再点「清台」。不要在网页状态滞后时重复发送。

### 离线预切支持范围

脚本从 Mac 上的 Bambu Studio 读取 H3C 原厂预设，展开继承与机器模板，通过[官方 CLI](https://github.com/bambulab/BambuStudio/wiki/Command-Line-Usage)传入单色材料、参考色值、喷嘴、层高、填充、墙圈、支撑、缩放和份数。打印板固定为纹理 PEI。支持 STL、OBJ 和 3MF，先按网站预览相同的单位和变换提取纯几何，再送入 Studio。不会导入原工程的工艺、换色、外部脚本或 G-code。

| 拓竹系列 | 线径 | 可预切喷嘴口径 | 预设标识 |
| --- | --- | --- | --- |
| PLA Basic | 1.75 mm | 0.2、0.4、0.6、0.8 mm | GFA00 |
| PLA Palette | 1.75 mm | 0.2、0.4、0.6、0.8 mm | GFA20 |
| PLA Matte | 1.75 mm | 0.2、0.4、0.6、0.8 mm | GFA01 |
| PETG HF | 1.75 mm | 0.2、0.4、0.6、0.8 mm | GFG02 |
| TPU 75A | 2.85 mm | 0.4、0.6、0.8 mm | GFU06 |

- 预设可用不代表家里有对应热端或耗材。TPU 75A 的 2.85 mm 指线径，预切要求 [TPU285 专用热端类型](https://github.com/bambulab/BambuStudio/blob/v02.09.02.65/src/libslic3r/PrintConfig.hpp#L383-L390)。实际打印前另查硬件、进料路径、干燥和装载状态，不能根据画面色值认定槽位。
- 以对应喷嘴的 Standard 工艺为基础。网页和本机预设共同允许的层高分别为 0.04–0.14、0.08–0.28、0.12–0.42、0.16–0.48 mm。首层高度沿用预设并单独回读。Studio 拒绝在 100% 填充下使用默认网格，此时采用[直线图案（Rectilinear，CLI 值 zig-zag）](https://github.com/bambulab/BambuStudio/blob/v02.09.02.65/src/libslic3r/PrintConfig.cpp#L2900-L2914)并检查回读，桌面端请同步选择。
- 最多 100 份，须在同一盘容纳，总面数不超过 200 万。保持原朝向，缩放后重新贴板。脚本交叉核对 Studio 输出的配置、切片报告和每份的尺寸、面数、底面。预设不匹配、结果不完整、跨盘或超限时跳过采用，改在桌面端手动切片。多色、多材料和其他预设也走桌面。
- 默认先找用户 Applications，再找系统 Applications，可用 `PRINTROOM_STUDIO_APP` 指定应用包绝对路径。离线预估在独立临时目录内运行，禁止网络、用户文件夹数据读取（应用包除外）和桌面交互，结束后清理。缺少 sandbox-exec 时不自动切换到非隔离运行。

在 Apple Silicon 与 [Studio 2.9.2.65](https://github.com/bambulab/BambuStudio/releases/tag/v02.09.02.65) 上，自制 10 mm 方块（PLA Basic、0.4 mm 喷嘴、100% 缩放、0.20 mm 层高、2 圈、15% 填充、免支撑）的 CLI 结果为 658 秒、0.694 g，并伴随 T65535 解析诊断。另测表内 19 组预设的双份方块，120% 缩放后每份 12 mm、底面 Z 为 0，合并后 24 个三角面。实测按几何核验，不证明实机已绑定、已接收或打印成功。无头模式不导出带机器指令的打印文件。

### 预切有结果，为什么还会提示 T65535

在 Bambu Studio 2.9.2.65 中，[H3C 的原厂结束模板](https://github.com/bambulab/BambuStudio/blob/v02.09.02.65/resources/profiles/BBL/machine/Bambu%20Lab%20H3C%200.4%20nozzle%20template%20machine_end_gcode.json)在退料到 AMS 的步骤包含 `T65535`。同版本[分析器的工具号检查](https://github.com/bambulab/BambuStudio/blob/v02.09.02.65/src/libslic3r/GCode/GCodeProcessor.cpp#L5519-L5540)将超过 254 且不在特殊列表内的编号报告为错误。按[估时复测方法](estimates.md)重跑的 51 组 PLA Basic 离线切片均出现这一诊断。

本站保留这条诊断供机主复查。先在桌面 Studio 对照机型、材料、板面、切片路径与完整提示，无法确认就跳过采用。不要依据估时改写机器结束指令或直接开打。这里仅说明上述版本、模板与测试结果，其他版本和诊断需要单独判断。

### Classic 墙路径报错时如何复核

Studio 2.9.2.65 即使返回成功，也可能在日志报告 `FillFloatingConcentric.cpp:487 detect_floating_line` 的路径裁剪错误。脚本会弃用该盘结果。仅在 PLA Basic 配 0.4 或 0.6 mm 喷嘴、Classic 墙生成器、诊断精确匹配、没有其他异常时，才用原厂 Arachne 墙生成器重新预切一次。已知的 T65535 提示仍会显示。每次预切使用独立沙盒，第二次需通过相同校验，且全部导出设置只能有 `wall_generator` 一项变化。浮壳、悬垂、窄区检测和竖壳厚度保障须保持开启。若出现其他错误、复切失败或结果不符，均不保存新回执。

看到回执中的 **Classic → Arachne** 警告时，请在桌面 Studio 同步选择 Arachne，再逐层核对墙线宽度、悬垂、薄壁和公差。原任务的墙圈、尺寸及其他申请参数不变。回执字段 `applied.retriedWith` 为 `arachne`，并保留诊断提示。核对不通过就跳过采用。

下列复验使用本页测试命令与自带工坊模型。H3C、白色 PLA Basic、0.4 mm 喷嘴、0.20 mm 层高、2 圈墙、15% 填充、无支撑、1 件、100% 缩放。三件原始网格都未发现零长度边、未配对边或重复方向边，仍须检查实际可打印性。

| 模型 | 首次预切 | Arachne 预估用时 | 预估用料 |
| --- | --- | --- | --- |
| bin · Gridfinity 标签盒 | 路径裁剪报错 | 3194 秒 | 36.988 g |
| cards · 三分区存储卡座 | 路径裁剪报错 | 3119 秒 | 30.189 g |
| dock · 走线手机底座 | 路径裁剪报错 | 6000 秒 | 97.347 g |

另测 flute 在 0.28 mm 层高时，Studio 报告墙线方向反转（`SkeletalTrapezoidation.cpp:1970`）。该情况会拒收，需在桌面检查路径。

### 在队列里采用预估

先让新版服务初始化同一个数据目录。运行上面的 `slice` 后，脚本会将预估秒数、向上取整的分钟数、克重和固定诊断提示写回本机数据库。回执只保留核对所需的编号、摘要、时间和已回读的参数，不复制备注、模型、路径或原始日志。它仅对应这一次交接。

1. 机主在队首页面打开任务详情，找到「Studio 预切」并点击「刷新回执」。展开「核对任务与切片参数」，比较任务、CLI 回读与桌面切片。核对最大单卷余量，避免把多卷总量当成单卷可用量。旧版回执缺少参数回读，须另行核实。若出现 T65535 或其他诊断，先在桌面 Studio 核对切片，无法确认时跳过采用。
2. 在实际发送前勾选核对项，再点「采用预估」。队列会更新预计分钟数。要测算费用可点击「填入成本试算」。这两步都不会记实耗、扣库存、收费或开打。
3. 采用前重新运行预切会生成新版本，旧版本不能确认。已采用的回执不能覆盖。如需重算，请重新交接并使用新编号。任务调序、模型或设置变化时，刷新队列并重新核对。

仅管理员可用 `GET /api/admin/studio/:jobId` 查看当前回执。采用时向同一路径提交 `POST`，只传 `handoffId`、`version` 和 `confirmed: true`。服务会复核队首状态、交接编号、机型、任务设置和原始模型文件摘要，新版回执还会核对当前库存系列、色值及线径。冲突时返回 409，不允许网页直接上传预估数据。

在装有 Studio 的 Mac 上可用独立临时数据目录复验立方体与回执流程，测试自行创建任务和模型，不需要实机。

```sh
PRINTROOM_TEST_H3C_APP="$HOME/Applications/BambuStudio.app" node --test tests/printer.test.mjs tests/studio-settings.test.mjs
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
