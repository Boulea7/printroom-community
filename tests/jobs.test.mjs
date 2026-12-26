import { test } from 'node:test'
import assert from 'node:assert/strict'
import Fastify from 'fastify'
import { DatabaseSync } from 'node:sqlite'
import register from '../server/jobs.mjs'
import { parseCatalog } from '../server/catalog.mjs'

const settings = {
  materialIds: ['gray'],
  nozzle: 0.4,
  layerHeight: 0.2,
  walls: 2,
  scale: 100,
  copies: 1,
  infill: 15,
  supports: false,
  notes: 'private note',
}
const job = {
  title: 'private design',
  private: true,
  modelId: 'model-one',
  settings,
  durationMin: 40,
  delivery: 'shipping',
}
function createContext() {
  const db = new DatabaseSync(':memory:')
  db.exec(
    "CREATE TABLE users(id INTEGER PRIMARY KEY, username TEXT, disabled INTEGER DEFAULT 0); INSERT INTO users(id,username) VALUES (1,'owner'), (2,'alice'), (3,'bob')",
  )
  const notices = []
  return {
    db,
    notices,
    notify: (user, event, meta) => notices.push({ user, event, meta }),
    printer: () => ({ connected: false, state: 'offline' }),
    model(user, id) {
      if (user.role !== 'admin' && id !== (user.id === 2 ? 'model-one' : 'model-two'))
        throw Object.assign(new Error('missing'), { statusCode: 404 })
      return { id, format: 'stl', dimensions: [20, 25, 40] }
    },
    modelPath: () => '/dummy/path',
    dispatch: async () => ({ dispatched: false, mode: 'handoff', handoffId: 'a-local-ticket' }),
    assets: () => ({
      connected: true,
      materials: [{ id: 'gray', diameter: 1.75, available: true, grams: 500 }],
    }),
  }
}
async function fixture(t, ctx = createContext()) {
  const app = Fastify()
  app.addHook('preHandler', async (req) => {
    const id = Number(req.headers['test-user'])
    req.user = { id, role: id === 1 ? 'admin' : 'member' }
  })
  await register(app, ctx)
  t.after(async () => {
    await app.close()
  })
  async function call(user, method, url, payload, code = 200, headers = {}) {
    const res = await app.inject({ url, method, payload, headers: { 'test-user': String(user), ...headers } })
    assert.equal(res.statusCode, code, res.body)
    return res.json()
  }
  return {
    ctx,
    app,
    list: (user = 2) => call(user, 'GET', '/api/jobs'),
    submit: (input = job, user = 2, code = 200, headers = {}) =>
      call(user, 'POST', '/api/jobs', input, code, headers),
    act: (id, action, extra = {}, code = 200, user = 1) =>
      call(user, 'POST', '/api/jobs/' + id + '/action', { action, ...extra }, code),
  }
}

test('Members see only the permitted queue summary. Public submissions never expose notes or files.', async (t) => {
  const { ctx, submit, list, act } = await fixture(t)
  const { job: a } = await submit()
  const { job: b } = await submit({ ...job, title: 'public title', private: false })
  const { jobs, waitMin } = await list(3)
  assert.equal(waitMin, 100)
  assert.equal(jobs[0].title, '私密任务')
  assert.equal(jobs[0].owner, undefined)
  assert.equal(jobs[0].settings, undefined)
  assert.equal(jobs[1].settings.notes, undefined)
  assert.equal(jobs[1].title, 'public title')
  assert.doesNotMatch(JSON.stringify(jobs), /private note|model-one|private design|shipping/)
  assert.equal((await list(1)).jobs[0].modelId, 'model-one')
  await act(a.id, 'approve', {}, 403, 2)
  await act(a.id, 'cancel', {}, 404, 3)
  await act(a.id, 'cancel', {}, 200, 2)
  await act(b.id, 'cancel', {}, 200, 2)
  assert.equal((await list(3)).jobs.length, 0)
  assert.ok(ctx.notices.every((n) => n.user === 2))
})

test('FIFO, ETA, offline handoff and the physical bed gate survive app reopen', async (t) => {
  const { ctx, submit, list, act, app } = await fixture(t)
  const a = (await submit()).job.id
  const b = (await submit({ ...job, modelId: 'model-two' }, 3)).job.id
  await act(b, 'approve')
  await act(b, 'start', { confirmed: true }, 409)
  await act(a, 'approve', { durationMin: 80 })
  assert.equal((await list()).jobs[1].waitMin, 90)
  await act(a, 'start', {}, 400)
  assert.equal((await act(a, 'handoff', { confirmed: true })).job.status, 'ready')
  assert.equal(ctx.db.prepare('SELECT handoff_id FROM jobs WHERE id=?').get(a).handoff_id, 'a-local-ticket')
  await act(a, 'cancel', {}, 409, 2)
  await act(a, 'start', { confirmed: true })
  ctx.printer = () => ({ connected: true, state: 'printing', remainingMin: 18 })
  assert.equal((await list()).jobs[1].waitMin, 28)
  await act(a, 'pause')
  await act(b, 'start', { confirmed: true }, 409)
  await act(a, 'resume')
  await act(a, 'finish')
  await act(a, 'clear', { confirmed: true }, 409)
  ctx.printer = () => ({ connected: true, state: 'idle' })
  await act(a, 'clear', {}, 400)
  await app.close()
  const reopened = await fixture(t, ctx)
  await reopened.act(b, 'start', { confirmed: true }, 409)
  assert.equal((await reopened.act(a, 'clear', { confirmed: true })).job.status, 'completed')
  await reopened.act(b, 'start', { confirmed: true }, 409)
  ctx.printer = () => ({ connected: true, state: 'printing', remainingMin: 1 })
  await reopened.act(b, 'start', { confirmed: true })
  assert.equal((await reopened.act(b, 'fail')).job.failedPending, true)
  ctx.printer = () => ({ connected: true, state: 'idle' })
  assert.equal((await reopened.act(b, 'clear', { confirmed: true })).job.status, 'failed')
  assert.equal((await reopened.list()).waitMin, 0)
  assert.ok(ctx.notices.some((e) => e.event === 'awaiting_clear'))
})

test('Requests are deduplicated, parameters validated, order changed only by administrator', async (t) => {
  const { ctx, submit, act, list } = await fixture(t)
  const headers = { 'idempotency-key': 'example' }
  const a = (await submit(job, 2, 200, headers)).job
  assert.equal((await submit(job, 2, 200, headers)).job.id, a.id)
  await submit({ ...job, title: 'changed' }, 2, 409, headers)
  await submit(job, 3, 404)
  await submit({ ...job, settings: { ...settings, walls: 0 } }, 2, 400)
  await submit({ ...job, settings: { ...settings, materialIds: ['gray', 'gray'] } }, 2, 400)
  await submit({ ...job, settings: { ...settings, materialIds: ['missing'] } }, 2, 409)
  await submit({ ...job, settings: { ...settings, layerHeight: 0.47 } }, 2, 400)
  const b = (await submit({ ...job, durationMin: undefined })).job
  assert.equal(b.estimated, true)
  await act(b.id, 'reorder', { direction: 'up' }, 403, 2)
  await act(b.id, 'reorder', { direction: 'up' })
  assert.equal((await list()).jobs[0].id, b.id)
  await act(b.id, 'approve')
  const reviewed = (await list()).jobs.find((item) => item.id === b.id)
  assert.equal(reviewed.estimated, true)
  assert.equal(reviewed.durationMin, b.durationMin)
  ctx.assets = () => ({ connected: false, materials: [] })
  await act(b.id, 'handoff', { confirmed: true }, 409)
  await act(b.id, 'start', { confirmed: true }, 409)
})

test('A pending handoff locks the head. A failed handoff never records a physical start.', async (t) => {
  const { ctx, submit, act, list } = await fixture(t)
  const a = (await submit()).job
  await act(a.id, 'approve')
  const begun = Promise.withResolvers()
  const dispatch = Promise.withResolvers()
  ctx.dispatch = async () => {
    begun.resolve()
    return dispatch.promise
  }
  const inflight = act(a.id, 'handoff', { confirmed: true }, 409)
  await begun.promise
  await act(a.id, 'cancel', {}, 409, 2)
  await act(a.id, 'start', { confirmed: true }, 409)
  dispatch.reject(Object.assign(new Error('offline'), { statusCode: 409 }))
  await inflight
  assert.equal((await list(1)).jobs[0].status, 'ready')
  await act(a.id, 'cancel')
})

test('One physical slot, disabled account, bounded backlog and durable per-user updates', async (t) => {
  const { ctx, submit, act, list } = await fixture(t)
  const a = (await submit()).job.id
  const b = (await submit({ ...job, modelId: 'model-two' }, 3)).job.id
  for (let i = 0; i < 2; i++) await submit()
  await submit(job, 2, 409)
  ctx.db.exec('UPDATE users SET disabled=1 WHERE id=2')
  await act(a, 'approve', {}, 409)
  ctx.db.exec('UPDATE users SET disabled=0 WHERE id=2')
  await act(a, 'approve')
  await act(b, 'approve')
  await act(a, 'start', { confirmed: true })
  assert.throws(() => ctx.db.prepare("UPDATE jobs SET status='printing' WHERE id=?").run(b))
  assert.equal((await list(3)).jobs[1].status, 'ready')
  await act(a, 'cancel', {}, 409, 2)
  await act(a, 'fail')
  await act(b, 'handoff', { confirmed: true }, 409)
  await act(a, 'clear', { confirmed: true })
  assert.equal((await list(3)).jobs[0].id, b)
})

test('Held work keeps a quota slot but has no public entry, wait or right to skip the line', async (t) => {
  const ctx = createContext()
  ctx.config = { maxActiveJobs: 1 }
  const { submit, list, act } = await fixture(t, ctx)
  const a = (await submit({ ...job, private: false })).job.id
  const b = (await submit({ ...job, modelId: 'model-two' }, 3)).job.id
  await act(a, 'hold', {}, 400)
  await act(a, 'hold', { reason: '需要新料' }, 403, 2)
  await act(a, 'approve')
  await act(a, 'handoff', { confirmed: true })
  await act(a, 'hold', { reason: '需要新料' })
  const own = await list(2)
  assert.equal(own.maxActiveJobs, 1)
  assert.equal(own.jobs[0].id, b)
  assert.equal(own.jobs[1].holdReason, '需要新料')
  assert.equal(own.jobs[1].position, null)
  assert.equal(own.waitMin, 50)
  assert.equal((await list(3)).jobs.length, 1)
  await submit(job, 2, 409)
  await act(a, 'release', {}, 403, 2)
  const { job: requeued } = await act(a, 'release')
  assert.equal(requeued.status, 'queued')
  assert.equal(requeued.position, 2)
  assert.equal(requeued.holdReason, undefined)
  assert.equal(requeued.handoffId, undefined)
  assert.equal(ctx.notices.at(-1).event, 'released')
  await act(a, 'hold', { reason: '补料' })
  await act(a, 'cancel', {}, 200, 2)
  await submit()
})

test('Delivery follows successful bed clearance only, persists past the history window and stays private', async (t) => {
  const { ctx, submit, list, act } = await fixture(t)
  for (const delivery of ['pickup', 'shipping']) {
    const id = (await submit({ ...job, delivery })).job.id
    await act(id, 'approve')
    await act(id, 'start', { confirmed: true })
    await act(id, 'finish')
    await act(id, 'deliver', { confirmed: true }, 409)
    const cleared = (await act(id, 'clear', { confirmed: true })).job
    assert.equal(cleared.status, 'completed')
    assert.equal(cleared.deliveryStatus, 'awaiting_' + delivery)
    assert.equal(ctx.notices.at(-1).event, cleared.deliveryStatus)
    assert.equal((await list(2)).jobs.filter((j) => j.id === id).length, 1)
    assert.equal((await list(3)).jobs.length, 0)
    assert.equal((await list(2)).waitMin, 0)
    if (delivery === 'shipping') {
      const add = ctx.db
        .prepare(`INSERT INTO jobs(id,user_id,model_id,title,private,settings,delivery,status,rank,created_at,updated_at,duration,estimated)
        SELECT ?,user_id,model_id,title,private,settings,delivery,'cancelled',rank,created_at,updated_at,duration,estimated FROM jobs WHERE id=?`)
      for (let i = 0; i < 110; i++) add.run('older' + i, id)
      assert.equal((await list(2)).jobs.length, 101)
      assert.equal((await list(2)).jobs[0].id, id)
    }
    await act(id, 'deliver', { confirmed: true }, 403, 2)
    await act(id, 'deliver', {}, 400)
    const delivered = (await act(id, 'deliver', { confirmed: true })).job
    assert.equal(delivered.deliveryStatus, 'delivered')
    assert.ok(Date.parse(delivered.deliveredAt))
    assert.equal(ctx.notices.at(-1).event, 'delivered')
    await act(id, 'deliver', { confirmed: true }, 409)
  }
})

test('Manual profile enforces its envelope, configured nozzle and slot counts on every review', async (t) => {
  const ctx = createContext()
  ctx.catalog = parseCatalog({
    activeId: 'other',
    models: [
      'h3c',
      {
        id: 'other',
        brand: 'Sample',
        model: 'Manual',
        volume: [40, 25, 20],
        nozzles: [0.6],
        slotDiameters: [1.75],
      },
    ],
  })
  const { submit, act } = await fixture(t, ctx)
  ctx.assets = () => ({
    connected: true,
    materials: ['gray', 'white', 'soft'].map((id) => ({
      id,
      diameter: id === 'soft' ? 2.85 : 1.75,
      available: true,
      grams: 1000,
      material: id === 'soft' ? 'TPU' : 'PLA',
    })),
  })
  const body = (patch = {}) => ({ ...job, settings: { ...settings, nozzle: 0.6, ...patch } })
  await submit(job, 2, 400)
  await submit(body({ scale: 101 }), 2, 400)
  await submit(body({ materialIds: ['white', 'gray'] }), 2, 400)
  await submit(body({ materialIds: ['soft'] }), 2, 400)
  const valid = (await submit(body())).job
  assert.equal(valid.printerId, 'other')
  await act(valid.id, 'approve')
  ctx.model = () => ({ dimensions: [80, 40, 20] })
  await act(valid.id, 'handoff', { confirmed: true }, 400)
  await act(valid.id, 'start', { confirmed: true }, 400)
})

test('A held job blocks profile switching but a cancelled one remains in the original history', async (t) => {
  const ctx = createContext()
  const { submit, act, app } = await fixture(t, ctx)
  const a = (await submit()).job
  assert.equal(a.printerId, 'h3c')
  await act(a.id, 'hold', { reason: '暂缓' })
  ctx.catalog = { active: { id: 'display', support: 'display' } }
  await assert.rejects(register(Fastify(), ctx), /旧机型/)
  await act(a.id, 'cancel')
  await app.close()
  const other = await fixture(t, ctx)
  await other.submit(job, 2, 409)
  assert.equal((await other.list()).jobs[0].printerId, 'h3c')
})

test('Concise endpoints exclude history and held work only when requested', async (t) => {
  const { submit, act, app } = await fixture(t)
  const a = (await submit()).job
  await act(a.id, 'cancel')
  const b = (await submit()).job
  await act(b.id, 'hold', { reason: '测试' })
  await submit()
  const get = async (query) => await app.inject({ url: '/api/jobs?' + query, headers: { 'test-user': '2' } })
  assert.equal((await get('active=1')).json().jobs.length, 1)
  assert.equal((await get('recent=0')).json().jobs.length, 2)
  assert.equal((await get('recent=1')).json().jobs.length, 3)
  assert.equal((await get('recent=101')).statusCode, 400)
})

test('Optional printer pin rejects stale previews before queueing or replaying a request', async (t) => {
  const { submit, list, ctx } = await fixture(t)
  const headers = { 'Idempotency-Key': 'printer-pin', 'X-Printroom-Printer': 'different' }
  await submit(job, 2, 409, headers)
  assert.equal((await list()).jobs.length, 0)
  const { job: accepted } = await submit(job, 2, 200, { ...headers, 'X-Printroom-Printer': 'h3c' })
  assert.equal(accepted.printerId, 'h3c')
  await submit(job, 2, 409, headers)
  assert.equal(ctx.notices.length, 1)
})
