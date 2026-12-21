# Printroom 登录页源码依据

2026-12-22 读取下列官方仓库的固定 Git 修订。实现位于 `src/Auth.jsx` 和 `src/Auth.css`。未加载外部示例服务、字体或占位图片。

## shadcn/ui · Base login-02

[MIT 原文](https://github.com/shadcn-ui/ui/blob/b37b8de86abf8da35698ac8a0249118959330ed6/LICENSE.md) 已原样保存为 [LICENSE.shadcn](LICENSE.shadcn)。

- [page.tsx](https://github.com/shadcn-ui/ui/blob/b37b8de86abf8da35698ac8a0249118959330ed6/apps/v4/registry/bases/base/blocks/login-02/page.tsx) 提供整屏网格、品牌、左栏垂直居中的限宽登录表单和右侧媒体栏。保留 Printroom 的展示机型、主题切换和对话入口，手机也展示设备。
- [components/login-form.tsx](https://github.com/shadcn-ui/ui/blob/b37b8de86abf8da35698ac8a0249118959330ed6/apps/v4/registry/bases/base/blocks/login-02/components/login-form.tsx) 提供分组、标题、密码行、提交、分隔线、第三方登录及注册入口。中文化，使用现有 coss 和 Beautiful UI 实现，接入用户名、邀请、Google、30 天会话及错误反馈。

## GitHub Primer React · FormControl

[MIT 原文](https://github.com/primer/react/blob/4dca8fd23d53c4b5686ac9302d999750942f2590/LICENSE) 已原样保存为 [LICENSE.primer](LICENSE.primer)。

- [FormControl.tsx](https://github.com/primer/react/blob/4dca8fd23d53c4b5686ac9302d999750942f2590/packages/react/src/FormControl/FormControl.tsx) 与 [FormControl.module.css](https://github.com/primer/react/blob/4dca8fd23d53c4b5686ac9302d999750942f2590/packages/react/src/FormControl/FormControl.module.css) 提供字段槽位、标签关联、说明与校验 ID、纵向字段及横向选项布局。缩减为当前表单用到的输入类型，采用显式槽位和 coss 字段。
- [FormControlCaption.tsx](https://github.com/primer/react/blob/4dca8fd23d53c4b5686ac9302d999750942f2590/packages/react/src/FormControl/FormControlCaption.tsx)、[_FormControlValidation.tsx](https://github.com/primer/react/blob/4dca8fd23d53c4b5686ac9302d999750942f2590/packages/react/src/FormControl/_FormControlValidation.tsx) 提供说明、错误和输入控件的关联，改用本地 coss 说明及带图标的动态错误。
