// A new tree built from Git blobs, never a clone or a branch of the operator's repo.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join, resolve, isAbsolute, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const git = (cwd, ...args) =>
  execFileSync('git', ['-C', cwd, ...args], {
    maxBuffer: 32 * 1024 * 1024,
    env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' },
  })
const digest = (data) => createHash('sha256').update(data).digest('hex')
const allow = new Set(
  (
    '.gitignore LICENSE README.md README.en.md .env.example package.json package-lock.json index.html vite.config.mjs ' +
    'cli/.gitignore cli/README.md cli/package.json cli/pack-skill.mjs cli/printroom.mjs cli/client.mjs cli/LICENSE ' +
    'mcp/.gitignore mcp/main.mjs mcp/package.json mcp/package-lock.json mcp/pack.mjs mcp/LICENSE skills/printroom/SKILL.md ' +
    'scripts/printer-gallery.py scripts/reel.py scripts/agent-codex.mjs scripts/blender-worker.py scripts/bundle.mjs scripts/export-public.mjs scripts/h3c-studio.py scripts/printer-snapshot.mjs scripts/printer-studio.mjs ' +
    'docs/preview/chat.webp docs/preview/login.webp docs/preview/workshop.webp public/mark.svg public/h3c-studio.glb public/h3c-studio.webp public/refill-black.png public/refill-white.png public/spool-black.png public/spool-white.png ' +
    'scripts/sync-beautiful.mjs scripts/sync-coss.mjs src/RoomShell.jsx src/RoomShell.css src/ui/LICENSE.assistant-ui ' +
    'src/upstream/beautiful/ApprovalCard.tsx src/upstream/beautiful/Chat.tsx src/upstream/beautiful/theme.css src/upstream/beautiful/README.md ' +
    'src/chat-history.mjs src/ui/ChatParts.jsx src/ui/ChatParts.css src/ui/SegmentedControl.jsx src/ui/SegmentedControl.css ' +
    'server/studio-receipt.mjs src/StudioReceipt.jsx src/StudioReceipt.css ' +
    'src/ui/LobeRoot.jsx src/ui/LobeRoot.css src/ui/LobeMessageFallback.jsx src/ui/PrintMark.jsx src/ui/PrintMark.css ' +
    'src/workshop/import.mjs src/workshop/makerworld.mjs src/workshop/LocalPreview.jsx src/chat/versions.mjs ' +
    'src/ui/ModelLibrary.jsx src/ui/ModelLibrary.css ' +
    'src/ui/LICENSE.beautiful-ui src/ui/LICENSE.affect src/ui/LICENSE.arc ' +
    'src/guides/SearchField.jsx src/guides/SearchField.css src/guides/FilterTable.jsx src/guides/FilterMenu.tsx src/guides/RecommendationCard.tsx src/guides/SelectionActions.jsx ' +
    'src/ui/coss.jsx src/ui/LICENSE.coss src/catalog.mjs src/filaments.mjs src/estimate-cost.mjs src/api.mjs src/base.css src/main.jsx src/preview-canvas.mjs src/preview-model.css src/preview-scene.mjs src/preview-settings.mjs src/guides/QuickPick.jsx src/guides/topics.mjs'
  ).split(' '),
)
const names = 'agent app assets auth blender catalog google jobs mail metrics models printer start'.split(' ')
for (const module of names) allow.add('server/' + module + '.mjs')
for (const component of 'App Auth Chat Guide Home Materials Metrics ModelViewer Printer3D Queue Reel Settings Submit Workshop'.split(
  ' ',
)) {
  allow.add('src/' + component + '.jsx')
  allow.add('src/' + component + '.css')
}
for (const doc of 'architecture operations accounts agent google catalog filaments components blender cli design inventory mail mcp metrics models printer product queue release server deployment workshop'.split(
  ' ',
))
  allow.add('docs/' + doc + '.md')
for (const suite of [
  ...names,
  'agent-client',
  'chat-history',
  'chat-versions',
  'workshop-import',
  'workshop-links',
  'chat-draft',
  'cli',
  'codex-owner',
  'filaments',
  'integration',
  'journey',
  'export',
  'e2e',
])
  allow.add('tests/' + suite + '.test.mjs')
allow.add('mcp/tests/stdio.test.mjs')
for (const printer of 'a1-mini a1 p3c p2s p1s p1p x1 x1e x1c h2d h2d-pro h2s h2c generic a2l x2d'.split(
  ' ',
)) {
  allow.add('public/printers/' + printer + '.webp')
}

// A reviewed registry is pinned here, not trusted solely because it is in Git.
// Re-review changed files and license terms before updating a manifest digest.
const pinned = new Map()
function pin(path, sha) {
  if (!/^[0-9a-f]{64}$/.test(sha) || pinned.has(path)) throw Error('组件清单重复或摘要无效')
  pinned.set(path, sha)
  allow.add(path)
}
pin('src/chat/Thread.Horizon.LICENSE', '07fe65d8e50b8c706b382dde3f1e9a83b28e8017388ada0d7ef43e8b3f0738ae')
pin('src/ui/LICENSE.flowbite-icons', 'b3282d91fbf0ac51c848c7f18fc82b67a1ffbcfaada35af81cfa0fd8966101d3')
pin('src/upstream/lobe/LICENSE', 'e30877f436714ad1d95afeecd22ab7c0f08d963ec20eacf1540995854f63beb5')
pin('src/upstream/lobe/README.md', '0121d194a5d38a09a4085b28e01a155b95b90534540726efb557a396b87a94f7')
// Every workshop model, its studio render and the catalog recording origin and
// licensing are one reviewed set. Never export an operator's personal library.
pin('src/workshop/catalog.mjs', 'af6fbe0b19c7b2fc20ad8041ad90e3815705b70439c3441258c2a6c19464ab61')
pin('public/workshop/bits.stl', '9521fe9edee1d5e81df11c1a71b7b626b99e2b9d16f656070a2c4bef9f496bae')
pin('public/workshop/bits.webp', '2083ada66c645fe1a1dab0c2045949fcc566989d69959088a6982fa4e278c4f4')
pin('public/workshop/chess.stl', 'bc083af8346f707e98fb5cf3033dabd83721e5314486c452504a64ca9281f82c')
pin('public/workshop/chess.webp', '2cb214b39be6c408a1b84eb04b6f3571c4f4557365f7a25f3130b5eae565804e')
pin('public/workshop/cord.stl', '8fd082eda2c546780d5e8a561fd60c42f07ca20f8261e9d80bb3d42c28ab8986')
pin('public/workshop/cord.webp', 'c4cdebd022aa2040067fa4396336b1826b6b4179a4d18fb8619727828e8c42f9')
pin('public/workshop/duo.stl', '209f6f488bf475269fa02a7e652ae96d1ddb53c26b8826de0155ce7ef03c13a0')
pin('public/workshop/duo.webp', '602814ebce1a5354eba8afecbcad16cb1448bd4280f145885f98edd1a67a7853')
pin('public/workshop/flute.stl', '9a1e1a468111760ab85488978258996081ada12622c33bd2754402fde3ca627e')
pin('public/workshop/flute.webp', '389e93d569ec8723a600d6e10666e9aecfcd44647eac6af4ec07da50a3b79c7e')
pin('public/workshop/fold.stl', 'fdacdf4164445d31459d7453528b7c89c4a98dbf722e04d06100617645e4f14e')
pin('public/workshop/fold.webp', 'c853d56fce659f4538224500c4c548e747002afa1606cf9d067e3817f0b6331a')
pin('public/workshop/gauge.stl', '6f55d9c3ae58393e7144387085b627597d1eb5208078078132351d41dda57229')
pin('public/workshop/gauge.webp', '769df34f4e4114ed2d4bd39db9029f7c7d11c0ea78ac0398608e23d8eee19732')
pin('public/workshop/lean.stl', '1f33d00e366b2f51a440b5b0d5f8e3795ecec2deb5a338c90dc17d209fde0004')
pin('public/workshop/lean.webp', '680da1d28bf29fcee42209549cc2158a5b66cf2acfb82b097f9875bf5a604048')
pin('public/workshop/swirl.stl', '4ed9228f6547df30db2a9e5dc624df581d997df347f4b98ede7aa7f126859dd4')
pin('public/workshop/swirl.webp', '228ccf9c116ce266ffeb3771f80fbb7b727141bcd473148c91c72d6c39502df9')
// Original Printroom mascot. A UI illustration only, with no printable counterpart.
pin('public/workshop/printmark.webp', 'be97976aacc213463b535ac516c498a0e3834f71d52f4be88f5be8224d5dac2f')
allow.add('src/ui/PrinterViewIcons.jsx')
allow.add('src/chat/AttachmentPromptBar.jsx')
allow.add('src/chat/AttachmentPromptBar.css')
allow.add('src/chat/AssistantAvatar.stills.js')
allow.add('src/chat/draft.mjs')

function registry(name, expected, count, rule) {
  const base = 'src/upstream/' + name + '/'
  const key = base + 'manifest.json'
  const bytes = readFileSync(join(root, key))
  if (digest(bytes) !== expected) throw Error('先复核第三方清单变更 ' + key)
  pin(key, expected)
  const manifest = JSON.parse(bytes)
  const files = manifest.files ?? manifest.items.flatMap((item) => item.files)
  if (files.length !== count) throw Error('来源文件数不匹配 ' + key)
  for (const f of files) {
    if (!rule.test(f.path)) throw Error('组件路径未核准 ' + key)
    pin(base + f.path, f.sha256)
  }
  if (manifest.license?.path === 'LICENSE') pin(base + 'LICENSE', manifest.license.sha256)
}
registry(
  'login',
  '69573a26f90127257fe184797d0d47f62552c701d20182bbe589babd3eeeb386',
  3,
  /^(?:LICENSE\.(?:primer|shadcn)|README\.md)$/,
)
registry(
  'beautiful',
  '57c3b68b558a18cbd471aa478fc9fa3d6f92a1315c7263dc0a36b81f3963ae3d',
  39,
  /^raw\/(?:components\/(?:atoms|primitives)\/[A-Za-z]+\.tsx|app\/beautifui\/[a-z-]+\.css)$/,
)
registry(
  'coss',
  '932d5a7a7672a97785e512ec02e62551cc7aec1d769521553024de8407a0e06c',
  65,
  /^(?:(?:ui|lib|hooks)\/[a-z-]+\.tsx?|theme\.css)$/,
)
for (const name of [
  'Welcome',
  'Sidebar',
  'Thread',
  'Composer',
  'History',
  'Toolbar',
  'Uploads',
  'AssistantAvatar',
]) {
  allow.add('src/chat/' + name + '.jsx')
  allow.add('src/chat/' + name + '.css')
}
for (const name of 'badge button dropdown-menu empty-state icon-button kbd message-actions notification-stack otp-input segmented-control skeleton spinner switch text-area text-field'.split(
  ' ',
)) {
  allow.add('src/upstream/affect/' + name + '.tsx')
}
for (const name of 'animated-counter file-dropzone gauge password-strength progress sparkline status-dot'.split(
  ' ',
)) {
  allow.add('src/upstream/arc/' + name + '.tsx')
  allow.add('src/upstream/arc/' + name + '.module.css')
}
allow.add('src/upstream/arc/motion-tokens.ts')
allow.add('src/upstream/arc/use-copy-feedback.ts')
allow.add('src/upstream/assistant/thread-shortcuts.ts')
allow.add('src/upstream/assistant/useStartOfToday.ts')

const risks = [
  /(?:^|[\s"'(=])(?:\/Users\/[^/\s]+\/|\/home\/[^/\s]+\/|[A-Z]:\\Users\\)/m,
  /[\w.+%-]+@(?!example\.(?:test|org|com|net)\b)[\w.-]+\.[a-z]{2,}/i,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----|(?:gh[pousr]_|github_pat_|sk-(?:proj-)?|npm_)[A-Za-z0-9_-]{20,}/,
  /(?:password|api[_-]?key|access[_-]?token|secret)\s*[:=]\s*["'][A-Za-z0-9+_\/=-]{20,}["']/i,
  /(?:https?|ssh):\/\/[^/\s@]+:[^/\s@]+@|op:\/\/[^\s/]+\/|codex:\/\/threads\//i,
  /\b(?:10\.\d+|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d+\.\d+\b/,
  /"(?:rolls|orders|prints|adjustments)"\s*:\s*\[\s*\{/,
]
export function checkFile(name, bytes, blocked = []) {
  if (!allow.has(name)) throw Error('路径未纳入公开许可清单，请独立审阅')
  if (pinned.has(name) && pinned.get(name) !== digest(bytes))
    throw Error('上游文件与已核准版本不一致 ' + name)
  const binary = /\.(png|webp|glb|stl)$/.test(name)
  if (binary) {
    const ok = name.endsWith('.png')
      ? bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a'
      : name.endsWith('.webp')
        ? bytes.toString('ascii', 0, 4) === 'RIFF' &&
          bytes.toString('ascii', 8, 12) === 'WEBP' &&
          bytes.readUInt32LE(4) === bytes.length - 8
        : name.endsWith('.stl')
          ? bytes.length > 84 &&
            bytes.subarray(0, 80).equals(Buffer.alloc(80)) &&
            bytes.length === 84 + 50 * bytes.readUInt32LE(80)
          : bytes.toString('ascii', 0, 4) === 'glTF'
    if (!ok) throw Error('非预期资产格式 ' + name)
  }
  const text = binary ? bytes.toString('latin1') : new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  if (name === '.env.example') {
    const assigned = text
      .split(/\r?\n/)
      .some((line) =>
        /^\s*#?\s*\w*(?:PASSWORD|_KEY|_PASS|SECRET|TOKEN|_USER|_CLIENT_ID)\s*=\s*\S/i.test(line),
      )
    if (assigned) throw Error('示例配置中不得写入登录或凭据字段值')
  }
  // The unmodified upstream example declares a synthetic signing secret. Only
  // this exact verified blob can hide this one assignment from heuristic scans.
  // The operator's block list still checks every byte of the original file.
  const inspected =
    pinned.get(name) === '19c83bcb33416fb22b8f02bda43e17cfade6feb1ba9cf2acedcc820fe9de7ad3'
      ? text.replace(/^const DEMO_SECRET = "[a-f0-9]{32}";$/m, '')
      : text
  const lower = text.toLowerCase()
  if (
    (!binary && text.includes('\0')) ||
    risks.some((pattern) => pattern.test(inspected)) ||
    blocked.some((term) => bytes.includes(Buffer.from(term)) || lower.includes(term.toLowerCase()))
  )
    throw Error('内容需人工检查 ' + name + '。已隐藏命中值')
}

function snapshot(blocked) {
  const paths = git(root, 'ls-files', '--stage', '-z').toString().split('\0').filter(Boolean)
  const entries = new Map()
  for (const line of paths) {
    const match = /^(100644|100755) ([a-f0-9]+) 0\t(.+)$/.exec(line)
    if (!match) throw Error('索引有冲突、链接或非常规文件')
    const [, mode, id, path] = match
    if (!allow.has(path))
      throw Error('发现未审核的暂存路径，请检查 git ls-files 中编号 ' + (entries.size + 1) + ' 的文件')
    const bytes = git(root, 'cat-file', 'blob', id)
    checkFile(path, bytes, blocked)
    entries.set(path, { bytes, mode: mode === '100755' ? 0o755 : 0o644 })
  }
  for (const key of [
    'LICENSE',
    'README.md',
    'package.json',
    'src/App.jsx',
    'server/app.mjs',
    'scripts/bundle.mjs',
  ]) {
    if (!entries.has(key)) throw Error('快照缺少 ' + key)
  }
  if (!entries.get('LICENSE').bytes.toString().startsWith('MIT License')) throw Error('需核实许可证')
  for (const key of pinned.keys()) {
    if (!entries.has(key)) throw Error('上游快照不完整 ' + key)
  }
  for (const file of ['coss', 'assistant-ui', 'beautiful-ui', 'affect', 'arc']) {
    const license = entries.get('src/ui/LICENSE.' + file)?.bytes.toString()
    if (!license?.includes('MIT License') || !license.includes('Copyright'))
      throw Error('请保留原作者许可 ' + file)
  }
  return entries
}

function files(dir, prefix = '') {
  const found = []
  for (const item of readdirSync(dir, { withFileTypes: true })) {
    if (!prefix && item.name === '.git' && item.isDirectory()) continue
    const key = prefix + item.name
    if (item.isDirectory()) found.push(...files(join(dir, item.name), key + '/'))
    else if (item.isFile()) found.push(key)
    else throw Error('目标中包含非常规文件或链接')
  }
  return found
}

export function syncSnapshot(dest, entries, apply = false) {
  if (!isAbsolute(dest)) throw Error('目标必须是绝对路径')
  dest = resolve(dest)
  if (existsSync(dest) && lstatSync(dest).isSymbolicLink()) throw Error('目标不能是符号链接')
  const real = existsSync(dest)
    ? realpathSync(dest)
    : join(realpathSync(dirname(dest)), dest.slice(dirname(dest).length))
  if ((real + sep).startsWith(root + sep) || (root + sep).startsWith(real + sep))
    throw Error('源和目标必须相互独立')
  const prior = existsSync(dest) ? files(dest) : []
  if (existsSync(join(dest, '.git'))) {
    if (git(dest, 'status', '--porcelain', '--untracked-files=all').length)
      throw Error('目标工作区存在未提交修改')
  } else if (prior.length) throw Error('首次导出需要空目录')
  if (prior.some((key) => !entries.has(key))) throw Error('目标存在过期或额外文件，请人工审阅并单独处理')
  const manifest = []
  for (const [path, { bytes, mode }] of entries) {
    if (!allow.has(path)) throw Error('路径不在清单')
    if (path.startsWith('public/workshop/') && mode !== 0o644) throw Error('工坊模型和封面不能是可执行文件')
    const file = join(dest, path)
    const hash = digest(bytes)
    if (pinned.has(path) && pinned.get(path) !== hash) throw Error('导出摘要不匹配 ' + path)
    const action = !existsSync(file)
      ? 'add'
      : hash === digest(readFileSync(file)) && (lstatSync(file).mode & 0o111) === (mode & 0o111)
        ? 'same'
        : 'update'
    manifest.push({ path, action, sha256: hash, bytes: bytes.length })
  }
  if (apply)
    for (const { path, action } of manifest) {
      if (action === 'same') continue
      const file = join(dest, path)
      mkdirSync(dirname(file), { recursive: true })
      const { bytes, mode } = entries.get(path)
      writeFileSync(file + '.publishing', bytes, { flag: 'wx', mode })
      renameSync(file + '.publishing', file)
    }
  return { apply, changed: manifest.filter((m) => m.action !== 'same').length, manifest }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [target, flag, ...extra] = process.argv.slice(2)
  if (!target || extra.length || (flag && flag !== '--apply'))
    throw Error('node scripts/export-public.mjs /absolute/target [--apply]')
  const file = process.env.PRINTROOM_DENY_FILE
  if (file && realpathSync(file).startsWith(root + sep)) throw Error('拒绝词文件必须留在开发仓库外')
  const blocked = file
    ? readFileSync(file, 'utf8')
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean)
    : []
  console.log(JSON.stringify(syncSnapshot(target, snapshot(blocked), flag === '--apply'), null, 2))
}
