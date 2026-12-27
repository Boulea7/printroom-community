import assert from 'node:assert/strict'
import test from 'node:test'
import { clearChatSession, createChatHistory, topicOutline } from '../src/chat-history.mjs'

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

test('only a local clarification retains a numeric dimension for the editable follow-up', () => {
  for (const [provider, mm, expected] of [
    ['local', 90, 90],
    ['local', -1, undefined],
    ['local', '90', undefined],
    ['codex', 90, undefined],
  ]) {
    const f = fixture()
    const draft = conversation('做个九十毫米收纳盒')
    Object.assign(draft.messages[1], { provider, localReason: '待核对', boxAxisMm: mm })
    f.open().save(draft)
    assert.equal(f.open().current().messages[1].boxAxisMm, expected)
  }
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
  const model = {
    id: 'model_1',
    name: 'private-file',
    file: new Uint8Array([1]),
    url: 'private-path',
  }
  const settings = {
    nozzle: 0.4,
    supports: false,
    materialIds: ['red'],
    token: 'private-code',
  }
  const store = f.open()
  const id = store.save({
    model,
    text: 'private-draft',
    messages: [
      {
        role: 'user',
        content: 'password: private-value',
        provider: 'codex',
        model,
      },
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
  assert.deepEqual(live.messages[1].settings, {
    nozzle: 0.4,
    supports: false,
    materialIds: ['red'],
  })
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
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    value: f.session,
  })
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
  store.save({
    messages: messages.map((m) => ({ ...m, content: 'x'.repeat(16000) })),
  })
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

test('pin, archive, restore, search by body and save preserve stable identities', () => {
  const f = fixture()
  const store = f.open()
  const one = store.save(conversation('第一条'))
  const two = store.save(conversation('第二条'))
  store.pin(one, true)
  assert.deepEqual(
    store.list().map((x) => x.id),
    [one, two],
  )
  store.save({ ...conversation('重新提问'), id: one })
  assert.equal(store.list('Ｐｅｔｇ')[0].snippet, 'PETG 适合功能件')
  store.archive(one, true)
  assert.equal(f.open().current(), null)
  const history = f.open()
  assert.equal(history.list()[0].pinned, true)
  assert.equal(history.list()[0].archived, true)
  history.archive(one, false)
  assert.equal(history.get(one).archived, false)
  history.pin(one, false)
  assert.equal(history.get(one).pinned, false)
  assert.equal(history.archive('unknown', true), false)
})

test('branches stop at the selected turn, keeping the right model reference and original history', () => {
  const f = fixture()
  const store = f.open()
  const messages = [
    { role: 'user', content: '盒子' },
    { role: 'assistant', content: '已生成盒子', model: { id: 'first' } },
    { role: 'user', content: '放大' },
    { role: 'assistant', content: '已放大', model: { id: 'second' } },
  ]
  const id = store.save({ messages, model: { id: 'second' } })
  store.pin(id, true)
  store.archive(id, true)
  assert.equal(store.fork(id, -1), null)
  assert.equal(store.fork(id, 4), null)
  const branch = store.fork(id, 1)
  const restored = f.open()
  assert.notEqual(branch, id)
  assert.equal(restored.current().id, branch)
  assert.equal(restored.current().archived, false)
  assert.equal(restored.current().pinned, false)
  assert.equal(restored.current().messages.length, 2)
  assert.equal(restored.current().modelId, 'first')
  assert.equal(restored.get(id).modelId, 'second')
  assert.equal(restored.get(id).messages.length, 4)
  assert.equal(restored.get(id).archived, true)
  for (let i = 2; i < 32; i++) restored.save(conversation('新对话'))
  assert.equal(restored.fork(id), null)
  assert.ok(restored.warning)
  assert.ok(restored.get(id))
})

test('damaged local history never opts a new conversation into retention', () => {
  const f = fixture()
  f.open().save(conversation('标签内讨论'))
  const [key] = f.session.keys()
  f.local.set(key, '{')
  const recovered = f.open()
  assert.equal(recovered.persistent, false)
  assert.equal(recovered.current().title, '标签内讨论')
  assert.ok(recovered.warning)
  recovered.save(conversation('仍在标签中'))
  assert.equal(f.local.get(key), '{')
  assert.equal(f.open().current().title, '仍在标签中')
  assert.equal(recovered.setPersistent(true), true)
  assert.equal(f.open().persistent, true)
  assert.equal(f.open().current().title, '仍在标签中')
})

test('private jobs retain only a sticky privacy flag across reload, branch and retention changes', () => {
  const f = fixture()
  const store = f.open()
  const id = store.save({
    ...conversation('外壳'),
    private: true,
    draft: { private: true, delivery: 'shipping', address: 'omitted-address' },
    context: { name: 'omitted-name' },
  })
  assert.equal(f.open().current().private, true)
  assert.doesNotMatch([...f.session.values()].join(''), /omitted-|shipping|draft|context/)
  assert.equal(Object.hasOwn(store.list()[0], 'private'), false)
  store.save({ ...conversation('修改外壳'), id, private: false })
  assert.equal(store.get(id).private, true)
  assert.equal(store.setPersistent(true), true)
  const reopened = f.open()
  const branch = reopened.fork(id, 0)
  assert.equal(f.open().current().private, true)
  assert.equal(reopened.get(branch).private, true)
  assert.equal(reopened.setPersistent(false), true)
  assert.equal(f.open().get(id).private, true)
  assert.equal(f.open().get(branch).private, true)
})

test('ordinary threads do not store a privacy field or inherit one from another thread', () => {
  const f = fixture()
  const store = f.open()
  store.save({ ...conversation('私密'), private: true })
  for (const value of [undefined, false, 'true', { private: true }]) {
    const id = store.save({ ...conversation('普通'), private: value })
    assert.equal(Object.hasOwn(f.open().get(id), 'private'), false)
  }
  const snapshot = JSON.parse([...f.session.values()][0])
  assert.equal(snapshot.rows.filter((row) => Object.hasOwn(row, 'private')).length, 1)
})

test('only actual Codex responses retain a recognized execution mode, never a local reason', () => {
  const f = fixture()
  const store = f.open()
  for (const mode of ['cli', 'api', undefined, 'not-a-mode']) {
    const id = store.save({
      messages: [
        { role: 'user', provider: 'codex', content: '检查尺寸' },
        {
          role: 'assistant',
          provider: 'codex',
          content: '已处理',
          codexMode: mode,
          localReason: 'omit-me',
        },
      ],
    })
    const reply = f.open().get(id).messages[1]
    assert.equal(reply.codexMode, ['cli', 'api'].includes(mode) ? mode : undefined)
    assert.equal(reply.localReason, undefined)
  }
  assert.doesNotMatch([...f.session.values()].join(''), /not-a-mode|omit-me/)
})

test('legacy local-only answers keep both sides out of remote history, including after branching', () => {
  const f = fixture()
  const store = f.open()
  const reason = '设备状态与排期由本机直接读取，未调用外部模型。'
  const id = store.save({
    messages: [
      { role: 'user', provider: 'local', content: '排队时间' },
      {
        role: 'assistant',
        provider: 'local',
        content: '空闲',
        localReason: reason,
        codexMode: 'api',
      },
    ],
  })
  const [key, raw] = [...f.session][0]
  const legacy = JSON.parse(raw)
  Object.assign(legacy.rows[0].messages[0], {
    provider: 'codex',
    codexMode: 'cli',
  })
  f.session.setItem(key, JSON.stringify(legacy))
  const restored = f.open()
  const [q, a] = restored.get(id).messages
  assert.equal(q.provider, 'local')
  assert.equal(q.codexMode, undefined)
  assert.equal(a.localReason, reason)
  assert.equal(a.codexMode, undefined)
  const branch = restored.fork(id, 0)
  assert.equal(f.open().get(branch).messages[0].provider, 'local')
})

test('local explanations are bounded, sanitized and limited to assistant turns', () => {
  const f = fixture()
  const store = f.open()
  for (const text of ['长'.repeat(500), 'token: omit-me']) {
    store.save({
      messages: [
        {
          role: 'user',
          provider: 'local',
          content: '问题',
          localReason: 'omit-me',
        },
        {
          role: 'assistant',
          provider: 'local',
          content: '回答',
          localReason: text,
        },
      ],
    })
    const [q, a] = f.open().current().messages
    assert.equal(q.localReason, undefined)
    assert.ok(a.localReason.length <= 240)
    assert.doesNotMatch([...f.session.values()].join(''), /omit-me/)
  }
})

test('model operation labels survive reload only for recognized assistant output', () => {
  const f = fixture()
  const store = f.open()
  for (const operation of ['edit', 'box', 'tag', 'pad', 'unsupported']) {
    store.save({
      messages: [
        { role: 'user', content: '测试模型', modelOperation: 'box' },
        {
          role: 'assistant',
          content: '已处理',
          model: { id: 'v2' },
          modelOperation: operation,
        },
      ],
    })
    const [q, a] = f.open().current([{ id: 'v2' }]).messages
    assert.equal(q.modelOperation, undefined)
    assert.equal(a.modelOperation, operation === 'unsupported' ? undefined : operation)
  }
})

test('project, search hits and sorting are account-local and filenames resolve live', () => {
  const f = fixture()
  const store = f.open()
  const desk = conversation('盒子')
  desk.messages[1].model = { id: 'in-1', name: 'old-part.stl' }
  const first = store.save(desk)
  f.advance(1)
  const next = store.save(conversation('笔筒'))
  assert.equal(store.rename(first, '项目 B', '  办公桌  '), true)
  store.save({ id: first, ...desk })
  store.pin(first, true)
  assert.equal(store.list('办公桌')[0].id, first)
  assert.equal(store.list('', { project: '' })[0].id, next)
  assert.equal(store.list('', { project: '办公桌' })[0].id, first)
  assert.equal(store.list('盒子')[0].hitKey, 0)
  assert.equal(store.list('PETG')[0].hitKey, 1)
  assert.equal(store.list('part.stl').length, 0)
  const [hit] = store.list('part.stl', {
    models: [{ id: 'in-1', name: 'Part.stl' }],
  })
  assert.equal(hit.snippet, 'Part.stl')
  assert.equal(hit.hitKey, 1)
  assert.equal(hit.hasModel, true)
  assert.ok(!JSON.stringify([...f.session.values()]).includes('part.stl'))
  f.advance(1)
  const fork = store.fork(first)
  assert.equal(store.get(fork).project, '办公桌')
  store.rename(first, '001', '')
  assert.equal(store.list('', { sort: 'title' })[0].id, first)
  assert.equal(store.list('', { sort: 'oldest' }).at(-1).id, fork)
  store.setPersistent(true)
  assert.equal(f.open().get(first).project, undefined)
  assert.equal(f.open().get(fork).project, '办公桌')
  assert.equal(f.open(b).list('办公桌').length, 0)
})

test('inactive branches reuse redaction, provider correction, revision order, and model lookup', () => {
  const f = fixture()
  const store = f.open()
  const path = {
    ...conversation('重试'),
    order: 2,
    modelId: 'part',
    draft: 'never-save',
  }
  path.messages[0].revisionId = 0
  path.messages[0].provider = 'codex'
  path.messages[1].model = { id: 'part', name: 'never-save' }
  path.messages[1].content = 'password: never-save'
  path.messages[1].revisionId = 6
  path.alternatives = [path]
  const id = store.save({
    ...conversation('原版'),
    alternative: 'never-save',
    alternatives: [path, { ...path, order: -1 }, { ...path, order: undefined }],
    versionOrder: 1,
  })
  assert.ok(![...f.session.values()][0].includes('never-save'))
  store.rename(id, '更名')
  store.save({ ...conversation('继续'), id })
  const row = f.open().get(id, [{ id: 'part', name: '新件' }])
  assert.equal(row.versionOrder, 1)
  assert.equal(row.alternatives.length, 1)
  const previous = row.alternatives[0]
  assert.equal(previous.order, 2)
  assert.equal(previous.modelId, 'part')
  assert.equal(previous.messages[1].model.name, '新件')
  assert.equal(previous.messages[0].provider, 'local')
  assert.equal(previous.messages[0].revisionId, 0)
  assert.equal(previous.messages[1].revisionId, 6)
  assert.equal(f.open().get(id).alternatives[0].messages[1].missingModel, true)
  assert.equal(f.open().list('重试').length, 0)
  assert.equal(store.get(store.fork(id)).alternatives.length, 0)
  store.save({ ...conversation('新'), id, alternatives: [] })
  assert.equal(f.open().get(id).alternatives.length, 0)
})

test('bound inactive paths and discard old versions before pruning independent recent topics', () => {
  const f = fixture()
  const store = f.open()
  const prior = store.save(conversation('first'))
  const many = Array.from({ length: 10 }, (_, order) => ({
    ...conversation('a'),
    order,
  }))
  const id = store.save({ ...conversation('last'), alternatives: many })
  assert.deepEqual(
    f
      .open()
      .current()
      .alternatives.map((p) => p.order),
    [2, 3, 4, 5, 6, 7, 8, 9],
  )
  const big = Array.from({ length: 40 }, (_, i) => ({
    role: i % 2 ? 'assistant' : 'user',
    content: 'x'.repeat(15000),
  }))
  store.save({
    ...conversation('last'),
    id,
    alternatives: [
      { order: 2, messages: big },
      { order: 1, messages: big },
    ],
  })
  assert.ok(f.open().get(prior))
  assert.deepEqual(
    f
      .open()
      .current()
      .alternatives.map((p) => p.order),
    [2],
  )
  assert.ok([...f.session.values()][0].length <= 750000)
})

test('long versions trim the same prefix without reconnecting unrelated old paths', () => {
  const f = fixture(),
    store = f.open()
  const active = Array.from({ length: 82 }, (_, i) => ({
    role: i % 2 ? 'assistant' : 'user',
    content: 'turn ' + i,
  }))
  const sibling = structuredClone(active)
  active[80].revisionId = 2
  const unrelated = structuredClone(sibling)
  unrelated[0].revisionId = 1
  store.save({
    messages: active,
    alternatives: [
      { messages: sibling, order: 0 },
      { messages: unrelated, order: 1 },
    ],
    versionOrder: 2,
  })
  const row = f.open().current()
  assert.equal(row.messages.length, 80)
  assert.equal(row.alternatives.length, 1)
  assert.equal(row.alternatives[0].order, 0)
  assert.equal(row.alternatives[0].messages.length, 80)
  assert.deepEqual(row.messages.slice(0, 78), row.alternatives[0].messages.slice(0, 78))
  assert.equal(row.alternatives[0].messages[78].key, 78)
  assert.equal(row.alternatives[0].messages[78].revisionId, undefined)
  assert.equal(row.messages[78].revisionId, 2)
})

test('a longer original path can share the trim window only with a genuine sibling, never on read', () => {
  const f = fixture(),
    store = f.open()
  const messages = Array.from({ length: 82 }, (_, i) => ({
    role: i % 2 ? 'assistant' : 'user',
    content: 'turn ' + i,
  }))
  const short = structuredClone(messages.slice(0, 80))
  short[78].revisionId = 1
  const original = { messages, order: 0 }
  const id = store.save({ messages: short, versionOrder: 1, alternatives: [original] })
  assert.equal(f.open().get(id).messages.length, 78)
  assert.equal(f.open().get(id).alternatives[0].messages.length, 80)
  const unrelated = structuredClone(original)
  unrelated.messages[0].content = 'unrelated'
  store.save({ id, messages: short, versionOrder: 1, alternatives: [unrelated] })
  assert.equal(f.open().get(id).messages.length, 80)
  assert.equal(f.open().get(id).alternatives.length, 0)
  const [key, raw] = [...f.session.entries()][0]
  const snapshot = JSON.parse(raw)
  snapshot.rows[0].alternatives = [original]
  f.session.setItem(key, JSON.stringify(snapshot))
  assert.equal(f.open().get(id).messages.length, 80)
  assert.equal(f.open().get(id).alternatives.length, 0)
})

test('auto titles follow versions but manual titles, trimmed topics and branch labels remain stable', () => {
  const f = fixture(),
    store = f.open()
  const id = store.save({ ...conversation('原文'), versionOrder: 0 })
  store.rename(id, '原文', '收纳')
  store.save({ ...conversation('改写'), versionOrder: 1, id })
  assert.equal(f.open().get(id).title, '改写')
  const fork = store.fork(id)
  store.save({ ...conversation('调整'), versionOrder: 2, id: fork })
  assert.equal(f.open().get(fork).title, '分支 · 改写')
  store.rename(id, '改写')
  const restored = f.open()
  restored.save({ ...conversation('新内容'), versionOrder: 2, id })
  assert.equal(restored.get(id).title, '改写')
  assert.equal(restored.get(id).project, '收纳')
  const long = restored.save({
    messages: Array.from({ length: 82 }, (_, i) => ({
      role: i % 2 ? 'assistant' : 'user',
      content: String(i),
    })),
    versionOrder: 0,
  })
  restored.save({ ...conversation('new'), id: long, versionOrder: 1 })
  assert.equal(f.open().get(long).title, '2')
})

test('topic filters combine time, project, pinned state and current model results without leaking a draft', () => {
  const f = fixture(),
    s = f.open()
  const first = s.save({ ...conversation('盒子甲'), model: { id: 'c3', name: 'hidden.stl' } })
  s.rename(first, '第一版', '工作间')
  s.pin(first, true)
  f.advance(2)
  const next = s.save({ ...conversation('盒子乙'), private: true })
  s.rename(next, '第二版', '工作间')
  const withModel = s.save({
    messages: [
      { role: 'user', content: '再做一只盒子', sourceModelId: 'c4' },
      { role: 'assistant', content: '已生成' },
    ],
  })
  assert.equal(
    s.list().some((x) => 'preview' in x),
    false,
  )
  assert.equal(s.list('', { previews: true }).find((x) => x.id === first).preview, '盒子甲')
  assert.equal('preview' in s.list('', { previews: true }).find((x) => x.id === next), false)
  assert.equal(
    s.list('', { previews: true }).some((x) => 'private' in x),
    false,
  )
  const ids = (filter) => s.list('', filter).map((x) => x.id)
  assert.deepEqual(ids({ project: '工作间', period: 'day' }), [next])
  assert.deepEqual(ids({ kind: 'model', period: 'day' }), [withModel])
  assert.deepEqual(ids({ kind: 'pinned', period: 'day' }), [])
  assert.deepEqual(ids({ kind: 'model', project: '工作间', period: 'week' }), [first])
  assert.deepEqual(ids({ kind: 'pinned', period: 'week' }), [first])
  assert.equal(s.list('盒子', { period: 'day', kind: 'model', previews: true })[0].hitKey, 0)
  f.advance(6)
  assert.deepEqual(ids({ kind: 'pinned', period: 'week' }), [])
  assert.deepEqual(ids({ kind: 'pinned', period: 'month' }), [first])
  assert.deepEqual(ids({ period: 'day' }), [])
  assert.equal(s.list().length, 3)
})

test('bulk project and pin operations are one metadata write, do not change drafts, and rollback on conflict', () => {
  const f = fixture()
  const s = f.open()
  const a = s.save({ ...conversation('第一项'), private: true })
  const b = s.save({ ...conversation('第二项'), model: { id: 'c2' } })
  const initial = s.current()
  let writes = 0
  f.session.setItem = (...args) => {
    writes++
    Storage.prototype.setItem.call(f.session, ...args)
  }
  assert.equal(s.organize([a, b], 'move', '  工作室   2 '), true)
  assert.equal(writes, 1)
  assert.equal(s.list('', { project: '工作室 2' }).length, 2)
  assert.equal(s.current().id, b)
  assert.deepEqual(s.current().messages, initial.messages)
  assert.equal(s.current().updatedAt, initial.updatedAt)
  assert.equal(s.current().titleLocked, initial.titleLocked)
  assert.equal(s.organize([b, 'missing'], 'unpin'), false)
  assert.equal(s.organize([b], 'delete'), false)
  assert.equal(s.organize([a, b], 'move', null), false)
  assert.equal(writes, 1)
  assert.equal(s.organize([a, b], 'pin'), true)
  assert.equal(s.list('', { kind: 'pinned' }).length, 2)
  assert.equal(s.organize([a, b], 'unpin'), true)
  assert.equal(s.organize([a, b], 'move', ' '), true)
  assert.equal(s.list('', { project: '' }).length, 2)
  assert.equal(s.list('', { kind: 'pinned' }).length, 0)
  assert.equal(writes, 4)
  f.session.setItem = () => {
    throw Error('quota')
  }
  assert.equal(s.organize([a, b], 'pin'), false)
  assert.equal(s.list('', { kind: 'pinned' }).length, 0)
  assert.ok(s.warning)
  assert.equal(s.setPersistent(true), true)
  const stale = f.open()
  assert.equal(s.organize([a, b], 'move', '正式'), true)
  assert.equal(stale.organize([a, b], 'move', '不该写入'), false)
  assert.ok(stale.warning)
  assert.equal(stale.list('', { project: '' }).length, 2)
  assert.equal(f.open().list('', { project: '正式' }).length, 2)
})

test('long geometry topics use returned dimensions, preserving short and user-supplied titles', () => {
  const f = fixture()
  const store = f.open()
  const question = '做一个九十六乘六十四乘三十二，不对，宽改成八十毫米的收纳盒'
  const receipt =
    '已生成开口盒的 STL 草稿，壁厚和底厚均为 1.6 mm，未加入队列。\n单件 80 × 64 × 32 mm，2 份按几何粗估 75 分钟，不含排队和清台。以切片为准。'
  const proposal = (content, id = 'v1', reply = receipt) => ({
    messages: [
      { role: 'user', content },
      { role: 'assistant', content: reply, modelOperation: 'box', modelId: id },
    ],
  })
  const id = store.save(proposal(question))
  assert.equal(store.get(id).title, '收纳盒 · 80 × 64 × 32 mm')
  store.rename(id, '书桌用')
  store.save({ ...proposal(question), id })
  assert.equal(f.open().get(id).title, '书桌用')
  for (const draft of [
    proposal('换个盒子'),
    proposal(question, null),
    proposal(question, 'v1', '单件 80 × 64 × 32 mm，'),
  ]) {
    const other = store.save(draft)
    assert.equal(store.get(other).title, draft.messages[0].content.slice(0, 32))
  }
})

const boxTopic = '收纳盒 · 96 × 64 × 32 mm'
const revision = () => [
  { role: 'user', key: 0, content: '做一个八十毫米的开口收纳盒，说错了，改成九十六毫米，暂不排队' },
  {
    role: 'assistant',
    key: 1,
    content: '已生成开口盒的 STL 草稿，未加入队列。\n单件 96 × 64 × 32 mm，2 份。',
    model: { id: 'a', dimensions: [96, 64, 32] },
    modelOperation: 'box',
  },
  { role: 'user', key: 2, content: '改成 150，不对，宽 120，保留别的参数' },
  {
    role: 'assistant',
    key: 3,
    content: '已放大。',
    model: { id: 'b', dimensions: [120, 80, 40] },
    sourceModel: { id: 'a' },
    modelOperation: 'edit',
  },
]

test('draft sizes follow the visible branch and leave history searchable by the first result', () => {
  const f = fixture(),
    store = f.open()
  const messages = revision()
  const id = store.save({ messages })
  const row = store.list('96 × 64')[0]
  assert.equal(row.id, id)
  assert.equal(row.autoModelTitle, true)
  const before = f.open().get(id)
  const visible = store.get(
    id,
    messages.flatMap((turn) => (turn.model ? [turn.model] : [])),
  ).messages
  const { heading, questions } = topicOutline(visible, row.title, row.autoModelTitle)
  assert.equal(heading, '收纳盒 · 新稿 · 120 × 80 × 40 mm')
  assert.deepEqual(
    questions.map((q) => [q.key, q.draft]),
    [
      [0, '96 × 64 × 32 mm'],
      [2, '120 × 80 × 40 mm'],
    ],
  )
  assert.equal(topicOutline(visible.slice(0, 2), row.title, true).heading, boxTopic)
  assert.deepEqual(f.open().get(id), before)
  assert.equal(row.title, boxTopic)
  store.rename(id, '桌边收纳')
  assert.equal(store.list()[0].autoModelTitle, undefined)
  assert.equal(topicOutline(visible, store.list()[0].title).heading, '桌边收纳')
  store.rename(id, boxTopic)
  assert.equal(store.list()[0].autoModelTitle, undefined)
  assert.equal(topicOutline(visible, boxTopic).heading, boxTopic)
})

test('directory reports measured drafts only, drops stale dimensions and keeps the selected question key', () => {
  const messages = revision()
  const view = () => topicOutline(messages, boxTopic, true)
  const last = messages[3]
  last.model.dimensions = [119.9999, 80, 40.357]
  assert.equal(view().heading, '收纳盒 · 新稿 · 120 × 80 × 40.36 mm')
  for (const sizes of [[120, 0, 40], [NaN, 3, 4], [0.0001, 3, 4], [-1, 2, 3], [1, 2], null]) {
    last.model.dimensions = sizes
    assert.equal(view().questions[1].draft, '尺寸待核')
    assert.doesNotMatch(view().heading, /96|120|NaN/)
  }
  last.model = { id: 'b', dimensions: [120, 80, 40] }
  last.modelId = 'c'
  assert.equal(view().questions[1].draft, '模型不可用')
  last.model = null
  assert.equal(view().heading, '收纳盒 · 新稿 · 模型不可用')
  messages.push(
    { role: 'user', key: 7, content: '' },
    { role: 'assistant', content: '单件 123 × 234 × 345 mm，', sourceModel: { id: 'c' } },
  )
  assert.deepEqual(view().questions.at(-1), { key: 7, text: '模型附件' })
  assert.equal(view().heading, '收纳盒 · 新稿 · 模型不可用')
})

test('one outline can show related revisions and independent models without inventing a shared shape', () => {
  const turns = revision()
  turns.push(
    { role: 'user', key: 4, content: '缩小一半' },
    {
      role: 'assistant',
      modelOperation: 'edit',
      sourceModelId: 'b',
      model: { id: 'c', dimensions: [60, 40, 20] },
    },
  )
  assert.equal(topicOutline(turns, boxTopic, true).heading, '收纳盒 · 新稿 · 60 × 40 × 20 mm')
  turns[5].sourceModelId = 'other'
  assert.equal(topicOutline(turns, boxTopic, true).heading, '最新草稿 · 60 × 40 × 20 mm')
  assert.equal(topicOutline(turns, '临时对话').heading, '临时对话')
})

const boxFiles = [
  { id: '1a8a7d54-abcd', name: 'box.stl', dimensions: [96, 64, 32], format: 'stl' },
  { id: '8ea8afac-0123', name: 'box.stl', dimensions: [48, 32, 16], format: 'stl' },
]

function sameNameTurns() {
  return [
    { role: 'user', content: '做个开口盒，考虑过 48×32×16，改用大号' },
    { role: 'assistant', content: '已生成。', modelOperation: 'box', model: boxFiles[0] },
    { role: 'user', content: '等比缩小一半', model: boxFiles[0] },
    {
      role: 'assistant',
      content: '已修改。',
      sourceModel: boxFiles[0],
      model: boxFiles[1],
      modelOperation: 'edit',
    },
  ]
}

test('history finds a later model by displayed ID or dimensions, without switching attachments', () => {
  const f = fixture()
  const store = f.open()
  const id = store.save({ messages: sameNameTurns(), model: boxFiles[0] })
  const before = [...f.session]
  const search = (query) => store.list(query, { models: boxFiles })
  for (const q of [
    '＃８ＥＡ８',
    '8EA8AFAC',
    '#8ea8afac',
    '48×32×16',
    '４８毫米乘３２乘１６毫米',
    'box 48 * 32 type:stl',
    '四十八乘三十二乘十六毫米',
  ]) {
    const [row] = search(q)
    assert.equal(row?.hitKey, 3, q)
    assert.equal(row.id, id)
    assert.equal(row.snippet, 'box.stl')
    assert.equal(row.modelLabel, '#8ea8afac · 48 × 32 × 16 mm')
    assert.doesNotMatch(JSON.stringify(row), /8ea8afac-0123|sourceModel|modelId/)
  }
  assert.equal(search('#1A8A')[0].hitKey, 1)
  assert.equal(search('box.stl')[0].modelLabel, '#1a8a7d54 · 96 × 64 × 32 mm')
  assert.equal(search('开口盒')[0].hitKey, 0)
  for (const q of ['#', '16×32×48', '48×32×160', 'box 48×32 type:obj']) assert.deepEqual(search(q), [])
  assert.equal(store.current(boxFiles).model.id, boxFiles[0].id)
  assert.deepEqual([...f.session], before)
  assert.doesNotMatch(JSON.stringify(before), /box\.stl|dimensions|modelLabel/)
})

test('search uses only active live model references, never matching a namesake or alternate', () => {
  const f = fixture()
  const store = f.open()
  const messages = sameNameTurns()
  store.save({
    messages,
    alternatives: [{ order: 1, messages: [{ role: 'user', content: '旧版', modelId: 'faded000' }] }],
  })
  const models = [...boxFiles, { ...boxFiles[1], id: 'faded000' }, { ...boxFiles[0], id: 'local000' }]
  assert.deepEqual(store.list('#faded000', { models }), [])
  assert.deepEqual(store.list('#local000', { models }), [])
  assert.deepEqual(store.list('#8ea8afac', { models: [boxFiles[0]] }), [])
  assert.deepEqual(store.list('#8ea8afac'), [])
  const [literal] = store.list('48×32×16', { models: [boxFiles[0]] })
  assert.equal(literal.hitKey, 0)
  assert.equal(literal.modelLabel, undefined)
  assert.deepEqual(f.open(b).list('#8ea8afac', { models }), [])
  f.advance(30)
  assert.deepEqual(store.list('#8ea8afac', { models }), [])
  assert.deepEqual(f.open().list('#8ea8afac', { models }), [])
})

test('model history distinguishes a source from a saved attachment and limits private previews', () => {
  const store = fixture().open()
  const list = (q, models = boxFiles) => store.list(q, { models, previews: true })
  const first = conversation('检查附件')
  first.messages[1].sourceModel = boxFiles[0]
  store.save({ ...first, model: boxFiles[1] })
  assert.equal(list('#1a8a7d54')[0].hitKey, 1)
  assert.equal(list('#8ea8afac')[0].hitKey, undefined)
  assert.equal(list('#8ea8afac')[0].modelLabel, '#8ea8afac · 48 × 32 × 16 mm')
  const privateId = store.save({ messages: sameNameTurns(), private: true })
  assert.equal(list('#8ea8afac').length, 1)
  const restricted = list('开口盒').find((row) => row.id === privateId)
  assert.equal(restricted.preview, undefined)
  assert.equal(restricted.modelLabel, undefined)
  const [entry] = list('#1a8a7d54', [{ ...boxFiles[0], name: 'token=do-not-print', dimensions: [NaN, 1, 2] }])
  assert.equal(entry.modelLabel, '#1a8a7d54')
  assert.doesNotMatch(JSON.stringify(entry), /NaN|token|do-not-print/)
})

test('outline short IDs distinguish two active results, but unavailable files have no ID label', () => {
  const turns = sameNameTurns()
  const outline = () => topicOutline(turns, '测试').questions
  turns[3].model = { ...boxFiles[1], dimensions: boxFiles[0].dimensions }
  assert.deepEqual(
    outline().map((turn) => turn.modelLabel),
    ['#1a8a7d54', '#8ea8afac'],
  )
  turns[3].missingModel = true
  assert.equal(outline()[1].modelLabel, undefined)
  turns[3].missingModel = false
  turns[3].modelId = boxFiles[0].id
  assert.equal(outline()[1].modelLabel, undefined)
})

test('history accepts full library precision and the outline display without mixing dimensions', () => {
  const store = fixture().open()
  store.save({ messages: sameNameTurns() })
  const models = [{ ...boxFiles[1], dimensions: [48.023, 32.518, 16] }]
  for (const q of ['48.023 × 32.518 × 16 mm', '48.02×32.52×16', 'box 48.023']) {
    const row = store.list(q, { models })[0]
    assert.equal(row?.hitKey, 3, q)
    assert.equal(row.modelLabel, '#8ea8afac · 48.023 × 32.518 × 16 mm')
  }
  assert.deepEqual(store.list('48.024×32.516×16', { models }), [])
})

test('paste a complete search label to locate the same live revision without falling back to its name', () => {
  const store = fixture().open()
  const messages = sameNameTurns()
  store.save({ messages })
  store.save({ messages, private: true })
  const search = (q, models = boxFiles) => store.list(q, { models })
  const [row] = search('#8ea8afac')
  assert.equal(row.modelLabel, '#8ea8afac · 48 × 32 × 16 mm')
  assert.deepEqual(search(row.modelLabel), [row])
  assert.deepEqual(search('＃８ＥＡ８ＡＦＡＣ·４８Ｘ３２Ｘ１６ｍｍ'), [row])
  assert.deepEqual(search('#8ea8afac · 96 × 64 × 32 mm'), [])
  assert.deepEqual(search(row.modelLabel, [boxFiles[0]]), [])
  assert.deepEqual(search(row.modelLabel, [boxFiles[0], { ...boxFiles[1], id: 'deadbeef' }]), [])
})

test('preview RGB follows one local model ID across restoration and version paths only', () => {
  const f = fixture()
  const store = f.open()
  const messages = sameNameTurns()
  const answer = { ...messages[1], provider: 'local', previewHex: '#F5F5F2' }
  messages[0].previewHex = '#fedcba'
  messages[1] = answer
  const id = store.save({
    messages,
    alternatives: [{ order: 1, messages: [messages[0], { ...answer, previewHex: '#000000' }] }],
  })
  const saved = store.snapshot(id)
  assert.equal(saved.messages[1].previewHex, '#f5f5f2')
  assert.equal(saved.messages[0].previewHex, undefined)
  assert.equal(saved.messages[3].previewHex, undefined)
  assert.equal(saved.alternatives[0].messages[1].previewHex, '#000000')
  const loading = store.get(id, null).messages[1]
  assert.equal(loading.missingModel, true)
  assert.equal(loading.previewHex, '#f5f5f2')
  assert.equal(store.get(id, [boxFiles[1]]).messages[1].previewHex, undefined)
  assert.equal(f.open().get(id, boxFiles).messages[1].previewHex, '#f5f5f2')
  const next = f.open()
  for (const changes of [
    { model: null },
    { provider: 'codex' },
    { modelOperation: undefined },
    { settings: { materialIds: ['w'] } },
    { modelId: 'other' },
    { missingModel: true },
    ...['#eee', '#FFFFFF00', '#123456\n', ' #ffffff', ['#eeeeee'], 'red'].map((previewHex) => ({
      previewHex,
    })),
  ]) {
    const key = next.save({ messages: [messages[0], { ...answer, ...changes }] })
    assert.equal(next.snapshot(key).messages[1].previewHex, undefined, JSON.stringify(changes))
  }
})
