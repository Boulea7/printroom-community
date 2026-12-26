import assert from 'node:assert/strict'
import test from 'node:test'
import { createEnqueue, replaceModel } from '../src/submit-draft.mjs'
import { submissionDraft, workspaceTransition } from '../src/chat/draft.mjs'
import { settingsFrom } from '../src/preview-settings.mjs'

import { formatFileSize } from '../src/model-size.mjs'

test('model size labels agree on units for small meshes, empty slots and the upload ceiling', () => {
  for (const [input, expected] of [
    [undefined, '大小未知'],
    [null, '大小未知'],
    [-1, '大小未知'],
    [0, '0 B'],
    [212, '212 B'],
    [1023, '1023 B'],
    [1024, '1.0 KiB'],
    [1536, '1.5 KiB'],
    [1048576, '1.00 MiB'],
    [80 * 1024 * 1024, '80.00 MiB'],
  ])
    assert.equal(formatFileSize(input), expected)
})

const previous = {
  model: { id: 'a' },
  settings: {
    materialIds: ['black'],
    scale: 200,
    copies: 4,
    notes: 'old',
    supports: true,
  },
  draft: {
    private: true,
    delivery: 'shipping',
    title: 'private-name',
    durationMin: 123,
  },
  chatDraft: { text: 'old' },
  libraryDraft: true,
}

test('a different model inherits privacy, delivery and material selection only', () => {
  const model = { id: 'b' }
  const result = replaceModel(previous, model)
  assert.deepEqual(result, {
    model,
    settings: { materialIds: ['black'] },
    draft: { private: true, delivery: 'shipping', durationMin: '' },
  })
  assert.deepEqual(settingsFrom(result.settings), settingsFrom({ materialIds: ['black'] }))
})

test('selecting the original file keeps valid settings without reopening chat', () => {
  const model = { id: 'a', name: 'new-file-label' }
  assert.deepEqual(replaceModel(previous, model), {
    model,
    settings: previous.settings,
    draft: previous.draft,
  })
})

test('deleting a model and returning via the library keeps the new order private', () => {
  const empty = replaceModel(previous, null)
  assert.equal(empty.model, null)
  assert.equal(empty.draft.durationMin, '')
  const next = replaceModel(empty, { id: 'new' })
  assert.equal(next.draft.private, true)
  assert.equal(next.draft.delivery, 'shipping')
  assert.deepEqual(next.settings, { materialIds: ['black'] })
})

test('workshop top-level privacy survives model library and a fresh order stays public', () => {
  const model = { id: 'b' }
  assert.equal(replaceModel({ private: true, draft: { title: 'A' } }, model).draft.private, true)
  assert.deepEqual(replaceModel(undefined, model).draft, {
    private: false,
    delivery: 'pickup',
    durationMin: '',
  })
})

test('private submission through the library and local chat never reattaches the old file', () => {
  const models = workspaceTransition({ page: 'submit', initial: previous }, 'models')
  const model = { id: 'new' }
  const order = replaceModel(models.initial, model)
  const { chatEntry, initial } = workspaceTransition(
    { page: 'models', initial: { ...order, chatDraft: { text: '检查尺寸', provider: 'local' } } },
    'chat',
  )
  assert.equal(chatEntry.private, true)
  assert.equal(chatEntry.model.id, 'new')
  assert.equal(chatEntry.chatDraft.provider, 'local')
  assert.deepEqual(initial, order)
  const result = submissionDraft({
    context: chatEntry,
    entry: { sourceModel: model, provider: 'local' },
    materials: [{ id: 'black', available: true, grams: 10 }],
  })
  assert.deepEqual(result.draft, order.draft)
  assert.deepEqual(result.settings, order.settings)
})

function retryFixture() {
  const data = new Map()
  const storage = () => ({
    getItem: (key) => data.get(key),
    setItem: (key, value) => data.set(key, value),
    removeItem: (key) => data.delete(key),
  })
  const sent = []
  const account = 'opaque-account-namespace'
  const body = {
    modelId: 'private-model',
    title: 'original-title',
    settings: settingsFrom({ materialIds: ['red', 'blue'], notes: 'custom note' }),
    private: true,
    delivery: 'shipping',
  }
  function api(status) {
    return async (path, { headers }) => {
      assert.equal(path, '/api/jobs')
      assert.ok(headers['X-Printroom-Printer'])
      sent.push(headers['Idempotency-Key'])
      if (status === 'incomplete') return {}
      if (status !== 200) throw Object.assign(new Error('request failed'), { status })
      return { job: { id: 'confirmed' } }
    }
  }
  return { account, body, data, storage, sent, api }
}

test('a lost receipt reuses only an opaque retry key after remount, then permits a deliberate reorder', async () => {
  const { account, body, data, storage, sent, api } = retryFixture()
  await assert.rejects(createEnqueue(storage)(api(undefined), account, 'h3c', body), /结果待确认/)
  assert.equal(data.size, 1)
  const [[slot, id]] = data
  assert.match(slot, /^printroom:enqueue:[a-f0-9]{64}$/)
  assert.match(id, /^[a-f0-9-]{36}$/)
  const enqueue = createEnqueue(storage)
  const settings = { ...Object.fromEntries(Object.entries(body.settings).reverse()), notes: ' custom note ' }
  const result = await enqueue(api(200), account, 'h3c', { ...body, title: ' original-title ', settings })
  assert.equal(result.recovered, true)
  assert.equal(sent[0], sent[1])
  assert.equal(data.size, 0)
  assert.equal((await enqueue(api(200), account, 'h3c', body)).recovered, false)
  assert.notEqual(sent[1], sent[2])
})

test('uncertain requests stay scoped to one account, printer and complete order, including palette order', async () => {
  const { account, body, storage, sent, api } = retryFixture()
  const enqueue = createEnqueue(storage)
  const swapped = { ...body, settings: { ...body.settings, materialIds: ['blue', 'red'] } }
  await assert.rejects(enqueue(api(503), account, 'h3c', body))
  await assert.rejects(enqueue(api('incomplete'), account, 'h3c', body))
  assert.equal(sent[0], sent[1])
  await enqueue(api(200), 'different-account', 'h3c', body)
  await enqueue(api(200), account, 'other-printer', body)
  await enqueue(api(200), account, 'h3c', swapped)
  await enqueue(api(200), account, 'h3c', { ...body, private: false })
  await enqueue(api(200), account, 'h3c', { ...body, durationMin: 42 })
  assert.equal(new Set(sent.slice(1)).size, 6)
  await enqueue(api(200), account, 'h3c', body)
  assert.equal(sent.at(-1), sent[0])
})

test('a definitive validation rejection releases its key, even after an unknown result', async () => {
  const { account, body, storage, data, sent, api } = retryFixture()
  const enqueue = createEnqueue(storage)
  await assert.rejects(enqueue(api(502), account, 'h3c', body))
  await assert.rejects(enqueue(api(409), account, 'h3c', body), { status: 409 })
  assert.equal(sent[0], sent[1])
  assert.equal(data.size, 0)
  await enqueue(api(200), account, 'h3c', body)
  assert.notEqual(sent[1], sent[2])
})

test('when tab storage is disabled, route retries still deduplicate and join an in-flight submission', async () => {
  const { account, body, sent, api } = retryFixture()
  const enqueue = createEnqueue(() => {
    throw Error('disabled')
  })
  await assert.rejects(enqueue(api(504), account, 'h3c', body))
  const entered = Promise.withResolvers()
  const completed = Promise.withResolvers()
  const slow = async (...args) => {
    const reply = await api(200)(...args)
    entered.resolve()
    await completed.promise
    return reply
  }
  const first = enqueue(slow, account, 'h3c', body)
  await entered.promise
  const second = enqueue(slow, account, 'h3c', body)
  completed.resolve()
  const replies = await Promise.all([first, second])
  assert.deepEqual(sent, [sent[0], sent[0]])
  assert.equal(replies[0].job.id, replies[1].job.id)
})
