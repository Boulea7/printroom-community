import test from 'node:test'
import assert from 'node:assert/strict'
import { cliAvailable, codexExec, disabledFeatures } from '../scripts/agent-codex.mjs'

const owner = {
  PRINTROOM_CODEX_BIN: '/opt/homebrew/bin/codex',
  PRINTROOM_CODEX_USE_OWNER_LOGIN: '1',
  PRINTROOM_CODEX_OWNER_ID: '1',
}
test('Owner CLI requires explicit selection, a numeric owner and an official executable', () => {
  for (const options of [
    { PRINTROOM_CODEX_USE_OWNER_LOGIN: '0' },
    { PRINTROOM_CODEX_OWNER_ID: '' },
    { PRINTROOM_CODEX_OWNER_ID: 'admin' },
    { PRINTROOM_CODEX_BIN: '/usr/bin/true' },
    { PRINTROOM_CODEX_HOME: '/tmp/printroom-codex' },
  ])
    assert.equal(cliAvailable({ ...owner, ...options }), false)
  for (const name of [
    'hooks',
    'plugins',
    'shell_tool',
    'unified_exec',
    'apps',
    'multi_agent_v2',
    'memories',
    'browser_use',
    'js_repl',
    'mcp_connection_sharing',
  ])
    assert.ok(disabledFeatures.includes(name))
})

test(
  'Optional owner-only structured response smoke check',
  { skip: process.env.PRINTROOM_OWNER_SMOKE !== '1' },
  async () => {
    assert.ok(cliAvailable(owner))
    const result = await codexExec(
      { ...owner, PRINTROOM_CODEX_HTTPS_PROXY_PORT: process.env.PRINTROOM_CODEX_HTTPS_PROXY_PORT },
      'Answer only with the integer sum of 2 plus 3 in field n. Do not use any tools.',
      {
        type: 'object',
        properties: { n: { type: 'integer' } },
        required: ['n'],
        additionalProperties: false,
      },
    )
    assert.ok(result?.n === 5)
  },
)

import { createSignatureProbe } from '../scripts/agent-codex.mjs'

test('Only discovery shares a cold signature probe, tracks file identity and never caches failure', async () => {
  let calls = 0
  let now = 0
  const gate = Promise.withResolvers()
  const check = createSignatureProbe(
    async () => {
      calls++
      if (calls === 1) await gate.promise
      if (calls === 3) throw Error('verification rejected')
    },
    () => now,
  )
  const probes = Array.from({ length: 10 }, () => check('initial', 'codex'))
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(calls, 1)
  gate.resolve()
  assert.ok((await Promise.all(probes)).every(Boolean))
  now += 30001
  assert.ok(await check('initial', 'codex'))
  assert.equal(calls, 1)
  assert.ok(await check('replacement', 'codex'))
  assert.equal(calls, 2)
  now += 300001
  assert.equal(await check('replacement', 'codex'), false)
  assert.ok(await check('replacement', 'codex'))
  assert.equal(calls, 4)
})
