import test from 'node:test'
import assert from 'node:assert/strict'
import { createDraftBuffer, conversationInput, submissionDraft, resultingModel } from '../src/chat/draft.mjs'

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
