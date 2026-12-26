# Printroom CLI 与本地 Agent

**从 GitHub Releases 下载。** 在本项目公开仓库的同一个版本下，把 `printroom.tgz`、`printroom-mcp.tgz`、`printroom-skill.zip` 和 `SHA256SUMS` 下载到同一空白临时目录，保留原文件名。进入该目录运行以下命令，核对三个包均显示 `OK` 后再安装或解压。校验失败时先检查版本和文件是否完整。

```sh
shasum -a 256 -c SHA256SUMS
```

**安装 CLI。** 在可信设备安装 Node.js 22.18 或更高版本。在网站用邀请码注册账号。若未从 GitHub 下载，也可登录后下载 `/api/downloads/printroom.tgz`。站点样例为占位域名，请替换成实际地址。

```sh
npm install -g ./printroom.tgz
printroom --version
printroom login 用户名 --site https://print.example.org
printroom whoami --json
printroom skill install codex
printroom skill install claude
```

只需安装你使用的 Agent 对应的 Skill。Codex 放在 `~/.agents/skills/printroom`，Claude Code 放在 `~/.claude/skills/printroom`。新开会话后可请求「用 printroom 看现在还有什么蓝色可选，估计要等多久」。已有不同版本不会被覆盖。也可直接下载 `/api/downloads/printroom-skill.zip` 里的 Skill 供其他 Agent 读取。

## 登录与多站点

密码在终端隐藏输入。自动化可从可信的密码管理器通过管道传给 `printroom login 用户名 --password-stdin`，只读取首行。不要把密码拼入命令、脚本、聊天、日志或 URL。CLI 会话由服务器签发，最长 30 天。首次选站需明确提供可信的站点根地址。每个站点保存一个当前用户会话，优先使用显式 `--site`，再看 `PRINTROOM_SITE`，最后使用最近登录的站点。

会话文件在 `$XDG_CONFIG_HOME/printroom`，未设置时为 `~/.config/printroom`，按协议、主机、端口分别保存。文件含有效会话，不上传、打印、备份或交给 Agent。Unix 目录 0700、文件 0600，Windows 需个人目录权限。不要在共用系统账号使用。切换用户前先运行 `printroom logout` 注销该站点的当前会话。若注销时站点不可达，重连后再注销。

## 在工坊找模型

先用站内目录找一件能装下钥匙的随手盘。第一组命令只读，点返回的 `preview` 可在本站查看。

```sh
printroom workshop 随手盘 --source local --max-edge 130 --json
printroom import duo --json
printroom workshop 手机架 --source makerworld --json
```

`--source` 省略时同时查站内模型与 MakerWorld 精选目录。关键词最多 80 字，`--max-edge` 按原始模型最长边筛选，单位 mm，未知尺寸不参与。MakerWorld 原作链接只供核对，`sourceModelId` 和 `profileId` 属于原站。请在原站核对作者许可、机型、配置与分板，下载获准分享的源模型后自行上传。本站不会代登录或按链接下载。

确认选择了 `importable: true` 的站内模型，核对尺寸、用途和许可后，再执行第二组。

```sh
printroom import duo --confirm --json
printroom models 随手盘 --json
```

导入只写本人模型库，不会排队。文件已存在时可复用原编号。使用返回的 `nextModelId` 继续预检，别把工坊编号 `duo` 当个人模型 ID。`models` 可按文件名、编号、来源或尺寸搜索，例如 `printroom models 128x76x19`。同名时核对编号及尺寸。

## 从模型到任务

```sh
printroom catalog --json
printroom status --json
printroom slots --json
printroom filaments PLA --json
printroom assets --json
printroom assets "PLA Basic 白" --grams 350 --json
printroom assets "蓝色 PLA Basic" --grams 37 --json
printroom assets "黑色，不要 TPU、PETG" --json
printroom filaments "TPU 七五 A 两点八五毫米" --json
printroom wait --json
printroom upload ./part.stl --json
printroom models --json
```

`filaments [关键词]` 搜索材料、用途和注意事项，省略关键词查看全部参考。参考项不代表站点有货，入队请选 `assets` 返回的材料 ID。`wait` 和 `queue` 显示连接状态及前方工作量。离线时等待 0 分钟只表示无已知前序工作量。`available` 表示设备在线空闲且没有前序任务，`startPendingConfirmation` 提醒新任务仍待机主确认。

`assets` 返回的 `available` 表示允许选用。多个条件用空格分隔。搜「黑色，不要 TPU、PETG」时，两个系列都会排除。中文逗号可以重新指定条件，如「排除 PLA，TPU 七五 A」。参考和库存按实际线径筛选，警告中提到的其他线径不会命中。`grams` 是该款账面总量，`verifiedG` 已验收，`pendingG` 待验收，`maxVerifiedRollG` 是最大已验收单卷余量，单位均为 g。加 `--grams 350` 后看 `singleRollEnough`。两卷各剩 200 g 时为 false，没有分卷数据且总量够时为 null。即使为 true 也请核实装盘、干燥、前序任务用量和实际槽位。库存不会被预览或排队预留。设备上报的 `liveSlots` 与手记 `manualSlots` 分开，`reportedG` 仅是设备估计。

支持 STL、OBJ、3MF，上传上限 80 MiB，服务器还会检查模型结构与资源用量。下列 MODEL_ID、MATERIAL_ID 替换为上传响应和库存列表中的 ID，PRINTER_ID 替换为 catalog 返回的 activeId。默认仅处理当前账号有权访问的模型。

```sh
printroom preview MODEL_ID --title 线夹 --materials MATERIAL_ID --copies 2 --printer PRINTER_ID --private --json
printroom submit MODEL_ID --title 线夹 --materials MATERIAL_ID --copies 2 --printer PRINTER_ID --private --json
printroom queue --mine --json
printroom job JOB_ID --json
printroom notifications --json
printroom cancel JOB_ID --json
```

`preview` 读取当前模型、材料、队列和打印机，按当前机型检查料槽数量和线径、喷嘴与单件六种轴向的成型空间。斜放、多件排版和实际设备避让仍需切片核对。它不会切片或入队。`submit` 再次检查活动机型和材料后提交，省略 `--private` 将公开任务。可选 `--shipping` 记录寄送意向，不收集地址。估时受现场取件清台和实际切片影响。旧站点缺少机型目录时，请联系机主升级。提交可指定唯一的 `--request-id`（1–100 位字母、数字、连字符和下划线）。请求中断先查队列，如需重试，同一次提交复用原编号和参数，下一次新任务换编号。私密任务仅对其他普通成员隐藏详情，管理员仍需处理模型。

提交前核对 `visibility`、缩放后单件 `dimensionsMm`、分色库存 `stock` 和 `warnings`。待验收、补充装、设备离线和部分材料组合会提示复核。CLI 默认对站内成员公开，MCP 的 `preview_job` 默认私密。两者默认自取。

| 参数                   | 默认         | 单位或限制                                              |
| ---------------------- | ------------ | ------------------------------------------------------- |
| `--materials`          | 必填         | 材料 ID 以逗号分隔，按活动机型的 slotDiameters 逐个匹配 |
| `--printer`            | 当前活动机型 | 指定机型 ID 可防止误投，不会切换站点设备                |
| `--layer`              | 通常 0.2     | mm，0.04–0.48，不能超过喷嘴的 80%                       |
| `--nozzle`             | 优先 0.4     | mm，按 active.nozzles 选择，未配置 0.4 时用首个可用值   |
| `--scale`              | 100          | 百分值，1–1000                                          |
| `--infill`             | 15           | 百分值，0–100                                           |
| `--copies` / `--walls` | 1 / 2        | 份数 1–100，墙层数 1–20                                 |
| `--supports`           | 关闭         | 添加该开关启用                                          |
| `--minutes`            | 服务端估计   | 有切片预估时填整数分钟，1–43200                         |
| `--notes`              | 空           | 2000 字以内，避免敏感数据                               |

## 暂缓与交付

`printroom wait --json` 分开展示本人的排队任务（`own`）、暂缓任务（`held`）和交付进度（`deliveries`）。等待时间 `waitMin` 与预览打印时长 `durationMin` 分开记录，[预览依据](estimates.md)在 `durationBasis` 中标为 `mesh`（网格）、`bounds`（外形）、`placeholder`（占位）或 `user`（填写值）。实际耗时应以切片、换料与清台情况为准。`printroom job JOB_ID --json` 从本人队列和最近历史中查找一条记录。CLI 默认仅展示其他人的排位、打印状态与时间等摘要。撤单仅限本人，机主管理其他任务应使用网站。

用 `printroom job JOB_ID --watch 600 --json` 等待状态、排位、暂缓原因或交付状态之一变化。每 15 秒检查一次，最长 1–86400 秒，期满前再查一次。变化后返回 `changed: true`，无变化时返回 `timedOut: true`。网络请求耗时另计。可中断命令，不影响队列。

| 字段                               | 含义                                                                         |
| ---------------------------------- | ---------------------------------------------------------------------------- |
| `status=held`                      | 任务暂缓，`holdReason` 提示原因。此时没有排位，恢复后重新排队                |
| `deliveryStatus=awaiting_pickup`   | 等待自取                                                                     |
| `deliveryStatus=awaiting_shipping` | 等待寄出                                                                     |
| `deliveryStatus=delivered`         | 机主已确认自取完成或寄出，`deliveredAt` 记录确认时间。寄出后仍需另查物流签收 |

## 本人任务统计

`printroom metrics --json` 只读查询本人任务。加任务 ID 查看单件，管理员可显式用 `printroom metrics JOB_ID --rates --json` 比较当前费率和实际记账时的费率。默认省略费率、标题、备注与其他成员记录。

`durationMin` 是计划时长，`waitMin`、`printMin`、`pauseMin`、`clearMin` 是各阶段累计分钟。成员只能看到站点允许分享的本人预估金额。管理员还可查本人实际用料、耗电、工时与金额。金额单位为元，`partial` 表示有费用缺项，`null` 表示未知或未分享。

## 模型助手与下载

```sh
printroom providers --json
printroom chat "请建议一组适合卡扣原型的参数" --model MODEL_ID --provider local --json
printroom chat --interactive --model MODEL_ID
printroom download MODEL_ID --out ./part-copy.stl
```

按站点实际支持情况选 local、codex 或 claude。使用外部模型前确认信息可发送。下载必须显式指定新文件路径，已存在文件会保留。未经授权不要执行第三方模型夹带的程序。

CLI 默认在站内用本地规则。明确选择 codex 时会查询并固定该次连接方式。要限定为机主已启用的本机 CLI，可用 `--provider codex --codex-mode cli`，只准 API 则用 `--codex-mode api`。两者都可能联网。连接方式不符合时不会发送这个问题。按实际回复的 `provider`、`codexMode` 与 `localReason` 判断处理路径。

**连续调整。** 输入 `chat --interactive` 后每行发送一句。可以先“做一个 40×18×2 mm 的标签，孔径 4 mm”，再“缩放到 80%”，最后“改成蓝色，打印两份”。支持几何修改时会保存新模型，原稿保留。核对新模型 ID、参数和材料，单独运行 preview 与 submit。使用 `/new` 清空上下文及选中模型，`/exit` 退出。草稿文件仍保留在网站模型库。

会话在进程内保存最近四轮文字、当前模型 ID 和建议参数。更换模型或提供方应新开会话。登录发生切换时，正在进行的命令拒绝把后续请求提交到新用户。选择外部提供方时先确认愿意分享同一助手的部分历史和模型摘要。网站强制转到本地处理的费用等问题不会由 CLI 续发给在线助手。用管道或加 `--json` 时每条回答输出一行 JSON，`currentModelId` 表示接下来选择的模型。

**站内通知。** `notifications` 查最近 100 条，`notifications --unread` 只看其中未读消息。用 `notifications --read-id 42` 按通知编号标为已读，`notifications --read` 会标记本账号的全部通知。核实要提交的动作后再运行。

## 打包与返回值

在仓库运行 `cd cli && npm pack` 生成 `printroom-cli-0.3.2.tgz`，内含配套 Skill。部署构建会改名为 `printroom.tgz`。安装不需要额外运行时 npm 包。项目根目录可用 `node --test tests/cli.test.mjs` 验收。

默认输出缩进 JSON。加 `--json` 后成功结果是 stdout 单行 JSON，失败输出 stderr 单行 JSON，退出码 1。打印参数、文件名和对话内容在本地进程参数中可见，避免输入密码或地址等敏感信息。

## 许可

CLI 与配套 Skill 按 MIT 许可提供。Copyright © 2026 Printroom contributors。
