import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { zipSync, strToU8 } from 'fflate'
import Fastify from 'fastify'
import models, { inspect } from '../server/models.mjs'

const box = [
  [0, 0, 0],
  [2, 0, 0],
  [2, 3, 0],
  [0, 3, 0],
  [0, 0, 4],
  [2, 0, 4],
  [2, 3, 4],
  [0, 3, 4],
]
const sides = [
  [1, 4, 3, 2],
  [5, 6, 7, 8],
  [1, 2, 6, 5],
  [3, 4, 8, 7],
  [2, 3, 7, 6],
  [4, 1, 5, 8],
]
const faces = sides.flatMap(([a, b, c, d]) => [
  [a, b, c],
  [a, c, d],
])
const expected = { volumeMm3: 24, surfaceMm2: 52, projectedZMm2: 12 }
const scan = (format, bytes) => inspect(format, bytes, 0, true)
function obj(points = box, polygons = sides) {
  return Buffer.from(
    [
      ...points.map((p) => 'v ' + p.join(' ')),
      ...polygons.map((p) => 'f ' + p.join(' ')),
      'v 100 200 300', // unused point cannot change dimensions or measurements
    ].join('\n'),
  )
}

test('OBJ 仅量实际表面，整体反向、远离原点、几何预览和旧接口结果一致', async () => {
  const file = obj()
  const dimensions = { triangles: 12, dimensions: [2, 3, 4] }
  assert.deepEqual(await inspect('obj', file), dimensions)
  const measured = { ...dimensions, geometry: expected }
  assert.deepEqual(await scan('obj', file), measured)
  const shifted = obj(
    box.map((p) => p.map((v) => v + 9_900_000)),
    sides.map((f) => f.toReversed()),
  )
  assert.deepEqual(await scan('obj', shifted), measured)
  const preview = await inspect('obj', file, 12, true)
  assert.equal(preview.byteLength, 84 + 50 * 12)
  assert.deepEqual(await scan('stl', preview), measured)
})

test('3MF 先展开组件变换与单位，分离的镜像实例体积相加', async () => {
  const xml =
    '<model unit="centimeter"><resources><object id="1"><mesh><vertices>' +
    box.map(([x, y, z]) => `<vertex x="${x}" y="${y}" z="${z}"/>`).join('') +
    '</vertices><triangles>' +
    faces.map(([a, b, c]) => `<triangle v1="${a - 1}" v2="${b - 1}" v3="${c - 1}"/>`).join('') +
    '</triangles></mesh></object><object id="2"><components><component objectid="1" transform="2 0 0 0 1 0 0 0 1 0 0 0"/></components></object></resources>' +
    '<build><item objectid="2"/><item objectid="2" transform="-1 0 0 0 1 0 0 0 1 10 0 0"/></build></model>'
  const model = await scan('3mf', zipSync({ '3D/3dmodel.model': strToU8(xml) }))
  assert.deepEqual(model.dimensions, [100, 30, 40])
  assert.deepEqual(model.geometry, { volumeMm3: 96000, surfaceMm2: 16000, projectedZMm2: 4800 })
})

test('缺面、方向冲突、重复面、退化面、嵌套壳和相交壳均保留旧摘要', async () => {
  function joinBoxes(transform) {
    return obj([...box, ...box.map(transform)], [...sides, ...sides.map((s) => s.map((n) => n + 8))])
  }
  for (const file of [
    obj(box, sides.slice(1)),
    obj(box, [sides[0].toReversed(), ...sides.slice(1)]),
    obj(box, [...sides, sides[0]]),
    obj(box, [...sides, [1, 1, 1], [3, 4, 3]]),
    joinBoxes((p) => p.map((n) => n * 0.5 + 0.1)),
    joinBoxes((p) => p.map((n) => n + 1)),
  ]) {
    const result = await scan('obj', file)
    assert.ok(result.triangles && result.dimensions.length === 3)
    assert.ok(!Object.hasOwn(result, 'geometry'))
  }
})

test('同一圆柱在测量上限仍可量算，超出上限只保留面数和外廓', async () => {
  function cylinder(n) {
    const ring = Array.from({ length: n }, (_, i) => {
      const angle = (2 * Math.PI * i) / n
      return [50 * Math.cos(angle), 50 * Math.sin(angle)]
    })
    const file = Buffer.alloc(84 + 50 * n * 4)
    file.writeUInt32LE(4 * n, 80)
    let offset = 96
    function face(a, b, c) {
      for (const v of [a, b, c]) {
        for (const x of v) offset = file.writeFloatLE(x, offset)
      }
      offset += 14
    }
    ring.forEach((p, i) => {
      const q = ring[(i + 1) % n]
      face([0, 0, 0], [...q, 0], [...p, 0])
      face([0, 0, 20], [...p, 20], [...q, 20])
      face([...p, 0], [...q, 0], [...p, 20])
      face([...p, 20], [...q, 0], [...q, 20])
    })
    return file
  }
  const measured = await scan('stl', cylinder(16_384))
  assert.equal(measured.triangles, 65_536)
  assert.ok(Math.abs(measured.geometry.volumeMm3 - Math.PI * 50 * 50 * 20) < 0.01)
  assert.deepEqual(await scan('stl', cylinder(16_385)), { triangles: 65_540, dimensions: [100, 100, 20] })
})

test('工坊斜倚手机架按真实三角面计量，国际象棋的内部壳保守降级', async () => {
  const model = async (id) =>
    scan('stl', await readFile(new URL('../public/workshop/' + id + '.stl', import.meta.url)))
  const { geometry: g } = await model('lean')
  assert.ok(Math.abs(g.volumeMm3 - 70028.2) < 0.01)
  assert.ok(Math.abs(g.surfaceMm2 - 24226.02) < 0.01)
  assert.ok(Math.abs(g.projectedZMm2 - 2546.48) < 0.01)
  assert.equal((await model('chess')).geometry, undefined)
})

test('测量与模型在一个事务保存，仅本人可读，去重、旧记录和删除均正常', async (t) => {
  const app = Fastify()
  const db = new DatabaseSync(':memory:')
  const ctx = { db, dataDir: await mkdtemp(join(tmpdir(), 'pr-measure-')) }
  t.after(async () => {
    await app.close()
    db.close()
    await rm(ctx.dataDir, { recursive: true })
  })
  const maker = { id: 1, role: 'member' },
    admin = { id: 2, role: 'admin' },
    peer = { id: 3, role: 'member' }
  let current = maker
  app.addHook('preHandler', async (req) => {
    req.user = current
  })
  await models(app, ctx)
  db.exec('CREATE TABLE jobs(model_id TEXT NOT NULL)')
  const library = async (user) => {
    current = user
    return (await app.inject('/api/models')).json().models
  }
  const save = () => ctx.saveModel(maker, 'item.obj', obj())
  const [first, second] = await Promise.all([save(), save()])
  assert.deepEqual(first, second)
  assert.deepEqual(first.geometry, expected)
  assert.deepEqual((await library(maker))[0].geometry, expected)
  assert.deepEqual(ctx.model(maker, first.id).geometry, expected)
  assert.equal(ctx.model(admin, first.id).geometry, undefined)
  assert.throws(() => ctx.model(peer, first.id), { statusCode: 404 })
  assert.deepEqual(await library(admin), [])
  assert.deepEqual(await library(peer), [])
  const count = () => db.prepare('SELECT COUNT(*) n FROM model_geometry').get().n
  assert.equal(count(), 1)
  current = maker
  const removed = await app.inject({
    method: 'DELETE',
    url: '/api/models/' + first.id,
    payload: { confirmId: first.id },
  })
  assert.equal(removed.statusCode, 200)
  assert.equal(count(), 0)
  const old = await save()
  db.exec('DELETE FROM model_geometry')
  assert.equal((await library(maker))[0].geometry, undefined)
  assert.equal(ctx.model(maker, old.id).geometry, undefined)
  assert.equal((await save()).id, old.id)
  assert.equal(count(), 0)
})
