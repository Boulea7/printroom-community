import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createDraftBuffer,
  conversationInput,
  submissionDraft,
  resultingModel,
  workspaceTransition,
  previewTarget,
  restoredChoice,
  resolvedChoice,
} from '../src/chat/draft.mjs'

const a = { id: 'a' },
  b = { id: 'b' }
const context = {
  model: a,
  settings: { scale: 250, copies: 6, materialIds: ['out'], notes: 'not for the assistant' },
  draft: { private: true, title: 'A', durationMin: 85 },
}
const materials = [
  { id: 'in', available: true, grams: 50, rolls: 1 },
  { id: 'out', available: true, grams: 0, rolls: 0 },
]

test('new, archived and removed conversations never acquire an unsubmitted file without explicit recovery', () => {
  const drafts = createDraftBuffer()
  const file = new File(['abc'], 'draft.stl')
  drafts.park(null, { text: 'draft', file })
  drafts.park('archive', { file, text: 'before archive' })
  drafts.discard('deleted')
  assert.equal(drafts.take(null), undefined)
  assert.equal(drafts.take('deleted'), undefined)
  assert.equal(drafts.list().length, 1)
  assert.equal(drafts.take('archive').text, 'before archive')
  assert.equal(drafts.hasFiles(), true)
  const [{ key }] = drafts.list()
  assert.equal(drafts.recover(key).file, file)
  assert.equal(drafts.recover(key), undefined)
  assert.equal(drafts.hasFiles(), false)
})

test('multiple unsent conversations remain separate and temporary drafts never enter the recovery list', () => {
  const drafts = createDraftBuffer()
  drafts.park(null, { file: { name: 'a.stl' } })
  drafts.park(null, { text: 'B', uploads: [{ name: 'b.stl' }] })
  drafts.park(null, { text: 'private', file: { name: 'never.stl' } }, true)
  drafts.park('temp', { text: 'private' }, true)
  assert.deepEqual(
    drafts.list().map((d) => d.name),
    ['B', 'a.stl'],
  )
  assert.equal(drafts.take('temp'), undefined)
  assert.equal(drafts.recover(drafts.list()[0].key).uploads[0].name, 'b.stl')
  drafts.discard(null)
  assert.deepEqual(drafts.list(), [])
  assert.equal(drafts.hasFiles(), false)
})

test('different source or generated model cannot inherit scale, copies, notes, title or time from A', () => {
  for (const ref of [{ sourceModel: b }, { model: b, sourceModel: a }]) {
    const result = submissionDraft({ context, entry: { ...ref, settings: { layerHeight: 0.2 } }, materials })
    assert.deepEqual(result, { model: b, settings: { layerHeight: 0.2 }, draft: { private: true } })
  }
})

test('same model preserves unrelated preferences but never restores unchecked rows or depleted palettes', () => {
  const entry = { sourceModel: a, settings: { layerHeight: 0.16 } }
  const result = submissionDraft({
    context,
    entry,
    original: { settings: { copies: 5, materials: [], layerHeight: 0.16 } },
    materials,
  })
  assert.equal(result.settings.scale, 250)
  assert.equal(result.settings.copies, undefined)
  assert.deepEqual(result.settings.materialIds, [])
  assert.equal(result.draft.title, 'A')
  assert.equal(result.draft.durationMin, '')
  const unchecked = submissionDraft({
    context: { ...context, settings: { materialIds: ['in'] } },
    entry,
    original: { settings: { materialIds: ['in'] } },
    materials,
  })
  assert.equal(unchecked.settings.materialIds, undefined)
  const mixed = submissionDraft({
    context,
    entry: { model: b, settings: { materialIds: ['in', 'out'] } },
    materials,
  })
  assert.deepEqual(mixed.settings.materialIds, [])
})

test('model and assistant scope are independent and unavailable materials are rechecked', () => {
  const messages = [
    { role: 'user', model: a, provider: 'local', content: 'A local' },
    { role: 'assistant', model: a, provider: 'local', content: 'A local response', settings: { copies: 2 } },
    { role: 'user', model: b, provider: 'codex', content: 'B remote' },
    {
      role: 'assistant',
      sourceModel: b,
      provider: 'codex',
      content: 'B remote response',
      settings: { copies: 3, notes: 'private' },
    },
    {
      role: 'assistant',
      model: b,
      provider: 'local',
      content: 'missing',
      missingModel: true,
      settings: { scale: 300 },
    },
  ]
  const common = { messages, context, materials }
  const local = conversationInput({ ...common, channel: 'local', source: a })
  assert.deepEqual(local.settings, { copies: 2, scale: 250, materialIds: [] })
  assert.equal(local.history.length, 2)
  const none = { history: [], settings: {} }
  assert.deepEqual(conversationInput({ ...common, channel: 'local', source: b }), none)
  assert.deepEqual(conversationInput({ ...common, channel: 'codex', source: a }), none)
  assert.deepEqual(conversationInput({ ...common, channel: 'codex', source: b, until: 2 }), none)
  const remote = conversationInput({ ...common, channel: 'codex', source: b })
  assert.deepEqual(remote.settings, { copies: 3 })
  assert.deepEqual(
    remote.history.map((m) => m.content),
    ['B remote', 'B remote response'],
  )
  const adopted = submissionDraft({
    context,
    entry: { model: a, provider: 'codex', settings: { scale: 90 } },
    materials,
  })
  assert.deepEqual(adopted.settings, { scale: 90 })
})

test('a completed first draft does not leave a creation request in a chat without an attachment', () => {
  const messages = [
    { role: 'user', provider: 'codex', content: 'PLA 适合做什么？' },
    { role: 'assistant', provider: 'codex', content: '收纳盒' },
    { role: 'user', provider: 'codex', content: '做一个白盒' },
    { role: 'assistant', provider: 'codex', model: a, content: '已生成白盒', settings: { copies: 2 } },
  ]
  const input = (source) => conversationInput({ messages, context: {}, channel: 'codex', source })
  assert.deepEqual(input(null), {
    history: [
      { role: 'user', content: 'PLA 适合做什么？' },
      { role: 'assistant', content: '收纳盒' },
    ],
    settings: {},
  })
  assert.deepEqual(input(a), {
    history: [{ role: 'assistant', content: '已生成白盒' }],
    settings: { copies: 2 },
  })
})

test('reselecting A after A → B keeps advice about A without replaying the change to B', () => {
  const messages = [
    { role: 'assistant', model: a, content: '白盒 96 mm', settings: { copies: 2 } },
    { role: 'user', model: a, content: '只查尺寸' },
    { role: 'assistant', sourceModel: a, content: '宽 96 mm' },
    { role: 'user', model: a, content: '放大到 120 mm，换成蓝色' },
    { role: 'assistant', sourceModel: a, model: b, content: '蓝盒 120 mm', settings: { copies: 3 } },
  ].map((turn) => ({ ...turn, provider: 'codex' }))
  const input = (source) => conversationInput({ messages, source, channel: 'codex', context: {} })
  assert.deepEqual(input(a), {
    history: [
      { role: 'assistant', content: '白盒 96 mm' },
      { role: 'user', content: '只查尺寸' },
      { role: 'assistant', content: '宽 96 mm' },
    ],
    settings: { copies: 2 },
  })
  assert.deepEqual(input(b), {
    history: [{ role: 'assistant', content: '蓝盒 120 mm' }],
    settings: { copies: 3 },
  })
})

test('restored IDs respect the edit boundary and assistant scope even after deleting the output', () => {
  const messages = [
    { role: 'user', modelId: a.id, provider: 'local', content: '本地核对' },
    { role: 'assistant', modelId: a.id, provider: 'local', content: '原件不变' },
    { role: 'user', modelId: a.id, provider: 'codex', content: '另存一份' },
    {
      role: 'assistant',
      modelId: b.id,
      sourceModelId: a.id,
      missingModel: true,
      provider: 'codex',
      content: '已另存',
    },
    { role: 'user', modelId: a.id, provider: 'codex', content: '之后的问题' },
    { role: 'assistant', sourceModelId: a.id, provider: 'codex', content: '之后的回答' },
  ]
  const input = (channel, until) =>
    conversationInput({ messages, source: a, channel, context: {}, until }).history
  assert.deepEqual(input('local'), [
    { role: 'user', content: '本地核对' },
    { role: 'assistant', content: '原件不变' },
  ])
  assert.deepEqual(input('codex', 4), [])
  assert.deepEqual(input('codex'), [
    { role: 'user', content: '之后的问题' },
    { role: 'assistant', content: '之后的回答' },
  ])
})

test('regeneration of A never switches the active model or the saved thread away from B', () => {
  for (const generated of [null, { id: 'a-new' }]) {
    assert.equal(resultingModel({ retryTurn: { index: 1 }, current: b, source: a, generated }), b)
    assert.equal(resultingModel({ retryTurn: { index: 1 }, current: null, source: a, generated }), null)
    assert.equal(resultingModel({ source: a, generated }), generated || a)
  }
})

test('restored null references keep unbound conversation history scoped to its own assistant', () => {
  const noFile = { model: null, modelId: null, sourceModel: null, sourceModelId: null }
  const messages = [
    { ...noFile, role: 'user', content: 'local only', provider: 'local' },
    { ...noFile, role: 'assistant', content: 'local draft', provider: 'local', settings: { copies: 3 } },
    { ...noFile, role: 'user', content: 'remote only', provider: 'codex' },
    { ...noFile, role: 'user', content: 'missing file', provider: 'local', sourceModelId: 'gone' },
  ]
  const input = (channel, source) => conversationInput({ messages, context: {}, channel, source })
  assert.deepEqual(input('local', null), {
    history: [
      { role: 'user', content: 'local only' },
      { role: 'assistant', content: 'local draft' },
    ],
    settings: { copies: 3 },
  })
  assert.deepEqual(input('codex').history, [{ role: 'user', content: 'remote only' }])
  assert.deepEqual(input('local', a), { history: [], settings: {} })
})

test('returning to chat from a blank or configured submission never starts a new conversation', () => {
  for (const initial of [{ draft: {}, model: null }, context, { ...context, fromSubmit: true }]) {
    const chat = workspaceTransition({ page: 'submit', initial }, 'chat')
    assert.deepEqual(chat.chatEntry, {})
    assert.equal(chat.initial.draft, initial.draft)
    assert.equal(chat.initial.model, initial.model)
    assert.equal(chat.initial.fromSubmit, undefined)
    assert.equal(workspaceTransition(chat, 'chat'), chat)
  }
})

test('a model question carries its private context once, retaining the submission on return', () => {
  for (const page of ['submit', 'queue', 'models', 'workshop']) {
    const initial = { ...context, chatDraft: { text: 'check', provider: 'default' } }
    const chat = workspaceTransition({ page, initial }, 'chat')
    assert.equal(chat.chatEntry.model, a)
    assert.equal(chat.chatEntry.private, true)
    assert.equal(chat.chatEntry.chatDraft.provider, 'local')
    assert.equal(chat.chatEntry.chatDraft.text, 'check')
    const back = workspaceTransition(chat, 'submit')
    assert.deepEqual(back.initial, context)
    assert.equal(back.chatEntry, undefined)
    assert.deepEqual(workspaceTransition(back, 'chat').chatEntry, {})
  }
})

test('fresh home, guide and palette questions never attach a background model or import its scale', () => {
  for (const page of ['guide', 'home', 'materials']) {
    const chatDraft = { text: 'which?', fresh: page === 'home', provider: 'default' }
    if (page === 'materials') chatDraft.materialIds = ['in']
    const initial = { ...context, chatDraft, fromSubmit: true, message: 'older prompt' }
    const chat = workspaceTransition({ page, initial }, 'chat')
    assert.deepEqual(chat.initial, context)
    assert.equal(chat.chatEntry.model, undefined)
    assert.equal(chat.chatEntry.fromSubmit, undefined)
    assert.equal(chat.chatEntry.chatDraft.text, 'which?')
    assert.equal(chat.chatEntry.chatDraft.provider, 'default')
    assert.deepEqual(chat.chatEntry.settings, page === 'materials' ? { materialIds: ['in'] } : undefined)
  }
})

test('leaving without opening chat discards the one-shot request and its local file', () => {
  const chatDraft = { file: new File(['demo'], 'demo.stl'), provider: 'default' }
  const state = { page: 'home', initial: { ...context, chatDraft } }
  assert.equal(workspaceTransition(state, 'chat').chatEntry.chatDraft.provider, 'local')
  const skipped = workspaceTransition(state, 'queue')
  assert.deepEqual(skipped.initial, context)
  assert.deepEqual(workspaceTransition(skipped, 'chat').chatEntry, {})
})

test('parked text in a named thread still requires a discard warning', () => {
  const drafts = createDraftBuffer()
  drafts.park('one', { model: a, text: ' ' })
  drafts.park('two', { text: 'keep me' })
  assert.equal(drafts.hasUnsent(), true)
  drafts.take('two')
  assert.equal(drafts.hasUnsent(), false)
  drafts.park(null, { text: 'temporary' }, true)
  assert.equal(drafts.hasUnsent(), false)
})

test('a preview identifies the actual viewed result and honors dock selection and missing geometry', () => {
  const messages = [
    { key: 0, role: 'user', model: a },
    { key: 1, role: 'assistant', model: b, sourceModel: a },
    { key: 2, role: 'assistant', modelId: 'deleted', missingModel: true, sourceModel: a },
    { key: 3, role: 'assistant', sourceModel: a },
  ]
  assert.equal(previewTarget(messages, 1), b)
  assert.equal(previewTarget(messages, 1, { id: 'a' }), a)
  assert.equal(previewTarget(messages, 2), null)
  assert.equal(previewTarget(messages, 3), a)
  assert.equal(previewTarget(messages, null), null)
  assert.equal(previewTarget(messages, 1, { topicId: 'other' }), null)
  assert.equal(previewTarget(messages, 3, { id: 'missing' }), null)
})

test('an old Codex selection is bound to its original connection until explicitly changed', () => {
  for (const codexMode of ['cli', 'api']) {
    const saved = restoredChoice({ provider: 'codex', codexMode, text: 'unsent' })
    assert.equal(resolvedChoice(saved, codexMode), 'codex')
    assert.equal(resolvedChoice(saved, codexMode === 'api' ? 'cli' : 'api'), '')
    assert.equal(resolvedChoice(saved, undefined), '')
    assert.equal(resolvedChoice(restoredChoice({ provider: 'codex' }), codexMode), '')
    assert.equal(resolvedChoice('codex', codexMode), 'codex')
    assert.equal(resolvedChoice('local', codexMode), 'local')
  }
})

test('adjusting a model retains shipping and privacy without copying notes or timings', () => {
  const result = submissionDraft({
    context: { ...context, draft: { ...context.draft, delivery: 'shipping', notes: 'private note' } },
    entry: { model: b, sourceModel: a },
  })
  assert.deepEqual(result.draft, { private: true, delivery: 'shipping' })
})

test('a model handoff leaves its source citation and unrelated panel state in the workspace', () => {
  const initial = {
    model: { ...a, source: { url: 'https://example.org/design' } },
    metricJobId: 'unrelated',
    chatDraft: { text: 'check' },
  }
  const { chatEntry, initial: retained } = workspaceTransition({ page: 'workshop', initial }, 'chat')
  assert.deepEqual(chatEntry.model, a)
  assert.equal(chatEntry.metricJobId, undefined)
  assert.equal(retained.model.source.url, 'https://example.org/design')
  const withFile = workspaceTransition(
    { page: 'submit', initial: { ...context, chatDraft: { file: new File(['demo'], 'demo.stl') } } },
    'chat',
  )
  assert.equal(withFile.chatEntry.model, undefined)
  assert.equal(withFile.chatEntry.settings, undefined)
})

test('preview RGB does not enter follow-up payloads, settings, or the submission page', () => {
  const entry = {
    provider: 'local',
    role: 'assistant',
    content: '已生成',
    model: a,
    modelOperation: 'box',
    settings: { copies: 2 },
    previewHex: '#f5f5f2',
  }
  for (const channel of ['local', 'codex', 'claude']) {
    const input = conversationInput({ channel, context: {}, messages: [entry], source: a })
    assert.doesNotMatch(JSON.stringify(input), /previewHex|f5f5f2/)
  }
  assert.deepEqual(submissionDraft({ context: {}, entry }), { model: a, settings: { copies: 2 }, draft: {} })
})
