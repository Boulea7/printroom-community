import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, readFileSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Fastify from 'fastify'
import register from '../server/assets.mjs'
import { stockOf } from '../src/material-stock.mjs'
import {
  matchesFacets,
  matchesRoll,
  matchesStock,
  parseRollMinimum,
  rollLimitReason,
  stockTotals,
} from '../src/material-filter.mjs'

const sample = {
  brand: '拓竹',
  material: 'PLA Basic',
  color: '黑',
  diameter: 1.75,
  hex: '#1A1A1A',
  pack: '带盘',
  netG: 1000,
  code: '',
  verified: false,
  alias: 'private alias',
  location: 'private address',
}
function source() {
  return {
    version: 1,
    orders: [{ id: 'private order', amount: 8777.45 }],
    rolls: [
      { ...sample, id: 'private-A' },
      { ...sample, id: 'private-B', pack: '补充装', verified: true },
      { ...sample, id: 'private-C', material: 'TPU 75A', diameter: 2.85 },
      { ...sample, id: 'private-D', color: 'private blue', shared: false },
    ],
    prints: [{ name: 'private project', lines: [{ rollId: 'private-A', grams: 45.32 }] }],
    adjustments: [{ rollId: 'private-B', delta: -42, reason: 'private note' }],
    assets: [
      {
        name: '纹理 PEI 打印板',
        count: 1,
        category: 'private category',
        verified: false,
        note: 'private asset note',
      },
      { name: 'private computer', category: '打印机', count: 1, verified: true },
      { name: '锉刀', count: 1, verified: true, shared: false },
    ],
  }
}

async function fixture(t, active) {
  const dir = mkdtempSync(join(tmpdir(), 'printroom-assets-'))
  const file = join(dir, 'inventory.json')
  const db = new DatabaseSync(':memory:')
  const app = Fastify()
  const printer = { connected: false, slots: [] }
  const ctx = { db, catalog: { active }, config: { inventoryFile: file }, printer: () => printer }
  app.addHook('preHandler', async (req) => {
    req.user = req.headers.role ? { role: req.headers.role } : null
  })
  await register(app, ctx)
  t.after(async () => {
    await app.close()
    db.close()
    unlinkSync(file)
    rmdirSync(dir)
  })
  const set = (data) => writeFileSync(file, JSON.stringify(data))
  set(source())
  const save = (slots, extra = {}, role = 'admin') =>
    app.inject({
      method: 'PUT',
      url: '/api/admin/slots',
      headers: { role },
      payload: { slots, ...extra },
    })
  return { file, ctx, app, save, set, printer }
}

test('read-only inventory projection de-duplicates, accounts for use, denies unshared data', async (t) => {
  const { ctx, app, set } = await fixture(t)
  assert.equal((await app.inject('/api/assets')).statusCode, 401)
  const res = await app.inject({ url: '/api/assets', headers: { role: 'member' } })
  assert.equal(res.statusCode, 200)
  assert.doesNotMatch(
    res.body,
    /private|8777|alias|code|location|orderId|adjustments|note|reason|price|costPerG|netG/,
  )
  const { materials, tools } = res.json()
  assert.equal(materials.length, 2)
  assert.equal(materials[0].grams, 1912.68)
  assert.equal(materials[0].verified, false)
  assert.deepEqual(stockOf(materials[0]), {
    verifiedG: 958,
    pendingG: 954.68,
    verifiedRolls: 1,
    maxVerifiedRollG: 958,
  })
  assert.deepEqual(stockOf(materials[1]), {
    verifiedG: 0,
    pendingG: 1000,
    verifiedRolls: 0,
    maxVerifiedRollG: 0,
  })
  assert.equal(materials[0].pack, '混合包装')
  assert.equal(materials[0].rolls, 2)
  assert.deepEqual(tools, [{ name: '纹理 PEI 打印板', count: 1, verified: false, category: '打印板' }])
  const data = source()
  data.rolls.reverse()
  data.prints[0].lines[0].grams = 1000
  set(data)
  const current = ctx.assets().materials.find((m) => m.id === materials[0].id)
  assert.equal(current.grams, 958)
  assert.equal(current.verified, true)
  assert.deepEqual(stockOf(current), {
    verifiedG: 958,
    pendingG: 0,
    verifiedRolls: 1,
    maxVerifiedRollG: 958,
  })
  assert.equal(current.rolls, 1)
  data.prints[0].lines[0].grams = 1001
  set(data)
  assert.equal(ctx.assets().connected, false)
  assert.deepEqual(ctx.assets().materials, [])
})

test('manual assignments are atomically validated and distinct from real slots', async (t) => {
  const { ctx, save, file, printer, set } = await fixture(t)
  const before = readFileSync(file, 'utf8')
  const [basic, tpu] = ctx.assets().materials
  const one = { slot: 1, materialId: basic.id }
  const soft = { slot: 8, materialId: tpu.id }
  assert.equal((await save([one], {}, 'member')).statusCode, 403)
  for (const slots of [
    [one, one],
    [{ ...soft, slot: 1 }],
    [{ ...one, slot: 8 }],
    [{ ...one, slot: 10 }],
    [one, { ...one, slot: 2 }, { ...one, slot: 3 }],
    [{ slot: 4, materialId: 'invalid' }],
  ]) {
    assert.equal((await save(slots)).statusCode, 400)
  }
  const res = await save([{ ...one, notes: 'private' }, soft], { manualUpdatedAt: null })
  assert.equal(res.statusCode, 200)
  assert.deepEqual(res.json().manualSlots, [one, soft])
  assert.deepEqual(res.json().materials[0].loaded, [])
  assert.equal((await save([], { manualUpdatedAt: null })).statusCode, 409)
  assert.equal(readFileSync(file, 'utf8'), before)
  printer.slots = [
    soft,
    { slot: 2, material: basic.material, hex: basic.hex },
    { slot: 1, materialId: 'unknown' },
  ]
  assert.deepEqual(ctx.assets().liveSlots, [])
  printer.connected = true
  assert.deepEqual(
    ctx.assets().materials.map((m) => m.loaded),
    [[2], [8]],
  )
  assert.deepEqual(ctx.assets().liveSlots[0], { slot: 1, materialId: null })
  printer.slots.push({ slot: 2, materialId: basic.id })
  assert.deepEqual(ctx.assets().materials[0].loaded, [])
  printer.connected = false
  assert.deepEqual(ctx.assets().materials[1].loaded, [])
  assert.deepEqual(ctx.assets().manualSlots, [one, soft])
  assert.equal((await save([])).statusCode, 200)
  assert.deepEqual(ctx.assets().manualSlots, [])
  set(null)
  assert.equal((await save([one])).statusCode, 503)
})

test('file mode cannot mutate local inventory, including when the file is invalid', async (t) => {
  const { app, set } = await fixture(t)
  for (const method of ['GET', 'POST']) {
    const res = await app.inject({ url: '/api/admin/inventory', method, headers: { role: 'admin' } })
    assert.equal(res.statusCode, 409)
    set(null)
  }
})

test('standalone inventory supports first job, optimistic edits, deactivation, recovery and restart', async (t) => {
  const { buildApp } = await import('../server/app.mjs')
  const { randomUUID } = await import('node:crypto')
  const { rmSync } = await import('node:fs')
  const dataDir = mkdtempSync(join(tmpdir(), 'printroom-standalone-'))
  const admin = { username: 'testowner', password: randomUUID() }
  const options = {
    dataDir,
    inventoryFile: '',
    adminUser: admin.username,
    adminPassword: admin.password,
    origin: 'http://localhost',
    mailSend: null,
    printerFile: '',
    haFile: '',
    agentEnv: {},
  }
  let app = await buildApp(options)
  t.after(async () => {
    await app.close()
    rmSync(dataDir, { recursive: true })
  })
  let cookie
  async function request(path, payload, status = 200, more = {}) {
    const response = await app.inject({
      url: '/api/' + path,
      method: payload === undefined ? 'GET' : 'POST',
      headers: { host: 'localhost', origin: 'http://localhost', ...(cookie ? { cookie } : {}), ...more },
      payload,
    })
    assert.equal(response.statusCode, status, path + ' ' + response.statusCode)
    return response
  }
  const logged = await request('login', admin)
  cookie = 'printroom=' + logged.cookies[0].value
  const owner = cookie
  const initial = (await request('assets')).json()
  assert.equal(initial.inventoryMode, 'local')
  assert.equal(initial.connected, true)
  assert.equal(initial.materials.length + initial.tools.length, 0)
  const material = {
    brand: 'Test',
    material: 'PLA',
    color: '红',
    hex: '#ff3300',
    diameter: 1.75,
    pack: '带盘',
    rolls: 1,
    grams: 970.5,
  }
  const tool = { name: '锉刀', category: '后处理', count: 1 }
  async function save(kind, item, status = 200) {
    return (await request('admin/inventory', { kind, item }, status)).json()
  }
  await save('material', { ...material, grams: -500 }, 400)
  await save('material', { ...material, rolls: 0 }, 400)
  const first = (await save('material', material)).materials[0]
  assert.equal((await request('assets')).json().materials[0].pendingG, 970.5)
  assert.equal('verifiedG' in first, false)
  await save('material', material, 409)
  const firstTool = (await save('tool', tool)).tools[0]
  await save('tool', { ...firstTool, active: false })
  assert.deepEqual((await request('assets')).json().tools, [])
  const latest = (await request('admin/inventory')).json().tools[0]
  await save('tool', { ...latest, count: 2, active: true })
  const edited = (await save('material', { ...first, grams: 830.75, color: '红色' })).materials[0]
  await save('material', first, 409)
  await app.close()
  app = await buildApp(options)
  const { code } = (await request('admin/invites', { label: 'test', limit: 1 })).json()
  cookie = undefined
  const reg = await request('register', { username: 'maker', password: randomUUID(), invite: code })
  cookie = 'printroom=' + reg.cookies[0].value
  await request('admin/inventory', undefined, 403)
  await save('material', material, 403)
  const inventory = (await request('assets')).json()
  assert.equal(inventory.materials[0].grams, 830.75)
  assert.equal(inventory.tools[0].count, 2)
  const payload = [
    '--part',
    'Content-Disposition: form-data; name="file"; filename="sample.obj"',
    'Content-Type: application/octet-stream',
    '',
    'v 0 0 0',
    'v 1 0 0',
    'v 1 2 1',
    'v 0 2 1',
    'f -4 -3 -2 -1',
    '--part--',
    '',
  ].join('\r\n')
  const { model } = (
    await request('models', payload, 200, { 'content-type': 'multipart/form-data; boundary=part' })
  ).json()
  const job = {
    title: 'first print',
    modelId: model.id,
    settings: {
      materialIds: [first.id],
      layerHeight: 0.2,
      nozzle: 0.4,
      walls: 2,
      infill: 15,
      scale: 100,
      copies: 1,
      supports: false,
    },
  }
  const queued = (await request('jobs', job)).json().job
  assert.equal(queued.status, 'queued')
  cookie = owner
  await save('material', { ...edited, color: '蓝' }, 409)
  const inactive = (await save('material', { ...edited, active: false })).materials[0]
  assert.deepEqual((await request('assets')).json().materials, [])
  cookie = 'printroom=' + reg.cookies[0].value
  await request('jobs', { ...job, title: 'not available' }, 409)
  cookie = owner
  const multi = (await save('material', { ...inactive, active: true, rolls: 2, verified: true })).materials[0]
  const combined = (await request('assets')).json().materials[0]
  assert.equal(combined.verifiedG, 830.75)
  assert.equal(combined.pendingG, 0)
  assert.equal(combined.verifiedRolls, 2)
  assert.equal(combined.maxVerifiedRollG, null)
  assert.equal(matchesRoll(combined, 600), false)
  await save('material', { ...multi, rolls: 1 })
  assert.equal((await request('assets')).json().materials[0].maxVerifiedRollG, 830.75)
  assert.equal((await request('assets')).json().materials[0].id, first.id)
})

test('manual device uses its own slot diameters, without H3C telemetry or prior assignments', async (t) => {
  const active = { id: 'desktop', model: 'Desktop', support: 'manual', slotDiameters: [2.85, 1.75] }
  const { ctx, save, printer } = await fixture(t, active)
  const [basic, tpu] = ctx.assets().materials
  const slots = [
    { slot: 1, materialId: tpu.id },
    { slot: 2, materialId: basic.id },
  ]
  printer.connected = true
  printer.slots = [{ slot: 2, materialId: basic.id }]
  assert.equal((await save(slots, { deviceId: 'h3c' })).statusCode, 409)
  assert.equal((await save([{ slot: 8, materialId: tpu.id }])).statusCode, 400)
  assert.equal((await save([{ slot: 1, materialId: basic.id }])).statusCode, 400)
  assert.equal((await save(slots, { deviceId: 'desktop' })).statusCode, 200)
  assert.deepEqual(ctx.assets().manualSlots, slots)
  assert.deepEqual(ctx.assets().liveSlots, [])
  assert.deepEqual(
    ctx.assets().materials.map((m) => m.loaded),
    [[], []],
  )
  for (const alternate of [undefined, { ...active, id: 'desktop2' }, { ...active, slotDiameters: [1.75] }]) {
    const app = Fastify()
    const other = { ...ctx, catalog: { active: alternate } }
    await register(app, other)
    assert.deepEqual(other.assets().manualSlots, [])
    if (alternate?.slotDiameters.length === 1)
      assert.deepEqual(
        other.assets().materials.map((m) => m.available),
        [true, false],
      )
    await app.close()
  }
})
test('manual profile permits normal filament in slot 8 and slots past 9', async (t) => {
  const { ctx, save } = await fixture(t, {
    id: 'larger',
    support: 'manual',
    slotDiameters: Array(16).fill(1.75),
  })
  const [basic, tpu] = ctx.assets().materials
  assert.equal(tpu.available, false)
  assert.equal((await save([8, 16].map((slot) => ({ slot, materialId: basic.id })))).statusCode, 200)
  assert.equal((await save([{ slot: 17, materialId: basic.id }])).statusCode, 400)
})

test('material templates are opt-in and their series and diameters can be entered in an empty catalog', async (t) => {
  const { filaments } = await import('../src/filaments.mjs')
  const db = new DatabaseSync(':memory:')
  const app = Fastify()
  t.after(async () => {
    await app.close()
    db.close()
  })
  const ctx = { db, config: { inventoryFile: '' } }
  app.addHook('preHandler', async (req) => {
    req.user = { role: 'admin' }
  })
  await register(app, ctx)
  assert.equal(ctx.assets().materials.length, 0)
  assert.ok(filaments.some((f) => f.material.includes('PLA')))
  assert.ok(filaments.some((f) => !f.material.includes('PLA')))
  for (const [index, f] of filaments.entries()) {
    const item = {
      brand: f.brand || 'Custom',
      material: f.material,
      diameter: f.diameter,
      color: 'Test ' + index,
      hex: '#391990',
      pack: '带盘',
      rolls: 1,
      grams: 320,
    }
    const saved = await app.inject({
      url: '/api/admin/inventory',
      method: 'POST',
      payload: { kind: 'material', item },
    })
    assert.equal(saved.statusCode, 200, f.material)
  }
  assert.equal(ctx.assets().materials.length, filaments.length)
})

test('mixed verification keeps a single-roll limit apart from the total and pending stock', async (t) => {
  const { ctx, app, set } = await fixture(t)
  const data = source()
  data.rolls = [
    { ...sample, id: 'private-A', verified: true },
    { ...sample, id: 'private-B', verified: true, pack: '补充装' },
    { ...sample, id: 'private-C' },
    { ...sample, id: 'private-D', verified: true, shared: false },
    { ...sample, id: 'private-E', verified: true },
  ]
  data.prints = [
    {
      lines: [
        { rollId: 'private-A', grams: 800 },
        { rollId: 'private-B', grams: 820.11 },
        { rollId: 'private-E', grams: 1000 },
      ],
    },
  ]
  data.adjustments = [{ rollId: 'private-B', delta: 0.11 }]
  set(data)
  const res = await app.inject({ url: '/api/assets', headers: { role: 'member' } })
  assert.equal(res.statusCode, 200)
  assert.doesNotMatch(res.body, /private|8777|location|orderId|rollId|adjustments|note|reason|price|netG/)
  const [m] = res.json().materials
  assert.equal(m.rolls, 3)
  assert.equal(m.grams, 1380)
  assert.equal(m.verified, false)
  assert.equal(m.verifiedG, 380)
  assert.equal(m.pendingG, 1000)
  assert.equal(m.verifiedRolls, 2)
  assert.equal(m.maxVerifiedRollG, 200)
  assert.equal(matchesRoll(m, 350), false)
  assert.match(rollLimitReason([m], 350), /200 g，还差 150 g.*分盘或续料/)
  assert.match(rollLimitReason([m], 400), /待验收卷/)
  assert.match(rollLimitReason([m], 1400), /账面合计都不足/)
  assert.match(rollLimitReason([{ ...m, maxVerifiedRollG: null }], 350), /缺少单卷余量/)
  assert.match(rollLimitReason([{ ...m, available: false }], 350), /没有适配当前机型/)
  assert.equal(matchesRoll(m, 200), true)
  assert.equal(matchesRoll(m, 200.01), false)
  assert.equal(matchesRoll({ ...m, available: false }, 200), false)
  assert.equal(matchesFacets(m, { verification: ['有已验收卷'] }), true)
  assert.equal(matchesFacets(m, { verification: ['含待验收卷'], pack: ['混合包装'] }), true)
  assert.equal(matchesFacets(m, { diameter: ['2.85 mm'] }), false)
  data.rolls.reverse()
  set(data)
  assert.deepEqual(ctx.assets().materials, [m])
  data.rolls.find((r) => r.id === 'private-C').verified = true
  set(data)
  const all = ctx.assets().materials[0]
  assert.equal(all.id, m.id)
  assert.equal(all.verifiedG, 1380)
  assert.equal(all.pendingG, 0)
  assert.equal(all.maxVerifiedRollG, 1000)
  assert.equal(matchesFacets(all, { verification: ['含待验收卷'] }), false)
})

test('a slot estimate is telemetry for one matched slot, never a ledger adjustment', async (t) => {
  const { ctx, printer, save } = await fixture(t)
  const [basic, tpu] = ctx.assets().materials
  const one = { slot: 1, materialId: basic.id }
  const soft = { slot: 8, materialId: tpu.id }
  assert.equal((await save([one])).statusCode, 200)
  printer.connected = true
  printer.slots = [
    { ...one, grams: 0 },
    { ...soft, grams: 90.36 },
    { slot: 2, grams: 123 },
  ]
  const live = ctx.assets()
  assert.deepEqual(live.liveSlots, [
    { ...one, reportedG: 0 },
    { slot: 2, materialId: null },
    { ...soft, reportedG: 90.36 },
  ])
  assert.equal(live.materials[0].grams, basic.grams)
  assert.equal(live.materials[1].verifiedG, 0)
  assert.deepEqual(live.materials[1].loaded, [8])
  printer.slots = [one, { ...one, grams: 123 }, { ...soft, grams: -20 }]
  assert.deepEqual(ctx.assets().liveSlots, [{ slot: 1, materialId: null }, soft])
  printer.connected = false
  const offline = ctx.assets()
  assert.deepEqual(offline.liveSlots, [])
  assert.deepEqual(offline.manualSlots, [one])
  assert.deepEqual(offline.materials, [basic, tpu])
})

test('invalid share flags never expose private stock or tools', async (t) => {
  const { ctx, set } = await fixture(t)
  for (const group of ['rolls', 'assets']) {
    const data = source()
    data[group][0].shared = 'false'
    set(data)
    assert.equal(ctx.assets().connected, false)
    assert.deepEqual(ctx.assets().materials, [])
    assert.deepEqual(ctx.assets().tools, [])
  }
})

test('stock search handles spoken material names, palette aliases, exclusions and invalid thresholds', () => {
  const magenta = { ...sample, material: 'PLA Palette', color: '品红' }
  const cyan = { ...magenta, color: '青' }
  const tpu = { ...sample, material: 'TPU 75A', diameter: 2.85 }
  for (const term of ['非 P L A', 'non-PLA', '排除 PLA', '不含ＰＬＡ']) {
    assert.equal(matchesStock(magenta, term), false)
    assert.equal(matchesStock(tpu, term), true)
  }
  for (const term of ['粉色', '调色盘 品红', 'CMYKW magenta', 'P L A　粉'])
    assert.ok(matchesStock(magenta, term))
  for (const term of ['蓝色', '调色盘 青', 'cyan']) assert.ok(matchesStock(cyan, term))
  assert.equal(matchesStock(sample, 'private alias'), false)
  assert.equal(matchesStock(tpu, '软料 2.85mm'), true)
  assert.equal(matchesStock(sample, '粉色'), false)
  assert.equal(parseRollMinimum(''), 0)
  assert.equal(parseRollMinimum('３５０．５'), 350.5)
  for (const invalid of ['0', '-1', '100.001', '1e2', 'abc', '300 kg', 'Infinity']) {
    assert.equal(parseRollMinimum(invalid), null)
    assert.equal(
      matchesRoll({ available: true, verified: true, rolls: 1, grams: 500 }, parseRollMinimum(invalid)),
      false,
    )
  }
  assert.deepEqual(
    stockTotals([
      { verified: true, grams: 0.1 },
      { verified: true, grams: 0.2 },
      { verified: false, grams: 0.1 },
    ]),
    { grams: 0.4, verifiedG: 0.3, pendingG: 0.1 },
  )
  assert.equal(stockOf({ verified: true, rolls: 2, grams: 1000 }).maxVerifiedRollG, null)
  assert.equal(stockOf({ verified: false, rolls: 1, grams: 1000 }).maxVerifiedRollG, 0)
})

test('H3C recognizes common TPU label variants only on the matching diameter', async (t) => {
  const { ctx, set, save } = await fixture(t)
  const data = source()
  for (const material of ['TPU75A', 'TPU-75A', '拓竹 TPU 75A', 'tpu 75A', 'NOTTPU', 'TPUish', 'PLA']) {
    data.rolls[2].material = material
    set(data)
    const item = ctx.assets().materials.find((m) => m.diameter === 2.85)
    const accepted = !['NOTTPU', 'TPUish', 'PLA'].includes(material)
    assert.equal(item.available, accepted, material)
    assert.equal((await save([{ slot: 8, materialId: item.id }])).statusCode, accepted ? 200 : 400)
    assert.equal((await save([{ slot: 1, materialId: item.id }])).statusCode, 400)
  }
})

test('PLA Glow preset distinguishes recommended nozzle sizes from unavailable equipment', async () => {
  const { filaments } = await import('../src/filaments.mjs')
  const glow = filaments.find((f) => f.id === 'pla-glow')
  assert.match(glow.compatibility, /勿用 0\.2 mm/)
  assert.match(glow.risk, /不适用 AMS Lite/)
  assert.equal(glow.source, 'https://bambulab.cn/zh-cn/filament-guide')
})

test('standalone restocking preserves existing receipts and validates partial and explicit roll weights', async (t) => {
  const { addPendingStock, receiptMode, setReceipt } = await import('../src/material-receipt.mjs')
  const db = new DatabaseSync(':memory:')
  const app = Fastify()
  t.after(async () => {
    await app.close()
    db.close()
  })
  const ctx = { db, config: { inventoryFile: '' } }
  app.addHook('preHandler', async (req) => {
    req.user = { role: req.headers.role }
  })
  await register(app, ctx)
  async function save(item, status = 200) {
    const response = await app.inject({
      url: '/api/admin/inventory',
      method: 'POST',
      headers: { role: 'admin' },
      payload: { kind: 'material', item },
    })
    assert.equal(response.statusCode, status, response.body)
    return response.json().materials?.[0]
  }
  async function read() {
    const response = await app.inject({ url: '/api/assets', headers: { role: 'member' } })
    return response.json().materials[0]
  }
  const before = await save({
    brand: 'Test',
    material: 'PLA',
    color: '白',
    diameter: 1.75,
    hex: '#FFFFFF',
    pack: '带盘',
    rolls: 1,
    grams: 210.65,
    verified: true,
  })
  const mixed = addPendingStock(before, 3, 2210.65)
  assert.equal(receiptMode(mixed), 'partial')
  assert.equal(mixed.verifiedG, 210.65)
  assert.equal(mixed.verifiedRolls, 1)

  for (const invalid of [
    { verified: true },
    { verifiedG: undefined },
    { verifiedRolls: undefined },
    { verifiedRolls: 3 },
    { verifiedG: 2210.65 },
    { verifiedG: 2210.64 },
    { verifiedG: 181.425 },
    { maxVerifiedRollG: 0 },
    { maxVerifiedRollG: 200 },
    { verifiedRolls: 2, verifiedG: 480, maxVerifiedRollG: 230 },
    { verifiedRolls: 2, verifiedG: 480, maxVerifiedRollG: 480 },
    { verifiedRolls: 2, verifiedG: 0.01 },
    { pendingG: 666 },
  ])
    await save({ ...mixed, ...invalid }, 400)
  assert.equal((await read()).verifiedG, 210.65)
  const stored = await save(mixed)
  assert.deepEqual(stockOf(await read()), {
    verifiedRolls: 1,
    verifiedG: 210.65,
    pendingG: 2000,
    maxVerifiedRollG: 210.65,
  })
  const checked = await save({ ...stored, verifiedRolls: 2, verifiedG: 1210.65, maxVerifiedRollG: 1000 })
  const refill = await save(addPendingStock(checked, 4, 3210.65))
  assert.deepEqual(stockOf(await read()), {
    verifiedRolls: 2,
    verifiedG: 1210.65,
    pendingG: 2000,
    maxVerifiedRollG: 1000,
  })
  const full = setReceipt(refill, 'all')
  assert.equal(receiptMode(full), 'all')
  assert.equal('verifiedG' in full, false)
  assert.equal('maxVerifiedRollG' in full, false)
  const fullSaved = await save(full)
  assert.equal((await read()).maxVerifiedRollG, null)
  assert.equal((await read()).verifiedG, 3210.65)
  const pending = setReceipt(fullSaved, 'pending')
  await save({ ...pending, maxVerifiedRollG: 300 }, 400)
  assert.equal(receiptMode(addPendingStock(pending, 5, 4210.65)), 'pending')
  await save(pending)
  assert.equal((await read()).verifiedRolls, 0)
  assert.equal((await read()).maxVerifiedRollG, 0)
})

test('H3C keeps a conflicting TPU label visible but out of automatic and manual slot matches', async (t) => {
  const { ctx, set, save, printer } = await fixture(t)
  for (const [material, diameter] of [
    ['TPU75A', 1.75],
    ['TPU‑75A', 1.75],
    ['拓竹 TPU 75A', 1.75],
    ['TPU for AMS', 2.85],
    ['TPU95A HF', 2.85],
  ]) {
    printer.connected = false
    const data = source()
    Object.assign(data.rolls[2], { material, diameter })
    set(data)
    const item = ctx.assets().materials.find((m) => m.material === material)
    assert.equal(item.diameter, diameter)
    assert.equal(item.available, false)
    assert.equal(item.grams, 1000)
    const slot = diameter === 2.85 ? 8 : 1
    assert.equal((await save([{ slot, materialId: item.id }])).statusCode, 400)
    printer.connected = true
    printer.slots = [{ slot, material, diameter, hex: item.hex }]
    assert.deepEqual(ctx.assets().materials.find((m) => m.id === item.id).loaded, [])
  }
})
