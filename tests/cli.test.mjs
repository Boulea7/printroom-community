import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mkdtemp, writeFile, readFile, readdir, stat, rm } from 'node:fs/promises'
import Fastify from 'fastify'
import cookie from '@fastify/cookie'
import rateLimit from '@fastify/rate-limit'
import multipart from '@fastify/multipart'
import auth from '../server/auth.mjs'
import models from '../server/models.mjs'
import workshop from '../server/workshop.mjs'
import jobs from '../server/jobs.mjs'
import metrics from '../server/metrics.mjs'
import { filaments, filamentTiers } from '../src/filaments.mjs'
import { parseCatalog } from '../server/catalog.mjs'
import { inventory, normalize, reviewJob, workshop as searchWorkshop } from '../cli/client.mjs'
import cliPackage from '../cli/package.json' with { type: 'json' }

const cli = fileURLToPath(new URL('../cli/printroom.mjs', import.meta.url))

test('CLI requires a bare HTTPS origin except on loopback', () => {
  assert.equal(normalize('https://example.org/'), 'https://example.org')
  assert.equal(normalize('http://127.0.0.1:8080'), 'http://127.0.0.1:8080')
  for (const site of ['http://example.org', 'https://example.org/path', 'https://example.org?user=name'])
    assert.throws(() => normalize(site))
})

test('CLI signs in, projects status, uploads, previews, submits, cancels and logs out', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'printroom-cli-'))
  const app = Fastify({ logger: false })
  const db = new DatabaseSync(':memory:')
  t.after(async () => {
    await app.close()
    db.close()
    await rm(dir, { recursive: true })
  })
  const pass = randomBytes(32).toString('hex')
  const ctx = {
    db,
    dataDir: dir,
    config: { adminUser: 'Fixture', adminPassword: pass },
    printer: () => ({ model: 'Tiny', connected: false, state: 'offline', slots: [] }),
    assets: () => ({
      connected: true,
      materials: [{ id: 'fixture', available: true, grams: 800, diameter: 1.75 }],
      manualSlots: [],
    }),
    notify() {},
  }
  await app.register(cookie)
  await app.register(rateLimit, { max: 150 })
  await app.register(multipart)
  await auth(app, ctx)
  await models(app, ctx)
  await workshop(app, ctx)
  ctx.catalog = parseCatalog({
    activeId: 'tiny',
    models: [
      'h3c',
      {
        id: 'tiny',
        brand: 'Fixture',
        model: 'Tiny',
        volume: [4, 5, 6],
        nozzles: [0.6],
        slotDiameters: [1.75],
      },
    ],
  })
  let legacy = false
  app.get('/api/catalog', async (_request, reply) =>
    legacy ? reply.code(404).send({ error: 'unknown' }) : ctx.catalog,
  )
  let seenJob
  app.addHook('onResponse', async (req) => {
    if (req.url === '/api/jobs' && req.method === 'GET') seenJob?.()
  })
  let includePrivate = false
  app.addHook('preSerialization', async (req, _reply, payload) => {
    if (includePrivate && req.url === '/api/jobs' && req.method === 'GET')
      payload.jobs.push({
        own: false,
        id: 'not-own',
        title: 'private-label',
        settings: { notes: 'private-comment' },
        status: 'queued',
        actions: ['cancel'],
      })
    return payload
  })
  await jobs(app, ctx)
  await metrics(app, ctx)
  app.get('/api/filaments', async () => ({ filaments, filamentTiers }))
  app.get('/api/printer', async () => ctx.printer())
  app.get('/api/assets', async () => ctx.assets())
  const notices = []
  app.get('/api/notifications', async () => ({ notifications: notices }))
  app.post('/api/notifications/read', async ({ body }) => {
    for (const n of notices) if (body.id === undefined || n.id === body.id) n.read = true
    return { ok: true }
  })
  const messages = []
  app.get('/api/chat', async () => ({ providers: ['local', 'codex'], codexMode: 'cli' }))
  app.post('/api/chat', async ({ body }) => {
    messages.push(body)
    return {
      provider: body.message === '私有费率' ? 'local' : (body.provider ?? 'local'),
      reply: body.message,
      ...(body.message === '模型调整' ? { model: { id: 'child' }, settings: { scale: 100, copies: 2 } } : {}),
    }
  })
  const site = await app.listen({ port: 0, host: '127.0.0.1' })
  function run(args, fail = false, input = '') {
    return new Promise((resolve, reject) => {
      const p = spawn(process.execPath, [cli, ...args, '--json'], {
        cwd: dir,
        env: {
          HOME: dir,
          USERPROFILE: dir,
          XDG_CONFIG_HOME: dir,
          PATH: process.env.PATH,
        },
      })
      let out = '',
        err = ''
      p.stdout.on('data', (x) => (out += x))
      p.stderr.on('data', (x) => (err += x))
      p.stdin.end(input)
      p.on('error', reject)
      p.on('close', (code) => {
        try {
          assert.ok(!out.includes(pass) && !err.includes(pass))
          assert.equal(code, fail ? 1 : 0, 'Unexpected exit for ' + args[0] + ' ' + err.slice(0, 150))
          if (!fail && args.includes('--interactive'))
            resolve(
              out
                .trim()
                .split('\n')
                .map((line) => JSON.parse(line)),
            )
          else resolve(JSON.parse(fail ? err : out))
        } catch (e) {
          reject(e)
        }
      })
    })
  }
  assert.equal((await run(['--version'])).version, cliPackage.version)
  const login = await run(['login', 'Fixture', '--site', site, '--password-stdin'], false, pass + '\n')
  assert.deepEqual(login, { site, username: 'Fixture', role: 'admin' })
  const config = join(dir, 'printroom')
  const session = (await readdir(config)).find((n) => n.endsWith('.json'))
  assert.ok(session)
  if (process.platform !== 'win32') assert.equal((await stat(join(config, session))).mode & 0o777, 0o600)
  assert.equal((await run(['whoami'])).username, 'Fixture')
  await run(['status', '--site', 'https://example.org'], true)
  assert.equal((await run(['status'])).connected, false)
  assert.deepEqual((await run(['slots'])).slots, [])
  assert.equal((await run(['assets', 'fixture', '--grams', '350'])).materials[0].singleRollEnough, false)
  await run(['assets', '--grams', '0'], true)
  const catalogEntry = (
    await run(['workshop', '随手盘', '--source', 'local', '--max-edge', '128'])
  ).items.find((i) => i.id === 'duo')
  assert.equal(catalogEntry.importable, true)
  assert.equal(catalogEntry.preview, site + '/#workshop?id=duo')
  assert.equal(
    (await run(['workshop', '随手盘', '--max-edge', '127'])).items.some((i) => i.id === 'duo'),
    false,
  )
  await run(['workshop', '--source', 'unknown'], true)
  await run(['workshop', '--max-edge', '0'], true)
  const reference = (await run(['workshop', '--source', 'makerworld'])).items[0]
  assert.equal(reference.importable, false)
  await run(['import', reference.id, '--confirm'], true)
  await run(['import', 'missing', '--confirm'], true)
  assert.equal((await run(['import', 'duo'])).imported, false)
  assert.equal((await run(['models'])).models.length, 0)
  const imported = await run(['import', 'duo', '--confirm'])
  assert.equal(imported.imported, true)
  assert.equal(imported.submitted, false)
  assert.deepEqual(imported.model.dimensions, catalogEntry.dimensions)
  assert.equal(imported.nextModelId, imported.model.id)
  assert.equal((await run(['import', 'duo', '--confirm'])).model.id, imported.model.id)
  assert.equal((await run(['models', '128x76x19'])).models.length, 1)
  assert.equal((await run(['models', '随手盘'])).models[0].id, imported.model.id)
  assert.equal((await run(['models', 'duo'])).models[0].origin, 'local')
  assert.equal((await run(['queue', '--mine'])).jobs.length, 0)
  assert.equal((await run(['filaments'])).filaments.length, filaments.length)
  const ref = await run(['filaments', 'Pla-BASIC'])
  assert.equal(ref.referenceOnly, true)
  assert.deepEqual(
    ref.filaments.map((f) => f.id),
    ['pla-basic'],
  )
  assert.deepEqual(
    (await run(['filaments', 'TPU 七五 A'])).filaments.map((f) => f.id),
    ['tpu-75a'],
  )
  assert.equal(
    (await run(['filaments', '1.75 mm'])).filaments.length,
    filaments.filter((f) => f.diameter === 1.75).length,
  )
  assert.equal((await run(['filaments', 'none-not-here'])).filaments.length, 0)
  assert.deepEqual((await run(['notifications'])).notifications, [])
  notices.push({ id: 3, read: false }, { id: 2, read: false }, { id: 1, read: true })
  await run(['notifications', '--read-id', '0'], true)
  await run(['notifications', '--read-id', '2', '--unread'], true)
  await run(['notifications', '--read-id', '123'], true)
  assert.equal((await run(['notifications', '--read-id', '2'])).id, 2)
  assert.deepEqual((await run(['notifications', '--unread'])).notifications, [{ id: 3, read: false }])
  await run(['notifications', '--read'])
  assert.equal((await run(['notifications', '--unread'])).notifications.length, 0)
  const obj = 'v 0 0 0\nv 0 2 0\nv 2 0 0\nv 0 0 2\nf 1 2 3\nf 1 3 4\nf 1 4 2\nf 2 4 3\n'
  await writeFile(join(dir, 'part.obj'), obj)
  await writeFile(join(dir, 'part.gcode.3mf'), obj)
  await run(['upload', 'part.gcode.3mf'], true)
  const { model } = await run(['upload', 'part.obj'])
  assert.equal(model.triangles, 4)
  await run(['download', model.id, '--out', 'copy.obj'])
  await run(['download', model.id, '--out', 'copy.obj'], true)
  assert.equal(await readFile(join(dir, 'copy.obj'), 'utf8'), obj)
  const options = [
    model.id,
    '--title',
    '定位件',
    '--materials',
    'fixture',
    '--private',
    '--supports',
    '--copies',
    '2',
  ]
  await run(['preview', ...options, '--nozzle', '0.2'], true)
  assert.equal((await run(['catalog'])).active.id, 'tiny')
  legacy = true
  assert.match((await run(['submit', ...options], true)).error, /升级/)
  legacy = false
  await run(['preview', ...options, '--nozzle', '0.4'], true)
  await run(['preview', ...options, '--scale', '400'], true)
  await run(['submit', ...options, '--printer', 'h3c'], true)
  const draft = await run(['preview', ...options])
  assert.equal(draft.submitted, false)
  assert.equal(draft.active.id, 'tiny')
  assert.equal(draft.job.settings.nozzle, 0.6)
  assert.equal(draft.job.settings.scale, 100)
  assert.equal(draft.durationSource, 'geometry')
  assert.match(draft.visibility, /私密/)
  assert.equal(draft.stock[0].pendingG, 800)
  assert.match(draft.warnings.join(' '), /待验收.*未连接/)
  assert.deepEqual(draft.dimensionsMm, model.dimensions)
  const defaultPreview = await run([
    'preview',
    model.id,
    '--title',
    '测试',
    '--materials',
    'fixture',
    '--scale',
    '150',
  ])
  assert.equal(defaultPreview.job.private, false)
  assert.match(defaultPreview.visibility, /公开/)
  assert.deepEqual(defaultPreview.dimensionsMm, [3, 3, 3])
  assert.ok(draft.durationMin > 0)
  assert.equal((await run(['queue'])).jobs.length, 0)
  const offline = await run(['wait'])
  assert.equal(offline.connected, false)
  assert.equal(offline.state, 'offline')
  assert.equal(offline.available, false)
  assert.equal(offline.startPendingConfirmation, true)
  assert.equal(offline.waitMin, 0)
  assert.equal(offline.waitBasis, 'queue-workload')
  const submit = ['submit', ...options, '--printer', 'tiny', '--request-id', 'fixture-request']
  const { job } = await run(submit)
  assert.equal((await run(submit)).job.id, job.id)
  assert.equal(job.printerId, 'tiny')
  assert.equal(job.private, true)
  assert.equal(job.settings.copies, 2)
  assert.equal((await run(['queue', '--mine'])).jobs.length, 1)
  assert.equal((await run(['wait'])).own[0].id, job.id)
  assert.equal((await run(['chat', '材料', '--model', model.id])).reply, '材料')
  const turns = await run(
    ['chat', '--interactive', '--model', model.id],
    false,
    '模型调整\n改为蓝色\n/new\n换个方案\n/exit\n不应发送\n',
  )
  assert.equal(turns.length, 3)
  assert.equal(turns[0].currentModelId, 'child')
  assert.equal(messages.at(-3).modelId, model.id)
  assert.equal(messages.at(-2).modelId, 'child')
  assert.equal(messages.at(-2).settings.copies, 2)
  assert.deepEqual(
    messages.at(-2).history.map((h) => h.role),
    ['user', 'assistant'],
  )
  assert.deepEqual(messages.at(-1).history, [])
  assert.equal(messages.at(-1).modelId, undefined)
  assert.equal(messages.at(-1).settings, undefined)
  await run(['chat', '--interactive', '--provider', 'codex'], false, '私有费率\n新方案\n')
  assert.deepEqual(messages.at(-1).history, [])
  assert.equal(messages.at(-1).codexMode, 'cli')
  const sent = messages.length
  await run(['chat', '不应发送', '--provider', 'codex', '--codex-mode', 'api'], true)
  await run(['chat', '不应发送', '--provider', 'local', '--codex-mode', 'cli'], true)
  assert.equal(messages.length, sent)
  await run(['chat', '--interactive', '--provider', 'unknown'], true)
  await run(['job', job.id, '--watch', '0'], true)
  const idle = await run(['job', job.id, '--watch', '1'])
  assert.equal(idle.timedOut, true)
  assert.equal(idle.changed, false)
  includePrivate = true
  const external = (await run(['queue'])).jobs.find((j) => !j.own)
  assert.deepEqual(external, { own: false, status: 'queued' })
  await run(['job', 'not-own'], true)
  assert.match((await run(['cancel', 'not-own'], true)).error, /本人/)
  includePrivate = false
  const firstPoll = new Promise((resolve) => {
    seenJob = resolve
  })
  // The mutating CLI runs in another process. Keep the one-second idle test above,
  // but allow for process startup and one full polling interval here.
  const pending = run(['job', job.id, '--watch', '30'])
  await Promise.race([firstPoll, pending])
  seenJob = undefined
  assert.equal((await run(['cancel', job.id])).job.status, 'cancelled')
  const terminal = await pending
  assert.equal(terminal.job.status, 'cancelled')
  assert.equal(terminal.changed, true)
  const { job: paused } = await run(['submit', ...options])
  db.prepare("UPDATE jobs SET status='held', hold_reason=? WHERE id=?").run('材料待确认', paused.id)
  const held = await run(['wait'])
  assert.equal(held.own.length, 0)
  assert.equal(held.held[0].holdReason, '材料待确认')
  assert.equal((await run(['job', paused.id])).job.position, null)
  db.prepare("UPDATE jobs SET status='completed',delivery_status='awaiting_pickup' WHERE id=?").run(paused.id)
  assert.equal((await run(['wait'])).deliveries[0].deliveryStatus, 'awaiting_pickup')
  assert.equal((await run(['job', paused.id])).job.deliveryStatus, 'awaiting_pickup')
  const rates = { version: 1, materialPerKg: 50, shareEstimate: false }
  const entry = {
    grams: 10,
    wasteG: 0,
    energyKwh: null,
    note: 'sensitive note',
    rates,
    cost: { total: 0.5, missing: ['labor'] },
  }
  db.prepare('INSERT INTO metric_rates(version,data,actor) VALUES (1,?,1)').run(JSON.stringify(rates))
  for (const kind of ['estimate', 'actual'])
    db.prepare('INSERT INTO metric_entries(job,kind,version,data,actor) VALUES (?,?,1,?,1)').run(
      paused.id,
      kind,
      JSON.stringify(entry),
    )
  const stats = await run(['metrics', paused.id, '--rates'])
  assert.equal(stats.rates.materialPerKg, 50)
  assert.equal(stats.job.actual.total, 0.5)
  assert.equal(stats.job.actual.partial, true)
  assert.equal(stats.job.actual.wasteG, 0)
  assert.equal(stats.job.actual.energyKwh, null)
  assert.ok(!JSON.stringify(stats).includes('sensitive note'))
  assert.ok(!('title' in stats.job))
  const own = await run(['metrics'])
  assert.equal(own.jobs.length, 2)
  assert.ok(!('rates' in own))
  assert.equal(own.jobs.find((j) => j.id === job.id).actual, null)
  await run(['metrics', 'unknown'], true)
  db.prepare("UPDATE users SET role='member' WHERE username='Fixture'").run()
  const member = await run(['metrics', paused.id])
  assert.ok(!('actual' in member.job))
  assert.equal(member.job.estimate, null)
  await run(['metrics', '--rates'], true)
  await run(['logout'])
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM sessions').get().n, 0)
  assert.equal((await readdir(config)).includes(session), false)
  await run(['status'], true)
  for (const name of ['codex', 'claude']) assert.ok((await run(['skill', 'install', name])).installed)
})

test('agent lookup separates verified single rolls from pending weight, manual slots and telemetry', () => {
  const base = {
    brand: 'Fixture',
    material: 'PLA Basic',
    color: '白色',
    diameter: 1.75,
    grams: 1000,
    rolls: 2,
    available: true,
  }
  const stock = {
    connected: true,
    tools: [{ name: '水口钳', category: '工具', count: 1, verified: false, privateNote: 'omit' }],
    manualSlots: [{ slot: 1, materialId: 'mixed', privateNote: 'omit' }],
    liveSlots: [{ slot: 2, materialId: 'mixed', reportedG: 0, privateNote: 'omit' }],
    materials: [
      {
        ...base,
        id: 'mixed',
        verifiedG: 400,
        pendingG: 600,
        verifiedRolls: 1,
        maxVerifiedRollG: 400,
        pack: '混合包装',
        privateNote: 'omit',
      },
      { ...base, id: 'split', verified: true, maxVerifiedRollG: 500 },
      { ...base, id: 'unknown', verified: true },
      { ...base, id: 'pending', verified: false },
      { ...base, id: 'full', verified: true, rolls: 1 },
      { ...base, id: 'other', color: '黑色' },
    ],
  }
  const result = inventory(stock, { query: 'ＰＬＡ 白 1.75', grams: 501 })
  assert.equal(result.total, 5)
  assert.deepEqual(
    result.materials.map((m) => m.singleRollEnough),
    [false, false, null, false, true],
  )
  assert.deepEqual(result.liveSlots, [{ slot: 2, materialId: 'mixed', reportedG: 0 }])
  assert.equal(result.manualSlots[0].slot, 1)
  assert.equal(result.tools.length, 0)
  assert.doesNotMatch(JSON.stringify(inventory(stock)), /omit/)
  assert.equal(inventory(stock, { query: '水口钳' }).tools.length, 1)
  assert.equal(inventory(stock, { query: 'mixed', grams: 400 }).materials[0].singleRollEnough, true)
  assert.equal(inventory(stock, { query: 'unknown', grams: 1001 }).materials[0].singleRollEnough, false)
  assert.throws(() => inventory(stock, { grams: 0 }), /克数/)
  const check = reviewJob(
    { private: false, settings: { scale: 120 } },
    { dimensions: [1, 2, 3] },
    [stock.materials[0]],
    { connected: false },
  )
  assert.deepEqual(check.dimensionsMm, [1.2, 2.4, 3.6])
  assert.match(check.visibility, /公开/)
  assert.match(check.warnings.join(' '), /600 g 待验收.*装盘.*未连接/)
})

test('workshop query is scoped to the current site, with a useful legacy server error', async () => {
  const site = 'https://example.org'
  const result = await searchWorkshop(
    async (path) => {
      assert.equal(path, 'workshop?q=phone+%26+case&source=makerworld')
      return {
        items: [
          { id: 'mw-cn-1', kind: 'makerworld', title: 'Case', modelId: '1', profileId: '42', secret: 'omit' },
        ],
      }
    },
    site,
    { query: 'phone & case', source: 'makerworld' },
  )
  assert.equal(result.items[0].importable, false)
  assert.equal(result.items[0].sourceModelId, '1')
  assert.equal(result.items[0].profileId, '42')
  assert.doesNotMatch(JSON.stringify(result), /omit/)
  await assert.rejects(
    searchWorkshop(async () => {
      throw Object.assign(Error(), { status: 404 })
    }, site),
    /升级/,
  )
})

test('inventory shares stock search rules while retaining identifier and tool lookup', () => {
  const stock = {
    materials: [
      { id: 'm_abc', material: 'PLA Basic', color: '蓝', diameter: 1.75, privateNote: 'hidden' },
      { id: 'm_def', material: 'PLA Basic', color: '黑', diameter: 1.75, pack: '2.85 mm' },
      { id: 'm_ghi', material: 'TPU 75A', color: '黑色', diameter: 2.85, brand: '95A' },
      { id: 'm_jkl', material: 'TPU 95A', color: '黑', diameter: 1.75 },
    ],
    tools: [{ name: '水口钳', category: '工具' }],
  }
  for (const [query, ids] of [
    ['蓝色 PLA Basic', ['m_abc']],
    ['blue 基础', ['m_abc']],
    ['黑色，不要 TPU', ['m_def']],
    ['2.85 mm', ['m_ghi']],
    ['非 PLA', ['m_ghi', 'm_jkl']],
    ['黑色 不要 TPU 七十五 A', ['m_def', 'm_jkl']],
    ['95A', ['m_jkl']],
    ['M-ABC 蓝色', ['m_abc']],
    ['hidden', []],
  ]) {
    assert.deepEqual(
      inventory(stock, { query }).materials.map((m) => m.id),
      ids,
      query,
    )
  }
  assert.equal(inventory(stock, { query: '水口钳' }).tools.length, 1)
})
