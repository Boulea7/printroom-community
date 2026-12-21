import { randomBytes } from 'node:crypto'
import { z } from 'zod'

const flowCookie = 'printroom_google'
const lifetime = 10 * 60
const hasPassword = (user) => Boolean(user?.password_hash.startsWith('s1.'))
const issuers = new Set(['accounts.google.com', 'https://accounts.google.com'])
const callbackPath = '/api/google/callback'
const stop = (reason) => {
  throw Object.assign(new Error('Google 登录未完成'), { reason })
}

function settings(config) {
  if (config.google === false) return null
  const source = config.google || {
    clientId: process.env.PRINTROOM_GOOGLE_CLIENT_ID,
    clientSecret: process.env.PRINTROOM_GOOGLE_CLIENT_SECRET,
    redirectUri: process.env.PRINTROOM_GOOGLE_REDIRECT_URI,
  }
  if (!source.clientId || !source.clientSecret || !source.redirectUri) return null
  try {
    const url = new URL(source.redirectUri)
    if (source.redirectUri !== url.origin + callbackPath) return null
    if (config.origin && url.origin !== config.origin) return null
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) return null
    if (!local && !config.secureCookie) return null
    return { ...source, origin: url.origin }
  } catch {
    return null
  }
}

export default async function google(app, ctx, auth) {
  const { db, config } = ctx
  const {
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
  } = auth
  db.exec(`CREATE TABLE IF NOT EXISTS google_identities(
    subject TEXT PRIMARY KEY, user_id INTEGER NOT NULL UNIQUE REFERENCES users(id), linked_at TEXT NOT NULL
  )`)
  if (
    !db
      .prepare('PRAGMA table_info(google_identities)')
      .all()
      .some((c) => c.name === 'masked_email')
  ) {
    db.exec('ALTER TABLE google_identities ADD COLUMN masked_email TEXT')
  }
  const linked = db.prepare('SELECT subject,masked_email FROM google_identities WHERE user_id=?')
  const identity = db.prepare('SELECT user_id FROM google_identities WHERE subject=?')
  const connect = db.prepare(
    'INSERT INTO google_identities(subject,user_id,linked_at,masked_email) VALUES(?,?,?,?)',
  )
  function mask(address) {
    const [local, domain] = address.split('@')
    return local[0] + '•••@' + domain
  }
  const flows = new Map()
  const provider = settings(config)
  let client
  if (provider) {
    const { OAuth2Client } = await import('google-auth-library')
    client =
      provider.client ??
      new OAuth2Client({
        clientId: provider.clientId,
        clientSecret: provider.clientSecret,
        redirectUri: provider.redirectUri,
      })
  }
  const prune = () => {
    for (const [id, flow] of flows) if (flow.expires <= Date.now()) flows.delete(id)
  }
  const timer = setInterval(prune, 60_000).unref()
  app.addHook('onClose', async () => {
    clearInterval(timer)
    flows.clear()
  })

  app.get('/api/google/status', async (req) => {
    const user = req.user && byId.get(req.user.id)
    const googleUser = user && linked.get(user.id)
    return {
      enabled: Boolean(client),
      linked: Boolean(googleUser),
      hasPassword: hasPassword(user),
      ...(googleUser ? { googleEmailMasked: googleUser.masked_email } : {}),
    }
  })
  const request = z.discriminatedUnion('mode', [
    z.strictObject({ mode: z.literal('login'), remember: z.boolean().optional() }),
    z.strictObject({
      mode: z.literal('register'),
      remember: z.boolean().optional(),
      invite: z.string().trim().min(1).max(128),
      username: username.optional(),
    }),
    z.strictObject({ mode: z.literal('link'), currentPassword: z.string().min(1).max(128) }),
    z.strictObject({ mode: z.literal('set-password'), password }),
  ])
  async function checkLocal(req, pass) {
    if (!req.user || req.headers.authorization) fail(401, '请先在浏览器登录')
    const user = byId.get(req.user.id)
    if (!hasPassword(user)) fail(400, '请先通过 Google 授权设置本地密码')
    if (!(await matches(pass, user.password_hash))) fail(400, '当前密码不正确')
    if (!current.get(req.authHash, 'web', now())) fail(401, '请重新登录')
    return user
  }
  app.post('/api/google/start', limited(10), async (req, reply) => {
    if (!client) fail(503, 'Google 登录未配置，请使用账号密码')
    if (req.headers.origin !== provider.origin) fail(403, '请从本站打开 Google 登录')
    const input = read(request, req.body)
    const mode = input.mode
    const flow = { mode, remember: input.remember ?? false, session: req.authHash, userId: req.user?.id }
    if (mode === 'link') {
      const user = await checkLocal(req, input.currentPassword)
      if (linked.get(user.id)) fail(409, '已绑定 Google 账号')
    } else if (mode === 'set-password') {
      if (!req.user || req.headers.authorization) fail(401, '请先在浏览器登录')
      if (hasPassword(byId.get(req.user.id)) || !linked.get(req.user.id)) fail(400, '请使用当前密码修改')
      flow.newHash = await encode(input.password)
    } else {
      if (req.user) fail(409, '请先退出当前账号，再登录其他账号')
      if (mode === 'register') {
        flow.invitation = digest(input.invite)
        flow.username = input.username
        if (!available.get(flow.invitation)) fail(400, '邀请码无效或已用完')
      }
    }
    prune()
    if (flows.size >= 1024) fail(429, '请求过多，请稍后再试')
    const state = secret(),
      nonce = secret(),
      browser = secret()
    const { codeVerifier, codeChallenge } = await client.generateCodeVerifierAsync()
    const url = client.generateAuthUrl({
      access_type: 'online',
      scope: ['openid', 'email'],
      prompt: 'select_account',
      state,
      nonce,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
      response_type: 'code',
    })
    flows.set(state, {
      ...flow,
      nonce,
      binding: digest(browser),
      codeVerifier,
      expires: Date.now() + lifetime * 1000,
    })
    reply.setCookie(flowCookie, browser, { ...cookie(req), path: callbackPath, maxAge: lifetime })
    return { url }
  })
  app.post('/api/google/unlink', limited(6), async (req, reply) => {
    const { currentPassword } = read(
      z.strictObject({ currentPassword: z.string().min(1).max(128) }),
      req.body,
    )
    const user = await checkLocal(req, currentPassword)
    if (!linked.get(user.id)) fail(409, '尚未绑定 Google')
    db.exec('BEGIN IMMEDIATE')
    try {
      db.prepare('DELETE FROM google_identities WHERE user_id=?').run(user.id)
      revoke.run(user.id)
      signIn(req, reply, user, false)
      db.exec('COMMIT')
      return { ok: true }
    } catch (err) {
      db.exec('ROLLBACK')
      throw err
    }
  })
  function resolveUser(req, flow, payload) {
    const match = identity.get(payload.sub)
    if (flow.expires <= Date.now() || req.authHash !== flow.session) stop('expired')
    if (flow.userId) {
      const user = current.get(flow.session, 'web', now())
      if (!user || user.id !== flow.userId) stop('expired')
      if (flow.mode === 'link') {
        if (match || linked.get(user.id)) stop('linked')
        connect.run(payload.sub, user.id, now(), mask(payload.email))
      } else if (flow.mode === 'set-password') {
        if (match?.user_id !== user.id || hasPassword(user)) stop('account')
        db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(flow.newHash, user.id)
      } else stop('failed')
      revoke.run(user.id)
      return user
    }
    if (match) {
      const user = byId.get(match.user_id)
      if (!user || user.disabled) stop('account')
      db.prepare('UPDATE google_identities SET masked_email=? WHERE user_id=?').run(
        mask(payload.email),
        user.id,
      )
      return user
    }
    const invite = flow.invitation && available.get(flow.invitation)
    if (flow.mode !== 'register' || !invite) stop('invite')
    const name = flow.username || 'maker-' + randomBytes(6).toString('hex')
    if (byName.get(name)) stop('taken')
    db.prepare('UPDATE invites SET used=used+1 WHERE id=?').run(invite.id)
    // An empty hash denotes a Google-only account. No usable local password exists.
    const result = insert.run(name, '', 'member', payload.email, 0, now())
    connect.run(payload.sub, result.lastInsertRowid, now(), mask(payload.email))
    return byId.get(result.lastInsertRowid)
  }
  app.get(callbackPath, limited(20), async (req, reply) => {
    reply.header('Referrer-Policy', 'no-referrer')
    const { state, code, error } = req.query
    const flow = typeof state === 'string' && flows.get(state)
    const back = flow?.userId ? '#settings' : ''
    const reject = (reason) => reply.redirect('/?googleError=' + reason + back)
    const browser = req.cookies?.[flowCookie]
    if (!client || !flow || !browser || digest(browser) !== flow.binding) return reject('expired')
    flows.delete(state)
    reply.clearCookie(flowCookie, { ...cookie(req), path: callbackPath })
    if (flow.expires <= Date.now() || flow.session !== req.authHash) return reject('expired')
    if (error) return reject('cancelled')
    if (typeof code !== 'string' || !code || code.length > 4096) return reject('failed')
    try {
      const { tokens } = await client.getToken({
        code,
        codeVerifier: flow.codeVerifier,
        redirect_uri: provider.redirectUri,
      })
      if (!tokens.id_token) stop('failed')
      const ticket = await client.verifyIdToken({ idToken: tokens.id_token, audience: provider.clientId })
      const payload = ticket.getPayload()
      if (
        !payload ||
        !issuers.has(payload.iss) ||
        payload.aud !== provider.clientId ||
        (payload.azp != null && payload.azp !== provider.clientId) ||
        payload.nonce !== flow.nonce ||
        payload.email_verified !== true ||
        !Number.isFinite(payload.exp) ||
        payload.exp * 1000 <= Date.now() ||
        !z.string().min(1).max(255).safeParse(payload.sub).success ||
        !z.email().max(254).safeParse(payload.email).success
      )
        stop('failed')
      db.exec('BEGIN IMMEDIATE')
      try {
        const user = resolveUser(req, flow, payload)
        signIn(req, reply, user, flow.remember)
        db.exec('COMMIT')
      } catch (err) {
        db.exec('ROLLBACK')
        throw err
      }
      return reply.redirect(flow.userId ? '/?googleSuccess=' + flow.mode + back : '/')
    } catch (error) {
      const reason = ['invite', 'taken', 'account', 'linked', 'expired'].includes(error.reason)
        ? error.reason
        : 'failed'
      return reject(reason)
    }
  })
}
