import { createHash, randomUUID } from 'node:crypto'
import { createReadStream, realpathSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'

const settingsDigest = (value) => createHash('sha256').update(value).digest('hex')
const adoption = z.object({ handoffId: z.uuid(), version: z.uuid(), confirmed: z.literal(true) }).strict()
const output = z
  .object({
    seconds: z.number().int().positive().max(2592000),
    durationMin: z.number().int().positive().max(43200),
    grams: z.number().positive().max(1000000),
    warning: z.enum(['', 'Studio 输出诊断，请在桌面端核对', 'Studio 报告 T65535，请在桌面端核对切片']),
    dispatched: z.literal(false),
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
    j.format !== 'stl' ||
    !z.uuid().safeParse(j.model_id).success ||
    !z.uuid().safeParse(handoffId).success
  )
    stale()
  return j
}

// Called only by the operator CLI, never from an HTTP request.
export function saveStudioReceipt(db, ticket, digest, result) {
  const { seconds, durationMin, grams, warning } = output.parse(result)
  if (Math.ceil(seconds / 60) !== durationMin) stale()
  return atomic(db, () => {
    const j = current(db, ticket.jobId, ticket.handoffId)
    const s = ticket.settings
    if (
      j.digest !== digest ||
      j.model_id !== ticket.modelId ||
      j.settings !== JSON.stringify(s) ||
      ticket.format !== 'stl' ||
      ticket.printerId !== j.printer_id ||
      ticket.printerModel !== 'H3C' ||
      ticket.support !== 'h3c' ||
      s.nozzle !== 0.4 ||
      s.copies !== 1 ||
      s.materialIds.length !== 1 ||
      ticket.materials?.[0]?.id !== s.materialIds[0] ||
      ticket.materials[0].material !== 'PLA Basic' ||
      ticket.materials[0].diameter !== 1.75
    )
      stale()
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
    return version
  })
}

export function registerStudio(app, ctx, native) {
  const { db } = ctx
  db.exec(`CREATE TABLE IF NOT EXISTS studio_receipts(
    handoff TEXT PRIMARY KEY,job TEXT NOT NULL,model TEXT NOT NULL,digest TEXT NOT NULL,
    settings TEXT NOT NULL, version TEXT NOT NULL,seconds INTEGER NOT NULL,minutes INTEGER NOT NULL,
    grams REAL NOT NULL, warning TEXT NOT NULL,created TEXT NOT NULL,accepted TEXT,actor INTEGER)`)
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
    return {
      handoffId: r.handoff,
      version: r.version,
      seconds: r.seconds,
      durationMin: r.minutes,
      grams: r.grams,
      warning: r.warning,
      layerHeight,
      nozzle,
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
      return { j, r, receipt: project(j, r) }
    }
    // Stream outside the SQLite write transaction, then recheck the row and file identity.
    const before = candidate()
    const path = join(realpathSync(ctx.dataDir), 'models', before.j.model_id + '.stl')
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
