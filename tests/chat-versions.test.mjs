import test from 'node:test'
import assert from 'node:assert/strict'
import { createConversationSync } from '../src/chat/sync.mjs'
import { createChatHistory } from '../src/chat-history.mjs'
import {
  branchFrom,
  switchVersion,
  versionOptions,
  versionState,
  resolveVersionModels,
} from '../src/chat/versions.mjs'

const pair = (q, a, at = 0) => [
  { role: 'user', key: at, content: q, provider: 'local' },
  { role: 'assistant', key: at + 1, content: a, provider: 'local' },
]
const original = [...pair('收纳盒', '80 mm'), ...pair('换成蓝色', '已选择蓝色', 2)]

test('editing an earlier question keeps its earlier conversation, including follow-up turns', () => {
  const { messages, state } = branchFrom(versionState(), original, 'm', 0, ...pair('圆形脚垫', '26 mm'))
  assert.equal(messages.length, 2)
  assert.equal(versionOptions(state, messages, 1), null)
  const { prev, index, count } = versionOptions(state, messages, 0)
  assert.equal(index, 2)
  assert.equal(count, 2)
  assert.deepEqual(prev.messages, original)
  assert.equal(prev.modelId, 'm')
  const back = switchVersion(state, messages, 'new', prev)
  assert.equal(versionOptions(back, original, 0).next.modelId, 'new')
  assert.equal(versionOptions(back, original, 2), null)
})
test('identical regenerated answers remain distinguishable after a browser reload, without file contents', () => {
  const [question, answer] = pair('收纳盒', '80 mm')
  question.model = { id: 'm', privateData: 'DO_NOT_PERSIST' }
  answer.sourceModel = question.model
  const { messages, state } = branchFrom(versionState(), [question, answer], 'm', 0, question, answer)
  const id = 'a'.repeat(32)
  let value
  const session = {
    setItem: (_, v) => {
      value = v
    },
    getItem: () => value,
  }
  const store = () => createChatHistory(id, { session, local: { getItem: () => null } })
  store().save({ messages, ...state, private: true, model: { id: 'm' } })
  assert.ok(!value.includes('DO_NOT_PERSIST'))
  const restored = store().current([])
  const options = versionOptions(versionState(restored), restored.messages, 1)
  assert.equal(options.index, 2)
  assert.equal(options.prev.messages[0].missingModel, true)
  assert.equal(restored.private, true)
  assert.equal(versionOptions(state, messages, 0), null)
})
test('nested branches are reachable without appearing as unrelated siblings', () => {
  const { messages, state } = branchFrom(versionState(), original, 'm', 2, ...pair('换成黑色', '已选择黑色'))
  const root = branchFrom(state, messages, 'm', 0, ...pair('新提问', '新回复'))
  const options = versionOptions(root.state, root.messages, 0)
  assert.equal(options.count, 2)
  assert.equal(options.prev.order, 1)
  const back = switchVersion(root.state, root.messages, 'm', options.prev)
  assert.equal(versionOptions(back, messages, 2).count, 2)
  assert.equal(versionOptions(back, messages, 2).prev.messages[2].content, '换成蓝色')
  assert.equal(versionOptions(back, messages, 0).count, 2)
})
test('inactive history is bounded and overflow cannot create ambiguous IDs', () => {
  let result = { messages: original, state: versionState() }
  for (let i = 0; i < 11; i++)
    result = branchFrom(result.state, result.messages, null, 0, ...pair('收纳盒', String(i)))
  assert.equal(result.state.alternatives.length, 8)
  assert.equal(versionOptions(result.state, result.messages, 1).count, 9)
  assert.throws(() =>
    branchFrom(
      { versionOrder: Number.MAX_SAFE_INTEGER, alternatives: [] },
      original,
      null,
      0,
      ...pair('q', 'a'),
    ),
  )
})

test('previews expose exactly the arrow destinations, without switching or replacing earlier turns', () => {
  const a = branchFrom(versionState(), original, 'old', 2, ...pair('换成白色', '白色'))
  const b = branchFrom(a.state, a.messages, 'middle', 2, ...pair('换成粉色', '粉色'))
  const before = structuredClone(b)
  const last = versionOptions(b.state, b.messages, 2)
  assert.equal(last.at, 2)
  assert.deepEqual(
    last.paths.map((path) => path?.modelId),
    ['old', 'middle', undefined],
  )
  assert.equal(last.paths[1], last.prev)
  assert.deepEqual(b, before)
  const state = switchVersion(b.state, b.messages, 'pink', last.paths[0])
  const first = versionOptions(state, original, 2)
  assert.equal(first.paths[0], null)
  assert.equal(first.paths[1], first.next)
  assert.equal(first.paths[2].messages, b.messages)
  assert.ok(!first.paths.includes(last.paths[0]))
  assert.deepEqual(b, before)
})

test('preview is read-only during sync and applying preserves privacy and the model reference', async () => {
  const owner = 'c'.repeat(32)
  const store = createChatHistory(owner, {
    session: { getItem: () => null, setItem() {} },
    local: { getItem: () => null },
  })
  const prior = [{ ...original[0], model: { id: 'old', name: 'local-only.stl' } }, ...original.slice(1)]
  const { state, messages } = branchFrom(versionState(), prior, 'old', 0, ...pair('新问题', '新答案'))
  const id = store.save({ ...state, messages, private: true })
  const writes = []
  const sync = createConversationSync(store, owner, async (_, { body }) => {
    writes.push(body.snapshot)
    return { id: 'd'.repeat(32), revision: writes.length }
  })
  await sync.publish(id)
  const [preview] = versionOptions(state, messages, 0).paths
  assert.equal(preview.messages[0].model.name, 'local-only.stl')
  await sync.changed(id)
  assert.equal(writes.length, 1)
  const next = switchVersion(state, messages, null, preview)
  store.save({ id, ...next, messages: preview.messages, model: { id: preview.modelId } })
  await sync.changed(id)
  assert.equal(writes.length, 2)
  assert.equal(writes[1].private, true)
  assert.equal(writes[1].modelId, 'old')
  assert.equal(writes[1].versionOrder, 0)
  assert.doesNotMatch(JSON.stringify(writes), /local-only/)
})

test('late model data and removal resolve identically for preview and switch, without changing path identity', () => {
  const a = { id: 'source', name: 'in.stl' }
  const b = { id: 'result', name: 'out.stl', dimensions: [20, 30, 10] }
  const saved = Object.freeze([
    Object.freeze({ role: 'user', modelId: a.id, missingModel: true }),
    Object.freeze({
      role: 'assistant',
      modelId: b.id,
      missingModel: true,
      sourceModelId: a.id,
      missingSourceModel: true,
    }),
  ])
  const all = new Map([
    [a.id, a],
    [b.id, b],
  ])
  const loaded = resolveVersionModels(saved, all)
  assert.equal(loaded[0].model, a)
  assert.equal(loaded[1].model, b)
  assert.equal(loaded[1].sourceModel, a)
  assert.equal(loaded[1].missingModel, false)
  assert.equal(loaded[1].missingSourceModel, false)
  assert.equal(saved[1].missingModel, true)
  const removed = resolveVersionModels(loaded, new Map([[a.id, a]]))
  assert.equal(removed[1].model, undefined)
  assert.equal(removed[1].modelId, b.id)
  assert.equal(removed[1].missingModel, true)
  assert.equal(removed[1].sourceModel, a)
  assert.equal(removed[1].missingSourceModel, false)
  assert.deepEqual(resolveVersionModels(removed, all), loaded)
  const noSource = resolveVersionModels(loaded, new Map([[b.id, b]]))
  assert.equal(noSource[0].missingModel, true)
  assert.equal(noSource[1].missingSourceModel, true)
  assert.equal(noSource[1].sourceModel, undefined)
  assert.equal(noSource[1].model, b)
})
