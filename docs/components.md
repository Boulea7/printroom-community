# coss ui 组件复用

Printroom 通过 [src/ui/coss.jsx](../src/ui/coss.jsx) 提供 React 19 组件，使用现有 Base UI、Lucide 和 Tailwind。来源是 [cosscom/ui 固定版本的组件目录](https://github.com/cosscom/ui/tree/30e2d2bc4fdfa71087dd9d14cb309323023e7fd2/apps/ui/registry/default/ui)。[上游许可](https://github.com/cosscom/ui/blob/30e2d2bc4fdfa71087dd9d14cb309323023e7fd2/LICENSE)为 MIT，Copyright (c) 2025 coss.com and Origin UI。重新分发时保留[完整许可](../src/ui/LICENSE.coss)和组件源码开头的声明。

## 可复用部件

| 上游文件与示例 | 本地接口 | 适配内容 |
| --- | --- | --- |
| [button.tsx](https://coss.com/ui/docs/components/button)、[spinner.tsx](https://coss.com/ui/docs/components/spinner) | Button、Spinner | 保留 useRender、mergeProps、加载锁定与状态语义。配色及大小复用页面类名，加载中支持减少动态效果。按钮默认不提交，表单提交显式传入 type。 |
| [input.tsx](https://coss.com/ui/docs/components/input)、[field.tsx](https://coss.com/ui/docs/components/field) | Input、Field、FieldLabel、FieldDescription、FieldError、FieldControl、FieldValidity | 保留 Base UI 校验和关联，去掉额外的输入框外层以匹配现有布局。Input 支持 nativeInput，原生输入可交给浏览器自动填充。密码显示切换归表单控制。 |
| [textarea.tsx](https://coss.com/ui/docs/components/textarea)、[composer.tsx](https://coss.com/ui/docs/components/composer) | Textarea、ComposerActions、ComposerStatus、ComposerSubmit | 保留消息操作区、状态播报和点击发送时的焦点处理。原生表单负责提交，受控输入继续使用现有的中文输入法与附件流程。未引入富文本补全编辑器。 |
| [separator.tsx](https://coss.com/ui/docs/components/separator)、[tooltip.tsx](https://coss.com/ui/docs/components/tooltip) | Separator、TooltipProvider、Tooltip、TooltipTrigger、TooltipContent | 分隔线支持横纵方向。提示层保留 Portal、定位和视口，配色使用项目变量。图标按钮仍需有可访问的名称。 |

## 更新与验收

1. 在上游选定提交，核对 LICENSE、组件导入及 Base UI 版本。对照上表逐个查看差异，保留本地 data-slot、尺寸、文案与 aria-* 语义。
2. 登录页检查键盘换焦、密码管理器填充、加载状态和失败后的恢复。遇到表单字段绑定问题时先检查 Input 是否需要 nativeInput。
3. 对话页检查中文选词、Shift + Enter 换行、点击发送后焦点仍在输入区、停止按钮不会发出新请求。浅深色和移动视口都要检查。
4. 运行 npm run build 并核对最终分发包中的第三方许可。页面视觉参考与后续候选组件见[交互设计笔记](design.md)。
