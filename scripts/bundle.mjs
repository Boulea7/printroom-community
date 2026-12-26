// Isolate npm prepack outputs from the source tree and concurrent builds.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
  lstatSync,
  copyFileSync,
  chmodSync,
} from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { zipSync } from 'fflate'

const root = fileURLToPath(new URL('../', import.meta.url))
const dest = join(root, '.data/bundles')
mkdirSync(dest, { recursive: true, mode: 0o700 })
const temp = mkdtempSync(join(dest, '.pack-'))
const stockFiles = ['material-stock.mjs', 'material-filter.mjs', 'search-terms.mjs']
const files = [
  'cli/package.json',
  'cli/README.md',
  'cli/client.mjs',
  'cli/printroom.mjs',
  'cli/pack-skill.mjs',
  'skills/printroom/SKILL.md',
  'mcp/package.json',
  'mcp/main.mjs',
  'mcp/pack.mjs',
  'docs/mcp.md',
  'src/preview-settings.mjs',
  ...stockFiles.map((name) => 'src/' + name),
]
// npm records file permissions in the tar header. Only normalize files in
// this private staging directory. npm adds execute bits to declared bins.
function stage(src, target) {
  if (!lstatSync(src).isFile()) throw Error('只允许普通包源文件 ' + src)
  mkdirSync(dirname(target), { recursive: true })
  copyFileSync(src, target)
  chmodSync(target, 0o644)
}

const artifacts = new Map()
try {
  for (const path of files) {
    stage(join(root, path), join(temp, path))
  }
  for (const [name, output, required] of [
    [
      'cli',
      'printroom.tgz',
      ['client.mjs', 'printroom.mjs', 'SKILL.md', 'LICENSE', 'estimate.mjs', ...stockFiles],
    ],
    [
      'mcp',
      'printroom-mcp.tgz',
      ['main.mjs', 'shared.mjs', 'estimate.mjs', ...stockFiles, 'README.md', 'LICENSE'],
    ],
  ]) {
    const cwd = join(temp, name)
    stage(join(root, 'LICENSE'), join(cwd, 'LICENSE'))
    const args = ['pack', '--json', '--ignore-scripts=false', '--offline', '--workspaces=false']
    const packed = JSON.parse(
      execFileSync(
        process.env.npm_execpath ? process.execPath : 'npm',
        process.env.npm_execpath ? [process.env.npm_execpath, ...args] : args,
        { cwd, encoding: 'utf8' },
      ),
    )
    // npm 10/11 return an array. npm 12 keys pack --json by package name.
    const expected = '@printroom/' + name
    const result = Array.isArray(packed) ? packed[0] : packed?.[expected]
    if (result?.name !== expected || !Array.isArray(result.files) || !result.filename)
      throw Error('npm pack 未返回 ' + expected + ' 的文件清单')
    if (!required.every((path) => result.files.some((f) => f.path === path && f.size > 0))) {
      throw Error(name + ' 包缺少必需文件，请检查 prepack 与 files')
    }
    artifacts.set(output, readFileSync(join(cwd, result.filename)))
  }
  const skill = readFileSync(join(temp, 'skills/printroom/SKILL.md'))
  if (!skill.toString().includes('name: printroom')) throw Error('请核对 Skill 名称')
  artifacts.set(
    'printroom-skill.zip',
    zipSync(
      { 'printroom/SKILL.md': skill, 'printroom/LICENSE': readFileSync(join(root, 'LICENSE')) },
      { mtime: new Date(2000, 0, 1) },
    ),
  )
  for (const [name, bytes] of artifacts) {
    writeFileSync(join(temp, name), bytes, { mode: 0o600 })
    renameSync(join(temp, name), join(dest, name))
    console.log(name, bytes.length + ' B', 'sha256', createHash('sha256').update(bytes).digest('hex'))
  }
} finally {
  rmSync(temp, { recursive: true, force: true })
}
