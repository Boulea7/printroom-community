# 前端组件与来源

查某个交互的实现时，先看下表的页面和组件，再跟随对应的注册表链接查看上游源码。Printroom 使用 React 和 Base UI，沿用自己的 CSS 变量、图标与数据接口。这里按功能列出适配点，同一组件在多处使用只需保留一份源码和许可。

## 对话与建模

| 入口 | 使用的源码 | 产品中的行为 |
| --- | --- | --- |
| [对话页](../src/Chat.jsx) | Beautiful UI [SidebarNav](https://www.beautifului.dev/r/sidebar-nav.json)、[Search](https://www.beautifului.dev/r/search.json) | 在会话列表中搜索并继续对话。[模型库](../src/ui/ModelLibrary.jsx) 另用 Search 的输入、清空和空态区域按文件名、格式或编号检索 |
| 输入与附件 | Beautiful UI [ChatComposer](https://www.beautifului.dev/r/chat-composer.json)、[PromptBar](https://www.beautifului.dev/r/prompt-bar.json)，coss [Composer](https://coss.com/ui/r/composer.json)、[Textarea](https://coss.com/ui/r/textarea.json) | 选择文件、输入要求、发送或停止。保留中文输入法选词和换行行为 |
| [设备与耗材摘要](../src/ui/ChatParts.jsx) | Beautiful UI [ContextCards](https://www.beautifului.dev/r/context-cards.json)、[EntityChip](https://www.beautifului.dev/r/entity-chip.json) | 根据当前设备、队列与库存显示上下文。区分已登记和已上机 |
| 回复与草稿 | Beautiful UI [DiffTable](https://www.beautifului.dev/r/diff-table.json)、[ApprovalCard](https://www.beautifului.dev/r/approval-card.json) | 查看建议参数，选择需要带入的内容。在提交页复核后才可排队 |
| 消息操作与等待 | affectUI [MessageActions](https://www.affectui.com/r/message-actions.json)、[ThinkingLoader](https://www.affectui.com/r/thinking-loader.json) | 复制、编辑或重试消息。等待反馈与实际请求对应，省去上游示例的模拟工具阶段 |
| [打印参数](../src/Submit.jsx) | Beautiful UI [FineTuneCard](https://www.beautifului.dev/r/fine-tune-card.json) 中的 ScrubField | 拖动或用键盘微调层高、填充、墙层数、缩放和份数。打印机与喷嘴限制仍由提交校验负责 |

## 从登录到交付

| 入口 | 使用的源码 | 产品中的行为 |
| --- | --- | --- |
| [注册](../src/Auth.jsx) | coss [Meter](https://coss.com/ui/r/meter.json) | PasswordMeter 给出密码强度提示，账号规则在服务端校验 |
| [设置](../src/Settings.jsx) | coss [useCopyToClipboard](https://coss.com/ui/r/use-copy-to-clipboard.json)、Beautiful UI [Switch](https://www.beautifului.dev/r/switch.json)、affectUI [OtpInput](https://www.affectui.com/r/otp-input.json) | 复制邀请码、选择邀请次数和邮件偏好、验证通知邮箱 |
| [工作台](../src/Home.jsx) | Arc UI Free [AnimatedCounter](https://uiarc.dev/r/animated-counter.json) | 用数字列过渡展示在排任务数和进度百分比，支持减少动态效果 |
| [耗材库](../src/Materials.jsx) | affectUI [FilterMenu](https://www.affectui.com/r/filter-menu.json)、Arc UI Free [EmptyState](https://uiarc.dev/r/empty-state.json) | 在筛选面板收窄结果，无匹配时提供恢复入口 |
| [分段选择](../src/ui/SegmentedControl.jsx) | Beautiful UI [SegmentedControl](https://www.beautifului.dev/r/segmented-control.json) | 通知与邀请记录、模型引用筛选、耗材筛选、[选材指南](../src/guides/QuickPick.jsx)、层高和[预览视角](../src/ModelViewer.jsx)共用同一份适配 |
| [队列](../src/Queue.jsx) | Beautiful UI [TaskRows](https://www.beautifului.dev/r/task-rows.json) | 本人和机主可以在任务详情查看分阶段进度 |
| [成本统计](../src/Metrics.jsx) | Beautiful UI [DiffTable](https://www.beautifului.dev/r/diff-table.json) | 机主对照预估与实绩。缺少任一方数值的项不参与差异计算，明确的零值参与对比 |

## 基础组件

[本地 coss 适配层](../src/ui/coss.jsx)保留 [coss UI 固定版本](https://github.com/cosscom/ui/tree/30e2d2bc4fdfa71087dd9d14cb309323023e7fd2/apps/ui/registry/default/ui) 的组件结构，按现有页面使用方式裁剪。

- [Button](https://coss.com/ui/r/button.json) 和 [Spinner](https://coss.com/ui/r/spinner.json) 使用 useRender、mergeProps 与加载锁定。表单提交显式设置按钮类型。
- [Input](https://coss.com/ui/r/input.json) 和 [Field](https://coss.com/ui/r/field.json) 保留字段关联和错误说明。登录表单可用 nativeInput 配合密码管理器。
- [Separator](https://coss.com/ui/r/separator.json) 和 [Tooltip](https://coss.com/ui/r/tooltip.json) 复用分隔线、Portal、浮层定位和视口处理。图标按钮保留可访问名称。
- 对话输入采用 ComposerActions、ComposerStatus 和 ComposerSubmit，发送后维持输入焦点。

## 授权与分发

| 上游许可 | 本地全文 | 构建输出 |
| --- | --- | --- |
| [coss UI](https://github.com/cosscom/ui/blob/30e2d2bc4fdfa71087dd9d14cb309323023e7fd2/LICENSE) | [coss.com and Origin UI](../src/ui/LICENSE.coss) | LICENSE.coss.txt |
| [Beautiful UI](https://www.beautifului.dev/license) | [Shane Levine](../src/ui/LICENSE.beautiful-ui) | LICENSE.beautiful-ui.txt |
| [affectUI](https://github.com/flohoeller/affectui/blob/main/LICENSE) | [Florian Höller](../src/ui/LICENSE.affect) | LICENSE.affect.txt |
| [Arc UI 免费组件](https://uiarc.dev/license) | [Elia Kuratli](../src/ui/LICENSE.arc) | LICENSE.arc.txt |

这四组适配源码使用 MIT 许可。分发源码时保留对应的版权声明和许可全文。分发网页时保留 [Vite](../vite.config.mjs) 生成的四份文本和 npm 依赖清单 THIRD-PARTY-NOTICES.txt。CLI、MCP 与 Skill 的独立包不含这些网页组件。

[Kaze](https://kaze.build/) 作为布局与留白参考，[Mobbin](https://mobbin.com/terms) 和 [Dribbble](https://dribbble.com/terms) 用于比较流程和视觉层级。此处未分发这些站点的代码、第三方截图、商业素材或 Arc Pro 源码。其他方案见[交互选型](design.md)。

## 更新时怎么验

1. 注册表 URL 可能持续更新。逐项对照组件结构、依赖、许可和本地改动。核对受控字段、无障碍名称、焦点、深浅色和减少动态效果。
2. 在桌面和手机上试一次完整会话。检查中文选词、换行、发送、停止、恢复、模型预览、参数带入及最终确认。再验证按键操作、空库存和设备离线场景。
3. 执行 `npm run build` 后在 Bash 或 zsh 验证每份许可与源码一致。

```sh
for lib in coss beautiful-ui affect arc; do
  cmp "src/ui/LICENSE.$lib" "dist/LICENSE.$lib.txt" || exit 1
done
test -s dist/THIRD-PARTY-NOTICES.txt
```
