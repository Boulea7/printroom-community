# 架构与开发

Printroom 把一张物理打印床视为共享资源。多个客户端可以同时送交模型，服务端只允许一个任务占床。即使打印机离线、用户退出或站点重启，清台要求仍然有效。

## 一次请求经过哪里

```mermaid
flowchart LR
  UI[浏览器] --> API[Fastify]
  Skill[Skill] --> CLI[CLI]
  CLI --> API
  MCP[MCP stdio] --> API
  API --> DB[(SQLite)]
  Catalog[公开机型目录] --> API
  API <--> Google[可选 Google 身份认证]
  API --> Files[受保护的模型与交接单]
  Inv[可选库存文件] --> API
  Workshop[站内模型和作品链接] --> UI
  API --> Museum[按需搜索开放馆藏]
  Status[状态快照或 Home Assistant] --> API
  API --> Mail[站内通知与可选 SMTP]
  API --> Assistant[本地规则或可选模型]
  Assistant --> Draft[Blender 草稿]
  Draft --> Files
  Files --> Operator[机主复核]
  Operator --> Studio[机主切片软件]
  Studio --> Printer[打印机]
```

Skill 提供流程指引。MCP 和 CLI 共用站点与用户身份，分别向同一 HTTP API 发请求。网页会话与命令行会话独立，用户在每个客户端只应获得本人权限。站点账号和设备配对由不同系统管理。

| 入口 | 责任 | 需要保护的边界 |
| --- | --- | --- |
| [服务总装](../server/app.mjs) · [账号](../server/auth.mjs) | 路由、来源、账号、邀请、会话、角色 | 公开路由逐项列出，管理功能由服务端复核角色 |
| [库存](../server/assets.mjs) · [遥测](../server/printer.mjs) | 独立库存或外部只读目录、手记槽位、实机上报 | 材料可选、实机装载与余料足够分开判定 |
| [上传](../server/models.mjs) · [建模](../server/blender.mjs) | 识别格式、提取几何、保存模型和草稿 | 按所有者授权，原文件与预览离开静态目录 |
| [站内选模](../server/workshop.mjs) · [馆藏入口](../server/open-catalog.mjs) | 按目录编号读取站内模型，用户主动查询时才请求开放馆藏 | [MakerWorld](workshop.md) 是链接及本地导入流程。原始模型、预览和[作品出处](model-origin.md)分开授权 |
| [对话副本](../server/conversations.mjs) · [分享](../server/shared-conversations.mjs) | 逐条开启同账号同步，或生成独立的成员只读文字快照 | 以账号和版本复核写入，分享有单独的时限和撤销入口。模型文件不进入分享 |
| [队列](../server/jobs.mjs) · [通知](../server/mail.mjs) | 排程、人工交接、事件与通知 | 数据库约束床位，清台、交付分别记录 |
| [助手](../server/agent.mjs) | 准备上下文、建议参数与受限几何操作 | 外部提供方按需启用，使用前查看[发送范围](agent.md) |
| [浏览器](../src/App.jsx) · [估时](../src/preview-settings.mjs) | 登录、页面导航、刷新与预览 | 等待时间包括预计周转，最终按实际切片与现场状态修正 |

## 持久数据的生命周期

- 数据库记录账号、邀请、会话、库存、模型元数据、队列、通知和交付状态。上传文件与交接单在相同数据目录内独立保存。备份应覆盖三者。[恢复流程](operations.md)
- [账号对话副本](conversations.md)和[成员分享快照](sharing.md)也会以明文进入数据库和备份。删除原对话不会撤销文字分享。恢复旧备份后，应先离线复核过期和撤销状态，再重新开放给成员。
- 提交可以附带 `Idempotency-Key`。同一用户重试相同请求时复用原值。若已改参数，请先确认旧请求是否入队。按用户划分去重范围，不能用不同客户端的本地缓存代替服务端校验。
- 管理员可审核后面的任务，但只有队首能交接。交接会生成可核对的编号。重新交接或调序后在机主侧重新检查当前编号。真实设备状态、网页任务状态和物件交付进度各自独立。[状态图与动作](queue.md)
- [排队粗估](estimates.md)优先用足够可靠的网格体积、表面积和投影面积，旧模型或不能可靠测量的网格按外包尺寸估算。它不能预测复杂支撑、换料路径或无人取件的延迟。不要用这个数字自动排定设备开机，也不要把余量当作已预留的库存。

## 机型、身份与界面如何分工

- **展示与接单**　[目录解析器](../server/catalog.mjs)在启动时加载 [16 个预设](../src/catalog.mjs)中的入选项与自定义配置。`GET /api/catalog` 在登录前公开。机主通过 `activeId` 选定唯一接单机型。登录页展台的选项只控制本地展示，无法改写设备能力。槽位校验、排队和交接读取接单机型。详见[目录配置](catalog.md)。
- **换机与并行**　任务记录机型 ID，旧版任务归入 H3C。旧机型仍有活动单时不能切换。H3C 可使用本地 Studio 交接，其余机型按手工流程处理。每台机器独立运行时需各自设置站点与数据目录。统一调度多床位还需为唯一约束、遥测和等待估算增加独立设备维度。
- **身份**　[Google 网页登录](google.md)由[服务器](../server/google.mjs)完成授权码交换和身份校验。首次注册仍需邀请码。已有账号显式绑定后沿用原角色和队列。授权等待状态保存在进程内，重启后需要重新发起。CLI 使用 Printroom 本地密码取得站点会话。
- **界面**　[组件层](../src/ui/coss.jsx)适配 coss ui 的按钮、输入、组合编辑器操作区和提示层，并保留[原 MIT 许可](../src/ui/LICENSE.coss)。升级时参考[组件来源和验收步骤](components.md)。`VITE_PRINTROOM_PENDING`、`VITE_PRINTROOM_PENDING_NOTE` 与 `VITE_PRINTROOM_PICKUP` 在构建时进入浏览器包，仅控制文字，不参与服务器授权或设备判定。

## 开发检查

构建机需要安装开发依赖。若提示找不到 `@lobehub/ui/es/ConfigProvider/index`，先在新的构建目录用下面的命令从锁文件安装依赖，再用 `npm ls @lobehub/ui --depth=0` 核对版本。生产环境若只安装运行依赖，应从独立构建目录部署完整的 `dist/` 和 `.data/bundles/`。不要在提供访问的目录里清空依赖或直接重建静态资源。

在干净的测试环境从仓库根目录运行。不要注入正式库存、SMTP、设备或在线服务的凭据。

```sh
npm ci --include=dev
npm --prefix mcp ci
npm test
npm --prefix mcp test
npm run build
```

检查测试尾部的 `skipped` 与具体用例。缺少 Blender 或平台特性也可能跳过部分检查。以下两项需要额外环境。

- 本机安装了支持 H3C 的 Bambu Studio 时，把 `PRINTROOM_TEST_H3C_APP` 设为实际应用路径，再运行 `node --test --test-concurrency=1 tests/printer.test.mjs tests/studio-settings.test.mjs`。核对材料、喷嘴组合、工坊板和本机准备命令。这些检查不会发送打印任务。出现 Classic 裁剪报错、Arachne 回退或 T65535 提示时，须在 Studio 核对墙生成器、悬垂与预览。
- [机主 Codex 实测](operations.md)使用已登录的机主环境，显式打开 `PRINTROOM_OWNER_SMOKE` 才会联网。只发送合成问题，按服务规则消耗额度。它不能确认 Google 登录和邮件投递。

分别验收网页、CLI、MCP 和管理员本机脚本。构建完成后用普通成员账号试下载三个包，并独立检查私密任务、暂缓恢复和清台。测试环境的模拟状态不能证明实机已接入。[设备验收](printer.md) · [CLI](cli.md) · [MCP](mcp.md)
