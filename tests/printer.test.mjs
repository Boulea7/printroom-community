import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, readFileSync, chmodSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import Fastify from 'fastify'
import register, { projectPrinter } from '../server/printer.mjs'

const now = () => new Date().toISOString()
const live = () => ({
  model: 'H3C',
  connected: true,
  updatedAt: now(),
  state: 'printing',
  progress: 42,
  remainingMin: 12,
})
function fixture(t) {
  const app = Fastify()
  const dir = mkdtempSync(join(tmpdir(), 'printroom-printer-'))
  t.after(async () => {
    await app.close()
    rmSync(dir, { recursive: true })
  })
  return { app, dir, file: join(dir, 'snapshot.json') }
}

test('fresh telemetry is projected without contact, serial, task or raw device data', () => {
  const result = projectPrinter({
    ...live(),
    name: 'redacted',
    slots: [
      { slot: 8, grams: 22, material: 'TPU 75A', hex: 'aA1234FF', serial: 'redacted' },
      { slot: 1, materialId: 'mat-one', private: 'redacted' },
    ],
  })
  assert.equal(result.connected, true)
  assert.equal(result.progress, 42)
  assert.deepEqual(result.slots, [
    { slot: 1, materialId: 'mat-one' },
    { slot: 8, material: 'TPU 75A', hex: '#aa1234', grams: 22 },
  ])
  assert.ok(!JSON.stringify(result).includes('redacted'))
  for (const value of [
    null,
    {},
    { model: 'H2C' },
    { connected: false },
    { updatedAt: new Date(Date.now() - 100000).toISOString() },
    { updatedAt: new Date(Date.now() + 60000).toISOString() },
    { state: 'other' },
  ]) {
    const projection = projectPrinter(value && Object.keys(value).length ? { ...live(), ...value } : value)
    assert.equal(projection.connected, false)
    assert.equal(projection.progress, null)
    assert.equal(projection.state, 'offline')
  }
  assert.equal(projectPrinter({ ...live(), state: 'idle' }).progress, null)
  assert.equal(projectPrinter({ ...live(), progress: 101 }).progress, null)
  assert.deepEqual(projectPrinter({ ...live(), slots: [{ slot: 3 }, { slot: 3 }] }).slots, [])
})

test('local file snapshots, fail-closed permissions, handoff does not claim to print', async (t) => {
  const { app, dir, file } = fixture(t)
  const ctx = { dataDir: dir, config: { printerFile: file, haFile: '' } }
  await register(app, ctx)
  assert.equal(ctx.printer().connected, false)
  writeFileSync(file, JSON.stringify(live()), { mode: 0o600 })
  assert.equal((await app.inject('/api/printer')).json().state, 'printing')
  const model = join(dir, 'model.stl')
  writeFileSync(model, 'fixture')
  const job = { id: 'abc', modelId: 'def', format: 'stl', status: 'ready', settings: {} }
  await assert.rejects(ctx.dispatch(job, model), /忙碌/)
  writeFileSync(file, JSON.stringify({ ...live(), state: 'idle' }))
  await assert.rejects(ctx.dispatch({ ...job, status: 'queued' }, model), /待开打/)
  const result = await ctx.dispatch(job, model)
  assert.equal(result.dispatched, false)
  assert.equal(result.mode, 'handoff')
  const ticket = JSON.parse(readFileSync(join(dir, 'handoffs', result.handoffId + '.json')))
  assert.equal(ticket.modelPath, 'model.stl')
  assert.equal(ctx.printer().state, 'idle')
  chmodSync(file, 0o644)
  assert.equal(ctx.printer().connected, false)
  assert.equal((await app.inject({ method: 'POST', url: '/api/admin/printer/refresh' })).statusCode, 403)
})

test('HA reads only selected status, progress, time and tray sensors, fails offline on lost source', async (t) => {
  const { app, dir, file } = fixture(t)
  const token = randomUUID()
  let online = true
  const ha = createServer((req, res) => {
    const entity = req.url.split('/').at(-1)
    const attributes = {
      unit_of_measurement: 'h',
      color: '89ABCD',
      name: 'PLA Basic',
      remaining_weight_g: 110,
    }
    const state = {
      'sensor.state': 'running',
      'sensor.progress': '77',
      'sensor.time': '1.5',
      'sensor.slot': 'PLA Basic',
    }[entity]
    if (req.method !== 'GET' || req.headers.authorization !== 'Bearer ' + token || !state || !online) {
      res.writeHead(404)
      res.end()
      return
    }
    res.end(JSON.stringify({ entity_id: entity, last_reported: now(), state, attributes }))
  }).listen(0, '127.0.0.1')
  t.after(() => ha.close())
  await once(ha, 'listening')
  writeFileSync(
    file,
    JSON.stringify({
      url: 'http://127.0.0.1:' + ha.address().port,
      token,
      entities: {
        status: 'sensor.state',
        progress: 'sensor.progress',
        remaining: 'sensor.time',
        slots: ['sensor.slot'],
      },
    }),
    { mode: 0o600 },
  )
  const ctx = { dataDir: dir, config: { haFile: file, printerFile: '' } }
  app.addHook('preHandler', async (req) => {
    req.user = { role: 'admin' }
  })
  await register(app, ctx)
  const refresh = async () => (await app.inject({ method: 'POST', url: '/api/admin/printer/refresh' })).json()
  const result = await refresh()
  assert.equal(result.source, 'home-assistant')
  assert.equal(result.remainingMin, 90)
  assert.equal(result.progress, 77)
  assert.deepEqual(result.slots, [{ slot: 1, material: 'PLA Basic', hex: '#89abcd', grams: 110 }])
  online = false
  assert.equal((await refresh()).connected, false)
})

import { DatabaseSync } from 'node:sqlite'
import { createHash } from 'node:crypto'
import { mkdirSync, realpathSync } from 'node:fs'
import { buildProcess, loadTicket } from '../scripts/printer-studio.mjs'

test('Studio only accepts the latest active operator handoff of an enabled owner', async (t) => {
  const { app, dir } = fixture(t)
  const ctx = { dataDir: dir, config: { printerFile: '', haFile: '' } }
  await register(app, ctx)
  const db = new DatabaseSync(join(dir, 'printroom.sqlite'))
  t.after(() => db.close())
  db.exec(
    'CREATE TABLE jobs(id,model_id,status,rank,handoff_id,handoff_lock,user_id,printer_id); CREATE TABLE models(id,format,digest); CREATE TABLE users(id,disabled); INSERT INTO users VALUES(1,0)',
  )
  const modelId = randomUUID()
  mkdirSync(join(dir, 'models'))
  const path = join(dir, 'models', modelId + '.stl')
  writeFileSync(path, 'geometry')
  const job = { id: 'head', status: 'ready', modelId, format: 'stl', settings: {} }
  const { handoffId } = await ctx.dispatch(job, path)
  db.prepare("INSERT INTO jobs VALUES(?,?,?,?,?,0,1,'h3c')").run(job.id, modelId, job.status, 1, handoffId)
  db.prepare('INSERT INTO models VALUES(?,?,?)').run(
    modelId,
    'stl',
    createHash('sha256').update('geometry').digest('hex'),
  )
  assert.equal(loadTicket(dir).path, realpathSync(path))
  db.exec('UPDATE users SET disabled=1')
  assert.throws(() => loadTicket(dir))
  db.exec(
    "UPDATE users SET disabled=0; INSERT INTO jobs VALUES('old',NULL,'awaiting_clear',10,NULL,0,1,'h3c')",
  )
  assert.throws(() => loadTicket(dir))
  db.exec("UPDATE jobs SET status='completed' WHERE id='old'")
  writeFileSync(path, 'different')
  assert.throws(() => loadTicket(dir), /变动/)
})

test('H3C estimate transfers settings only for supported model and material', () => {
  const ticket = {
    printerId: 'h3c',
    printerModel: 'H3C',
    support: 'h3c',
    format: 'stl',
    settings: {
      copies: 1,
      nozzle: 0.4,
      layerHeight: 0.16,
      scale: 100,
      infill: 12,
      walls: 3,
      supports: true,
      materialIds: ['a'],
    },
    materials: [{ id: 'a', material: 'PLA Basic', diameter: 1.75 }],
  }
  const machine = { printer_model: 'Bambu Lab H3C', nozzle_diameter: ['0.4'] }
  const filament = { name: 'Bambu PLA Basic @BBL H3C', filament_type: ['PLA'], filament_diameter: ['1.75'] }
  assert.deepEqual(buildProcess(ticket, machine, {}, filament), {
    layer_height: '0.16',
    wall_loops: '3',
    sparse_infill_density: '12%',
    enable_support: '1',
  })
  assert.throws(() => buildProcess({ ...ticket, format: '3mf' }, machine, {}, filament))
  assert.throws(() => buildProcess(ticket, { ...machine, printer_model: 'Bambu Lab P3C' }, {}, filament))
  assert.throws(() => buildProcess(ticket, machine, {}, { ...filament, filament_type: ['TPU'] }))
})

test('manual device can report its own status but never accepts H3C telemetry, slots or presets', async (t) => {
  const { app, dir, file } = fixture(t)
  const other = { id: 'other', model: 'A1', brand: 'Bambu Lab', support: 'manual' }
  const ctx = { catalog: { active: other }, dataDir: dir, config: { printerFile: file, haFile: 'unused' } }
  await register(app, ctx)
  writeFileSync(file, JSON.stringify({ ...live(), slots: [{ slot: 8 }] }), { mode: 0o600 })
  const initial = (await app.inject('/api/printer')).json()
  assert.equal(initial.model, 'A1')
  assert.equal(initial.connected, false)
  assert.deepEqual(initial.slots, [])
  const state = { ...live(), model: 'A1', printerId: 'other', slots: [{ slot: 1 }] }
  writeFileSync(file, JSON.stringify(state))
  assert.equal(ctx.printer().state, 'printing')
  assert.deepEqual(ctx.printer().slots, [])
  const path = join(dir, 'model.stl')
  writeFileSync(path, 'geometry')
  const job = { id: 'head', modelId: 'id', format: 'stl', status: 'ready', printerId: 'other', settings: {} }
  await assert.rejects(ctx.dispatch(job, path), /忙碌/)
  writeFileSync(file, JSON.stringify({ ...state, state: 'idle' }))
  await assert.rejects(ctx.dispatch({ ...job, printerId: 'h3c' }, path), /不匹配/)
  const result = await ctx.dispatch(job, path)
  assert.equal(result.mode, 'manual')
  assert.equal(result.dispatched, false)
  const ticket = JSON.parse(readFileSync(join(dir, 'handoffs', result.handoffId + '.json')))
  assert.equal(ticket.printerId, 'other')
  assert.throws(() => buildProcess(ticket, {}, {}, {}), /不适用 H3C/)
  assert.throws(
    () => buildProcess({ ...ticket, printerId: 'h3c', printerModel: 'H3C' }, {}, {}, {}),
    /不适用 H3C/,
  )
})

test('display models never expose active handoff capabilities', async (t) => {
  const { app, dir } = fixture(t)
  const ctx = {
    catalog: { active: { id: 'other', model: 'Other', support: 'display' } },
    dataDir: dir,
    config: {},
  }
  await register(app, ctx)
  assert.deepEqual(ctx.printer().capabilities, [])
  assert.equal(ctx.printer().state, 'offline')
  await assert.rejects(ctx.dispatch({ status: 'ready' }, ''), /展示/)
})
