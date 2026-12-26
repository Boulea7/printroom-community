import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import Fastify from 'fastify'
import register from '../server/mail.mjs'

async function setup(t, enabled = true) {
  const db = new DatabaseSync(':memory:')
  db.exec(`CREATE TABLE users(id INTEGER PRIMARY KEY,email TEXT,notify INTEGER,disabled INTEGER);
  INSERT INTO users VALUES (1,'a@example.test',1,0),(2,'b@example.test',1,0);`)
  const app = Fastify({ logger: false })
  app.addHook('preHandler', async (req) => {
    req.user = { id: Number(req.headers.actor || 1) }
  })
  let now = 10000000
  const received = []
  const control = { reject: false }
  const mailSend = async (message) => {
    received.push(message)
    if (control.reject) throw new Error('mock failure')
  }
  const ctx = {
    db,
    config: {
      manualMail: true,
      mailClock: () => now,
      mailSend: enabled ? mailSend : null,
    },
  }
  await register(app, ctx)
  t.after(async () => {
    await app.close()
    db.close()
  })
  const request = (path = '', payload = {}, id = 1) =>
    app.inject({
      method: path ? 'POST' : 'GET',
      url: '/api/notifications' + path,
      headers: { actor: String(id) },
      payload: path ? payload : undefined,
    })
  async function verify() {
    assert.equal((await request('/verify/request')).statusCode, 200)
    const code = received.pop().text.match(/\d{6}/)[0]
    assert.equal((await request('/verify', { code })).statusCode, 200)
  }
  return {
    ctx,
    db,
    received,
    request,
    verify,
    control,
    tick: (ms) => {
      now += ms
    },
  }
}

test('Inbox is user-specific, supports marking as read and works with SMTP off', async (t) => {
  const { ctx, request } = await setup(t, false)
  ctx.notify(1, 'queued', {
    jobId: 'testid13',
    title: 'private model',
    waitMin: 12.5,
  })
  const current = (await request()).json()
  assert.equal(current.emailEnabled, false)
  assert.equal(current.notifications.length, 1)
  assert.ok(current.notifications[0].body.includes('13 分钟'))
  assert.ok(!JSON.stringify(current).includes('private model'))
  assert.equal((await request('', {}, 2)).json().notifications.length, 0)
  await request('/read', {}, 2)
  assert.equal((await request()).json().notifications[0].read, false)
  await request('/read')
  assert.equal((await request()).json().notifications[0].read, true)
  assert.equal((await request('/verify/request')).statusCode, 503)
})

test('Account must verify address first and consent must survive delivery time', async (t) => {
  const { ctx, request, db, verify, received } = await setup(t)
  ctx.notify(1, 'queued')
  await verify()
  assert.equal((await request()).json().emailVerified, true)
  ctx.notify(1, 'awaiting_clear', { title: 'private model' })
  await Promise.all([ctx.flushMail(), ctx.flushMail()])
  assert.equal(received.length, 1)
  assert.match(received[0].subject, /等待清台/)
  assert.equal(received[0].to, 'a@example.test')
  assert.ok(!JSON.stringify(received).includes('private model'))
  ctx.notify(1, 'completed')
  db.exec('UPDATE users SET notify=0 WHERE id=1')
  await ctx.flushMail()
  db.exec('UPDATE users SET notify=1 WHERE id=1')
  ctx.notify(1, 'changed')
  db.exec("UPDATE users SET email='new@example.test' WHERE id=1")
  assert.equal((await request()).json().emailVerified, false)
  await ctx.flushMail()
  assert.equal(received.length, 1)
})

test('Verification has a cooldown, bounded attempts, expiry and one-time consumption', async (t) => {
  const { request, received, tick } = await setup(t)
  await request('/verify/request')
  assert.equal((await request('/verify/request')).statusCode, 429)
  const code = received[0].text.match(/\d{6}/)[0]
  for (let i = 0; i < 5; i++) assert.equal((await request('/verify', { code: '000000' })).statusCode, 400)
  assert.equal((await request('/verify', { code })).statusCode, 400)
  tick(61000)
  await request('/verify/request')
  tick(600001)
  assert.equal((await request('/verify', { code: received.at(-1).text.match(/\d{6}/)[0] })).statusCode, 400)
  await request('/verify/request')
  const current = received.at(-1).text.match(/\d{6}/)[0]
  assert.equal((await request('/verify', { code: current })).statusCode, 200)
  assert.equal((await request('/verify', { code: current })).statusCode, 400)
})

test('Retries survive SQLite rollback boundaries, stop after four sends, and preserve message IDs', async (t) => {
  const { ctx, db, verify, control, tick, received } = await setup(t)
  await verify()
  db.exec('BEGIN')
  ctx.notify(1, 'paused')
  db.exec('ROLLBACK')
  assert.equal(db.prepare('SELECT count(*) n FROM mail_outbox').get().n, 0)
  control.reject = true
  ctx.notify(1, 'printing')
  for (const delay of [0, 1000, 59000, 300000, 1800000, 3600000]) {
    tick(delay)
    await ctx.flushMail()
  }
  assert.equal(received.length, 4)
  assert.equal(new Set(received.map((x) => x.messageId)).size, 1)
  assert.equal(db.prepare('SELECT status FROM mail_outbox').get().status, 'failed')
})

test('A delayed status email is superseded by the next event on that job only', async (t) => {
  const { ctx, verify, control, tick, received, request } = await setup(t)
  await verify()
  control.reject = true
  ctx.notify(1, 'printing', { jobId: 'first' })
  await ctx.flushMail()
  control.reject = false
  ctx.notify(1, 'completed', { jobId: 'first' })
  ctx.notify(1, 'queued', { jobId: 'second' })
  tick(61000)
  await ctx.flushMail()
  assert.deepEqual(
    received.slice(1).map((m) => m.subject),
    ['Printroom · 已清台，任务完成', 'Printroom · 任务已排队'],
  )
  assert.equal((await request()).json().notifications.length, 3)
})

test('Hold, release, pickup, shipping and handoff are private and suppress consecutive repeats only', async (t) => {
  const { ctx, verify, received, request } = await setup(t)
  await verify()
  const events = [
    ['held', '任务已暂缓'],
    ['released', '任务已恢复排队'],
    ['held', '任务已暂缓'],
    ['released', '任务已恢复排队'],
    ['awaiting_pickup', '清台完成，等待自取'],
    ['delivered', '机主已登记交付'],
    ['awaiting_shipping', '清台完成，等待寄出'],
    ['delivered', '机主已登记交付'],
  ]
  for (const [event] of events) {
    const details = {
      jobId: 'private-prefix-12345678',
      title: 'private-title',
      reason: 'private-reason',
      address: 'private-address',
      waitMin: 17,
      durationMin: 22,
    }
    for (let i = 0; i < 2; i++) {
      ctx.notify(1, event, details)
      await ctx.flushMail()
    }
  }
  assert.deepEqual(
    received.map((m) => m.subject),
    events.map(([, title]) => 'Printroom · ' + title),
  )
  const inbox = (await request()).json().notifications
  assert.equal(inbox.length, events.length)
  assert.doesNotMatch(JSON.stringify([received, inbox]), /private-/)
  assert.match(received[1].text, /预计等待 17 分钟/)
  assert.match(received.at(-1).text, /以物流信息为准/)
  assert.equal((await request('', {}, 2)).json().notifications.length, 0)
})

test('A failed in-flight delivery cannot resurrect an obsolete hold after release', async (t) => {
  const { ctx, verify, received, control, tick } = await setup(t)
  await verify()
  control.reject = true
  const jobId = 'job-0002'
  ctx.notify(1, 'held', { jobId })
  const inflight = ctx.flushMail()
  ctx.notify(1, 'released', { jobId })
  control.reject = false
  await inflight
  tick(61000)
  await ctx.flushMail()
  assert.deepEqual(
    received.map((m) => m.subject),
    ['Printroom · 任务已暂缓', 'Printroom · 任务已恢复排队'],
  )
})

test('Turning delivery off cancels waiting mail, even if it is turned on again before the next drain', async (t) => {
  const { ctx, request, db, verify, received, control, tick } = await setup(t)
  await verify()
  ctx.notify(1, 'queued', { jobId: 'part-one' })
  control.reject = true
  await ctx.flushMail()
  control.reject = false
  ctx.notify(1, 'ready', { jobId: 'part-two' })
  db.exec('UPDATE users SET notify=0 WHERE id=1; UPDATE users SET notify=1 WHERE id=1')
  ctx.notify(1, 'printing', { jobId: 'part-new' })
  tick(61000)
  await ctx.flushMail()
  assert.deepEqual(
    received.map((m) => m.subject),
    ['Printroom · 任务已排队', 'Printroom · 打印已开始'],
  )
  assert.equal((await request()).json().notifications.length, 3)
  assert.deepEqual(
    db
      .prepare('SELECT status FROM mail_outbox ORDER BY id')
      .all()
      .map((r) => r.status),
    ['skipped', 'skipped', 'sent'],
  )
})

test('Changing the address or disabling an account cancels its pending messages and leaves others alone', async (t) => {
  const { ctx, db, request, verify, received } = await setup(t)
  await verify()
  assert.equal((await request('/verify/request', {}, 2)).statusCode, 200)
  const code = received.pop().text.match(/\d{6}/)[0]
  assert.equal((await request('/verify', { code }, 2)).statusCode, 200)
  ctx.notify(1, 'queued', { jobId: 'first' })
  ctx.notify(2, 'printing', { jobId: 'second' })
  db.exec('UPDATE users SET disabled=1 WHERE id=1; UPDATE users SET disabled=0 WHERE id=1')
  ctx.notify(1, 'printing', { jobId: 'third' })
  db.exec("UPDATE users SET email='new@example.test' WHERE id=1")
  assert.deepEqual(
    db
      .prepare("SELECT id FROM mail_outbox WHERE status='pending'")
      .all()
      .map((r) => r.id),
    [2],
  )
  await ctx.flushMail()
  assert.deepEqual(
    received.map((m) => m.to),
    ['b@example.test'],
  )
  assert.equal((await request()).json().notifications.length, 2)
  assert.equal((await request()).json().emailVerified, false)
})

test('Hourly limit and stale mail expiry do not drop in-app notifications', async (t) => {
  const { ctx, db, request, verify, received, tick } = await setup(t)
  await verify()
  for (let i = 0; i < 31; i++) ctx.notify(1, 'queued', { jobId: 'part-' + i })
  assert.equal(db.prepare('SELECT count(*) AS n FROM mail_outbox').get().n, 30)
  tick(86400000)
  ctx.notify(1, 'printing', { jobId: 'another' })
  await ctx.flushMail()
  await ctx.flushMail()
  assert.equal(db.prepare("SELECT count(*) AS n FROM mail_outbox WHERE status='skipped'").get().n, 30)
  assert.deepEqual(
    received.map((m) => m.subject),
    ['Printroom · 打印已开始'],
  )
  assert.equal((await request()).json().notifications.length, 32)
})
