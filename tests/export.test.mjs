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
    'public/printers/unreviewed.webp',
    '.env',
    '.git/config',
    'src/unreviewed.jsx',
    'src/ui/LICENSE.unreviewed',
    'src/ui/ChatParts.bak',
    'src/chat-history.json',
    'tests/chat-history.local.mjs',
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
    'tests/chat-history.test.mjs',
    'src/ui/ChatParts.jsx',
    'src/ui/ChatParts.css',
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
  for (const key of ['src/chat/Thread.Horizon.LICENSE', 'src/ui/LICENSE.flowbite-icons']) {
    checkFile(key, readFileSync(new URL('../' + key, import.meta.url)))
    assert.throws(() => checkFile(key, Buffer.from('altered license')), /上游文件/)
  }
  checkFile('src/ui/PrinterViewIcons.jsx', Buffer.from('public'))
  for (const library of ['beautiful', 'coss']) {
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

test('approved gallery names also require a valid WebP header and length', () => {
  const example = readFileSync(new URL('../public/h3c-studio.webp', import.meta.url))
  checkFile('public/printers/a1-mini.webp', example)
  checkFile('docs/preview/chat.webp', example)
  assert.throws(() => checkFile('docs/preview/unknown.webp', example))
  assert.throws(() => checkFile('public/printers/a1-mini.webp', example.subarray(0, 16)))
  assert.throws(() => checkFile('public/printers/uncatalogued.webp', example))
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
