import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createModelCache, watchModelLibrary } from '../src/model-updates.mjs'

test('only completed library mutations announce a constant, never model or session data', () => {
  let bus
  class Recorder {
    sent = []
    constructor(name) {
      this.name = name
      bus = this
    }
    postMessage(value) {
      this.sent.push(value)
    }
    close() {
      this.closed = true
    }
  }
  let changed = 0
  const connection = watchModelLibrary(() => changed++, Recorder)
  assert.equal(bus.name, 'printroom:model-library')
  const answer = { model: { id: 'draft', name: 'private.stl' }, reply: 'private chat' }
  for (const [p, m, value] of [
    ['/api/models', 'GET', answer],
    ['/api/models/draft/preview', 'GET', answer],
    ['/api/chat', 'POST', { reply: 'private' }],
    ['/api/chat', 'POST', { sourceModel: answer.model }],
    ['/api/jobs', 'POST', answer],
    ['/api/models/draft/source', 'GET', answer],
    ['/api/models/draft/source', 'DELETE', answer],
    ['/api/workshop/import', 'GET', answer],
  ])
    connection.saved(p, m, value)
  assert.deepEqual(bus.sent, [])
  for (const [p, m] of [
    ['/api/models', 'POST'],
    ['/api/workshop/import', 'POST'],
    ['/api/chat', 'POST'],
    ['/api/models/draft/source', 'POST'],
    ['/api/models/draft', 'DELETE'],
  ])
    connection.saved(p, m, answer)
  assert.deepEqual(bus.sent, Array(5).fill('changed'))
  bus.onmessage({ data: answer })
  assert.equal(changed, 0)
  bus.onmessage({ data: 'changed' })
  assert.equal(changed, 1)
  connection.close()
  assert.equal(bus.closed, true)
})
test(
  'two workspaces get one-way invalidation without a sender reading its own write',
  { timeout: 4000 },
  async () => {
    let own = 0
    const received = Promise.withResolvers()
    const writer = watchModelLibrary(() => own++)
    const reader = watchModelLibrary(() => received.resolve())
    try {
      writer.saved('/api/workshop/import', 'POST', { model: { id: 'b' } })
      await received.promise
      assert.equal(own, 0)
    } finally {
      writer.close()
      reader.close()
    }
  },
)
test('unavailable or closed channels cannot turn a committed upload into a failure', () => {
  const noop = () => {}
  assert.equal(watchModelLibrary(noop, null), null)
  assert.equal(
    watchModelLibrary(
      noop,
      class {
        constructor() {
          throw Error()
        }
      },
    ),
    null,
  )
  const channel = watchModelLibrary(
    noop,
    class {
      postMessage() {
        throw Error()
      }
      close() {}
    },
  )
  assert.doesNotThrow(() => channel.saved('/api/models', 'POST', {}))
  channel.close()
})
test('a pending telemetry response cannot hide an import in a different tab', () => {
  const cache = createModelCache()
  const a = { models: [{ id: 'old' }], usage: { count: 1 } }
  const b = { models: [{ id: 'new' }, ...a.models], usage: { count: 2 } }
  const first = cache.begin('models', false)
  assert.equal(first.read, true)
  assert.deepEqual(first.accept(a), a)
  const telemetry = cache.begin('models', true)
  assert.equal(telemetry.read, false)
  assert.equal(telemetry.retry(), false)
  assert.deepEqual(telemetry.accept(null), a)
  const pending = cache.begin('models', false)
  assert.equal(pending.read, true)
  cache.invalidate()
  cache.invalidate()
  assert.equal(pending.retry(), true)
  assert.deepEqual(pending.accept({ models: [] }), a)
  const next = cache.begin('models', true)
  assert.equal(next.read, true)
  assert.deepEqual(next.accept(b), b)
  assert.equal(next.retry(), false)
  assert.deepEqual(pending.accept(a), b)
  assert.equal(cache.begin('models', true).read, false)
})
test('hidden or inactive workspaces retain the invalidation until a library read succeeds', () => {
  const cache = createModelCache()
  cache.begin('models', false).accept({ models: [{ id: 'before' }] })
  const other = cache.begin('active', true)
  cache.invalidate()
  assert.equal(other.read, false)
  assert.equal(other.retry(), false)
  assert.equal(cache.begin('active', false).read, false)
  assert.equal(cache.begin('models', true).read, true)
  const retry = cache.begin('models', true)
  assert.deepEqual(retry.accept(null).models, [{ id: 'before' }])
  const final = cache.begin('models', true)
  assert.equal(final.read, true)
  final.accept({ models: [] })
  assert.equal(cache.begin('queue', true).read, false)
  assert.equal(cache.begin('queue', false).read, true)
})
test('a committed local save precedes any older poll and may later be removed from the full list', () => {
  const cache = createModelCache()
  const first = cache.begin('models', true)
  const a = { id: 'original', name: 'part.stl' }
  const b = { id: 'another', name: 'part.stl' }
  assert.equal(cache.ready, false)
  assert.deepEqual(cache.record('/api/models', 'POST', { model: a }), [a])
  assert.deepEqual(first.accept({ models: [] }).models, [a])
  assert.equal(first.retry(), true)
  assert.equal(cache.ready, false)
  cache.begin('models', true).accept({ models: [a] })
  assert.equal(cache.ready, true)
  const old = cache.begin('models', false)
  assert.deepEqual(cache.record('/api/chat', 'POST', { model: b }), [b, a])
  assert.deepEqual(cache.record('/api/workshop/import', 'POST', { model: a }), [a, b])
  assert.deepEqual(cache.record('/api/models/original', 'DELETE', { removed: 'original' }), [b])
  assert.deepEqual(old.accept({ models: [a] }).models, [b])
  assert.deepEqual(cache.record('/api/jobs', 'POST', { model: b }), null)
  assert.deepEqual(cache.begin('models', true).accept({ models: [] }).models, [])
  assert.equal(cache.ready, true)
})
test('normal telemetry reuses only a recent, unchanged library', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 100 })
  const cache = createModelCache()
  cache.begin('models', true).accept({ models: [] })
  t.mock.timers.tick(179999)
  assert.equal(cache.begin('models', true).read, false)
  t.mock.timers.tick(2)
  assert.equal(cache.begin('models', true).read, true)
})
