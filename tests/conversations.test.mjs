import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { buildApp } from '../server/app.mjs'
import { clearChatSession, createChatHistory } from '../src/chat-history.mjs'
import { createConversationSync } from '../src/chat/sync.mjs'
import { boxAxisChoices } from '../src/chat/draft.mjs'

const path = '/api/conversations'
const origin = 'https://print.example.org'
const pair = (content) => [
  { role: 'user', content, provider: 'codex', codexMode: 'cli' },
  { role: 'assistant', content: '已生成草稿', provider: 'codex', codexMode: 'cli' },
]
class Storage extends Map {
  getItem(key) {
    return this.get(key) ?? null
  }
  setItem(key, value) {
    this.set(key, value)
  }
  removeItem(key) {
    this.delete(key)
  }
}
function browser(historyId, api) {
  const options = { session: new Storage(), local: new Storage() }
  const open = () => {
    const store = createChatHistory(historyId, options)
    return { store, sync: createConversationSync(store, historyId, api), open }
  }
  return open()
}

async function setup(t) {
  const dataDir = await mkdtemp(join(tmpdir(), 'printroom-sync-'))
  const admin = { username: 'owner', password: randomUUID() }
  const options = {
    dataDir,
    origin,
    adminUser: admin.username,
    adminPassword: admin.password,
    mailSend: null,
    agentEnv: {},
    google: false,
    printerFile: '',
    inventoryFile: '',
    haFile: '',
  }
  let app = await buildApp(options)
  t.after(async () => {
    await app.close()
    await rm(dataDir, { recursive: true, force: true })
  })
  async function call(url, { method = 'GET', headers = {}, body } = {}) {
    const res = await app.inject({
      url,
      method,
      payload: body,
      headers: { host: 'print.example.org', origin, ...headers },
    })
    assert.match(res.headers['cache-control'], /no-store/)
    if (res.statusCode >= 400) throw Object.assign(Error(res.json().error), { status: res.statusCode })
    return res
  }
  async function login(credentials, invite) {
    const res = await call(invite ? '/api/register' : '/api/login', {
      method: 'POST',
      body: { ...credentials, invite },
    })
    const cookie = 'printroom=' + res.cookies[0].value
    const { historyId } = res.json().user
    const api = async (url, opts = {}) =>
      (
        await call(url, {
          ...opts,
          headers: { ...opts.headers, cookie },
        })
      ).json()
    return { historyId, api, device: () => browser(historyId, api) }
  }
  const owner = await login(admin)
  const { code } = await owner.api('/api/admin/invites', {
    method: 'POST',
    body: { label: 'sync', limit: 1 },
  })
  const credentials = { username: 'member', password: randomUUID() }
  const member = await login(credentials, code)
  const other = await login(credentials)
  return {
    owner,
    member,
    other,
    call,
    dataDir,
    restart: async () => {
      await app.close()
      app = await buildApp(options)
    },
  }
}

test('same account on two browsers syncs a selected conversation, never other histories, drafts or files', async (t) => {
  const { member, other, restart } = await setup(t)
  const a = member.device(),
    b = other.device()
  a.store.save({ messages: pair('only-on-a') })
  const messages = pair('做一个支架')
  messages[1].settings = { layerHeight: 0.16, notes: 'private-note', materialIds: ['white'] }
  messages[1].model = { id: 'm1', name: 'private-filename' }
  const id = a.store.save({
    messages,
    model: messages[1].model,
    private: true,
    draft: 'private-draft',
    alternatives: [{ order: 1, messages: pair('密码：private-secret') }],
    versionOrder: 2,
    project: '家用',
  })
  await a.sync.changed(id)
  assert.deepEqual(await b.sync.list(), [])
  await a.sync.publish(id)
  assert.equal(a.sync.status().saved.revision, 1)
  await restart()
  const [copy] = await b.sync.list()
  assert.equal(copy.count, 2)
  assert.equal(copy.snapshot, undefined)
  assert.equal(copy.title, '做一个支架')
  const restored = await b.sync.pull(copy)
  assert.equal(b.store.list().length, 1)
  assert.equal(await b.sync.pull(copy), restored)
  const item = b.store.get(restored)
  assert.equal(item.project, '家用')
  assert.equal(item.private, true)
  assert.equal(item.missingModel, true)
  assert.equal(item.messages[1].settings.layerHeight, 0.16)
  assert.equal(item.messages[0].codexMode, 'cli')
  assert.equal(item.alternatives[0].messages[0].content, '已省略可能含有敏感信息的内容')
  assert.doesNotMatch(JSON.stringify(item), /private-|only-on-a/)
  assert.equal(b.store.get(restored, [{ id: 'm1', name: 'name-now' }]).model.name, 'name-now')

  // Simply opting in on a fresh device must not invalidate the first writer.
  await b.sync.publish(restored)
  assert.equal(b.sync.status().saved.revision, 1)
  b.sync.stop()
  // Downloading a copy does not activate uploads.
  b.store.rename(restored, '手机支架')
  await b.sync.changed(restored)
  assert.equal((await a.sync.list())[0].revision, 1)
  await b.sync.publish(restored)
  assert.equal(b.sync.status().saved.revision, 2)
  b.store.save({ id: restored, messages: [...item.messages, ...pair('宽 90 mm')] })
  await b.sync.changed(restored)
  assert.equal(b.sync.status().saved.revision, 3)
  a.store.save({ id, messages: [...messages, ...pair('宽 80 mm')] })
  await a.sync.changed(id)
  assert.equal(a.sync.status().conflict, true)
  const [newer] = await a.sync.list()
  assert.equal(newer.count, 4)
  assert.equal(newer.title, '手机支架')
  await assert.rejects(a.sync.remove(copy), { status: 409 })
  await assert.rejects(a.sync.pull(copy), /版本已变化/)
  const newerId = await a.sync.pull(newer)
  assert.notEqual(newerId, id)
  assert.equal(a.store.get(newerId).messages[2].content, '宽 90 mm')
  assert.equal(a.store.get(id).messages[2].content, '宽 80 mm')
  await a.sync.publish(id, true)
  assert.equal((await a.sync.list()).length, 2)
  await b.sync.remove(newer)
  assert.equal(b.sync.status(), null)
  assert.equal(b.store.get(restored).title, '手机支架')
  await assert.rejects(a.sync.pull(newer), { status: 404 })
  await b.sync.publish(restored)
  assert.equal(b.sync.status().conflict, true)
  assert.equal((await a.sync.list()).length, 1)
  a.store.clear()
  assert.equal((await a.sync.list()).length, 1)
})

test('an opted-in size clarification offers the same editable question on a second device', async (t) => {
  const { member, other } = await setup(t)
  const a = member.device()
  const b = other.device()
  const id = a.store.save({
    messages: [
      { role: 'user', provider: 'local', content: '做一个九十毫米的收纳盒，先别排队。' },
      {
        role: 'assistant',
        provider: 'local',
        content: '90 mm 指收纳盒的宽、深还是高？',
        localReason: '参数需要核对，未生成草稿。',
        boxAxisMm: 90,
      },
    ],
  })
  await a.sync.publish(id)
  const [copy] = await b.sync.list()
  assert.ok(copy, 'the server should accept a numeric measurement')
  const restored = await b.sync.pull(copy)
  const [question, answer] = b.store.get(restored).messages
  assert.equal(answer.boxAxisMm, 90)
  const choices = boxAxisChoices(question, answer.boxAxisMm)
  assert.equal(choices.length, 3)
  assert.equal(choices[1].message, '做一个深九十毫米的收纳盒，先别排队。')
})

test('history access follows the web account and its original namespace; expired copies stay gone', async (t) => {
  const { member, owner, call, dataDir } = await setup(t)
  const a = member.device()
  const id = a.store.save({ messages: pair('支架') })
  const snapshot = a.store.snapshot(id)
  const headers = { 'x-printroom-history': member.historyId }
  await assert.rejects(call(path), { status: 401 })
  await assert.rejects(member.api(path), { status: 403 })
  await assert.rejects(owner.api(path, { headers }), { status: 403 })
  await assert.rejects(owner.api(path, { method: 'POST', body: { snapshot }, headers }), { status: 403 })
  for (const extra of [
    { temporary: true },
    { file: 'raw' },
    { messages: [] },
    { messages: [{ ...snapshot.messages[0], model: { id: 'raw' } }] },
    { messages: [{ ...snapshot.messages[1], boxAxisMm: -1 }] },
    { messages: [{ ...snapshot.messages[1], boxAxisMm: '90' }] },
    { alternatives: [{ order: 1, messages: snapshot.messages, draft: 'raw' }] },
    { messages: Array(81).fill(snapshot.messages[0]) },
  ]) {
    await assert.rejects(
      member.api(path, { method: 'POST', body: { snapshot: { ...snapshot, ...extra } }, headers }),
      { status: 400 },
    )
  }
  snapshot.messages[0].content = '密码：do-not-store'
  const saved = await member.api(path, { method: 'POST', body: { snapshot }, headers })
  const url = path + '/' + saved.id
  assert.doesNotMatch(JSON.stringify(await member.api(url, { headers })), /do-not-store/)
  const own = owner.device()
  assert.deepEqual(await own.sync.list(), [])
  await assert.rejects(own.sync.pull(saved), { status: 404 })
  await assert.rejects(own.sync.remove(saved), { status: 409 })
  assert.equal((await a.sync.list()).length, 1)
  for (let i = 1; i < 32; i++) {
    await member.api(path, { method: 'POST', body: { snapshot }, headers })
  }
  await assert.rejects(member.api(path, { method: 'POST', body: { snapshot }, headers }), { status: 409 })
  const db = new DatabaseSync(join(dataDir, 'printroom.sqlite'))
  try {
    db.prepare('UPDATE conversations SET updated_at=? WHERE id=?').run(Date.now() - 30 * 86400000, saved.id)
    await assert.rejects(a.sync.pull(saved), { status: 404 })
    assert.equal(db.prepare('SELECT count(*) AS n FROM conversations').get().n, 31)
  } finally {
    db.close()
  }
})

test('no implicit uploads after opt-out, reload, switching, stale async completion or logout', async () => {
  const history = 'f'.repeat(32)
  const calls = []
  const pending = []
  const api = (_, opts) => {
    calls.push(opts)
    return new Promise((resolve) => pending.push(resolve))
  }
  const a = browser(history, api)
  assert.equal(a.store.save({ temporary: true, messages: pair('temporary') }), null)
  const id = a.store.save({ messages: pair('A') })
  const item = { id: 'a'.repeat(32), revision: 1 }
  const first = a.sync.publish(id)
  a.store.rename(id, '新标题')
  a.sync.changed(id)
  assert.equal(calls.length, 1)
  pending.shift()(item)
  await Promise.resolve()
  assert.equal(calls[1].method, 'PUT')
  assert.equal(calls[1].body.snapshot.title, '新标题')
  pending.shift()({ ...item, revision: 2 })
  await first
  a.sync.stop()
  a.store.rename(id, '本机更名')
  a.sync.changed(id)
  const again = a.open()
  assert.equal(again.store.remote(id).revision, 2)
  again.sync.changed(id)
  assert.equal(calls.length, 2)
  const write = again.sync.publish(id)
  again.sync.changed(null)
  assert.ok(calls.at(-1).signal.aborted)
  pending.shift()({ ...item, revision: 3 })
  await write
  assert.equal(again.store.remote(id).revision, 2)
  assert.equal(again.sync.status(), null)
  const run = again.sync.publish(id)
  clearChatSession(history)
  pending.shift()({ ...item, revision: 3 })
  await run
  assert.equal(again.sync.status(), null)
  assert.equal(again.store.snapshot(id), null)
})

test('a full tab or failed browser storage never evicts local history on retrieval', async () => {
  const identity = 'b'.repeat(32)
  const item = { id: 'd'.repeat(32), revision: 1 }
  const a = browser(identity, async () => ({ snapshot, revision: 1 }))
  for (let i = 0; i < 32; i++) a.store.save({ messages: pair('本机' + i) })
  const before = a.store.list()
  const snapshot = { ...a.store.snapshot(before[0].id), id: item.id }
  await assert.rejects(a.sync.pull(item), /空间不足/)
  assert.deepEqual(a.store.list(), before)
  const unavailable = new Storage()
  unavailable.setItem = () => {
    throw Error()
  }
  const b = createChatHistory(identity, { session: unavailable, local: new Storage() })
  assert.equal(b.importConversation(snapshot, item), null)
  assert.equal(b.list().length, 0)
})

test('preview RGB round trips through an opted-in account copy and invalid RGB is rejected', async (t) => {
  const { member, other } = await setup(t)
  const a = member.device()
  const b = other.device()
  const messages = [
    { role: 'user', content: '做个白盒', provider: 'local' },
    {
      role: 'assistant',
      content: '已生成',
      modelId: 'm1',
      modelOperation: 'box',
      provider: 'local',
      previewHex: '#f5f5f2',
    },
  ]
  const id = a.store.save({ messages })
  await a.sync.publish(id)
  const [remote] = await b.sync.list()
  const saved = await b.sync.pull(remote)
  assert.equal(b.store.get(saved, [{ id: 'm1' }]).messages[1].previewHex, '#f5f5f2')
  const snapshot = a.store.snapshot(id)
  snapshot.messages[1].previewHex = '#ffffff99'
  await assert.rejects(
    member.api(path, {
      method: 'POST',
      headers: { 'x-printroom-history': member.historyId },
      body: { snapshot },
    }),
    { status: 400 },
  )
})
