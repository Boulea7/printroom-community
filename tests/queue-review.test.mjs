import test from 'node:test'
import assert from 'node:assert/strict'
import {
  checkMaterials,
  durationChange,
  formatQueueTime,
  revealJobReview,
  taskContext,
} from '../src/queue-review.mjs'
import { conversationInput, workspaceTransition, submissionDraft } from '../src/chat/draft.mjs'

test('dashboard, queue and chat show the same workload without guessing unknown minutes', () => {
  for (const value of [null, undefined, NaN, -1]) assert.equal(formatQueueTime(value), '待估算')
  assert.equal(formatQueueTime(0), '0 分钟')
  assert.equal(formatQueueTime(59.1), '1 小时')
  assert.equal(formatQueueTime(386), '6 小时 26 分钟')
})

test('review and start leave the source of the job time untouched until the owner enters minutes', () => {
  for (const action of ['approve', 'start']) {
    for (const v of ['', undefined, ' ', '0', '-1', '5.5', '43201'])
      assert.deepEqual(durationChange(action, v), {})
    assert.deepEqual(durationChange(action, '47'), { durationMin: 47 })
  }
  assert.deepEqual(durationChange('finish', '47'), {})
})

const materials = new Map([
  ['a', { material: 'PLA', color: '蓝', grams: 20.4, verified: true }],
  ['b', { material: 'PLA', color: '白', grams: 70.1, verified: false }],
  ['c', { material: 'PLA', color: '黑', grams: 500, verified: true, available: false }],
])
test('compare one colour once, keep missing measurements distinct from zero', () => {
  assert.equal(checkMaterials(['a', 'a'], materials, 120).deficit, 99.6)
  assert.equal(checkMaterials(['a'], materials, 20.4).deficit, 0)
  assert.equal(checkMaterials(['a'], materials).deficit, null)
  assert.equal(checkMaterials([], materials, 15), null)
})
test('multiple colours retain pending status, missing or inactive material prevents a stock claim', () => {
  const review = checkMaterials(['a', 'b'], materials, 100)
  assert.deepEqual(review, { multiple: true, pending: ['PLA · 白'], missing: [], total: 90.5, deficit: 9.5 })
  const unknown = checkMaterials(['a', 'x', 'c'], materials, 120)
  assert.equal(unknown.missing.length, 2)
  assert.equal(unknown.deficit, null)
  assert.equal(unknown.total, null)
})

test('a queue handoff carries only the owner’s model and preferences back to submission', () => {
  const model = { id: 'file-a' }
  const job = {
    own: true,
    private: true,
    delivery: 'shipping',
    modelId: model.id,
    title: 'my job',
    owner: 'user',
    settings: { notes: 'for owner only' },
  }
  assert.equal(taskContext(model, { ...job, own: false }), null)
  assert.equal(taskContext(model, { ...job, own: false, private: false }), null)
  assert.equal(taskContext({ id: 'file-b' }, job), null)
  assert.equal(taskContext(null, job), null)
  for (const delivery of ['pickup', 'shipping']) {
    const initial = taskContext(model, { ...job, delivery })
    assert.deepEqual(initial, { model, private: true, draft: { private: true, delivery } })
    const { chatEntry: context } = workspaceTransition(
      { page: 'queue', initial: { ...initial, chatDraft: { text: 'review' } } },
      'chat',
    )
    assert.deepEqual(conversationInput({ messages: [], context, source: model, channel: 'local' }), {
      history: [],
      settings: {},
    })
    assert.deepEqual(submissionDraft({ context, entry: { model, provider: 'local' } }).draft, {
      private: true,
      delivery,
    })
  }
})

test('queue model edits preserve blue and two walls, but take only checked settings from the result', () => {
  const model = { id: 'input' }
  const device = { id: 'h3c', model: 'H3C', nozzles: [0.4], slotDiameters: [1.75] }
  const blue = { id: 'blue', available: true, grams: 245, rolls: 1, diameter: 1.75 }
  const palette = new Map([[blue.id, blue]])
  const settings = {
    materialIds: ['blue'],
    nozzle: 0.4,
    layerHeight: 0.16,
    walls: 2,
    infill: 0,
    copies: 2,
    supports: false,
    scale: 85,
  }
  const job = {
    modelId: model.id,
    printerId: device.id,
    private: true,
    own: true,
    delivery: 'shipping',
    durationMin: 233,
    settings: { ...settings, notes: 'exclude' },
  }
  const initial = taskContext(model, job, palette, device)
  const { chatEntry: context } = workspaceTransition(
    { page: 'queue', initial: { ...initial, chatDraft: { text: '改宽' } } },
    'chat',
  )
  assert.equal(context.fromQueue, true)
  const input = conversationInput({
    context,
    messages: [],
    source: model,
    channel: 'local',
    materials: [blue],
  })
  assert.deepEqual(input.settings, settings)
  const original = {
    model: { id: 'output' },
    sourceModel: model,
    provider: 'local',
    settings: { ...input.settings, scale: 100 },
  }
  const next = submissionDraft({ context, original, entry: original, materials: [blue] })
  assert.deepEqual(next.settings, { ...settings, scale: 100 })
  assert.deepEqual(next.draft, { private: true, delivery: 'shipping' })
  const entry = { ...original, settings: { scale: 100, walls: 4 } }
  assert.deepEqual(submissionDraft({ context, original, entry, materials: [blue] }).settings, entry.settings)
  assert.equal(taskContext(model, { ...job, own: false }, palette, device), null)
  assert.equal(taskContext({ id: 'other' }, job, palette, device), null)
  assert.equal(taskContext(model, { ...job, printerId: 'other' }, palette, device).settings, undefined)
  for (const changed of [{ available: false }, { grams: 0 }, { rolls: 0 }, { diameter: 2.85 }]) {
    palette.set(blue.id, { ...blue, ...changed })
    const unavailable = taskContext(model, job, palette, device)
    assert.equal(unavailable.settings.materialIds, undefined)
    assert.equal(unavailable.settings.walls, 2)
  }
})

test('Opening a review at the bottom or switching from a taller row keeps the task title with its steps', () => {
  const root = { clientHeight: 844 }
  let top = 739,
    bottom = 1050
  const calls = []
  const trigger = {
    getBoundingClientRect: () => ({ top }),
    scrollIntoView: (options) => calls.push(options),
  }
  const steps = { getBoundingClientRect: () => ({ bottom }) }
  const card = {
    ownerDocument: {
      documentElement: root,
      defaultView: { getComputedStyle: () => ({ scrollPaddingTop: '72px' }) },
    },
    querySelector: (q) => (q.startsWith('button') ? trigger : steps),
  }
  revealJobReview(card)
  assert.deepEqual(calls, [{ block: 'start', inline: 'nearest' }])
  top = -37
  bottom = 339
  revealJobReview(card)
  assert.equal(calls.length, 2)
  top = 72
  bottom = 844
  revealJobReview(card)
  revealJobReview(null)
  revealJobReview({ querySelector: () => null })
  assert.equal(calls.length, 2, 'do not move a visible, collapsed, filtered-out or locked task')
})
