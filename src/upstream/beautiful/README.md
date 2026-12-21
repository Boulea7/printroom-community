# Beautiful UI 源码与适配

[官方组件库](https://www.beautifului.dev/)的 37 个 registry 条目共 39 份文件。保留 [MIT 原文](LICENSE) 和 [逐项来源、依赖及 SHA-256](manifest.json)。这里的数字描述本地快照，实际构建使用情况以 Vite 产物为准。图标包、图表库等外部依赖各有自己的授权。

## 接入

在页面或浮层根元素添加 `className="bui-theme"`。全站入口通过 `base.css` 引入 [theme.css](theme.css)，采用原始 foundation 的层级、阴影、间距、关键帧和 Tailwind 语义变量。保留宿主浅深色、排版、焦点及减弱动态效果设置。新的原版 primitive 如未列入生成器的 `@source`，需同步加入才能获得工具类。

```tsx
import { ChatComposer, UserBubble, LiveText, ContextCards } from './upstream/beautiful/Chat'
import ApprovalCard from './upstream/beautiful/ApprovalCard'
import { ValuePill } from '@/components/atoms/ValuePill'
import GlideMenu from '@/components/primitives/GlideMenu'
```

上述相对路径以 `src/` 为起点。原版的 Vite 别名 `@/components/{atoms,primitives}` 指向 `raw/components/` 下的相应子目录，模块名区分大小写。

### 可控对话与确认

| 导出 | 数据与事件 |
| --- | --- |
| [ChatComposer](Chat.tsx) | `value`、`onChange(text)`、`onSubmit()`、`onStop()`、`busy`、`disabled`、`allowEmpty`、`placeholder`、`maxLength`、`inputRef`。只有已选择独立可发的附件时才启用 allowEmpty。插槽有 `attachment`、`actions`、`Input`、`Send`、`children`。外层管理表单，`inputProps` 和 `sendProps` 可以覆盖原生行为。默认 Enter 发送，Shift+Enter 换行，中文选词不发送。 |
| UserBubble、Section | `children` 和可选 `sent`；`label, sub?, time?, body, resolving?`。只展示真实消息和耗时。 |
| Suggestions | `items: string[], value?, onSelect(text)` |
| LiveText、StreamText | LiveText 接收 `text, streaming, blurTail?, caret?`，直接显示已经收到的文本。StreamText 是完整文本的逐字动画，不能当作网络流或用于读出历史消息。 |
| ContextCards | `labels: {header,count}`，`chunks: [{title,chars,body,source,badge,tone}]`。来源只显示文本，tone 使用已编译的背景类。 |
| [ApprovalCard](ApprovalCard.tsx) | 默认导出。传入 `questions: [{q,type:'radio'或'check',options:string[]}]`，`onAnswerChange(index, selected)` 和 `onSubmitted(answers, custom)` 返回题号对应的选项序号数组和文字。默认隐藏自定义输入，可传 `labels.customPlaceholder`。最后一题需明确确认。切换草稿时使用新 key。调用方仍须校验必答项和权限，在服务端复核后才可执行任务。 |

### 直接导入与移植边界

下表覆盖 37 项。每行给出源码模块名，原子组件按名称导入，其他模块大多默认导出。带有示例状态、外部素材或演示回调的模板，只提取需要的结构并接上真实业务事件。未使用的可选包无需安装。

| 模块 | 接口或复用范围 |
| --- | --- |
| [foundation](raw/app/beautifui/foundation.css) | 生成宿主主题。原件包含全局 body 样式和 shadow-plugin，勿在应用中直接加载 |
| [Button](raw/components/atoms/Button.tsx) | `variant, size` 与原生按钮属性，表单内显式指定 type。依赖 class-variance-authority 和 cn |
| [EntityChip](raw/components/atoms/EntityChip.tsx) | `name, monogram?, color?, className?`。另导出 Monogram |
| [SegmentedControl](raw/components/atoms/SegmentedControl.tsx) | `options, value, onChange(value), className?`。原件为 tablist，业务页需保证面板关联和按键行为 |
| [Shimmer](raw/components/atoms/Shimmer.tsx) | `children, className?`。限真实等待状态 |
| [StreamText](raw/components/atoms/StreamText.tsx) | `text, charsPerTick?, tickMs?, caret?, onDone?`。动画见上 |
| [Switch](raw/components/atoms/Switch.tsx) | `checked, onChange(boolean), label`。原版未指定按钮 type，表单内使用已有适配 |
| [ToolLogo](raw/components/atoms/ToolLogo.tsx) | `tool, size?`。注意第三方品牌边界 |
| [ValuePill](raw/components/atoms/ValuePill.tsx) | `children, className?, tone?`。可选 neutral、green、orange、red、accent |
| [AgentAsk](raw/components/primitives/AgentAsk.tsx) | 演示追问选项，移植时绑定用户选择 |
| [AgentAvatar](raw/components/primitives/AgentAvatar.tsx) | 可单独取 AgentFace 和 AVATAR_CSS，避免模拟代理状态 |
| [AgentScreen](raw/components/primitives/AgentScreen.tsx) | 屏幕预览模板，不可当作远程设备画面 |
| [ApprovalCard](raw/components/primitives/ApprovalCard.tsx) | 使用上面的可控确认适配 |
| [ApprovalExpired](raw/components/primitives/ApprovalExpired.tsx) | 过期与重试模板，过期判断以服务端为准 |
| [AutomationSentence](raw/components/primitives/AutomationSentence.tsx) | 自动化条件编辑模板，需替换工具和执行逻辑 |
| [ChatComposer](raw/components/primitives/ChatComposer.tsx) | 使用上面的可控适配，原版带合成消息 |
| [CodeBlock](raw/components/primitives/CodeBlock.tsx) | `filename, code, lines, labels, onCopy`。代码和显示行保持一致，Diff 模式传入真实 diff |
| [ContextCards](raw/components/primitives/ContextCards.tsx) | 使用上面的可控适配 |
| [CredentialSetup](raw/components/primitives/CredentialSetup.tsx) | 仅移植字段和布局。演示值、模拟授权流程不接入认证 |
| [DiffTable](raw/components/primitives/DiffTable.tsx) | 参数差异模板，演示行和接受动作需替换 |
| [FilterTable](raw/components/primitives/FilterTable.tsx) | `rows, labels`，筛选状态固定。业务筛选需绑定真实状态 |
| [FineTuneCard](raw/components/primitives/FineTuneCard.tsx) | `fields: [{key,label,value,min,max,step?,suffix?}], options, labels, onChange({segment,values,type})`，换模型时使用新 key |
| [Flowchart](raw/components/primitives/Flowchart.tsx) | `steps` 节点图，布局与示例节点关联 |
| [GlideMenu](raw/components/primitives/GlideMenu.tsx) | `children, className?, highlightClassName?, rowSelector?`。默认子项加 data-menu-row。键盘与权限由子控件处理 |
| [InsightCards](raw/components/primitives/InsightCards.tsx) | `pages:[{prose,Card,pill}], labels`。原版依赖 liveline |
| [LoadingState](raw/components/primitives/LoadingState.tsx) | `label, variant` 可选 Drive、Dots、Orbit。仅在真实请求中挂载，避免 Surfer 外链 |
| [PromptBar](raw/components/primitives/PromptBar.tsx) | 仿真提示栏依赖 glimm，输入可改用 ChatComposer |
| [RecommendationCard](raw/components/primitives/RecommendationCard.tsx) | `options, labels`。原版仅写内部选择，需绑定实际采用动作 |
| [RecordsTable](raw/components/primitives/RecordsTable.tsx) | `rows, fill` 与 [独立样式](raw/app/beautifui/records-table.css)，需替换预置列及演示操作 |
| [SearchList](raw/components/primitives/SearchList.tsx) | `items: string[], labels`。原版只回填文字，选中业务对象时另接稳定 ID |
| [SelectionActions](raw/components/primitives/SelectionActions.tsx) | 选中文本的动作模板，原版依赖 iconoir-react 并使用演示回复 |
| [SidebarNav](raw/components/primitives/SidebarNav.tsx) | [独立样式](raw/app/beautifui/sidebar-nav.css)。原版引用 Central Icons，使用已有侧栏适配及许可明确的图标 |
| [StreamingText](raw/components/primitives/StreamingText.tsx) | 演示动画与来源展示，真实流使用 LiveText |
| [TaskRows](raw/components/primitives/TaskRows.tsx) | 任务阶段模板，移除预设计时器后绑定真实状态 |
| [TaskRowsPlan](raw/components/primitives/TaskRowsPlan.tsx) | 计划模板，步骤来自实际任务 |
| [ThinkingState](raw/components/primitives/ThinkingState.tsx) | 展开状态模板，原始定时步骤不用于代理执行记录 |
| [ToolChips](raw/components/primitives/ToolChips.tsx) | 工具摘要与差异模板，替换预设步骤及变更内容 |

## 更新与校验

在仓库根目录安装锁文件中的开发依赖后执行。默认检查完全离线，逐份验证许可、文件摘要和可重建的输出。不要直接修改 `raw/`、`Chat.tsx`、`ApprovalCard.tsx` 或 `theme.css`。

```sh
node scripts/sync-beautiful.mjs --check
node scripts/sync-beautiful.mjs --generate
```

如需引入新的上游快照，把 manifest 每一项的 url 响应按原文件名保存到空目录，放入经核对的 LICENSE。在独立工作树运行 `node scripts/sync-beautiful.mjs --from <目录>`，复查清单变化、授权和所有适配，再次执行检查。URL 内容可能更新。manifest 的条目摘要对应 registry JSON 字节，文件摘要对应 JSON 解码后未改动的 UTF-8 源码。保留旧提交可恢复原来的原始文件。只导入所需模块，避免把整套演示代码带到浏览器。
