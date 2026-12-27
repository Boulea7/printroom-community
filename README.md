# Printroom

**简体中文** · [繁體中文](README.zh-TW.md) · [English](README.en.md) · [日本語](README.ja.md) · [Русский](README.ru.md)

**v0.8.6** · [自托管](docs/operations.md) · [机型目录](docs/catalog.md) · [CLI 与 Skill](docs/cli.md) · [MCP](docs/mcp.md) · [开发](docs/architecture.md)

<img align="right" src="public/h3c-studio.webp" alt="H3C 与 AMS 3H 的三维示意图" width="32%">

把一台 3D 打印机分享给朋友、社团或工作室。成员可以从工坊选件、上传文件或让助手生成模型草稿，查耗材、排队并接收取件通知。机主审核任务，在切片软件里发送打印，取件后确认清台。

**一个站点只给一台机器排队。** 默认机型是 Bambu Lab H3C + AMS 3H。没有接入设备状态也能收单。设备离线时，即使前面没人排队，开打时间也要等机主确认。网页不会启动打印机。

启动本机服务后打开 [工作台](http://127.0.0.1:38164/) · [创意工坊](http://127.0.0.1:38164/#workshop) · [模型库](http://127.0.0.1:38164/#models) · [对话](http://127.0.0.1:38164/#chat)

在 H3C 上使用 [喷嘴与进料速查](http://127.0.0.1:38164/#guide?hotend=tpu-75a) 核对线径、热端与进料方式。对话里的[工坊搜索](docs/workshop.md)也能找回个人链接和收藏。

<br clear="right">

[![Printroom 登录与机型预览](docs/preview/login.webp)](http://127.0.0.1:38164/)

## 在本机启动

准备 Node.js 22.18+ 和 npm。在 macOS 或 Linux 的 Bash 中进入源码根目录，运行下列命令。首次启动时输入独立的 12–128 字符管理员密码，输入时不回显。请用密码管理器保存。

```bash
npm ci --include=dev
npm run build
export PRINTROOM_DATA="$HOME/.printroom-data"
mkdir -p -m 700 "$PRINTROOM_DATA"
(
  IFS= read -r -s -p '管理员密码 > ' PRINTROOM_PASSWORD || exit 1
  echo
  export PRINTROOM_PASSWORD PRINTROOM_ADMIN=owner
  node server/start.mjs
)
```

1. 用 `owner` 登录[本机工作台](http://127.0.0.1:38164/)。在输入框外按 **⌘/Ctrl + K**，或点「搜索工作台」，可以找功能、自己的模型和在排任务、耗材及工坊作品。
2. 在「耗材库 → 管理库存」添加第一卷实物，或[接入外部只读账本](docs/operations.md#inventory)。没有可选材料时仍能上传和预览，暂时不能入队。
3. 此后用相同的 `PRINTROOM_DATA` 运行 `npm start`。换终端时重新导出路径。已有管理员时，重复初始化不会重设密码。无人值守部署可用[私有初始化文件](docs/server.md#首次启动)。

## 先试一次选模

[![创意工坊的站内模型与分类](docs/preview/workshop.webp)](http://127.0.0.1:38164/#workshop)

在「创意工坊」搜索「手机架」，打开「斜倚手机架」，旋转预览并检查尺寸。选「仅加入模型库」保存文件，「带入对话」或「设置打印」也会入库。**确认提交任务后才会排队。**

| 来源 | 怎样拿到可打印的文件 |
| --- | --- |
| [28 件站内模型](docs/workshop-catalog.md) | 可按尺寸和建议耗材筛选，直接在站内看 3D、入库或设置打印。 |
| [48 条 MakerWorld 精选](docs/makerworld-sources.md) | 搜索中国站和国际站精选，或粘贴原作链接。请到原站核对许可并下载，再回工坊导入。本站不代登录或下载。 |
| [史密森学会开放馆藏](docs/open-catalog.md) | 点「获取开放目录」，试搜「望远镜」。符合限制的文件可在站内预览和下载单件 STL。多件包一次选一件。仅下载不会入库。 |

[工坊导入](docs/workshop.md)后，可在自己的模型库查看[原作和配置编号](docs/model-origin.md)。重复导入同一文件会保留已有来源。来源记录不能证明授权。

想先核对文件时，在模型库点「本机预览」，或点对话里待上传的附件。浏览器可读取 32 MiB 以内的模型。只看预览不会上传。模型库里的常规选取和拖放仍会直接上传。

也可以点「上传模型」，选择自己的 [STL、OBJ 或源模型 3MF](docs/models.md)，每件最大 80 MiB。确认上传会保存完整原件，管理员可读取。请先清理私密信息，勿上传含 G-code 的已切片工程。站内只预览几何，不沿用原工程的打印设置。

从收录或已保存的 MakerWorld 条目打开原作后，工坊能在当前标签页记住一件待导入作品。取得有权使用的文件，回到工坊点「继续导入」，复核作者和许可后再上传。

## 从对话到打印草稿

[![打印对话与参数建议](docs/preview/chat.webp)](http://127.0.0.1:38164/#chat)

1. 在工作台点「与助手设计」开始新对话，或从侧栏点「对话」回到上次保留的会话。输入 `/` 选提示、`@` 查自己的模型，点「找模型」查工坊，或用「＋」添加文件。批量上传后选择其中一件继续。
2. 试试「不要红色，换成白色 PLA，层高零点二，不对，改成零点一六，做两份」。用[本地规则](docs/spoken.md)时，检查层高是否为 0.16 mm、数量是否为两份。支持[中文听写](docs/agent.md#输入和隐私)的浏览器可能把语音发往在线识别服务，发送前请核对文字。有本机中文音色时，可选单次语音问答，让浏览器朗读这一次的回复。
3. 输入文字或添加附件后，若误按浏览器返回，选择「继续对话」可保留未发草稿。编辑或重新生成后，点版本数字，先核对这一轮改了哪些模型和打印参数，再决定是否切换。从输入框打开工坊会另开标签页，保留原对话中的草稿和附件。入库后回到「＋ → 我的模型」选用。其他设备上传的文件可以点「刷新模型库」查找。已移除的附件要重新选择，同名文件也不会自动替换。宽屏下用「在右侧对照」给另一条对话写草稿，点「切换并发送」交换两栏并追问。也可用「在右侧预览」对照模型。切换预览不会替换附件。继续修改前，按编号和尺寸核对输入与结果，必要时点「改用本次结果」。在对话页按 **⌘/Ctrl + K** 搜索历史。
4. 点模型下方的色块可以[试色](docs/agent.md#先看颜色再选耗材)。点「确认打印参数」，检查机型、尺寸、份数、材料、支撑和可见范围。需要保密时开启「私密打印」。生成草稿和预览都不会自动提交。

**助手与联网**　默认安装只用本地规则。配置 [Blender](docs/blender.md) 后可试「做一个 40×18×2 mm 的标签，孔径 4 mm」。macOS 机主可[绑定官方 Codex CLI](docs/agent.md#绑定机主的-codex-cli)，仅指定管理员能用这份登录。该账号的新对话可默认选中「本机 Codex」。它会把文字、相关历史和打印摘要发给在线服务，模型文件留在本站。发送前可切回「本地规则」。排期等问题由站内回答，请看回复上标明的实际助手。

绑定机主的 Codex、Codex API 和 Claude API 支持[流式文字预览](docs/agent.md#查看进度和停止等待)。参数和最终答复要等校验完成。专用 Codex CLI 和本地规则一次显示全文。停止等待后，已开始保存的模型仍可能入库，重试前先查模型库。

### 保留与分享

- 默认只在当前标签页保留对话。个人设备可单独开启浏览器保留 30 天，退出登录后仍会保留。
- [跨设备同步](docs/conversations.md)按对话开启。本站以明文保存所选对话、版本、参数和模型编号。用同一账号取回，切换对话或离开页面会暂停同步。副本 30 天未更新后过期。清空本机历史不会删除账号副本。
- [分享](docs/sharing.md)当前版本或单条回复前，请检查自动遮盖后的文字。可本地导出 PNG、TXT、Markdown、JSON 或打印为 PDF。普通对话还可创建限时只读链接，已登录且持有链接的本站成员可读。链接不含模型文件，需单独撤销。撤销无法收回已复制的内容。临时对话和私密任务对话仅支持本地导出。

## 邀请成员和接单

先按[部署指南](docs/operations.md#https)设置 HTTPS。保留回环监听，将 `PRINTROOM_ORIGIN` 设为实际站点根地址，含非标准端口。按[服务配置](docs/server.md)设置反向代理。[环境变量示例](.env.example)不会自动加载。

| 谁 | 操作 |
| --- | --- |
| 机主 | 从侧栏底部头像进入「账号设置 → 邀请码」，创建并私下交付邀请码。可限制使用次数或撤销。 |
| 成员 | [注册账号](docs/accounts.md)，按需保持登录 30 天。核对模型和设置，查看可见范围后确认入队。 |
| 机主 | 审核并交接队首任务。未备好的单可暂缓，恢复后排到队尾。用切片软件复核并发送，待机器实际开打再登记。 |
| 机主 | 打印成功或失败后，取件、复位打印板并[确认清台](docs/queue.md)。自取和寄出单独登记。 |
| 成员 | 查看站内通知。机主配置 [SMTP](docs/mail.md) 后可验证邮箱并订阅邮件。寄送地址和费用另行确认。 |

**任务可见范围**　网页和 CLI 默认向本站成员显示任务名、用户名和部分参数。私密任务只向其他普通成员显示匿名占位、进度和估时。两种模式下，模型文件、备注和交付信息都只供本人和管理员查看。

### 核对用料、时间和费用

「使用指南」提供 [25 种材料参考](docs/filaments.md)。到[耗材库](docs/inventory.md)核对线径、颜色和实机料槽，分开看已验收量和待验收量。若一次要 350 g，两卷各剩 200 g 仍没有一卷够用。可用「已验收单卷 ≥」筛选。入队不会预留库存。

提交页会标明估时依据。有可靠网格数据时可用模型体积和表面积粗估，缺少数据时会用外形尺寸或占位时间。请以实际切片为准。

机主在「打印统计 → 试算」可先算材料和机时。100 g 耗材按每公斤 40 元、90 分钟按每小时 2 元计算，小计 7 元。试算不含电费和人工，也不会保存费率或扣料。

「打印统计」按提交月份列出等待、净打印、暂停和待清台时间。机主可对比[预算与实绩](docs/metrics.md)，记录耗材、电费、机时和人工。成员只能查看本人任务的时间和机主允许分享的预估总价。

### 把 H3C 任务交给 Bambu Studio

机主可在 Mac 上为支持的单色、单盘任务[离线预切](docs/printer.md)。交接后用 `slice` 生成回执，在队列中刷新并核对诊断、参数、用量和时长。采用预估不会扣料或开打。多色及其他机型请在相应切片软件中手工处理。

要保留份数、缩放和相对排版，用 `prepare` 导出纯几何 STL。**在桌面 Studio 按毫米导入 1 件，缩放保持 100%。** 文件已包含全部份数。仍需手动设置材料和工艺，复核排版、重新切片后再发送。

## 终端与 Agent

从「账号设置 → CLI 与技能」下载 CLI 和 MCP，两个包均为 0.3.4。在下载目录运行下列命令，替换示例用户名和站点。只用终端时可以只安装 `printroom.tgz`。

```sh
npm install -g ./printroom.tgz ./printroom-mcp.tgz
printroom login member --site https://print.example.org
printroom whoami --json
printroom workshop 手机架 --json
printroom assets "PLA Basic 白" --grams 350 --json
printroom wait --json
```

下面两行将 [Skill](skills/printroom/SKILL.md) 和只读 [MCP](docs/mcp.md) 接入 Codex。Claude Code 配置和写入确认流程见 [CLI 指南](docs/cli.md)与 [MCP 指南](docs/mcp.md)。

```sh
printroom skill install codex
codex mcp add printroom -- printroom-mcp --site https://print.example.org --read-only
```

MCP 只读模式提供 13 个工具。允许写入后有 18 个，再指定上传工作区时共 19 个。写入和对话需要客户端表单确认。MCP 打印草稿默认私密。CLI 提交私密任务时加 `--private`。

## 按需配置

- [机型目录](docs/catalog.md)用 `PRINTROOM_CATALOG_FILE` 指定，`activeId` 选择接单机型。登录页公开目录中的型号，切换展示不会改变队列。16 个内置型号有可旋转的三维示意图，自定义机型使用通用静态图。
- [构建时文案](docs/operations.md#branding)可用 `VITE_PRINTROOM_PENDING`、`VITE_PRINTROOM_PENDING_NOTE` 和 `VITE_PRINTROOM_PICKUP` 说明离线状态和取件方式。这些公开文字不影响排队。
- [Google 登录](docs/google.md)可选。新用户仍须凭邀请码注册，已有账号在设置中绑定。使用 CLI 前需设置本站密码。
- [备份与恢复](docs/operations.md#备份升级与回滚)需覆盖完整数据目录，外部库存和运行配置另存。升级后请核对队列与现场状态。

[架构与测试](docs/architecture.md) · [交互设计](docs/design.md) · [Lobe UI 组件与适配](src/upstream/lobe/README.md) · [贡献指南](CONTRIBUTING.md)

本项目采用 [MIT](LICENSE)。对话使用 Lobe UI 和 assistant-ui 运行时，发送按钮和图标改编自 Lobe Editor。请分别核对[第三方组件许可](docs/components.md)和[模型来源](docs/workshop-catalog.md)。外站作品以原作者许可为准。Printroom 是独立社区项目，机型图只作示意。
