# 前端组件与来源

本文对应 Printroom 0.8.6 的源码。先查页面的导入和 JSX，再看[锁文件](../package-lock.json)、本地副本和许可。快照记录了拿到的文件，构建清单记录了打包的模块，实际交互还要在对应页面和状态下验证。[设计说明](design.md)列出各入口的操作与限制。

## Lobe UI 页面适配

[工作区](../src/ui/LobeRoot.jsx)加载 [Lobe UI 6.32.0](https://github.com/lobehub/lobe-ui/tree/27afdbfcd35a1537b792718391471e9cd5d545a2/src) 的主题、样式、ConfigProvider 和中文资源。登录表单独立加载。下表列出直接从 `@lobehub/ui` 导入的主要控件，包内路径与局部改编见[源码索引](../src/upstream/lobe/README.md)。

| 入口 | 直接导入 | 用户能看到的行为 |
| --- | --- | --- |
| [导航](../src/RoomShell.jsx)与[工作台](../src/Home.jsx) | SideNav、Avatar、Hotkey、Grid、Button、EntityCard、GuideCard、FollowUp | 切页和搜索，查看设备状态与库存，从上传、对话和工坊中选择入口 |
| [欢迎页](../src/chat/Welcome.jsx)与[侧栏](../src/chat/Sidebar.jsx) | Tabs、List、ConfigContext、Flexbox、Text、LayoutSidebar、LayoutSidebarInner、ListRow | 切换最近对话、推荐问题与工坊精选，打开最近话题、浏览会话分组 |
| [历史](../src/chat/History.jsx)、[同步](../src/chat/ConversationSync.jsx)与[工具栏](../src/chat/Toolbar.jsx) | SearchBar、EntityCard、ListRow、ChatHeader、ChatHeaderTitle、Segmented | 搜索与筛选话题、查看卡片摘要、取回账号副本、选择分享范围 |
| [输入](../src/chat/Composer.jsx)与[附件](../src/chat/Uploads.jsx) | ChatInputAreaInner、ChatInputActionBar、Button、Upload、SearchBar、ActionIcon | 选择助手、添加或查找模型、发送与停止 |
| [消息](../src/chat/Thread.jsx)和[头像](../src/chat/AssistantAvatar.jsx) | ChatItem、TextArea、Modal、FollowUp、LoadingDots、ComparisonTable | [原位编辑](../src/chat/question-editor.mjs)时按对话区高度给正文和按钮分配空间。进入编辑后才加载放大窗口，关闭窗口保留光标和修改。预览另一版时，[逐项比对](../src/chat/version-diff.mjs)这次提问涉及的模型与参数。 选择器和版本预览共用[模型库缓存](../src/model-updates.mjs)。跨页更新只发送变化信号，不传文件、名称或编号。猫、机器人和星形分别对应本地规则、Codex 和 Claude |
| [模型库](../src/ui/ModelLibrary.jsx)与[模型对照](../src/Chat.jsx) | Grid、Tag、FileTypeIcon、ScrollArea、移动端 ChatHeader、ComparisonTable | 预览文件，对照当前模型与本次结果的编号、尺寸和三角面数 |
| [工坊](../src/Workshop.jsx)、[指南](../src/Guide.jsx)、[耗材](../src/Materials.jsx) | EntityCard、Block、Grid、SearchBar、Tabs、Steps、GuideCard、Segmented、Empty | 找作品、核对来源与下载步骤、按用途选材、切换库存筛选和显示空结果 |
| [提交](../src/Submit.jsx)、[队列](../src/Queue.jsx)、[统计](../src/Metrics.jsx)、[设置](../src/Settings.jsx) | Descriptions、Badge、Statistic、Alert、Empty | 复核参数、查看任务状态与费用、检查通知设置 |

**头像与进度。** [助手头像](../src/chat/AssistantAvatar.jsx)按实际提供方选择 Lobe UI AgentAvatar 的造型。[欢迎页插画](../public/workshop/printmark.webp)另用项目自己的素材。[队列步骤](../src/Queue.jsx)移植 Lobe UI Steps 的阶段排列和连接线，状态取自本站任务。查看步骤不会更改打印顺序。

**发送按钮的来源。** [LobeHub 发送区](https://github.com/lobehub/lobehub/blob/7fe5e4ac83e42010ce5de657ac4c28c0aaeb7762/src/features/ChatInput/SendArea/SendButton.tsx)使用独立的 [Lobe Editor 7.4.1](https://github.com/lobehub/lobe-editor/tree/e6f7a0e96e503caa1c6bafb926ccb0a18b82db2e/src/react/SendButton)。[RuntimeSend](../src/chat/Composer.jsx)从后者移植圆形按钮和 SendIcon、StopIcon 的 SVG，用 Lobe UI Button 接入 assistant-ui 的发送与取消状态。只有附件时走表单提交，上传中另行取消。未引入编辑器运行时或分拆菜单。该移植单独保留 [MIT 声明](../src/chat/Composer.Editor.LICENSE)。

**主应用的边界。** [LobeHub 主应用社区许可](https://github.com/lobehub/lobehub/blob/7fe5e4ac83e42010ce5de657ac4c28c0aaeb7762/LICENSE)对开发并分发衍生作品另有授权要求。本站只对照其布局与操作，未打包主应用代码、角色或截图。Lobe UI 与 Lobe Editor 各自的 MIT 许可仅覆盖对应来源。

**消息与编辑。** [对话页](../src/Chat.jsx)通过 [useExternalStoreRuntime](https://www.assistant-ui.com/docs/runtimes/custom/external-store) 连接本站消息、运行状态和发送动作。锁定 `@assistant-ui/react` 0.15.44 与 `@assistant-ui/react-markdown` 0.14.29。ChatItem 的 `renderMessage` 接收本站渲染结果。Markdown 由 assistant-ui 处理，编辑用受控文本框。[Vite](../vite.config.mjs)替换 MessageContent 内对 EditableMessage 的引用，[兜底组件](../src/ui/LobeMessageFallback.jsx)只输出文本。升级时复查内部路径、代码块和编辑状态。

## Beautiful UI 的 37 个条目

[清单](../src/upstream/beautiful/manifest.json)记录 37 份注册表响应和 39 个解出的源文件，两者分别按 SHA-256 校验。[源文件索引](../src/upstream/beautiful/README.md)列出接口。[同步脚本](../scripts/sync-beautiful.mjs)生成 [Chat.tsx](../src/upstream/beautiful/Chat.tsx)、[ApprovalCard.tsx](../src/upstream/beautiful/ApprovalCard.tsx) 和主题。下表区分原件导入与本地移植。`agent-ask` 和 `agent-avatar` 只保留在快照中。

| 页面 | 原件 | 移植与行为 |
| --- | --- | --- |
| [主题](../src/upstream/beautiful/theme.css) | — | `foundation` 提取颜色、阴影、间距和动效，保留本站主题切换 |
| [登录](../src/Auth.jsx)与[设置](../src/Settings.jsx) | `button`、`shimmer`、`switch` | `credential-setup` 折叠说明，`automation-sentence` 选择通知渠道，`approval-expired` 提示邀请码已用完或已撤销 |
| [工作台](../src/Home.jsx)与[设备](../src/Printer3D.jsx) | — | `agent-screen` 取全屏控制，`recommendation-card` 选择建议，`insight-cards` 查看分段库存，`task-rows` 展开任务 |
| [对话](../src/Chat.jsx)与[侧栏](../src/chat/Sidebar.jsx) | `glide-menu` | `sidebar-nav` 收放侧栏，[`search`](https://www.beautifului.dev/r/search.json) 检索会话 |
| [输入框](../src/chat/Composer.jsx)与[附件](../src/chat/AttachmentPromptBar.jsx) | — | `chat-composer` 组合输入区，`prompt-bar` 选择附件。LiveText 来自 `stream-text`，显示听写片段和助手返回的[正文预览](agent.md#查看进度和停止等待) |
| [消息](../src/chat/Thread.jsx)和[打印上下文](../src/ui/ChatParts.jsx) | `entity-chip`、[工具栏](../src/chat/Toolbar.jsx)中的 `tool-logo` | `thinking-state` 只取等待标题和计时，`code-block` 显示代码，`tool-chips` 标注模型和参数，`context-cards` 展示实际数据 |
| [模型库](../src/ui/ModelLibrary.jsx)与[耗材库](../src/Materials.jsx) | `loading-state`、`value-pill` | `records-table` 排序，`filter-table` 过滤，`selection-actions` 带入材料，`segmented-control` 切换筛选 |
| [提交](../src/Submit.jsx)、[队列](../src/Queue.jsx)与[统计](../src/Metrics.jsx) | `fine-tune-card` | `approval-card` 复核参数，`flowchart` 显示阶段，`task-rows-plan` 展开进度，`diff-table` 对照预估和实绩 |
| [关联文件](../src/chat/Thread.jsx) | — | `streaming-text` 取 SourceChip 和来源展开列表，按模型编号列出输入与结果，只在有可关联文件时显示。未移植演示流或外部引用 |

模型库、聊天附件和工坊共用[本机预览](../src/ui/LocalFilePreview.jsx)。对话框使用 coss UI 的 Dialog 和 Button，预览复用站内 Three.js 查看器。[浏览器解析线程](../src/local-geometry.worker.mjs)和服务器调用[同一套几何解析函数](../src/mesh-reader.mjs)，两端分别限制文件大小和复杂度。

### 工坊和耗材速查

[对话的工坊入口](../src/chat/AttachmentPromptBar.jsx)沿用 coss Command 与已有的分段选择器，在同一处切换作品来源。[喷嘴与进料](../src/guides/HotendGuide.jsx)复用 coss Combobox 与 Beautiful UI Button。口径、热端和判定使用带行列标题的表格。文字和图标同时标出限制，窄屏保留每一列。

## 如何核对控件和数据

[模型预览](../src/ModelViewer.jsx)在 WebGL 画布外复用 coss Select 和 Button。全屏和原位共用同一渲染器与临时色。对话回答、附件和侧栏共用[配色与版本解析](../src/chat/preview-color.mjs)。试色选项只存在于预览，历史记录最多附带该次本地建模的示意色。

[输入区](../src/chat/Composer.jsx)沿用 assistant-ui 的键盘与提交逻辑。等待答复时关闭提交，保留文字输入。草稿只有一条时用 coss Button 直接取回，多条时沿用附件菜单的 Base UI Menu，选定后把焦点交还给输入框。[对话](../src/Chat.jsx)保留文字及通道信息，不把未发送的草稿写进历史。

[逐文件导入表](../src/upstream/lobe/README.md#直接导入)中的每一行都可沿链接回到调用文件。导入表和适配清单采用不同的核对方式。前者逐文件比对包路径，后者核对上游源码、用途和许可。运行 `node --test tests/export.test.mjs` 可发现路径改名、漏记新增调用或指向已删除的本地文件。页面是否正常工作，仍要在浏览器里操作。

| 入口 | 使用的源码 | 产品中的行为 |
| --- | --- | --- |
| [对话运行时](../src/Chat.jsx) | assistant-ui [外部状态示例](https://github.com/assistant-ui/assistant-ui/blob/051af3400680fbbdf0aa84365359320d0f903ac3/examples/with-external-store/app/MyRuntimeProvider.tsx)、[历史示例](https://github.com/assistant-ui/assistant-ui/blob/051af3400680fbbdf0aa84365359320d0f903ac3/examples/recipe-chat-history/app/page.tsx)和[快捷键](../src/upstream/assistant/thread-shortcuts.ts) | AssistantRuntimeProvider 和 useExternalStoreRuntime 接 [Printroom 本地会话](../src/chat-history.mjs)。服务端仍使用本站 API |
| [侧栏](../src/chat/Sidebar.jsx) | Beautiful UI [SidebarNav](https://www.beautifului.dev/r/sidebar-nav.json) 的 GlideGroup 与菜单交互，直接导入 [GlideMenu](../src/upstream/beautiful/raw/components/primitives/GlideMenu.tsx) | 换成真实会话，Lucide 图标与 affectUI Kbd。coss Drawer 与 Menu 处理窄屏和菜单。[日期分组](../src/upstream/assistant/useStartOfToday.ts)改编自 assistant-ui thread-list.aui.tsx |
| [历史管理](../src/chat/History.jsx) | Beautiful UI [SearchList](../src/upstream/beautiful/raw/components/primitives/SearchList.tsx) 的空态与导航，Lobe UI SearchBar、EntityCard，coss Dialog、Select、Switch | 中文输入法、标题与全文搜索、按项目或附件筛选、批量置顶与移动、归档、分支和隐私选项 |
| [工具栏](../src/chat/Toolbar.jsx) | coss Toolbar、Menu、Dialog，Beautiful UI GlideMenu，affectUI Badge，Arc UI [copy-button](https://uiarc.dev/r/copy-button.json) 的 use-copy-feedback | 查看目录和上下文。助手菜单在输入区。分享前可调整范围、检查文字或导出 |
| [输入与附件](../src/chat/Composer.jsx) | [ChatComposer](https://www.beautifului.dev/r/chat-composer.json) 的 [TSX 适配版](../src/upstream/beautiful/Chat.tsx)，assistant-ui ComposerPrimitive，Base UI Menu 与 Popover | 发送、停止、斜杠指令与可用时的语音转写。用当前文件和请求状态替换演示流程 |
| [消息流](../src/chat/Thread.jsx) | assistant-ui [Thread、Markdown、TooltipIconButton](https://github.com/assistant-ui/assistant-ui/tree/051af3400680fbbdf0aa84365359320d0f903ac3/packages/ui/src/components/react/assistant-ui/elements) 与 [复制钩子](https://github.com/assistant-ui/assistant-ui/blob/051af3400680fbbdf0aa84365359320d0f903ac3/packages/ui/src/hooks/use-copy-to-clipboard.ts) 的适配，直接使用 ThreadPrimitive、MessagePrimitive、ActionBarPrimitive 和 MarkdownTextPrimitive | ChatItem 承载每条消息，模型预览、草稿和重试操作随分支切换 |
| [回复外观](../src/chat/Thread.css) | Horizon AI Template Free [MessageBox.tsx](https://github.com/horizon-ui/chatgpt-ai-template/blob/6e3bdb1f8d29f2a804760eca086d01377c626ec9/src/components/MessageBox.tsx) 和 [app/page.tsx](https://github.com/horizon-ui/chatgpt-ai-template/blob/6e3bdb1f8d29f2a804760eca086d01377c626ec9/app/page.tsx#L337-L356) | 改编输出判定、消息容器、行高与横向布局，替换 Chakra 样式，手机改为标题栏，Markdown 仍由 assistant-ui 渲染 |
| [消息等待](../src/chat/Thread.jsx) | [AssistantAvatar](../src/chat/AssistantAvatar.jsx) 通过 PrintMark 调用 Lobe UI AgentAvatar，配合 LoadingDots | 按实际渠道标明助手与等待时间，分句展示支持此功能的正文预览 |
| [设备与草稿](../src/ui/ChatParts.jsx) | Beautiful UI [ContextCards](https://www.beautifului.dev/r/context-cards.json)、[EntityChip](https://www.beautifului.dev/r/entity-chip.json)，coss Card、Checkbox、Table、Popover，以及基于 assistant-ui 适配的共用 TooltipIconButton | 设备与库存摘要、建议参数和复核入口。模型与实际料卷以站点数据为准 |

## 从登录到交付

| 入口 | 使用的源码 | 产品中的行为 |
| --- | --- | --- |
| [登录与注册](../src/Auth.jsx) | [shadcn/ui login-02 和 Primer FormControl](../src/upstream/login/README.md)、coss CardFrame、Card、CardPanel、CardFrameFooter 和 p-input-9、Beautiful UI CredentialSetup 的 Fold。直接使用 Button、Shimmer、affectUI IconButton 与 Arc PasswordStrength | 分栏布局、登录后目的地选择、字段校验、机型切换、邀请码和可选 Google 登录。账号规则由服务端校验 |
| [设置](../src/Settings.jsx) | coss Tabs、Form、Field、Table、Collapsible、AlertDialog，Beautiful UI Switch、EntityChip、ValuePill，affectUI [OtpInput](https://www.affectui.com/r/otp-input.json) | 使用 Arc [useCopyFeedback](../src/upstream/arc/use-copy-feedback.ts) 提示复制结果，改编 Beautiful UI CredentialSetup 折叠区与 RecordsTable 排序 |
| [工作台](../src/Home.jsx) | 改编 Beautiful UI RecommendationCard、TaskRows 与 InsightCards 的分段图。affectUI SegmentedControl、Arc AnimatedCounter 与 StatusDot、coss Group、Menu、Card 与 Progress | [料盘](../src/Reel.jsx)和色卡展示所选款，区分库存、实机和手动登记。折叠行显示实际队列状态 |
| [工坊导入](../src/Workshop.jsx) | 改编自 Beautiful UI 的 [SegmentedControl](../src/ui/SegmentedControl.jsx)、coss Dialog、Collapsible、Input、Checkbox、Lucide 图标 | 区域筛选、继续导入和本机来源记录。类目图标不代表作者作品图片 |
| [模型库](../src/ui/ModelLibrary.jsx) | 改编 Beautiful UI SearchList、RecordsTable 和 SegmentedControl，直接引入 ValuePill、GlideMenu 和 LoadingState。另用 Arc FileDropzone、affectUI EmptyState、coss AlertDialog 与 Progress | 选择模型、搜索与排序、上传进度和删除确认 |
| [选材指南](../src/Guide.jsx) | [搜索框](../src/guides/SearchField.jsx)改编 Beautiful UI SearchList，[主题卡](../src/guides/RecommendationCard.tsx)改编 RecommendationCard。直接使用其 Button、GlideMenu、coss Checkbox、Arc Progress 及 affectUI EmptyState | 按用途查参考材料和兼容条件，显示已勾选步骤，调用 Arc `useCopyFeedback` 复制命令 |
| [耗材库](../src/Materials.jsx) | Beautiful UI [FilterTable](../src/guides/FilterTable.jsx) 与 [SelectionActions](../src/guides/SelectionActions.jsx) 的适配，直接使用 Button 和 EntityChip。另用 coss Form、Select、ToggleGroup、Popover 和 Dialog，Arc StatusDot、affectUI IconButton 和 EmptyState | 按当前库存计数，带选材结果去对话。[FilterMenu](../src/guides/FilterMenu.tsx) 改编自 [affectUI](https://github.com/flohoeller/affectui/blob/56584e1463c86174d9d205862347fe1eaefc5ab2/components/filter-menu.tsx)，加入中文及键盘焦点处理 |
| [队列](../src/Queue.jsx) | 改编 Beautiful UI ApprovalCard、TaskRows、TaskRowsPlan 和 FilterTable。直接引用 GlideMenu、ValuePill、coss Progress、AlertDialog、SegmentedControl、affectUI EmptyState 和 Arc StatusDot | 用真实的可见任务计数、进度和审批动作取代演示计时。用 Arc `writeClipboard` 复制任务编号，关键操作需明确确认 |
| [Studio 预切回执](../src/StudioReceipt.jsx) | 改编 Beautiful UI DiffTable 的表头、列与差异行，直接使用 ValuePill 和 coss Button、Checkbox | 对照用时、用量与参数，[按账面余量提示缺口](../src/queue-review.mjs)。经机主确认后仅采用预计时长 |
| [成本统计](../src/Metrics.jsx) | 改编 Beautiful UI InsightCards、FilterTable、RecordsTable 和 [DiffTable](https://www.beautifului.dev/r/diff-table.json)，直接引用其 ValuePill 与 LoadingState、coss Dialog 和 Field、Arc Progress、affectUI Badge 与 EmptyState | 机主首次打开空页可直接试算，有任务后用 coss Collapsible 展开同一张本地试算表。预估与实绩只比较双方都有记录的项目，零值参与对比 |

## 其他源码与资源

- **长回复。** [Thread](../src/chat/Thread.jsx) 和[预览切分](../src/chat/reply.mjs)改编自 coss UI 的 [ChatCollapsibleMessage](https://github.com/cosscom/ui/blob/30e2d2bc4fdfa71087dd9d14cb309323023e7fd2/apps/ui/registry/default/chat/chat-collapsible-message.tsx) 与 [splitChatMessagePreview](https://github.com/cosscom/ui/blob/30e2d2bc4fdfa71087dd9d14cb309323023e7fd2/apps/ui/registry/default/chat/lib/split-chat-message-preview.ts)。折叠预览照顾组合字符，复制保留全文。回复容器和行高另参考并改编 [Horizon Free MessageBox](https://github.com/horizon-ui/chatgpt-ai-template/blob/6e3bdb1f8d29f2a804760eca086d01377c626ec9/src/components/MessageBox.tsx)。
- **导航和表单。** [coss 清单](../src/upstream/coss/manifest.json)记录基础控件和主题。[耗材筛选](../src/guides/FilterMenu.tsx)改编自 [affectUI FilterMenu](https://github.com/flohoeller/affectui/blob/56584e1463c86174d9d205862347fe1eaefc5ab2/components/filter-menu.tsx)。[设置](../src/Settings.jsx)使用 affectUI OtpInput 与 [Arc 复制反馈](../src/upstream/arc/use-copy-feedback.ts)。
- **登录与注册。** [登录清单](../src/upstream/login/manifest.json)记录 shadcn/ui login-02 的双栏结构与 Primer FormControl 的字段关联。[Auth](../src/Auth.jsx)适配 [coss 密码框](https://github.com/cosscom/ui/blob/30e2d2bc4fdfa71087dd9d14cb309323023e7fd2/apps/ui/public/r/p-input-9.json)、[Arc SignIn](https://github.com/kuratlielia/uiarc/blob/8302b52ed9dc79ae7ca699b158a98dfdf09656f7/public/r/sign-in.json) 的邮箱域名纠错和密码强度提示。Google 标识受[官方品牌规范](https://developers.google.com/identity/branding-guidelines)约束。
- **长图。** [分享面板](../src/chat/Toolbar.jsx)按需加载 [snapDOM 2.24.10](https://unpkg.com/@zumer/snapdom@2.24.10/package.json)，用 `snapdom.toBlob` 导出核对过的预览卡片。超限时可改用打印为 PDF。
- **对话建议图标。** [欢迎页](../src/chat/Welcome.jsx)的料盘和 H3C 图标各占 24 × 24 CSS 像素，使用最长边 96 像素的 WebP。原图保留给大图和设备详情。更新图标时，用 `cwebp -q 94 -m 6 -alpha_q 100 -sharp_yuv -metadata none` 分别将 `public/spool-white.png` 缩至宽 96 像素、`public/h3c-studio.webp` 缩至高 96 像素，保持宽高比，并核对[出库哈希](../scripts/export-public.mjs)。
- **三维视图。** [模型预览](../src/ModelViewer.jsx)使用 Three.js。[设备视角控件](../src/ui/PrinterViewIcons.jsx)移植 [Flowbite 的 refresh 与 undo 图标](https://github.com/themesberg/flowbite-icons/tree/4f85985690fdd553e029f7415d90d32142bb5452/src/outline/arrows)。
- **模型授权。** [站内目录](workshop-catalog.md)有 8 件 MIT 原创模型、1 组 CC0 棋子和 19 件 CC0 Grab3D 模型。[MakerWorld 索引](makerworld-sources.md)仅收录链接与检索信息。[开放馆藏](open-catalog.md)按需查询。模型授权和组件许可分开核对。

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
| [Lobe Editor 7.4.1](https://github.com/lobehub/lobe-editor/blob/e6f7a0e96e503caa1c6bafb926ccb0a18b82db2e/LICENSE) | [LobeHub](../src/chat/Composer.Editor.LICENSE) | LICENSE.lobe-editor.txt |

以上十一份文件均收录 MIT 条款。Lobe UI 文件包含上游及其引用的 CopilotKit 两份声明，应完整保留。分发源码时保留对应的版权声明和许可全文。分发网页时保留 [Vite](../vite.config.mjs) 生成的许可文本和 npm 依赖清单 THIRD-PARTY-NOTICES.txt。CLI、MCP 与 Skill 的独立包不含这些网页组件。

[Horizon AI](https://dribbble.com/shots/21798539-Introducing-Horizon-AI-Template-Create-outstanding-AI-SaaS-Apps) 与 [Flowbite Icons](https://dribbble.com/shots/21823230-Flowbite-Icons-430-free-solid-and-outline-SVG-icons) 的 Dribbble 作品页用于发现项目。实际复用范围限于上表两个固定源码版本的 MIT 文件。未引入展示截图、设计稿、PRO 资源或其他作品。

[Kaze](https://kaze.build/) 仅参考布局和留白，未确认其网站素材有可再分发授权。[Mobbin](https://mobbin.com/terms) 仅比较流程。项目未从这两站复制源码或素材，也未包含 Arc Pro。详见[交互选型](design.md)。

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

`modules` 记录 Rollup 在各分块中保留的项目代码，含路径、导出、导入方及 `renderedLength`。`packages` 按依赖汇总。长度不等于压缩传输大小。移植到页面内部的 Lobe UI 代码计入对应页面模块，核对来源时还需查该页的源码标注和适配清单。进入构建的模块可能只在特定路由或状态下加载。要确认头像和等待提示，还需在请求处理中查看渲染结果。视觉参考单列，不能用打包清单推断。

## 核对登录页来源

[登录清单](../src/upstream/login/manifest.json)中 `upstream` 列出八份上游文件的固定 URL 和 SHA-256，含两份许可。shadcn/ui 的 login-02 提供双栏、登录表单和第三方登录入口的组织方式。0.7 的卡片分区另参考同一修订的 [login-03 表单](https://github.com/shadcn-ui/ui/blob/b37b8de86abf8da35698ac8a0249118959330ed6/apps/v4/registry/bases/base/blocks/login-03/components/login-form.tsx)，用 coss CardHeader 和 CardPanel 组织标题、说明与表单。该结构参考未列入八份固定文件。Primer React 的 FormControl 提供标签、描述、错误和字段 ID 的关联及横向复选布局。改编见 [Auth.jsx](../src/Auth.jsx) 和 [Auth.css](../src/Auth.css)，不加载示例站点的账号服务或媒体。密码框另用 [coss p-input-9](https://github.com/cosscom/ui/blob/30e2d2bc4fdfa71087dd9d14cb309323023e7fd2/apps/ui/public/r/p-input-9.json)。Google 标识按[官方品牌说明](https://developers.google.com/identity/branding-guidelines)使用，商标另受品牌规范约束。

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
cmp src/chat/Composer.Editor.LICENSE dist/LICENSE.lobe-editor.txt || exit 1
test -s dist/THIRD-PARTY-NOTICES.txt
```
