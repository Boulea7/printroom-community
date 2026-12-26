import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Fastify from 'fastify'
import multipart from '@fastify/multipart'
import { zipSync, strToU8 } from 'fflate'
import models from '../server/models.mjs'
import { importWorkshop } from '../src/workshop/import.mjs'
import { describeSource, normalizeSource, workshopSource } from '../src/workshop/provenance.mjs'
import { readProjectHeader } from '../src/workshop/file-metadata.mjs'

const cn = 'https://makerworld.com.cn/zh/models/434473'
const original = { kind: 'makerworld', url: cn + '#profileId-349851' }
const object = '571330ee-71f5-4f81-b09e-ebb1ff0236d0'
const museum = { kind: 'smithsonian', object }
const file = new File(['v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n'], 'model.obj')

test('来源只保留站内目录编号、馆藏 UUID 或去追踪后的原作与配置链接', () => {
  const item = { url: cn + '?from=share&profileId=349851', title: '另存名称' }
  assert.deepEqual(workshopSource(item, file), original)
  assert.deepEqual(
    workshopSource({ kind: museum.kind, object: object.toUpperCase(), name: '藏品' }, file),
    museum,
  )
  assert.ok(describeSource(original).detail.includes('#349851'))
  assert.match(describeSource(original).title, /中国站/)
  assert.match(
    describeSource({ kind: 'makerworld', url: 'https://makerworld.com/en/models/434473' }).title,
    /国际站/,
  )
  assert.equal(describeSource(museum).href, 'https://3d.si.edu/object/3d/' + object)
  assert.equal(describeSource({ kind: 'local', id: 'duo' }).href, '#workshop?id=duo')
  assert.equal(workshopSource({ id: 'duo' }, file), null)
  for (const bad of [
    undefined,
    {},
    0,
    { kind: 'local', id: 'unknown' },
    { ...museum, object: object + '/other' },
    { kind: 'other', url: cn },
    { ...original, title: '私人备注' },
    { ...original, url: 'https://example.org/models/434473' },
    { ...original, url: cn + '?profileId=1#profileId-2' },
  ]) {
    assert.equal(normalizeSource(bad), null)
    assert.equal(describeSource(bad), null)
  }
})

function project(header, options = {}, before = {}) {
  return new File([zipSync({ ...before, '3D/3dmodel.model': strToU8(header) }, options)], 'project.3MF')
}
const xml = [
  '<model unit="millimeter">',
  '<metadata name="Designer">A &amp; B</metadata>',
  '<metadata name="License">CC BY 4.0</metadata>',
  '<metadata name="ProfileTitle"><![CDATA[原配<版本>]]></metadata>',
  '<metadata name="DesignerUserId">不显示</metadata>',
  '<metadata name="Description">未选择</metadata>',
  '<resources/>',
  '</model>',
].join('\n')

test('仅在本机解读 3MF 模型头的三个文本字段，不加载资源', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail('元数据无需网络'))
  for (const level of [0, 6]) {
    const entry = project(xml, { level }, { '3D/Objects/item.model': strToU8('invalid') })
    assert.deepEqual(await readProjectHeader(entry), {
      Designer: 'A & B',
      License: 'CC BY 4.0',
      ProfileTitle: '原配<版本>',
    })
  }
  assert.equal(fetch.mock.callCount(), 0)
})

test('略过超范围、重复声明、非根节点、无关和已取消的项目元数据', async () => {
  const metadata = '<metadata name="License">示例</metadata>'
  for (const part of [
    xml.replace('A &amp; B', 'A'.repeat(161)),
    xml.replace('<resources/>', metadata),
    xml.replace('<metadata name="Designer">', '<metadata name="Designer"><nested/>'),
    '<model><resources>' + metadata + '</resources></model>',
    '<model>' + ' '.repeat(70000) + metadata + '</model>',
    '<!DOCTYPE model><model>' + metadata + '</model>',
    '<model>' + metadata,
    '<model><metadata name="License"></metadata></model>',
  ])
    assert.equal(await readProjectHeader(project(part)), null)
  const padding = { 'Metadata/thumbnail.png': new Uint8Array(524288) }
  assert.equal(await readProjectHeader(project(xml, { level: 0 }, padding)), null)
  assert.equal(await readProjectHeader(new File(['invalid'], 'bad.3mf')), null)
  assert.equal(await readProjectHeader(file), null)
  await assert.rejects(readProjectHeader(project(xml), AbortSignal.abort()), { name: 'AbortError' })
})

test('导入来源按本人隔离，重复导入仅沿用原件，不将来源传入草稿或任务', async (t) => {
  const app = Fastify()
  const db = new DatabaseSync(':memory:')
  const dataDir = await mkdtemp(join(tmpdir(), 'workshop-origin-'))
  t.after(async () => {
    await app.close()
    db.close()
    await rm(dataDir, { recursive: true })
  })
  db.exec('PRAGMA foreign_keys=ON')
  await app.register(multipart)
  const admin = { id: 1, role: 'admin' }
  let viewer = { id: 2, role: 'member' }
  app.addHook('preHandler', async (request) => {
    request.user = viewer
  })
  const ctx = { db, dataDir }
  await models(app, ctx)
  const list = async () => (await app.inject({ url: '/api/models' })).json().models
  const calls = []
  const notifications = []
  const flow = {
    file,
    item: { url: original.url, title: '仅本机自存的标题' },
    destination: 'chat',
    api: async (url, { method, body }) => {
      calls.push(url)
      const data = body instanceof FormData ? new Response(body) : null
      const res = await app.inject({
        method,
        url,
        headers: data ? { 'content-type': data.headers.get('content-type') } : {},
        payload: data ? Buffer.from(await data.arrayBuffer()) : body,
      })
      if (res.statusCode !== 200) throw Object.assign(Error(res.json().message), { status: res.statusCode })
      return res.json()
    },
    refresh: async () => {},
    setInitial(next) {
      assert.equal(next.model.source, undefined)
      assert.equal(JSON.stringify(next).includes('MakerWorld'), false)
    },
    navigate(page) {
      assert.equal(page, 'chat')
    },
    notify: (message) => notifications.push(message),
  }
  const saved = await importWorkshop(flow)
  const endpoint = '/api/models/' + saved.id + '/source'
  assert.deepEqual(calls, ['/api/models', endpoint])
  assert.deepEqual((await list())[0].source, original)
  assert.equal((await importWorkshop(flow)).id, saved.id)
  assert.equal((await importWorkshop({ ...flow, item: museum })).id, saved.id)
  assert.match(notifications.at(-1), /保留/)
  assert.equal((await list()).length, 1)
  assert.deepEqual((await list())[0].source, original)
  assert.equal(ctx.model(admin, saved.id).source, undefined)
  assert.equal(ctx.model(viewer, saved.id).source, undefined)
  for (const other of [admin, { id: 3, role: 'member' }]) {
    viewer = other
    assert.deepEqual(await list(), [])
    const res = await app.inject({ url: endpoint, method: 'POST', payload: museum })
    assert.equal(res.statusCode, 404)
  }
  const separate = await importWorkshop({ ...flow, item: museum })
  assert.notEqual(separate.id, saved.id)
  assert.deepEqual((await list())[0].source, museum)
})

test('来源同步中断不重传原件，取消后不跳转；成功入库时定位到去重后的同一模型', async () => {
  const events = []
  const flow = {
    item: original,
    file,
    destination: 'models',
    api: async (url) => {
      events.push(url)
      if (url === '/api/models') return { model: { id: 'mine' } }
      throw Error('offline')
    },
    refresh: async () => events.push('refresh'),
    setInitial: (update) => events.push(update({ private: true })),
    navigate: (page) => events.push(page),
    notify: (message) => events.push(message),
  }
  await importWorkshop(flow)
  assert.deepEqual(events.slice(0, -1), [
    '/api/models',
    '/api/models/mine/source',
    'refresh',
    { private: true, libraryModelId: 'mine' },
    'models',
  ])
  assert.match(events.at(-1), /未能确认来源/)
  const controller = new AbortController()
  events.length = 0
  await assert.rejects(
    importWorkshop({
      ...flow,
      signal: controller.signal,
      api: async (url, options) => {
        if (url.endsWith('/source')) controller.abort()
        return flow.api(url, options)
      },
    }),
    { name: 'AbortError' },
  )
  assert.deepEqual(events, ['/api/models', '/api/models/mine/source'])
  events.length = 0
  await assert.rejects(importWorkshop({ ...flow, item: { url: 'https://example.org' } }), /作品来源/)
  assert.deepEqual(events, [])
})
