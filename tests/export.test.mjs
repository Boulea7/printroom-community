import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  existsSync,
  lstatSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { checkFile, readBlobs, syncSnapshot } from '../scripts/export-public.mjs'

test('the public guides link to every other edition and the contribution guide', () => {
  const guides = ['README.md', 'README.en.md', 'README.zh-TW.md', 'README.ja.md', 'README.ru.md']
  for (const name of [...guides, 'CONTRIBUTING.md']) {
    const bytes = readFileSync(new URL('../' + name, import.meta.url))
    checkFile(name, bytes)
    if (name === 'CONTRIBUTING.md') continue
    const text = bytes.toString('utf8')
    for (const target of [...guides, 'CONTRIBUTING.md']) {
      if (target !== name) assert.ok(text.includes(`](${target})`), `${name} should link to ${target}`)
    }
  }
})

test('only named source files may cross the release boundary', () => {
  for (const name of [
    'private/config.mjs',
    '../README.md',
    'README.local.md',
    'public/inventory.json',
    'public/workshop/user.stl',
    'server/google-credential.mjs',
    'src/chat/ConversationSync.json',
    'public/workshop/printmark.stl',
    'public/workshop/user.webp',
    'public/workshop/model.gcode',
    'src/workshop/private.json',
    'src/workshop/catalog.local.mjs',
    'public/printers/unreviewed.webp',
    'public/printers/unreviewed.glb',
    '.env',
    '.git/config',
    '.github/workflows/unreviewed.yml',
    'src/unreviewed.jsx',
    'src/ui/LICENSE.unreviewed',
    'src/ui/ChatParts.bak',
    'src/chat-history.json',
    'src/chat/draft.json',
    'src/chat/draft.local.mjs',
    'src/chat/Uploads.json',
    'src/upstream/login/personal.json',
    'src/upstream/lobe/unreviewed.tsx',
    'tests/chat-history.local.mjs',
    'tests/codex-owner.local.mjs',
    'tests/agent-client.local.mjs',
    'docs/family.md',
  ]) {
    assert.throws(() => checkFile(name, Buffer.from('text')))
  }
  for (const name of [
    'src/ui/LICENSE.coss',
    'src/ui/LICENSE.beautiful-ui',
    'src/ui/LICENSE.affect',
    'src/ui/LICENSE.arc',
    'src/chat-history.mjs',
    'src/guides/FilterMenu.tsx',
    'src/chat/Uploads.jsx',
    'src/chat/Uploads.css',
    'src/chat/AssistantAvatar.jsx',
    'src/chat/AssistantAvatar.stills.js',
    'src/chat/AssistantAvatar.css',
    'src/chat/AttachmentPromptBar.jsx',
    'src/chat/AttachmentPromptBar.css',
    'src/chat/draft.mjs',
    'tests/chat-draft.test.mjs',
    'tests/guide-stock.test.mjs',
    'tests/chat-history.test.mjs',
    'tests/codex-owner.test.mjs',
    'tests/agent-client.test.mjs',
    'src/ui/ChatParts.jsx',
    'src/ui/ChatParts.css',
    'src/Workshop.jsx',
    'src/Workshop.css',
    'src/workshop/LocalPreview.jsx',
    'src/workshop/import.mjs',
    'src/workshop/makerworld.mjs',
    'src/chat/Welcome.jsx',
    'src/chat/Welcome.css',
    'src/chat/versions.mjs',
    'src/chat/version-diff.mjs',
    'tests/version-diff.test.mjs',
    'src/chat/question-editor.mjs',
    'tests/question-editor.test.mjs',
    'src/model-updates.mjs',
    'tests/model-updates.test.mjs',
    'src/ui/LobeRoot.jsx',
    'src/ui/LobeRoot.css',
    'src/ui/LobeMessageFallback.jsx',
    'src/ui/PrintMark.jsx',
    'src/ui/PrintMark.css',
    'src/ui/ModelLibrary.jsx',
    'src/ui/ModelLibrary.css',
    'server/studio-receipt.mjs',
    'src/StudioReceipt.jsx',
    'src/StudioReceipt.css',
    'src/ui/SegmentedControl.jsx',
    'src/ui/SegmentedControl.css',
    'src/ui/coss.jsx',
    'server/catalog.mjs',
    'src/catalog.mjs',
    'tests/catalog.test.mjs',
    'server/google.mjs',
    'docs/google.md',
    'docs/components.md',
    'docs/workshop.md',
    'scripts/printer-gallery.py',
  ]) {
    checkFile(name, Buffer.from('public'))
  }
  const workflow = '.github/workflows/ci.yml'
  checkFile(workflow, readFileSync(new URL('../' + workflow, import.meta.url)))
  assert.throws(() => checkFile('.env.example', Buffer.from('# PRINTROOM_GOOGLE_CLIENT_ID=private')))
  checkFile('README.md', Buffer.from('operator@example.org'))
  assert.throws(() => checkFile('.env.example', Buffer.from('PRINTROOM_SMTP_PASS=example')))
  checkFile('.env.example', Buffer.from('# PRINTROOM_SMTP_PASS='))
  assert.throws(() => checkFile('public/h3c-studio.glb', Buffer.from('invalid')))
})

test('third-party inventories are pinned, complete and cannot admit sibling data', () => {
  for (const key of [
    'src/chat/Thread.Horizon.LICENSE',
    'src/chat/Composer.Editor.LICENSE',
    'src/ui/LICENSE.flowbite-icons',
    'src/upstream/lobe/LICENSE',
    'src/upstream/lobe/README.md',
  ]) {
    checkFile(key, readFileSync(new URL('../' + key, import.meta.url)))
    assert.throws(() => checkFile(key, Buffer.from('altered notice')), /上游文件/)
  }
  checkFile('src/ui/PrinterViewIcons.jsx', Buffer.from('public'))
  for (const library of ['beautiful', 'coss', 'login']) {
    const base = 'src/upstream/' + library + '/'
    const read = (path) => readFileSync(new URL('../' + base + path, import.meta.url))
    const bytes = read('manifest.json')
    checkFile(base + 'manifest.json', bytes)
    const manifest = JSON.parse(bytes)
    const items = manifest.files ?? manifest.items.flatMap((item) => item.files)
    for (const { path } of items) checkFile(base + path, read(path))
    assert.throws(() => checkFile(base + 'manifest.json', Buffer.from('{}')), /上游文件/)
    assert.throws(() => checkFile(base + items[0].path, Buffer.from('modified')), /上游文件/)
    assert.throws(() => checkFile(base + 'ui/personal.tsx', Buffer.from('unknown')), /路径/)
  }
  const key = 'src/upstream/beautiful/raw/components/primitives/CredentialSetup.tsx'
  const example = readFileSync(new URL('../' + key, import.meta.url))
  assert.throws(() => checkFile(key, Buffer.concat([example, Buffer.from(' ')])), /上游文件/)
  assert.throws(() => checkFile(key, example, ['DEMO_SECRET']), /内容需人工检查/)
  for (const name of [
    'src/upstream/arc/all.tsx',
    'src/upstream/affect/unreviewed.tsx',
    'src/upstream/assistant/user.ts',
    'src/chat/history.json',
    'src/chat/Unreviewed.jsx',
  ]) {
    assert.throws(() => checkFile(name, Buffer.from('unknown')), /路径/)
  }
})

test('Lobe UI direct imports in the attribution table follow the current page sources', () => {
  const src = new URL('../src/', import.meta.url)
  const attribution = readFileSync(new URL('upstream/lobe/README.md', src), 'utf8')
  const direct = attribution.split('## 直接导入')[1].split('## 发送按钮与图标')[0]
  const rows = direct.split('\n').filter((line) => line.startsWith('| ['))
  const expected = []
  for (const name of readdirSync(src, { recursive: true })
    .map((path) => path.replaceAll('\\', '/'))
    .sort()) {
    if (name.startsWith('upstream/') || !/\.(?:jsx?|tsx?|css|mjs)$/.test(name)) continue
    const contents = readFileSync(new URL(name, src), 'utf8')
    const imports = new Set([...contents.matchAll(/['"]@lobehub\/ui\/([\w./-]+)['"]/g)].map((m) => m[1]))
    if (imports.size)
      expected.push(
        '| [' +
          name +
          '](../../' +
          name +
          ') | ' +
          [...imports]
            .sort()
            .map((path) => '`' + path + '`')
            .join('、') +
          ' |',
      )
  }
  assert.ok(expected.length > 0)
  assert.deepEqual(rows, expected)
})

test('Lobe UI maps reviewed files and preserves both upstream notices', () => {
  const base = new URL('../src/upstream/lobe/', import.meta.url)
  const notices = readFileSync(new URL('LICENSE', base), 'utf8')
  assert.match(notices, /Copyright \(c\) 2023 LobeHub/)
  assert.match(notices, /Copyright \(c\) Atai Barkai/)
  const map = readFileSync(new URL('README.md', base), 'utf8')
  assert.match(map, /27afdbfcd35a1537b792718391471e9cd5d545a2/)
  const [before, adaptations] = map.split('## 适配清单')
  const rowsFor = (text) => text.split('\n').filter((line) => line.startsWith('| `src/'))
  const editor = rowsFor(before)
  assert.equal(editor.length, 3)
  for (const row of editor)
    assert.match(row, /^\| `src\/react\/SendButton\/(?:components\/)?\w+\.tsx` \| `[a-f0-9]{64}` \|$/)
  assert.match(before, /e6f7a0e96e503caa1c6bafb926ccb0a18b82db2e/)
  assert.match(readFileSync(new URL('../../chat/Composer.Editor.LICENSE', base), 'utf8'), /MIT License/i)
  const rows = rowsFor(adaptations)
  assert.ok(rows.length)
  const seen = new Set()
  for (const row of rows) {
    const [, target, source, hash] = row.split('|').map((s) => s.trim().replaceAll('`', ''))
    assert.match(source, /^src\/[\w./-]+\.(?:[jt]sx?|css)$/)
    assert.match(hash, /^[a-f0-9]{64}$/)
    assert.ok(!seen.has(target + ':' + source))
    seen.add(target + ':' + source)
    const file = new URL('../' + target, import.meta.url)
    assert.ok(existsSync(file), target)
    assert.ok(readFileSync(file, 'utf8').includes(source), target + ' no longer names ' + source)
  }
})

test('login attribution only references the reviewed public GitHub revisions', () => {
  const base = new URL('../src/upstream/login/', import.meta.url)
  const { upstream } = JSON.parse(readFileSync(new URL('manifest.json', base)))
  assert.equal(upstream.length, 8)
  for (const ref of upstream) {
    assert.match(
      ref.source,
      /^https:\/\/raw\.githubusercontent\.com\/(?:primer\/react|shadcn-ui\/ui)\/[a-f0-9]{40}\//,
    )
    assert.equal(
      ref.source,
      ref.url.replace('github.com/', 'raw.githubusercontent.com/').replace('/blob/', '/'),
    )
    assert.match(ref.sha256, /^[a-f0-9]{64}$/)
  }
  for (const name of ['LICENSE.primer', 'LICENSE.shadcn']) {
    const bytes = readFileSync(new URL(name, base))
    assert.match(bytes.toString(), /^MIT License/)
    assert.throws(() => checkFile('src/upstream/login/' + name, bytes, ['MIT License']), /内容需人工检查/)
  }
})

test('approved screenshots and printer previews cannot be swapped with another valid WebP', () => {
  const read = (path) => readFileSync(new URL('../' + path, import.meta.url))
  const example = read('public/h3c-studio.webp')
  checkFile('public/h3c-studio.webp', example)
  const printers = 'a1-mini a1 p3c p2s p1s p1p x1 x1e x1c h2d h2d-pro h2s h2c generic a2l x2d'.split(' ')
  for (const path of [
    'public/h3c-icon.webp',
    'public/spool-icon.webp',
    ...printers.map((name) => 'public/printers/' + name + '.webp'),
    ...['chat', 'login', 'workshop'].map((name) => 'docs/preview/' + name + '.webp'),
  ]) {
    const image = read(path)
    if (path.endsWith('-icon.webp')) assert.ok(image.length < 4096, path)
    checkFile(path, image)
    assert.equal(image.subarray(0, 4).toString(), 'RIFF')
    assert.equal(image.subarray(8, 12).toString(), 'WEBP')
    assert.equal(image.readUInt32LE(4), image.length - 8)
    assert.throws(() => checkFile(path, image.subarray(0, 16)))
    if (!image.equals(example)) assert.throws(() => checkFile(path, example), /上游文件/)
    image[image.length - 1] ^= 1
    assert.throws(() => checkFile(path, image), /上游文件/)
  }
  for (const path of [
    'public/h3c-studio.glb',
    'public/mark.svg',
    'public/spool-white.png',
    'public/spool-black.png',
    'public/refill-white.png',
    'public/refill-black.png',
  ]) {
    const file = read(path)
    checkFile(path, file)
    file[file.length - 1] ^= 1
    assert.throws(() => checkFile(path, file), /上游文件/)
  }
  assert.throws(() => checkFile('docs/preview/unknown.webp', example))
  assert.throws(() => checkFile('public/printers/uncatalogued.webp', example))
})

test('workshop models, images and provenance are individually pinned', () => {
  const catalog = 'src/workshop/catalog.mjs'
  const read = (path) => readFileSync(new URL('../' + path, import.meta.url))
  const mascot = 'public/workshop/printmark.webp'
  checkFile(mascot, read(mascot))
  assert.throws(() => checkFile(mascot, read('public/h3c-studio.webp')), /上游文件/)
  const bytes = read(catalog)
  checkFile(catalog, bytes)
  assert.throws(() => checkFile(catalog, Buffer.concat([bytes, Buffer.from(' ')])), /上游文件/)
  for (const slug of ['bits', 'chess', 'cord', 'duo', 'flute', 'fold', 'gauge', 'lean', 'swirl']) {
    for (const ext of ['stl', 'webp']) {
      const path = 'public/workshop/' + slug + '.' + ext
      assert.ok(bytes.includes(path.slice('public'.length)))
      const payload = read(path)
      checkFile(path, payload)
      payload[payload.length - 1] ^= 1
      assert.throws(() => checkFile(path, payload), /上游文件/)
    }
  }
})

test('restricted content stops export without repeating the matched value', () => {
  for (const sensitive of [
    ['', 'Users', 'person', 'path'].join('/'),
    ['operator', 'outside.invalid'].join('@'),
    'ghp_' + 'z'.repeat(36),
    'local' + '-site.internal',
    JSON.stringify({ orders: [{ id: 1 }] }),
  ])
    assert.throws(
      () => checkFile('README.md', Buffer.from(sensitive), ['local-site.internal']),
      (err) => err.message.includes('README.md') && !err.message.includes(sensitive),
    )
})

test('preview never writes; export is separate and refuses unsafe targets', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'printroom-release-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const dest = join(dir, 'fresh')
  const entries = new Map([['README.md', { bytes: Buffer.from('Printroom'), mode: 0o644 }]])
  const path = 'public/workshop/duo.stl'
  const model = readFileSync(new URL('../' + path, import.meta.url))
  const asset = (bytes, mode) => new Map([[path, { bytes, mode }]])
  assert.throws(() => syncSnapshot(dest, asset(model, 0o755)), /可执行文件/)
  assert.throws(() => syncSnapshot(dest, asset(model.subarray(0, 84), 0o644)), /摘要/)
  const preview = syncSnapshot(dest, entries)
  assert.equal(preview.changed, 1)
  assert.equal(existsSync(dest), false)
  assert.deepEqual(syncSnapshot(dest, entries, true).manifest, preview.manifest)
  assert.equal(readFileSync(join(dest, 'README.md'), 'utf8'), 'Printroom')
  assert.throws(() => syncSnapshot(dest, entries, true), /空目录/)
  symlinkSync(dest, join(dir, 'link'), 'dir')
  assert.throws(() => syncSnapshot(join(dir, 'link'), entries, true), /符号链接/)
  assert.throws(() => syncSnapshot('relative', entries, true), /绝对路径/)
})

test('batch export preserves indexed bytes, order, duplicate IDs and binary boundaries', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'printroom-batch-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const git = (args, input) => execFileSync('git', args, { cwd, input }).toString().trim()
  git(['init', '--quiet', '--template='])
  const binary = Buffer.from([10, 0, 255, 0, 10])
  const utf8 = Buffer.from('这是暂存版本\n\n')
  const empty = Buffer.alloc(0)
  const samples = [binary, utf8, empty, binary]
  const ids = samples.map((bytes) => git(['hash-object', '-w', '--stdin'], bytes))
  assert.deepEqual(readBlobs(cwd, []), [])
  assert.deepEqual(readBlobs(cwd, ids), samples)
  assert.throws(() => readBlobs(cwd, [ids[0], '0'.repeat(ids[0].length)]), /无法读取/)
  assert.throws(() => readBlobs(cwd, [ids.join('\n')]), /格式错误/)
  assert.throws(() => readBlobs(cwd, [git(['mktree'], empty)]), /普通文件/)
})

test(
  'restricted checkout keeps executable entry points stable without granting wider access',
  {
    skip: process.platform === 'win32',
  },
  (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'printroom-mode-'))
    t.after(() => rmSync(dir, { recursive: true, force: true }))
    const dest = join(dir, 'checkout')
    const name = 'cli/printroom.mjs'
    const file = join(dest, name)
    const entries = new Map([[name, { bytes: Buffer.from('#!/usr/bin/env node\n'), mode: 0o755 }]])
    syncSnapshot(dest, entries, true)
    // A local ignore rule keeps the fixture clean while we vary just the mode.
    execFileSync('git', ['init', '--quiet', '--template=', dest])
    const ignore = join(dir, 'ignore')
    writeFileSync(ignore, '/' + name + '\n')
    execFileSync('git', ['-C', dest, 'config', '--local', 'core.excludesFile', ignore])
    chmodSync(file, 0o700)
    assert.equal(syncSnapshot(dest, entries).changed, 0)
    assert.equal(syncSnapshot(dest, entries, true).changed, 0)
    assert.equal(lstatSync(file).mode & 0o777, 0o700)
    chmodSync(file, 0o600)
    assert.equal(syncSnapshot(dest, entries).changed, 1)
    assert.equal(syncSnapshot(dest, entries, true).changed, 1)
    assert.equal(syncSnapshot(dest, entries).changed, 0)
    chmodSync(file, 0o610)
    entries.get(name).mode = 0o644
    assert.equal(syncSnapshot(dest, entries, true).changed, 1)
    assert.equal(lstatSync(file).mode & 0o111, 0)
    assert.equal(syncSnapshot(dest, entries).changed, 0)
  },
)

test('reviewed CC0 notices are preserved only for the pinned download', () => {
  for (const key of [
    'public/workshop/key.stl',
    'public/workshop/fit.stl',
    'public/workshop/chandra.webp',
    'public/printers/p2s.glb',
  ]) {
    const original = readFileSync(new URL('../' + key, import.meta.url))
    checkFile(key, original)
    original[25] ^= 1
    assert.throws(() => checkFile(key, original), /上游文件/)
  }
})

test(
  'release archives do not depend on local source permissions or umask',
  {
    skip: process.platform === 'win32' && 'Unix permissions',
  },
  (t) => {
    const parent = mkdtempSync(join(tmpdir(), 'printroom-build-'))
    t.after(() => rmSync(parent, { recursive: true, force: true }))
    const packages = ['printroom.tgz', 'printroom-mcp.tgz', 'printroom-skill.zip']
    function build(mask) {
      const cwd = join(parent, mask.toString(8))
      mkdirSync(cwd, { mode: 0o700 })
      symlinkSync(
        fileURLToPath(new URL('../node_modules', import.meta.url)),
        join(cwd, 'node_modules'),
        'dir',
      )
      const sources = [
        'scripts/bundle.mjs',
        'LICENSE',
        'cli/package.json',
        'cli/README.md',
        'cli/printroom.mjs',
        'cli/client.mjs',
        'cli/pack-skill.mjs',
        'skills/printroom/SKILL.md',
        'mcp/package.json',
        'mcp/main.mjs',
        'mcp/pack.mjs',
        'docs/mcp.md',
        'src/preview-settings.mjs',
        'src/material-stock.mjs',
        'src/material-filter.mjs',
        'src/search-terms.mjs',
      ]
      for (const name of sources) {
        const dest = join(cwd, name)
        mkdirSync(dirname(dest), { recursive: true, mode: 0o700 })
        copyFileSync(new URL('../' + name, import.meta.url), dest)
        chmodSync(dest, 0o666 & ~mask)
      }
      execFileSync(
        process.execPath,
        ['--input-type=module', '-e', `process.umask(${mask}); await import('./scripts/bundle.mjs')`],
        { cwd, stdio: 'pipe', timeout: 60_000 },
      )
      for (const name of sources) assert.equal(lstatSync(join(cwd, name)).mode & 0o777, 0o666 & ~mask, name)
      return packages.map((name) => {
        const artifact = join(cwd, '.data/bundles', name)
        assert.equal(lstatSync(artifact).mode & 0o777, 0o600)
        return createHash('sha256').update(readFileSync(artifact)).digest('hex')
      })
    }
    assert.deepEqual(build(0o077), build(0o022))
  },
)
