# 使用 Google 登录

账号密码入口可独立运行。Google 使用网页授权码流程。未配置时状态显示关闭，页面无法通过 Google 注册或登录。

## 机主配置

1. 按 [Google OpenID Connect 文档](https://developers.google.com/identity/openid-connect/openid-connect) 为自己的项目配置 Google Auth Platform 品牌、使用对象和 Web 应用客户端。若项目仍在测试阶段，把要参与验证的人加入测试用户。授权仅请求 openid 和 email。
2. 在客户端的授权重定向 URI 中登记站点根地址加 `/api/google/callback`。例如站点根地址为 `https://print.example.org`，就登记 `https://print.example.org/api/google/callback`。域名、协议、端口和路径须完全一致，无尾斜杠。仅 localhost 和本地回环可使用 HTTP。
3. 将 `PRINTROOM_ORIGIN` 设为站点根地址，`PRINTROOM_GOOGLE_REDIRECT_URI` 设为完整重定向 URI。通过受保护的服务环境提供 `PRINTROOM_GOOGLE_CLIENT_ID` 和 `PRINTROOM_GOOGLE_CLIENT_SECRET`。不要传入前端或放进仓库。代理、监控和错误日志须排除授权回调查询字符串。
4. 应用重启后，在站点检查登录方式。配置启用仅表示本地配置齐全。完成一次有授权的真人登录、退出、重新登录后才能确认 Google 端已正确配置。机主请先用本地管理员账号进入设置，再绑定自己的 Google 账号。

## 成员使用

- **第一次来**　选注册、填有效邀请码，再选 Google。用户名留空会分配随机用户名，之后可以在设置里查看。账号默认是成员，通知邮箱初始取 Google 验证邮箱，默认不主动发邮件。需要邮件提醒请在通知设置完成单独的验证并启用提醒。
- **以后登录**　选登录，再选已绑定的 Google 账号。不重复扣邀请码。切换 Google 邮箱不会自动迁移身份，通知地址也不随 Google 邮箱更改。已有本地账号须显式绑定，即使两边邮箱完全相同。
- **已有本地账号**　在设置中输入当前密码，选择绑定，再选本人 Google 账号。绑定保留原账号角色、任务和通知设置。解除绑定前必须有本地密码并验证当前密码。绑定、解除绑定、添加密码都会撤销其他会话，本次浏览器会话重新签发。
- **使用 CLI**　只有 Google 登录方式时，先在设置中输入要建立的新密码，再次选择同一个 Google 身份完成确认。接着在 CLI 用工作台用户名和新密码登录。勿向工作台或 CLI 输入 Google 密码。关闭 Google 登录前请让所有用户先完成此操作。

## 授权与验收边界

浏览器发起同源 POST。一次性 state 和随机 HttpOnly 浏览器标记关联，授权请求使用 nonce 和 S256 PKCE。等待中的授权流程仅在当前服务进程保存 10 分钟，重启、换浏览器或同时开启多个登录流程时请重新发起。多副本部署需要粘性会话或共享一次性状态存储。

后端用 [Google 官方库校验 ID Token](https://developers.google.com/identity/sign-in/web/backend-auth)，并核验签发者、受众、有效期、nonce、邮箱已验证标记及用户唯一标识 sub。绑定只按 Google sub 对应本地账号，界面显示脱敏邮箱。Google 令牌不会保存为本地登录凭证。Google 创建用户、邀请计次、身份关联和登录会话同一事务提交。账号停用后 Google 登录同样失效。

运行 `node --test tests/google.test.mjs tests/auth.test.mjs`。测试使用内存数据库和官方库创建授权 URL，模拟 Google 外部令牌交换与验证返回值。覆盖邀请原子性、同邮箱不同身份、管理员绑定、解绑、初始化 CLI 密码及会话撤销。测试不登录真实 Google 账号，不验证实际回调域名、客户端密钥或 Google 端授权许可。
