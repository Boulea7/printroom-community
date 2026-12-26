import { randomBytes, createHash } from 'node:crypto'
import { z } from 'zod'
import { durations, memberShareText, shareLimit } from '../src/chat/share-text.mjs'

const digest = (key) => createHash('sha256').update(key).digest('hex')
const create = z.strictObject({
  text: z.string().max(shareLimit).min(1),
  hours: z.literal(durations),
  confirmed: z.literal(true),
})
const view = z.strictObject({ key: z.string().regex(/^[a-zA-Z0-9_-]{43}$/) })
const revoke = z.strictObject({ id: z.string().regex(/^[a-f0-9]{32}$/) })
const unavailable = '链接无效、已撤销或已过期。'

function fail(statusCode, message) {
  throw Object.assign(new Error(message), { statusCode })
}

export default async function register(app, { db }) {
  db.exec(
    'CREATE TABLE IF NOT EXISTS shared_conversations (' +
      'id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, ' +
      'digest TEXT UNIQUE NOT NULL, body TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL);' +
      'CREATE INDEX IF NOT EXISTS shares_by_owner ON shared_conversations(user_id);' +
      'CREATE INDEX IF NOT EXISTS shares_by_expiry ON shared_conversations(expires_at);' +
      'CREATE TRIGGER IF NOT EXISTS revoke_disabled_shares AFTER UPDATE OF disabled ON users WHEN NEW.disabled=1 ' +
      'BEGIN DELETE FROM shared_conversations WHERE user_id=NEW.id; END;',
  )
  const expired = db.prepare('DELETE FROM shared_conversations WHERE expires_at<=?')
  const cleanup = () => expired.run(Date.now())
  cleanup()
  const timer = setInterval(cleanup, 3600000).unref()
  app.addHook('onClose', async () => clearInterval(timer))
  const namespace = db.prepare('SELECT history_id FROM history_namespaces WHERE user_id=?')
  function account(req) {
    const owner = req.user.id
    const history = namespace.get(owner)?.history_id
    if (!history || history !== req.headers['x-printroom-history'] || req.headers.authorization !== undefined)
      fail(403, '当前登录账号已变化，请刷新页面。')
    return owner
  }
  // A hash grants no access by itself. The separate management id can only revoke.
  const add = db.prepare(
    'INSERT INTO shared_conversations(id,user_id,digest,body,created_at,expires_at) ' +
      'SELECT ?,?,?,?,?,? WHERE (SELECT count(*) FROM shared_conversations WHERE user_id=?)<20',
  )
  const own = db.prepare(
    'SELECT id,substr(body,1,48) AS preview,created_at AS createdAt,expires_at AS expiresAt ' +
      'FROM shared_conversations WHERE user_id=? AND expires_at>? ORDER BY created_at DESC,id',
  )
  const read = db.prepare(
    'SELECT body AS text,expires_at AS expiresAt FROM shared_conversations WHERE digest=? AND expires_at>?',
  )
  const remove = db.prepare('DELETE FROM shared_conversations WHERE user_id=? AND id=?')
  const path = '/api/shared-conversations'
  app.get(path, async (req) => ({ items: own.all(account(req), Date.now()) }))
  app.post(
    path,
    { bodyLimit: 100000, config: { rateLimit: { max: 30, timeWindow: 60000 } } },
    async (req) => {
      const owner = account(req)
      const parsed = create.safeParse(req.body)
      if (!parsed.success) fail(400, '请核对文字、有效期和分享确认。')
      const { text, hours } = parsed.data
      if (memberShareText(text, req.user.username) !== text) fail(400, '请先隐藏可能敏感的内容，再确认分享。')
      const key = randomBytes(32).toString('base64url')
      const id = randomBytes(16).toString('hex')
      const now = Date.now()
      const expiresAt = now + hours * 3600000
      expired.run(now)
      if (!add.run(id, owner, digest(key), text, now, expiresAt, owner).changes)
        fail(409, '已有 20 条有效链接，请先撤销不再使用的链接。')
      return { key, id, expiresAt }
    },
  )
  // Never put the link key in a request path, query string or access log.
  app.post(
    path + '/view',
    { bodyLimit: 256, config: { rateLimit: { max: 90, timeWindow: 60000 } } },
    async (req) => {
      account(req)
      const parsed = view.safeParse(req.body)
      const row = parsed.success && read.get(digest(parsed.data.key), Date.now())
      if (!row) fail(404, unavailable)
      return row
    },
  )
  app.post(path + '/revoke', { bodyLimit: 256 }, async (req) => {
    const owner = account(req)
    const parsed = revoke.safeParse(req.body)
    if (!parsed.success || !remove.run(owner, parsed.data.id).changes) fail(404, unavailable)
    return { ok: true }
  })
}
