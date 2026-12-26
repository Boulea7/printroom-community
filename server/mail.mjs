import { randomInt, createHash, randomUUID } from 'node:crypto'
import nodemailer from 'nodemailer'
import { z } from 'zod'

const titles = new Map(
  Object.entries({
    queued: '任务已排队',
    ready: '任务已审核',
    held: '任务已暂缓',
    released: '任务已恢复排队',
    awaiting_pickup: '清台完成，等待自取',
    awaiting_shipping: '清台完成，等待寄出',
    delivered: '机主已登记交付',
    printing: '打印已开始',
    paused: '打印已暂停',
    awaiting_clear: '打印结束，等待清台',
    completed: '已清台，任务完成',
    failed: '打印未完成',
    cancelled: '任务已取消',
    changed: '队列已调整',
  }),
)
const digest = (value) => createHash('sha256').update(value).digest('hex')
const valid = (address) => z.email().max(254).safeParse(address).success
const fail = (statusCode, message) => {
  throw Object.assign(new Error(message), { statusCode })
}

export function transportFromEnv(env = process.env) {
  const {
    PRINTROOM_SMTP_HOST: host,
    PRINTROOM_SMTP_PORT,
    PRINTROOM_SMTP_USER: user,
    PRINTROOM_SMTP_PASS: pass,
    PRINTROOM_SMTP_FROM: from,
  } = env
  const port = Number(PRINTROOM_SMTP_PORT || 465)
  if (!host || !user || !pass || !valid(from) || ![465, 587].includes(port)) return null
  const client = nodemailer.createTransport({
    host,
    port,
    // Use Nodemailer's non-FQDN greeting even when the machine has a private DNS suffix.
    name: '[127.0.0.1]',
    auth: { user, pass },
    secure: port === 465,
    requireTLS: true,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
    disableFileAccess: true,
    disableUrlAccess: true,
    logger: false,
    debug: false,
  })
  return (message) => client.sendMail({ ...message, from })
}

export default async function register(app, ctx) {
  const { db, config } = ctx
  const send = config.mailSend === undefined ? transportFromEnv() : config.mailSend
  const now = config.mailClock || Date.now
  const pending = new Map()
  db.exec(`
    CREATE TABLE IF NOT EXISTS print_notifications(
      id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, title TEXT NOT NULL,
      body TEXT NOT NULL, created_at INTEGER NOT NULL, seen INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS messages_by_owner ON print_notifications(user_id,id DESC);
    CREATE TABLE IF NOT EXISTS verified_email(user_id INTEGER PRIMARY KEY,address_hash TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS verify_requests(user_id INTEGER,address_hash TEXT,at INTEGER);
    CREATE TABLE IF NOT EXISTS mail_outbox(
      id INTEGER PRIMARY KEY, address_hash TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
      due INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending', message_id TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS mail_ready ON mail_outbox(status,due);
    CREATE TABLE IF NOT EXISTS latest_notice(
      user_id INTEGER, job_hash TEXT, notice_id INTEGER, PRIMARY KEY(user_id,job_hash)
    );
    CREATE TRIGGER IF NOT EXISTS print_email_changed AFTER UPDATE OF email ON users
      WHEN old.email IS NOT new.email BEGIN
        DELETE FROM verified_email WHERE user_id=new.id;
      END;
    CREATE TRIGGER IF NOT EXISTS print_mail_preference_changed AFTER UPDATE OF email,notify,disabled ON users
      WHEN old.email IS NOT new.email OR (old.notify=1 AND new.notify=0) OR (old.disabled=0 AND new.disabled=1)
      BEGIN
        UPDATE mail_outbox SET status='skipped'
          WHERE status='pending' AND id IN (SELECT id FROM print_notifications WHERE user_id=new.id);
      END;
  `)
  const account = (id) => db.prepare('SELECT email,notify,disabled FROM users WHERE id=?').get(id)
  const verified = (id, email) =>
    valid(email) &&
    Boolean(
      db.prepare('SELECT 1 FROM verified_email WHERE user_id=? AND address_hash=?').get(id, digest(email)),
    )
  const eligible = (id, user) => user && !user.disabled && user.notify && verified(id, user.email)

  ctx.notify = (id, event, details = {}) => {
    const user = account(id)
    if (!user || user.disabled) return
    const title = titles.get(event) || '打印任务有更新'
    // Compose only from known states, numbers and an opaque machine-generated suffix.
    const suffix = String(details.jobId || '').slice(-8)
    const reference = /^[a-z0-9_-]{1,8}$/i.test(suffix) ? '任务尾号 ' + suffix + '。' : ''
    let body = reference
    if (
      ['queued', 'released', 'changed', 'ready'].includes(event) &&
      Number.isFinite(details.waitMin) &&
      details.waitMin >= 0
    )
      body += '预计等待 ' + Math.ceil(details.waitMin) + ' 分钟，实际以设备和清台进度为准。'
    if (
      ['queued', 'released', 'printing'].includes(event) &&
      Number.isFinite(details.durationMin) &&
      details.durationMin > 0
    )
      body += '预计打印 ' + Math.ceil(details.durationMin) + ' 分钟。'
    if (event === 'awaiting_clear') body += '请等待管理员确认取件和清台。'
    if (event === 'held') body += '任务暂不参与排队，请打开任务详情查看原因。'
    if (event === 'awaiting_pickup') body += '请与机主约定取件时间。'
    if (event === 'awaiting_shipping') body += '请与机主私下确认寄送安排。'
    if (event === 'delivered') body += '自取件已取走或快递件已寄出。快递签收情况以物流信息为准。'
    body += '详情见 Printroom 的打印队列。'
    const jobKey = details.jobId ? digest(String(details.jobId)) : null
    if (
      jobKey &&
      db
        .prepare(
          `SELECT 1 FROM latest_notice l
        JOIN print_notifications n ON n.id=l.notice_id
        WHERE l.user_id=? AND l.job_hash=? AND n.title=? AND n.body=?`,
        )
        .get(id, jobKey, title, body)
    )
      return

    const at = now()
    db.exec('SAVEPOINT print_notice')
    try {
      const notice = db
        .prepare('INSERT INTO print_notifications(user_id,title,body,created_at) VALUES(?,?,?,?)')
        .run(id, title, body, at)
      if (jobKey) {
        db.prepare(
          `UPDATE mail_outbox SET status='superseded'
          WHERE status='pending' AND id=(SELECT notice_id FROM latest_notice WHERE user_id=? AND job_hash=?)`,
        ).run(id, jobKey)
        db.prepare('INSERT OR REPLACE INTO latest_notice(user_id,job_hash,notice_id) VALUES(?,?,?)').run(
          id,
          jobKey,
          notice.lastInsertRowid,
        )
      }
      if (send && eligible(id, user)) {
        const recent = db
          .prepare(
            `SELECT COUNT(*) AS n FROM mail_outbox o INNER JOIN print_notifications n ON n.id=o.id
          WHERE n.user_id=? AND n.created_at>?`,
          )
          .get(id, at - 3600000)
        if (recent.n < 30)
          db.prepare('INSERT INTO mail_outbox(id,address_hash,due,message_id) VALUES(?,?,?,?)').run(
            notice.lastInsertRowid,
            digest(user.email),
            at,
            '<' + randomUUID() + '@printroom.local>',
          )
      }
      db.exec('RELEASE print_notice')
    } catch (err) {
      db.exec('ROLLBACK TO print_notice; RELEASE print_notice')
      throw err
    }
  }

  app.get('/api/notifications', async (req) => {
    const id = req.user.id
    const rows = db
      .prepare(
        'SELECT id,title,body,created_at,seen FROM print_notifications WHERE user_id=? ORDER BY id DESC LIMIT 100',
      )
      .all(id)
    return {
      notifications: rows.map((row) => ({
        id: row.id,
        title: row.title,
        body: row.body,
        createdAt: new Date(row.created_at).toISOString(),
        read: Boolean(row.seen),
      })),
      emailEnabled: Boolean(send),
      emailVerified: verified(id, account(id)?.email),
    }
  })
  app.post('/api/notifications/read', async (req) => {
    const id = req.body?.id
    if (id === undefined)
      db.prepare('UPDATE print_notifications SET seen=1 WHERE user_id=? AND seen=0').run(req.user.id)
    else if (Number.isSafeInteger(id))
      db.prepare('UPDATE print_notifications SET seen=1 WHERE user_id=? AND id=?').run(req.user.id, id)
    else fail(400, '通知编号无效')
    return { ok: true }
  })
  app.post('/api/notifications/verify/request', async (req) => {
    if (!send) fail(503, '管理员尚未配置发信服务')
    const id = req.user.id
    const email = account(id)?.email
    if (!valid(email)) fail(400, '请先保存一个有效邮箱')
    if (verified(id, email)) return { ok: true, emailVerified: true }
    const at = now()
    const key = digest(email.toLowerCase())
    db.prepare('DELETE FROM verify_requests WHERE at<=?').run(at - 3600000)
    const counts = db
      .prepare(
        `SELECT count(*) AS total,
      count(CASE WHEN user_id=? OR address_hash=? THEN 1 END) AS matching,
      max(CASE WHEN user_id=? OR address_hash=? THEN at END) AS last FROM verify_requests`,
      )
      .get(id, key, id, key)
    if (counts.total >= 50 || counts.matching >= 4 || (counts.last !== null && at - counts.last < 60000))
      fail(429, '验证码请求过于频繁，请稍后再试')
    db.prepare('INSERT INTO verify_requests(user_id,address_hash,at) VALUES(?,?,?)').run(id, key, at)
    for (const [uid, item] of pending) if (item.expires <= at) pending.delete(uid)
    const challenge = {
      email,
      expires: at + 600000,
      left: 5,
      code: String(randomInt(100000, 1000000)),
    }
    pending.set(id, challenge)
    try {
      await send({
        to: email,
        subject: 'Printroom 邮箱验证',
        text:
          '你的 Printroom 验证码为 ' +
          challenge.code +
          '，10 分钟内有效。请勿转发。若非本人操作，请忽略此邮件。',
      })
    } catch {
      if (pending.get(id) === challenge) pending.delete(id)
      fail(503, '验证邮件发送失败，请稍后重试或联系管理员')
    }
    return { ok: true, emailVerified: false }
  })
  app.post('/api/notifications/verify', async (req) => {
    const id = req.user.id
    const challenge = pending.get(id)
    if (!challenge || challenge.expires <= now() || account(id)?.email !== challenge.email) {
      pending.delete(id)
      fail(400, '请重新获取验证码')
    }
    if (req.body?.code !== challenge.code) {
      if (--challenge.left <= 0) pending.delete(id)
      fail(400, '验证码无效')
    }
    pending.delete(id)
    db.prepare('INSERT OR REPLACE INTO verified_email(user_id,address_hash) VALUES(?,?)').run(
      id,
      digest(challenge.email),
    )
    return { ok: true, emailVerified: true }
  })

  // Persistent lease recovers unfinished sends after a process restart.
  let running = null,
    stopped = false
  async function drain() {
    if (!send) return
    for (let i = 0; i < 20 && !stopped; i++) {
      const at = now()
      const row = db
        .prepare(
          `UPDATE mail_outbox SET due=?,attempts=attempts+1
        WHERE id=(SELECT id FROM mail_outbox WHERE status='pending' AND due<=? ORDER BY due,id LIMIT 1)
        RETURNING *`,
        )
        .get(at + 180000, at)
      if (!row) return
      const notice = db.prepare('SELECT * FROM print_notifications WHERE id=?').get(row.id)
      const user = notice && account(notice.user_id)
      let status = 'skipped',
        due = at
      if (
        notice &&
        eligible(notice.user_id, user) &&
        digest(user.email) === row.address_hash &&
        at - notice.created_at < 86400000
      ) {
        if (row.attempts > 4) status = 'failed'
        else
          try {
            await send({
              to: user.email,
              subject: 'Printroom · ' + notice.title,
              messageId: row.message_id,
              text: notice.title + '。' + notice.body + '\n\n如需停止邮件提醒，请在账户设置中关闭邮件通知。',
            })
            status = 'sent'
          } catch {
            status = row.attempts >= 4 ? 'failed' : 'pending'
            due = now() + [60000, 300000, 1800000, 0][row.attempts - 1]
          }
      }
      db.prepare("UPDATE mail_outbox SET status=?,due=? WHERE id=? AND attempts=? AND status='pending'").run(
        status,
        due,
        row.id,
        row.attempts,
      )
    }
  }
  ctx.flushMail = () => {
    if (!running)
      running = drain().finally(() => {
        running = null
      })
    return running
  }
  const timer =
    send &&
    !config.manualMail &&
    setInterval(() => {
      ctx.flushMail().catch(() => app.log.error('通知队列暂不可用'))
    }, 5000).unref()
  app.addHook('onClose', async () => {
    stopped = true
    if (timer) clearInterval(timer)
    if (running) await running
    pending.clear()
  })
}
