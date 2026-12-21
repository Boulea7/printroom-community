import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, createHash } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import Fastify from 'fastify'
import cookie from '@fastify/cookie'
import { OAuth2Client } from 'google-auth-library'
import auth from '../server/auth.mjs'

const fresh = () => randomBytes(25).toString('base64url')
const origin = 'https://print.example.test'
const redirectUri = origin + '/api/google/callback'
const session = (res) => res.cookies.find((c) => c.name === 'printroom')?.value

async function setup(t) {
  const app = Fastify({ logger: false })
  const db = new DatabaseSync(':memory:')
  t.after(async () => {
    await app.close()
    db.close()
  })
  await app.register(cookie)
  const clientId = fresh(),
    clientSecret = fresh(),
    adminPassword = fresh()
  const client = new OAuth2Client({ clientId, clientSecret, redirectUri })
  const provider = new Map()
  // Exercise the library's real URL/PKCE implementation. Stub only external I/O.
  client.getToken = async ({ code, codeVerifier, redirect_uri }) => {
    assert.ok(redirect_uri === redirectUri)
    assert.ok(createHash('sha256').update(codeVerifier).digest('base64url') === provider.get(code).challenge)
    return { tokens: { id_token: code } }
  }
  client.verifyIdToken = async ({ idToken, audience }) => {
    assert.ok(audience === clientId)
    return { getPayload: () => provider.get(idToken).claims }
  }
  await auth(app, {
    db,
    config: {
      origin,
      secureCookie: true,
      adminUser: 'Owner',
      adminPassword,
      google: { clientId, clientSecret, redirectUri, client },
    },
  })
  const call = (path, payload, web) =>
    app.inject({
      url: '/api/' + path,
      method: payload ? 'POST' : 'GET',
      payload,
      headers: { origin },
      cookies: web ? { printroom: web } : {},
    })
  const admin = session(await call('login', { username: 'Owner', password: adminPassword }))
  const invite = async () => (await call('admin/invites', { label: 'member', limit: 1 }, admin)).json().code
  async function start(input, web) {
    const res = await call('google/start', input, web)
    assert.equal(res.statusCode, 200)
    const { searchParams: q, origin: host } = new URL(res.json().url)
    assert.equal(host, 'https://accounts.google.com')
    assert.equal(q.get('code_challenge_method'), 'S256')
    assert.equal(q.get('redirect_uri'), redirectUri)
    assert.equal(q.get('scope'), 'openid email')
    assert.ok(!q.has('invite') && !q.has('password') && !q.has('code_verifier'))
    const cookie = res.cookies.find((c) => c.name === 'printroom_google')
    assert.ok(cookie.httpOnly && cookie.secure)
    const code = fresh()
    return async (claims = {}, browser = cookie.value) => {
      provider.set(code, {
        challenge: q.get('code_challenge'),
        claims: {
          sub: 'example-sub',
          email: 'member@example.org',
          email_verified: true,
          exp: Date.now() / 1000 + 300,
          nonce: q.get('nonce'),
          iss: 'https://accounts.google.com',
          aud: clientId,
          ...claims,
        },
      })
      return app.inject({
        url: '/api/google/callback',
        query: { state: q.get('state'), code },
        cookies: { printroom_google: browser, ...(web ? { printroom: web } : {}) },
      })
    }
  }
  return { app, call, start, admin, adminPassword, invite }
}

test('Google 首次注册消耗一次邀请，后续登录按 subject 匹配，不以邮箱合并', async (t) => {
  const { start, call, invite, admin } = await setup(t)
  const pre = await start({ mode: 'login' })
  assert.equal((await pre()).headers.location, '/?googleError=invite')
  const registration = { mode: 'register', invite: await invite(), remember: true }
  const a = await start({ ...registration, username: '成员甲' })
  const b = await start(registration)
  const first = await a()
  assert.equal(first.headers.location, '/')
  assert.equal(first.cookies.find((c) => c.name === 'printroom').maxAge, 2592000)
  assert.equal((await b({ sub: 'other' })).headers.location, '/?googleError=invite')
  assert.equal((await a()).headers.location, '/?googleError=expired')
  const me = async (web) => (await call('me', null, web)).json().user
  const user = await me(session(first))
  assert.equal(user.role, 'member')
  const login = await start({ mode: 'login' })
  assert.equal((await me(session(await login({ email: 'changed@example.org' })))).id, user.id)
  const second = await start({ mode: 'login' })
  assert.equal((await second({ sub: 'another' })).headers.location, '/?googleError=invite')
  assert.equal((await call('admin/invites', null, admin)).json().invites[0].used, 1)
})

test('Google 绑定既有管理员时保留角色，解绑后可用本地密码登录', async (t) => {
  const { start, call, admin, adminPassword } = await setup(t)
  const link = await start({ mode: 'link', currentPassword: adminPassword }, admin)
  const result = await link()
  assert.equal(result.headers.location, '/?googleSuccess=link#settings')
  const web = session(result)
  const info = (await call('google/status', null, web)).json()
  assert.equal(info.googleEmailMasked, 'm•••@example.org')
  assert.equal(info.hasPassword, true)
  assert.equal((await call('me', null, admin)).json().user, null)
  const login = await start({ mode: 'login' })
  const google = session(await login())
  assert.equal((await call('me', null, google)).json().user.role, 'admin')
  const unlink = await call('google/unlink', { currentPassword: adminPassword }, web)
  assert.equal(unlink.statusCode, 200)
  assert.equal((await call('me', null, google)).json().user, null)
  assert.equal((await call('google/status', null, session(unlink))).json().linked, false)
  assert.equal((await call('login', { username: 'Owner', password: adminPassword })).statusCode, 200)
})

test('Google 账户先用同一账号确认初始密码，再登录 CLI', async (t) => {
  const { app, start, call, invite } = await setup(t)
  const signup = await start({ mode: 'register', invite: await invite(), username: 'Maker' })
  const web = session(await signup())
  const password = fresh()
  assert.equal((await call('google/unlink', { currentPassword: password }, web)).statusCode, 400)
  const first = await start({ mode: 'set-password', password }, web)
  assert.equal((await first({ sub: 'different' })).headers.location, '/?googleError=account#settings')
  const second = await start({ mode: 'set-password', password }, web)
  const next = session(await second())
  assert.equal((await call('google/status', null, next)).json().hasPassword, true)
  assert.equal((await call('me', null, web)).json().user, null)
  const logged = await app.inject({
    method: 'POST',
    url: '/api/login',
    headers: { 'x-printroom-cli': '1' },
    payload: { username: 'Maker', password, cli: true },
  })
  assert.ok(logged.json().token)
  const me = await app.inject({ url: '/api/me', headers: { authorization: 'Bearer ' + logged.json().token } })
  assert.equal(me.json().user.username, 'Maker')
  assert.equal(logged.statusCode, 200)
})

test('授权回调须匹配浏览器与 Google 声明，失败不消耗名额', async (t) => {
  const { start, invite, call, admin } = await setup(t)
  const input = { mode: 'register', invite: await invite() }
  for (const change of [
    { email_verified: false },
    { iss: 'other' },
    { aud: 'other' },
    { exp: 0 },
    { nonce: 'other' },
  ]) {
    const cb = await start(input)
    assert.equal((await cb(change)).headers.location, '/?googleError=failed')
  }
  const cb = await start(input)
  assert.equal((await cb({}, fresh())).headers.location, '/?googleError=expired')
  assert.equal((await call('admin/invites', null, admin)).json().invites[0].used, 0)
})
