# 参与 Printroom 开发 · Contributing to Printroom

从[架构与测试](docs/architecture.md)了解请求如何从网页、CLI 或 MCP 进入同一条队列。请使用测试账号和示例模型。仓库中的代码与测试无需连接真实打印机。

Use a fresh checkout, test accounts and sample models. Keep production databases, member files, device credentials and private site settings out of issues, screenshots and commits.

| 修改范围 · Area | 代码 · Entry points | 参考 · Guide |
| --- | --- | --- |
| 网页与模型预览 · Web and previews | [src/App.jsx](src/App.jsx) · [src/workshop](src/workshop/) | [交互设计](docs/design.md) · [模型](docs/models.md) |
| 排队与清台 · Queue and bed clearance | [server/jobs.mjs](server/jobs.mjs) | [队列规则](docs/queue.md) |
| 客户端 · Clients | [cli/](cli/) · [mcp/](mcp/) | [CLI](docs/cli.md) · [MCP](docs/mcp.md) |
| 公开版导出 · Public export | [scripts/export-public.mjs](scripts/export-public.mjs) · [tests/export.test.mjs](tests/export.test.mjs) | [发布流程](docs/release.md) |

## 本地验证 · Local checks

在仓库根目录使用 Node.js 22.18+ 和 npm。Use Node.js 22.18+ and npm at the repository root.

```sh
npm ci
npm --prefix mcp ci
npm test
npm --prefix mcp test
npm run build
```

只改 README 时，安装根目录依赖后可运行 `node --test tests/export.test.mjs`。核对五种语言的命令、图片和文档链接。新增公开文件时，逐个审阅后再将准确路径加入导出清单。保留[第三方署名与许可](docs/components.md)。

For README changes, run `node --test tests/export.test.mjs` after the root install. Check commands, screenshots and links across the [five editions](README.en.md). List each reviewed public file by its exact path in the exporter. Preserve [third-party notices](docs/components.md).

## 提交前 · Before opening a pull request

说明怎样复现问题、修改后的实际表现、运行过的检查和跳过的项目。涉及权限或队列时，分别验证成员与管理员视角。请标明哪些结果来自模拟数据。

Describe how to reproduce the issue, what changed and which checks ran or were skipped. For permission or queue changes, verify both member and operator behavior. Identify any results from simulated devices.
