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
    'docs/preview/chat.webp public/mark.svg public/h3c-studio.glb public/h3c-studio.webp public/refill-black.png public/refill-white.png public/spool-black.png public/spool-white.png ' +
    'src/chat-history.mjs src/ui/ChatParts.jsx src/ui/ChatParts.css src/ui/SegmentedControl.jsx src/ui/SegmentedControl.css ' +
    'server/studio-receipt.mjs src/StudioReceipt.jsx src/StudioReceipt.css ' +
    'src/ui/ModelLibrary.jsx src/ui/ModelLibrary.css ' +
    'src/ui/LICENSE.beautiful-ui src/ui/LICENSE.affect src/ui/LICENSE.arc ' +
    'src/ui/coss.jsx src/ui/LICENSE.coss src/catalog.mjs src/filaments.mjs src/estimate-cost.mjs src/api.mjs src/base.css src/main.jsx src/preview-canvas.mjs src/preview-model.css src/preview-scene.mjs src/preview-settings.mjs src/guides/QuickPick.jsx src/guides/topics.mjs'
  ).split(' '),
)
const names =
  'agent app assets auth blender catalog google jobs mail metrics models printer start'.split(' ')
for (const module of names) allow.add('server/' + module + '.mjs')
for (const component of 'App Auth Chat Guide Home Materials Metrics ModelViewer Printer3D Queue Reel Settings Submit'.split(
  ' ',
)) {
  allow.add('src/' + component + '.jsx')
  allow.add('src/' + component + '.css')
}
for (const doc of 'architecture operations accounts agent google catalog filaments components blender cli design inventory mail mcp metrics models printer product queue release server deployment'.split(
  ' ',
))
  allow.add('docs/' + doc + '.md')
for (const suite of [
  ...names,
  'chat-history',
  'cli',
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
  const binary = /\.(png|webp|glb)$/.test(name)
  if (binary) {
    const ok = name.endsWith('.png')
      ? bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a'
      : name.endsWith('.webp')
        ? bytes.toString('ascii', 0, 4) === 'RIFF' &&
          bytes.toString('ascii', 8, 12) === 'WEBP' &&
          bytes.readUInt32LE(4) === bytes.length - 8
        : bytes.toString('ascii', 0, 4) === 'glTF'
    if (!ok) throw Error('非预期资产格式 ' + name)
  }
  const text = binary
    ? bytes.toString('latin1')
    : new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  if (name === '.env.example') {
    const assigned = text
      .split(/\r?\n/)
      .some((line) =>
        /^\s*#?\s*\w*(?:PASSWORD|_KEY|_PASS|SECRET|TOKEN|_USER|_CLIENT_ID)\s*=\s*\S/i.test(line),
      )
    if (assigned) throw Error('示例配置中不得写入登录或凭据字段值')
  }
  const lower = text.toLowerCase()
  if (
    (!binary && text.includes('\0')) ||
    risks.some((pattern) => pattern.test(text)) ||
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
  if (
    entries.has('src/ui/coss.jsx') &&
    !entries.get('src/ui/LICENSE.coss')?.bytes.toString().includes('MIT License')
  )
    throw Error('发布组件前请保留原作者许可')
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
    const file = join(dest, path)
    const hash = digest(bytes)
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
