import { z } from 'zod'
import { estimateCost, hasMeasurement } from '../src/estimate-cost.mjs'

const value = z.number().min(0).max(1000000).nullable().default(null)
const version = z.number().int().nonnegative()
const pricing = z.strictObject({
  version,
  materialPerKg: value,
  electricityPerKwh: value,
  laborPerHour: value,
  machinePerHour: value,
  shareEstimate: z.boolean().default(false),
})
const ledger = z
  .strictObject({
    kind: z.enum(['actual', 'estimate']),
    version,
    ratesVersion: version.optional(),
    reprice: z.boolean().default(false),
    grams: value,
    materialCost: value,
    energyKwh: value,
    laborMin: value,
    machineMin: value,
    shipping: value,
    other: value,
    compensation: value,
    wasteG: value,
    note: z.string().trim().max(500).default(''),
  })
  .refine((r) => r.wasteG == null || r.grams == null || r.wasteG <= r.grams)

function fail(statusCode, message) {
  throw Object.assign(new Error(message), { statusCode })
}

function input(req, schema) {
  if (req.user?.role !== 'admin') fail(403, '需要管理员权限')
  const parsed = schema.safeParse(req.body)
  if (!parsed.success) fail(400, '请检查非负数值、废料重量、备注长度和版本号')
  return parsed.data
}

function init(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS metric_events(
      seq INTEGER PRIMARY KEY, job TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
      status TEXT NOT NULL, at TEXT NOT NULL, initial INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS metric_events_job ON metric_events(job,seq);
    CREATE TRIGGER IF NOT EXISTS metric_submit AFTER INSERT ON jobs
    BEGIN
      INSERT INTO metric_events(job,status,at,initial) VALUES(NEW.id,NEW.status,NEW.created_at,1);
    END;
    CREATE TRIGGER IF NOT EXISTS metric_transition AFTER UPDATE OF status ON jobs
    WHEN OLD.status <> NEW.status
    BEGIN
      INSERT INTO metric_events(job,status,at,initial) VALUES(NEW.id,NEW.status,NEW.updated_at,0);
    END;
    CREATE TABLE IF NOT EXISTS metric_rates(
      version INTEGER PRIMARY KEY, data TEXT NOT NULL, actor INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS metric_entries(
      job TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
      kind TEXT NOT NULL, version INTEGER NOT NULL, data TEXT NOT NULL, actor INTEGER NOT NULL,
      PRIMARY KEY(job,kind,version)
    );
  `)
}

const buckets = {
  queued: 'waitMin',
  ready: 'waitMin',
  held: 'waitMin',
  printing: 'printMin',
  paused: 'pauseMin',
  awaiting_clear: 'clearMin',
}
const times = ['waitMin', 'printMin', 'pauseMin', 'clearMin']

function timeline(events, now) {
  const unknown = Object.fromEntries(times.map((k) => [k, null]))
  if (!events[0]?.[2]) return unknown
  const ms = { waitMin: 0, printMin: 0, pauseMin: 0, clearMin: 0 }
  for (const [i, [status, at]] of events.entries()) {
    const bucket = buckets[status]
    if (!bucket) continue
    const end = events[i + 1] ? Date.parse(events[i + 1][1]) : now
    const duration = end - Date.parse(at)
    if (!Number.isFinite(duration) || duration < 0) return unknown
    ms[bucket] += duration
  }
  return Object.fromEntries(times.map((k) => [k, Math.round(ms[k] / 600) / 100]))
}

function summary(jobs, admin) {
  function sum(fn) {
    const known = jobs.map(fn).filter((x) => x != null)
    return known.length ? Math.round(known.reduce((s, x) => s + x, 0) * 1e6) / 1e6 : null
  }
  const count = (predicate) => jobs.filter(predicate).length
  const out = {
    count: jobs.length,
    completed: count((j) => j.status === 'completed'),
    failed: count((j) => j.status === 'failed'),
  }
  for (const key of times) out[key] = sum((j) => j[key])
  if (admin) {
    out.recorded = count((j) => hasMeasurement(j.actual))
    out.partial = count((j) => hasMeasurement(j.actual) && j.actual.cost.missing.length)
    for (const key of ['laborMin', 'machineMin', 'grams', 'wasteG', 'energyKwh'])
      out[key] = sum((j) => j.actual?.[key])
    for (const key of ['cash', 'total']) out[key] = sum((j) => j.actual?.cost[key])
  }
  return out
}

export default async function register(app, { db }) {
  init(db)
  const current = db.prepare('SELECT data FROM metric_rates ORDER BY version DESC LIMIT 1')
  const readRates = () => JSON.parse(current.get()?.data ?? 'null') ?? pricing.parse({ version: 0 })
  const query = `
    SELECT id,title,user_id,status,created_at,duration,
    (SELECT json_group_array(json_array(status,at,initial) ORDER BY seq) FROM metric_events WHERE job=j.id) events,
    (SELECT data FROM metric_entries WHERE job=j.id AND kind='actual' ORDER BY version DESC LIMIT 1) actual,
    (SELECT data FROM metric_entries WHERE job=j.id AND kind='estimate' ORDER BY version DESC LIMIT 1) estimate
    FROM jobs j`
  const all = db.prepare(query + ' WHERE (user_id=? OR ?=1) ORDER BY created_at DESC, rowid DESC')
  const byId = db.prepare(query + ' WHERE id=?')
  function project(row, user, rates, now) {
    const admin = user.role === 'admin'
    const estimate = JSON.parse(row.estimate)
    const shared = !admin && rates.shareEstimate && estimate
    return {
      id: row.id,
      title: row.title,
      own: user.id === row.user_id,
      status: row.status,
      createdAt: row.created_at,
      durationMin: row.duration,
      ...timeline(JSON.parse(row.events), now),
      actual: admin ? JSON.parse(row.actual) : null,
      estimate: admin
        ? estimate
        : shared
          ? { cost: { total: estimate.cost.total, missing: estimate.cost.missing } }
          : null,
    }
  }
  app.get('/api/metrics', async (req, reply) => {
    reply.header('Cache-Control', 'private, no-store')
    if (!req.user) fail(401, '请先登录')
    const admin = req.user.role === 'admin'
    const rates = readRates()
    const now = Date.now()
    const jobs = all.all(req.user.id, Number(admin)).map((row) => project(row, req.user, rates, now))
    return { admin, ...(admin ? { rates } : {}), jobs, summary: summary(jobs, admin) }
  })

  function append(fn) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = fn()
      db.exec('COMMIT')
      return result
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }

  app.post('/api/admin/metrics/rates', async (req) => {
    const data = input(req, pricing)
    return append(() => {
      if (data.version !== readRates().version) fail(409, '费率已更新，请刷新后重试')
      const rates = { ...data, version: data.version + 1, updatedAt: new Date().toISOString() }
      db.prepare('INSERT INTO metric_rates(version,data,actor) VALUES(?,?,?)').run(
        rates.version,
        JSON.stringify(rates),
        req.user.id,
      )
      return { rates }
    })
  })

  app.post('/api/admin/metrics/:id', async (req) => {
    const { reprice, ratesVersion, ...data } = input(req, ledger)
    return append(() => {
      const row = byId.get(req.params.id)
      if (!row) fail(404, '找不到该任务')
      const old = JSON.parse(row[data.kind])
      if (data.version !== (old?.version ?? 0)) fail(409, '记录已更新，请刷新后重试')
      const rates = old && !reprice ? old.rates : readRates()
      if (ratesVersion != null && ratesVersion !== rates.version)
        fail(409, '费率已更新，请刷新后重新核对金额')
      const entry = {
        ...data,
        version: data.version + 1,
        updatedAt: new Date().toISOString(),
        rates,
        cost: estimateCost(data, rates),
      }
      row[data.kind] = JSON.stringify(entry)
      db.prepare('INSERT INTO metric_entries(job,kind,version,data,actor) VALUES(?,?,?,?,?)').run(
        row.id,
        data.kind,
        entry.version,
        row[data.kind],
        req.user.id,
      )
      return { job: project(row, req.user, rates, Date.now()) }
    })
  })
}
