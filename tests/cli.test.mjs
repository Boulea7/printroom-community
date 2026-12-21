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
import jobs from '../server/jobs.mjs'
import metrics from '../server/metrics.mjs'
import { filaments, filamentTiers } from '../src/filaments.mjs'
import { parseCatalog } from '../server/catalog.mjs'
import { normalize } from '../cli/client.mjs'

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
  assert.equal((await run(['--version'])).version, '0.2.0')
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
  assert.equal((await run(['filaments'])).filaments.length, filaments.length)
  const ref = await run(['filaments', 'Pla-BASIC'])
  assert.equal(ref.referenceOnly, true)
  assert.ok(ref.filaments.some((f) => f.id === 'pla-basic'))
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
  const pending = run(['job', job.id, '--watch', '1'])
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
