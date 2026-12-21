import google from './google.mjs'
import { randomBytes, createHash, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { z } from 'zod'

const derive = promisify(scrypt)
const kdf = { N: 65536, r: 8, p: 2, maxmem: 96 * 1024 * 1024 }
const digest = (s) => createHash('sha256').update(s).digest('hex')
const secret = () => randomBytes(32).toString('base64url')
const username = z
  .string()
  .trim()
  .normalize('NFKC')
  .regex(/^[a-zA-Z0-9_.\-\p{Script=Han}]{2,32}$/u, '用户名限 2–32 位中英文、数字、点、下划线或短横线')
const password = z
  .string()
  .min(12)
  .max(128)
  .refine((s) => s.trim() && new Set(s).size > 1)
const email = z.union([z.string().trim().max(254).pipe(z.email()), z.literal(''), z.null()])
const account = z.strictObject({ username, password, remember: z.boolean().optional() })
const positive = z.number().int().positive()
const fail = (statusCode, message) => {
  throw Object.assign(new Error(message), { statusCode })
}
function read(schema, input) {
  const result = schema.safeParse(input)
  if (result.success) return result.data
  const field = result.error.issues[0]?.path[0]
  const tips = {
    username: '用户名限 2–32 位中英文、数字、点、下划线或短横线',
    password: '密码请使用 12–128 个字符，避免重复同一个字符',
    email: '请输入有效邮箱',
    invite: '请填写邀请码',
    limit: '次数应为正整数，不限次数请传 null',
  }
  fail(400, tips[field === 'resetPassword' ? 'password' : field] || '请检查提交内容')
}
const person = (u) => ({
  id: u.id,
  username: u.username,
  role: u.role,
  email: u.email,
  notify: Boolean(u.notify),
})
const inviteInfo = (row) => ({
  id: row.id,
  label: row.label,
  limit: row.max_uses,
  used: row.used,
  disabled: Boolean(row.disabled),
})
const userInfo = (row) => ({ ...person(row), disabled: Boolean(row.disabled) })
const now = () => new Date().toISOString()
const days30 = 30 * 24 * 3600
const cookieName = 'printroom'

// Bound expensive jobs even when the Node process uses a larger libuv pool.
let outstanding = 0
async function hash(password, salt) {
  if (outstanding >= 6) fail(429, '暂时繁忙，请稍后再试')
  outstanding++
  try {
    return await derive(password, salt, 64, kdf)
  } finally {
    outstanding--
  }
}
async function encode(password) {
  const salt = randomBytes(16)
  const result = await hash(password, salt)
  return ['s1', salt.toString('base64url'), result.toString('base64url')].join('.')
}
async function matches(input, encoded) {
  const [, salt, key] = encoded?.split('.') || []
  const result = await hash(input, salt ? Buffer.from(salt, 'base64url') : randomBytes(16))
  return Boolean(key && encoded.startsWith('s1.') && timingSafeEqual(result, Buffer.from(key, 'base64url')))
}

export default async function register(app, ctx) {
  const { db, config } = ctx
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY, username TEXT NOT NULL COLLATE NOCASE UNIQUE,
      password_hash TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('member','admin')),
      email TEXT, notify INTEGER NOT NULL DEFAULT 0, disabled INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS invites (
      id INTEGER PRIMARY KEY, code_hash TEXT NOT NULL UNIQUE, label TEXT NOT NULL, max_uses INTEGER,
      used INTEGER NOT NULL DEFAULT 0, disabled INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL,
      created_by INTEGER NOT NULL REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id),
      kind TEXT NOT NULL, expires_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS auth_sessions_user ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS auth_sessions_expiry ON sessions(expires_at);
    CREATE TABLE IF NOT EXISTS history_namespaces (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      history_id TEXT NOT NULL UNIQUE
    )
  `)
  const byId = db.prepare('SELECT * FROM users WHERE id=?')
  const byName = db.prepare('SELECT * FROM users WHERE username=?')
  const insert = db.prepare(
    'INSERT INTO users(username,password_hash,role,email,notify,created_at) VALUES(?,?,?,?,?,?)',
  )
  const revoke = db.prepare('DELETE FROM sessions WHERE user_id=?')
  const erase = db.prepare('DELETE FROM sessions WHERE token_hash=?')
  const current = db.prepare(`SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id
    WHERE s.token_hash=? AND s.kind=? AND s.expires_at>? AND u.disabled=0`)
  const addSession = db.prepare('INSERT INTO sessions(token_hash,user_id,kind,expires_at) VALUES(?,?,?,?)')
  const removeExpired = db.prepare('DELETE FROM sessions WHERE expires_at<=?')
  const available = db.prepare(
    'SELECT id FROM invites WHERE code_hash=? AND disabled=0 AND (max_uses IS NULL OR used<max_uses)',
  )
  const byInvite = db.prepare('SELECT * FROM invites WHERE id=?')
  // Scope browser history to one account even if a fresh database reuses its numeric ID.
  // Only self-service responses include this value, never member lists or job owners.
  const namespace = db.prepare('SELECT history_id FROM history_namespaces WHERE user_id=?')
  const createNamespace = db.prepare(
    'INSERT INTO history_namespaces(user_id,history_id) VALUES(?,?) ON CONFLICT(user_id) DO NOTHING',
  )
  function self(user) {
    if (!user) return null
    let row = namespace.get(user.id)
    if (!row) {
      createNamespace.run(user.id, randomBytes(16).toString('hex'))
      row = namespace.get(user.id)
    }
    return { ...person(user), historyId: row.history_id }
  }

  if (!db.prepare("SELECT 1 FROM users WHERE role='admin'").get()) {
    const name = config.adminUser ?? process.env.PRINTROOM_ADMIN
    const pass = config.adminPassword ?? process.env.PRINTROOM_PASSWORD
    if (name || pass) {
      const seed = read(account, { username: name, password: pass })
      const encoded = await encode(seed.password)
      db.prepare(
        `INSERT INTO users(username,password_hash,role,created_at)
        SELECT ?,?,'admin',? WHERE NOT EXISTS(SELECT 1 FROM users WHERE role='admin')`,
      ).run(seed.username, encoded, now())
    }
  }

  function cookie(req) {
    return {
      httpOnly: true,
      path: '/',
      sameSite: 'lax',
      secure: Boolean(config.secureCookie || req.protocol === 'https'),
    }
  }
  function signIn(req, reply, user, remember, cli = false) {
    const token = secret()
    const seconds = remember || cli ? days30 : 12 * 3600
    const expiresAt = new Date(Date.now() + seconds * 1000).toISOString()
    removeExpired.run(now())
    if (req.authHash) erase.run(req.authHash)
    addSession.run(digest(token), user.id, cli ? 'cli' : 'web', expiresAt)
    if (cli) return { user: person(user), token, expiresAt }
    reply.setCookie(cookieName, token, { ...cookie(req), ...(remember ? { maxAge: seconds } : {}) })
    return { user: self(user) }
  }
  app.decorateRequest('user', null)
  app.decorateRequest('authHash', null)
  app.addHook('preHandler', async (req, reply) => {
    if (!req.url.startsWith('/api/')) return
    reply.header('Cache-Control', 'private, no-store')
    const bearer = req.headers.authorization !== undefined
    const token = bearer
      ? /^Bearer ([\w-]{43})$/i.exec(req.headers.authorization)?.[1]
      : req.cookies?.[cookieName]
    if (!token || !/^[\w-]{43}$/.test(token)) return
    const key = digest(token)
    const user = current.get(key, bearer ? 'cli' : 'web', now())
    if (user) {
      req.user = person(user)
      req.authHash = key
    }
  })
  const admin = async (req) => {
    if (req.user?.role !== 'admin') fail(req.user ? 403 : 401, '需要管理员权限')
  }
  const limited = (max) => ({ config: { rateLimit: { max, timeWindow: 60_000 } } })
  const privileged = { preHandler: admin, ...limited(30) }
  const idOf = (req) => read(z.coerce.number().int().positive(), req.params.id)
  app.get('/api/me', async (req) => ({ user: self(req.user) }))
  app.post('/api/login', limited(12), async (req, reply) => {
    const input = read(
      account.extend({ cli: z.boolean().optional(), password: z.string().min(1).max(128) }),
      req.body,
    )
    if (input.cli && req.headers['x-printroom-cli'] !== '1') fail(400, '请使用 Printroom CLI 登录')
    const stored = byName.get(input.username)
    const ok = await matches(input.password, stored?.password_hash)
    const fresh = stored && byId.get(stored.id)
    if (!ok || !fresh || fresh.disabled || fresh.password_hash !== stored.password_hash)
      fail(401, '账号或密码不正确，或账号不可用')
    return signIn(req, reply, fresh, input.remember, input.cli)
  })
  app.post('/api/logout', async (req, reply) => {
    const { all } = read(z.strictObject({ all: z.boolean().optional() }), req.body ?? {})
    if (all) {
      if (!req.user) fail(401, '登录已过期，请重新登录以退出所有设备')
      revoke.run(req.user.id)
    } else if (req.authHash) erase.run(req.authHash)
    reply.clearCookie(cookieName, cookie(req))
    return { ok: true }
  })
  app.post('/api/register', limited(8), async (req, reply) => {
    const data = read(
      account.extend({
        invite: z.string().trim().min(1).max(128),
        email: email.optional(),
        notify: z.boolean().optional(),
      }),
      req.body,
    )
    if (data.notify && !data.email) fail(400, '请先填写通知邮箱')
    const code = digest(data.invite)
    if (!available.get(code)) fail(400, '邀请码无效或次数已用完')
    const encoded = await encode(data.password)
    // No awaits in this transaction. Failed registrations do not consume an invitation.
    db.exec('BEGIN IMMEDIATE')
    try {
      const invite = available.get(code)
      if (!invite) fail(400, '邀请码无效或次数已用完')
      if (byName.get(data.username)) fail(409, '该用户名已使用')
      db.prepare('UPDATE invites SET used=used+1 WHERE id=?').run(invite.id)
      const notify = Number(Boolean(data.email) && data.notify !== false)
      const row = insert.run(data.username, encoded, 'member', data.email || null, notify, now())
      const result = signIn(req, reply, byId.get(row.lastInsertRowid), data.remember)
      db.exec('COMMIT')
      return result
    } catch (err) {
      db.exec('ROLLBACK')
      throw err
    }
  })
  app.patch('/api/me', limited(10), async (req, reply) => {
    if (!req.user) fail(401, '请先登录')
    const input = read(
      z.strictObject({
        email: email.optional(),
        notify: z.boolean().optional(),
        currentPassword: z.string().max(128).optional(),
        password: password.optional(),
      }),
      req.body,
    )
    const previous = byId.get(req.user.id)
    let replacement
    if (input.password) {
      if (!input.currentPassword || !(await matches(input.currentPassword, previous.password_hash)))
        fail(400, '当前密码不正确')
      if (input.password === input.currentPassword) fail(400, '请设置不同的新密码')
      replacement = await encode(input.password)
    }
    const fresh = byId.get(previous.id)
    if (
      !fresh ||
      fresh.disabled ||
      fresh.password_hash !== previous.password_hash ||
      !current.get(req.authHash, req.headers.authorization ? 'cli' : 'web', now())
    )
      fail(409, '账号已变化，请重新登录')
    const contact = input.email === undefined ? fresh.email : input.email || null
    if (input.notify && !contact) fail(400, '请先填写通知邮箱')
    const notify = contact ? Number(input.notify ?? fresh.notify) : 0
    db.exec('BEGIN IMMEDIATE')
    try {
      db.prepare('UPDATE users SET email=?, notify=?, password_hash=? WHERE id=?').run(
        contact,
        notify,
        replacement || fresh.password_hash,
        fresh.id,
      )
      if (replacement) revoke.run(fresh.id)
      db.exec('COMMIT')
    } catch (err) {
      db.exec('ROLLBACK')
      throw err
    }
    if (replacement) reply.clearCookie(cookieName, cookie(req))
    return { user: self(byId.get(fresh.id)), reauthenticate: Boolean(replacement) }
  })
  app.get('/api/admin/users', { preHandler: admin }, async () => ({
    users: db
      .prepare('SELECT id,username,role,email,notify,disabled FROM users ORDER BY id')
      .all()
      .map(userInfo),
  }))
  app.post('/api/admin/users/:id', privileged, async (req) => {
    const input = read(
      z
        .strictObject({ disabled: z.boolean().optional(), resetPassword: password.optional() })
        .refine((d) => d.disabled !== undefined || d.resetPassword !== undefined),
      req.body,
    )
    const id = idOf(req)
    const target = byId.get(id)
    if (!target) fail(404, '用户不存在')
    if (target.role === 'admin') fail(403, '管理员请在个人设置中修改密码')
    const replacement = input.resetPassword ? await encode(input.resetPassword) : null
    db.exec('BEGIN IMMEDIATE')
    try {
      const fresh = byId.get(id)
      const actor = current.get(req.authHash, req.headers.authorization ? 'cli' : 'web', now())
      if (!fresh || fresh.role !== 'member' || actor?.role !== 'admin') fail(403, '权限已变化')
      if (replacement && fresh.password_hash !== target.password_hash)
        fail(409, '成员密码已更新，请刷新后再确认')
      db.prepare('UPDATE users SET disabled=?,password_hash=? WHERE id=?').run(
        Number(input.disabled ?? fresh.disabled),
        replacement || fresh.password_hash,
        id,
      )
      if (input.disabled || replacement) revoke.run(id)
      db.exec('COMMIT')
    } catch (err) {
      db.exec('ROLLBACK')
      throw err
    }
    return { user: userInfo(byId.get(id)) }
  })
  app.get('/api/admin/invites', { preHandler: admin }, async () => ({
    invites: db
      .prepare('SELECT id,label,max_uses,used,disabled FROM invites ORDER BY id DESC')
      .all()
      .map(inviteInfo),
  }))
  app.post('/api/admin/invites', privileged, async (req) => {
    const { label, limit } = read(
      z.strictObject({ label: z.string().trim().max(80), limit: positive.nullable() }),
      req.body,
    )
    const code = secret()
    const result = db
      .prepare('INSERT INTO invites(code_hash,label,max_uses,created_at,created_by) VALUES(?,?,?,?,?)')
      .run(digest(code), label, limit, now(), req.user.id)
    return { code, invite: inviteInfo(byInvite.get(result.lastInsertRowid)) }
  })
  app.post('/api/admin/invites/:id/revoke', privileged, async (req) => {
    const id = idOf(req)
    if (!byInvite.get(id)) fail(404, '邀请码不存在')
    db.prepare('UPDATE invites SET disabled=1 WHERE id=?').run(id)
    return { invite: inviteInfo(byInvite.get(id)) }
  })
  await google(app, ctx, {
    digest,
    secret,
    cookie,
    current,
    byId,
    byName,
    read,
    username,
    password,
    matches,
    encode,
    limited,
    signIn,
    available,
    insert,
    revoke,
    now,
    fail,
  })
}
