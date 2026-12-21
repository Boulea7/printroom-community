import assert from 'node:assert/strict'
import test from 'node:test'
import { clearChatSession, createChatHistory } from '../src/chat-history.mjs'

const a = 'a'.repeat(32)
const b = 'b'.repeat(32)

class Storage extends Map {
  get length() {
    return this.size
  }
  key(i) {
    return [...this.keys()][i]
  }
  getItem(k) {
    return this.get(k) ?? null
  }
  setItem(k, v) {
    this.set(k, v)
  }
  removeItem(k) {
    this.delete(k)
  }
}
function fixture() {
  const session = new Storage()
  const local = new Storage()
  let time = Date.now()
  return {
    session,
    local,
    advance(days) {
      time += days * 86400000
    },
    open: (user = a) => createChatHistory(user, { session, local, now: () => time }),
  }
}
const conversation = (content) => ({
  messages: [
    { role: 'user', content },
    { role: 'assistant', content: 'PETG 适合功能件' },
  ],
})

test('default history is tab-local, account specific, private and searchable', () => {
  const f = fixture()
  const store = f.open()
  const first = store.save(conversation('方盒'))
  const second = store.save(conversation('脚垫'))
  assert.equal(store.persistent, false)
  assert.equal(f.local.size, 0)
  assert.equal(f.open(b).list().length, 0)
  assert.equal(f.open().current().id, second)
  assert.equal(store.list('ＰＥＴＧ').length, 2)
  assert.equal(store.list('脚垫')[0].id, second)
  assert.equal(store.rename(first, ' 线夹 '), true)
  assert.equal(store.rename(first, ' '), false)
  store.select(first)
  assert.equal(f.open().current().title, '线夹')
  store.select(null)
  assert.equal(f.open().current(), null)
  store.remove(first)
  assert.equal(f.open().get(first), null)
  store.clear()
  assert.equal(f.session.size, 0)
})

test('model IDs resolve against this user’s model library only, no files, keys or drafts', () => {
  const f = fixture()
  const model = { id: 'model_1', name: 'private-file', file: new Uint8Array([1]), url: 'private-path' }
  const settings = { nozzle: 0.4, supports: false, materialIds: ['red'], token: 'private-code' }
  const store = f.open()
  const id = store.save({
    model,
    text: 'private-draft',
    messages: [
      { role: 'user', content: 'password: private-value', provider: 'codex', model },
      {
        role: 'assistant',
        content: '已处理',
        sourceModel: model,
        settings,
        warning: '核对尺寸',
        provider: 'codex',
      },
    ],
  })
  assert.doesNotMatch([...f.session.values()].join(''), /private-/)
  const restored = f.open().get(id)
  assert.equal(restored.model, null)
  assert.equal(restored.missingModel, true)
  assert.equal(restored.messages[1].missingSourceModel, true)
  const live = f.open().current([model])
  assert.equal(live.model, model)
  assert.equal(live.messages[1].sourceModel, model)
  assert.equal(live.messages[1].warning, '核对尺寸')
  assert.deepEqual(live.messages[1].settings, { nozzle: 0.4, supports: false, materialIds: ['red'] })
  live.messages[1].settings.materialIds.length = 0
  assert.equal(store.current().messages[1].settings.materialIds.length, 1)
})

test('explicit retention, conflict detection, removal and expiration', () => {
  const f = fixture()
  const store = f.open()
  const id = store.save(conversation('原始'))
  assert.equal(store.setPersistent(true), true)
  assert.equal(f.session.size, 0)
  assert.equal(f.open().persistent, true)
  const stale = f.open()
  store.rename(id, '新标题')
  assert.equal(stale.remove(id), false)
  assert.match(stale.warning, /刷新/)
  assert.equal(f.open().current().title, '新标题')
  store.setPersistent(false)
  assert.equal(f.local.size, 0)
  assert.equal(f.open().current().title, '新标题')
  store.setPersistent(true)
  f.advance(30)
  assert.deepEqual(f.open().list(), [])
  assert.doesNotMatch([...f.local.values()].join(''), /新标题/)
})

test('logout invalidates older callbacks and purges only tab-local Printroom history', () => {
  const f = fixture()
  const original = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage')
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: f.session })
  try {
    f.session.set('unrelated', 'keep')
    const store = f.open()
    store.save(conversation('临时内容'))
    const other = f.open(b)
    other.save(conversation('另一位用户'))
    clearChatSession(a)
    assert.equal(f.open().current(), null)
    assert.equal(store.save(conversation('延迟回复')), null)
    assert.equal(store.current(), null)
    assert.equal(other.list().length, 1)
    clearChatSession()
    assert.equal(f.session.size, 1)
    assert.equal(f.session.getItem('unrelated'), 'keep')
  } finally {
    if (original) Object.defineProperty(globalThis, 'sessionStorage', original)
    else delete globalThis.sessionStorage
  }
})

test('invalid identities, unavailable storage and bad snapshots never load another account', () => {
  const f = fixture()
  f.open().save(conversation('不可见'))
  const [key, raw] = [...f.session][0]
  f.session.set(key.replace(a, b), raw)
  assert.equal(f.open(b).current(), null)
  for (const bad of ['{', 'null', '{}', 'x'.repeat(760000)]) {
    f.session.set(key, bad)
    const open = f.open()
    assert.equal(open.current(), null)
    assert.ok(open.warning)
  }
  const old = f.open(1)
  old.save(conversation('旧接口'))
  assert.ok(old.warning)
  assert.equal(f.open(1).current(), null)
  const broken = new Proxy(
    {},
    {
      get() {
        throw Error('blocked')
      },
    },
  )
  const temporary = createChatHistory(a, { local: broken, session: broken })
  temporary.save(conversation('仅内存'))
  assert.equal(temporary.setPersistent(true), false)
  assert.equal(temporary.persistent, false)
  assert.equal(temporary.list().length, 1)
  assert.ok(temporary.warning)
})

test('large conversations and older threads are bounded, newest retained', () => {
  const f = fixture()
  const store = f.open()
  for (let i = 0; i < 35; i++) store.save(conversation(String(i)))
  assert.equal(f.open().list().length, 32)
  const messages = Array.from({ length: 100 }, (_, i) => ({
    role: i % 2 ? 'assistant' : 'user',
    content: String(i),
  }))
  store.save({ messages })
  assert.equal(f.open().current().messages.length, 80)
  assert.equal(f.open().current().messages[0].content, '20')
  store.save({ messages: messages.map((m) => ({ ...m, content: 'x'.repeat(16000) })) })
  assert.ok([...f.session.values()][0].length <= 750000)
  assert.ok(f.open().current().messages.length > 0)
})

test('quota errors retain in-memory replies without silently switching to local storage', () => {
  const f = fixture()
  const store = f.open()
  const id = store.save(conversation('小盒'))
  f.local.setItem = () => {
    throw Error('QuotaExceededError')
  }
  assert.equal(store.setPersistent('false'), false)
  assert.equal(store.setPersistent(true), false)
  assert.equal(store.persistent, false)
  assert.equal(f.open().current().id, id)
  f.session.setItem = () => {
    throw Error('QuotaExceededError')
  }
  store.save(conversation('第二个'))
  assert.equal(store.current().title, '第二个')
  assert.equal(f.open().current().title, '小盒')
  assert.equal(f.local.size, 0)
  assert.ok(store.warning)
})
