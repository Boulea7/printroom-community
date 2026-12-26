import { createHash, randomUUID } from 'node:crypto'
import { createReadStream, realpathSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { studioPlan, matchesProfile } from '../src/studio-settings.mjs'

const settingsDigest = (value) => createHash('sha256').update(value).digest('hex')
const adoption = z.object({ handoffId: z.uuid(), version: z.uuid(), confirmed: z.literal(true) }).strict()
// Only this bounded projection of Studio's exported settings can be stored.
// Keep a separate version binding for old CLIs which write only time and weight.
export const wallRetryWarning = (tCode) =>
  'Classic 墙路径裁剪报错，已改用 Arachne 复切。请在桌面同步墙生成器并检查悬垂' +
  (tCode ? '及 T65535 诊断。' : '。')

const appliedProfile = z
  .object({
    layerHeight: z.number().positive().max(0.48),
    initialLayer: z.number().positive().max(0.8),
    nozzle: z.number().positive().max(0.8),
    walls: z.number().int().min(1).max(20),
    supports: z.boolean(),
    infill: z.number().min(0).max(100),
    copies: z.number().int().min(1).max(100),
    dimensions: z.array(z.number().positive().max(330.01)).length(3),
    material: z.enum(['PLA Basic', 'PLA Palette', 'PLA Matte', 'PETG HF', 'TPU 75A']),
    diameter: z.number().positive().max(2.85),
    type: z.enum(['Standard', 'TPU285']),
    filamentId: z.string().regex(/^GF[A-Z]\d{2}$/),
    hex: z
      .string()
      .regex(/^#[\dA-F]{6}$/)
      .nullable(),
    bed: z.literal('Textured PEI Plate'),
    retriedWith: z.literal('arachne').optional(),
  })
  .strict()
const output = z
  .object({
    seconds: z.number().int().positive().max(2592000),
    durationMin: z.number().int().positive().max(43200),
    grams: z.number().positive().max(1000000),
    warning: z.enum([
      wallRetryWarning(false),
      wallRetryWarning(true),
      '',
      'Studio 输出诊断，请在桌面端核对',
      'Studio 报告 T65535，请在桌面端核对切片',
    ]),
    dispatched: z.literal(false),
    applied: appliedProfile.optional(),
  })
  .strict()
const stale = () => {
  throw Object.assign(new Error('预切结果或交接单已变化，请核对模型后刷新'), { statusCode: 409 })
}
function atomic(db, run) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = run()
    db.exec('COMMIT')
    return result
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}
function head(db) {
  return db
    .prepare(
      `SELECT j.id,j.model_id,j.printer_id,j.status,j.handoff_id,j.handoff_lock,j.settings,
    m.digest,m.format,u.disabled FROM jobs j LEFT JOIN models m ON m.id=j.model_id
    LEFT JOIN users u ON u.id=j.user_id WHERE j.status IN ('queued','ready','printing','paused','awaiting_clear')
    ORDER BY CASE WHEN j.status IN ('queued','ready') THEN 1 ELSE 0 END,j.rank,j.rowid LIMIT 1`,
    )
    .get()
}
function current(db, jobId, handoffId) {
  const j = head(db)
  if (
    !j ||
    j.id !== jobId ||
    j.handoff_id !== handoffId ||
    j.handoff_lock ||
    j.status !== 'ready' ||
    j.disabled !== 0 ||
    j.printer_id !== 'h3c' ||
    !['stl', 'obj', '3mf'].includes(j.format) ||
    !z.uuid().safeParse(j.model_id).success ||
    !z.uuid().safeParse(handoffId).success
  )
    stale()
  return j
}

// Called only by the operator CLI, never from an HTTP request.
export function saveStudioReceipt(db, ticket, digest, result) {
  const { seconds, durationMin, grams, warning, applied } = output.parse(result)
  if (Math.ceil(seconds / 60) !== durationMin) stale()
  const retried = [wallRetryWarning(false), wallRetryWarning(true)].includes(warning)
  if (
    retried !== Boolean(applied?.retriedWith) ||
    (retried && (applied.material !== 'PLA Basic' || ![0.4, 0.6].includes(applied.nozzle)))
  )
    stale()
  return atomic(db, () => {
    const j = current(db, ticket.jobId, ticket.handoffId)
    const s = ticket.settings
    if (
      j.digest !== digest ||
      j.model_id !== ticket.modelId ||
      j.settings !== JSON.stringify(s) ||
      ticket.format !== j.format ||
      ticket.printerId !== j.printer_id ||
      ticket.printerModel !== 'H3C' ||
      ticket.support !== 'h3c'
    )
      stale()
    const plan = studioPlan(s, ticket.materials, ticket.format)
    if (plan.reason) stale()
    if (applied) {
      if (
        ['nozzle', 'layerHeight', 'infill', 'walls', 'supports', 'copies'].some((k) => applied[k] !== s[k]) ||
        !matchesProfile(plan, applied)
      )
        stale()
    } else if (
      ticket.format !== 'stl' ||
      s.nozzle !== 0.4 ||
      s.copies !== 1 ||
      plan.material !== 'PLA Basic'
    ) {
      stale()
    }
    const version = randomUUID()
    const changed = db
      .prepare(
        `INSERT INTO studio_receipts
      (handoff,job,model,digest,settings,version,seconds,minutes,grams,warning,created)
      VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(handoff) DO UPDATE SET
      version=excluded.version,seconds=excluded.seconds,minutes=excluded.minutes,grams=excluded.grams,
      warning=excluded.warning,created=excluded.created WHERE accepted IS NULL AND job=excluded.job
      AND model=excluded.model AND digest=excluded.digest AND settings=excluded.settings`,
      )
      .run(
        ticket.handoffId,
        j.id,
        j.model_id,
        digest,
        settingsDigest(j.settings),
        version,
        seconds,
        durationMin,
        grams,
        warning,
        new Date().toISOString(),
      )
    if (!changed.changes) stale()
    if (applied)
      db.prepare('INSERT OR REPLACE INTO studio_profiles(handoff,version,profile) VALUES(?,?,?)').run(
        ticket.handoffId,
        version,
        JSON.stringify(applied),
      )
    return version
  })
}

export function registerStudio(app, ctx, native) {
  const { db } = ctx
  db.exec(`CREATE TABLE IF NOT EXISTS studio_receipts(
    handoff TEXT PRIMARY KEY,job TEXT NOT NULL,model TEXT NOT NULL,digest TEXT NOT NULL,
    settings TEXT NOT NULL, version TEXT NOT NULL,seconds INTEGER NOT NULL,minutes INTEGER NOT NULL,
    grams REAL NOT NULL, warning TEXT NOT NULL,created TEXT NOT NULL,accepted TEXT,actor INTEGER)`)
  db.exec(`CREATE TABLE IF NOT EXISTS studio_profiles(
    handoff TEXT PRIMARY KEY REFERENCES studio_receipts(handoff) ON DELETE CASCADE,
    version TEXT NOT NULL, profile TEXT NOT NULL)`)
  const profile = db.prepare('SELECT profile FROM studio_profiles WHERE handoff=? AND version=?')
  const endpoint = '/api/admin/studio/:jobId'
  function auth(req) {
    if (req.user?.role !== 'admin') throw Object.assign(new Error('需要管理员权限'), { statusCode: 403 })
    if (!native) stale()
  }
  function project(j, r) {
    if (
      j.id !== r.job ||
      j.model_id !== r.model ||
      j.digest !== r.digest ||
      settingsDigest(j.settings) !== r.settings ||
      j.handoff_id !== r.handoff
    )
      stale()
    const { layerHeight, nozzle } = JSON.parse(j.settings)
    const snapshot = profile.get(r.handoff, r.version)
    const applied = snapshot ? appliedProfile.parse(JSON.parse(snapshot.profile)) : null
    return {
      handoffId: r.handoff,
      version: r.version,
      seconds: r.seconds,
      durationMin: r.minutes,
      grams: r.grams,
      warning: r.warning,
      applied,
      layerHeight: applied?.layerHeight ?? layerHeight,
      nozzle: applied?.nozzle ?? nozzle,
      createdAt: r.created,
      acceptedAt: r.accepted,
    }
  }
  const get = db.prepare('SELECT * FROM studio_receipts WHERE handoff=?')
  app.get(endpoint, async (req) => {
    auth(req)
    const j = head(db)
    if (!j || j.id !== req.params.jobId || !j.handoff_id) return { receipt: null }
    const r = get.get(j.handoff_id)
    return { receipt: r ? project(current(db, j.id, r.handoff), r) : null }
  })
  app.post(endpoint, async (req) => {
    auth(req)
    const fields = adoption.safeParse(req.body)
    if (!fields.success) throw Object.assign(new Error('请先确认本次预切结果'), { statusCode: 400 })
    const { handoffId, version } = fields.data
    function candidate() {
      const j = current(db, req.params.jobId, handoffId)
      const r = get.get(handoffId)
      if (!r || r.version !== version || r.accepted) stale()
      const receipt = project(j, r)
      if (receipt.applied) {
        const settings = JSON.parse(j.settings)
        const current = ctx.assets().materials.find((m) => m.id === settings.materialIds[0])
        if (!matchesProfile(studioPlan(settings, [current], j.format), receipt.applied)) stale()
      }
      return { j, r, receipt }
    }
    // Stream outside the SQLite write transaction, then recheck the row and file identity.
    const before = candidate()
    const path = join(realpathSync(ctx.dataDir), 'models', before.j.model_id + '.' + before.j.format)
    function identity() {
      try {
        if (realpathSync(path) !== path) stale()
        const stat = statSync(path, { bigint: true })
        if (!stat.isFile()) stale()
        return [stat.dev, stat.ino, stat.size, stat.ctimeNs].join('-')
      } catch {
        stale()
      }
    }
    const source = identity()
    const hash = createHash('sha256')
    try {
      for await (const chunk of createReadStream(path)) hash.update(chunk)
    } catch {
      stale()
    }
    if (hash.digest('hex') !== before.j.digest) stale()
    return atomic(db, () => {
      const { j, r, receipt } = candidate()
      if (j.digest !== before.j.digest || j.model_id !== before.j.model_id || source !== identity()) stale()
      const acceptedAt = new Date().toISOString()
      db.prepare('UPDATE studio_receipts SET accepted=?,actor=? WHERE handoff=?').run(
        acceptedAt,
        req.user.id,
        handoffId,
      )
      db.prepare('UPDATE jobs SET duration=?,estimated=0,updated_at=? WHERE id=?').run(
        r.minutes,
        acceptedAt,
        j.id,
      )
      return { receipt: { ...receipt, acceptedAt } }
    })
  })
}
