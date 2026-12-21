import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Fastify from 'fastify'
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
