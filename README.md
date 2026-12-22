# Printroom

**v0.6.0 · [打开独立打印对话](http://127.0.0.1:38164/#chat) · [创意工坊](http://127.0.0.1:38164/#workshop) · [我的模型库](http://127.0.0.1:38164/#models)**　启动本机服务后登录使用。

[English](README.en.md) · [自托管](docs/operations.md) · [设备与库存](docs/inventory.md) · [CLI](docs/cli.md) · [MCP](docs/mcp.md) · [架构](docs/architecture.md)

<img align="right" src="public/h3c-studio.webp" alt="H3C 与供料系统的三维示意图" width="32%">

把一台 3D 打印机分享给朋友、社团或工作室。成员可以查颜色和等待时间，上传模型，选择参数，收到取件提醒。机主保留审核、发送打印与清台的控制权。

**一个站点只给一台机器排队。** 默认主机为 Bambu Lab H3C + AMS 3H。机主可在[机型目录](docs/catalog.md)选择其他预设或登记自定义机型。登录页可以浏览多款机型，切换展示不会改变接单设备。H3C 支持[本机 Studio 交接](docs/printer.md)，其他机型由机主手工切片和发送。网页不会自动启动打印机。

**一个例子**　朋友想要两个蓝色线夹。他先查蓝色 PLA 还有多少，再上传 STL、检查尺寸、选两份、设为私密。机主可以看到文件并审核，其他成员只看到匿名占位与等待时间。打印结束后，机主清台放行下一单，稍后再登记线夹已被取走。

<br clear="right">

[![Printroom 登录与机型预览](docs/preview/login.webp)](http://127.0.0.1:38164/)

对话使用 [Lobe UI 6.32.0 原版组件](src/upstream/lobe/README.md)和 assistant-ui 运行时。查看[交互取舍与实现对照](docs/design.md#四种对话实现的取舍)。

## 在本机启动

准备 Node.js 22.18+ 和 npm，进入源码根目录。在 macOS 或 Linux 的 Bash 中运行下列命令。首次启动会提示设置管理员密码，输入 12–128 个字符的独立密码并保存在密码管理器中。

```bash
npm ci
npm run build
export PRINTROOM_DATA="$HOME/.printroom-data"
mkdir -p -m 700 "$PRINTROOM_DATA"
(
  read -r -s -p '管理员密码 > ' PRINTROOM_PASSWORD
  echo
  export PRINTROOM_PASSWORD PRINTROOM_ADMIN=owner
  node server/start.mjs
)
```

打开 [本机工作台](http://127.0.0.1:38164)，用 `owner` 和刚才设置的密码登录。在左栏选择「耗材库 → 管理库存」，添加第一卷实际可用的材料。也可以接入[外部只读账本](docs/operations.md#inventory)。库存为空时可以登录、上传和预览，但不能排队。

之后保留 PRINTROOM_DATA 路径变量，运行 `npm start`。已有管理员时初始化参数不会重设密码。换终端后需重新导出路径。准备邀请他人前先完成 [HTTPS 部署与验收](docs/operations.md#https)。

## 按需定制

- **指定接单机型**　将 `PRINTROOM_CATALOG_FILE` 指向 JSON 文件，设置 `activeId`，其余入选机型仅展示。未设置时只展示 H3C。目录在登录前即可查看。
- **设备未到货**　[构建时设置](docs/operations.md#branding) `VITE_PRINTROOM_PENDING` 和 `VITE_PRINTROOM_PENDING_NOTE` 显示离线说明，用 `VITE_PRINTROOM_PICKUP` 自定义取件文案。这些文字不会关闭排队。
- **Google 登录**　[为本站配置 Google](docs/google.md) 后，新成员仍要凭邀请注册。已有账号请在设置中绑定。使用 CLI 前须设置 Printroom 本地密码。

## 第一次共享

| 谁 | 要做的事 | 结果 |
| --- | --- | --- |
| 机主 | 在左栏底部点头像，进入「账号设置 → 邀请码」，可限次或不限次，随时撤销 | 新用户注册为成员 |
| 成员 | 选材料，上传 STL、OBJ 或纯几何 3MF，核对尺寸、层高、喷嘴和支撑 | 提交前能预览，提交后能查顺序和估时 |
| 机主 | 审核队首，在切片软件复核材料和走线，实际开打后登记 | 未备好的单可暂缓，恢复时排至队尾 |
| 机主 | 完成或失败后取件、复位打印板并确认清台 | 清台后释放床位，自取或寄出单独登记 |
| 成员 | 查站内通知，按需验证邮箱并订阅邮件 | 需要寄送时另行确认地址和费用 |

任务默认对站内成员公开。公开任务会显示标题、提交者和部分参数。文件、备注和交付信息只供本人和管理员使用。私密任务也需要机主查看模型。了解[账号与权限](docs/accounts.md)、[模型格式与限制](docs/models.md)、[队列和清台规则](docs/queue.md)、[邮件配置](docs/mail.md)。

## 选料和算账

「使用指南」提供 [25 种材料参考](docs/filaments.md)。选定用途后，到「耗材库」确认实际有货的颜色、线径和余量，再核对机上料槽。补货模板不会增加库存。

在「打印统计」按任务提交月份查看等待、净打印、暂停和待清盘时长。机主可分别记录预算和实绩，核算[耗材、电费、机时和人工](docs/metrics.md)。成员仅能查本人任务时间和机主允许分享的预估总价。

## 从创意工坊选模型

[![创意工坊的站内模型与分类](docs/preview/workshop.webp)](http://127.0.0.1:38164/#workshop)

登录页或侧栏选「创意工坊」。9 件站内模型可以直接看 3D。选「设置打印」「带入对话」或「仅加入模型库」都会保存模型，提交任务后才排队。

「MakerWorld」收录中国站和国际站合计 14 个精选链接。可在站内检索、添加详情页链接，也可跳到原站搜索。按作者许可在原站下载后，回到工坊导入文件。详情见[工坊操作、来源与权限](docs/workshop.md)。

## 从对话到打印草稿

[![打印对话与参数建议](docs/preview/chat.webp)](http://127.0.0.1:38164/#chat)

1. 登录页可选「对话」，已登录可从左栏进入。工作台输入需求后点发送图标，进入对话时仍是草稿。「上传模型」会上传文件并进入参数确认页，已有附件时按钮显示「用附件设置打印」。手机先点左上角「打开导航」，进入对话后点「展开对话侧栏」找历史、模型库或返回工作台。
2. 在空输入框键入 `/` 选「搭配颜色」等提示，或输入 `@` 加文件名选自己的模型。点「＋」上传或选文件。批量上传时，选其中一个模型继续对话。支持的浏览器可主动开启中文听写，语音可能由浏览器在线处理。[语音和隐私说明](docs/agent.md#输入和隐私)
3. 试着说「用白色 PLA，层高 0.16，打两份」，再说「改成蓝色，再加一份」。同一模型可沿用未改动的参数。核对草稿和可见性后再提交。对话默认仅保留在当前标签页，可在个人设备选择保留最近 30 天记录。
4. 支持预切的 H3C 任务完成交接后，机主可在 Mac 上[运行 Studio 预切](docs/printer.md)，回到队列详情刷新回执，核对参数和诊断后采用新时长，再填入成本试算。采用预估不会扣料或启动打印机。

**助手选择**　未配置时使用本地规则。macOS 机主可[绑定已登录的官方 Codex CLI](docs/agent.md#绑定机主的-codex-cli)，只向指定管理员开放。机主新对话可默认使用「本机 Codex」，文字、相关历史和打印摘要会联网处理，模型文件留在站内。发送前可改选「本地规则」。专用 CLI 与成员可用的 API 需[另行配置](docs/agent.md#提供方)。

选中模型后，最新回复下的「缩小试打」「选择配色」「估算排期」可把问题填入输入框，检查后再发送。

**查看进度。** 在线回复和建模可显示[处理阶段](docs/agent.md#查看进度和停止等待)，正文校验完成后整体显示。停止等待后先查「我的模型」，正在保存的文件仍可能入库。

**比较两个方案。** 宽屏普通对话中，从侧栏另一条未归档话题的菜单选「在右侧对照」。右栏只读，点「打开该话题」后再追问。也可点模型卡片的「在右侧预览」，固定查看原尺寸模型。切换预览版本不会更换对话附件。引用回复里的一段尺寸，或从已保存的回复创建分支，再换材料试算。编辑提问或重新生成回复后，可直接切换版本。按 ⌘/Ctrl + K，按项目、模型名称或正文查找对话。

**分享对话。** 在「分享」里选当前版本或最近回复。检查自动遮盖后的文字，可编辑后下载 PNG 长图、TXT、Markdown、JSON，或在浏览器中打印为 PDF。导出不含右侧话题和模型文件。模型和任务的可见性独立管理。详见[常用操作与边界](docs/design.md#chatgpt-web-常见操作对照)和[组件来源](docs/components.md)。

## 终端与 Agent

网页里的本地助手可以查库存、解释排队和生成参数建议。装好 [Blender](docs/blender.md) 后，可以试试“做一个宽 40、深 18、厚 2 毫米，孔径 4 毫米的挂牌”。检查生成的 STL 和参数，确认后再提交。

登录后在「账号设置 → CLI 与技能」下载 CLI 0.2.0 和 MCP 0.2.0。MCP 提供 16 个工具，包括任务详情、通知和可用助手查询。在下载目录运行，替换示例用户名和站点根地址。

```sh
npm install -g ./printroom.tgz ./printroom-mcp.tgz
printroom login member --site https://print.example.org
printroom status --json
printroom filaments PETG --json
printroom assets --json
printroom wait --json
printroom metrics --json
printroom skill install codex
codex mcp add printroom -- printroom-mcp --site https://print.example.org --read-only
```

只用终端时可以仅安装 CLI。CLI 和 MCP 都用 `filaments` 查材料参考，用 `metrics` 查本人任务统计。查询现货时，CLI 用 `assets`，MCP 用 `inventory`。Skill 提供操作步骤，MCP 为客户端提供结构化工具。两者沿用当前用户权限。详见 [CLI 与 Skill](docs/cli.md)、[MCP 工作区及确认机制](docs/mcp.md)。

## 部署和扩展

- [运维手册](docs/operations.md)包含示例账本、首次验收、代理、备份、恢复与排错。
- [架构与开发](docs/architecture.md)说明数据流、适配其他打印机时要调整的地方和测试命令。
- [产品取舍](docs/product.md)与[设计参考](docs/design.md)分别记录共享场景和交互依据。

[MIT](LICENSE) · [前端组件与许可](docs/components.md) · 独立社区项目。设备名称用于说明兼容范围，示意图不代表实机遥测。
