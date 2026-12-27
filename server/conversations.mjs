import { randomBytes } from 'node:crypto'
import { z } from 'zod'
import { conversationSnapshot } from '../src/chat-history.mjs'

const lifetime = 30 * 86400000
const id = z.string().regex(/^[a-f0-9]{32}$/)
const revision = z.int().positive()
const reference = z.string().regex(/^[\w-]{1,128}$/)
const order = z.int().nonnegative()
const modelId = reference.nullish()
const settings = z.strictObject({
  layerHeight: z.number().optional(),
  nozzle: z.number().optional(),
  infill: z.number().optional(),
  walls: z.number().optional(),
  copies: z.number().optional(),
  scale: z.number().optional(),
  supports: z.boolean().optional(),
  materialIds: z.array(reference).max(16).optional(),
})
const messages = z
  .array(
    z.strictObject({
      key: order,
      role: z.enum(['assistant', 'user']),
      content: z.string().max(16000),
      provider: z.enum(['codex', 'claude', 'local']),
      revisionId: order.optional(),
      codexMode: z.enum(['cli', 'api']).optional(),
      localReason: z.string().max(240).optional(),
      boxAxisMm: z.number().positive().optional(),
      modelOperation: z.enum(['edit', 'box', 'tag', 'pad']).optional(),
      previewHex: z
        .string()
        .regex(/^#[0-9a-f]{6}$/i)
        .optional(),
      warning: z.string().max(800).optional(),
      settings: settings.optional(),
      modelId,
      sourceModelId: modelId,
    }),
  )
  .min(1)
  .max(80)
const snapshotSchema = z.strictObject({
  id,
  title: z.string().max(80),
  titleLocked: z.boolean().optional(),
  project: z.string().max(32).optional(),
  updatedAt: z.number(),
  pinned: z.boolean(),
  archived: z.boolean(),
  private: z.boolean().optional(),
  messages,
  modelId,
  versionOrder: order.optional(),
  alternatives: z.array(z.strictObject({ order, messages, modelId })).max(8).optional(),
})
const create = z.strictObject({ snapshot: snapshotSchema })
const update = create.extend({ revision })
const remove = z.strictObject({ revision })
function fail(statusCode, message) {
  throw Object.assign(new Error(message), { statusCode })
}
function read(schema, input) {
  const result = schema.safeParse(input)
  if (!result.success) fail(400, '对话格式不正确，请重新打开后再试。')
  return result.data
}
const conflict = () => fail(409, '另一台设备已更新或删除此对话。请刷新列表，核对后再继续。')

export default async function register(app, { db }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS conversations (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      id TEXT NOT NULL, revision INTEGER NOT NULL, updated_at INTEGER NOT NULL,
      title TEXT NOT NULL, count INTEGER NOT NULL, snapshot TEXT NOT NULL,
      PRIMARY KEY(user_id, id)
    );
    CREATE INDEX IF NOT EXISTS conversations_expiry ON conversations(updated_at);
  `)
  const namespace = db.prepare('SELECT history_id FROM history_namespaces WHERE user_id=?')
  const expired = db.prepare('DELETE FROM conversations WHERE updated_at<=?')
  const prune = () => expired.run(Date.now() - lifetime)
  prune()
  const timer = setInterval(() => {
    try {
      prune()
    } catch {
      app.log.error('清理过期对话失败，将在下次访问时重试。')
    }
  }, 3600000).unref()
  app.addHook('onClose', async () => clearInterval(timer))

  const list = db.prepare(`SELECT id,revision,title,count,updated_at AS updatedAt FROM conversations
    WHERE user_id=? ORDER BY updated_at DESC,id`)
  const select = db.prepare('SELECT revision,snapshot FROM conversations WHERE user_id=? AND id=?')
  // Creation and the per-account limit are one statement, even with multiple processes.
  const insert = db.prepare(`INSERT INTO conversations(user_id,id,revision,updated_at,title,count,snapshot)
    SELECT ?,?,1,?,?,?,? WHERE (SELECT count(*) FROM conversations WHERE user_id=?) < 32`)
  const replace =
    db.prepare(`UPDATE conversations SET revision=revision+1,updated_at=?,title=?,count=?,snapshot=?
    WHERE user_id=? AND id=? AND revision=?`)
  const erase = db.prepare('DELETE FROM conversations WHERE user_id=? AND id=? AND revision=?')
  function owner(req) {
    // The auth cookie may have switched accounts in another tab. Bind requests
    // to the account that opened this page, in addition to checking the session.
    const user = req.user.id
    const history = namespace.get(user)?.history_id
    if (!history || history !== req.headers['x-printroom-history'] || req.headers.authorization !== undefined)
      fail(403, '当前登录账号已变化，请刷新页面。')
    prune()
    return user
  }
  const base = '/api/conversations'
  const detail = base + '/:id'
  app.get(base, async (req) => ({ items: list.all(owner(req)) }))
  app.get(detail, async (req) => {
    const row = select.get(owner(req), read(id, req.params.id))
    if (!row) fail(404, '此对话已删除或过期。')
    return { revision: row.revision, snapshot: JSON.parse(row.snapshot) }
  })

  function save(req, editing) {
    const user = owner(req)
    const key = editing ? read(id, req.params.id) : randomBytes(16).toString('hex')
    const input = read(editing ? update : create, req.body)
    const updatedAt = Date.now()
    const clean = conversationSnapshot({ ...input.snapshot, id: key, updatedAt })
    const json = JSON.stringify(clean)
    if (json.length > 750000) fail(413, '对话过大')
    const fields = [updatedAt, clean.title, clean.messages.length, json]
    if (editing) {
      // Enabling sync on a freshly downloaded copy must not invalidate the
      // first device's revision until a real change is made.
      const prior = select.get(user, key)
      if (!prior || prior.revision !== input.revision) conflict()
      const previous = JSON.parse(prior.snapshot)
      if (JSON.stringify({ ...previous, updatedAt }) === json) {
        return {
          id: key,
          revision: prior.revision,
          title: clean.title,
          count: clean.messages.length,
          updatedAt: previous.updatedAt,
        }
      }
      if (!replace.run(...fields, user, key, input.revision).changes) conflict()
    } else if (!insert.run(user, key, ...fields, user).changes)
      fail(409, '账号已保存 32 条对话，请先删除不再需要的副本。')
    return {
      id: key,
      revision: (input.revision ?? 0) + 1,
      title: clean.title,
      count: clean.messages.length,
      updatedAt,
    }
  }
  const write = { bodyLimit: 2400000, config: { rateLimit: { max: 60, timeWindow: 60000 } } }
  app.post(base, write, async (req) => save(req, false))
  app.put(detail, write, async (req) => save(req, true))
  app.delete(detail, async (req) => {
    const user = owner(req)
    const { revision } = read(remove, req.body)
    if (!erase.run(user, read(id, req.params.id), revision).changes) conflict()
    return { ok: true }
  })
}
