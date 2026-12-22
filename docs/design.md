# Printroom 的交互与复用决策

第一次来的人通常只有三个问题。手里的模型能不能打，有哪些颜色，什么时候能拿到。首页按这个顺序给出上传入口、机器与材料状态、等待预估。知道想要什么但还没有模型时，从[对话页](../src/Chat.jsx)开始。也可从[创意工坊](workshop.md)选模型。三条路径共用提交页，最后由机主核对切片和机器。

以下按源码核对。实际设备、发信与在线推理仍取决于站点配置。共享场景见[产品说明](product.md)，运行流程见[队列与交接](queue.md)，实现建议见文末。

## ChatGPT Web 常见操作对照

下表按操作核对 Printroom 0.6 的网页实现。官方帮助页说明参考产品的行为，不提供其界面源码。Printroom 使用的开源组件、版本及改动见[组件来源](components.md)，本地操作见[对话手册](agent.md)。具体功能随浏览器、站点配置和账号权限变化。

| 参考入口 | Printroom 可以做什么 | 核对边界 |
| --- | --- | --- |
| [检索与导航](https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt) | 侧栏新建、右击菜单、F2 改名、按项目筛选，搜索标题、正文和模型名，⌘/Ctrl + K 打开搜索。窄屏用抽屉 | 搜索当前浏览器保留的会话，模型名来自本人当前模型库，文件内容不建全文索引 |
| [置顶与分支](https://help.openai.com/en/articles/6825453-chatgpt-release-notes) · [LibreChat 分支](https://www.librechat.ai/docs/features/fork) | 置顶、重命名、在指定回复处分支，原对话保留 | 独立对话适合比较两套参数。只有本地仍保留的消息可分支。普通会话的未发送草稿仅在当前页面暂存 |
| [归档与删除](https://help.openai.com/en/articles/8809935-deleting-and-archiving-chats-in-chatgpt) | 搜索结果批量管理，归档可恢复，删除前确认 | 会话、模型文件和打印任务各自管理。清空历史不会撤销任务 |
| [临时对话](https://help.openai.com/en/articles/8914046-temporary-chat-faq) | 临时对话跳过浏览器历史。普通对话可选择保留 30 天 | 保存设置独立于登录期限。临时模式仍可上传文件，不改变外部服务的数据处理方式 |
| [文件库](https://help.openai.com/en/articles/20001052-using-library-to-manage-files-in-chatgpt) | `@` 引用个人模型，拖入或粘贴多个文件后逐份上传，选一件追问 | 只收 STL、OBJ、几何 3MF，每个最多 80 MiB。对话一次围绕一个模型 |
| [代码块](https://help.openai.com/en/articles/20001246-working-with-writing-blocks-and-code-blocks-in-chatgpt) · [assistant-ui 消息流](https://www.assistant-ui.com/docs/primitives/thread) | Markdown、复制代码、引用选文、编辑问题、重新生成回复 | 原位修改和重新生成需确认，可在消息旁切换版本。代码只展示，不可直接操作设备 |
| [语音](https://help.openai.com/en/articles/20001274-chatgpt-voice) | 支持的浏览器可选中文听写和本地中文朗读 | 听写可能经浏览器在线识别，需要检查文字再发送。暂不支持双向实时语音或屏幕共享 |
| [分享](https://help.openai.com/en/articles/7925741-sharing-conversations-and-scheduled-tasks-in-chatgpt) | 选择完整对话或最近回复，复核后复制或导出文本、Markdown、JSON、PNG 长图，通过浏览器打印为 PDF | 不创建公开链接。模型权限、任务可见性和临时对话分别控制 |
| [项目](https://help.openai.com/en/articles/10169521-projects-in-chatgpt) · [工具](https://help.openai.com/en/articles/20001275-agentic-tools-in-chatgpt) | 模型库、库存、排队和切片参数构成打印上下文。可选助手按站点配置显示 | 未提供跨设备对话同步、通用联网搜索、共享项目空间或任意代码执行。模型修改受几何操作和站点权限限制 |

## 视觉和操作差距

| 对照界面 | 0.6 实现 | 仍有差距 |
| --- | --- | --- |
| LobeHub 首页 [浅色](https://hub-apac-1.lobeobjects.space/images/home/overview-cao-light.webp) · [深色](https://hub-apac-1.lobeobjects.space/images/home/overview-cao-dark.webp) | [欢迎页](../src/chat/Welcome.jsx)在输入区上方展示问候和抱着料盘的[原创猫咪](../public/workshop/printmark.webp)，下方显示机器简报和最近话题或引导问题。消息小头像通过 [PrintMark](../src/ui/PrintMark.jsx) 调用 Lobe UI 的猫形 AgentAvatar | 本站聚焦一台打印机。没有多智能体工作区、通用应用商店或跨设备同步 |
| [Lobe UI 消息源码](https://github.com/lobehub/lobe-ui/tree/27afdbfcd35a1537b792718391471e9cd5d545a2/src/chat) | 用户与助手共用原版 ChatItem，ChatHeader 和输入操作栏直接从包内导入。消息正文由 assistant-ui 渲染，附件展示三维模型 | [进度流](agent.md#查看进度和停止等待)展示等待、校验、建模和保存等阶段。正文校验完成后整体显示，不逐字输出 |
| [LobeHub 话题管理](https://lobehub.com/docs/usage/agent/topic) | 项目筛选、排序、对话目录，宽屏可在[右侧只读对照另一话题](agent.md#并排对照话题) | 只有主对话能发送消息，右栏与模型预览互斥。临时对话和窄屏不开放对照 |
| [ChatGPT 的对话、项目与文件搜索](https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt) | 在本地话题内搜索和定位，原位修改后保留不同路线 | 项目是个人分组，不同步共享文件夹或项目指令。支持有界的模型修改，不提供任意文件分析或通用工具执行 |

[LobeHub 的依赖清单](https://github.com/lobehub/lobehub/blob/canary/package.json)也使用 `@zumer/snapdom`。Printroom 的[分享预览](../src/chat/Toolbar.jsx)按需加载该库，在浏览器中将已复核的文字排成 PNG。它只取主对话当前版本或最近回复，不截取页面、侧栏、三维预览或附件。自动遮盖可能漏掉敏感信息。长对话超出画布限制时可改用 PDF。本站不托管公开分享页。

[组件库许可](../src/upstream/lobe/LICENSE)与 [LobeHub 主应用许可](https://github.com/lobehub/lobehub/blob/canary/LICENSE)分别核对。使用 MIT 组件不意味着获得主应用源码、品牌和插图的再分发许可。ChatGPT 的帮助页用于核对可见操作，未使用其网站源码。

## 四种对话实现的取舍

用同一件模型比较两种材料时，先决定要保留哪部分记录。下表中只有 assistant-ui 示例用于改编运行时代码。另三套聊天应用用于核对行为。页面另行采用 MIT 发布的 [Lobe UI 组件](components.md#lobe-ui-页面适配)。

| 项目和源码 | 可复核的交互 | Printroom 的处理 |
| --- | --- | --- |
| [Open WebUI](https://docs.openwebui.com/features/chat/) · [ResponseMessage.svelte](https://github.com/open-webui/open-webui/blob/8f8ff29b4c6e869049ccc915b2d73ab5ff3f03d4/src/lib/components/chat/Messages/ResponseMessage.svelte) | 在回复级别区分编辑、重新生成与分支，按权限决定能否分支 | [消息操作栏](../src/chat/Thread.jsx)支持引用、重试和分支。问题可原位编辑，也可转到输入框更换附件 |
| [LibreChat](https://www.librechat.ai/docs/features/fork) · [Fork.tsx](https://github.com/LibreChat-AI/LibreChat/blob/f445c04b73675af84b80c66b4fa9c62a919620a8/packages/chat/src/components/messages/Fork.tsx) | 由宿主决定能否分支，可控制分支时是否带上文件 | [本地分支](../src/chat-history.mjs)保留截断位置之前的记录及所选消息，沿用模型编号，不复制文件。删除模型也会影响分支里的引用 |
| [LobeHub 应用](https://lobehub.com/docs/usage/agent/message-actions) · [BranchResolver.ts](https://github.com/lobehub/lobehub/blob/7fe5e4ac83e42010ce5de657ac4c28c0aaeb7762/packages/conversation-flow/src/transformation/BranchResolver.ts) | 以分支索引解析当前路径，工具子消息不参与常规分支选择 | [重新生成](../src/Chat.jsx)需确认，在消息旁[切换版本](../src/chat/versions.mjs)。要给方案分别命名时另建分支 |
| [assistant-ui](https://www.assistant-ui.com/docs/runtimes/custom/external-store) · [MyRuntimeProvider.tsx](https://github.com/assistant-ui/assistant-ui/blob/051af3400680fbbdf0aa84365359320d0f903ac3/examples/with-external-store/app/MyRuntimeProvider.tsx) | 用 useExternalStoreRuntime 将外部消息、运行状态与发送回调连接到组件 | [会话页](../src/Chat.jsx)接本站历史和请求状态。[参数草稿](../src/chat/draft.mjs)按模型及助手区分，追问只填入文字，提交前另行确认 |

## 同一个任务在四个入口中的表现

| 入口 | 最适合做什么 | 结果怎么确认 |
| --- | --- | --- |
| 网页 | 看模型比例、颜色、候选槽位，决定是否公开 | 复核标题、尺寸、材料、用时与可见范围，提交后查队列 |
| [CLI](cli.md) | 从工作目录上传文件，用 JSON 查询状态 | 以站点和任务编号为准。命令退出成功只代表对应请求完成 |
| [Skill](../skills/printroom/SKILL.md) | 帮助本地 Agent 理解何时询问用户、如何选参数 | 先出草稿。材料缺失、公开范围不明时询问，避免自行替换 |
| [MCP](mcp.md) | 把同一服务交给支持工具调用的客户端 | 查询和有副作用的操作分开。调用前展示站点、文件、可见性及参数，拒绝后不提交 |

MCP 的[资源](https://modelcontextprotocol.io/specification/2025-06-18/server/resources)适合承载状态快照，[工具](https://modelcontextprotocol.io/specification/2025-06-18/server/tools)适合表达上传与排队等动作。无论客户端怎样展示，成员可见范围都由服务端决定。私密单照常占用时间。其他成员可以知道前面还有多久，无法据此下载模型。公开标题也不要填写姓名、电话或地址。

## 如何看出请求交给了谁

[工作台](../src/Home.jsx)与[对话](../src/Chat.jsx)使用当前账号的助手列表。绑定机主可以在空白对话中直接使用「本机 Codex」，这是联网方式。选择器显示下一条请求的目标，回复标题按实际处理方式显示。核对时分三步。

1. **区分默认选项与真实调用。** 询问队列和费用会触发本地规则，只能验证站点数据。用一条通用选材问题检查联网助手，再按[运行手册](operations.md#检查和停用在线助手)核对普通成员权限。
2. **防止误用旧渠道。** 单凭 codex 这个名称无法区分 CLI 和 API。网页把选择时的方式随请求发给服务，变更后要求重选。前一渠道的历史不会自动带给后一渠道。仅引用旧答复时也要确认输入框文字。
3. **核对修改对象。** 连续缩放两次，再切回原件试一次。每张[草稿卡](../src/ui/ChatParts.jsx)比较该次输入与结果的尺寸。只看当前选中的模型会把不同步骤的变化混在一起。在右侧预览切换版本，验证对话附件保持不变。按文件编号追溯关联文件，提交前再检查份数与打印比例。

## 从旧页面迁移时检查什么

先沿一条真实任务路径检查，再追溯每个控件的来源。参见[原件、适配层与许可](components.md)。仅把第三方源码放入仓库，或重写 CSS 模仿示例，都不能证明复用了该交互。

| 原有入口 | 迁移目标 | 回归时观察 |
| --- | --- | --- |
| 工作台、独立对话和登录 | 用统一的导航、抽屉和菜单连接页面 | 桌面收窄到手机时打开和关闭菜单，检查焦点归还。切换工作台页面应回到顶部，手动上翻对话后收到回复应保留阅读位置 |
| 侧栏和对话历史 | 沿用上游菜单、搜索与键盘交互，保留本地隐私设置 | 输入中文搜索消息正文，确认选词不会误提交。切换用户后旧记录不出现 |
| 附件、消息和输入区 | 让对话运行时管理消息视图，任务数据仍由站点提供 | 上传 → 追问 → 参数草稿 → 提交复核。停止、重试和编辑都不应直接生成排队任务 |
| 模型、耗材和打印参数 | 统一筛选、分段选项、数值调节和空态 | 用键盘或触屏切换颜色，验证缺货、线径不符、离线和超尺寸提示 |
| 队列、统计和设置 | 用实机、交接单、统计接口和成员权限驱动状态 | 只填备注时仍待补记，实填零值可入账，私密任务不显示其他成员的标题或编号 |

## 交互组件怎么选

| 项目和一手材料 | 用在哪 | 引入边界 |
| --- | --- | --- |
| [Kaze](https://kaze.build/) | 页面标题、短说明、主动作和产品图之间的留白 | 仅作视觉参考。官网链接至[公开仓库](https://github.com/jackwener/Kaze)，未确认适用于所需网站代码或素材的再分发许可 |
| [Dribbble](https://dribbble.com/terms) 和 [Mobbin](https://mobbin.com/terms) | 比较桌面与手机的层级。通过 Dribbble 作品发现 Horizon UI 和 Flowbite Icons | 只接入两个作者独立 MIT 仓库中的消息样式和图标路径。见[源码与范围](components.md#授权与分发)，不打包作品截图或设计文件 |
| [Base UI](https://base-ui.com/react/overview/quick-start) · [MIT](https://github.com/mui/base-ui) | 已在登录按钮和队列对话框使用，与现有主题共用焦点、禁用和加载样式 | 继续用同一套组件基础。弹框按 [WAI-ARIA 模式](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/)验证 Tab 循环、Esc 和关闭后归还焦点 |
| [shadcn/ui login-02 与 Primer React](../src/upstream/login/README.md) | 双栏登录页、字段上方标签、校验提示和复选框布局 | 只移植布局和字段逻辑。账号、邀请、Google、错误反馈及会话由本站处理 |
| [coss UI](https://github.com/cosscom/ui/tree/30e2d2bc4fdfa71087dd9d14cb309323023e7fd2/apps/ui/registry/default) | 工作区导航、头像、对话框、菜单、字段和按钮 | [项目副本](../src/upstream/coss)配合 Base UI 使用，主题映射单独维护 |
| [Beautiful UI](https://www.beautifului.dev/#approval-card) | 参数差异、待确认、过期和执行回执的区分 | 直接适配[MIT 组件](https://www.beautifului.dev/license)，覆盖对话、队列、选材、参数、统计和设置。详见[源码与使用位置](components.md) |
| [assistant-ui Thread](https://www.assistant-ui.com/docs/primitives/thread) · [MIT](https://github.com/assistant-ui/assistant-ui) | [消息流](../src/chat/Thread.jsx)、Markdown、[输入](../src/chat/Composer.jsx)和操作栏直接使用 React primitives | 打印草稿、附件权限、设备状态和确认入队仍由站点处理 |
| [OpenAI ChatKit JS](https://github.com/openai/chatkit-js) · Apache-2.0 | 可选的嵌入式聊天方案，适合已有配套后端的部署方 | 本项目需要离线规则、可切换服务和专用模型操作卡，未捆绑托管客户端。SDK 授权不涵盖其他服务的网页代码与品牌 |
| [Open WebUI 许可](https://github.com/open-webui/open-webui/blob/main/LICENSE) | 参考自托管会话体验 | 现行许可涉及品牌条件，未复制其前端或资产 |

本表记录选型依据。发布者仍需按实际发布包维护第三方声明。复制源码时保留适用的版权与许可文本，核对锁定版本，区分项目源码、字体、商标和产品图。

## 打印平台已有的能力

- [SimplyPrint 队列](https://simplyprint.io/features/print-queue)会按设备能力匹配任务。Printroom 已检查材料可用性、线径、喷嘴和层高。朝向、排版、支撑、净重与多头活动空间仍要在切片器里确认。只参考产品行为。其[独立连接客户端](https://github.com/SimplyPrint/simplyprint-ws-client)标为 AGPL-3.0，未引入。
- [OctoPrint 任务接口](https://docs.octoprint.org/en/main/api/job.html)和[打印机接口](https://docs.octoprint.org/en/main/api/printer.html)分开表达任务与机器。这里同样区分设备遥测和机主登记。离线不能推断为空闲，交接成功不能推断为已开打。今后若接其他设备，明确区分暂停和恢复，避免网络重试时重复切换。[OctoPrint 源码](https://github.com/OctoPrint/OctoPrint)标为 AGPL-3.0，未嵌入。现有 H3C 不因此获得 OctoPrint 控制能力。
- [Spoolman](https://github.com/Donkie/Spoolman)以实物卷为核心并提供 [REST API](https://donkie.github.io/Spoolman/)，项目采用 MIT。当前[库存桥](inventory.md)只投影可共享材料和工具。未来接入时，读取每卷剩余量并按材料组合展示。结算以实际卷号和耗量为准，避免按颜色扣错卷或同时扣掉切片估算和实称修正。

## 当前行为与验收重点

1. **颜色与数量。** 同名颜色跨材料、线径或色号分别列出，颜色旁留文字。家庭库存、机主登记、设备上报分开。已购未验收、缺盘和实机缺料都可能阻止立即开打。
2. **对话与提交。** 上传模型可在对话里预览，生成结果回到参数表复核。分别试即时答复和建模阶段提示。中途点「停止生成」后检查模型库，已经开始保存的文件仍可能入库。用中文输入法试选字、换行和发送，长回复期间向上阅读不应被拖回底端。重新登录后不得显示前一位成员的附件。
3. **等待与取件。** [预估函数](../src/preview-settings.mjs)用包围盒、缩放、层高、喷嘴、填充、份数等做粗估。空心与实心模型可能包围盒相同，不能据此报价。管理员可按实际切片修订。[队列](../server/jobs.mjs)为每个前置任务另计 10 分钟周转。例如前单还需 35 分钟，下一单估等 45 分钟。暂停、故障或无人清台时，实际等待可能更长。失败件同样要清台。
4. **模型与性能。** [设备展示](../src/Printer3D.jsx)先显示本地渲染图，交互或实机更新时动态加载 Three.js 和 GLB，卸载时释放资源。预览大模型时检查显存回落、切页取消和文件过大提示。遵循 [React 延迟加载](https://react.dev/reference/react/lazy) 和[按需渲染](https://r3f.docs.pmnd.rs/advanced/scaling-performance)原则。动效遵循[减少动态效果偏好](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion)，机器故障和任务状态始终有文字。
5. **回归矩阵。** 每次发布至少比较 1440 和 390 像素宽的浅深主题，检查键盘、软键盘、长文件名、弱网、WebGL 不可用、单色与多色、大量等待任务和空站首次启动。对首屏 JS、海报、交互时下载量分别计量，记录构建版本和设备条件。测试用临时账户及样件。
6. **工坊与导入。** 在[创意工坊](workshop.md)预览站内模型再关闭，核对个人库保持不变。分别试用带入对话、设置打印和仅入库，确保不会提前发消息或排队。选择 MakerWorld 条目时确认原站域名、许可提示和文件选择入口。用带 G-code 的 3MF 核对拒绝提示。

## 下一轮优先级

| 触发条件 | 建议能力 | 验收方法 |
| --- | --- | --- |
| 多人抢同一卷余料 | 按切片明细软预留，交接时复核，取消后释放，失败按实际结算 | 两单总需求超过单卷时，第二单看到缺口和可选替代色 |
| 机主经常不在场 | 可取件时段、值班清台、延误原因及重新估时 | 机器打完而仍无人清台，后续任务保持等待并提示延误 |
| 交接跨越多次改稿 | 让机主确认的切片摘要绑定模型版本、机器预设与料槽 | 草稿修改后旧确认失效，清晰展示变化项 |
| 开始寄件 | 独立私密收件单、运费确认、交接凭证和留存期限 | 队列标题、公开接口、通知摘要和模型元数据均不含地址 |
| 扩展多台或多品牌 | 为每台设备维护成型体积、工具头、槽位与指令能力，排队前先选兼容设备 | 只读适配器无开机入口，一台设备断开不影响另一台排队 |

这些扩展需结合运行数据决定。当前不承诺自动结算、快递下单、无人连续启动或任意品牌的设备控制。
