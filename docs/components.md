# 前端组件与来源

追踪组件时，从实际页面的 import 和 JSX 开始，找到下表的本地入口和对应的上游源码。授权、实现和运行时加载分别核对。

## 如何读这份清单

| 类别 | 可检查的证据 |
| --- | --- |
| 原件 | 可逐字比对的文件。仅存入源码库的示例不算页面已使用，需另查导入和渲染位置 |
| 源码适配 | 基于上游源码，保留关键结构或行为，替换依赖、文案、样式或数据层。使用改编组件的页面共用同一套授权 |
| 运行时依赖 | 从 npm 导入并在运行中使用。[锁文件](../package-lock.json)给出解析版本和完整性校验值 |
| 项目逻辑 | 库存投影、几何校验、切片交接、计费与权限由 Printroom 实现。控件的上游作者不对打印结果负责 |
| 设计参考 | 只比较流程和视觉，未复制或分发其组件、图片或品牌资产 |

## 固定来源

- **Beautiful UI。** [清单](../src/upstream/beautiful/manifest.json)记录 37 份注册表响应及 39 个源文件。每个条目有原始 URL 和 SHA-256，文件摘要对应 [raw](../src/upstream/beautiful/raw) 中解出的 TSX 与 CSS。注册表 JSON 和解出的文件应分别校验。例如 [SidebarNav](https://www.beautifului.dev/r/sidebar-nav.json) 的响应摘要是 `781db083928201d1327fecf0b41620140ec8a0874ba53b0904ea20b68095fd31`。下方引用的注册表 URL 会随时间更新。
- **coss UI。** [上游默认组件](https://github.com/cosscom/ui/tree/30e2d2bc4fdfa71087dd9d14cb309323023e7fd2/apps/ui/registry/default)与[项目副本](../src/upstream/coss)按相对路径对照。对比时保留原始换行并检查 import 别名、无障碍文本、侧栏偏好存储等差异。项目主题映射与上游分别维护。
- **affectUI 与 Arc UI Free。** 源码对照版本分别为 [affectUI 56584e1](https://github.com/flohoeller/affectui/tree/56584e1463c86174d9d205862347fe1eaefc5ab2) 和 [Arc UI 8302b52](https://github.com/kuratlielia/uiarc/tree/8302b52ed9dc79ae7ca699b158a98dfdf09656f7)。下文注明裁剪使用的功能，不引入付费组件。
- **assistant-ui。** [固定提交 051af34](https://github.com/assistant-ui/assistant-ui/tree/051af3400680fbbdf0aa84365359320d0f903ac3)用于对照示例和交互代码。本轮锁定 `@assistant-ui/react` 0.15.44 和 `@assistant-ui/react-markdown` 0.14.29。源组件与示例不包含成员数据、打印机控制或站点凭据。

## Lobe UI 页面适配

0.6 的工作区直接加载 [Lobe UI 6.32.0](https://github.com/lobehub/lobe-ui/tree/27afdbfcd35a1537b792718391471e9cd5d545a2/src)。[逐文件清单](../src/upstream/lobe/README.md)分列 npm 导入路径与局部源码适配。独立的 [LobeHub 主应用](https://github.com/lobehub/lobehub/blob/7fe5e4ac83e42010ce5de657ac4c28c0aaeb7762/LICENSE)采用社区许可，开发并分发衍生作品有额外授权条件。本项目仅对照其界面和[交互](design.md#四种对话实现的取舍)，未打包主应用代码、角色或截图。

[应用入口](../src/App.jsx)在登录后按需加载 [LobeRoot](../src/ui/LobeRoot.jsx)。它直接引入 `@lobehub/ui/theme.css`、`@lobehub/ui/style.css`、`ConfigProvider` 和 `@lobehub/ui/i18n` 的中文资源，禁用外部字体。动画使用 Motion 并尊重系统的减少动态效果设置。登录页继续使用独立的表单组件。

| 界面 | 直接调用的 Lobe UI 组件（选例） | Printroom 负责的内容 |
| --- | --- | --- |
| [工作区](../src/RoomShell.jsx)、[工作台](../src/Home.jsx) | SideNav、Avatar、Hotkey、GuideCard、FollowUp | 页面、设备状态、建单入口 |
| [空白对话](../src/chat/Welcome.jsx)、[头像](../src/ui/PrintMark.jsx) | Flexbox、List、Text、Tag、AgentAvatar | 问候、最近话题、打印简报和头像状态 |
| [侧栏](../src/chat/Sidebar.jsx)、[检索](../src/chat/History.jsx)、[顶栏](../src/chat/Toolbar.jsx) | LayoutSidebar、ListRow、SearchBar、ChatHeader、ChatHeaderTitle、Segmented | 分组、搜索定位、问题目录、分享范围 |
| [输入](../src/chat/Composer.jsx)、[上传](../src/chat/Uploads.jsx) | ChatInputAreaInner、ChatInputActionBar、Button、Upload、FileTypeIcon | 中文输入法、文件选择、上传、发送及停止。发送按钮使用 Button 和 ActionIcon，以区分取消上传与停止生成 |
| [会话](../src/chat/Thread.jsx) | ChatItem、TextArea、ActionIcon、TooltipGroup、LoadingDots | 用户消息和助手回复都经 ChatItem。实际助手标识、原位编辑、分支和模型上下文取自本次会话 |
| [话题对照](../src/ui/ChatParts.jsx) | LayoutToc、ChatHeader、ScrollArea、ChatItem | 本站的 TopicPanel 只读展示另一话题的消息和附件信息，不启动第二个对话或模型查看器 |
| [草稿](../src/ui/ChatParts.jsx)、[模型库](../src/ui/ModelLibrary.jsx) | LayoutToc、EntityCard、ScrollArea、Grid、移动版 ChatHeader | 预览和当前附件分开管理。coss Select 切换预览版本，Three.js 绘制几何 |
| [创意工坊](../src/Workshop.jsx) | SearchBar、Tabs、Grid、Block、EntityCard | 站内模型、外部作品链接、用户上传的文件分开处理 |
| [耗材](../src/Materials.jsx)、[指南](../src/Guide.jsx)、[设置](../src/Settings.jsx) | Segmented、GuideCard、Alert、Empty | 库存筛选、指南与通知配置 |
| [提交](../src/Submit.jsx)、[队列](../src/Queue.jsx)、[统计](../src/Metrics.jsx) | Descriptions、Badge、Statistic | 参数复核、工时、费用和实际进度 |

**导出长图**　[分享面板](../src/chat/Toolbar.jsx)按需加载 [`@zumer/snapdom` 2.24.10](https://www.npmjs.com/package/@zumer/snapdom/v/2.24.10)，与 LobeHub [useScreenshot.ts](https://github.com/lobehub/lobehub/blob/7fe5e4ac83e42010ce5de657ac4c28c0aaeb7762/src/hooks/useScreenshot.ts) 共用上游的 `snapdom.toBlob` 接口。本站只把用户核对过的预览卡片导出为 PNG，超限时提示改用 PDF。分发时保留 [MIT 许可](https://unpkg.com/@zumer/snapdom@2.24.10/LICENSE)及 ZumerLab 的 2025 年版权声明。

**消息渲染边界**　[Thread.jsx](../src/chat/Thread.jsx)通过 `renderMessage` 传入本站的渲染结果。Markdown 由 assistant-ui 处理，编辑由受控文本框处理。[Vite 配置](../vite.config.mjs)只替换 ChatItem 的 MessageContent 模块对 EditableMessage 的内部引用，避免再引入一套富文本引擎。缺少渲染回调时，[兜底组件](../src/ui/LobeMessageFallback.jsx)仅输出 React 文本。升级 Lobe UI 时，需复核这一内部导入路径、两侧消息、编辑、代码块和异常输入。

**工坊资源**　[站内目录](../src/workshop/catalog.mjs)列出各模型的文件、尺寸及许可。[工坊文件](../public/workshop)中的原创模型和本项目自行渲染的 WebP 预览按项目 MIT 许可提供。棋子取自 [0x3b29 的 3D-Printable-Chess](https://github.com/0x3b29/3D-Printable-Chess/tree/cf2d27287d7241051c0fed786f7dba015f3891ca/Pieces)，保留 CC0-1.0 标识，组合时调整了位置并合并象的底座。[MakerWorld 精选链接](../src/workshop/makerworld.mjs)只用于发现原作，未打包原站封面和模型。下载、代打或销售前需核对作者授权。

## Beautiful UI 的 37 个条目

37 为上游注册表快照条目数。0.6 以 Welcome 和 Lobe UI AgentAvatar 替代了旧空态和等待头像。`agent-ask` 与 `agent-avatar` 保留在上游快照中，不能据此认定页面加载了它们。

[源文件索引](../src/upstream/beautiful/README.md)说明每个条目的导出接口。这里按主要使用位置列出清单中的注册名，每项按主要用途归类。**原件**指直接导入原始文件，**移植**包括裁剪 JSX、改编事件、从源文件生成控件或主题。多个页面可共享一个组件。原件数量、实际打包数和用户可触发的操作数分别核算。

| 页面 | 原件 | 移植与行为 |
| --- | --- | --- |
| [主题](../src/upstream/beautiful/theme.css) | — | `foundation` 提取颜色、阴影、间距和动效，保留本站主题切换 |
| [登录](../src/Auth.jsx)与[设置](../src/Settings.jsx) | `button`、`shimmer`、`switch` | `credential-setup` 折叠说明，`automation-sentence` 选择通知渠道，`approval-expired` 提示邀请码已用完或已撤销 |
| [工作台](../src/Home.jsx)与[设备](../src/Printer3D.jsx) | `stream-text` 只对固定标题做渐显 | `agent-screen` 取全屏控制，`recommendation-card` 选择建议，`insight-cards` 查看分段库存，`task-rows` 展开任务 |
| [对话](../src/Chat.jsx)与[侧栏](../src/chat/Sidebar.jsx) | `glide-menu` | `sidebar-nav` 收放侧栏，`search` 检索会话 |
| [输入框](../src/chat/Composer.jsx)与[附件](../src/chat/AttachmentPromptBar.jsx) | — | `chat-composer` 组合输入区，`prompt-bar` 选择附件。LiveText 来自 `stream-text`，显示浏览器返回的听写片段 |
| [消息](../src/chat/Thread.jsx)和[打印上下文](../src/ui/ChatParts.jsx) | `entity-chip`、[工具栏](../src/chat/Toolbar.jsx)中的 `tool-logo` | `thinking-state` 只取等待标题和计时，`code-block` 显示代码，`tool-chips` 标注模型和参数，`context-cards` 展示实际数据 |
| [模型库](../src/ui/ModelLibrary.jsx)与[耗材库](../src/Materials.jsx) | `loading-state`、`value-pill` | `records-table` 排序，`filter-table` 过滤，`selection-actions` 带入材料，`segmented-control` 切换筛选 |
| [提交](../src/Submit.jsx)、[队列](../src/Queue.jsx)与[统计](../src/Metrics.jsx) | `fine-tune-card` | `approval-card` 复核参数，`flowchart` 显示阶段，`task-rows-plan` 展开进度，`diff-table` 对照预估和实绩 |
| [关联文件](../src/chat/Thread.jsx) | — | `streaming-text` 取 SourceChip 和来源展开列表，按模型编号列出输入与结果，只在有可关联文件时显示。未移植演示流或外部引用 |

## 对话与建模

| 入口 | 使用的源码 | 产品中的行为 |
| --- | --- | --- |
| [对话运行时](../src/Chat.jsx) | assistant-ui [外部状态示例](https://github.com/assistant-ui/assistant-ui/blob/051af3400680fbbdf0aa84365359320d0f903ac3/examples/with-external-store/app/MyRuntimeProvider.tsx)、[历史示例](https://github.com/assistant-ui/assistant-ui/blob/051af3400680fbbdf0aa84365359320d0f903ac3/examples/recipe-chat-history/app/page.tsx)和[快捷键](../src/upstream/assistant/thread-shortcuts.ts) | AssistantRuntimeProvider 和 useExternalStoreRuntime 接 [Printroom 本地会话](../src/chat-history.mjs)。服务端仍使用本站 API |
| [侧栏](../src/chat/Sidebar.jsx) | Beautiful UI [SidebarNav](https://www.beautifului.dev/r/sidebar-nav.json) 的 GlideGroup 与菜单交互，直接导入 [GlideMenu](../src/upstream/beautiful/raw/components/primitives/GlideMenu.tsx) | 换成真实会话，Lucide 图标与 affectUI Kbd。coss Drawer 与 Menu 处理窄屏和菜单。[日期分组](../src/upstream/assistant/useStartOfToday.ts)改编自 assistant-ui thread-list.aui.tsx |
| [历史管理](../src/chat/History.jsx) | Beautiful UI [SearchList](../src/upstream/beautiful/raw/components/primitives/SearchList.tsx) 的空态与导航，Lobe UI SearchBar，coss Dialog、Select、Switch | 中文输入法、标题和正文搜索、置顶、归档、分支与隐私选项 |
| [工具栏](../src/chat/Toolbar.jsx) | coss Toolbar、Menu、Dialog，Beautiful UI GlideMenu，affectUI Badge，Arc UI [copy-button](https://uiarc.dev/r/copy-button.json) 的 use-copy-feedback | 查看目录和上下文。助手菜单在输入区。分享前可调整范围、检查文字或导出 |
| [输入与附件](../src/chat/Composer.jsx) | [ChatComposer](https://www.beautifului.dev/r/chat-composer.json) 的 [TSX 适配版](../src/upstream/beautiful/Chat.tsx)，assistant-ui ComposerPrimitive，Base UI Menu 与 Popover | 发送、停止、斜杠指令与可用时的语音转写。用当前文件和请求状态替换演示流程 |
| [消息流](../src/chat/Thread.jsx) | assistant-ui [Thread、Markdown、TooltipIconButton](https://github.com/assistant-ui/assistant-ui/tree/051af3400680fbbdf0aa84365359320d0f903ac3/packages/ui/src/components/react/assistant-ui/elements) 与 [复制钩子](https://github.com/assistant-ui/assistant-ui/blob/051af3400680fbbdf0aa84365359320d0f903ac3/packages/ui/src/hooks/use-copy-to-clipboard.ts) 的适配，直接使用 ThreadPrimitive、MessagePrimitive、ActionBarPrimitive 和 MarkdownTextPrimitive | ChatItem 承载每条消息，模型预览、草稿和重试操作随分支切换 |
| [回复外观](../src/chat/Thread.css) | Horizon AI Template Free [MessageBox.tsx](https://github.com/horizon-ui/chatgpt-ai-template/blob/6e3bdb1f8d29f2a804760eca086d01377c626ec9/src/components/MessageBox.tsx) 和 [app/page.tsx](https://github.com/horizon-ui/chatgpt-ai-template/blob/6e3bdb1f8d29f2a804760eca086d01377c626ec9/app/page.tsx#L337-L356) | 改编输出判定、消息容器、行高与横向布局，替换 Chakra 样式，手机改为标题栏，Markdown 仍由 assistant-ui 渲染 |
| [消息等待](../src/chat/Thread.jsx) | [AssistantAvatar](../src/chat/AssistantAvatar.jsx) 通过 PrintMark 调用 Lobe UI AgentAvatar，配合 LoadingDots | 按请求状态显示等待时间和处理中的助手 |
| [设备与草稿](../src/ui/ChatParts.jsx) | Beautiful UI [ContextCards](https://www.beautifului.dev/r/context-cards.json)、[EntityChip](https://www.beautifului.dev/r/entity-chip.json)，coss Card、Checkbox、Table、Popover，以及基于 assistant-ui 适配的共用 TooltipIconButton | 设备与库存摘要、建议参数和复核入口。模型与实际料卷以站点数据为准 |
| [打印参数](../src/Submit.jsx) | 直接使用 Beautiful UI [FineTuneCard](../src/upstream/beautiful/raw/components/primitives/FineTuneCard.tsx)、EntityChip 及[可控 ApprovalCard](../src/upstream/beautiful/ApprovalCard.tsx)，coss NumberField、Slider、Switch、Form 和 Dialog，Arc FileDropzone 与 StatusDot | 参数微调、材料选择、模型上传和最终复核。打印机与喷嘴限制仍由提交校验负责 |
| [模型预览](../src/ModelViewer.jsx) | coss Button 和 SegmentedControl、affectUI IconButton | 视角切换、缩放、线框和复位，几何绘制依赖 Three.js |
| [设备旋转](../src/Printer3D.jsx) | [PrinterViewIcons](../src/ui/PrinterViewIcons.jsx) 将 Flowbite Icons 的 [refresh.svg 和 undo.svg](https://github.com/themesberg/flowbite-icons/tree/4f85985690fdd553e029f7415d90d32142bb5452/src/outline/arrows) 路径转为 JSX | 旋转提示和视角复位。三维设备模型独立制作 |

## 从登录到交付

| 入口 | 使用的源码 | 产品中的行为 |
| --- | --- | --- |
| [登录与注册](../src/Auth.jsx) | [shadcn/ui login-02 和 Primer FormControl](../src/upstream/login/README.md)、coss p-input-9、Beautiful UI CredentialSetup 的 Fold。直接使用 Button、Shimmer、affectUI IconButton 与 Arc PasswordStrength | 分栏布局、字段校验、机型切换、邀请码和可选 Google 登录。账号规则由服务端校验 |
| [设置](../src/Settings.jsx) | coss Tabs、Form、Field、Table、Collapsible、AlertDialog，Beautiful UI Switch、EntityChip、ValuePill，affectUI [OtpInput](https://www.affectui.com/r/otp-input.json) | 使用 Arc [useCopyFeedback](../src/upstream/arc/use-copy-feedback.ts) 提示复制结果，改编 Beautiful UI CredentialSetup 折叠区与 RecordsTable 排序 |
| [工作台](../src/Home.jsx) | Beautiful UI ChatComposer，改编 RecommendationCard、TaskRows 与 InsightCards 的分段图。affectUI SegmentedControl、Arc AnimatedCounter 与 StatusDot、coss Card 与 Progress | 选材建议可以带入草稿。折叠行显示实际队列状态，去除模拟进度 |
| [模型库](../src/ui/ModelLibrary.jsx) | 改编 Beautiful UI SearchList、RecordsTable 和 SegmentedControl，直接引入 ValuePill、GlideMenu 和 LoadingState。另用 Arc FileDropzone、affectUI EmptyState、coss AlertDialog 与 Progress | 选择模型、搜索与排序、上传进度和删除确认 |
| [选材指南](../src/Guide.jsx) | [搜索框](../src/guides/SearchField.jsx)改编 Beautiful UI SearchList，[主题卡](../src/guides/RecommendationCard.tsx)改编 RecommendationCard。直接使用其 Button、GlideMenu、coss Checkbox、Arc Progress 及 affectUI EmptyState | 按用途查参考材料和兼容条件，显示已勾选步骤，调用 Arc `useCopyFeedback` 复制命令 |
| [耗材库](../src/Materials.jsx) | Beautiful UI [FilterTable](../src/guides/FilterTable.jsx) 与 [SelectionActions](../src/guides/SelectionActions.jsx) 的适配，直接使用 Button 和 EntityChip。另用 coss Form、Select、ToggleGroup、Popover 和 Dialog，Arc StatusDot、affectUI IconButton 和 EmptyState | 按当前库存计数，带选材结果去对话。[FilterMenu](../src/guides/FilterMenu.tsx) 改编自 [affectUI](https://github.com/flohoeller/affectui/blob/56584e1463c86174d9d205862347fe1eaefc5ab2/components/filter-menu.tsx)，加入中文及键盘焦点处理 |
| [队列](../src/Queue.jsx) | 改编 Beautiful UI ApprovalCard、TaskRows、TaskRowsPlan 和 FilterTable。直接引用 GlideMenu、ValuePill、coss Progress、AlertDialog、SegmentedControl、affectUI EmptyState 和 Arc StatusDot | 用真实的可见任务计数、进度和审批动作取代演示计时。用 Arc `writeClipboard` 复制任务编号，关键操作需明确确认 |
| [Studio 预切回执](../src/StudioReceipt.jsx) | 改编 Beautiful UI DiffTable 的表头、列与差异行，直接使用 ValuePill 和 coss Button、Checkbox | 对照用时、用量与参数，经机主确认后仅采用预计时长 |
| [成本统计](../src/Metrics.jsx) | 改编 Beautiful UI InsightCards、FilterTable、RecordsTable 和 [DiffTable](https://www.beautifului.dev/r/diff-table.json)，直接引用其 ValuePill 与 LoadingState、coss Dialog 和 Field、Arc Progress、affectUI Badge 与 EmptyState | 机主对照预估与实绩。缺少任一方数值的项不参与差异计算，明确的零值参与对比 |

## 基础组件

- [应用入口](../src/App.jsx)用 coss Toast 管理临时通知、affectUI Spinner 提示等待，按需加载[工作区](../src/RoomShell.jsx)。它直接引用 coss [Sidebar](../src/upstream/coss/ui/sidebar.tsx) 和 Lobe UI Avatar，其余页面可通过[统一导出](../src/ui/coss.jsx)使用同一份组件。这里也保留用于原生表单提交的 ComposerSubmit。统一导出不代表每个控件都在页面渲染。
- [coss 同步脚本](../scripts/sync-coss.mjs)对应[项目清单](../src/upstream/coss/manifest.json)。archiveSha256 校验上游压缩包，files 校验项目中的适配文件，含[主题映射](../src/upstream/coss/theme.css)。
- [Beautiful UI 同步脚本](../scripts/sync-beautiful.mjs)生成 [Chat.tsx](../src/upstream/beautiful/Chat.tsx)、[ApprovalCard.tsx](../src/upstream/beautiful/ApprovalCard.tsx) 及主题，详见[适配说明](../src/upstream/beautiful/README.md)。保留输入壳和上下文卡等，使用应用数据替换演示状态。改动适配时同时维护生成规则。
- [affectUI](../src/upstream/affect) 收录 15 个 TSX 文件，与对应上游源文件逐字节核对。[Arc UI Free](../src/upstream/arc) 收录 16 个文件，含适配后的动效变量、样式与组件，本地 import 及界面文字可能不同。两处目录中未被调用的源码只作备选。

## 授权与分发

| 上游许可 | 本地全文 | 构建输出 |
| --- | --- | --- |
| [coss UI](https://github.com/cosscom/ui/blob/30e2d2bc4fdfa71087dd9d14cb309323023e7fd2/LICENSE) | [coss.com and Origin UI](../src/ui/LICENSE.coss) | LICENSE.coss.txt |
| [Beautiful UI](https://www.beautifului.dev/license) | [Shane Levine](../src/ui/LICENSE.beautiful-ui) | LICENSE.beautiful-ui.txt |
| [affectUI](https://github.com/flohoeller/affectui/blob/56584e1463c86174d9d205862347fe1eaefc5ab2/LICENSE) | [Florian Höller](../src/ui/LICENSE.affect) | LICENSE.affect.txt |
| [Arc UI 免费组件](https://uiarc.dev/license) | [Elia Kuratli](../src/ui/LICENSE.arc) | LICENSE.arc.txt |
| [assistant-ui](https://github.com/assistant-ui/assistant-ui/blob/051af3400680fbbdf0aa84365359320d0f903ac3/LICENSE) | [AgentbaseAI Inc.](../src/ui/LICENSE.assistant-ui) | LICENSE.assistant-ui.txt |
| [Horizon UI Free](https://github.com/horizon-ui/chatgpt-ai-template/blob/6e3bdb1f8d29f2a804760eca086d01377c626ec9/LICENSE) | [Horizon UI](../src/chat/Thread.Horizon.LICENSE) | LICENSE.horizon-ui.txt |
| [Flowbite Icons](https://github.com/themesberg/flowbite-icons/blob/4f85985690fdd553e029f7415d90d32142bb5452/LICENSE) | [Themesberg](../src/ui/LICENSE.flowbite-icons) | LICENSE.flowbite-icons.txt |
| [shadcn/ui](https://github.com/shadcn-ui/ui/blob/b37b8de86abf8da35698ac8a0249118959330ed6/LICENSE.md) | [shadcn](../src/upstream/login/LICENSE.shadcn) | LICENSE.shadcn.txt |
| [Primer React](https://github.com/primer/react/blob/4dca8fd23d53c4b5686ac9302d999750942f2590/LICENSE) | [GitHub, Inc.](../src/upstream/login/LICENSE.primer) | LICENSE.primer.txt |
| [Lobe UI](https://github.com/lobehub/lobe-ui/blob/27afdbfcd35a1537b792718391471e9cd5d545a2/LICENSE) | [LobeHub 与 Atai Barkai](../src/upstream/lobe/LICENSE) | LICENSE.lobe.txt |

以上十份文件均收录 MIT 条款。Lobe UI 文件包含上游及其引用的 CopilotKit 两份声明，应完整保留。分发源码时保留对应的版权声明和许可全文。分发网页时保留 [Vite](../vite.config.mjs) 生成的许可文本和 npm 依赖清单 THIRD-PARTY-NOTICES.txt。CLI、MCP 与 Skill 的独立包不含这些网页组件。

[Horizon AI](https://dribbble.com/shots/21798539-Introducing-Horizon-AI-Template-Create-outstanding-AI-SaaS-Apps) 与 [Flowbite Icons](https://dribbble.com/shots/21823230-Flowbite-Icons-430-free-solid-and-outline-SVG-icons) 的 Dribbble 作品页用于发现项目。实际复用范围限于上表两个固定源码版本的 MIT 文件。未引入展示截图、设计稿、PRO 资源或其他作品。

[Kaze](https://kaze.build/) 仅参考布局和留白，未确认其网站素材有可再分发授权。[Mobbin](https://mobbin.com/terms) 仅比较流程。项目未从这两站复制源码或素材，也未包含 Arc Pro。详见[交互选型](design.md)。

## 核对登录页来源

[登录清单](../src/upstream/login/manifest.json)中 `upstream` 列出八份上游文件的固定 URL 和 SHA-256，含两份许可。shadcn/ui 的 login-02 提供双栏、登录表单和第三方登录入口的组织方式。Primer React 的 FormControl 提供标签、描述、错误和字段 ID 的关联及横向复选布局。改编见 [Auth.jsx](../src/Auth.jsx) 和 [Auth.css](../src/Auth.css)，不加载示例站点的账号服务或媒体。密码框另用 [coss p-input-9](https://github.com/cosscom/ui/blob/30e2d2bc4fdfa71087dd9d14cb309323023e7fd2/apps/ui/public/r/p-input-9.json)。Google 标识按[官方品牌说明](https://developers.google.com/identity/branding-guidelines)使用，商标另受品牌规范约束。

## 校验原件

在仓库根目录运行以下命令。脚本只读本地文件，不请求网络，不执行注册表内代码。如需检查上游变化，单独保存各条目 URL 返回的原始响应再与条目摘要比较。重新排版 JSON 会改变摘要。[公开导出脚本](../scripts/export-public.mjs)另行校验 login、Beautiful UI 和 coss UI 三份清单。更新时先审查变动的源码和许可，再更新清单及导出器中的摘要。

```sh
node scripts/sync-beautiful.mjs --check
node --input-type=module <<'JS'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
const base = 'src/upstream/coss/'
const manifest = JSON.parse(readFileSync(base + 'manifest.json', 'utf8'))
for (const { path, sha256 } of manifest.files) {
  const actual = createHash('sha256').update(readFileSync(base + path)).digest('hex')
  if (actual !== sha256) throw new Error(path)
}
console.log(manifest.files.length)
JS
```

## 查实际使用

以 `#chat` 为例，先在 [Chat.jsx](../src/Chat.jsx) 找到 Thread、Composer、Sidebar 和 Toolbar 的 JSX，再查看各自的 import。别名 `@/components/atoms/` 和 `@/components/primitives/` 分别指向 Beautiful UI 的原件子目录。对照 [Vite 配置](../vite.config.mjs) 和 [App.jsx](../src/App.jsx) 的懒加载入口，用浏览器网络面板检查打开对话前后实际下载的资源。仅看到 CSS、注册表条目、导出语句或截图，无法证明某个交互来自指定上游。

构建时可把 [Rollup 模块清单](../vite.config.mjs)另存到仓库外的绝对路径。以下命令在临时目录中新建报告，构建产物仍按正常流程生成。

```sh
report_dir="$(mktemp -d /tmp/printroom-ui.XXXXXXXX)" &&
PRINTROOM_UI_AUDIT_FILE="$report_dir/modules.json" npm run build &&
printf '%s\n' "$report_dir/modules.json"
```

`modules` 记录 Rollup 在各分块中保留的项目代码，含路径、导出、导入方及 `renderedLength`。`packages` 按依赖汇总。长度不等于压缩传输大小。移植到页面内部的 Lobe UI 代码计入对应页面模块，核对来源时还需查该页的源码标注和适配清单。进入构建的模块可能只在特定路由或状态下加载。例如，要证明 AgentAvatar 实际显示，还需在对话请求等待期间查看渲染结果。视觉参考单列，不能用打包清单推断。

## 更新时怎么验

1. 注册表 URL 可能持续更新。逐项对照组件结构、依赖、许可和本地改动。核对受控字段、无障碍名称、焦点、深浅色和减少动态效果。
2. 在桌面和手机上试一次完整会话。检查中文选词、换行、发送、停止、恢复、模型预览、参数带入及最终确认。再验证按键操作、空库存和设备离线场景。
3. 执行 `npm run build` 后在 Bash 或 zsh 验证每份许可与源码一致。

```sh
for lib in coss beautiful-ui affect arc assistant-ui flowbite-icons; do
  cmp "src/ui/LICENSE.$lib" "dist/LICENSE.$lib.txt" || exit 1
done
cmp src/chat/Thread.Horizon.LICENSE dist/LICENSE.horizon-ui.txt || exit 1
cmp src/upstream/login/LICENSE.shadcn dist/LICENSE.shadcn.txt || exit 1
cmp src/upstream/login/LICENSE.primer dist/LICENSE.primer.txt || exit 1
cmp src/upstream/lobe/LICENSE dist/LICENSE.lobe.txt || exit 1
test -s dist/THIRD-PARTY-NOTICES.txt
```
