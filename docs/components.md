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

## 对话与建模

| 入口 | 使用的源码 | 产品中的行为 |
| --- | --- | --- |
| [对话运行时](../src/Chat.jsx) | assistant-ui [外部状态示例](https://github.com/assistant-ui/assistant-ui/blob/051af3400680fbbdf0aa84365359320d0f903ac3/examples/with-external-store/app/MyRuntimeProvider.tsx)、[历史示例](https://github.com/assistant-ui/assistant-ui/blob/051af3400680fbbdf0aa84365359320d0f903ac3/examples/recipe-chat-history/app/page.tsx)和[快捷键](../src/upstream/assistant/thread-shortcuts.ts) | AssistantRuntimeProvider 和 useExternalStoreRuntime 接 [Printroom 本地会话](../src/chat-history.mjs)。服务端仍使用本站 API |
| [侧栏](../src/chat/Sidebar.jsx) | Beautiful UI [SidebarNav](https://www.beautifului.dev/r/sidebar-nav.json) 的 GlideGroup、RailButton、历史行及动画，直接导入 [GlideMenu](../src/upstream/beautiful/raw/components/primitives/GlideMenu.tsx) | 换成真实会话，Lucide 图标与 affectUI Kbd。coss Drawer 与 Menu 处理窄屏和菜单。[日期分组](../src/upstream/assistant/useStartOfToday.ts)改编自 assistant-ui thread-list.aui.tsx |
| [历史管理](../src/chat/History.jsx) | Beautiful UI [SearchList](../src/upstream/beautiful/raw/components/primitives/SearchList.tsx) 的输入、清除、空态与导航，coss Dialog、Input、Switch | 中文输入法、标题和正文搜索、置顶、归档、分支与隐私选项 |
| [工具栏](../src/chat/Toolbar.jsx) | coss Toolbar、Menu、Dialog，Beautiful UI GlideMenu，affectUI Badge，Arc UI [copy-button](https://uiarc.dev/r/copy-button.json) 的 use-copy-feedback | 查看上下文、切换助手。分享时先编辑本地文本，再主动复制或下载 |
| [输入与附件](../src/chat/Composer.jsx) | [ChatComposer](https://www.beautifului.dev/r/chat-composer.json) 的 [TSX 适配版](../src/upstream/beautiful/Chat.tsx)，assistant-ui ComposerPrimitive，Base UI Menu 与 Popover | 发送、停止、斜杠指令与可用时的语音转写。用当前文件和请求状态替换演示流程 |
| [消息流](../src/chat/Thread.jsx) | assistant-ui [Thread、Markdown、TooltipIconButton](https://github.com/assistant-ui/assistant-ui/tree/051af3400680fbbdf0aa84365359320d0f903ac3/packages/ui/src/components/react/assistant-ui/elements) 与 [复制钩子](https://github.com/assistant-ui/assistant-ui/blob/051af3400680fbbdf0aa84365359320d0f903ac3/packages/ui/src/hooks/use-copy-to-clipboard.ts) 的适配，直接使用 ThreadPrimitive、MessagePrimitive、ActionBarPrimitive 和 MarkdownTextPrimitive | 组合 Beautiful UI UserBubble、coss Tooltip，与模型预览、草稿及重试动作连接 |
| [回复外观](../src/chat/Thread.css) | Horizon AI Template Free [MessageBox.tsx](https://github.com/horizon-ui/chatgpt-ai-template/blob/6e3bdb1f8d29f2a804760eca086d01377c626ec9/src/components/MessageBox.tsx) 和 [app/page.tsx](https://github.com/horizon-ui/chatgpt-ai-template/blob/6e3bdb1f8d29f2a804760eca086d01377c626ec9/app/page.tsx#L337-L356) | 改编输出判定、消息容器、行高、圆形标志与横向布局，替换 Chakra 样式，手机改为标题栏，Markdown 仍由 assistant-ui 渲染 |
| [消息等待](../src/chat/Thread.jsx) | 直接使用 Beautiful UI [AgentAvatar](../src/upstream/beautiful/raw/components/primitives/AgentAvatar.tsx) 的 AgentFace、AVATAR_CSS | Thread 把头像传给 ChatParts 的 Working。没有自定义指示器时回退为 affectUI Spinner，状态文字单独播报 |
| [设备与草稿](../src/ui/ChatParts.jsx) | Beautiful UI [ContextCards](https://www.beautifului.dev/r/context-cards.json)、[EntityChip](https://www.beautifului.dev/r/entity-chip.json)，coss Card、Checkbox、Table、Popover，以及基于 assistant-ui 适配的共用 TooltipIconButton | 设备与库存摘要、建议参数和复核入口。模型与实际料卷以站点数据为准 |
| [打印参数](../src/Submit.jsx) | 直接使用 Beautiful UI [FineTuneCard](../src/upstream/beautiful/raw/components/primitives/FineTuneCard.tsx)、EntityChip 及[可控 ApprovalCard](../src/upstream/beautiful/ApprovalCard.tsx)，coss NumberField、Slider、Switch、Form 和 Dialog，Arc FileDropzone 与 StatusDot | 参数微调、材料选择、模型上传和最终复核。打印机与喷嘴限制仍由提交校验负责 |
| [模型预览](../src/ModelViewer.jsx) | coss Button 和 SegmentedControl、affectUI IconButton | 视角切换、缩放、线框和复位，几何绘制依赖 Three.js |
| [设备旋转](../src/Printer3D.jsx) | [PrinterViewIcons](../src/ui/PrinterViewIcons.jsx) 将 Flowbite Icons 的 [refresh.svg 和 undo.svg](https://github.com/themesberg/flowbite-icons/tree/4f85985690fdd553e029f7415d90d32142bb5452/src/outline/arrows) 路径转为 JSX | 旋转提示和视角复位。三维设备模型独立制作 |

## 从登录到交付

| 入口 | 使用的源码 | 产品中的行为 |
| --- | --- | --- |
| [登录与注册](../src/Auth.jsx) | 改编 coss [p-card-3](https://github.com/cosscom/ui/blob/30e2d2bc4fdfa71087dd9d14cb309323023e7fd2/apps/ui/public/r/p-card-3.json)、[p-input-9](https://github.com/cosscom/ui/blob/30e2d2bc4fdfa71087dd9d14cb309323023e7fd2/apps/ui/public/r/p-input-9.json)、Beautiful UI [CredentialSetup](https://www.beautifului.dev/r/credential-setup.json) 的 Fold。直接引用其 Button、Shimmer，affectUI IconButton、Arc [PasswordStrength](https://uiarc.dev/r/password-strength.json) | 中文表单、机型切换、主题、邀请码和可选 Google 登录，账号规则由服务端校验 |
| [设置](../src/Settings.jsx) | coss Tabs、Form、Field、Table、Collapsible、AlertDialog，Beautiful UI Switch、EntityChip、ValuePill，affectUI [OtpInput](https://www.affectui.com/r/otp-input.json) | 使用 Arc [useCopyFeedback](../src/upstream/arc/use-copy-feedback.ts) 提示复制结果，改编 Beautiful UI CredentialSetup 折叠区与 RecordsTable 排序 |
| [工作台](../src/Home.jsx) | Beautiful UI ChatComposer，改编 RecommendationCard、TaskRows 与 InsightCards 的分段图。affectUI SegmentedControl、Arc AnimatedCounter 与 StatusDot、coss Card 与 Progress | 选材建议可以带入草稿。折叠行显示实际队列状态，去除模拟进度 |
| [模型库](../src/ui/ModelLibrary.jsx) | 改编 Beautiful UI SearchList、RecordsTable 和 SegmentedControl，直接引入 ValuePill、GlideMenu 和 LoadingState。另用 Arc FileDropzone、affectUI EmptyState、coss AlertDialog 与 Progress | 选择模型、搜索与排序、上传进度和删除确认 |
| [选材指南](../src/Guide.jsx) | [搜索框](../src/guides/SearchField.jsx)改编 Beautiful UI SearchList，[主题卡](../src/guides/RecommendationCard.tsx)改编 RecommendationCard。直接使用其 Button、GlideMenu、coss Checkbox、Arc Progress 及 affectUI EmptyState | 按用途查参考材料和兼容条件，显示已勾选步骤，调用 Arc `writeClipboard` 复制命令 |
| [耗材库](../src/Materials.jsx) | Beautiful UI [FilterTable](../src/guides/FilterTable.jsx) 与 [SelectionActions](../src/guides/SelectionActions.jsx) 的适配，直接使用 Button 和 EntityChip。另用 coss Form、Select 和 Dialog，Arc StatusDot、affectUI EmptyState | 按当前库存计数，带选材结果去对话。affectUI [FilterMenu](https://www.affectui.com/r/filter-menu.json) 的分类选择与移除标签交给实际筛选状态 |
| [队列](../src/Queue.jsx) | 改编 Beautiful UI ApprovalCard、TaskRows、TaskRowsPlan 和 FilterTable。直接引用 GlideMenu、ValuePill、coss Progress、AlertDialog、SegmentedControl、affectUI EmptyState 和 Arc StatusDot | 用真实的可见任务计数、进度和审批动作取代演示计时。用 Arc `writeClipboard` 复制任务编号，关键操作需明确确认 |
| [Studio 预切回执](../src/StudioReceipt.jsx) | 改编 Beautiful UI DiffTable 的表头、列与差异行，直接使用 ValuePill 和 coss Button、Checkbox | 对照用时、用量与参数，经机主确认后仅采用预计时长 |
| [成本统计](../src/Metrics.jsx) | 改编 Beautiful UI InsightCards、FilterTable、RecordsTable 和 [DiffTable](https://www.beautifului.dev/r/diff-table.json)，直接引用其 ValuePill 与 LoadingState、coss Dialog 和 Field、Arc Progress、affectUI Badge 与 EmptyState | 机主对照预估与实绩。缺少任一方数值的项不参与差异计算，明确的零值参与对比 |

## 基础组件

- [应用入口](../src/App.jsx)用 coss Toast 管理临时通知、affectUI Spinner 提示等待，按需加载[工作区](../src/RoomShell.jsx)。它直接引用 coss [Sidebar](../src/upstream/coss/ui/sidebar.tsx) 和 [Avatar](../src/upstream/coss/ui/avatar.tsx)，其余页面可通过[统一导出](../src/ui/coss.jsx)使用同一份组件。这里也保留用于原生表单提交的 ComposerSubmit。统一导出不代表每个控件都在页面渲染。
- [coss 同步脚本](../scripts/sync-coss.mjs)对应[项目清单](../src/upstream/coss/manifest.json)。archiveSha256 校验上游压缩包，files 校验项目中的适配文件，含[主题映射](../src/upstream/coss/theme.css)。
- [Beautiful UI 同步脚本](../scripts/sync-beautiful.mjs)生成 [Chat.tsx](../src/upstream/beautiful/Chat.tsx)、[ApprovalCard.tsx](../src/upstream/beautiful/ApprovalCard.tsx) 及主题，详见[适配说明](../src/upstream/beautiful/README.md)。保留用户气泡、输入壳和上下文卡等，使用应用数据替换演示状态。改动适配时同时维护生成规则。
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

这些适配源码使用 MIT 许可。分发源码时保留对应的版权声明和许可全文。分发网页时保留 [Vite](../vite.config.mjs) 生成的许可文本和 npm 依赖清单 THIRD-PARTY-NOTICES.txt。CLI、MCP 与 Skill 的独立包不含这些网页组件。

[Horizon AI](https://dribbble.com/shots/21798539-Introducing-Horizon-AI-Template-Create-outstanding-AI-SaaS-Apps) 与 [Flowbite Icons](https://dribbble.com/shots/21823230-Flowbite-Icons-430-free-solid-and-outline-SVG-icons) 的 Dribbble 作品页用于发现项目。实际复用范围限于上表两个固定源码版本的 MIT 文件。未引入展示截图、设计稿、PRO 资源或其他作品。

[Kaze](https://kaze.build/) 仅参考布局和留白，未确认其网站素材有可再分发授权。[Mobbin](https://mobbin.com/terms) 仅比较流程。项目未从这两站复制源码或素材，也未包含 Arc Pro。详见[交互选型](design.md)。

## 核对登录示例

两份 coss 示例只移植表单区域。下表对应固定提交原始 JSON 的字节摘要，可用 `shasum -a 256` 与下载文件对照。

| 路径 | SHA-256 |
| --- | --- |
| apps/ui/public/r/p-card-3.json | `4280aeeed2df2d3719a73ec3ff424647171093daef15578fbc9ee66ca13e4fbc` |
| apps/ui/public/r/p-input-9.json | `d8d281699792503ae9b3af8db31a605e98fc9b1d2e0cee8a0fc999ff11c2994d` |

## 校验原件

在仓库根目录运行以下命令。脚本只读本地文件，不请求网络，不执行注册表内代码。如需检查上游变化，单独保存各条目 URL 返回的原始响应再与条目摘要比较。重新排版 JSON 会改变摘要。[公开导出脚本](../scripts/export-public.mjs)另行校验两份清单。更新时先审查变动的源码和许可，再更新清单及导出器中的摘要。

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

`modules` 记录 Rollup 在各分块中保留的项目代码，含路径、导出、导入方及 `renderedLength`。`packages` 按依赖汇总。长度不等于压缩传输大小。进入构建的模块可能只在特定路由或状态下加载。例如，要证明 AgentFace 实际显示，还需在对话请求等待期间查看渲染结果。视觉参考单列，不能用打包清单推断。

## 更新时怎么验

1. 注册表 URL 可能持续更新。逐项对照组件结构、依赖、许可和本地改动。核对受控字段、无障碍名称、焦点、深浅色和减少动态效果。
2. 在桌面和手机上试一次完整会话。检查中文选词、换行、发送、停止、恢复、模型预览、参数带入及最终确认。再验证按键操作、空库存和设备离线场景。
3. 执行 `npm run build` 后在 Bash 或 zsh 验证每份许可与源码一致。

```sh
for lib in coss beautiful-ui affect arc assistant-ui flowbite-icons; do
  cmp "src/ui/LICENSE.$lib" "dist/LICENSE.$lib.txt" || exit 1
done
cmp src/chat/Thread.Horizon.LICENSE dist/LICENSE.horizon-ui.txt || exit 1
test -s dist/THIRD-PARTY-NOTICES.txt
```
