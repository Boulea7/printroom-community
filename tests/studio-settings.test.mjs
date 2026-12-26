import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { mkdirSync, mkdtempSync, writeFileSync, rmSync, statSync, readFileSync } from 'node:fs'
import Fastify from 'fastify'
import { strToU8, zipSync } from 'fflate'
import { registerStudio, saveStudioReceipt, wallRetryWarning } from '../server/studio-receipt.mjs'
import { inspect } from '../server/models.mjs'
import { verifySlice, sliceEstimate, checkDiagnostics } from '../scripts/printer-studio.mjs'
import { combinePlate } from '../scripts/studio-project.mjs'
import { studioPlan } from '../src/studio-settings.mjs'

function temporary(t) {
  const dir = mkdtempSync(join(tmpdir(), 'studio-check-'))
  t.after(() => rmSync(dir, { recursive: true }))
  return dir
}

function fixture(material = 'TPU 75A', nozzle = 0.4, format = 'obj') {
  return {
    printerId: 'h3c',
    printerModel: 'H3C',
    support: 'h3c',
    format,
    modelId: randomUUID(),
    jobId: randomUUID(),
    handoffId: randomUUID(),
    settings: {
      materialIds: ['A'],
      copies: 2,
      nozzle,
      scale: 120,
      layerHeight: nozzle / 2,
      walls: 3,
      supports: true,
      infill: 27,
      notes: 'private',
    },
    materials: [
      { id: 'A', material, brand: '拓竹', hex: '#3399aa', diameter: material === 'TPU 75A' ? 2.85 : 1.75 },
    ],
  }
}

test('requires one verified H3C profile, matching series, diameter, nozzle and layer height', () => {
  const {
    settings,
    materials: [spool],
  } = fixture()
  const plan = (s = {}, m = {}, f = 'stl') => studioPlan({ ...settings, ...s }, [{ ...spool, ...m }], f)
  assert.equal(plan().filament, 'Bambu TPU 75A(2.85mm) @BBL H3C')
  assert.equal(plan().type, 'TPU285')
  for (const bad of [
    plan({}, { id: 'B' }),
    plan({}, { diameter: 1.75 }),
    plan({}, { brand: 'Other' }),
    plan({}, { material: 'TPU 85A' }),
    plan({ nozzle: 0.2, layerHeight: 0.1 }),
    plan({ layerHeight: 0.3 }),
    plan({ copies: 0 }),
    plan({ materialIds: ['A', 'B'] }),
    plan({}, {}, 'step'),
  ])
    assert.ok(bad.reason)
})

function sample() {
  const ticket = fixture()
  const geometry = { triangles: 12, dimensions: [10, 10, 10] }
  const used = {
    printer_model: 'Bambu Lab H3C',
    printer_settings_id: 'Bambu Lab H3C 0.4 nozzle',
    curr_bed_type: 'Textured PEI Plate',
    print_settings_id: '0.20mm Standard @BBL H3C',
    nozzle_diameter: ['0.4'],
    nozzle_volume_type: ['TPU285'],
    extruder_nozzle_volume_type: ['TPU285'],
    extruder_nozzle_diameter: ['0.4'],
    filament_diameter_map: ['0.4'],
    filament_volume_map: ['4'],
    filament_extruder_variant: ['Direct Drive TPU285'],
    filament_settings_id: ['Bambu TPU 75A(2.85mm) @BBL H3C'],
    filament_type: ['TPU'],
    filament_ids: ['GFU06'],
    filament_diameter: ['2.85'],
    filament_colour: ['#3399AA'],
    layer_height: '0.2',
    initial_layer_print_height: '0.2',
    enable_support: '1',
    wall_loops: '3',
    sparse_infill_density: '27%',
  }
  const objects = [0, 20].map((x) => ({
    triangle_count: 12,
    bbox: { x, y: 0, z: 0, width: 12, depth: 12, height: 12 },
  }))
  const plate = { objects, filaments: [{ filament_id: 'GFU06', total_used_g: 3 }], total_predication: 315 }
  return { ticket, geometry, used, report: { return_code: 0, layer_height: 0.2, sliced_plates: [plate] } }
}

test('rejects silent fallback, lost copies and geometry cut below the bed', () => {
  const { ticket, geometry, used, report } = sample()
  const check = (changes = {}, other = report) =>
    verifySlice(ticket, other, { ...used, ...changes }, geometry)
  assert.deepEqual(check().dimensions, [12, 12, 12])
  for (const bad of [
    { filament_volume_map: ['0'] },
    { filament_extruder_variant: ['Direct Drive Standard'] },
    { nozzle_volume_type: ['Standard'] },
    { filament_diameter: ['1.75'] },
    { filament_colour: ['#222222'] },
    { nozzle_diameter: ['0.6'] },
    { layer_height: '0.18' },
    { enable_support: '0' },
    { wall_loops: '1' },
    { sparse_infill_density: '17%' },
    { curr_bed_type: 'Cool Plate' },
  ])
    assert.throws(() => check(bad))
  const plate = report.sliced_plates[0]
  assert.throws(() => check({}, { ...report, sliced_plates: [plate, plate] }))
  for (const bad of [{ z: -1 }, { width: 10 }]) {
    const changed = structuredClone(report)
    Object.assign(changed.sliced_plates[0].objects[0].bbox, bad)
    assert.throws(() => check({}, changed))
  }
  plate.objects.pop()
  assert.throws(() => check())
})

test('prepared STL must contain each expected placement exactly once', (t) => {
  const dir = temporary(t)
  const original = Buffer.alloc(134)
  original.writeUInt32LE(1, 80)
  original.writeFloatLE(1, 108)
  original.writeFloatLE(1, 124)
  original.writeFloatLE(1, 128)
  const second = Buffer.from(original)
  for (const position of [96, 108, 120]) second.writeFloatLE(original.readFloatLE(position) + 10, position)
  const expected = [0, 10].map((x) => ({
    triangle_count: 1,
    bbox: { x, y: 0, z: 0, width: 1, depth: 1, height: 1 },
  }))
  writeFileSync(join(dir, 'first.stl'), original)
  assert.throws(() => combinePlate(dir, expected))
  writeFileSync(join(dir, 'second.stl'), original)
  assert.throws(() => combinePlate(dir, expected))
  writeFileSync(join(dir, 'second.stl'), second)
  const mesh = combinePlate(dir, expected)
  assert.equal(mesh.readUInt32LE(80), 2)
  assert.equal(mesh.length, 184)
})

test('receipt profile is bounded, versioned and rechecked against live stock before adoption', async (t) => {
  const dataDir = temporary(t)
  const app = Fastify()
  const db = new DatabaseSync(':memory:')
  t.after(async () => {
    await app.close()
    db.close()
  })
  db.exec(`CREATE TABLE jobs(id,model_id,status,rank,handoff_id,handoff_lock,user_id,printer_id,duration,estimated,settings,updated_at);
 CREATE TABLE models(id,format,digest);CREATE TABLE users(id,disabled);INSERT INTO users VALUES(1,0)`)
  const { ticket, report, used, geometry } = sample()
  const { modelId, jobId, handoffId, format, settings } = ticket
  const current = structuredClone(ticket.materials)
  registerStudio(app, { db, dataDir, assets: () => ({ materials: current }) }, true)
  app.addHook('preHandler', async (req) => {
    req.user = { role: 'admin', id: 1 }
  })
  const file = 'test geometry identity'
  const digest = createHash('sha256').update(file).digest('hex')
  db.prepare("INSERT INTO jobs VALUES(?,?,'ready',1,?,0,1,'h3c',120,1,?,NULL)").run(
    jobId,
    modelId,
    handoffId,
    JSON.stringify(settings),
  )
  db.prepare('INSERT INTO models VALUES(?,?,?)').run(modelId, format, digest)
  mkdirSync(join(dataDir, 'models'))
  writeFileSync(join(dataDir, 'models', modelId + '.obj'), file)
  const applied = verifySlice(ticket, report, used, geometry)
  const output = { applied, seconds: 315, durationMin: 6, grams: 3, warning: '', dispatched: false }
  const save = (changes) => saveStudioReceipt(db, ticket, digest, { ...output, ...changes })
  assert.throws(() => save({ applied: { ...applied, notes: 'private' } }))
  assert.throws(() => save({ applied: { ...applied, type: 'Standard' } }))
  assert.throws(() => save({ applied: { ...applied, retriedWith: 'arachne' } }))
  assert.throws(() => save({ warning: wallRetryWarning(true) }))
  assert.throws(() =>
    save({ applied: { ...applied, retriedWith: 'arachne' }, warning: wallRetryWarning(true) }),
  )
  const old = save()
  const latest = save()
  const url = '/api/admin/studio/' + jobId
  const response = await app.inject(url)
  assert.deepEqual(response.json().receipt.applied, applied)
  assert.ok(!response.body.includes('private'))
  const adopt = (version) =>
    app.inject({ method: 'POST', url, payload: { handoffId, version, confirmed: true } })
  assert.equal((await adopt(old)).statusCode, 409)
  current[0].diameter = 1.75
  assert.equal((await adopt(latest)).statusCode, 409)
  current[0].diameter = 2.85
  assert.equal((await adopt(latest)).statusCode, 200)
  assert.deepEqual(
    { ...db.prepare('SELECT status,duration FROM jobs').get() },
    { status: 'ready', duration: 6 },
  )
})

function cube(format) {
  const vertices = [
    [0, 0, 0],
    [10, 0, 0],
    [10, 10, 0],
    [0, 10, 0],
    [0, 0, 10],
    [10, 0, 10],
    [10, 10, 10],
    [0, 10, 10],
  ]
  const triangles = [
    [0, 3, 2, 1],
    [4, 5, 6, 7],
    [0, 1, 5, 4],
    [1, 2, 6, 5],
    [2, 3, 7, 6],
    [3, 0, 4, 7],
  ].flatMap(([a, b, c, d]) => [
    [a, b, c],
    [a, c, d],
  ])
  if (format === 'obj')
    return (
      [
        ...vertices.map((v) => 'v ' + v.join(' ')),
        ...triangles.map((t) => 'f ' + t.map((n) => n + 1).join(' ')),
      ].join('\n') + '\n'
    )
  return zipSync({
    '3D/3dmodel.model': strToU8(
      '<model unit="millimeter"><resources><object id="1"><mesh><vertices>' +
        vertices.map(([x, y, z]) => `<vertex x="${x}" y="${y}" z="${z}"/>`).join('') +
        '</vertices><triangles>' +
        triangles.map(([a, b, c]) => `<triangle v1="${a}" v2="${b}" v3="${c}"/>`).join('') +
        '</triangles></mesh></object></resources><build><item objectid="1"/></build></model>',
    ),
  })
}

test(
  'optional offline Studio round-trip for 19 nozzle/material combinations, OBJ and 3MF',
  { skip: !process.env.PRINTROOM_TEST_H3C_APP },
  async (t) => {
    const dir = temporary(t)
    const prior = process.env.PRINTROOM_STUDIO_APP
    process.env.PRINTROOM_STUDIO_APP = process.env.PRINTROOM_TEST_H3C_APP
    t.after(() => {
      if (prior) process.env.PRINTROOM_STUDIO_APP = prior
      else delete process.env.PRINTROOM_STUDIO_APP
    })
    for (const format of ['obj', '3mf']) writeFileSync(join(dir, 'cube.' + format), cube(format))
    let total = 0
    for (const nozzle of [0.2, 0.4, 0.6, 0.8])
      for (const material of ['PLA Basic', 'PLA Palette', 'PLA Matte', 'PETG HF', 'TPU 75A']) {
        if (material === 'TPU 75A' && nozzle === 0.2) continue
        const format = total % 2 ? 'obj' : '3mf'
        const ticket = fixture(material, nozzle, format)
        if (material === 'PLA Basic') ticket.settings.infill = 100
        const result = await sliceEstimate(ticket, join(dir, 'cube.' + format), undefined, true)
        assert.equal(result.dispatched, false)
        assert.equal(result.applied.material, material)
        assert.equal(result.applied.nozzle, nozzle)
        assert.deepEqual(result.applied.dimensions, [12, 12, 12])
        assert.equal(result.applied.copies, 2)
        assert.equal((await inspect('stl', result.mesh)).triangles, 24)
        total++
      }
    assert.equal(total, 19)
  },
)

test(
  'optional prepare CLI writes one private geometric plate, never overwrites or updates duration',
  { skip: !process.env.PRINTROOM_TEST_H3C_APP },
  async (t) => {
    const dir = temporary(t)
    const ticket = fixture('PLA Palette', 0.4, '3mf')
    const { modelId, jobId, handoffId, format, settings } = ticket
    const db = new DatabaseSync(join(dir, 'printroom.sqlite'))
    t.after(() => db.close())
    db.exec(`CREATE TABLE jobs(id,model_id,status,rank,handoff_id,handoff_lock,user_id,printer_id,duration,estimated,settings,updated_at);
 CREATE TABLE models(id,format,digest);CREATE TABLE users(id,disabled);INSERT INTO users VALUES(1,0)`)
    const source = cube(format)
    const digest = createHash('sha256').update(source).digest('hex')
    db.prepare("INSERT INTO jobs VALUES(?,?,'ready',1,?,0,1,'h3c',120,1,?,NULL)").run(
      jobId,
      modelId,
      handoffId,
      JSON.stringify(settings),
    )
    db.prepare('INSERT INTO models VALUES(?,?,?)').run(modelId, format, digest)
    mkdirSync(join(dir, 'models'))
    mkdirSync(join(dir, 'handoffs'))
    writeFileSync(join(dir, 'models', modelId + '.3mf'), source)
    writeFileSync(join(dir, 'handoffs', handoffId + '.json'), JSON.stringify(ticket))
    const run = () =>
      spawnSync(process.execPath, ['scripts/printer-studio.mjs', 'prepare', handoffId], {
        encoding: 'utf8',
        timeout: 200000,
        env: {
          HOME: process.env.HOME,
          PATH: '/usr/bin:/bin',
          PRINTROOM_DATA: dir,
          PRINTROOM_STUDIO_APP: process.env.PRINTROOM_TEST_H3C_APP,
        },
      })
    const target = join(dir, 'handoffs', handoffId + '.stl')
    const child = run()
    assert.equal(child.status, 0, child.stderr)
    const mesh = readFileSync(target)
    assert.equal(statSync(target).mode & 0o777, 0o600)
    assert.equal((await inspect('stl', mesh)).triangles, 24)
    assert.match(run().stderr, /未覆盖/)
    assert.deepEqual(readFileSync(target), mesh)
    assert.deepEqual(
      { ...db.prepare('SELECT status,duration FROM jobs').get() },
      { status: 'ready', duration: 120 },
    )
  },
)

test('only the known Classic clipping error permits one Arachne retry, with no other settings changes', () => {
  const clip =
    '[error]   [FillFloatingConcentric.cpp:487 detect_floating_line] ZFiller: encounter idx from clip: 36'
  const tCode = '[error]   [GCodeProcessor.cpp:6045 process_T] Invalid T command (T65535).'
  const used = {
    wall_generator: 'classic',
    detect_floating_vertical_shell: '1',
    detect_narrow_internal_solid_infill: '1',
    detect_overhang_wall: '1',
    ensure_vertical_shell_thickness: 'enabled',
    wall_loops: '2',
  }
  const attempt = (message, changes = {}, retry, material = 'PLA Basic', nozzle = 0.4, plate = {}) =>
    checkDiagnostics(message, plate, { ...used, ...changes }, { material }, nozzle, retry)
  assert.equal(attempt(tCode), false)
  assert.equal(attempt([clip, clip, tCode].join('\n')), true)
  assert.equal(attempt(clip, {}, undefined, 'PLA Basic', 0.6), true)
  assert.throws(() => attempt(clip, {}, undefined, 'TPU 75A'))
  assert.throws(() => attempt(clip, {}, undefined, 'PLA Basic', 0.8))
  assert.throws(() => attempt(clip, {}, undefined, 'PLA Basic', 0.4, { warning_message: 'warning' }))
  assert.throws(() => attempt(clip, { detect_floating_vertical_shell: '0' }))
  for (const diagnostic of ['[error] other', '[fatal] other', '[warning] other', 'conflict detected']) {
    assert.throws(() => attempt(diagnostic + '\n' + clip))
    assert.throws(() => attempt(diagnostic + ' ' + clip))
  }
  const retry = { used }
  const next = { wall_generator: 'arachne' }
  assert.equal(attempt(tCode, next, retry), false)
  assert.throws(() => attempt(clip, next, retry))
  assert.throws(() => attempt(tCode, {}, retry))
  assert.throws(() => attempt(tCode, { ...next, wall_loops: '3' }, retry))
  assert.throws(() => attempt(tCode, { ...next, detect_overhang_wall: '0' }, retry))
})

test(
  'optional Studio workshop plates retain their original tickets and persist the Arachne warning',
  { skip: !process.env.PRINTROOM_TEST_H3C_APP },
  async (t) => {
    const prior = process.env.PRINTROOM_STUDIO_APP
    process.env.PRINTROOM_STUDIO_APP = process.env.PRINTROOM_TEST_H3C_APP
    t.after(() => {
      if (prior) process.env.PRINTROOM_STUDIO_APP = prior
      else delete process.env.PRINTROOM_STUDIO_APP
    })
    for (const name of ['bin', 'cards', 'dock']) {
      const ticket = fixture('PLA Basic', 0.4, 'stl')
      Object.assign(ticket.settings, { copies: 1, scale: 100, walls: 2, supports: false, infill: 15 })
      ticket.materials[0].hex = '#FFFFFF'
      const original = structuredClone(ticket)
      const path = join('public', 'workshop', name + '.stl')
      const digest = createHash('sha256').update(readFileSync(path)).digest('hex')
      const result = await sliceEstimate(ticket, path, digest)
      assert.deepEqual(ticket, original)
      assert.equal(result.dispatched, false)
      // Newer Studio releases may succeed without the fallback.
      if (result.applied.retriedWith) {
        assert.equal(result.applied.retriedWith, 'arachne')
        assert.match(result.warning, /Classic.*Arachne/)
        const app = Fastify()
        const db = new DatabaseSync(':memory:')
        t.after(async () => {
          await app.close()
          db.close()
        })
        db.exec(`CREATE TABLE jobs(id,model_id,status,rank,handoff_id,handoff_lock,user_id,printer_id,duration,estimated,settings,updated_at);
 CREATE TABLE models(id,format,digest);CREATE TABLE users(id,disabled);INSERT INTO users VALUES(1,0)`)
        const { modelId, jobId, handoffId, format, settings } = ticket
        db.prepare("INSERT INTO jobs VALUES(?,?,'ready',1,?,0,1,'h3c',120,1,?,NULL)").run(
          jobId,
          modelId,
          handoffId,
          JSON.stringify(settings),
        )
        db.prepare('INSERT INTO models VALUES(?,?,?)').run(modelId, format, digest)
        registerStudio(app, { db }, true)
        app.addHook('preHandler', async (req) => {
          req.user = { role: 'admin', id: 1 }
        })
        assert.throws(() => saveStudioReceipt(db, ticket, digest, { ...result, warning: '' }))
        saveStudioReceipt(db, ticket, digest, result)
        const { receipt } = (await app.inject('/api/admin/studio/' + jobId)).json()
        assert.equal(receipt.warning, result.warning)
        assert.equal(receipt.applied.retriedWith, 'arachne')
        assert.equal(receipt.acceptedAt, null)
      }
      t.diagnostic(
        JSON.stringify({ name, seconds: result.seconds, grams: result.grams, warning: result.warning }),
      )
    }
  },
)
