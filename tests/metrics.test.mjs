import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import Fastify from 'fastify'
import register from '../server/metrics.mjs'
import jobs from '../server/jobs.mjs'
import { estimateCost } from '../src/estimate-cost.mjs'

const rates = {
  version: 0,
  materialPerKg: 40,
  electricityPerKwh: 0.6,
  laborPerHour: 60,
  machinePerHour: 2,
  shareEstimate: false,
}
const actual = {
  kind: 'actual',
  version: 0,
  grams: 100,
  wasteG: 15,
  energyKwh: 0.5,
  laborMin: 15,
  machineMin: 90,
  shipping: 9,
  other: 0,
  compensation: 5,
  note: 'internal',
}
const start = Date.parse('2024-01-01T12:00:00Z')
const date = (min) => new Date(start + min * 60000).toISOString()
async function setup(t) {
  const db = new DatabaseSync(':memory:')
  db.exec(
    "CREATE TABLE users(id INTEGER PRIMARY KEY, username TEXT, disabled INTEGER DEFAULT 0); INSERT INTO users(id,username) VALUES (1,'owner'), (2,'member'), (3,'other')",
  )
  const app = Fastify()
  t.after(async () => {
    await app.close()
    db.close()
  })
  app.addHook('preHandler', async (req) => {
    const id = Number(req.headers['test-user'])
    if (id) req.user = { id, role: id === 1 ? 'admin' : 'member' }
  })
  await jobs(app, { db })
  const submit =
    db.prepare(`INSERT INTO jobs(id,title,user_id,model_id,private,settings,delivery,status,rank,created_at,updated_at,duration,estimated)
 VALUES(?,?,?,'abc',1,'{}','pickup','queued',1,?,?,30,1)`)
  submit.run('legacy', 'legacy', 3, date(0), date(0))
  await register(app, { db })
  submit.run('a', 'private a', 2, date(0), date(0))
  submit.run('b', 'private b', 3, date(0), date(0))
  async function call(user = 1, url = '/api/metrics', payload, code = 200) {
    const res = await app.inject({
      method: payload ? 'POST' : 'GET',
      url,
      headers: { 'test-user': String(user) },
      payload,
    })
    assert.equal(res.statusCode, code, res.body)
    return res.json()
  }
  const save = (data, code, user = 1) => call(user, '/api/admin/metrics/a', data, code)
  const price = (data, code, user = 1) => call(user, '/api/admin/metrics/rates', data, code)
  return { db, call, save, price, submit }
}

test('Itemized totals keep unknown amounts distinct from free items and count waste once', () => {
  assert.deepEqual(estimateCost(actual, rates), {
    material: 4,
    electricity: 0.3,
    shipping: 9,
    compensation: 5,
    other: 0,
    cash: 18.3,
    labor: 15,
    machine: 3,
    total: 36.3,
    missing: [],
  })
  assert.equal(estimateCost({ ...actual, materialCost: 1.005 }, rates).material, 1.01)
  const unknown = estimateCost({ grams: 20 }, {})
  assert.equal(unknown.total, null)
  assert.equal(unknown.cash, null)
  assert.equal(unknown.missing.length, 7)
  const partial = estimateCost({ grams: 0, other: 0 }, {})
  assert.equal(partial.cash, 0)
  assert.equal(partial.missing.length, 5)
})

test('Transitions count holds, pauses, failed print and clearance separately; old rows stay unknown', async (t) => {
  const { db, call } = await setup(t)
  const move = db.prepare("UPDATE jobs SET status=?,updated_at=? WHERE id='a'")
  for (const [status, min] of [
    ['held', 2],
    ['queued', 4],
    ['ready', 5],
    ['printing', 8],
    ['paused', 20],
    ['printing', 23],
    ['awaiting_clear', 30],
    ['failed', 40],
  ])
    move.run(status, date(min))
  db.prepare("UPDATE jobs SET updated_at=? WHERE id='a'").run(date(50))
  const {
    jobs: [job],
    summary,
  } = await call(2)
  assert.deepEqual([job.waitMin, job.printMin, job.pauseMin, job.clearMin], [8, 19, 3, 10])
  assert.equal(summary.failed, 1)
  assert.equal(summary.count, 1)
  assert.equal((await call()).jobs.find((j) => j.id === 'legacy').waitMin, null)
  assert.equal((await call()).summary.cash, null)
})

test('Snapshot changes are explicit, stale edits rejected, estimates never count as actuals', async (t) => {
  const { save, price, call, db } = await setup(t)
  await price(rates)
  await price(rates, 409)
  await save({ ...actual, kind: 'estimate' })
  assert.equal((await call()).summary.recorded, 0)
  await save(actual)
  await save(actual, 409)
  await price({ ...rates, version: 1, materialPerKg: 100 })
  await save({ ...actual, version: 1, ratesVersion: 1, reprice: true }, 409)
  const second = await save({ ...actual, version: 1, ratesVersion: 1 })
  assert.equal(second.job.actual.cost.total, 36.3)
  const third = await save({ ...actual, version: 2, reprice: true })
  assert.equal(third.job.actual.cost.total, 42.3)
  assert.equal(third.job.estimate.cost.total, 36.3)
  assert.equal(db.prepare("SELECT count(*) n FROM metric_entries WHERE kind='actual'").get().n, 3)
  const { summary } = await call()
  assert.equal(summary.total, 42.3)
  assert.equal(summary.partial, 0)
  assert.equal(summary.wasteG, 15)
  assert.equal(summary.recorded, 1)
  assert.equal(summary.cash, 24.3)
})

test('Only owners see their opt-in estimates; neither rates nor other jobs nor private notes are returned', async (t) => {
  const { save, price, call } = await setup(t)
  await call(0, '/api/metrics', undefined, 401)
  await save(actual, 403, 2)
  await price(rates, 403, 2)
  await price(rates)
  await save({ ...actual, kind: 'estimate' })
  await save(actual)
  assert.equal((await call(2)).jobs[0].estimate, null)
  await price({ ...rates, version: 1, shareEstimate: true })
  const member = await call(2)
  assert.deepEqual(member.jobs[0].estimate, { cost: { total: 36.3, missing: [] } })
  assert.equal(member.jobs[0].actual, null)
  assert.doesNotMatch(
    JSON.stringify(member),
    /rates|internal|private b|legacy|cash|materialPerKg|laborMin|compensation/,
  )
  assert.doesNotMatch(JSON.stringify(await call(3)), /private a|36\.3/)
  await price({ ...rates, version: 2 })
  assert.equal((await call(2)).jobs[0].estimate, null)
})

test('Invalid quantities, wrong job, oversized notes and unexpected properties rejected', async (t) => {
  const { save, price, call } = await setup(t)
  for (const patch of [
    { wasteG: 101 },
    { grams: '20' },
    { shipping: -1 },
    { rates },
    { note: 'x'.repeat(501) },
  ])
    await save({ ...actual, ...patch }, 400)
  await price({ ...rates, electricityPerKwh: -1 }, 400)
  await call(1, '/api/admin/metrics/no-job', actual, 404)
  await save({ version: 0, kind: 'actual', laborMin: 10 })
  const { summary } = await call()
  assert.equal(summary.partial, 1)
  assert.equal(summary.total, null)
  assert.equal(summary.laborMin, 10)
})

test('A saved draft counts only when a measurement is present, including explicit zero', async (t) => {
  const { save, price, call } = await setup(t)
  await price(rates)
  const cases = [
    [{}, 0],
    [{ note: 'awaiting scale', grams: null }, 0],
    [{ wasteG: 0 }, 1],
    [{ machineMin: 20 }, 1],
    [{ compensation: 0 }, 1],
    [{ note: 'check again' }, 0],
  ]
  for (const [version, [fields, expected]] of cases.entries()) {
    const { job } = await save({ version, kind: 'actual', ...fields })
    assert.equal(job.actual.note, fields.note ?? '')
    const { summary } = await call()
    assert.equal(summary.recorded, expected)
    assert.equal(summary.partial, expected)
    if (!expected) assert.equal(summary.total, null)
  }
})

test('Admin measurements keep compensation separate from other expenses, including zero and unknown', async (t) => {
  const { save, call } = await setup(t)
  for (const [version, compensation] of [5, 0, null].entries()) {
    await save({ ...actual, version, other: 7, compensation })
    const { actual: saved } = (await call()).jobs.find((job) => job.id === 'a')
    assert.equal(saved.compensation, compensation)
    assert.equal(saved.other, 7)
    assert.equal(saved.cost.compensation, compensation)
    assert.equal(saved.cost.missing.includes('compensation'), compensation === null)
    assert.equal((await call(2)).jobs[0].actual, null)
  }
})

test('A New Year pause and clearance stay with the submitted job, with only final actuals in totals', async (t) => {
  const { submit, db, call, price } = await setup(t)
  const at = (min) => new Date(Date.parse('2026-12-31T16:00:00Z') + min * 60000).toISOString()
  submit.run('dec', 'December', 2, at(-8), at(-8))
  submit.run('jan', 'January', 3, at(0), at(0))
  const move = db.prepare('UPDATE jobs SET status=?, updated_at=? WHERE id=?')
  for (const [status, min] of [
    ['printing', -6],
    ['paused', -1],
    ['printing', 1],
    ['awaiting_clear', 4],
    ['failed', 12],
  ])
    move.run(status, at(min), 'dec')
  await price({ ...rates, shareEstimate: true })
  const zero = {
    ...actual,
    grams: 0,
    wasteG: 0,
    energyKwh: 0,
    laborMin: 0,
    machineMin: 0,
    compensation: 0,
    shipping: 0,
  }
  await call(1, '/api/admin/metrics/dec', { ...actual, kind: 'estimate' })
  await call(1, '/api/admin/metrics/dec', { ...zero, shipping: 99 })
  await call(1, '/api/admin/metrics/dec', { ...zero, version: 1, shipping: 4.015, grams: 10, wasteG: 10 })
  await call(1, '/api/admin/metrics/jan', zero)
  const { jobs, summary } = await call()
  const [jan, dec] = jobs
  assert.equal(jan.createdAt, at(0))
  assert.equal(jan.actual.cost.total, 0)
  assert.equal(dec.createdAt, at(-8))
  assert.deepEqual([dec.waitMin, dec.printMin, dec.pauseMin, dec.clearMin], [2, 8, 2, 8])
  assert.equal(dec.actual.cost.shipping, 4.02)
  assert.equal(summary.total, 4.42)
  assert.equal(summary.recorded, 2)
  assert.equal(summary.failed, 1)
  assert.equal(summary.grams, 10)
  assert.equal(summary.wasteG, 10)
  const member = await call(2)
  assert.equal(member.jobs[0].estimate.cost.total, 36.3)
  assert.equal(member.jobs[0].actual, null)
  assert.doesNotMatch(JSON.stringify(member), /January|internal|shipping|4\.42/)
})
