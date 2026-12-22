import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { checkFile, syncSnapshot } from '../scripts/export-public.mjs'

test('only named source files may cross the release boundary', () => {
  for (const name of [
    'private/config.mjs',
    '../README.md',
    'public/inventory.json',
    'public/workshop/user.stl',
    'public/workshop/printmark.stl',
    'public/workshop/user.webp',
    'public/workshop/model.gcode',
    'src/workshop/private.json',
    'src/workshop/catalog.local.mjs',
    'public/printers/unreviewed.webp',
    '.env',
    '.git/config',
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
  assert.throws(() => checkFile('.env.example', Buffer.from('# PRINTROOM_GOOGLE_CLIENT_ID=private')))
  checkFile('README.md', Buffer.from('operator@example.org'))
  assert.throws(() => checkFile('.env.example', Buffer.from('PRINTROOM_SMTP_PASS=example')))
  checkFile('.env.example', Buffer.from('# PRINTROOM_SMTP_PASS='))
  assert.throws(() => checkFile('public/h3c-studio.glb', Buffer.from('invalid')))
})

test('third-party inventories are pinned, complete and cannot admit sibling data', () => {
  for (const key of [
    'src/chat/Thread.Horizon.LICENSE',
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

test('Lobe UI maps reviewed files and preserves both upstream notices', () => {
  const base = new URL('../src/upstream/lobe/', import.meta.url)
  const notices = readFileSync(new URL('LICENSE', base), 'utf8')
  assert.match(notices, /Copyright \(c\) 2023 LobeHub/)
  assert.match(notices, /Copyright \(c\) Atai Barkai/)
  const map = readFileSync(new URL('README.md', base), 'utf8')
  assert.match(map, /27afdbfcd35a1537b792718391471e9cd5d545a2/)
  const rows = map.split('\n').filter((line) => line.startsWith('| `src/'))
  assert.ok(rows.length)
  const seen = new Set()
  for (const row of rows) {
    const [, target, source, hash] = row.split('|').map((s) => s.trim().replaceAll('`', ''))
    assert.match(source, /^src\/[\w./-]+\.(?:[jt]sx?|css)$/)
    assert.match(hash, /^[a-f0-9]{64}$/)
    assert.ok(!seen.has(target + ':' + source))
    seen.add(target + ':' + source)
    assert.ok(existsSync(new URL('../' + target, import.meta.url)), target)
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

test('approved gallery names also require a valid WebP header and length', () => {
  const example = readFileSync(new URL('../public/h3c-studio.webp', import.meta.url))
  checkFile('public/printers/a1-mini.webp', example)
  checkFile('docs/preview/chat.webp', example)
  checkFile('docs/preview/login.webp', example)
  checkFile('docs/preview/workshop.webp', example)
  assert.throws(() => checkFile('docs/preview/login.webp', example.subarray(0, 16)))
  assert.throws(() => checkFile('docs/preview/unknown.webp', example))
  assert.throws(() => checkFile('public/printers/a1-mini.webp', example.subarray(0, 16)))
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
