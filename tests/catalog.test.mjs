import test from 'node:test'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Fastify from 'fastify'
import { Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import register, { parseCatalog, loadCatalog } from '../server/catalog.mjs'
import { defaultCatalog, presets } from '../src/catalog.mjs'

test('默认仅 H3C，切换各预设不改变原始能力', () => {
  const ids = presets.map((p) => p.id)
  assert.equal(ids.length, 16)
  assert.deepEqual(loadCatalog(''), defaultCatalog)
  for (const activeId of ids) {
    const result = parseCatalog({ activeId, models: ids })
    assert.equal(result.active.id, activeId)
    assert.equal(result.active.support, activeId === 'h3c' ? 'h3c' : 'manual')
    assert.equal(result.models.filter((p) => p.support === 'display').length, 15)
    assert.equal(result.active.slotDiameters.length, activeId === 'h3c' ? 9 : 1)
  }
  assert.deepEqual(
    defaultCatalog.models.map((p) => p.id),
    ['h3c'],
  )
  assert.equal(defaultCatalog.active.slotDiameters[7], 2.85)
  assert.equal(defaultCatalog.active.support, 'h3c')
})

test('选配槽位、喷嘴和自定义机型按显式清单生效', () => {
  const a = parseCatalog({
    activeId: 'a1-mini',
    models: ['h3c', { id: 'a1-mini', slotDiameters: [1.75, 1.75, 1.75, 1.75], nozzles: [0.4] }],
  })
  assert.deepEqual(a.active.volume, [180, 180, 180])
  assert.deepEqual(a.active.nozzles, [0.4])
  assert.equal(a.active.slotDiameters.length, 4)
  assert.equal(a.models[0].support, 'display')
  const b = parseCatalog({
    activeId: 'lab',
    models: [{ id: 'lab', brand: '示例', model: 'FDM 2', volume: [120, 190, 200] }],
  })
  assert.equal(b.active.support, 'manual')
  assert.equal(b.active.family, 'generic')
  assert.deepEqual(b.active.nozzles, [0.4])
})

test('拒绝冲突、未知字段和无效配置，错误信息不含原文', () => {
  for (const models of [
    [],
    ['p1s'],
    ['unknown'],
    ['h3c', 'h3c'],
    [{ id: 'h3c', slotDiameters: [1.75] }],
    ['h3c', { id: 'p1s', nozzles: [0.25] }],
    ['h3c', { id: 'p1s', nozzles: [0.4, 0.4] }],
    ['h3c', { id: 'a1', slotDiameters: Array(17).fill(1.75) }],
    [{ id: 'h3c', brand: 'Custom', model: 'Wrong', volume: [1, 1, 1] }],
    [{ id: 'h3c', address: 'do-not-output' }],
    ['h3c', { id: 'other', brand: 'Other', model: 'FDM', volume: [1, 0, 3] }],
  ]) {
    assert.throws(
      () => parseCatalog({ activeId: 'h3c', models }),
      (e) => !e.message.includes('do-not-output'),
    )
  }
})

test('公开 HTTP 目录仅提供显式声明的设备，启动后活动机型锁定', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'catalog-'))
  const file = join(dir, 'models.json')
  const app = Fastify()
  t.after(async () => {
    await app.close()
    unlinkSync(file)
    rmdirSync(dir)
  })
  writeFileSync(file, JSON.stringify({ activeId: 'x2d', models: ['a1', 'x2d'] }))
  const ctx = {
    config: { catalogFile: file },
    printer: () => {
      throw Error('不应读取设备状态')
    },
  }
  await register(app, ctx)
  writeFileSync(file, 'broken')
  assert.throws(() => loadCatalog(file))
  const response = await app.inject('/api/catalog')
  assert.equal(response.statusCode, 200)
  const catalog = response.json()
  assert.deepEqual(
    catalog.models.map((m) => m.id),
    ['a1', 'x2d'],
  )
  assert.deepEqual(catalog.active.volume, [256, 256, 260])
  assert.deepEqual(Object.keys(catalog.active).sort(), [
    'brand',
    'family',
    'id',
    'model',
    'note',
    'nozzles',
    'slotDiameters',
    'support',
    'volume',
  ])
  assert.deepEqual(catalog, ctx.catalog)
})

test('每款内置机型都有独立的静态图和无外链 GLB，通用图仅作兜底', async () => {
  const asset = (path) => readFileSync(new URL('../public/' + path, import.meta.url))
  const portraits = new Set()
  const loader = new GLTFLoader()
  for (const { id, family } of presets) {
    const studio = id === 'h3c'
    const prefix = studio ? 'h3c-studio' : 'printers/' + id
    const image = asset(prefix + '.webp')
    assert.equal(image.toString('ascii', 8, 12), 'WEBP', id)
    const data = asset(prefix + '.glb')
    assert.equal(data.toString('ascii', 0, 4), 'glTF', id)
    assert.equal(data.readUInt32LE(4), 2, id)
    assert.equal(data.readUInt32LE(8), data.length, id)
    assert.ok(data.length < (studio ? 4096 : 512) * 1024, id)
    const json = JSON.parse(data.toString('utf8', 20, 20 + data.readUInt32LE(12)))
    assert.equal(json.buffers.length, 1, id)
    assert.equal(json.buffers[0].uri, undefined, id)
    assert.equal(json.images?.length || 0, 0, id)
    const { scene, cameras } = await loader.parseAsync(
      data.buffer.slice(data.byteOffset, data.byteOffset + data.length),
      '',
    )
    const point = new Vector3()
    const vertices = []
    scene.updateMatrixWorld()
    scene.traverse((mesh) => {
      if (!mesh.isMesh) return
      const positions = mesh.geometry.getAttribute('position')
      for (let i = 0; i < positions.count; i++) {
        vertices.push(new Vector3().fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld))
      }
    })
    assert.ok(vertices.length > 3500, id)
    portraits.add(createHash('sha256').update(data).digest('hex'))
    if (studio) continue
    assert.equal(cameras.length, 1, id)
    const camera = cameras[0]
    assert.ok(camera.isPerspectiveCamera, id)
    const { x, y, z } = camera.position
    const direction = camera.getWorldDirection(new Vector3())
    const center = y - (z * direction.y) / direction.z
    const radius = Math.hypot(x, z)
    const bearing = Math.atan2(x, z)
    // Maximum phone enlargement for each family in Printer3D.css. Sample the
    // full orbit so the screen, bed and rear-panel detail fit on reset.
    const crop = { p3: 1.55, p2: 1.32, x2: 1.32, h2: 1.22, a1: 1.22, a2: 1.22 }[family] || 1.06
    for (let step = 0; step < 24; step++) {
      const angle = bearing + (step * Math.PI) / 12
      camera.position.set(Math.sin(angle) * radius, y, Math.cos(angle) * radius)
      camera.lookAt(0, center, 0)
      camera.updateMatrixWorld()
      for (const vertex of vertices) {
        point.copy(vertex).project(camera)
        if (!(Math.abs(point.x) * crop < 1 && Math.abs(point.y) < 1 && Math.abs(point.z) < 1))
          assert.fail(id + ' 机型在第 ' + step + ' 个角度超出取景范围')
      }
    }
  }
  assert.equal(portraits.size, presets.length)
  assert.equal(asset('printers/generic.webp').toString('ascii', 8, 12), 'WEBP')
})
