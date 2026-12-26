import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import Fastify from 'fastify'
import { codexTurn } from '../scripts/codex-stream.mjs'
import { readProviderStream, replyPreview } from '../server/advice-stream.mjs'
import register from '../server/agent.mjs'
import { api } from '../src/api.mjs'

test('Only the top-level reply streams, across split quotes, escapes, emoji, reordered properties and arbitrary chunks', () => {
  const reply = '可以试印。可用 "白色"、\\ 或 🫖。\n再测孔径！'
  for (const value of [
    { reply, kind: 'private' },
    { materialIds: ['private'], kind: 'private', reply },
  ]) {
    const json = JSON.stringify(value).replace('试', '\\u8bd5').replace('🫖', '\\ud83e\\uded6')
    for (let size = 1; size <= json.length; size++) {
      const parts = []
      const receive = replyPreview(false, (s) => parts.push(s))
      for (let i = 0; i < json.length; i += size) receive(json.slice(i, i + size))
      assert.equal(parts.join(''), reply)
    }
  }
  const receive = replyPreview(false, () => assert.fail('offline promise'))
  receive('{"reply":"现在可立')
  receive('即开打。无需等待！","note":"未公开"}')
  for (const data of [
    '{"bad":{"reply":"未公开。"}}',
    '{"note":"ignored","inner":{"n":2,"reply":"未公开。"}}',
    '{"note":"\\"reply\\":\\"未公开。\\""}',
    '{"reply":"\\bad\\escape。"}',
    '{"reply":"' + 'a'.repeat(2800) + '。"}',
    'prefix {"reply":"未公开。"}',
    '[{"reply":"未公开。"}]',
  ])
    replyPreview(true, () => assert.fail(data))(data)
})

function host() {
  const sent = []
  const text = []
  const turn = codexTurn({
    cwd: '/tmp/qa',
    instructions: 'Return a JSON object',
    input: '选耗材',
    schema: { type: 'object' },
    send: (frame) => sent.push(frame),
    onText: (s) => text.push(s),
  })
  turn.start()
  turn.accept({ id: 1, result: {} })
  const ready = {
    thread: { id: 'thread', ephemeral: true, environments: [] },
    isolatedDynamicTools: true,
    modelProvider: 'openai',
    approvalPolicy: 'never',
    runtimeWorkspaceRoots: [],
    instructionSources: [],
    cwd: '/tmp/qa',
    sandbox: { type: 'readOnly', networkAccess: false },
  }
  return { accept: turn.accept, sent, text, ready }
}

const off = { method: 'remoteControl/status/changed', params: { status: 'disabled' } }

test('Before sending user text, require isolated thread, no tools, no mounted workspace and disabled remote control', () => {
  const missing = host()
  assert.throws(() => missing.accept({ id: 2, result: missing.ready }), { code: 'INIT' })
  assert.equal(missing.sent.length, 3)
  assert.throws(() => host().accept({ method: off.method, params: { status: 'enabled' } }))
  for (const override of [
    { isolatedDynamicTools: undefined },
    { thread: { id: 'thread', ephemeral: false, environments: [] } },
    { sandbox: { type: 'readOnly', networkAccess: true } },
    { runtimeWorkspaceRoots: ['/tmp/qa'] },
    { instructionSources: ['config'] },
    { modelProvider: 'custom' },
    { cwd: '/tmp/other' },
  ]) {
    const { accept, ready, sent } = host()
    accept(off)
    assert.throws(() => accept({ id: 2, result: { ...ready, ...override } }), { code: 'INIT' })
    assert.deepEqual(
      sent.map((request) => request.method),
      ['initialize', 'initialized', 'thread/start'],
    )
    assert.doesNotMatch(JSON.stringify(sent), /选耗材/)
  }
})

function started() {
  const { accept, ready, sent, text } = host()
  accept(off)
  accept({ id: 2, result: ready })
  assert.deepEqual(sent[2].params.environments, [])
  assert.deepEqual(sent[2].params.dynamicTools, [])
  assert.equal(sent[3].method, 'turn/start')
  assert.deepEqual(sent[3].params.outputSchema, { type: 'object' })
  accept({ id: 3, result: { turn: { id: 'turn' } } })
  const push = (method, fields) =>
    accept({ method, params: { threadId: 'thread', turnId: 'turn', ...fields } })
  return { push, text, accept }
}
const item = { id: 'answer', type: 'agentMessage', phase: 'final_answer' }
const done = { turn: { id: 'turn', status: 'completed' } }
const delta = 'item/agentMessage/delta'

test('CLI reads only assistant text from the current turn and waits for both completions', () => {
  const { push, text } = started()
  push('item/started', { item: { ...item, phase: 'commentary', id: 'other' } })
  push('item/started', { item })
  push('item/reasoning/summaryTextDelta', { itemId: item.id, delta: 'private' })
  push(delta, { itemId: item.id, threadId: 'unrelated', delta: 'private' })
  push(delta, { itemId: item.id, turnId: 'unrelated', delta: 'private' })
  push(delta, { itemId: 'other', delta: 'private' })
  push(delta, { itemId: item.id, delta: '{"reply":"青色。' })
  assert.deepEqual(text, ['{"reply":"青色。'])
  push(delta, { itemId: item.id, delta: '"}' })
  assert.equal(push('item/completed', { item: { ...item, text: text.join('') } }), undefined)
  assert.equal(push('turn/completed', done), '{"reply":"青色。"}')
})

test('CLI rejects tool requests, incomplete turns and mismatched output', () => {
  assert.throws(() => started().accept({ id: 44, method: 'item/tool/call', params: {} }))
  assert.throws(() => started().push('item/started', { item: { type: 'commandExecution' } }))
  assert.throws(() => started().push('turn/completed', done))
  assert.throws(() =>
    started().push('item/completed', { item: { ...item, moderation: { moderated: true } } }),
  )
  const { push } = started()
  push('item/started', { item })
  push(delta, { itemId: item.id, delta: 'first' })
  assert.throws(() => push('item/completed', { item: { ...item, text: 'second' } }))
})

test('CLI classifies known terminal provider errors without forwarding diagnostics', () => {
  for (const [code, codexErrorInfo] of [
    ['AUTH', 'unauthorized'],
    ['QUOTA', 'usageLimitExceeded'],
    ['QUOTA', { httpConnectionFailed: { httpStatusCode: 429 } }],
    ['NETWORK', { responseStreamDisconnected: { httpStatusCode: null } }],
    ['UNAVAILABLE', 'other'],
  ]) {
    const error = { message: 'private', codexErrorInfo }
    assert.throws(() => started().push('turn/completed', { turn: { id: 'turn', status: 'failed', error } }), {
      code,
      message: 'Codex stream unavailable',
    })
  }
})

const sse = (...messages) =>
  messages.map((m) => 'event: ' + m.type + '\r\ndata: ' + JSON.stringify(m) + '\r\n\r\n').join('')
const streamed = (raw) =>
  new ReadableStream({
    start(controller) {
      for (const byte of new TextEncoder().encode(raw)) controller.enqueue(Uint8Array.of(byte))
      controller.close()
    },
  })
const first = '{"reply":"选青色。'
const last = '试打一件。"}'
const message = { type: 'message', role: 'assistant', id: 'answer' }
const openai = [
  { type: 'response.output_item.added', item: message },
  { type: 'response.reasoning_summary_text.delta', delta: 'private' },
  { type: 'response.output_text.delta', content_index: 0, item_id: message.id, delta: first },
  { type: 'response.output_text.delta', content_index: 0, item_id: message.id, delta: last },
  {
    type: 'response.completed',
    response: {
      status: 'completed',
      output: [{ ...message, content: [{ type: 'output_text', text: first + last }] }],
    },
  },
]
const claude = [
  { type: 'content_block_start', index: 1, content_block: { type: 'text', text: '' } },
  { type: 'content_block_delta', index: 1, delta: { type: 'thinking_delta', thinking: 'private' } },
  { type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: first } },
  { type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: last } },
  { type: 'content_block_stop', index: 1 },
  { type: 'message_delta', delta: { stop_reason: 'end_turn' } },
  { type: 'message_stop' },
]
for (const events of [openai, claude]) {
  test(
    (events === openai ? 'Responses' : 'Messages') +
      ' SSE validates completion and ignores unrelated provider data',
    async () => {
      const seen = []
      const read = (raw) => readProviderStream(streamed(raw), events === openai, (s) => seen.push(s))
      assert.deepEqual(await read(sse(...events)), { reply: '选青色。试打一件。' })
      assert.deepEqual(seen, [first, last])
      await assert.rejects(read(sse(...events.slice(0, -1))))
      await assert.rejects(read(sse(...events.slice(0, -1), { type: 'error' })))
      await assert.rejects(read('data: {invalid}\n\n'))
    },
  )
}

async function fixture(t, codexExec, connected = false) {
  const app = Fastify()
  const db = new DatabaseSync(':memory:')
  t.after(async () => {
    await app.close()
    db.close()
  })
  app.addHook('preHandler', async (request) => {
    request.user = { role: 'admin', id: 2 }
  })
  await register(app, {
    db,
    config: {
      agentEnv: { PRINTROOM_CODEX_USE_OWNER_LOGIN: '1', PRINTROOM_CODEX_OWNER_ID: '2' },
      agentCli: { cliAvailable: () => true, codexExec },
    },
    printer: () => ({ connected }),
    jobs: () => ({ jobs: [], waitMin: 0 }),
    assets: () => ({
      connected: true,
      tools: [],
      liveSlots: [{ slot: 1, materialId: 'w', reportedG: 0 }],
      materials: [
        {
          id: 'w',
          color: '白',
          diameter: 1.75,
          material: 'PLA Basic',
          available: true,
          loaded: [1],
          grams: 1900,
          verified: false,
          verifiedG: 900,
          pendingG: 1000,
          verifiedRolls: 2,
          maxVerifiedRollG: 550,
        },
      ],
    }),
  })
  return app
}
const question = { message: '白色 PLA 如何保存？', provider: 'codex', codexMode: 'cli' }
function advice(schema) {
  return {
    ...Object.fromEntries(Object.keys(schema.properties).map((k) => [k, null])),
    reply: '密封保存。立即开打。用干燥剂。',
    materialIds: ['w'],
    kind: 'none',
  }
}

test('A browser sees a real sentence before upstream completion, but no raw output, settings, stale timing or tools', async (t) => {
  const release = Promise.withResolvers()
  const app = await fixture(t, async (_, prompt, schema, signal, onText, instructions) => {
    assert.match(instructions, /3D 打印/)
    assert.equal(JSON.parse(prompt).message, question.message)
    const result = advice(schema)
    const [before, after] = JSON.stringify(result).split('用干燥剂')
    onText(before)
    await release.promise
    signal.throwIfAborted()
    onText('用干燥剂' + after)
    return result
  })
  const origin = await app.listen({ host: '127.0.0.1', port: 0 })
  globalThis.location = { origin }
  t.after(() => delete globalThis.location)
  const real = globalThis.fetch
  const spy = t.mock.method(globalThis, 'fetch', (path, options) => real(origin + path, options))
  const order = []
  const answer = api('/api/chat', {
    method: 'POST',
    body: question,
    signal: AbortSignal.timeout(4000),
    onStage: (stage) => order.push(stage),
    onDelta: (s) => {
      order.push(s)
      if (s === '密封保存。') release.resolve()
    },
  })
  try {
    const result = await answer
    assert.deepEqual(order, ['planning', '密封保存。', '用干燥剂。', 'validating'])
    assert.equal(result.reply, '密封保存。用干燥剂。\n设备离线，开打时间待机主确认。')
    assert.deepEqual(result.settings.materialIds, ['w'])
    assert.equal(spy.mock.callCount(), 1)
  } finally {
    release.resolve()
  }
})

const mime = 'application/x-ndjson'
test('Old clients get no deltas; new clients never accept a preview as the result', async (t) => {
  const app = await fixture(t, async (_, __, schema, ___, onText) => {
    if (onText) {
      onText('{"reply":"保存时密封。","kind":"bad"}')
      return { reply: 'invalid' }
    }
    return advice(schema)
  })
  const post = (headers) => app.inject({ method: 'POST', url: '/api/chat', headers, payload: question })
  const old = await post({ accept: mime })
  assert.deepEqual(
    old.body
      .trim()
      .split('\n')
      .map((s) => JSON.parse(s).type),
    ['stage', 'stage', 'result'],
  )
  const plain = await post({ 'x-printroom-stream': 'text' })
  assert.equal(plain.json().provider, 'codex')
  const invalid = await post({ accept: mime, 'x-printroom-stream': 'text' })
  assert.deepEqual(
    invalid.body
      .trim()
      .split('\n')
      .map((s) => JSON.parse(s).type),
    ['stage', 'delta', 'stage', 'error'],
  )
  assert.doesNotMatch(invalid.body, /invalid|bad|kind|materialIds/)
})

test('Browser rejects previews out of order, empty, excessive, cut off or followed by a terminal failure', async (t) => {
  globalThis.location = { origin: 'https://example.test' }
  t.after(() => delete globalThis.location)
  const plan = { type: 'stage', stage: 'planning' }
  const validate = { type: 'stage', stage: 'validating' }
  const delta = { type: 'delta', text: '试印。' }
  const done = { type: 'result', result: { reply: '已校验' } }
  let payload
  const spy = t.mock.method(
    globalThis,
    'fetch',
    () =>
      new Response(payload.map((o) => JSON.stringify(o)).join('\n'), { headers: { 'content-type': mime } }),
  )
  const bad = [
    [delta, done],
    [plan, validate, delta, done],
    [plan, { ...delta, text: '' }, done],
    [plan, { ...delta, text: 'a'.repeat(2800) }, delta, done],
    [plan, delta],
    [plan, delta, done, delta],
    [plan, delta, { type: 'error', status: 503, error: '不可用' }],
  ]
  for (payload of bad) {
    await assert.rejects(
      api('/api/chat', { method: 'POST', body: question, onDelta() {} }),
      /未收到完整回复|不可用/,
    )
  }
  assert.equal(spy.mock.callCount(), bad.length)
})

test('Local stock and remote context distinguish pending stock, largest verified roll and reported zero', async (t) => {
  const app = await fixture(
    t,
    async (_, prompt, schema) => {
      const entry = JSON.parse(prompt).context.materials[0]
      assert.equal(entry.grams, 1900)
      assert.equal(entry.verifiedG, 900)
      assert.equal(entry.pendingG, 1000)
      assert.equal(entry.maxVerifiedRollG, 550)
      assert.deepEqual(entry.reported, [{ slot: 1, reportedG: 0 }])
      return advice(schema)
    },
    true,
  )
  const post = async (payload) => (await app.inject({ method: 'POST', url: '/api/chat', payload })).json()
  assert.equal((await post(question)).provider, 'codex')
  const answer = await post({ message: '哪些已验收颜色？有哪些已上机？' })
  assert.match(answer.reply, /已验收 900 g，待验收 1000 g，已验收单卷最多 550 g/)
  assert.match(answer.reply, /设备估计 0 g/)
  assert.match((await post({ message: 'PLA Basic 怎么用' })).reply, /已验收 白；待验收 白/)
})
