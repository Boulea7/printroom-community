import { createHash, randomUUID } from 'node:crypto'
import { z } from 'zod'
import { defaultCatalog } from '../src/catalog.mjs'
import { estimate, fitWarning, materialWarning } from '../src/preview-settings.mjs'

const id = z.string().trim().min(1).max(160)
const duration = z
  .number()
  .int()
  .min(1)
  .max(60 * 24 * 30)
const settingsSchema = z
  .object({
    materialIds: z.array(id).min(1).max(16),
    layerHeight: z.number().min(0.04).max(0.48),
    nozzle: z.number().refine((v) => [0.2, 0.4, 0.6, 0.8].includes(v)),
    infill: z.number().min(0).max(100),
    walls: z.number().int().min(1).max(20),
    supports: z.boolean(),
    copies: z.number().int().min(1).max(100),
    scale: z.number().min(1).max(1000),
    notes: z.string().trim().max(2000).optional(),
  })
  .strict()
const submission = z
  .object({
    title: z
      .string()
      .trim()
      .min(1)
      .max(120)
      .regex(/^[^\u0000-\u001f\u007f]+$/),
    modelId: id,
    private: z.boolean().default(false),
    settings: settingsSchema,
    durationMin: duration.optional(),
    delivery: z.enum(['pickup', 'shipping']).default('pickup'),
  })
  .strict()
const mutation = z
  .object({
    action: z.enum([
      'approve',
      'start',
      'finish',
      'clear',
      'cancel',
      'fail',
      'pause',
      'resume',
      'reorder',
      'handoff',
      'hold',
      'release',
      'deliver',
    ]),
    durationMin: duration.optional(),
    position: z.number().int().positive().optional(),
    direction: z.enum(['up', 'down']).optional(),
    confirmed: z.boolean().optional(),
    reason: z
      .string()
      .trim()
      .min(1)
      .max(120)
      .regex(/^[^\u0000-\u001f\u007f]+$/)
      .optional(),
  })
  .strict()
const occupied = ['printing', 'paused', 'awaiting_clear']
const pending = ['queued', 'ready']
const turnAround = 10
const now = () => new Date().toISOString()
const admin = (user) => user?.role === 'admin'
function fail(statusCode, message) {
  throw Object.assign(new Error(message), { statusCode })
}

function validateJob(ctx, device, model, settings) {
  const { materialIds } = settings
  if (new Set(materialIds).size !== materialIds.length) fail(400, '请去掉重复选中的材料')
  const modelIssue = fitWarning(model, settings, device)
  if (modelIssue) fail(400, modelIssue)
  const inventory = ctx.assets()
  if (!inventory.connected) fail(409, '库存未连接，请联系管理员核对材料')
  const selected = materialIds.map((key) => inventory.materials.find((m) => m.id === key))
  if (selected.some((m) => !m?.available || !(m.grams > 0))) fail(409, '选中的材料已不可用，请刷新库存')
  const materialIssue = materialWarning(selected, settings, device)
  if (materialIssue) fail(400, materialIssue)
}

function actions(row, user, first, busy) {
  const list = []
  if (row.handoff_lock) return list
  if (pending.includes(row.status)) {
    if (admin(user) || (row.user_id === user.id && !row.handoff_id)) list.push('cancel')
    if (admin(user)) {
      list.push('reorder', 'hold')
      if (row.status === 'queued') list.push('approve')
      if (row.status === 'ready' && first) {
        if (!busy) list.push('handoff')
        list.push('start')
      }
    }
  } else if (row.status === 'held') {
    if (admin(user) || row.user_id === user.id) list.push('cancel')
    if (admin(user)) list.push('release')
  } else if (admin(user)) {
    if (row.status === 'completed' && ['awaiting_pickup', 'awaiting_shipping'].includes(row.delivery_status))
      list.push('deliver')
    if (row.status === 'printing') list.push('pause', 'finish', 'fail')
    if (row.status === 'paused') list.push('resume', 'finish', 'fail')
    if (row.status === 'awaiting_clear' && !busy) list.push('clear')
  }
  return list
}

function remaining(row, printer, time) {
  if (row.status === 'awaiting_clear') return 0
  if (
    occupied.includes(row.status) &&
    printer.connected &&
    ['printing', 'paused'].includes(printer.state) &&
    Number.isFinite(printer.remainingMin) &&
    printer.remainingMin >= 0
  )
    return Math.ceil(printer.remainingMin)
  const elapsed = row.status === 'printing' ? Math.max(0, time - Date.parse(row.started_at)) : 0
  return Math.max(1, Math.ceil(row.duration - ((row.elapsed_ms || 0) + elapsed) / 60000))
}

export default async function register(app, ctx) {
  const { db } = ctx
  const device = (ctx.catalog ?? defaultCatalog).active
  if (
    !device?.id ||
    !['manual', 'h3c', 'display'].includes(device.support) ||
    (device.support === 'h3c' && device.id !== 'h3c')
  )
    throw Error('队列未识别当前打印机配置')
  const maxActiveJobs = Number(ctx.config?.maxActiveJobs ?? process.env.PRINTROOM_MAX_ACTIVE_JOBS ?? 3)
  if (!Number.isInteger(maxActiveJobs) || maxActiveJobs < 1 || maxActiveJobs > 100)
    throw new Error('PRINTROOM_MAX_ACTIVE_JOBS 须为 1 到 100 的整数')
  db.exec(`
    CREATE TABLE IF NOT EXISTS jobs (
      id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), model_id TEXT NOT NULL,
      title TEXT NOT NULL, private INTEGER NOT NULL, settings TEXT NOT NULL, delivery TEXT NOT NULL,
      status TEXT NOT NULL, rank INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
      duration INTEGER NOT NULL, estimated INTEGER NOT NULL, started_at TEXT, elapsed_ms INTEGER DEFAULT 0,
      failed_pending INTEGER DEFAULT 0, handoff_lock INTEGER DEFAULT 0
    );
    CREATE UNIQUE INDEX IF NOT EXISTS jobs_one_bed ON jobs((1))
      WHERE status IN ('printing','paused','awaiting_clear');
    CREATE INDEX IF NOT EXISTS jobs_queue ON jobs(status,rank);
    CREATE TABLE IF NOT EXISTS job_submissions (
      user_id INTEGER NOT NULL, key TEXT NOT NULL, fingerprint TEXT NOT NULL, job_id TEXT NOT NULL REFERENCES jobs(id),
      PRIMARY KEY (user_id,key)
    );
    CREATE TABLE IF NOT EXISTS job_events (
      id INTEGER PRIMARY KEY, job_id TEXT NOT NULL REFERENCES jobs(id), actor_id INTEGER NOT NULL,
      action TEXT NOT NULL, at TEXT NOT NULL
    );
  `)
  const columns = new Set(
    db
      .prepare('PRAGMA table_info(jobs)')
      .all()
      .map((c) => c.name),
  )
  for (const name of ['handoff_id', 'hold_reason', 'delivery_status', 'delivered_at']) {
    if (!columns.has(name)) db.exec('ALTER TABLE jobs ADD COLUMN ' + name + ' TEXT')
  }
  // All installations predating the catalog were H3C-only.
  if (!columns.has('printer_id'))
    db.exec("ALTER TABLE jobs ADD COLUMN printer_id TEXT NOT NULL DEFAULT 'h3c'")
  const mismatch = db.prepare(`SELECT 1 FROM jobs WHERE printer_id<>? AND
    status IN ('printing','paused','awaiting_clear','queued','ready','held') LIMIT 1`)
  if (mismatch.get(device.id))
    throw Error('旧机型仍有排队、暂缓或占台任务。请使用独立数据目录，或回原机型完成处理后再切换。')
  // The adapter only prepares a local package. Discard stale reservations after a restart.
  db.exec('UPDATE jobs SET handoff_lock=0 WHERE handoff_lock=1')
  const rowById = db.prepare('SELECT * FROM jobs WHERE id=?')
  const active = db.prepare(`SELECT j.*, u.username FROM jobs j JOIN users u ON j.user_id=u.id
    WHERE j.status IN ('printing','paused','awaiting_clear','queued','ready')
    ORDER BY CASE WHEN j.status IN ('queued','ready') THEN 1 ELSE 0 END, j.rank, j.rowid`)
  const unresolved = db.prepare(`SELECT j.*, u.username FROM jobs j JOIN users u ON j.user_id=u.id
    WHERE (j.status='held' OR j.delivery_status IN ('awaiting_pickup','awaiting_shipping'))
    AND (j.user_id=? OR ?=1) ORDER BY j.updated_at DESC,j.rowid DESC`)
  const activeCount = db.prepare(`SELECT count(*) AS n FROM jobs WHERE user_id=?
    AND status IN ('queued','ready','held','printing','paused','awaiting_clear')`)
  const history = db.prepare(`SELECT j.*, u.username FROM jobs j JOIN users u ON j.user_id=u.id
    WHERE j.status IN ('completed','cancelled','failed') AND (j.user_id=? OR ?=1)
    AND (j.delivery_status IS NULL OR j.delivery_status='delivered')
    ORDER BY (j.id=?) DESC, j.updated_at DESC,j.rowid DESC LIMIT ?`)
  function atomic(fn) {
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

  function queue(user, focusId = null, activeOnly = false, recent = 100) {
    if (!user) fail(401, '请先登录')
    const rows = active.all()
    const printer = ctx.printer()
    const busy = printer.connected && ['printing', 'paused', 'error'].includes(printer.state)
    const external = busy && !occupied.includes(rows[0]?.status)
    let wait = external ? Math.max(0, Math.ceil(printer.remainingMin || 0)) + turnAround : 0
    const time = Date.now()
    function present(row, index) {
      const own = user.id === row.user_id
      const view = own || admin(user)
      const hidden = !!row.private && !view
      const current = index < rows.length
      const left = current ? remaining(row, printer, time) : 0
      const out = {
        id: row.id,
        printerId: row.printer_id,
        title: hidden ? '私密任务' : row.title,
        private: !!row.private,
        status: row.status,
        position: current ? index + 1 : null,
        durationMin: row.duration,
        remainingMin: left,
        waitMin: current ? wait : 0,
        own,
        actions: actions(row, user, index === 0, busy),
        estimated: !!row.estimated,
      }
      if (!hidden) {
        out.createdAt = row.created_at
        out.owner = row.username
        out.settings = JSON.parse(row.settings)
        if (!view) delete out.settings.notes
      }
      if (view) {
        out.modelId = row.model_id
        out.delivery = row.delivery
        if (row.status === 'held') out.holdReason = row.hold_reason
        if (row.delivery_status) out.deliveryStatus = row.delivery_status
        if (row.delivered_at) out.deliveredAt = row.delivered_at
        out.failedPending = !!row.failed_pending
        if (admin(user) && row.handoff_id && row.status === 'ready') out.handoffId = row.handoff_id
        out.updatedAt = row.updated_at
      }
      if (current) wait += left + turnAround
      return out
    }
    const scope = [user.id, Number(admin(user))]
    const jobs = (
      activeOnly ? rows : rows.concat(unresolved.all(...scope), history.all(...scope, focusId, recent))
    ).map(present)
    return { jobs, waitMin: wait, estimated: wait > 0, turnaroundMin: turnAround, maxActiveJobs }
  }
  ctx.jobs = queue
  app.get('/api/jobs', async (req) => {
    const { active, recent } = req.query
    if (active !== undefined && !['0', '1'].includes(active)) fail(400, 'active 只能为 0 或 1')
    if (recent !== undefined && (typeof recent !== 'string' || !/^(?:[0-9]{1,2}|100)$/.test(recent)))
      fail(400, 'recent 应为 0 到 100 的整数')
    return queue(req.user, null, active === '1', Number(recent ?? 100))
  })

  function publish(actor, jobId, action, event) {
    db.prepare('INSERT INTO job_events(job_id,actor_id,action,at) VALUES (?,?,?,?)').run(
      jobId,
      actor.id,
      action,
      now(),
    )
    const job = queue(actor, jobId).jobs.find((j) => j.id === jobId)
    const ownerId = rowById.get(jobId).user_id
    if (event)
      ctx.notify(ownerId, event, {
        jobId,
        title: job.title,
        status: job.status,
        waitMin: job.waitMin,
        durationMin: job.durationMin,
      })
    return { job }
  }

  app.post('/api/jobs', async (req) => {
    if (!req.user) fail(401, '请先登录')
    const input = submission.safeParse(req.body)
    if (!input.success) fail(400, '请检查标题、模型、材料、层高、壁数、份数和缩放百分比')
    const j = input.data
    if (device.support === 'display') fail(409, '此设备仅供展示，不能提交打印任务')
    const expectedPrinter = req.headers['x-printroom-printer']
    if (expectedPrinter !== undefined && expectedPrinter !== device.id)
      fail(409, '活动机型与预览时不一致，请刷新并重新核对打印参数')
    const key = req.headers['idempotency-key']
    if (key !== undefined && !/^[A-Za-z0-9_-]{1,100}$/.test(key)) fail(400, '请求标识格式有误')
    const fingerprint = createHash('sha256').update(JSON.stringify(j)).digest('hex')
    if (key) {
      const prev = db.prepare('SELECT * FROM job_submissions WHERE user_id=? AND key=?').get(req.user.id, key)
      if (prev) {
        if (prev.fingerprint !== fingerprint) fail(409, '请求标识已用于不同任务')
        const job = queue(req.user).jobs.find((r) => r.id === prev.job_id)
        if (!job) fail(409, '任务已提交并归档，请勿重复排队')
        if (expectedPrinter !== undefined && job.printerId !== expectedPrinter)
          fail(409, '请求标识已用于其他机型，请核对原任务')
        return { job }
      }
    }
    const model = ctx.model({ ...req.user, role: 'member' }, j.modelId)
    validateJob(ctx, device, model, j.settings)
    return atomic(() => {
      const rows = active.all()
      if (activeCount.get(req.user.id).n >= maxActiveJobs)
        fail(409, `每个账号同时最多排 ${maxActiveJobs} 个任务，含暂缓任务`)
      const jobId = randomUUID()
      const date = now()
      db.prepare(
        `INSERT INTO jobs(id,user_id,model_id,title,private,settings,delivery,status,
        rank,created_at,updated_at,duration,estimated,printer_id) VALUES(?,?,?,?,?,?,?,'queued',?,?,?,?,?,?)`,
      ).run(
        jobId,
        req.user.id,
        j.modelId,
        j.title,
        Number(j.private),
        JSON.stringify(j.settings),
        j.delivery,
        (rows.at(-1)?.rank || 0) + 1,
        date,
        date,
        j.durationMin ?? estimate(model, j.settings),
        Number(!j.durationMin),
        device.id,
      )
      if (key)
        db.prepare('INSERT INTO job_submissions VALUES(?,?,?,?)').run(req.user.id, key, fingerprint, jobId)
      return publish(req.user, jobId, 'submit', 'queued')
    })
  })

  app.post('/api/jobs/:id/action', async (req) => {
    const user = req.user
    if (!user) fail(401, '请先登录')
    const jobId = req.params.id
    const input = mutation.safeParse(req.body)
    if (!input.success) fail(400, '请检查操作及参数')
    const { action, durationMin, position, direction, confirmed } = input.data
    if (!admin(user) && action !== 'cancel') fail(403, '仅管理员可执行此操作')
    const result = atomic(() => {
      const row = rowById.get(jobId)
      if (!row || (!admin(user) && row.user_id !== user.id)) fail(404, '找不到该任务')
      const rows = active.all()
      const printer = ctx.printer()
      const busy = printer.connected && ['printing', 'paused', 'error'].includes(printer.state)
      if (!actions(row, user, rows[0]?.id === jobId, busy).includes(action))
        fail(409, '当前状态不允许此操作，请刷新并核对队首、打印机与清台状态')
      if (['clear', 'start', 'handoff', 'deliver'].includes(action) && !confirmed)
        fail(400, '请明确确认设备与任务的实际状态')
      if (action === 'deliver') {
        const date = now()
        db.prepare("UPDATE jobs SET delivery_status='delivered',delivered_at=?,updated_at=? WHERE id=?").run(
          date,
          date,
          jobId,
        )
        return publish(user, jobId, action, 'delivered')
      }
      if (action === 'hold') {
        if (!input.data.reason) fail(400, '请填写暂缓原因，限 120 字')
        db.prepare("UPDATE jobs SET status='held',hold_reason=?,updated_at=?,handoff_id=NULL WHERE id=?").run(
          input.data.reason,
          now(),
          jobId,
        )
        return publish(user, jobId, action, 'held')
      }
      if (action === 'release') {
        db.prepare("UPDATE jobs SET status='queued',hold_reason=NULL,rank=?,updated_at=? WHERE id=?").run(
          (rows.at(-1)?.rank || 0) + 1,
          now(),
          jobId,
        )
        return publish(user, jobId, action, 'released')
      }
      if (['approve', 'handoff', 'start'].includes(action)) {
        if (device.support === 'display' || row.printer_id !== device.id) fail(409, '任务与当前机型不匹配')
        if (db.prepare('SELECT disabled FROM users WHERE id=?').get(row.user_id)?.disabled) {
          fail(409, '提交人已停用，请联系管理员核对后取消任务')
        }
        validateJob(ctx, device, ctx.model(user, row.model_id), JSON.parse(row.settings))
      }
      if (action === 'reorder') {
        const line = rows.filter((r) => pending.includes(r.status))
        const from = line.findIndex((r) => r.id === jobId)
        const to = position ? position - 1 : direction ? from + (direction === 'up' ? -1 : 1) : -1
        if (to < 0 || to >= line.length || line.some((r) => r.handoff_lock))
          fail(409, '请指定等待队列中的有效位置')
        line.splice(to, 0, ...line.splice(from, 1))
        const setRank = db.prepare('UPDATE jobs SET rank=?,updated_at=?,handoff_id=NULL WHERE id=?')
        line.forEach((r, i) => setRank.run(i + 1, now(), r.id))
        return publish(user, jobId, action, 'changed')
      }
      if (action === 'handoff') {
        const path = ctx.modelPath(user, row.model_id)
        const model = ctx.model(user, row.model_id)
        const job = queue(user).jobs[0]
        db.prepare('UPDATE jobs SET handoff_lock=1,handoff_id=NULL WHERE id=?').run(jobId)
        return { path, job: { ...job, format: model.format, model } }
      }
      if (action === 'start' && printer.connected && printer.state !== 'printing') {
        fail(409, '设备尚未报告打印中，请先在现场确认开打并等待状态刷新')
      }
      const date = now()
      const next = {
        approve: 'ready',
        start: 'printing',
        pause: 'paused',
        resume: 'printing',
        finish: 'awaiting_clear',
        fail: 'awaiting_clear',
        clear: row.failed_pending ? 'failed' : 'completed',
        cancel: 'cancelled',
      }[action]
      const deliveryStatus =
        next === 'completed' ? (row.delivery === 'shipping' ? 'awaiting_shipping' : 'awaiting_pickup') : null
      const elapsed =
        row.elapsed_ms +
        (row.status === 'printing' ? Math.max(0, Date.parse(date) - Date.parse(row.started_at)) : 0)
      const updateDuration = durationMin && ['approve', 'start'].includes(action)
      db.prepare(
        `UPDATE jobs SET status=?,updated_at=?,started_at=?,elapsed_ms=?,failed_pending=?,
        duration=?,estimated=?,delivery_status=?,hold_reason=NULL WHERE id=?`,
      ).run(
        next,
        date,
        next === 'printing' ? date : null,
        elapsed,
        Number(action === 'fail'),
        updateDuration ? durationMin : row.duration,
        updateDuration ? 0 : row.estimated,
        deliveryStatus,
        jobId,
      )
      return publish(user, jobId, action, action === 'fail' ? 'failed' : (deliveryStatus ?? next))
    })
    if (action !== 'handoff') return result
    try {
      const response = await ctx.dispatch(result.job, result.path)
      return atomic(() => {
        db.prepare('UPDATE jobs SET handoff_lock=0,handoff_id=? WHERE id=?').run(
          response.handoffId ?? null,
          jobId,
        )
        return {
          ...publish(user, jobId, action, null),
          handoff: {
            dispatched: !!response.dispatched,
            mode: response.mode,
            handoffId: response.handoffId,
            message: response.message,
          },
        }
      })
    } finally {
      db.prepare('UPDATE jobs SET handoff_lock=0 WHERE id=? AND handoff_lock=1').run(jobId)
    }
  })
}
