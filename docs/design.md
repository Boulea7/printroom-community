# Printroom 的交互与复用决策

Printroom 0.8.6 把「想做什么」「用哪个文件」「能否开打」分开处理。对话可以生成建议和模型，提交页负责核对参数，机主在现场确认切片、开打和清台。以下说明对应源码。站点实际开放的机型、登录方式和助手取决于配置。

## 从登录到提交

| 入口 | 使用者要完成的事 | 需要看清的区别 |
| --- | --- | --- |
| [登录与注册](../src/Auth.jsx) | 查看展示机型，使用密码或站点启用的 Google 登录。注册时填写邀请码。密码注册可选填邮箱，拼写建议由本人决定是否采用 | [机型目录](catalog.md)默认只展示 H3C。切换展示不会改变本站唯一的接单设备。保持登录 30 天与保存对话分别设置 |
| [工作台](../src/Home.jsx) | 已有文件点「上传模型」，想从头做点「与助手设计」，想找成品点「创意工坊」 | 草稿需手动发送。工作区按 ⌘/Ctrl + K 可查页面、模型和作品。进入对话后同一快捷键搜索会话 |
| [创意工坊](workshop.md) | 按尺寸、用途和材料找作品，先看 3D，再选入库、带入对话或设置打印 | [28 件站内模型](workshop-catalog.md)可直接预览。[48 条 MakerWorld 索引](makerworld-sources.md)需回原站核对许可后自行下载。[开放馆藏](open-catalog.md)按需查询，可从符合条件的包中选取 STL |
| [指南](filaments.md)与[耗材库](../src/Materials.jsx) | 先按用途查材料条件，再按色号、规格和已验收单卷余量筛选 | 参考色、库存总量、最大单卷余量、待验收和机上料槽分别显示。两卷各剩 60 g，不能据此判断有一卷够打 100 g |
| [提交](../src/Submit.jsx) | 检查当前模型、比例、份数、分色用量、材料与设备限制。选择可见性和交付方式，再确认提交 | 更换模型后重新核对相关设置。尺寸初筛和用料预估均不能代替切片。模型的[来源记录](model-origin.md)与打印任务分开维护 |

登录界面对照 [GitHub](https://github.com/login) 的账号与找回入口和 [Clerk SignIn](https://clerk.com/docs/react/reference/components/authentication/sign-in) 的登录方式切换。本站的账号、邀请和找回流程见[账号说明](accounts.md)。表单采用 shadcn/ui、Primer React、Arc UI 等开放源码，[组件说明](components.md#其他源码与资源)列出实际改编位置。

## ChatGPT Web 常见操作对照

下表将官方帮助中的使用场景对应到[本站对话](agent.md)。ChatGPT Web 只作操作参考。界面使用[独立开源组件](components.md#lobe-ui-页面适配)。

| 参考操作 | 在 Printroom 中怎么做 | 适用范围 |
| --- | --- | --- |
| [检索与切换版本](https://help.openai.com/en/articles/10056348-finding-your-chats-projects-and-files-in-chatgpt) | 搜索标题、正文和模型名，按项目筛选。点版本数字预览分叉处的问答与模型、参数差异，确认切换或用箭头前后浏览 | 搜索当前浏览器保留的会话。项目只作个人分组。宽屏可[并排查看另一话题](agent.md#并排对照话题)，分别写草稿，同名附件用尺寸和编号区分，发送后两栏交换。同时只生成一条回复，模型预览占用同一侧栏 |
| [归档与删除](https://help.openai.com/en/articles/8809935-deleting-and-archiving-chats-in-chatgpt) | 侧栏可置顶、改名、归档、恢复和删除。普通对话默认留在当前标签页，退出登录清除。也可选本浏览器保留 30 天，退出后仍保留 | [跨设备同步](conversations.md)按单条对话开启。另一设备用同站同账号取回「账号副本」。切换话题、离页或刷新暂停同步。冲突时拒绝覆盖。清空本机历史不会删除账号副本 |
| [临时对话](https://help.openai.com/en/articles/8914046-temporary-chat-in-chatgpt) | 从对话菜单开启，跳过历史、账号同步和成员链接 | 本站不提供转存普通会话。上传的模型、已经提交的任务和外部服务的数据处理独立于会话 |
| [文件库](https://help.openai.com/en/articles/20001052-using-library-to-manage-files-in-chatgpt) | 输入 `@` 按名称、尺寸或编号选模型。可以拖入或粘贴多件模型，逐份上传后选一件追问 | 每件最多 80 MiB，支持 STL、OBJ、几何 3MF。拒绝含 G-code 的打印包。引用模型沿用文件编号 |
| [语音](https://help.openai.com/en/articles/20001274-chatgpt-voice) | 听写后核对再发送，单次语音问答可以自动朗读本次回复。私密任务和临时对话隐藏听写 | 听写可能使用浏览器的在线识别服务。按[中文纠错规则](spoken.md)，「层高 0.2，不对，改成 0.16」采用后一个值。否定词、单位和歧义需要核对 |
| [分享](https://help.openai.com/en/articles/7925741-sharing-conversations-and-scheduled-tasks-in-chatgpt) | 顶部分享当前版本或最近回复。早先的方案可点「更多回复操作 → 分享这条回复」。核对文字后复制、下载 TXT、Markdown、JSON、PNG 或打印为 PDF | [成员链接](sharing.md)需另行确认。持完整链接且登录本站的成员可读文字快照，有效期 1 小时、24 小时或 7 天。私密任务对话不可创建。删除原对话不会撤销链接 |

### 旧问题与下一问

点「编辑问题」时暂停跟随最新消息。编辑框根据消息区剩余空间换行、调整高度，给末尾光标和操作按钮留位置。长问题可以在 Lobe UI 的放大窗口里编辑。点「保留修改并返回」可回到原来的光标或选区。放大窗口单独加载，加载失败可在原位继续输入或重试。原问题与底部的下一问分别保留。点「转到输入框」时，[检查下一问的文字和附件](agent.md#修改旧问题时保留下一问)，确认替换后再关闭编辑框。取消替换会把焦点送回原按钮。发送前的确认窗口会标明原问题所用的模型。没有引用文件时，也会明确写出「不附带模型」。

### 上传前如何核对同名附件

点待上传附件检查几何，关闭后焦点回到触发按钮，列表保留该文件的编号和尺寸。单件按钮上写明编号，批量按钮显示件数。已经选中一件时，上传其他文件不会改变选择。模型库另有「本机预览」入口，直接上传区仍保留多选和拖放。详见[文件预览](models.md#本机预览)。

## 如何判断本次答复用了什么

1. **先看助手。** 输入区列出已选助手和联网提示。发送后看回复标题和头像。排期、设备状态等问题可能由本地规则直接回答。需要把文字留在站内时，发送前选择「本地规则」。
2. **区分预览与结果。** 绑定机主的本机 Codex、Codex API 和 Claude API 可按完整句子预览正文。参数、模型和最终答复等校验结束再显示。本地规则、专用 Codex CLI 和识别到排除颜色的请求只显示最终答复。失败或停止会丢弃预览。停止等待后，已开始保存的模型仍可能入库，重试前查「我的模型」。
3. **核对文件。** [消息](../src/chat/Thread.jsx)折叠长回复时仍能复制全文。修改模型后，先看该次输入与结果，再在[输入区](../src/Chat.jsx)对照当前附件和候选文件的原尺寸、编号及三角面数。确认要沿用哪一版，再点「改用」。切换预览和更换下次提问的附件是两步操作。

## 在几次相似的改稿中找回正确版本

在「搜索对话」里找同名文件时，先看编号和外尺寸。对话与模型库[共用检索规则](../src/chat/model-search.mjs)。对话搜索可按目录显示的两位小数定位，也接受模型库里的原始精度。结果保留模型库精度，点开后核对完整编号。搜索不会复用已经失效的文件资料。

[LobeHub 话题管理](https://lobehub.com/zh/docs/usage/agent/topic)提供不同查看方式与批量操作。这里保留紧凑列表，供键盘连续查找。需要比较多个改稿时，切到卡片看项目、日期、消息数和最近一条与标题不同的需求，或搜索匹配的原句。私密话题省略默认内容预览，用户主动搜索时仍可匹配自己的内容。屏幕窄时改为单列。卡片主体按 [EntityCard](https://github.com/lobehub/lobe-ui/tree/master/src/EntityCard) 渲染，打开话题和管理菜单各有独立的焦点。列表和卡片共享项目、时间和模型筛选，切换条件会清空批量选择。批量调整项目和置顶都只写一次本机记录。空间不足或另一个窗口已更新时，整批保留原状。置顶不改变记录时间，也不会切走当前话题。含模型只匹配对话保存过的模型引用，文件仍可用与否要到模型库再确认。

参考[消息操作](https://lobehub.com/zh/docs/usage/agent/message-actions)时，把「看哪一版」和「下一步用哪份模型」分开处理。试比较两次都叫 box.stl 的文件。在版本框选另一版，表格只列分叉处这轮问答的差异。用编号辨别同名文件，再看外尺寸、配色、层高、填充、份数和支撑。预览和切换从同一份可用模型清单取值，旧版文件已移除时保留编号。返回输入区，核对下一问将引用的模型，确认后才改用。 同站点标签页只发送「模型库有变化」的通知。页面重新读取当前账号有权查看的模型，保留搜索词和本机附件。文件被移除后，沿用旧编号的草稿暂停发送，直到用户重选模型或移除附件。分享只读文字不会授予模型下载或排队权限。

## 四种对话实现的取舍

用同一件模型比较两种材料时，先决定要保留哪部分记录。下表中只有 assistant-ui 示例用于改编运行时代码。另三套聊天应用用于核对行为，包括 [LobeHub 的话题管理](https://lobehub.com/docs/usage/agent/topic)。页面另行采用 MIT 发布的 [Lobe UI 组件](components.md#lobe-ui-页面适配)。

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

## 排队、交接和统计

- [队列](queue.md)区分任务状态与机器反馈。等待时间包含前单和清台周转。暂停、离线或故障时需要现场核实。可对照 OctoPrint 的[任务](https://docs.octoprint.org/en/main/api/job.html)与[设备](https://docs.octoprint.org/en/main/api/printer.html)接口理解这一区别。
- [Studio 回执](../src/StudioReceipt.jsx)列出预计用时、用量和设置差异。机主确认采用后只更新队列时长。机主仍需在 Studio 检查朝向、支撑、避让与排版，手动发送打印。失败件也需要清台。
- [成本统计](metrics.md)分别呈现预估与实绩。缺少一方数值的项目跳过差异计算，明确记录的零值参与计算。[库存](inventory.md)以验收与登记为据，不能将预估和实耗重复扣除。

### 换料或查作品时保留正在做的事

在提交页先选 0.2 mm 喷嘴，再换成 2.85 mm TPU。精细设置展开并显示冲突，旧口径留在原处，供用户决定换料还是改口径。改选 0.4 mm 后，仍有效的层高和其他参数继续保留。菜单区分原厂明确禁止和不推荐的组合。

在对话里输入问题，附上一份文件，从工坊的「收藏」查找外站作品。在新标签页核对配置后，回来按 Esc。原问题和文件应该同时存在。另存的作品名称仅用于本机查找。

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


## 容易混淆的三组操作

1. **选中助手与实际答复。** 空白提交页返回对话时，恢复原来的话题与助手。机主本机连接可用时，新对话显示「本机 Codex」。已有附件、私密单或保留在本地的原稿按各自的当前选择处理。排队与上盘等查询由本站直接读取，回复旁的头像与名称标明实际来源。
2. **查看文件与替换文件。** 右侧可分别打开本次输入和生成结果。切回早前结果时先看编号、原尺寸和面数，再决定下一问用哪件。换模型后重新估时，复核材料与打印设置。测试时特意使用同名、不同高度的文件。
3. **保存与同步。** 话题有本标签页、个人设备保留和账号副本三个层次。删除一种副本时检查另外两种的行为。成员只读链接按独立权限和有效期管理，撤销后用另一账号重新打开。测试分享时不使用真实收件资料。

## 回归检查

- **登录与切换账号。** 在 320 × 568 和 844 × 390 视口查看登录入口。展开找回说明，切换密码可见性，再用测试账号输入错误密码。重输应覆盖旧密码。进入邀请注册，填邮箱并勾选提醒，返回登录、换用户名再进入注册，确认没有沿用联系信息。
- **对话输入与焦点。** 桌面从新对话发出首问，输入框和回复栏边缘应对齐。窄屏只保留「＋」附件入口。用键盘展开快捷提示和附件菜单，按 Esc 应回到原按钮。选择「我的模型」后关闭搜索，焦点回到草稿，文字不变。输入 `/`、`@` 试选项目，用 Shift + Enter 换行。
- **补充尺寸。** 询问「做个九十毫米收纳盒」，选择方向只回填原话。若已有下一问，取消替换应保留草稿。只有确认发送才可以生成模型。检查回复标出的模板尺寸和实际 STL。

- **试色和选料分开。** 在第一稿试蓝，进入全屏再还原。切到第二稿时核对颜色、附件和打印参数。使用同一个模型先后询问两种配色，在每条回复点「在右侧预览」，确认只标记该条。取消勾选材料后建议色应消失。切换版本后回到内联，核对模型和焦点。

- **两段没发完的文字。** 等第一问回复时写下一问并按回车。此时只能有一个请求。按 Esc 停止、取回原问题、切回草稿，确认附件保持不变。再模拟一次失败，打开「取回草稿」，用方向键选择另一条。确认焦点回到输入框、文字完整保留、未自动发送。
- **同名模型。** 在同一话题中分别引用宽 48 mm 和 120 mm 的同名文件。按小件短编号或三轴尺寸搜索，定位后应先看到小件，输入框仍是大件。

- **桌面与手机。** 在 1440、390 和 320 像素宽度检查深浅主题、中文输入法选词、软键盘、长文件名、弹窗焦点和减少动态效果。长回复时向上阅读，检查页面是否保持阅读位置。
- **文件与对话。** 试一次只发附件、取消上传、停止生成、重新生成、切换版本和改用新模型。禁用 WebGL、模拟断网，再检查提示与恢复入口。仅预览工坊模型后关闭，核对个人库没有新增文件。
- **权限与历史。** 用两台设备修改同一副本，检查冲突处理。分别以未登录、已登录和撤销后状态打开成员链接。退出后换账号，检查对话、模型、草稿和私密任务是否隔离。
- **实物交接。** 分别用空库存、总量足但单卷不足、待验收和设备离线场景检查提示。核对采用 Studio 时长不会触发打印，队列估算不会把设备自动改为空闲。
