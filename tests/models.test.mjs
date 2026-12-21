import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { mkdtemp, rm, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Fastify from 'fastify'
import multipart from '@fastify/multipart'
import { zipSync, strToU8 } from 'fflate'
import models from '../server/models.mjs'

const member = { id: 1, role: 'member' }
const second = { id: 2, role: 'member' }
const owner = { id: 3, role: 'admin' }
const obj = Buffer.from('v 0 0 0\nv 1 0 0\nv 1 2 1\nv 0 2 1\nf -4 -3 -2 -1\n')
async function setup(t) {
  const app = Fastify()
  const ctx = { db: new DatabaseSync(':memory:'), dataDir: await mkdtemp(join(tmpdir(), 'pr-models-')) }
  t.after(async () => {
    await app.close()
    ctx.db.close()
    await rm(ctx.dataDir, { recursive: true })
  })
  await app.register(multipart)
  let current = member
  app.addHook('preHandler', async (req) => {
    req.user = current
  })
  await models(app, ctx)
  return {
    ctx,
    as: (u) => {
      current = u
    },
    remove: (id, confirmId = id) =>
      app.inject({ method: 'DELETE', url: '/api/models/' + id, payload: { confirmId } }),
    get: (url) => app.inject({ url: '/api/models' + url }),
    upload: (name, bytes) =>
      app.inject({
        method: 'POST',
        url: '/api/models',
        headers: { 'content-type': 'multipart/form-data; boundary=print' },
        payload: Buffer.concat([
          Buffer.from(
            '--print\r\nContent-Disposition: form-data; name="file"; filename="' +
              name +
              '"\r\nContent-Type: application/octet-stream\r\n\r\n',
          ),
          bytes,
          Buffer.from('\r\n--print--\r\n'),
        ]),
      }),
  }
}

test('单文件上传、几何预览、同账户去重和模型归属', async (t) => {
  const { ctx, as, get, upload } = await setup(t)
  const response = await upload('色卡.OBJ', obj)
  assert.equal(response.statusCode, 200, response.body)
  const { model } = response.json()
  assert.equal(model.name, '色卡.obj')
  assert.equal(model.format, 'obj')
  assert.equal(model.triangles, 2)
  assert.deepEqual(model.dimensions, [1, 2, 1])
  assert.equal((await upload('other.obj', obj)).json().model.id, model.id)
  const endpoint = '/' + model.id
  const preview = await get(endpoint + '/preview')
  assert.equal(preview.statusCode, 200)
  assert.equal(preview.rawPayload.length, 184)
  assert.equal(preview.rawPayload.readUInt32LE(80), 2)
  const binary = await ctx.saveModel(member, 'new.stl', preview.rawPayload)
  assert.deepEqual(binary.dimensions, model.dimensions)
  assert.equal(binary.triangles, 2)
  assert.deepEqual((await get(endpoint + '/download')).rawPayload, obj)
  as(second)
  assert.deepEqual((await get('')).json().models, [])
  assert.equal((await get(endpoint + '/download')).statusCode, 404)
  assert.equal((await get(endpoint + '/preview')).statusCode, 404)
  assert.notEqual((await upload('test.obj', obj)).json().model.id, model.id)
  as(owner)
  assert.deepEqual((await get(endpoint + '/download')).rawPayload, obj)
  assert.deepEqual((await get('')).json().models, [])
  as(null)
  assert.equal((await get('')).statusCode, 401)
})

test('ASCII STL 的单位、标签和量化尺寸', async (t) => {
  const { ctx } = await setup(t)
  const stl = Buffer.from(
    'solid tile\nfacet normal 0 0 1\nouter loop\nvertex -2 0 0\nvertex 1 1 0\nvertex 0 2e1 0\nendloop\nendfacet\nendsolid tile\n',
  )
  const [first, duplicate] = await Promise.all(
    ['tile', 'copy'].map((name) => ctx.saveModel(member, name + '.stl', stl)),
  )
  assert.equal(first.id, duplicate.id)
  assert.deepEqual(first.dimensions, [3, 20, 0])
  assert.equal(first.triangles, 1)
})

test('3MF 按构建实例数、位置、组件缩放和单位换算', async (t) => {
  const { ctx } = await setup(t)
  const file = zipSync({
    '3D/3dmodel.model': strToU8(
      '<model unit="centimeter" xmlns:p="urn:production"><resources>' +
        '<object id="7"><components><component p:path="/3D/Objects/a.model" objectid="1" transform="2 0 0 0 1 0 0 0 1 0 0 0"/></components></object>' +
        '</resources><build><item objectid="7"/><item objectid="7" transform="1 0 0 0 1 0 0 0 1 3 0 0"/></build></model>',
    ),
    '3D/Objects/a.model': strToU8(
      '<model unit="centimeter"><resources><object id="1"><mesh><vertices>' +
        '<vertex x="0" y="0" z="0"/><vertex x="1" y="0" z="0"/><vertex x="0" y="2" z="1"/></vertices>' +
        '<triangles><triangle v1="0" v2="1" v3="2"/></triangles></mesh></object></resources></model>',
    ),
  })
  const model = await ctx.saveModel(member, 'two.3mf', file)
  assert.deepEqual(model.dimensions, [50, 20, 10])
  assert.equal(model.triangles, 2)
  let temp
  const preview = await ctx.withMesh(member, model.id, async (path) => {
    temp = path
    return readFile(path)
  })
  assert.equal(preview.readUInt32LE(80), 2)
  assert.equal(preview.readFloatLE(146), 30)
  await assert.rejects(readFile(temp), { code: 'ENOENT' })
})

test('无几何数据和不支持的格式均不入库', async (t) => {
  const { get, upload } = await setup(t)
  assert.equal((await upload('thing.gcode', Buffer.from(''))).statusCode, 415)
  assert.equal((await upload('empty.obj', Buffer.from('v 0 0 0'))).statusCode, 422)
  assert.equal((await upload('tile.3mf', Buffer.from('empty'))).statusCode, 422)
  assert.deepEqual((await get('')).json().models, [])
})

test('个人库配额以去重后的文件为准，不占用其他成员的个人额度', async (t) => {
  const { ctx } = await setup(t)
  const model = await ctx.saveModel(member, 'unit.obj', obj)
  ctx.db.prepare('UPDATE models SET size=? WHERE id=?').run(512 * 1024 * 1024, model.id)
  assert.equal((await ctx.saveModel(member, 'copy.obj', obj)).id, model.id)
  const next = Buffer.concat([obj, Buffer.from('# version 2\n')])
  await assert.rejects(ctx.saveModel(member, 'another.obj', next), { statusCode: 413 })
  assert.equal((await ctx.saveModel(second, 'another.obj', next)).triangles, 2)
})

test('模型数量、容量、引用保护和用户确认绑定到当前文件', async (t) => {
  const { ctx, as, get, remove } = await setup(t)
  const m = await ctx.saveModel(member, 'test.obj', obj)
  const original = ctx.modelPath(member, m.id)
  assert.equal((await remove(m.id)).statusCode, 503)
  ctx.db.exec('CREATE TABLE jobs(model_id TEXT NOT NULL, status TEXT)')
  const library = () => get('').then((r) => r.json())
  assert.deepEqual((await library()).usage, {
    entries: 1,
    bytes: obj.length,
    maxEntries: 200,
    maxBytes: 512 * 1024 ** 2,
  })
  assert.equal((await library()).models[0].referenced, false)
  assert.equal((await remove(m.id, 'wrong')).statusCode, 400)
  for (const user of [second, owner, null]) {
    as(user)
    assert.equal((await remove(m.id)).statusCode, user ? 404 : 401)
  }
  as(member)
  for (const status of ['queued', 'cancelled', 'completed', 'failed']) {
    ctx.db.prepare('INSERT INTO jobs VALUES (?,?)').run(m.id, status)
    assert.equal((await library()).models[0].referenced, true)
    assert.equal((await remove(m.id)).statusCode, 409)
    assert.deepEqual(await readFile(original), obj)
    ctx.db.exec('DELETE FROM jobs')
  }
  const results = await Promise.all([remove(m.id), remove(m.id)])
  assert.deepEqual(results.map((r) => r.statusCode).sort(), [200, 404])
  await assert.rejects(readFile(original), { code: 'ENOENT' })
  assert.equal((await library()).usage.bytes, 0)
  assert.equal((await library()).models.length, 0)
  assert.notEqual((await ctx.saveModel(member, 'test.obj', obj)).id, m.id)
})
