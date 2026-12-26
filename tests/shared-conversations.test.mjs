import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { buildApp } from '../server/app.mjs'
import {
  memberShareText,
  previewText,
  readShareKey,
  redactShareText,
  shareOptions,
  sharingBlocked,
  shareLimit,
} from '../src/chat/share-text.mjs'

const path = '/api/shared-conversations'
const headers = { host: 'localhost', origin: 'http://localhost' }
const valid = { text: '助手\n先试打一个 20 mm 方块。', hours: 24, confirmed: true }
async function setup(t) {
  const dataDir = await mkdtemp(join(tmpdir(), 'printroom-shared-test-'))
  const admin = { username: 'owner', password: randomUUID() }
  const options = {
    dataDir,
    adminUser: admin.username,
    adminPassword: admin.password,
    origin: headers.origin,
    inventoryFile: '',
    catalogFile: '',
    printerFile: '',
    haFile: '',
    mailSend: null,
    agentEnv: {},
    google: false,
  }
  let app = await buildApp(options)
  const db = new DatabaseSync(join(dataDir, 'printroom.sqlite'))
  t.after(async () => {
    db.close()
    await app.close()
    await rm(dataDir, { recursive: true, force: true })
  })
  const call = async (who, route, payload, status = 200) => {
    const response = await app.inject({
      method: payload === undefined ? 'GET' : 'POST',
      url: route.startsWith('/api/') ? route : path + route,
      headers: { ...headers, ...who },
      payload,
    })
    assert.equal(response.statusCode, status, route + ' ' + response.statusCode)
    assert.match(response.headers['cache-control'], /no-store/)
    return response
  }
  const request = async (...args) => (await call(...args)).json()
  const login = (r) => ({
    cookie: 'printroom=' + r.cookies.find((c) => c.name === 'printroom').value,
    'x-printroom-history': r.json().user.historyId,
  })
  const owner = login(await call({}, '/api/login', admin))
  const { code } = await request(owner, '/api/admin/invites', { label: 'share tests', limit: 1 })
  const registered = await call({}, '/api/register', {
    username: 'reader',
    password: randomUUID(),
    invite: code,
  })
  const member = login(registered)
  return {
    db,
    request,
    owner,
    member,
    memberId: registered.json().user.id,
    restart: async () => {
      await app.close()
      app = await buildApp(options)
    },
  }
}

test('Only the active branch or chosen reply contributes text, never metadata', () => {
  const messages = [
    { role: 'user', content: '试打一个标签', modelId: randomUUID(), privateNote: 'hidden' },
    {
      role: 'assistant',
      content: '原始答复',
      model: { name: 'private.stl' },
      settings: { copies: 1 },
      alternatives: [{ content: 'hidden' }],
    },
    { role: 'user', content: '放大' },
    { role: 'assistant', content: '新答复', sourceModelId: randomUUID() },
  ]
  assert.deepEqual(shareOptions(messages, 1), { 这条回复: [{ role: 'assistant', content: '原始答复' }] })
  assert.deepEqual(shareOptions(messages, 2), {})
  assert.deepEqual(shareOptions(messages, 20), {})
  const all = shareOptions(messages)
  assert.equal(previewText(all.最近回复), '助手\n新答复')
  assert.equal(previewText(all.完整对话), '我\n试打一个标签\n\n助手\n原始答复\n\n我\n放大\n\n助手\n新答复')
  assert.doesNotMatch(JSON.stringify(all), /hidden|private|copies|Id/)
  for (const args of [
    { temporary: true },
    { context: { private: true } },
    { context: { draft: { private: true } } },
    { current: 1, rows: [{ id: 1, private: true }] },
  ])
    assert.equal(sharingBlocked(args), true)
  assert.equal(sharingBlocked({ current: 2, rows: [{ id: 1, private: true }] }), false)
})

test('Review masks identifiers, file names, contact details, account data and link keys', () => {
  const lines = [
    'https://example.org/file',
    '138 0000 0000',
    'someone@example.org',
    'model.stl',
    '示例市演示区大街 55 号',
    '格式 127.0.0.1:9000',
    'token = placeholder',
    '收件人：测试用户',
    '我叫测试用户',
    '收货地址演示小区',
    'www.example.org',
    '/tmp/example/item',
    'm_' + 'a'.repeat(24),
    randomUUID(),
    '#shared?key=' + 'q'.repeat(43),
  ]
  for (const line of lines) {
    const clean = redactShareText(line)
    assert.match(clean, /已隐藏/)
    assert.equal(redactShareText(clean), clean)
  }
  assert.equal(redactShareText(valid.text), valid.text)
  assert.equal(memberShareText('Agent.1 分享给我', 'agent.1'), '[已隐藏账号] 分享给我')
  assert.equal(memberShareText('Agentx1 分享给我', 'agent.1'), 'Agentx1 分享给我')
  assert.equal(memberShareText('蓝色，老张准备好了', '老张'), '蓝色，[已隐藏账号]准备好了')
  assert.equal(memberShareText('[已隐藏账号]', '隐藏'), '[已隐藏账号]')
  assert.equal(memberShareText('配色\ud800🎨', 'abc'), '配色�🎨')
  const fragment = '#shared?key=' + 'a'.repeat(43)
  assert.equal(readShareKey(fragment), 'a'.repeat(43))
  for (const invalid of [
    '#shared',
    fragment + '&key=bad',
    fragment + 'x',
    fragment.slice(0, -1),
    '#other?key=' + randomUUID(),
  ])
    assert.equal(readShareKey(invalid), '')
})

test('A member link grants text only, survives restart and is revocable only by its creator', async (t) => {
  const { db, request, owner, member, restart } = await setup(t)
  await request({}, '', valid, 401)
  await request({}, '', undefined, 401)
  await request({ cookie: member.cookie }, '', valid, 403)
  await request({ ...owner, cookie: member.cookie }, '', valid, 403)
  const before = Date.now()
  const { key, id, expiresAt } = await request(member, '', valid)
  assert.ok(expiresAt >= before + 86400000 && expiresAt <= Date.now() + 86400000)
  assert.match(key, /^[a-zA-Z0-9_-]{43}$/)
  assert.ok(!JSON.stringify(db.prepare('SELECT * FROM shared_conversations').all()).includes(key))
  await request({}, '/view', { key }, 401)
  await request({}, '/revoke', { id }, 401)
  await request({ ...owner, cookie: member.cookie }, '/view', { key }, 403)
  assert.deepEqual(await request(owner, ''), { items: [] })
  const { items } = await request(member, '')
  assert.equal(items.length, 1)
  assert.equal(items[0].id, id)
  assert.ok(!JSON.stringify(items).includes(key))
  await request(owner, '/revoke', { id }, 404)
  await restart()
  assert.deepEqual(await request(owner, '/view', { key }), { text: valid.text, expiresAt })
  assert.deepEqual(await request(member, '/revoke', { id }), { ok: true })
  const revoked = await request(owner, '/view', { key }, 404)
  assert.deepEqual(await request(member, '/view', { key: id }, 404), revoked)
  assert.deepEqual(await request(member, ''), { items: [] })
})

test('Creation requires explicit consent, bounded lifetime and reviewed plain text', async (t) => {
  const { request, owner } = await setup(t)
  for (const change of [
    { hours: 0 },
    { hours: 25 },
    { confirmed: false },
    { confirmed: undefined },
    { text: '' },
    { text: '  ' },
    { text: 'q'.repeat(shareLimit + 1) },
    { text: '邮箱地址: example@example.org' },
    { text: '方案来自 Owner' },
    { modelId: randomUUID() },
    { private: true },
    { temporary: true },
  ])
    await request(owner, '', { ...valid, ...change }, 400)
  assert.deepEqual(await request(owner, ''), { items: [] })
})
test('Expired links are unavailable immediately and do not count toward the owner quota', async (t) => {
  const { db, request, owner, member } = await setup(t)
  const { key, id } = await request(member, '', { ...valid, hours: 1 })
  db.prepare('UPDATE shared_conversations SET expires_at=? WHERE id=?').run(Date.now() - 1, id)
  await request(owner, '/view', { key }, 404)
  assert.deepEqual(await request(member, ''), { items: [] })
  for (let i = 0; i < 20; i++) await request(member, '', { ...valid, hours: 168 })
  await request(member, '', valid, 409)
  assert.equal((await request(member, '')).items.length, 20)
  assert.equal(db.prepare('SELECT count(*) AS n FROM shared_conversations').get().n, 20)
})

test('Disabling and re-enabling an author never restores their links', async (t) => {
  const { request, owner, member, memberId } = await setup(t)
  const { key } = await request(member, '', valid)
  await request(owner, '/api/admin/users/' + memberId, { disabled: true })
  await request(owner, '/view', { key }, 404)
  await request(owner, '/api/admin/users/' + memberId, { disabled: false })
  await request(owner, '/view', { key }, 404)
})
