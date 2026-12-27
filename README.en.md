# Printroom

[简体中文](README.md) · [繁體中文](README.zh-TW.md) · **English** · [日本語](README.ja.md) · [Русский](README.ru.md)

**v0.8.6** · [Self-hosting](docs/operations.md) · [Printers](docs/catalog.md) · [CLI and Skill](docs/cli.md) · [MCP](docs/mcp.md) · [Development](docs/architecture.md)

<img align="right" src="public/h3c-studio.webp" alt="Illustration of the H3C with AMS 3H" width="32%">

Share a 3D printer with friends, a club or a small workshop. Members can pick a design, upload a file or ask the assistant to draft a model. They can check stock, join the queue and receive pickup notices. The operator reviews requests, sends prints from a slicer and clears the build plate.

**Each site queues jobs for one active printer.** The default is a Bambu Lab H3C with AMS 3H. The queue works without telemetry. When the printer is offline, even an empty queue requires the operator to confirm a start time. The website never starts the printer.

After starting the local server, open the [dashboard](http://127.0.0.1:38164/), [workshop](http://127.0.0.1:38164/#workshop), [model library](http://127.0.0.1:38164/#models) or [chat](http://127.0.0.1:38164/#chat). The interface and most guides are in Chinese.

On H3C, check filament diameter, hotend and feed path in the [compatibility guide](http://127.0.0.1:38164/#guide?hotend=tpu-75a). In chat, [search the workshop](docs/workshop.md) to reopen saved links and favorites.

<br clear="right">

[![Printroom sign-in and printer gallery](docs/preview/login.webp)](http://127.0.0.1:38164/)

## Start on your computer

Use Node.js 22.18 or later with npm. Run these commands from the source directory in Bash on macOS or Linux. Choose a unique 12–128 character administrator password and store it in a password manager. The prompt hides your input.

```bash
npm ci --include=dev
npm run build
export PRINTROOM_DATA="$HOME/.printroom-data"
mkdir -p -m 700 "$PRINTROOM_DATA"
(
  IFS= read -r -s -p 'Admin password > ' PRINTROOM_PASSWORD || exit 1
  echo
  export PRINTROOM_PASSWORD PRINTROOM_ADMIN=owner
  node server/start.mjs
)
```

1. Sign in to the [dashboard](http://127.0.0.1:38164/) as `owner`. Press **⌘/Ctrl + K** outside a text field or choose 搜索工作台 to find settings, your models and queued jobs, materials and workshop designs.
2. Go to 耗材库 → 管理库存 to add your first real spool, or [connect a read-only inventory](docs/operations.md#inventory). With no selectable material, you can upload and preview files but cannot queue jobs.
3. On subsequent starts, use the same `PRINTROOM_DATA` and run `npm start`. Export the path again in a new terminal. Bootstrap settings never reset an existing administrator. Unattended deployments can use a [private bootstrap file](docs/server.md#首次启动).

## Try a model

[![Browse models in Printroom](docs/preview/workshop.webp)](http://127.0.0.1:38164/#workshop)

Open 创意工坊 and search for 手机架 (phone stand). Choose 斜倚手机架, rotate it and check the dimensions. Choose 仅加入模型库 to save it, 带入对话 to start a chat or 设置打印 to configure a print. All three save the file to your library. **Only confirming a job submission puts it in the queue.**

| Source | How to get the file |
| --- | --- |
| [28 bundled models](docs/workshop-catalog.md) | Filter by size and suggested material, preview in 3D and use the model directly on the site. |
| [48 MakerWorld links](docs/makerworld-sources.md) | Search a curated selection from China and global sites or paste a model URL. Check the creator’s terms and download the file on MakerWorld, then import it here. Printroom never signs in to MakerWorld or downloads on your behalf. |
| [Smithsonian Open Access](docs/open-catalog.md) | Choose 获取开放目录 and search for “Chandra”. Preview eligible files and download an STL directly. Pick one part at a time from a ZIP. A download alone leaves your library unchanged. |

After a [workshop import](docs/workshop.md), look up the [original design and any profile ID](docs/model-origin.md) in your own library. Reimporting the same file preserves its recorded source. A source link cannot establish permission to use a model.

To check a file before uploading, click 本机预览 in the model library or open a pending chat attachment. The browser previews models up to 32 MiB locally. The regular file picker and drop zone in the library upload files immediately.

You can also choose 上传模型 to upload an [STL, OBJ or source 3MF](docs/models.md) up to 80 MiB per file. The site stores the complete original, which administrators can read. Remove private metadata first and exclude sliced projects containing G-code. The preview uses geometry only and ignores the source project’s print settings.

When you open MakerWorld from a listed or saved entry, the workshop can remember one pending import for this tab. After downloading an authorized copy, choose 继续导入 to return to the same work. Check its author and license before uploading.

## From chat to a print draft

[![Printroom chat and print settings](docs/preview/chat.webp)](http://127.0.0.1:38164/#chat)

1. Choose 与助手设计 on the dashboard to start fresh, or 对话 in the sidebar to resume your previous thread. Type `/` for prompts or `@` to find your models. Choose 找模型 to search the workshop or **+** to attach files. After a batch upload, pick one model to continue.
2. Try “不要红色，换成白色 PLA，层高零点二，不对，改成零点一六，做两份” (skip red, use white PLA, layer height 0.2, correction, 0.16, two copies). With [local rules](docs/spoken.md), check for a 0.16 mm layer height and two copies. Browsers that support [Chinese dictation](docs/agent.md#输入和隐私) may send audio to a speech service. Review the transcription before sending.
3. If you navigate away with an unsent question or pending attachment, choose 继续对话 to keep editing. After editing a question or regenerating a reply, select the version number to compare the models and print settings for that turn before switching. Opening the workshop from the composer keeps your draft and attachment in the original tab. After importing a file, return to the conversation and select it under **My models**. Use **Refresh library** for uploads from another device. A file with the same name cannot silently replace a missing attachment. On wide screens, choose 在右侧对照 to draft in a second conversation. 切换并发送 swaps the two panes and sends that follow-up. Only one answer runs at a time. Use 在右侧预览 to compare model versions. Changing the preview leaves your attachment unchanged. Check IDs and dimensions before continuing. Choose 改用本次结果 to switch to the latest result if needed. In chat, **⌘/Ctrl + K** searches conversations.
4. Choose 确认打印参数 and review the printer, size, copies, materials, supports and visibility. Enable 私密打印 for a private job. Creating or previewing a draft never submits it.

With browser speech recognition and an installed Chinese voice, choose 语音问答 to dictate one question. Check the transcript before sending. Only the next answer is read aloud. Dictation may use the browser’s online service and stays hidden in temporary and private job conversations.

**Assistants and network use.** A fresh install uses local rules. With [Blender](docs/blender.md) configured, try “做一个 40×18×2 mm 的标签，孔径 4 mm” for a tag with a 4 mm hole. On macOS, the operator can [bind an official Codex CLI login](docs/agent.md#绑定机主的-codex-cli) to one administrator. New chats for that account may default to 本机 Codex. It sends text, relevant history and print summaries to an online service. Model files stay on your site. Select 本地规则 before sending to keep the text local. The site handles questions such as queue timing directly. Each reply identifies the assistant that answered.

The operator’s bound Codex login, Codex API and Claude API support [streaming text previews](docs/agent.md#查看进度和停止等待). Final replies and settings appear after validation. The dedicated Codex CLI and local rules return a complete answer at once. A save in progress may finish even if you stop waiting. Check the library before retrying.

### Save and share

- Chats stay in the current tab by default. On a personal device you can opt into 30-day browser storage, which persists after signing out.
- Enable [cross-device sync](docs/conversations.md) per conversation. The server stores the selected chat, versions, settings and model IDs in plain text. Retrieve it with the same account. Switching chats or leaving the page pauses sync. Account copies expire after 30 days without an update. Clearing local history leaves account copies intact.
- Review the automatically masked text before [sharing](docs/sharing.md) a version or a single reply. Export PNG, TXT, Markdown or JSON, or print to PDF. For ordinary chats you can also create expiring, read-only links. Any signed-in site member with the link can read it. Links omit model files and must be revoked separately. Revocation cannot recall copies. Temporary chats and chats marked for private jobs support local export only.

## Invite members and handle jobs

First [set up HTTPS](docs/operations.md#https). Keep the server on loopback and set `PRINTROOM_ORIGIN` to the exact public origin including any nonstandard port. Follow the [server guide](docs/server.md) for reverse proxy settings. The server does not load [.env.example](.env.example) automatically.

| Who | Action |
| --- | --- |
| Operator | Open the avatar at the bottom of the sidebar, then 账号设置 → 邀请码. Create and privately deliver an invitation. You can limit uses or revoke it. |
| Member | [Register](docs/accounts.md) and optionally stay signed in for 30 days. Review the model, settings and visibility before confirming submission. |
| Operator | Review and hand off the first job. Hold unready jobs and release them to the back of the queue. Review and dispatch in the slicer. Record the start once printing begins. |
| Operator | After success or failure, remove the print, reset the plate and [confirm clearance](docs/queue.md). Record pickup or shipment separately. |
| Member | Check in-app notices. With [SMTP](docs/mail.md) configured, verify your email address and opt into mail. Arrange addresses and charges separately. |

**Job visibility.** Web and CLI submissions show other members the job title, username and basic settings by default. Private jobs show only an anonymous placeholder, progress and estimates to other ordinary members. In either mode only the submitter and administrators can see the model file, notes and delivery details.

### Check materials, time and cost

Use the guide’s [25 filament profiles](docs/filaments.md) for reference. Check diameter, color and loaded slots in [inventory](docs/inventory.md). Check verified and unverified stock separately. If one print needs 350 g, two spools with 200 g left each cannot supply it from a single spool. Use 已验收单卷 ≥ to filter by verified single-spool weight. Submitting a job never reserves stock.

The submission page shows how it estimated print time. It can use volume and surface area when reliable mesh data is available. Otherwise it falls back to bounding dimensions or a placeholder. Check the actual slice before printing.

Use the operator’s 试算 in 打印统计 to try material and machine prices without saving them. For example, 100 g at ¥40/kg and 90 minutes at ¥2/hour come to ¥7 before electricity, labor and other costs.

打印统计 groups waiting, printing, pauses and bed clearance by submission month. Operators can compare [estimates and actuals](docs/metrics.md) for material, electricity, machine time and labor. Members see only their own timings and any estimated totals the operator shares with them.

### Hand an H3C job to Bambu Studio

On a Mac, the operator can [slice supported single-color, single-plate jobs offline](docs/printer.md). After handoff, run `slice` to generate a receipt. Refresh it in the queue and check diagnostics, settings, material usage and time. Adopting the estimate never consumes stock or starts a print. Handle multicolor jobs and other printers manually in the appropriate slicer.

Use `prepare` to export a geometry-only STL with copies, scale and relative placement already applied. **Import one copy in millimeters at 100% scale in desktop Studio.** Set the material and process manually, check placement and slice again before sending.

## Terminal and agents

Download the CLI and MCP packages (both version 0.3.4) from 账号设置 → CLI 与技能. Run these commands in your download directory and replace the sample username and site. Terminal-only use requires just `printroom.tgz`.

```sh
npm install -g ./printroom.tgz ./printroom-mcp.tgz
printroom login member --site https://print.example.org
printroom whoami --json
printroom workshop 手机架 --json
printroom assets "PLA Basic 白" --grams 350 --json
printroom wait --json
```

These optional commands add the [Skill](skills/printroom/SKILL.md) and read-only [MCP server](docs/mcp.md) to Codex. See the [CLI guide](docs/cli.md) and [MCP guide](docs/mcp.md) for Claude Code setup and write confirmations.

```sh
printroom skill install codex
codex mcp add printroom -- printroom-mcp --site https://print.example.org --read-only
```

MCP exposes 13 tools in read-only mode, 18 with writes enabled and 19 when an upload workspace is also configured. Writes and chat require client form confirmation. MCP job drafts default to private. For a private CLI submission, add `--private`.

## Customize your site

- Set `PRINTROOM_CATALOG_FILE` to a [printer catalog](docs/catalog.md). Its `activeId` selects the active machine. The sign-in page lists configured models publicly. Browsing them never changes the queue. All 16 built-in models have rotatable 3D illustrations. Custom printers use a generic static image.
- [Build-time labels](docs/operations.md#branding) use `VITE_PRINTROOM_PENDING`, `VITE_PRINTROOM_PENDING_NOTE` and `VITE_PRINTROOM_PICKUP` for offline status and pickup instructions. These public labels leave queue rules unchanged.
- [Google sign-in](docs/google.md) is optional. New users still need an invitation. Existing users link their accounts in Settings. Set a local Printroom password before using the CLI.
- [Back up and restore](docs/operations.md#备份升级与回滚) the entire data directory. Keep external inventory and configuration separately. Reconcile the queue with the physical printer after upgrades.

[Architecture and tests](docs/architecture.md) · [Interaction design](docs/design.md) · [Lobe UI components and adaptations](src/upstream/lobe/README.md) · [Contributing](CONTRIBUTING.md)

Printroom uses the [MIT license](LICENSE). Chat uses Lobe UI, a send button and icons adapted from Lobe Editor, and the assistant-ui runtime. Check [third-party licenses](docs/components.md) and [model sources](docs/workshop-catalog.md) separately. Check each external design’s terms with its creator. Printroom is an independent community project. Printer illustrations are for reference only.
