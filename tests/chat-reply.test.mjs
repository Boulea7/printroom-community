import { test } from 'node:test'
import assert from 'node:assert/strict'
import { resultChoice, modelEstimate, splitChatMessagePreview, workshopLink } from '../src/chat/reply.mjs'
import { conversationInput, submissionDraft } from '../src/chat/draft.mjs'
import { createChatHistory } from '../src/chat-history.mjs'
import { branchFrom, versionState } from '../src/chat/versions.mjs'

const id = '0123456789'
const old = { id: id + 'a', name: 'box.stl', dimensions: [80, 60, 32] }
const next = { id: id + 'b', name: 'box.stl', dimensions: [68, 46, 22] }
const request = { role: 'user', provider: 'local', key: 0, content: '生成桌面收纳盒' }
const receipt =
  '已生成开口盒的 STL 草稿，未加入队列。\n单件 68 × 46 × 22 mm，1 份按包围盒粗估 43 分钟，不含排队和清台。以切片为准。'
const advice = '壁厚 2 mm，开口朝上。仅供预览，尚未入队。\n设备离线，开打时间待机主确认。'
const answer = {
  role: 'assistant',
  provider: 'local',
  key: 1,
  model: next,
  modelOperation: 'box',
  content: receipt + '\n\n' + advice,
  settings: { scale: 100, copies: 1 },
}

test('a revised result and a same-named attachment remain distinct, even at identical dimensions', () => {
  const choice = resultChoice(answer, old)
  assert.equal(choice.before, '80 × 60 × 32 mm')
  assert.equal(choice.after, '68 × 46 × 22 mm')
  assert.equal(choice.generated, true)
  assert.deepEqual(choice.ids, ['#0123456789a', '#0123456789b'])
  assert.equal(choice.result.id, next.id)
  assert.equal(resultChoice(answer, next), undefined)
  const twin = resultChoice(answer, { ...old, dimensions: next.dimensions })
  assert.notEqual(twin.before, twin.after)
  assert.match(twin.before, /#0123456789a/)
  assert.match(twin.after, /#0123456789b/)
})

test('unavailable output must never become its input in the attachment chooser', () => {
  const inputOnly = { role: 'assistant', sourceModel: old }
  assert.equal(resultChoice(inputOnly, next).generated, false)
  assert.equal(resultChoice({ ...inputOnly, missingModel: true }, next), undefined)
  assert.equal(resultChoice({ ...inputOnly, modelId: 'absent' }, next), undefined)
  assert.equal(resultChoice({ ...inputOnly, missingSourceModel: true }, next), undefined)
  assert.equal(resultChoice({ ...inputOnly, role: 'user', model: old }, next), undefined)
  assert.equal(resultChoice(answer, null, old.id).before, '附件不可用')
  assert.equal(resultChoice(answer, null).before, '未选附件')
})

test('switching to a revised result persists its ID and scopes follow-ups to it', () => {
  let content = null
  const session = {
    getItem: () => content,
    setItem: (_, value) => {
      content = value
    },
  }
  const store = () => createChatHistory('a'.repeat(32), { session, local: { getItem: () => null } })
  const first = { ...answer, content: '初稿', model: old, settings: { scale: 200, copies: 4 } }
  const previous = [request, first]
  const change = branchFrom(versionState(), previous, old.id, 0, { ...request, content: '修改尺寸' }, answer)
  const api = store()
  const data = { messages: change.messages, ...change.state, private: true }
  const key = api.save({ ...data, model: old })
  const choice = resultChoice(change.messages.at(-1), old)
  api.save({ ...data, id: key, model: choice.result })
  const restored = store().current([old, next])
  assert.equal(restored.model.id, next.id)
  assert.equal(restored.alternatives[0].modelId, old.id)
  assert.equal(restored.private, true)
  assert.equal(resultChoice(restored.messages.at(-1), restored.model), undefined)
  const { settings, history } = conversationInput({
    messages: restored.messages,
    source: restored.model,
    channel: 'local',
    context: { model: old, settings: { scale: 275, infill: 50 } },
  })
  assert.deepEqual(settings, { scale: 100, copies: 1 })
  assert.equal(history.length, 1)
  assert.equal(history[0].content, answer.content)
})

test('shipping and privacy survive a changed model without transferring old dimensions, notes or time', () => {
  for (const context of [
    { private: true, delivery: 'shipping' },
    { draft: { private: true, delivery: 'shipping', title: 'private model', durationMin: 123 } },
    { private: true, draft: { private: false, delivery: 'shipping' } },
  ]) {
    const draft = submissionDraft({
      context: { ...context, model: old, settings: { scale: 160, notes: 'do not copy', copies: 8 } },
      entry: answer,
    })
    assert.deepEqual(draft.draft, { private: true, delivery: 'shipping' })
    assert.deepEqual(draft.settings, { scale: 100, copies: 1 })
    assert.equal(draft.model.id, next.id)
  }
  const same = submissionDraft({ context: { model: next, delivery: 'shipping' }, entry: answer })
  assert.equal(same.draft.delivery, 'shipping')
})

test('authoritative estimates are available separately without rewriting export, speech or advice', () => {
  const original = structuredClone(answer)
  const estimate = modelEstimate(answer)
  assert.equal(estimate.minutes, 43)
  assert.equal(estimate.copies, 1)
  assert.equal(estimate.receipt, receipt)
  assert.equal(estimate.preprocess(answer.content), advice)
  assert.equal(estimate.preprocess('其他内容'), '其他内容')
  assert.deepEqual(answer, original)
  const local = modelEstimate({ ...answer, content: receipt })
  assert.match(local.preprocess(receipt), /已生成开口盒的 STL 草稿，未加入队列。/)
  const edit = {
    ...answer,
    modelOperation: 'edit',
    content: answer.content.replace(
      '已生成开口盒的 STL 草稿',
      '已多轴独立调整（比例可能改变）并另存为 STL 草稿，原稿保留',
    ),
  }
  assert.match(modelEstimate(edit).preprocess(edit.content), /比例可能改变/)
  const tag = {
    ...answer,
    modelOperation: 'tag',
    content: answer.content.replace('开口盒', '带孔标签（无字）'),
  }
  assert.match(modelEstimate(tag).preprocess(tag.content), /带孔标签（无字）/)
})

test('workshop reply links accept only static local and MakerWorld model routes', () => {
  for (const href of [
    '#workshop',
    '#workshop?source=local&id=lean',
    '#workshop?source=makerworld&id=mw-cn-434473-349851',
  ]) {
    assert.equal(workshopLink(href), true)
  }
  for (const href of [
    undefined,
    '#submit',
    '#workshop?q=abc',
    '#workshop?source=external&id=x',
    '#workshop?source=local&id=abc&q=test',
    '#workshop?source=local&id=' + 'x'.repeat(97),
  ]) {
    assert.equal(workshopLink(href), false)
  }
})

test('non-standard, scaled, incomplete or inconsistent receipts remain in the reply', () => {
  for (const change of [
    { modelOperation: undefined },
    { model: undefined },
    { model: old },
    { missingModel: true },
    { settings: { scale: 130 } },
    { settings: { copies: 2 } },
    { content: answer.content.replace('单件', '按 150% 打印时单件') },
    { content: receipt + '还有风险提示。' },
    { content: advice },
  ])
    assert.equal(modelEstimate({ ...answer, ...change }), undefined)
})

test('coss previews preserve graphemes, paragraphs and short texts in a Chinese thread', () => {
  const short = '小盒子'
  assert.deepEqual(splitChatMessagePreview(short), { preview: short, remainder: null })
  const cjk = 'PLA ' + '拓竹'.repeat(255)
  assert.equal(splitChatMessagePreview(cjk).preview.length, 500)
  const emoji = '盒'.repeat(499) + '👩‍💻再来一个'
  assert.equal(splitChatMessagePreview(emoji).preview, '盒'.repeat(499))
  const paragraph = '模型'.repeat(195)
  assert.equal(splitChatMessagePreview(paragraph + '\n\n' + '乙'.repeat(220)).preview, paragraph)
})

test('both legacy and mesh estimate receipts keep the exact basis when shown separately', () => {
  const content = answer.content.replace('包围盒', '几何')
  const estimate = modelEstimate({ ...answer, content })
  assert.equal(estimate.preprocess(content), advice)
  assert.match(estimate.receipt, /按几何粗估/)
  assert.equal(modelEstimate({ ...answer, content: content.replace('几何粗估', '实机打印') }), undefined)
})
