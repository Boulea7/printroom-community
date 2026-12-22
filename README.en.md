# Printroom

**v0.6.0 · [Open chat](http://127.0.0.1:38164/#chat) · [Workshop](http://127.0.0.1:38164/#workshop) · [Model library](http://127.0.0.1:38164/#models)** after starting the local server.

[中文](README.md) · [Operations](docs/operations.md) · [CLI](docs/cli.md) · [MCP](docs/mcp.md) · [Architecture](docs/architecture.md)

<img align="right" src="public/h3c-studio.webp" alt="Illustration of the H3C with AMS 3H" width="32%">

Share a 3D printer with friends or a small workshop. Members can browse filament, preview models, choose settings and see the queue. The operator reviews requests, sends the print from a slicer, clears the build plate and records pickup or shipment.

Each site has **one active printer**. The default is a Bambu Lab H3C with AMS 3H. Configure a [catalog](docs/catalog.md) to choose a different preset or define a custom printer. Browsing the sign-in gallery never changes which machine gets the job. H3C has a local Bambu Studio helper. Other profiles use manual slicing and dispatch. The queue works without telemetry. Uploading, approving or handing off a request never starts a physical print. The interface and most reference documents are in Chinese.

<br clear="right">

[![Printroom sign-in and printer gallery](docs/preview/login.webp)](http://127.0.0.1:38164/)

The chat interface uses [Lobe UI 6.32.0 components](src/upstream/lobe/README.md) with the assistant-ui runtime. See the [implementation comparisons](docs/design.md#四种对话实现的取舍).

## Start on your computer

Use Node.js 22.18 or later with npm. From the source directory, run the following in Bash on macOS or Linux. Choose a unique 12–128 character password and keep it in a password manager.

```bash
npm ci
npm run build
export PRINTROOM_DATA="$HOME/.printroom-data"
mkdir -p -m 700 "$PRINTROOM_DATA"
(
  read -r -s -p 'Admin password > ' PRINTROOM_PASSWORD
  echo
  export PRINTROOM_PASSWORD PRINTROOM_ADMIN=owner
  node server/start.mjs
)
```

Sign in at [the local site](http://127.0.0.1:38164) as `owner`. Open the materials page (耗材库), choose manage inventory (管理库存) and add your first real spool. You can also [connect a read-only JSON inventory](docs/operations.md#inventory). Without available material, users can preview files but cannot submit jobs.

On subsequent starts, set the same `PRINTROOM_DATA` and run `npm start`. Bootstrap settings never reset an existing administrator. For unattended setup, point `PRINTROOM_BOOTSTRAP_FILE` at a private JSON file with `username` and `password` keys, mode 0600 on Unix. Remove that setting after first login.

## Customize a deployment

- Set `PRINTROOM_CATALOG_FILE` to a JSON file with an `activeId` and a `models` list. Only the active model receives jobs. The entire list is public before sign-in. A fresh install shows just H3C.
- [Build-time labels](docs/operations.md#branding) let you explain when a printer is offline or still on order. Set `VITE_PRINTROOM_PENDING`, `VITE_PRINTROOM_PENDING_NOTE` and `VITE_PRINTROOM_PICKUP` before building. These labels are public. They do not prevent bookings.
- [Google sign-in](docs/google.md) is optional. New Google users need an invitation. Existing users link their own account in Settings. Before using the CLI, set a local Printroom password. Never enter a Google password into Printroom.

## Share the printer

1. Set up HTTPS on a dedicated hostname. Set `PRINTROOM_ORIGIN` to the exact external origin including any nonstandard port. Keep the app on loopback behind the proxy. Preserve Host, replace forwarded headers and enable `PRINTROOM_TRUST_PROXY=1` only for a single trusted hop. See [server configuration](docs/server.md) and [.env.example](.env.example). The server does not load this example automatically.
2. Select your avatar at the bottom of the sidebar, then 邀请码 (Invitations). Create a limited or unlimited invitation. Members can sign up, choose a 30-day session and optionally verify an email address for notifications. In-app messages work without SMTP.
3. Upload an STL, OBJ or geometry-only 3MF up to 80 MiB. Check dimensions and settings. By default the other members can see the job title, username and basic parameters. Private jobs show only an anonymous queue placeholder and estimates to other members. The owner and operator can access the file in either mode.
4. The operator can hold a job while waiting for supplies. Hand off the approved first job, inspect the model, re-slice and send in the appropriate slicer. Confirm the physical start in Printroom. Both success and failure require clearing the bed before dispatching the next job. Pickup or shipping is tracked separately. Arrange addresses and charges outside the site.
5. Back up the complete private data directory while the service is stopped. It includes SQLite, uploads and handoff records. Preserve any external inventory and deployment settings separately. Restore to an isolated directory and verify the queue against the physical printer before resuming.

## Choose materials and track costs

Browse [25 filament profiles](docs/filaments.md) in the guide. Check inventory for actual colors, diameters and remaining weight, then check the loaded slots. Selecting a profile never adds stock.

[Monthly reports](docs/metrics.md) group jobs by submission month and separate waiting, printing, pauses and bed clearance. Operators can compare estimates with recorded material, electricity, machine and labor costs. Members see their own timings and, if enabled by the operator, their own estimated totals.

## Pick a model in the workshop

[![Browse models in Printroom](docs/preview/workshop.webp)](http://127.0.0.1:38164/#workshop)

Choose **创意工坊** at sign-in or in the sidebar. Preview any of nine bundled models in 3D. Use 设置打印 to configure a print, 带入对话 to prepare an unsent question, or 仅加入模型库 to save the file. These actions add a model to your library. Only a separate submission puts a job in the queue.

**MakerWorld** lists 14 curated links covering China and global sites. Search the selection, add a model URL or open a regional search on MakerWorld. Check the creator’s terms, download an authorized file there and return to import it. This workflow uses links and manual imports without mirroring the live catalogue or accessing your MakerWorld account. [Sources and usage notes](docs/workshop.md).

## From chat to a print draft

[![Printroom chat and print settings](docs/preview/chat.webp)](http://127.0.0.1:38164/#chat)

1. Choose 对话 on the sign-in page or 对话 (Chat) in the left sidebar. On the dashboard, the send icon opens an unsent draft. 上传模型 uploads a model for review. With a file attached, the button reads 用附件设置打印. On mobile, open navigation at the top left. Inside chat, the sidebar shows history, the model library and a link back to the dashboard.
2. Type `/` in an empty composer for prompts, or `@` followed by a filename to attach one of your models. Use **+** to upload files. After a batch upload, choose one model for this chat. Compatible browsers offer opt-in Chinese dictation. Your browser may send audio to its speech service. [Voice and privacy details](docs/agent.md#输入和隐私).
3. Try “用白色 PLA，层高 0.16，打两份” (two in white PLA at 0.16 mm), then “改成蓝色，再加一份” (switch to blue and add one). On the same model, adjustments preserve unchanged settings. Review the draft and visibility before submitting. Chats stay in the current tab by default. Saving recent chats in this browser for 30 days is optional.
4. For supported H3C handoffs, the operator can [run a local Studio slice](docs/printer.md), refresh the receipt in the queue, check the settings and adopt the new time estimate. The estimate can feed a cost calculation. This neither consumes stock nor starts the printer.

**Choose an assistant.** Local rules work without a provider. On macOS the operator can [bind a signed-in official Codex CLI](docs/agent.md#绑定机主的-codex-cli) to one administrator. New chats for that account may default to 本机 Codex. This sends text, relevant history and print summaries to Codex while model files stay on the server. Select 本地规则 to keep the request local. A dedicated CLI for administrators and shared APIs are [separate options](docs/agent.md#提供方).

When the selected model matches the latest reply, use a follow-up suggestion to draft a question about a test print, color choices or wait time. Review it before sending.

**Follow progress.** Online chat and model creation can show [processing stages](docs/agent.md#查看进度和停止等待). The complete answer appears after validation. If you stop waiting, check your library before retrying. A save already in progress may still finish.

**Compare two versions.** In a regular chat on a wide screen, open another unarchived topic’s menu and choose 在右侧对照 to read it alongside the active chat. Only the main chat can send messages. Choose 打开该话题 to continue there. Alternatively, select 在右侧预览 on the model card to pin a preview using the original file dimensions. Switching preview versions leaves the chat attachment unchanged. Quote part of a reply or branch from a saved message before changing the material. Edit a question in place or regenerate an answer and switch versions on the message. Search by project, text or model name with ⌘/Ctrl + K.

**Share a conversation.** Choose 分享 to review the current version or last reply. Check the automatic masking and remove any remaining personal details. Download a PNG of the reviewed text, save TXT, Markdown or JSON, or print to PDF through the browser. Exports omit the comparison panel and model files. Files and queue entries have separate visibility controls. See the [interaction guide and limits](docs/design.md#chatgpt-web-常见操作对照) and [component sources](docs/components.md).

## Terminal and agents

Download CLI 0.2.0 and MCP 0.2.0 from 账号设置 → CLI 与技能 (Account settings → CLI and skills). MCP offers 16 tools, including job details, notifications and provider discovery. Substitute the actual site and username below. Only the CLI package is needed for terminal use.

```sh
npm install -g ./printroom.tgz ./printroom-mcp.tgz
printroom login member --site https://print.example.org
printroom status --json
printroom filaments PETG --json
printroom assets --json
printroom wait --json
printroom metrics --json
printroom skill install codex
codex mcp add printroom -- printroom-mcp --site https://print.example.org --read-only
```

Both the CLI and MCP offer `filaments` for reference and `metrics` for your own jobs. Use `assets` in the CLI or `inventory` in MCP for actual stock.

The [Skill](skills/printroom/SKILL.md) describes the workflow. The [MCP server](docs/mcp.md) exposes structured tools under the signed-in user's permissions. The built-in local assistant can suggest settings, and [Blender](docs/blender.md) can generate and edit bounded shapes. [Online providers](docs/agent.md) are optional. Review dimensions, materials and visibility before submitting.

See the [printer handoff](docs/printer.md), [model limits](docs/models.md), [queue](docs/queue.md) and [notifications](docs/mail.md) guides for operational details.

[MIT](LICENSE) · [Frontend components and licenses](docs/components.md). Independent community project. Product names identify compatible equipment. The illustration does not indicate live printer state.
