# 服务部署与验收

单个 Node.js 进程同时提供前端、API 与持久队列。要求 Node.js 22.18 或更高版本和本地可写磁盘。SQLite 使用 WAL，数据目录请勿放进网盘、网络文件系统、静态站或 Git。构建前先安装根目录依赖，按仓库构建说明生成前端和安装包，再运行 `npm start`。

## 首次启动

1. 在应用目录外用密码管理器生成随机密码，建立仅启动用户可读的 JSON 文件（Unix 权限 0600），键名为 `username`、`password`。用户名和密码要求见[账号管理](accounts.md)。不要把真实值写进终端命令、仓库或服务日志。
2. 将 `PRINTROOM_BOOTSTRAP_FILE` 指向该文件，`PRINTROOM_DATA` 指向私有数据目录。启动后在同一台电脑浏览 `http://127.0.0.1:38164` 登录。已配置 HTTPS 站点时从该站点登录。
3. 确认登录与管理功能后，将初始化文件路径从下次启动的环境里移除。已有管理员时不会重设密码。丢失密码不能靠再次提供文件恢复。未初始化时没有默认账号，公开注册仍需有效邀请码。
4. 通过设置页创建邀请码，再用独立会员账号核对库存、上传和私密选项。验证过权限、机主现场交接和打印机状态来源后再开放给其他人。

## 配置

| 变量 | 缺省与约束 |
| --- | --- |
| HOST / PORT | 127.0.0.1 / 38164。推荐保留回环监听，由前置代理提供 HTTPS |
| PRINTROOM_ORIGIN | 公开站点的完整 HTTPS 根地址，含非标准端口，如 `https://print.example.org:9443`。只允许一个来源。未设置只接受回环地址 |
| PRINTROOM_TRUST_PROXY | 默认关闭。设为 1 时信任直接上游一跳，限应用端口只允许受信代理访问的场合 |
| PRINTROOM_DATA | 默认仓库下的 `.data`。含 printroom.sqlite、模型和交接文件 |
| PRINTROOM_INVENTORY | 可选的只读库存 JSON 文件，参见[库存桥](inventory.md) |
| PRINTROOM_BOOTSTRAP_FILE | 首次启动专用。另可经秘密管理器设置 PRINTROOM_ADMIN 与 PRINTROOM_PASSWORD。优先使用文件 |

反向代理须保留原始 Host 和 Origin，覆盖客户端送来的转发头。预留至少 81 MiB 上传体积与足够的上传超时。不要缓存 API、会话、下载和私密文件，不要将认证请求头写入日志。默认不开放跨域请求。浏览器写操作需要同源 Origin 和 JSON，上传用 multipart。CLI 通过专用登录获取 Bearer 会话，写操作还须带 `X-Printroom-CLI: 1`。登录接口没有共享默认密码。

## 助手运行环境

在服务管理器中选择[一种 Codex CLI 模式](agent.md#提供方)，更新环境后重启服务。不要通过前端构建变量、浏览器表单或上传模型传递以下运行设置。

| 配置 | 作用 |
| --- | --- |
| `PRINTROOM_CODEX_USE_OWNER_LOGIN=1` | 启用 macOS 机主登录。须同一系统用户已通过官方 CLI 登录 |
| `PRINTROOM_CODEX_OWNER_ID` | 绑定当前站点已启用的管理员数字 ID。以本人登录后的 `GET /api/me` 为准 |
| `PRINTROOM_CODEX_BIN` | 机主模式固定为 `/opt/homebrew/bin/codex`。专用模式使用原生可执行文件绝对路径 |
| `PRINTROOM_CODEX_HOME` | 专用模式的独立运行目录。机主模式必须省略 |
| `PRINTROOM_CODEX_HTTPS_PROXY_PORT` | 可选，服务内 Codex CLI 的本机 HTTP CONNECT 代理端口 |

共享 API 由[提供方配置](agent.md#提供方)单独控制。只打算让机主使用在线模型时，保持共享 API 关闭。部署完成后[验证实际回复与成员权限](operations.md#检查和停用在线助手)。

## 运维

- `GET /api/health` 返回 200 只说明 HTTP 服务已启动。打印机、库存、SMTP 和模型推理分开核验，参见[打印机](printer.md)、[邮件](mail.md)和[打印助手](agent.md)。
- 经登录才可下载 `/api/downloads/printroom.tgz`、`/api/downloads/printroom-mcp.tgz`、`/api/downloads/printroom-skill.zip`。部署时一并提供构建产物，固定放在项目根目录的 `.data/bundles/`，与运行数据目录可分开。
- 单实例部署。备份时先暂停入队与打印交接，在安全窗口优雅关闭服务再复制整个数据目录，或用 SQLite 在线备份配合文件系统一致性快照。不要只复制运行中的数据库主文件。恢复时用隔离目录先核对数据、文件和实际清台状态。
- 在临时目录运行 `node --test tests/integration.test.mjs`。覆盖浏览器会话、CLI、邀请码、上传、私密排队、通知、首次初始化及重启。测试无外部邮件、真实账号或硬件操作。

## 登录和机型

- `GET /api/me` 未登录时返回 `{user:null}`。登录后，个人资料含 `user.historyId`，为每个账号分配的 32 位小写十六进制随机标识。它只用于区分同一站点下的浏览器对话记录，无授权能力。完整恢复数据库会保留标识，重新建库则重新分配。成员列表不包含这个字段。
- `POST /api/register` 始终需要有效邀请，可传 `notify: false` 仅保存邮箱。设为 true 时须填写邮箱。为兼容已有客户端，传邮箱却省略 notify 时仍会订阅，实际投递需先验证邮箱并配置发信服务。登录后通过 `GET /api/notifications` 的 `emailEnabled` 和 `emailVerified` 核对。
- `POST /api/logout` 提交空对象只退出当前会话。已登录用户提交 `{"all":true}` 可同时退出本人全部浏览器和 CLI。远端会话在下一次请求时失效，本地文件仍须在对应设备清理。

`GET /api/catalog` 是公开的机型目录。只配置打算展示的型号，库存、料槽映射、设备连接及任务仍需登录。没有配置额外机型时仅展示默认 H3C。

已登录成员可用 `GET /api/filaments` 查看[耗材参考](filaments.md)。返回 `{filaments, filamentTiers}`，分别是材料建议列表和备货分类。网页、CLI 和 MCP 使用同一份参考资料。这里的材料编号不能用于排队。实际选材请从 `GET /api/assets` 的 `materials` 读取可用库存，另行核对实机槽位。设备离线时，等待估算只表示前方工作量，空队也要等机主确认开打。

Google 登录是可选项。启用时在 OAuth 客户端登记站点根地址加 `/api/google/callback` 作为回调地址，须与服务部署的协议、域名、端口一致。服务端设置 `PRINTROOM_GOOGLE_CLIENT_ID`、`PRINTROOM_GOOGLE_CLIENT_SECRET` 和 `PRINTROOM_GOOGLE_REDIRECT_URI`。私密值由部署环境提供。反代访问日志不得记录回调的查询参数。只有 `GET /api/google/status`、`POST /api/google/start` 和回调的 `GET` 允许游客访问，发起登录需要同源浏览器和 JSON。账号绑定与首次受邀注册见[账号管理](accounts.md)。
