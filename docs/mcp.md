# Printroom MCP

把自己的 Printroom 登录态提供给桌面 Agent，通过标准输入输出传输 JSON-RPC。需要 Node.js 22.18+。安装前先确认站点可信，尽量使用普通成员账号。

## 安装

在已登录网站的设置中下载 CLI 和 MCP 包。在终端替换示例域名与用户名后执行以下命令，密码在交互提示中输入。不要把密码、登录令牌或验证码粘到聊天中。

```sh
npm install -g ./printroom.tgz ./printroom-mcp.tgz
printroom login 我的用户名 --site https://print.example.org
codex mcp add printroom -- printroom-mcp --site https://print.example.org
claude mcp add --transport stdio printroom -- printroom-mcp --site https://print.example.org
```

最后两行按实际使用的客户端选择。也可手动配置 stdio，命令为 `printroom-mcp`，参数数组为 `["--site", "https://print.example.org"]`。若桌面应用找不到命令，使用 `command -v printroom-mcp` 返回的绝对路径。重启客户端后用 `codex mcp list` 或 Claude 的 `/mcp` 检查。

- 建议固定 `--site`。省略时沿用 CLI 的 PRINTROOM_SITE 或当前站点。站点在启动时确定，变更后重启 MCP。凭据从 CLI 的本地用户目录读取，登录过期时在终端重新登录。只接受 HTTPS，回环地址可用 HTTP。
- 仅查看或试算时追加 `--read-only`。默认不开放本地文件。上传需要另加 `--workspace /绝对路径/专用模型目录`，只允许目录顶层、单链接、普通 STL / OBJ / 3MF 文件，每个最多 80 MiB。将确实要共享的模型放进独立目录，不要使用主目录。
- 请勿在同一进程里切换账号。退出时先关闭 Agent 进程，执行 `printroom logout --site https://print.example.org`。移除注册用 `codex mcp remove printroom` 或 `claude mcp remove printroom`。

0.3.2 提供 13 项只读工具。允许写入时另有 5 项，指定工作区再增加上传工具，最多 19 项。MCP 进程第一次发出认证请求后固定当前会话，在终端更换账号或续登后需要重启 MCP。切换账号前关掉旧对话，重新选择模型并预览。

## 从查询到入队

对 Agent 说「查一下当前打印进度、等待时间和可用的蓝色 PLA，用我的线夹模型试算两份。先列出材料、喷嘴、层高、支撑、取件方式和可见性，等我确认。」

| 工具 | 用途 |
| --- | --- |
| whoami | 先核对目标站点、当前用户名和角色。不会展示邮箱、登录凭据或历史命名空间 |
| workshop | 用 query 搜索站内模型和 MakerWorld 精选，source 可选 local、makerworld 或 all，maxEdge 按最长边毫米筛选，offset 和 limit 分页 |
| import_workshop | 用上一步站内条目的 itemId（即 id）申请入库。只接受 importable 为真的条目。确认入库后以 nextModelId 预检，不会排队 |
| catalog | 查接单机型、喷嘴、工作尺寸和料槽。其他机型仅展示，不接单 |
| filaments | 查材料用途、风险、兼容提示及来源。可传 keyword，如「柔性 2.85」「TPU 七五 A」「非 PLA」。按实际线径筛选，警告中提到的其他线径不算。这份资料不能证明有库存，选料前再查 inventory 和 catalog |
| printer_status / inventory | 查看机器与实机料槽，区分手工登记和现有库存 |
| queue / models | 等待估计、任务状态及本人模型。设备离线时等待 0 分只表示前方无预计工作量，开打时间待机主确认。支持 offset 和 limit 分页 |
| job | 传 jobId 查看本人近期任务的参数、模型编号、剩余时间、暂缓原因、交付状态和能否撤回。不会转交备注和机主交接编号 |
| notifications | 查询本人最近 100 条站内通知。unreadOnly 只列未读，offset 和 limit 分页，查询不改变已读状态。通知里的任务尾号需和 queue 里的完整编号核对 |
| mark_notification_read | 核对具体 notificationId 和标题，确认后仅标记这一条已读 |
| providers | 查当前账号已启用的本地或在线助手 |
| metrics | 只查本人的时间与成本，可选 jobId。offset / limit 只对明细分页，汇总覆盖全部匹配任务 |
| upload / chat | 上传指定文件或咨询站点助手。默认使用 local，在线 provider 可能将内容传给外部模型。生成模型只保存为草稿 |
| preview_job | 选择本人模型和材料 ID，建议传入 printerId 锁定活动机型。检查料槽、喷嘴和单件转向能否放得下，核对库存和[耗时依据](estimates.md)。复制份数与百分比缩放不会改变原文件。预览只在本进程保留五分钟，最多 32 份 |
| submit_job | 提交一次性草稿，默认私密。其他成员不显示私密任务的详情，机主仍可处理模型。只进队列，需机主复核切片和清台 |
| cancel_job | 仅撤回自己的可取消待打印任务 |

写入和对话都需要客户端提供 MCP 表单确认，用户必须明确选中批准。没有表单交互功能时只能查询和预览，请到网页或 CLI 完成操作。请求结果不明时先查询队列或模型，避免重复提交。无管理员控制、开打、任意路径读取、直接发送机器指令或任意 URL 工具。

### 从工坊到预检

1. 先用 `whoami` 核对账号。调用 `workshop`，例如 `{"query":"随手盘","source":"local","maxEdge":130}`。让用户检查 `preview` 里的尺寸、用途和许可。MakerWorld 条目只提供原作链接，不能代为下载或直接入队。
2. 明确选中后，调用 `import_workshop`，例如 `{"itemId":"duo"}`。在确认表单通过后才入库。可以用 `models` 的 query 按名称、编号、来源或尺寸核对。只有个人模型编号能用于 `preview_job`。
3. 库存支持中文检索。例如 `{"query":"蓝色 PLA Basic","grams":37}` 或 `{"query":"黑色，不要 TPU、PETG"}`。顿号连接的两个系列都会排除。用 `inventory` 传 `{"query":"PLA Basic 白","grams":350}`。账面总量 grams 由 verifiedG 已验收和 pendingG 待验收组成。看 maxVerifiedRollG 和 singleRollEnough，确认是否有一卷已验收余量达到 350 g。null 表示无法判定。liveSlots 为设备上报，manualSlots 只表示手工登记。另核实际装盘、前序占用及切片用量。
4. 调用 `preview_job`，展示单件 dimensionsMm、份数、材料、stock、warnings、预计时长、交付方式和 visibility。MCP 默认私密，需向其他成员公开时在预检明确给 `private: false`。CLI 的提交默认对站内成员公开。
5. 明确授权后向 `submit_job` 提交 draftId。确认前后复核打印机、模型及选中材料。若信息发生变化、草稿过期或用户拒绝，再次操作前需重新预览。成功后用 `job` 核对状态。库存没有预留，入队不会自动开打。

### 继续修改本人模型

1. 查 providers 和 models，选自己的模型。请助手用 chat 传入 modelId 和 message。默认 local。确认卡展示本轮内容与是否选择了在线服务。选 codex 时，工具自动锁定当前 codexMode，也可明确指定 cli 或 api。两种模式均可能联网。连接方式不符时不会发送。若由站点本地回答，核对返回的 provider 与 localReason。
2. 继续时用上次返回的 nextModelId 作为 modelId。可以传上一轮已确认的 settings，如 `{"copies":2,"infill":20}`。只提供要保留的字段，不支持备注。查看最新模型尺寸，再调整其他选项。
3. MCP 不持久化对话。如确实需要上下文，可显式提供 history，最多 8 条，每条最多 4000 字，如 `[{"role":"user","content":"使用白色 PLA"}]`。只带同一助手中必要的 user 或 assistant 消息。不要把其他用户资料、联系信息或未授权历史交给在线模型。
4. 生成或修改模型后仍要用 preview_job 核对完整参数和所选材料，再单独确认 submit_job。到站内或 notifications 看进度和交付提醒，查询不会发送邮件。

### 怎样读统计

可以问「统计我上次打印的预计和实际成本，分别等了多久、打印多久、暂停多久、清台多久」。先用 queue 查自己的编号，再用 metrics 按 jobId 查。durationMin 是计划时长，waitMin、printMin、pauseMin、clearMin 是截至查询时的分段记录。estimate 和 actual 的金额单位为人民币元，known 统计有数值的任务数量，partial 表示有任务或费用分项缺失。null 表示没记录或无权查看，不能当作零元。普通成员只能看到机主允许分享的预估金额。管理员使用 MCP 也只统计本人任务，不传递原始账本、费率或备注。

## 自建与验证

先在仓库根目录执行 `npm ci`，再进入 mcp 目录执行 `npm ci && npm test && npm pack`。打包时从同一仓库复制 CLI 站点客户端、库存和网页试算逻辑。安装 tgz 时 npm 会解析 SDK 和 Zod 依赖。测试用实际 SDK 客户端和独立临时站点，覆盖工坊入库、口述参数、库存变化、私密排队、CLI 回查和撤单。不会访问正式队列或操作实机。

参考 [MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk)、[表单确认协议](https://modelcontextprotocol.io/specification/2025-11-25/client/elicitation)、[Codex MCP](https://developers.openai.com/codex/mcp/) 和 [Claude Code MCP](https://code.claude.com/docs/en/mcp)。
