import assert from 'node:assert/strict'
import test from 'node:test'
import { api } from '../src/api.mjs'

const mime = 'application/x-ndjson'
const reply = { reply: '草稿已保存', model: { id: 12 }, provider: 'local' }
const final = { type: 'result', result: reply }
const stage = (stage) => ({ type: 'stage', stage })
const encode = (...frames) => frames.map((frame) => JSON.stringify(frame) + '\n').join('')
const stream = (body) => new Response(body, { headers: { 'Content-Type': mime + '; charset=utf-8' } })

function fixture(t, respond) {
  globalThis.location = { origin: 'https://example.test' }
  t.after(() => delete globalThis.location)
  const fetch = t.mock.method(globalThis, 'fetch', respond)
  const stages = []
  const send = (signal) =>
    api('/api/chat', {
      method: 'POST',
      body: { message: '草稿' },
      signal,
      onStage: (name) => stages.push(name),
    })
  return { fetch, stages, send }
}

test('chat delivers real stages before the final frame and preserves split UTF-8', async (t) => {
  let source
  const body = new ReadableStream({
    start(controller) {
      source = controller
    },
  })
  const { send, stages, fetch } = fixture(t, () => stream(body))
  const answer = send()
  const [path, options] = fetch.mock.calls[0].arguments
  assert.equal(path, '/api/chat')
  assert.equal(options.headers.get('Accept'), mime)
  assert.equal(options.credentials, 'same-origin')
  assert.equal(options.redirect, 'error')
  source.enqueue(new TextEncoder().encode(encode(stage('planning'), stage('validating'))))
  await new Promise((resolve) => setImmediate(resolve))
  assert.deepEqual(stages, ['planning', 'validating'])
  for (const byte of new TextEncoder().encode(encode(stage('modeling'), stage('saving'), final))) {
    source.enqueue(Uint8Array.of(byte))
  }
  source.close()
  assert.deepEqual(await answer, reply)
  assert.deepEqual(stages, ['planning', 'validating', 'modeling', 'saving'])
  assert.equal(fetch.mock.callCount(), 1)
})

test('JSON fallback, preflight errors and ordinary callers use one request each', async (t) => {
  const { send, stages, fetch } = fixture(t, () => Response.json(reply))
  assert.deepEqual(await send(), reply)
  assert.deepEqual(stages, [])
  await api('/api/chat')
  assert.equal(fetch.mock.calls[1].arguments[1].headers.get('Accept'), 'application/json')
  fetch.mock.mockImplementation(() => Response.json({ error: '请先登录' }, { status: 401 }))
  await assert.rejects(send(), { status: 401, message: '请先登录' })
  assert.equal(fetch.mock.callCount(), 3)
})

test('stream errors retain HTTP status and bounded message', async (t) => {
  const { send, fetch } = fixture(t, () =>
    stream(encode(stage('modeling'), { type: 'error', status: 503, error: '模型服务繁忙' })),
  )
  await assert.rejects(send(), { status: 503, message: '模型服务繁忙' })
  assert.equal(fetch.mock.callCount(), 1)
})

test('malformed, oversized, truncated or conflicting streams never replay the request', async (t) => {
  const broken = [
    encode(stage('saving')),
    'private data',
    encode(stage('unexpected'), final),
    encode(final, final),
    encode({ type: 'result', result: {} }),
    ' '.repeat(524289),
  ]
  const { send, fetch, stages } = fixture(t, () => stream(''))
  for (const body of broken) {
    fetch.mock.mockImplementation(() => stream(body))
    await assert.rejects(send(), /未收到完整回复/)
  }
  assert.deepEqual(stages, ['saving'])
  assert.equal(fetch.mock.callCount(), broken.length)
})

test('abort while waiting for a frame propagates to fetch without retrying', async (t) => {
  const controller = new AbortController()
  const { send, fetch } = fixture(t, (_, { signal }) =>
    stream(
      new ReadableStream({
        start(source) {
          signal.addEventListener('abort', () => source.error(signal.reason))
        },
      }),
    ),
  )
  const answer = send(controller.signal)
  controller.abort()
  await assert.rejects(answer, { name: 'AbortError' })
  assert.equal(fetch.mock.callCount(), 1)
})
