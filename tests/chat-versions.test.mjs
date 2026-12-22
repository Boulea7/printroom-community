import test from 'node:test'
import assert from 'node:assert/strict'
import { createChatHistory } from '../src/chat-history.mjs'
import { branchFrom, switchVersion, versionOptions, versionState } from '../src/chat/versions.mjs'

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
