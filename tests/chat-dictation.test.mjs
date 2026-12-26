import assert from 'node:assert/strict'
import test from 'node:test'
import { captureDictation, maxLength } from '../src/chat/dictation.mjs'

function dictation() {
  const active = {
    onSpeech(callback) {
      this.emit = callback
    },
    onSpeechEnd(callback) {
      this.end = callback
    },
    status: { type: 'running' },
    cancel() {
      this.cancelled = true
    },
    async stop() {
      this.stopped = true
    },
  }
  const draft = { text: '原文', results: [], live: [] }
  const controls = captureDictation(
    active,
    () => draft.text,
    (t) => draft.live.push(t),
    (result) => draft.results.push(result),
  )
  return { active, draft, controls }
}

test('interim phrases replace each other; final text appends once to the latest draft', () => {
  const { active, draft } = dictation()
  active.emit({ transcript: '立' })
  active.emit({ transcript: '立方体', isFinal: true })
  active.emit({ transcript: '八十' })
  active.emit({ transcript: '80 毫米' })
  assert.deepEqual(draft.live, ['立', '立方体', '立方体八十', '立方体80 毫米'])
  assert.equal(draft.results.length, 0)
  draft.text = '引用\n原文'
  active.end({ transcript: '立方体 80 毫米' })
  active.end({ transcript: '重复' })
  assert.deepEqual(
    draft.results.map((r) => r.text),
    ['引用\n原文立方体 80 毫米'],
  )
})
test('cancel discards partial speech and ignores late browser callbacks', () => {
  const { active, draft, controls } = dictation()
  active.emit({ transcript: '早先', isFinal: true })
  controls.cancel()
  assert.ok(active.cancelled)
  active.emit({ transcript: '迟到' })
  active.end({ transcript: '迟到' })
  assert.deepEqual(draft.live, ['早先'])
  assert.deepEqual(draft.results, [])
})
test('dictation respects the shared input limit without splitting surrogate pairs', () => {
  const { active, draft } = dictation()
  draft.text = '盒'.repeat(maxLength - 1)
  active.emit({ transcript: '🧰', isFinal: true })
  assert.ok(active.stopped)
  active.end({ transcript: '🧰' })
  assert.equal(draft.results[0].text, draft.text)
  assert.match(draft.results[0].notice, /上限/)
})
test('permission failure before first word leaves the draft intact', async () => {
  const { active, draft } = dictation()
  active.status = { type: 'ended', reason: 'error', error: { code: 'not-allowed' } }
  await new Promise((resolve) => setTimeout(resolve, 220))
  assert.equal(draft.results[0].text, draft.text)
  assert.match(draft.results[0].error, /麦克风/)
})

test('a stalled browser stops after one minute, retaining only finalized words', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  const { active, draft } = dictation()
  active.emit({ transcript: '孔径', isFinal: true })
  active.emit({ transcript: '四' })
  t.mock.timers.tick(60_000)
  assert.equal(active.cancelled, true)
  active.end({ transcript: '迟到' })
  assert.equal(draft.results.length, 1)
  assert.equal(draft.results[0].text, '原文孔径')
  assert.match(draft.results[0].error, /60 秒/)
})

test('a native abort racing with end cannot revive the discarded session', () => {
  const { active, draft, controls } = dictation()
  active.cancel = () => {
    throw Error('already ended')
  }
  controls.cancel()
  active.end({ transcript: '迟到' })
  assert.deepEqual(draft.results, [])
})
