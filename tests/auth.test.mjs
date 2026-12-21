import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import Fastify from 'fastify'
import cookie from '@fastify/cookie'
import rateLimit from '@fastify/rate-limit'
import auth from '../server/auth.mjs'

const fresh = () => randomBytes(24).toString('base64url')

async function fixture(t) {
  const app = Fastify({ logger: false })
  const db = new DatabaseSync(':memory:')
  t.after(async () => {
    await app.close()
    db.close()
  })
  await app.register(cookie)
  await app.register(rateLimit, { max: 200 })
  const password = fresh()
  await auth(app, { db, config: { secureCookie: true, adminUser: 'Owner', adminPassword: password } })
  await app.ready()
  const send = async (method, url, payload, credential = {}) => {
    const res = await app.inject({ method, url: '/api/' + url, payload, headers: credential })
    const { statusCode: status } = res
    const body = res.json()
    const setCookie = res.headers['set-cookie'] || ''
    return { status, body, setCookie, headers: setCookie ? { cookie: setCookie.split(';')[0] } : {} }
  }
  const login = await send('POST', 'login', { username: 'owner', password, remember: true })
  assert.equal(login.status, 200)
  const admin = login.headers
  const invite = async (limit) =>
    (await send('POST', 'admin/invites', { label: 'Members', limit }, admin)).body
  return { db, send, password, admin, login, invite }
}

test('会话到期、记住登录、CLI 令牌与注销', async (t) => {
  const { db, send, password, admin, login } = await fixture(t)
  for (const key of ['Secure', 'HttpOnly', 'SameSite=Lax', 'Max-Age=2592000'])
    assert.ok(login.setCookie.includes(key))
  assert.equal((await send('GET', 'me', undefined, admin)).body.user.role, 'admin')
  const web = await send('POST', 'login', { username: 'Owner', password })
  assert.ok(!web.setCookie.includes('Max-Age'))
  const cli = await send(
    'POST',
    'login',
    { username: 'Owner', password, cli: true },
    { 'x-printroom-cli': '1' },
  )
  assert.equal(cli.status, 200)
  assert.ok(!cli.setCookie)
  const bearer = { authorization: 'Bearer ' + cli.body.token }
  assert.equal((await send('GET', 'me', undefined, bearer)).body.user.role, 'admin')
  await send('POST', 'logout', undefined, bearer)
  assert.equal((await send('GET', 'me', undefined, bearer)).body.user, null)
  assert.ok(!db.prepare('SELECT password_hash FROM users').get().password_hash.includes(password))
  db.exec("UPDATE sessions SET expires_at='2000-01-01T00:00:00.000Z'")
  assert.equal((await send('GET', 'me', undefined, web.headers)).body.user, null)
  assert.equal((await send('PATCH', 'me', { notify: false })).status, 401)
})

test('邀请码并发使用、无限次、撤销与成员权限', async (t) => {
  const { send, admin, invite } = await fixture(t)
  const once = await invite(1)
  const join = (username, code) => send('POST', 'register', { username, invite: code, password: fresh() })
  const results = await Promise.all(['Alice', 'Bob'].map((name) => join(name, once.code)))
  assert.equal(results.filter((r) => r.status === 200).length, 1)
  const member = results.find((r) => r.status === 200)
  assert.equal(member.body.user.role, 'member')
  assert.equal((await send('GET', 'admin/users', undefined, member.headers)).status, 403)
  const ongoing = await invite(null)
  assert.equal((await join('Owner', ongoing.code)).status, 409)
  assert.equal((await join('小明', ongoing.code)).status, 200)
  assert.equal((await join('Carol', ongoing.code)).status, 200)
  const list = (await send('GET', 'admin/invites', undefined, admin)).body.invites
  assert.equal(list[0].used, 2)
  assert.equal(list[1].used, 1)
  assert.ok(!('code' in list[0]) && !('code_hash' in list[0]))
  await send('POST', 'admin/invites/' + ongoing.invite.id + '/revoke', {}, admin)
  assert.equal((await join('Dave', ongoing.code)).status, 400)
})

test('修改偏好、改密、重设与停用后登录状态', async (t) => {
  const { send, admin, invite } = await fixture(t)
  const { code } = await invite(4)
  const password = fresh()
  const username = 'Member'
  const member = await send('POST', 'register', { username, password, invite: code })
  const me = (headers) => send('GET', 'me', undefined, headers)
  const login = (password) => send('POST', 'login', { username, password })
  const change = (body) => send('POST', 'admin/users/' + member.body.user.id, body, admin)
  const patch = (body) => send('PATCH', 'me', body, member.headers)
  assert.equal((await patch({ notify: true })).status, 400)
  assert.ok((await patch({ email: 'member@example.com', notify: true })).body.user.notify)
  const next = fresh()
  assert.ok((await patch({ password: next, currentPassword: password })).body.reauthenticate)
  assert.equal((await me(member.headers)).body.user, null)
  const session = await login(next)
  assert.equal(session.status, 200)
  const resetPassword = fresh()
  assert.equal((await change({ resetPassword })).status, 200)
  assert.equal((await me(session.headers)).body.user, null)
  const afterReset = await login(resetPassword)
  assert.equal(afterReset.status, 200)
  assert.equal((await change({ disabled: true })).status, 200)
  assert.equal((await me(afterReset.headers)).body.user, null)
  assert.equal((await login(resetPassword)).status, 401)
  await change({ disabled: false })
  assert.equal((await me(afterReset.headers)).body.user, null)
  assert.equal((await login(resetPassword)).status, 200)
})

test('注册输入校验和路由限流', async (t) => {
  const { send, admin, invite } = await fixture(t)
  const once = await invite(1)
  const signup = { username: '新成员', password: fresh(), invite: once.code }
  const join = (changes) => send('POST', 'register', { ...signup, ...changes })
  assert.equal((await join({ password: '短' })).status, 400)
  assert.equal((await join({ email: '邮箱格式错误' })).status, 400)
  assert.equal((await join({ username: '名 字' })).status, 400)
  assert.equal((await send('GET', 'admin/invites', undefined, admin)).body.invites[0].used, 0)
  for (let n = 0; n < 5; n++) assert.equal((await join({ invite: '' })).status, 400)
  assert.equal((await join({})).status, 429)
})
