import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { zipSync } from 'fflate'
import { buildApp } from '../server/app.mjs'
import { readGeometry } from '../src/preview-scene.mjs'
import { importWorkshop } from '../src/workshop/import.mjs'
import { describe, findItems, loadMesh } from '../src/workshop/open-catalog.mjs'

const indexUrl = 'https://3d-api.si.edu/api/v1.0/content/file/search?model_type=stl&rows=150'
const route = '/api/open-catalog'
const object = '571330ee-71f5-4f81-b09e-ebb1ff0236d0'
const official = 'https://3d-api.si.edu/content/document/3d_package:' + object + '/resources/'
const sample = await readFile(new URL('../public/workshop/gauge.stl', import.meta.url))
function record(file, extra = {}) {
  return {
    title: 'Chandra X-ray Observatory',
    content: {
      usage: 'Download3D',
      model_type: 'stl',
      model_url: '3d_package:' + object,
      file_type: file.split('.').pop(),
      uri: official + file,
      ...extra,
    },
  }
}

async function setup(t, rows, files = {}) {
  const calls = []
  const dataDir = await mkdtemp(join(tmpdir(), 'printroom-open-'))
  const adminPassword = randomUUID()
  const origin = 'https://print.example.org'
  const app = await buildApp({
    dataDir,
    origin,
    adminUser: 'owner',
    adminPassword,
    google: false,
    agentEnv: {},
    mailSend: null,
    openCatalogFetch: async (url, options) => {
      assert.equal(options.credentials, 'omit')
      assert.equal(options.redirect, 'error')
      assert.equal(options.headers, undefined)
      assert.ok(options.signal instanceof AbortSignal)
      calls.push(url)
      if (url === indexUrl) return Response.json({ rows })
      assert.ok(url.startsWith(official))
      const result = files[url.slice(official.length)]
      return result instanceof Response ? result : new Response(result)
    },
  })
  t.after(async () => {
    await app.close()
    await rm(dataDir, { recursive: true, force: true })
  })
  const site = { host: 'print.example.org', origin }
  const login = await app.inject({
    method: 'POST',
    url: '/api/login',
    headers: site,
    payload: { username: 'owner', password: adminPassword },
  })
  assert.equal(login.statusCode, 200)
  const headers = { ...site, cookie: 'printroom=' + login.cookies[0].value }
  const post = (payload = {}, url = route, h = headers) =>
    app.inject({ url, method: 'POST', payload, headers: h })
  const file = (payload) => post(payload, route + '/file')
  return { app, calls, site, headers, post, file }
}

test('馆藏只在成员主动读取时获取固定开放目录，不外发搜索词，不接收自选网址', async (t) => {
  const { calls, post, file, site } = await setup(t, [
    record('ok.stl'),
    record('ok.stl'),
    record('wrong.zip', { file_type: 'obj' }),
    record('other.stl', { uri: 'https://files.example.org/other.stl' }),
    record('different.stl', { model_url: 'other' }),
    record('ignored.stl', { usage: 'Preview' }),
    record('big.zip', { file_size: 70 * 1048576 }),
  ])
  assert.equal((await post({}, route, site)).statusCode, 401)
  assert.equal((await post({}, route + '/file', site)).statusCode, 401)
  assert.equal((await post({ query: '望远镜' })).statusCode, 400)
  assert.equal((await file({ id: 'a'.repeat(32) })).statusCode, 409)
  assert.deepEqual(calls, [])
  const [a, b] = await Promise.all([post(), post()])
  assert.deepEqual(a.json(), b.json())
  const { items } = a.json()
  assert.equal(items.length, 2)
  assert.equal(items[0].size, null)
  assert.equal(items[0].uri, undefined)
  assert.equal((await file({ id: items[0].id, url: official + 'other.stl' })).statusCode, 400)
  assert.equal((await file({ id: items[1].id })).statusCode, 413)
  assert.deepEqual(calls, [indexUrl])
})

test('同一原件的多个文件独立检索，中英文标题和分类可组合', () => {
  const tests = [
    ['Chandra X-ray Observatory', 'CHANDRA.zip'],
    ['Hatch, Crew, Apollo 11', 'apollo.zip'],
    ['Acropora palmata', 'coral.zip'],
    ['White-tailed Deer: Skull and Mandible', 'deer_skull.zip'],
    ['White-tailed Deer: Skull and Mandible', 'deer_mandible.zip'],
  ].map(([title, filename]) => describe({ title, filename, object }))
  assert.equal(findItems(tests, '望远镜 ＣＨＡＮＤＲＡ', '航天')[0].kind, 'smithsonian')
  assert.equal(findItems(tests, '望远镜', '植物').length, 0)
  assert.equal(findItems(tests, '钱德拉望远镜', '航天').length, 1)
  assert.equal(findItems(tests, '阿波罗11号', '')[0].title, tests[1].title)
  assert.equal(
    describe({
      title: 'White-tailed Deer: Forelimb',
      filename: 'USNM_VZ_20980_pilot_whale_forelimb_999k.zip',
      object,
    }).mismatch,
    true,
  )
  assert.equal(findItems(tests, '珊瑚', '').length, 1)
  assert.equal(findItems(tests, '骨骼', '').length, 2)
  assert.equal(findItems(tests, 'deer_skull', '')[0].filename, 'deer_skull.zip')
  assert.equal(tests[0].source, 'https://3d.si.edu/object/3d/' + object)
})

test('直接 STL 与 ZIP 都仅返回几何，预览不入库，导入后按内容去重并可进入对话', async (t) => {
  const raw = Buffer.from(sample)
  raw.write('ignored source header', 0, 'ascii')
  const files = {
    'raw.stl': raw,
    'model.zip': zipSync({ 'folder/model.stl': raw, 'notes.txt': Buffer.from('notes') }),
  }
  const { app, headers, post, file } = await setup(
    t,
    Object.keys(files).map((key) => record(key)),
    files,
  )
  const items = (await post()).json().items.map(describe)
  const models = async () => (await app.inject({ url: '/api/models', headers })).json().models
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    assert.equal(url, route + '/file')
    assert.equal(opts.mode, 'same-origin')
    assert.equal(opts.credentials, 'same-origin')
    const res = await file(JSON.parse(opts.body))
    return new Response(res.rawPayload, { status: res.statusCode, headers: res.headers })
  })
  const { signal } = new AbortController()
  const [first, second] = await Promise.all(items.map((item) => loadMesh(item, null, signal)))
  const geometry = readGeometry(await first.model.readWorkshopBytes())
  assert.equal(geometry.attributes.position.count, first.model.triangles * 3)
  geometry.dispose()
  assert.deepEqual(first.model.dimensions, [68, 28, 10.5])
  const clean = Buffer.from(await first.file.arrayBuffer())
  assert.deepEqual(clean.subarray(0, 80), Buffer.alloc(80))
  assert.deepEqual(clean, Buffer.from(await second.file.arrayBuffer()))
  assert.equal((await models()).length, 0)
  const workflow = {
    item: items[0],
    file: first.file,
    initial: { private: true },
    destination: 'chat',
    api: async (url, { body, headers: more }) => {
      if (url.endsWith('/source')) return (await post(body, url)).json()
      const data = new Response(body)
      const result = await post(Buffer.from(await data.arrayBuffer()), url, {
        ...headers,
        ...more,
        'content-type': data.headers.get('content-type'),
      })
      assert.equal(result.statusCode, 200)
      return result.json()
    },
    refresh: async () => {},
    navigate: (page) => assert.equal(page, 'chat'),
    setInitial: (init) => assert.ok(init.private && init.chatDraft),
  }
  const saved = await importWorkshop(workflow)
  assert.equal((await importWorkshop(workflow)).id, saved.id)
  assert.equal((await models()).length, 1)
  assert.deepEqual((await models())[0].source, { kind: 'smithsonian', object })
})

test('多零件 ZIP 只列 STL，明确选择后复用缓存，不擅自合并', async (t) => {
  const zip = zipSync({
    'first.stl': sample,
    'assembly/part.STL': sample,
    '__MACOSX/._part.stl': sample,
    'other.txt': Buffer.from('not a mesh'),
  })
  const { post, file, calls } = await setup(t, [record('parts.zip')], { 'parts.zip': zip })
  const { id } = (await post()).json().items[0]
  const { parts } = (await file({ id })).json()
  assert.deepEqual(
    parts.map((p) => p.name),
    ['first.stl', 'assembly/part.STL'],
  )
  assert.equal((await file({ id, part: 'a'.repeat(32) })).statusCode, 422)
  const res = await file({ id, part: parts[1].id })
  assert.equal(res.statusCode, 200)
  assert.equal(res.rawPayload.length, sample.length)
  assert.deepEqual(calls, [indexUrl, official + 'parts.zip'])
})

test('馆藏失效和错误格式不返回原始文件，文件大小和数量受限', async (t) => {
  const files = {
    'missing.stl': new Response('gone', { status: 404 }),
    'bad.stl': Buffer.from('not an stl'),
    'oversize.stl': new Response(sample, { headers: { 'content-length': String(65 * 1048576) } }),
    'partial.stl': sample,
    'wrong.zip': zipSync({ 'other.txt': sample }),
    'many.zip': zipSync(
      Object.fromEntries(Array.from({ length: 257 }, (_, i) => [i + '.txt', new Uint8Array(2)])),
    ),
  }
  const { post, file } = await setup(
    t,
    Object.keys(files).map((key) =>
      record(key, key === 'partial.stl' ? { file_size: sample.length + 1 } : {}),
    ),
    files,
  )
  for (const { id } of (await post()).json().items) {
    const result = await file({ id })
    assert.equal(result.statusCode, 422)
    assert.match(result.json().error, /馆藏文件/)
  }
})

test('空目录可重试，不将错误缓存为零结果', async (t) => {
  const rows = []
  const { post, calls } = await setup(t, rows)
  assert.equal((await post()).statusCode, 502)
  rows.push(record('a.stl'))
  assert.equal((await post()).json().items.length, 1)
  assert.deepEqual(calls, [indexUrl, indexUrl])
})
