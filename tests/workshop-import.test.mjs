import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Fastify from 'fastify'
import multipart from '@fastify/multipart'
import { zipSync } from 'fflate'
import models from '../server/models.mjs'
import workshop from '../server/workshop.mjs'
import { readGeometry } from '../src/preview-scene.mjs'
import { localModels } from '../src/workshop/catalog.mjs'
import { importWorkshop, validateFile, workshopBytes } from '../src/workshop/import.mjs'

function staticAssets(t) {
  return t.mock.method(globalThis, 'fetch', async (path, options) => {
    assert.equal(options.mode, 'same-origin')
    assert.equal(options.credentials, 'omit')
    assert.equal(options.redirect, 'error')
    assert.match(path, /^\/workshop\/[\w-]+\.stl$/)
    return new Response(await readFile(new URL('../public' + path, import.meta.url)))
  })
}

test('工坊预览仅访问本站目录，实物几何与标称面数一致', async (t) => {
  const fetchAsset = staticAssets(t)
  for (const item of localModels) {
    const mesh = readGeometry(await workshopBytes(item))
    assert.equal(mesh.attributes.position.count, item.triangles * 3)
    mesh.dispose()
  }
  for (const file of [
    'https://example.com/a.stl',
    '//example.com/a.stl',
    '/workshop/../a.stl',
    '/workshop/unknown.stl',
  ]) {
    await assert.rejects(workshopBytes({ ...localModels[0], file }), /原站/)
  }
  assert.equal(fetchAsset.mock.callCount(), localModels.length)
  fetchAsset.mock.mockImplementation(async () => new Response('<html>login</html>'))
  await assert.rejects(workshopBytes(localModels[0]), /不匹配/)
})

test('工坊与个人模型库共用真实上传和去重，聊天草稿与设置打印相互独立', async (t) => {
  const app = Fastify()
  const db = new DatabaseSync(':memory:')
  const dataDir = await mkdtemp(join(tmpdir(), 'workshop-test-'))
  t.after(async () => {
    await app.close()
    db.close()
    await rm(dataDir, { recursive: true })
  })
  await app.register(multipart)
  app.addHook('preHandler', async (req) => {
    req.user = { id: 1, role: 'member' }
  })
  const ctx = { db, dataDir }
  await models(app, ctx)
  await workshop(app, ctx)
  const getList = async () => (await app.inject({ url: '/api/models' })).json().models
  const calls = []
  const flow = {
    item: localModels[0],
    initial: { private: true, settings: { scale: 500 }, draft: { title: '旧标题' } },
    api: async (url, request) => {
      assert.equal(request.method, 'POST')
      if (url === '/api/workshop/import') {
        assert.deepEqual(request.body, { id: flow.item.id })
        const result = await app.inject({ method: 'POST', url, payload: request.body })
        assert.equal(result.statusCode, 200, result.body)
        return result.json()
      }
      assert.equal(url, '/api/models')
      const data = new Response(request.body)
      const result = await app.inject({
        method: 'POST',
        url,
        headers: { 'content-type': data.headers.get('content-type') },
        payload: Buffer.from(await data.arrayBuffer()),
      })
      if (result.statusCode !== 200) throw Error(result.json().message)
      return result.json()
    },
    refresh: async () => calls.push((await getList()).length),
    setInitial: (value) => calls.push(value),
    navigate: (where) => calls.push(where),
  }
  const fetchAsset = staticAssets(t)
  const first = await importWorkshop({ ...flow, destination: 'chat' })
  assert.equal(fetchAsset.mock.callCount(), 0)
  assert.equal(first.triangles, flow.item.triangles)
  assert.deepEqual((await getList())[0].source, { kind: 'local', id: flow.item.id })
  assert.ok(!('source' in first))
  assert.equal(calls[0], 1)
  assert.equal(calls[1].model.id, first.id)
  assert.ok(calls[1].chatDraft.text)
  assert.equal(calls[2], 'chat')
  const copy = new File([await workshopBytes(flow.item)], 'another.stl')
  let result
  const second = await importWorkshop({
    ...flow,
    file: copy,
    destination: 'submit',
    notify: (s) => (result = s),
  })
  assert.ok(result.includes('#' + first.id.slice(0, 8)))
  assert.ok(result.includes(first.name))
  assert.ok(result.includes(first.dimensions.map((v) => Number(v.toFixed(1))).join(' × ') + ' mm'))
  assert.ok(!result.includes('another.stl'))
  assert.equal(first.id, second.id)
  assert.deepEqual(calls.slice(3), [1, { model: first, private: true }, 'submit'])
  const sliced = new File([zipSync({ 'Metadata/plate_1.gcode': new Uint8Array(10) })], 'job.3mf')
  await assert.rejects(importWorkshop({ ...flow, file: sliced, destination: 'models' }), /切片指令/)
  assert.equal((await getList()).length, 1)
  assert.equal(calls.length, 6)
})

test('无效文件、用户取消和同步失败都不会自动跳转', async () => {
  assert.throws(() => validateFile(new File([], 'empty.3mf')), /为空/)
  assert.throws(() => validateFile(new File(['x'], 'plate.gcode.3mf')), /切片/)
  const controller = new AbortController()
  const flow = {
    file: new File(['x'], 'download.OBJ'),
    destination: 'models',
    signal: controller.signal,
    api: async () => ({ model: { id: 'id' } }),
    refresh: async () => {
      throw Error('offline')
    },
    navigate: () => assert.fail('不应跳转'),
  }
  await assert.rejects(importWorkshop(flow), /同步失败/)
  await assert.rejects(importWorkshop({ ...flow, refresh: async () => controller.abort() }), {
    name: 'AbortError',
  })
  await assert.rejects(importWorkshop({ ...flow, api: async () => assert.fail('不应上传') }), {
    name: 'AbortError',
  })
})

test('由空白任务打开工坊时保留显式设置、私密状态和取件方式，不沿用旧时长', async () => {
  for (const title of ['  ', '抽屉收纳']) {
    const settings = { layerHeight: 0.12, copies: 2 }
    const draft = { title, private: true, delivery: 'shipping', durationMin: 198 }
    let next
    await importWorkshop({
      initial: { workshopDraft: { settings, draft } },
      api: async () => ({ model: { id: 'new' } }),
      file: new File(['x'], 'tray.obj'),
      destination: 'submit',
      setInitial(value) {
        next = value
      },
      navigate(page) {
        assert.equal(page, 'submit')
      },
      refresh: async () => {},
    })
    assert.deepEqual(next, {
      model: { id: 'new' },
      private: true,
      delivery: 'shipping',
      settings,
      ...(title.trim() && { draft: { title, delivery: 'shipping' } }),
    })
  }
})

test('从已有私人任务经工坊换模型保留材料和配送，不复用旧的比例、备注、数量与时长', async () => {
  for (const destination of ['submit', 'chat']) {
    let next
    await importWorkshop({
      initial: {
        model: { id: 'old' },
        draft: { private: true, delivery: 'shipping', durationMin: 67, notes: 'old notes' },
        settings: { materialIds: ['red'], scale: 500, copies: 20 },
      },
      destination,
      file: new File(['x'], 'stand.obj'),
      api: async (path, { body }) => {
        assert.deepEqual([...body.keys()], ['file'])
        return { model: { id: 'new' } }
      },
      setInitial(value) {
        next = value
      },
      navigate(page) {
        assert.equal(page, destination)
      },
      refresh: async () => {},
    })
    assert.deepEqual(next.settings, { materialIds: ['red'] })
    assert.equal(next.private, true)
    assert.equal(next.delivery, 'shipping')
    assert.equal(next.model.id, 'new')
    assert.equal(next.draft?.notes, undefined)
    assert.equal(next.draft?.durationMin, undefined)
    if (destination === 'chat') assert.equal(next.draft.private, true)
  }
})
