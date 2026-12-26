// Offline harness. No DOM, network, credentials, printer, services, writes to source or build.
import assert from 'node:assert/strict'
import { getEventListeners } from 'node:events'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { runInNewContext } from 'node:vm'
import test from 'node:test'
import { parse } from '@babel/parser'
import { validateFile as checkFile } from '../src/workshop/import.mjs'
import { pickLibrary, uploadAttachment as uploadModel } from '../src/chat/picker.mjs'
import register from '../server/agent.mjs'
import { submissionMemory, transferPreferences } from '../src/task-preferences.mjs'
import { settingsFrom } from '../src/preview-settings.mjs'
import { h3c } from '../src/catalog.mjs'

const project = resolve(import.meta.dirname, '..')
const require = createRequire(project + '/package.json')
const source = (path) => readFileSync(resolve(project, 'src', path), 'utf8')
const body = (src) => parse(src, { sourceType: 'module', plugins: ['jsx'] }).program.body
const conversation = source('Chat.jsx')
const uploads = source('chat/Uploads.jsx')
const history = source('chat-history.mjs')
const attachments = source('chat/AttachmentPromptBar.jsx')
const clean = (src) => src.replace(/^export /gm, '')
const functions = (src, names) =>
  body(src)
    .map((s) => s.declaration || s)
    .filter((s) => s.type === 'FunctionDeclaration' && names.includes(s.id.name))
    .map((s) => src.slice(s.start, s.end))
    .join('\n')
const variables = (src, names) => {
  const declarations = body(src)
    .map((s) => s.declaration || s)
    .filter((s) => s.type === 'VariableDeclaration')
    .flatMap((s) => s.declarations)
  return names
    .map((name) => {
      const d = declarations.find((d) => d.id.name === name)
      if (!d) throw Error('Missing declaration ' + name + '. Recheck harness extraction.')
      return 'const ' + src.slice(d.start, d.end) + ';'
    })
    .join('\n')
}
const component = body(conversation).find((s) => s.id?.name === 'Conversation')
const end = component.body.body.find((s) => s.expression?.callee?.name === 'useThreadShortcuts')
if (!end) throw Error('Chat has changed. Recheck harness extraction.')
const code = [
  clean(history.replace(/^import .*$/gm, '')),
  clean(source('chat/versions.mjs')),
  clean(source('task-preferences.mjs')),
  clean(source('chat/draft.mjs').replace(/^import .*$/gm, '')),

  functions(uploads, ['validateFile', 'uploadModel', 'useUploads']),
  functions(conversation, ['latestPreview', 'printContext', 'useLocalSpeech', 'speakLocally']),
  conversation.slice(component.start, end.start),
  'return {...chat,side,committed:messages,failedEdit,batch,regenerate,setRegenerate,replace,setReplace,applyEdit,leaving,openDraft,append,context,choose,parked,recoverDraft}}',
  '({Conversation, clearChatSession})',
].join('\n')
const noop = () => {}
const A = { id: 'A', name: 'part.stl' },
  B = { id: 'B', name: 'part.stl' }
const file = (content = 'abc') => new File([content], 'part.stl')
function fixture(initial = {}, service = {}) {
  let cursor = 0,
    states = [],
    effects = [],
    cleanups = [],
    deps = [],
    listeners = {}
  const storage = new Map()
  const sessionStorage = {
    get length() {
      return storage.size
    },
    key: (i) => [...storage.keys()][i],
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, v) => storage.set(key, v),
    removeItem: (key) => storage.delete(key),
  }
  const apiLog = [],
    models = [A, B]
  const f = {
    apiLog,
    sessionStorage,
    upload: async (data) => ({
      model: (await data.get('file').text()) === 'abc' ? A : B,
    }),
    reply: async (body) => ({ reply: 'ok', provider: body.provider }),
  }
  const props = {
    data: {
      models:
        initial.model && !models.some((m) => m.id === initial.model.id) ? [initial.model, ...models] : models,
      modelLibraryReady: true,
    },
    user: { historyId: 'a'.repeat(32), role: service.role || 'member' },
    initial,
    api: async (url, opt = {}) => {
      if (url === '/api/chat' && !opt.method)
        return service.capabilities || { providers: ['local', 'codex', 'claude'] }
      apiLog.push({ url, body: opt.body })
      let result
      if (url === '/api/models') result = await f.upload(opt.body, opt.signal)
      else if (url === '/api/chat' && f.transport) result = await f.transport(url, opt)
      else if (url === '/api/chat') result = await f.reply(opt.body, opt.signal)
      else throw Error('unexpected mock request')
      if (result?.model && !opt.signal?.aborted)
        props.data.models = [result.model, ...props.data.models.filter((m) => m.id !== result.model.id)]
      return result
    },
    setInitial: (v) => {
      f.dest = typeof v === 'function' ? v(initial) : v
    },
    refresh: noop,
    navigate: (page) => {
      f.page = page
    },
    notify: noop,
  }
  // Focus guard: model the document's idle state and allow alternate focus targets.
  const document = Object.assign(new EventTarget(), { body: {}, hidden: false })
  document.activeElement = document.body
  f.document = document
  const window = {
    document,
    getSelection: () => service.selection,
    speechSynthesis: service.speech,
    SpeechSynthesisUtterance: class extends EventTarget {
      constructor(text) {
        super()
        this.text = text
      }
    },
    matchMedia: (query) => ({
      matches:
        (query === '(pointer: coarse)' && Boolean(f.touch)) ||
        (service.wide && query.startsWith('(min-width:')),
      addEventListener: noop,
      removeEventListener: noop,
    }),
    addEventListener: (k, cb) => {
      listeners[k] = cb
    },
    removeEventListener: noop,
  }
  function useEffect(fn, d) {
    const i = cursor++
    if (!d || !deps[i] || d.some((x, k) => x !== deps[i][k]))
      effects.push(() => {
        cleanups[i]?.()
        cleanups[i] = fn()
      })
    deps[i] = d
  }
  const { Conversation: render, clearChatSession } = runInNewContext(code, {
    checkFile,
    pickLibrary,
    uploadModel,
    document,
    window,
    sessionStorage,
    crypto,
    structuredClone,
    FormData,
    AbortController,
    requestAnimationFrame: (cb) => f.frame?.(cb),
    cancelAnimationFrame: noop,
    File,
    examples: [],
    sources: { local: 'local', codex: 'codex', claude: 'claude' },
    Layers: null,
    Clock3: null,
    SpeechSynthesisUtterance: window.SpeechSynthesisUtterance,
    ResizeObserver: service.ResizeObserver,
    useStickToBottom: () => ({
      state: service.scrollState,
      scrollToBottom: service.scrollToBottom?.bind(service) || noop,
      stopScroll: service.stopScroll?.bind(service) || noop,
      scrollRef: { current: f.pane },
      contentRef: { current: f.log },
    }),
    useLayoutEffect: service.wide ? useEffect : noop,
    useState: (init) => {
      const i = cursor++
      if (!(i in states)) states[i] = typeof init === 'function' ? init() : init
      return [
        states[i],
        (v) => {
          states[i] = typeof v === 'function' ? v(states[i]) : v
        },
      ]
    },
    useRef: (init) => (states[cursor++] ??= { current: init }),
    useMemo: (fn) => fn(),
    useEffect,
  })
  f.render = () => {
    cursor = 0
    const ui = render(props)
    const pending = effects
    effects = []
    pending.forEach((fn) => fn())
    return ui
  }
  f.list = (models, ready = true) => {
    props.data = { ...props.data, models, modelLibraryReady: ready }
    f.render()
  }
  f.remount = (initial = {}) => {
    cleanups.forEach((dispose) => dispose?.())
    cleanups = []
    states = []
    deps = []
    listeners = {}
    props.initial = initial
    return f.render()
  }
  f.changeUser = (id) => {
    clearChatSession(props.user.historyId)
    props.user = { historyId: id }
    return f.remount()
  }
  f.quote = (text) => listeners['printroom:quote']({ detail: { text } })
  f.send = async (text) => f.render().send(undefined, text)
  f.render()
  return f
}
async function boot(initial, service) {
  const f = fixture(initial, service)
  await new Promise((r) => setImmediate(r))
  assert.ok(f.render().providers.includes('local'))
  return f
}
test('spoken question requires submission, uses one local voice once and respects cancellation', async () => {
  const spoken = []
  const speech = Object.assign(new EventTarget(), {
    getVoices: () => [
      { lang: 'zh-CN', localService: false },
      { lang: 'zh-TW', localService: true },
    ],
    speak: (utterance) => spoken.push(utterance),
    cancel: () => spoken.at(-1).dispatchEvent(new Event('end')),
  })
  const f = await boot({}, { speech })
  f.render().voice.setListening(true)
  assert.equal(f.render().speechReady, false)
  await f.send('interim')
  f.render().voice.setListening(false)
  f.render().setText('draft')
  f.render().voice.arm()
  assert.equal(f.apiLog.length, 0)
  await f.send('edited')
  assert.equal(f.apiLog[0].body.message, 'edited')
  assert.equal(f.apiLog[0].body.provider, 'local')
  assert.equal(spoken[0].voice.localService, true)
  assert.equal(spoken[0].text, 'ok')
  assert.equal(f.render().voice.mode, 'speaking')
  f.render().voice.stop()
  assert.equal(f.render().voice.mode, '')
  await f.send('ordinary')
  f.render().voice.arm()
  const pending = f.send('cancel while waiting')
  f.render().voice.stop()
  await pending
  assert.equal(spoken.length, 1)
  assert.equal((await boot({ private: true })).render().voice.blocked, true)
  assert.equal((await boot({ draft: { private: true } })).render().voice.blocked, true)
  f.render().choose(null, true)
  assert.equal(f.render().voice.blocked, true)
})

test('new chat after history switch does not inherit unsent file or text', async () => {
  const f = await boot()
  await f.send('old')
  const old = f.render().current
  f.render().newChat()
  f.render().stage(file())
  f.render().setText('private draft')
  f.render().choose(old)
  f.render().newChat()
  const ui = f.render()
  assert.equal(ui.file, null)
  assert.equal(ui.text, '')
  await f.send('general')
  assert.equal(f.apiLog.filter((x) => x.url === '/api/models').length, 0)
})
test('adopting model B never restores settings from unrelated model A', async () => {
  const f = await boot({
    model: A,
    settings: { scale: 250, copies: 6, materialIds: ['gone'] },
    draft: { private: true },
  })
  f.render().attach(B)
  f.render().apply({ sourceModel: B, settings: { layerHeight: 0.2 } })
  assert.equal(f.page, 'submit')
  assert.equal(f.dest.model.id, 'B')
  assert.equal(f.dest.settings.layerHeight, 0.2)
  assert.equal(f.dest.settings.scale, undefined)
  assert.equal(f.dest.settings.copies, undefined)
  assert.equal(f.dest.settings.materialIds, undefined)
  assert.equal(f.dest.draft.private, true)
})
test('retry A with a newer B draft preserves B selection in UI and history', async () => {
  const f = await boot()
  f.render().attach(A)
  await f.send('A?')
  f.render().attach(B)
  await f.send('B?')
  f.render().setText('B draft')
  const n = f.apiLog.length
  f.render().retry(1)
  assert.equal(n, f.apiLog.length)
  const r = f.render().regenerate
  assert.ok(r)
  await f.render().send(undefined, r.original.content, r)
  assert.equal(f.apiLog.at(-1).body.modelId, 'A')
  assert.equal(f.render().text, 'B draft')
  assert.equal(f.render().model?.id, 'B')
  assert.equal(f.render().store.current([A, B]).model?.id, 'B')
  assert.equal(f.remount().model?.id, 'B')
})
test('same-name same-size files keep separate IDs, partial failure retries only failed row', async () => {
  const f = await boot()
  f.render().stageFiles([file(), file('def')])
  const up = f.upload
  f.upload = async (d, s) => {
    if ((await d.get('file').text()) === 'def') throw Error('fixture')
    return up(d, s)
  }
  await f.render().batch.run()
  const [first, second] = f.render().batch.items
  assert.notEqual(first.id, second.id)
  assert.equal(first.model.id, 'A')
  assert.equal(second.status, 'failed')
  f.upload = up
  await f.render().batch.run(second.id)
  assert.equal(f.apiLog.length, 3)
  f.render().batch.finish(f.render().batch.items[1].model)
  await f.send('check')
  assert.equal(f.apiLog.at(-1).body.modelId, 'B')
})
test('cancel preserves previous success and allows remaining uploads', async () => {
  const f = await boot()
  f.render().stageFiles([file(), file('def'), file('ghi')])
  const up = f.upload
  let started
  const ready = new Promise((r) => (started = r))
  f.upload = async (d, s) => {
    if (f.apiLog.length === 2)
      return new Promise((_, reject) => {
        s.addEventListener('abort', () => reject(Error('aborted')))
        started()
      })
    return up(d, s)
  }
  const running = f.render().batch.run()
  await ready
  f.render().batch.cancel()
  await running
  assert.equal(
    f
      .render()
      .batch.items.map((i) => i.status)
      .join(','),
    'ready,cancelled,queued',
  )
  await f.render().batch.run()
  assert.equal(f.apiLog.length, 4)
  assert.ok(f.render().batch.items.every((i) => i.status === 'ready'))
})
test('provider history and temporary threads are isolated; quoted content stays in draft', async () => {
  const f = await boot()
  await f.send('local-only')
  f.render().setProvider('codex')
  await f.send('remote')
  assert.equal(f.apiLog.at(-1).body.history.length, 0)
  f.quote('line1\nline2')
  assert.match(f.render().text, /> line1\n> line2/)
  assert.equal(f.apiLog.length, 2)
  f.render().newChat(true)
  await f.send('temporary')
  assert.equal(f.render().rows.length, 1)
  assert.equal(f.remount().messages[0].content, 'local-only')
})
test('upload then assistant failure restores text, retry avoids a duplicate upload', async () => {
  const f = await boot()
  f.render().stage(file())
  const respond = f.reply
  f.reply = async () => {
    throw Error('mock offline')
  }
  await f.send('size?')
  assert.equal(f.render().model?.id, 'A')
  assert.equal(f.render().file, null)
  assert.equal(f.render().text, 'size?')
  assert.equal(f.render().messages.length, 0)
  f.reply = respond
  await f.send('size?')
  assert.equal(f.apiLog.map((r) => r.url).join(','), '/api/models,/api/chat,/api/chat')
  assert.equal(f.apiLog.at(-1).body.modelId, 'A')
})
test('new model does not receive history of another model or infer its parameters', async () => {
  const f = await boot()
  f.render().attach(A)
  await f.send('放大至 250%')
  f.render().attach(B)
  await f.send('检查尺寸')
  const { settings, history } = f.apiLog.at(-1).body
  assert.equal(history.length, 0)
  assert.equal(Object.keys(settings).length, 0)
})
test('retry that generates a new model leaves the active attachment and draft intact', async () => {
  const f = await boot()
  f.render().attach(A)
  await f.send('A?')
  f.render().attach(B)
  f.render().setText('B draft')
  f.reply = async () => ({
    reply: 'A2',
    model: { id: 'A2', name: 'version2.stl' },
  })
  f.render().retry(1)
  const r = f.render().regenerate
  assert.ok(r)
  await f.render().send(undefined, r.original.content, r)
  assert.equal(f.render().messages.at(-1).model.id, 'A2')
  assert.equal(f.render().text, 'B draft')
  assert.equal(f.render().model?.id, 'B')
  assert.equal(f.render().store.current([A, B]).model?.id, 'B')
})
test('missing attachment on reload blocks send until a replacement is explicitly chosen', async () => {
  const f = await boot()
  f.list([{ id: 'gone', name: 'gone.stl' }, A, B])
  f.render().attach({ id: 'gone', name: 'gone.stl' })
  await f.send('size?')
  f.list([A, B])
  assert.ok(f.remount().unresolved)
  await new Promise((r) => setImmediate(r))
  await f.send('again?')
  assert.equal(f.apiLog.length, 1)
  f.render().attach(B)
  await f.send('again?')
  assert.equal(f.apiLog.length, 2)
  assert.equal(f.apiLog.at(-1).body.modelId, 'B')
})
test('changing users after a deferred response invalidates callbacks and clears drafts', async () => {
  const f = await boot()
  await f.send('first account')
  f.render().attach(A)
  let release
  f.reply = () =>
    new Promise((r) => {
      release = r
    })
  const pending = f.send('delayed answer')
  const first = f.render().store
  const next = f.changeUser('b'.repeat(32))
  assert.equal(next.messages.length, 0)
  assert.equal(next.file, null)
  assert.equal(next.model, null)
  assert.equal(next.text, '')
  release({ reply: 'old answer' })
  await pending
  assert.equal(first.list().length, 0)
  assert.equal(f.changeUser('a'.repeat(32)).messages.length, 0)
})
test('invalid local file never reaches upload; valid row needs selection before sending', async () => {
  const f = await boot()
  f.render().stageFiles([new File(['x'], 'file.txt'), file()])
  await f.render().batch.run()
  assert.equal(f.render().batch.items[0].status, 'invalid')
  assert.equal(f.apiLog.length, 1)
  await f.send('print')
  assert.equal(f.apiLog.length, 1)
})
test('explicit recovery retrieves one draft, preserves the intervening draft and does not upload', async () => {
  const f = await boot()
  f.render().stage(file('abc'))
  f.render().setText('first')
  f.render().newChat()
  const first = f.render().parked[0]
  assert.ok(first)
  f.render().stage(file('def'))
  f.render().setText('second')
  f.render().recoverDraft(first.key)
  assert.equal(await f.render().file.text(), 'abc')
  assert.equal(f.render().text, 'first')
  assert.equal(f.render().parked.length, 1)
  assert.notEqual(f.render().parked[0].key, first.key)
  f.render().recoverDraft(f.render().parked[0].key)
  assert.equal(await f.render().file.text(), 'def')
  assert.equal(f.render().text, 'second')
  assert.equal(f.apiLog.length, 0)
  assert.equal(f.remount().parked.length, 0)
})
test('private handoff remains private on chat reload', async () => {
  const f = await boot({ model: A, draft: { private: true } })
  await f.send('check')
  const original = f.render().messages.at(-1)
  f.render().apply(original)
  assert.equal(f.dest.draft.private, true)
  const restored = f.remount().messages.at(-1)
  f.render().apply(restored)
  assert.equal(f.dest.draft.private, true)
})
test('a branch from a private conversation retains its visibility; an unrelated chat does not', async () => {
  const f = await boot({ model: A, private: true })
  await f.send('analyse')
  const old = f.render().current
  f.render().fork()
  const branch = f.render().current
  assert.notEqual(old, branch)
  f.render().apply(f.render().messages.at(-1))
  assert.equal(f.dest.draft.private, true)
  f.render().newChat()
  f.render().attach(B)
  await f.send('B')
  f.render().apply(f.render().messages.at(-1))
  assert.notEqual(f.dest.draft.private, true)
  f.remount()
  f.render().choose(old)
  f.render().apply(f.render().messages.at(-1))
  assert.equal(f.dest.draft.private, true)
})

test('reply focuses only an idle desktop composer, never a dialog or touch device', async () => {
  const f = await boot()
  const ref = f.render().composer
  const calls = []
  ref.current = { focus: (opts) => calls.push(opts) }
  await f.send('desktop')
  f.render()
  assert.equal(calls.length, 1)
  assert.equal(calls[0].preventScroll, true)
  f.document.activeElement = { role: 'button' }
  await f.send('another element has focus')
  f.render()
  assert.equal(calls.length, 1)
  f.document.activeElement = f.document.body
  f.touch = true
  await f.send('touch')
  f.render()
  assert.equal(calls.length, 1)
})
test('upload validation uses the actual attachment picker extension filter', async () => {
  const f = await boot()
  f.render().stageFiles(['A.STL', 'B.3Mf', 'C.obj', 'D.stl.zip'].map((name) => new File(['x'], name)))
  assert.equal(
    f
      .render()
      .batch.items.map((i) => i.status)
      .join(','),
    'queued,queued,queued,invalid',
  )
  assert.equal(f.apiLog.length, 0)
})

const ownerCLI = {
  role: 'admin',
  capabilities: {
    providers: ['local', 'codex'],
    codexMode: 'cli',
    defaultProvider: 'codex',
  },
}
const settle = () => new Promise((done) => setImmediate(done))
test('visiting a blank submission preserves the previous owner conversation and provider on return', async () => {
  for (const device of [h3c, { ...h3c, nozzles: [0.2] }]) {
    const draft = { title: '', durationMin: '', ...transferPreferences({}) }
    const settings = settingsFrom(undefined, device)
    const memory = submissionMemory(null, settings, draft, settingsFrom({}, device))
    const f = await boot(memory, ownerCLI)
    assert.equal(f.render().provider, 'codex')
    f.reply = async () => ({ provider: 'codex', codexMode: 'cli', reply: 'retained answer' })
    await f.send('continue this conversation')
    f.remount(memory)
    await settle()
    assert.equal(f.render().provider, 'codex')
    assert.equal(f.render().messages.at(-1).content, 'retained answer')
    assert.equal(f.apiLog.length, 1)
    const privateDraft = submissionMemory(
      null,
      settings,
      { ...draft, private: true },
      settingsFrom({}, device),
    )
    f.remount({ ...privateDraft, fromSubmit: true, chatDraft: { text: 'check this' } })
    await settle()
    assert.equal(f.render().provider, 'local')
    assert.equal(f.render().messages.length, 0)
    assert.equal(f.apiLog.length, 1)
  }
})
test('only an advertised owner CLI defaults to Codex; members and API remain local', async () => {
  for (const svc of [
    {
      role: 'member',
      capabilities: {
        providers: ['local', 'codex'],
        codexMode: 'api',
        defaultProvider: 'local',
      },
    },
    {
      role: 'admin',
      capabilities: {
        providers: ['local', 'codex'],
        codexMode: 'api',
        defaultProvider: 'local',
      },
    },
    {
      role: 'admin',
      capabilities: {
        providers: ['local'],
        codexMode: null,
        defaultProvider: 'local',
      },
    },
  ]) {
    const f = await boot({}, svc)
    assert.equal(f.render().provider, 'local')
    await f.send('check dimensions')
    assert.equal(f.apiLog.at(-1).body.provider, 'local')
  }
  const f = await boot({}, ownerCLI)
  f.reply = async () => ({ reply: 'ok', provider: 'codex', codexMode: 'cli' })
  assert.equal(f.render().provider, 'codex')
  await f.send('check dimensions')
  assert.equal(f.apiLog.at(-1).body.provider, 'codex')
  assert.equal(f.render().messages.at(-1).codexMode, 'cli')
  f.remount()
  await settle()
  assert.equal(f.render().messages.at(-1).codexMode, 'cli')
})
test('owner explicitly selects local; reopening and editing that local thread stay local', async () => {
  const f = await boot({}, ownerCLI)
  f.render().setProvider('local')
  await f.send('local text')
  const id = f.render().current
  assert.equal(f.apiLog.at(-1).body.provider, 'local')
  assert.equal(f.render().provider, 'local')
  f.remount()
  await settle()
  assert.equal(f.render().provider, 'local')
  f.render().newChat()
  f.render().choose(id)
  assert.equal(f.render().provider, 'local')
  f.render().setProvider('codex')
  f.render().edit(f.render().messages[0])
  assert.equal(f.render().provider, 'local')
  assert.equal(f.render().text, 'local text')
})
test('a private model question with an automatic provider starts locally, even for the bound owner', async () => {
  for (const input of [{ private: true }, { draft: { private: true } }]) {
    const f = await boot({ ...input, model: A, chatDraft: { provider: 'default', text: 'check' } }, ownerCLI)
    assert.equal(f.render().provider, 'local')
    assert.equal(f.render().voice.blocked, true)
    await f.send('check')
    assert.equal(f.apiLog.at(-1).body.provider, 'local')
  }
  const regular = await boot({ model: A, chatDraft: { provider: 'default', text: 'check' } }, ownerCLI)
  assert.equal(regular.render().provider, 'codex')
})

test('opening a submission draft keeps local even for an owner with CLI', async () => {
  const f = await boot(
    {
      model: A,
      fromSubmit: true,
      draft: { private: true },
      chatDraft: { text: 'draft text' },
    },
    ownerCLI,
  )
  assert.equal(f.render().provider, 'local')
  await f.send('draft text')
  assert.equal(f.apiLog.at(-1).body.provider, 'local')
})
test('local fallback marks both turns local and never re-exports them in Codex history', async () => {
  const f = await boot({}, ownerCLI)
  f.render().setProvider('codex')
  const reason = '隐私统计仅在本机处理，未发送给外部模型。'
  f.reply = async () => ({
    provider: 'local',
    localReason: reason,
    reply: 'local answer',
  })
  await f.send('local only question')
  assert.equal(f.apiLog.at(-1).body.provider, 'codex')
  const verify = () => {
    const [q, a] = f.render().messages
    assert.equal(q.provider, 'local')
    assert.equal(a.provider, 'local')
    assert.equal(a.localReason, reason)
    assert.equal(a.codexMode, undefined)
  }
  verify()
  f.reply = async () => ({
    provider: 'codex',
    codexMode: 'cli',
    reply: 'CLI answer',
  })
  f.render().setProvider('codex')
  await f.send('first ordinary question')
  assert.equal(f.apiLog.at(-1).body.history.length, 0)
  f.remount()
  await settle()
  verify()
  f.render().setProvider('codex')
  await f.send('second ordinary question')
  assert.equal(
    f.apiLog
      .at(-1)
      .body.history.map((m) => m.content)
      .join('|'),
    'first ordinary question|CLI answer',
  )
})

test('legacy Codex mode and API messages do not enter an owner CLI request', async () => {
  const f = await boot({}, ownerCLI)
  const id = f.render().store.save({
    model: A,
    messages: [
      {
        role: 'user',
        provider: 'codex',
        model: A,
        content: 'unknown question',
      },
      {
        role: 'assistant',
        provider: 'codex',
        sourceModel: A,
        content: 'unknown reply',
      },
      {
        role: 'user',
        provider: 'codex',
        model: A,
        codexMode: 'api',
        content: 'API question',
      },
      {
        role: 'assistant',
        provider: 'codex',
        sourceModel: A,
        codexMode: 'api',
        content: 'API reply',
        settings: { scale: 240 },
      },
      {
        role: 'user',
        provider: 'codex',
        model: A,
        codexMode: 'cli',
        content: 'CLI question',
      },
      {
        role: 'assistant',
        provider: 'codex',
        sourceModel: A,
        codexMode: 'cli',
        content: 'CLI reply',
      },
    ],
  })
  f.render().choose(id)
  f.render().setProvider('codex')
  await f.send('new CLI task')
  const body = f.apiLog.at(-1).body
  assert.equal(body.provider, 'codex')
  assert.equal(body.history.map((m) => m.content).join('|'), 'CLI question|CLI reply')
  assert.equal(body.settings.scale, undefined)
})

test('a new thread respects explicit local opt-out; recover a local draft after switching to Codex', async () => {
  const f = await boot({}, ownerCLI)
  f.render().setProvider('local')
  f.render().setText('local draft')
  f.render().newChat()
  assert.equal(f.render().provider, 'local')
  const key = f.render().parked[0].key
  f.render().setProvider('codex')
  f.render().recoverDraft(key)
  assert.equal(f.render().provider, 'local')
  assert.equal(f.render().text, 'local draft')
  await f.send('local draft')
  assert.equal(f.apiLog.at(-1).body.provider, 'local')
})

test('the recorded model operation is the actual response label after reload', async () => {
  const f = await boot({}, ownerCLI)
  f.reply = async () => ({
    reply: '已生成',
    provider: 'codex',
    codexMode: 'cli',
    model: B,
    modelOperation: 'box',
  })
  await f.send('make a box')
  assert.equal(f.render().messages.at(-1).modelOperation, 'box')
  assert.equal(f.remount().messages.at(-1).modelOperation, 'box')
})

// v0.6. The dialog's click handler clears state and forwards the original model
// and channel plus the explicitly confirmed question.
function confirmRevision(f, index, text) {
  const count = f.apiLog.length
  if (text === undefined) f.render().retry(index + 1)
  else assert.equal(f.render().revise(index, text), true)
  assert.equal(f.apiLog.length, count)
  const ui = f.render(),
    r = ui.regenerate
  assert.ok(r)
  ui.setRegenerate(null)
  return ui.send(undefined, r.revision ?? r.original.content, r)
}
const contents = (f) => Array.from(f.render().messages, (x) => x.content)
const reload = async (f) => {
  f.remount()
  await settle()
  return f.render()
}
test('inline edit persists siblings, original continuation, submission privacy and active selection after reloading', async () => {
  const f = await boot({ model: A, private: true })
  await f.send('initial')
  await f.send('tail')
  await confirmRevision(f, 0, 'new')
  assert.deepEqual(contents(f), ['new', 'ok'])
  assert.equal(f.apiLog.at(-1).body.history.length, 0)
  const ui = await reload(f)
  assert.equal(ui.context.private, true)
  const version = ui.versionAt(0)
  assert.equal(version.index, 2)
  const { current, preview } = version.inspect(version.paths[0])
  assert.equal(current[0].model.id, A.id)
  assert.equal(preview[0].model.id, A.id)
  assert.deepEqual(
    Array.from(preview, (turn) => turn.content),
    ['initial', 'ok', 'tail', 'ok'],
  )
  assert.deepEqual(
    Array.from(version.inspect(null).preview, (turn) => turn.content),
    ['new', 'ok'],
  )
  assert.equal(version.inspect({ messages: [] }), null)
  assert.deepEqual(contents(f), ['new', 'ok'])
  ui.versionAt(0).prev()
  assert.deepEqual(contents(f), ['initial', 'ok', 'tail', 'ok'])
  assert.equal(f.render().versionAt(0).index, 1)
  await reload(f)
  f.render().versionAt(0).next()
  assert.deepEqual(contents(f), ['new', 'ok'])
  assert.equal(f.render().context.private, true)
})
test('same-question answer editions live on reply, not question, with no crossed settings or subsequent history', async () => {
  const f = await boot({ model: A })
  let n = 0
  f.reply = async (body) => ({
    reply: 'reply' + ++n,
    provider: body.provider,
    settings: { scale: n * 100 },
  })
  await f.send('old')
  await f.send('later')
  await confirmRevision(f, 0)
  assert.equal(f.apiLog.at(-1).body.settings.scale, undefined)
  assert.equal(f.render().versionAt(0), null)
  assert.equal(f.render().versionAt(1).index, 2)
  await reload(f)
  f.render().versionAt(1).prev()
  assert.equal(f.render().messages[1].settings.scale, 100)
  await f.send('past')
  assert.equal(f.apiLog.at(-1).body.settings.scale, 200)
  assert.ok(!JSON.stringify(f.apiLog.at(-1).body.history).includes('reply3'))
  f.render().versionAt(1).next()
  await f.send('now')
  assert.equal(f.apiLog.at(-1).body.settings.scale, 300)
  assert.ok(!JSON.stringify(f.apiLog.at(-1).body.history).includes('past'))
})
test('nested edits select the right ancestor and exact child, retaining every sibling after restore', async () => {
  const f = await boot()
  await f.send('root')
  await f.send('leaf')
  await confirmRevision(f, 2, 'other leaf')
  await confirmRevision(f, 0, 'other root')
  await f.send('side')
  await confirmRevision(f, 2, 'other side')
  await reload(f)
  const ui = f.render()
  assert.equal(ui.versionAt(0).count, 2)
  assert.equal(ui.versionAt(2).count, 2)
  ui.versionAt(0).prev()
  assert.deepEqual(contents(f), ['root', 'ok', 'other leaf', 'ok'])
  f.render().versionAt(2).prev()
  assert.equal(contents(f)[2], 'leaf')
  f.render().versionAt(0).next()
  assert.deepEqual(contents(f), ['other root', 'ok', 'other side', 'ok'])
  f.render().versionAt(2).prev()
  assert.equal(contents(f)[2], 'side')
})
test('abort ignores even a successfully resolved stale edit. Existing draft and version are unchanged', async () => {
  const f = await boot()
  await f.send('initial')
  await confirmRevision(f, 0, 'first edit')
  f.render().setText('work in progress')
  let finish
  f.reply = () =>
    new Promise((done) => {
      finish = done
    })
  const current = confirmRevision(f, 0, 'must not be saved')
  assert.equal(f.render().versionAt(0).disabled, true)
  f.render().versionAt(0).prev()
  assert.equal(f.render().committed[0].content, 'first edit')
  f.render().stop()
  finish({ reply: 'late success', model: B })
  await current
  assert.equal(f.render().text, 'work in progress')
  assert.equal(f.render().busy, '')
  assert.equal(f.render().model, null)
  assert.equal(f.render().versionAt(0).count, 2)
  await reload(f)
  assert.equal(f.render().committed[0].content, 'first edit')
  assert.equal(f.render().versionAt(0).count, 2)
})
test('branch ownership cannot cross accounts and temporary edits never persist', async () => {
  const f = await boot()
  await f.send('first')
  await confirmRevision(f, 0, 'second')
  const old = f.render().current
  f.render().newChat(true)
  await f.send('temp')
  await confirmRevision(f, 0, 'temp2')
  assert.equal(f.render().versionAt(0).count, 2)
  assert.equal(f.render().store.list().length, 1)
  f.changeUser('b'.repeat(32))
  await settle()
  assert.equal(f.render().store.get(old), null)
  assert.equal(f.render().versionAt(0), null)
  assert.equal(f.render().messages.length, 0)
  await f.send('new member')
  assert.equal(f.apiLog.at(-1).body.history.length, 0)
})
test('all nine bounded alternatives addressable, even after reloading on each step', async () => {
  const f = await boot()
  await f.send('0')
  for (let i = 1; i <= 11; i++) await confirmRevision(f, 0, String(i))
  for (let i = 11; i >= 3; i--) {
    const ui = await reload(f)
    assert.equal(ui.versionAt(0).count, 9)
    assert.equal(ui.versionAt(0).index, i - 2)
    assert.equal(contents(f)[0], String(i))
    if (i > 3) ui.versionAt(0).prev()
  }
})
test('long thread final turn still has its sibling after trimming the first turn and remounting', async () => {
  const f = await boot()
  for (let i = 0; i < 41; i++) await f.send('turn ' + i)
  await confirmRevision(f, 80, 'new last turn')
  const ui = await reload(f)
  assert.equal(ui.messages.length, 80)
  assert.equal(ui.messages.at(-2).content, 'new last turn')
  assert.equal(ui.versionAt(78)?.count, 2)
  ui.versionAt(78).prev()
  assert.equal(f.render().messages.at(-2).content, 'turn 40')
})
test('missing old file cannot be edited with the active unrelated attachment', async () => {
  const f = await boot({ model: { id: 'gone', name: 'removed.stl' } })
  await f.send('old')
  f.render().attach(A)
  await f.send('new')
  f.list([A, B])
  await reload(f)
  assert.equal(f.render().revise(0, 'rerun'), false)
  assert.equal(f.render().regenerate, null)
  assert.equal(f.apiLog.length, 2)
})
test('temporary revision with pending upload cannot run before clearing upload', async () => {
  const f = await boot()
  f.render().newChat(true)
  await f.send('temp')
  f.render().stage(file())
  assert.equal(f.render().revise(0, 'rerun'), false)
  assert.equal(f.render().regenerate, null)
  assert.equal(f.apiLog.length, 1)
})
test('private branch carrying settings cannot enter online history after switching to codex', async () => {
  const f = await boot({ model: A, private: true }, ownerCLI)
  f.render().setProvider('local')
  f.reply = async () => ({
    reply: 'sensitive',
    provider: 'local',
    settings: { scale: 300 },
  })
  await f.send('old')
  await confirmRevision(f, 0, 'secret')
  await reload(f)
  f.render().setProvider('codex')
  f.render().versionAt(0).prev()
  await f.send('online')
  const { history, settings, provider } = f.apiLog.at(-1).body
  assert.equal(provider, 'codex')
  assert.equal(history.length, 0)
  assert.deepEqual(Object.keys(settings), [])
})
test('switching to a shorter alternative does not change a pending unsent attachment', async () => {
  const f = await boot({ model: A })
  await f.send('first')
  await confirmRevision(f, 0, 'replacement')
  f.render().attach(B)
  f.render().setText('pending B')
  f.render().versionAt(0).prev()
  assert.equal(f.render().text, 'pending B')
  assert.equal(f.render().model.id, 'B')
  await f.send('pending B')
  const { history, modelId, settings } = f.apiLog.at(-1).body
  assert.equal(modelId, 'B')
  assert.equal(history.length, 0)
  assert.equal(Object.keys(settings).length, 0)
})
test('failed revision retains original history and draft, makes no alternative, and confirms before retry', async () => {
  const f = await boot()
  await f.send('first')
  f.render().setText('draft elsewhere')
  f.reply = async () => {
    throw new Error('no result')
  }
  await confirmRevision(f, 0, 'changed')
  assert.equal(f.render().text, 'draft elsewhere')
  assert.equal(f.render().versionAt(0), null)
  assert.equal(f.render().error.includes('no result'), true)
  assert.equal(f.apiLog.length, 2)
  assert.deepEqual(contents(f), ['first', 'ok'])
  await reload(f)
  assert.deepEqual(contents(f), ['first', 'ok'])
})
test('retiring an account before a delayed branch completes cannot save the branch to either account', async () => {
  const f = await boot()
  await f.send('private')
  let finish
  f.reply = () =>
    new Promise((done) => {
      finish = done
    })
  let signal
  const pendingReply = f.reply
  f.reply = (body, ctrl) => {
    signal = ctrl
    return pendingReply(body, ctrl)
  }
  const pending = confirmRevision(f, 0, 'private 2')
  const store = f.render().store
  const next = f.changeUser('f'.repeat(32))
  assert.equal(signal.aborted, true)
  finish({ reply: 'stale', settings: { scale: 50 } })
  await pending
  assert.equal(store.list().length, 0)
  assert.equal(next.store.list().length, 0)
  assert.equal(f.render().versionAt(0), null)
  assert.equal(f.render().messages.length, 0)
})
test('selecting a sibling with missing model does not re-use parameters from an unrelated model', async () => {
  const f = await boot({ model: A })
  f.reply = async () => ({
    reply: 'first',
    model: { id: 'gone', name: 'gone.stl' },
    settings: { scale: 321 },
  })
  await f.send('first')
  f.render().attach(B)
  f.reply = async () => ({ reply: 'second', model: B })
  await confirmRevision(f, 0, 'replacement')
  f.list([A, B])
  await reload(f)
  f.render().versionAt(0).prev()
  assert.equal(f.render().messages[1].missingModel, true)
  assert.equal(f.render().messages[1].sourceModel.id, 'A')
  assert.equal(f.render().messages[1].model, undefined)
  f.render().attach(B)
  await f.send('fresh')
  assert.equal(f.apiLog.at(-1).body.settings.scale, undefined)
})
test('penultimate edit in a 41-round conversation keeps the original longer path on remount', async () => {
  const f = await boot()
  for (let i = 0; i < 41; i++) await f.send('turn ' + i)
  await confirmRevision(f, 78, 'edited penultimate')
  const ui = await reload(f)
  assert.ok(ui.messages.length <= 80)
  assert.equal(ui.messages.at(-2).content, 'edited penultimate')
  const step = ui.versionAt(ui.messages.length - 2)
  assert.equal(step?.count, 2)
  step.prev()
  assert.equal(f.render().messages.at(-4).content, 'turn 39')
  assert.equal(f.render().messages.at(-2).content, 'turn 40')
  await reload(f)
  const active = f.render()
  active.versionAt(active.messages.length - 4).next()
  assert.equal(f.render().messages.at(-2).content, 'edited penultimate')
})
test('active search hit uses visible turn after the 80-message storage window rolls', async () => {
  const f = await boot()
  for (let i = 0; i < 41; i++) await f.send('turn #' + i + '!')
  let match
  f.pane = { scrollTop: 0, focus: noop, getBoundingClientRect: () => ({ top: 0 }) }
  f.log = {
    querySelector: (selector) => {
      match = selector
      return { getBoundingClientRect: () => ({ top: 420 }) }
    },
  }
  f.frame = (cb) => cb()
  const locate = (expected) => {
    const ui = f.render()
    const [hit] = ui.store.list('turn #40!')
    ui.choose(hit.id, hit.hitKey)
    assert.equal(match, '[data-turn="' + expected + '"]')
  }
  locate(80)
  await reload(f)
  locate(78)
})
test('confirmation presents only the preserved prefix and pending revision, cancellation restores full path', async () => {
  const f = await boot()
  await f.send('first')
  await f.send('second')
  await f.send('third')
  let finish
  f.reply = () =>
    new Promise((done) => {
      finish = done
    })
  const active = confirmRevision(f, 2, 'revised')
  const pending = f.render()
  assert.deepEqual(contents(f), ['first', 'ok'])
  assert.equal(pending.pending.key, 2)
  assert.equal(pending.pending.content, 'revised')
  assert.equal(pending.store.current().messages.length, 6)
  pending.stop()
  finish({ reply: 'stale' })
  await active
  assert.deepEqual(contents(f), ['first', 'ok', 'second', 'ok', 'third', 'ok'])
  assert.equal(f.render().pending, null)
  assert.equal(f.render().versionAt(2), null)
})
test('failed edit restores its original local channel and model only after confirming draft replacement', async () => {
  const f = await boot({ model: A }, ownerCLI)
  f.render().setProvider('local')
  await f.send('first')
  f.render().setProvider('codex')
  f.render().attach(B)
  f.render().setText('separate draft')
  f.reply = async () => {
    throw new Error('simulated unavailable')
  }
  await confirmRevision(f, 0, 'recoverable')
  const ui = f.render()
  assert.equal(ui.failedEdit.content, 'recoverable')
  ui.edit(ui.failedEdit)
  assert.equal(f.render().text, 'separate draft')
  assert.equal(f.render().model.id, 'B')
  f.render().applyEdit(f.render().replace)
  assert.equal(f.render().provider, 'local')
  assert.equal(f.render().text, 'recoverable')
  assert.equal(f.render().model.id, 'A')
  assert.equal(f.render().failedEdit, null)
  assert.equal(f.apiLog.length, 2)
  assert.equal(f.render().store.current().messages[0].content, 'first')
})
test('first user revised title follows versions without overwriting a manually assigned project name', async () => {
  const f = await boot()
  await f.send('original')
  await confirmRevision(f, 0, 'updated')
  assert.equal(f.render().title, 'updated')
  await reload(f)
  f.render().versionAt(0).prev()
  assert.equal(f.render().title, 'original')
  assert.equal(f.render().store.rename(f.render().current, 'manual', 'project'), true)
  f.render().syncHistory()
  f.render().versionAt(0).next()
  assert.equal(f.render().title, 'manual')
  assert.equal(f.render().store.current().project, 'project')
  await confirmRevision(f, 0, 'yet another')
  assert.equal(f.render().title, 'manual')
})

// Exercise both ends with live, in-memory Fastify streams. No socket or CLI.
const { setup, mockCli } = Function(
  'Fastify',
  'DatabaseSync',
  'register',
  functions(source('../tests/agent.test.mjs'), ['setup', 'mockCli']) + ';return {setup,mockCli}',
)(require('fastify'), require('node:sqlite').DatabaseSync, register)
const editPrompt = '把这个模型缩放到 150%'
const stages = ['planning', 'validating', 'modeling', 'saving']
async function integrated(t, options = {}) {
  const cli = mockCli()
  const render = cli.agentCli.codexExec
  cli.agentCli.codexExec = async (...args) => ({ ...(await render(...args)), kind: 'edit', scale: 1.5 })
  const { app, ctx, rendered } = await setup(t, cli)
  const f = await boot(
    { model: { id: 'm1', name: 'demo.obj' } },
    { role: 'admin', capabilities: (await app.inject('/api/chat')).json() },
  )
  const seen = [],
    posts = []
  const request = runInNewContext(clean(source('api.mjs')) + ';api', {
    URL,
    location: { origin: 'https://qa.invalid' },
    Headers,
    FormData,
    AbortSignal,
    TextDecoder,
    async fetch(path, opt) {
      posts.push([path, opt.method, opt.headers.get('Accept')])
      if (path !== '/api/chat') throw Error('unexpected route')
      const res = await app.inject({
        method: opt.method,
        url: path,
        headers: Object.fromEntries(opt.headers),
        payload: opt.body,
        payloadAsStream: true,
        signal: opt.signal,
      })
      async function* bytes() {
        for await (const chunk of res.stream()) {
          const data = options.change ? options.change(chunk) : chunk
          for (const b of data) yield Uint8Array.of(b)
        }
      }
      return new Response(bytes(), { headers: res.headers, status: res.statusCode })
    },
  })
  f.transport = (url, opt) =>
    request(url, {
      ...opt,
      onStage(stage) {
        opt.onStage(stage)
        const ui = f.render()
        seen.push([stage, ui.progressLabel, ui.busy, ui.messages.length])
        options.onStage?.(stage, ui)
      },
    })
  return { f, cli, ctx, rendered, seen, posts }
}
function finished(f, posts) {
  assert.deepEqual(posts, [['/api/chat', 'POST', 'application/x-ndjson']])
  const ui = f.render()
  assert.equal(ui.progressLabel, '')
  assert.equal(ui.busy, '')
  assert.equal(ui.pending, null)
  assert.doesNotMatch(JSON.stringify([ui.messages, ui.error]), /private-|PRINTROOM_/)
  return ui
}
test(
  'live server stages unlock generation and reach the matching conversation labels before success',
  { timeout: 5000 },
  async (t) => {
    const gate = Promise.withResolvers()
    const { f, cli, rendered, seen, posts } = await integrated(t, {
      onStage(stage) {
        if (stage === 'planning') gate.resolve()
      },
    })
    const original = cli.agentCli.codexExec
    cli.agentCli.codexExec = async (...args) => {
      await gate.promise
      return original(...args)
    }
    await f.send(editPrompt)
    const ui = finished(f, posts)
    assert.equal(ui.error, '')
    const labels = ['等待 本机 Codex 响应', '正在校验生成方案', '正在生成模型', '正在保存模型']
    assert.deepEqual(
      seen,
      stages.map((stage, i) => [stage, labels[i], 'send', 0]),
    )
    assert.equal(rendered.length, 1)
    assert.equal(ui.messages.length, 2)
    assert.equal(ui.messages[1].model.id, 'm2')
    assert.equal(ui.messages[1].codexMode, 'cli')
  },
)
test('invalid CLI output after planning returns sanitized terminal error and restores text', async (t) => {
  const { f, cli, rendered, seen, posts } = await integrated(t)
  cli.agentCli.codexExec = async () => ({ reply: 'private-unvalidated' })
  await f.send(editPrompt)
  const ui = finished(f, posts)
  assert.deepEqual(
    seen.map((x) => x[0]),
    stages.slice(0, 2),
  )
  assert.equal(rendered.length, 0)
  assert.ok(ui.error)
  assert.doesNotMatch(ui.error, /未收到完整回复/)
  assert.equal(ui.text, editPrompt)
  assert.equal(ui.messages.length, 0)
})
test('local queue answer stays local and never invokes owner CLI', async (t) => {
  const { f, cli, seen, posts } = await integrated(t)
  await f.send('排队多久？')
  const ui = finished(f, posts)
  assert.equal(ui.error, '')
  assert.equal(cli.calls.length, 0)
  assert.deepEqual(seen, [])
  assert.equal(ui.messages.at(-1).provider, 'local')
})
for (const issue of ['truncated', 'duplicate', 'bad-utf8']) {
  test('model already saved but ' + issue + ' reply cannot replay POST or create history', async (t) => {
    let bad = false,
      saves = 0
    const { f, cli, ctx, seen, posts } = await integrated(t, {
      change(chunk) {
        const mark = chunk.indexOf('{"type":"result"')
        if (mark < 0) return chunk
        bad = true
        if (issue === 'truncated') return chunk.subarray(0, mark + 16)
        if (issue === 'duplicate') return Buffer.concat([chunk, chunk.subarray(mark)])
        return Buffer.concat([chunk.subarray(0, mark + 16), Buffer.from([0xff]), chunk.subarray(mark + 16)])
      },
    })
    const save = ctx.saveModel
    ctx.saveModel = async (...args) => {
      saves++
      return save(...args)
    }
    await f.send(editPrompt)
    const ui = finished(f, posts)
    assert.equal(bad, true)
    assert.equal(saves, 1)
    assert.deepEqual(
      seen.map((x) => x[0]),
      stages,
    )
    assert.equal(cli.calls.length, 1)
    assert.match(ui.error, /未收到完整回复/)
    assert.equal(ui.text, editPrompt)
    assert.equal(ui.messages.length, 0)
    f.remount()
    await settle()
    assert.equal(f.render().messages.length, 0)
  })
}
test('stop waiting during server planning rejects any late reply', async (t) => {
  const { f, seen, posts } = await integrated(t, {
    onStage(stage, ui) {
      if (stage === 'planning') ui.stop()
    },
  })
  await f.send(editPrompt)
  const ui = finished(f, posts)
  assert.equal(seen[0][0], 'planning')
  assert.equal(ui.messages.length, 0)
  assert.match(ui.notice, /已停止等待/)
  assert.equal(ui.error, '')
  assert.equal(ui.text, editPrompt)
})
test('stale owner capabilities cannot run owner CLI for member, JSON denial restores draft', async (t) => {
  const { f, cli, seen, posts } = await integrated(t)
  cli.actor.role = 'member'
  await f.send(editPrompt)
  const ui = finished(f, posts)
  assert.deepEqual(seen, [])
  assert.equal(cli.calls.length, 0)
  assert.equal(ui.messages.length, 0)
  assert.ok(ui.error)
  assert.doesNotMatch(ui.error, /未收到完整回复/)
  assert.equal(ui.text, editPrompt)
})

// v0.7 direct UI state checks. Same isolated fixture and original source extraction.
test('only approved deltas can populate a transient text view, never completed history or export', async () => {
  const f = await boot()
  let channel, complete
  f.transport = (url, options) =>
    new Promise((resolve) => {
      channel = options
      complete = resolve
    })
  const sent = f.send('hello')
  channel.onStage('planning')
  const pending = f.render().pending
  const snapshots = []
  const unsubscribe = pending.subscribe(() => snapshots.push(pending.getText()))
  channel.onDelta('模型')
  channel.onDelta('已生成')
  unsubscribe()
  assert.deepEqual(snapshots, ['模型', '模型已生成'])
  assert.equal(f.render().progressLabel, '正在生成回复')
  assert.equal(f.render().messages.length, 0)
  assert.equal(f.render().store.list().length, 0)
  assert.equal(f.sessionStorage.length, 0)
  channel.onStage('validating')
  assert.equal(f.render().progressLabel, '正在校验生成方案')
  complete({ provider: 'local', reply: '已校验，仅限预览' })
  await sent
  assert.equal(pending.getText(), '')
  assert.equal(f.render().pending, null)
  assert.equal(f.render().messages[1].content, '已校验，仅限预览')
  assert.equal(f.render().messages[0].getText, undefined)
  assert.equal(JSON.stringify(f.render().store.current()).includes('已生成'), false)
  channel.onDelta('late token')
  assert.equal(pending.getText(), '')
})

test('cancellation discards simulated output and restores the question even if the transport resolves', async () => {
  const f = await boot()
  let channel, complete
  f.transport = (url, options) =>
    new Promise((resolve) => {
      channel = options
      complete = resolve
    })
  const sent = f.send('应该恢复的提问')
  channel.onStage('planning')
  channel.onDelta('部分内容')
  const pending = f.render().pending
  assert.equal(pending.getText(), '部分内容')
  f.render().stop()
  assert.equal(pending.getText(), '')
  channel.onDelta('ignored')
  complete({ provider: 'local', reply: 'ignored' })
  await sent
  assert.equal(pending.getText(), '')
  assert.equal(f.render().pending, null)
  assert.equal(f.render().messages.length, 0)
  assert.equal(f.render().store.list().length, 0)
  assert.equal(f.render().text, '应该恢复的提问')
})

test('adopting revised result replaces persisted attachment only on explicit selection, not the draft text', async () => {
  const f = await boot({ model: A, settings: { scale: 200 }, private: true, delivery: 'shipping' })
  f.reply = async () => ({ provider: 'local', model: A, reply: 'A', settings: { scale: 225 } })
  await f.send('a')
  f.render().setText('尚未发送')
  f.reply = async () => ({ provider: 'local', model: B, reply: 'B', settings: { scale: 100 } })
  await confirmRevision(f, 0, 'b')
  assert.equal(f.render().model.id, 'A')
  assert.equal(f.render().store.current([A, B]).model.id, 'A')
  f.render().useSource({ id: 'unknown' })
  assert.equal(f.render().model.id, 'A')
  f.render().useSource(B)
  assert.equal(f.render().model.id, 'B')
  assert.equal(f.render().text, '尚未发送')
  assert.equal(JSON.stringify(f.render().store.current([A, B])).includes('尚未发送'), false)
  assert.equal(f.render().store.current([A, B]).model.id, 'B')
  await f.send('按这个模型试打')
  assert.equal(f.apiLog.at(-1).body.modelId, 'B')
  assert.equal(f.apiLog.at(-1).body.settings.scale, 100)
  f.render().openDraft(f.render().messages.at(-1))
  assert.equal(f.dest.draft.private, true)
  assert.equal(f.dest.draft.delivery, 'shipping')
})

test('temporary mode guards unarchive until the user confirms leaving', async () => {
  const f = await boot()
  await f.send('archived')
  const id = f.render().current
  f.render().store.archive(id, true)
  f.render().newChat(true)
  f.render().setText('temporary draft')
  f.render().choose(id)
  assert.ok(f.render().leaving)
  assert.equal(f.render().store.get(id).archived, true)
  assert.equal(f.render().text, 'temporary draft')
  f.render().leaving.proceed()
  assert.equal(f.render().store.get(id).archived, false)
  assert.equal(f.render().current, id)
})

test('Escape only cancels an active send in the chat, outside composition and overlays', () => {
  let listener,
    overlay,
    stopped = 0
  const document = { body: {}, querySelector: () => overlay }
  const register = runInNewContext(functions(conversation, ['useThreadShortcuts']) + '\nuseThreadShortcuts', {
    window: {
      addEventListener: (_, fn) => {
        listener = fn
      },
    },
    document,
    useEffect: (fn) => fn(),
  })
  const chat = { pending: {}, busy: 'send', stop: () => stopped++ }
  const press = (changes = {}) =>
    listener({ key: 'Escape', target: document.body, preventDefault() {}, ...changes })
  register(chat, true)
  press()
  register(chat, false)
  for (const change of [
    { isComposing: true },
    { keyCode: 229 },
    { defaultPrevented: true },
    { repeat: true },
    { target: {} },
    { metaKey: true },
  ])
    press(change)
  overlay = true
  press()
  overlay = false
  chat.busy = 'upload'
  press()
  chat.busy = 'send'
  assert.equal(stopped, 0)
  press()
  assert.equal(stopped, 1)
})
test('slash completion does not erase a path or a pending draft', async () => {
  const f = await boot()
  for (const value of ['/models/sample/file.stl', '/模型 文字要保留']) {
    f.render().setText(value)
    f.render().pick('提示')
    assert.equal(f.render().text, value + '\n提示')
  }
  f.render().setText('/模型')
  f.render().pick('提示')
  assert.equal(f.render().text, '提示')
})
test('ordinary repeated questions keep the same model without reopening a neutral viewer on the blue result', async () => {
  const latest = runInNewContext(functions(conversation, ['latestPreview']) + '\nlatestPreview', {})
  const generated = { role: 'assistant', key: 1, model: B, settings: { materialIds: ['blue'] } }
  const follow = { role: 'assistant', key: 3, sourceModel: B }
  assert.equal(latest([generated]), 1)
  assert.equal(latest([follow]), 3)
  assert.equal(latest([generated, follow]), null)
  assert.equal(latest([generated, { ...follow, settings: { layerHeight: 0.2 } }]), 3)
  assert.equal(latest([generated, { ...follow, sourceModel: A }]), 3)
  assert.equal(
    latest([
      { role: 'assistant', key: 1, modelId: 'B' },
      { role: 'assistant', key: 3, sourceModelId: 'B' },
    ]),
    null,
  )
  assert.equal(latest([generated, { ...follow, missingModel: true }]), null)
})

async function comparisonFixture() {
  const f = await boot({ private: true }, { wide: true })
  await f.send('right history')
  const right = f.render().current
  f.render().newChat()
  await f.send('left history')
  const left = f.render().current
  f.render().compare(right)
  assert.equal(f.render().comparing, right)
  return { f, right, left }
}
const flushComparison = () => new Promise((done) => setImmediate(done))

test('wide chat keeps one visibility listener across renders, topic changes and remounts', async () => {
  const { f, right } = await comparisonFixture()
  const visibility = () => getEventListeners(f.document, 'visibilitychange')
  const [listener] = visibility()
  f.render()
  assert.deepEqual(visibility(), [listener])
  f.render().choose(right)
  assert.equal(f.render().current, right)
  assert.equal(visibility().length, 1)
  assert.notEqual(visibility()[0], listener)
  f.remount()
  assert.equal(visibility().length, 1)
})

test('a listening composer cannot switch or submit the other topic, and has no pending send', async () => {
  const { f, right, left } = await comparisonFixture()
  f.render().voice.setListening(true)
  f.render().side.setText('independent question')
  assert.match(f.render().side.blocked, /听写/)
  f.render().side.send()
  f.render().voice.setListening(false)
  await flushComparison()
  assert.equal(f.render().current, left)
  assert.equal(f.render().comparing, right)
  assert.equal(f.render().side.text, 'independent question')
  assert.equal(f.apiLog.length, 2)
})

test('comparison switches once and uses only the chosen history, route and attachment', async () => {
  const { f, right, left } = await comparisonFixture()
  f.render().stage(file('left bytes'))
  f.render().setProvider('claude')
  f.render().setText('left unsent')
  f.render().side.setText('right follow up')
  f.render().side.send()
  f.render()
  await flushComparison()
  assert.equal(f.render().current, right)
  assert.equal(f.render().context.private, true)
  assert.equal(f.render().comparing, left)
  assert.equal(f.render().side.text, 'left unsent')
  assert.equal(f.render().side.incomingBytes, 10)
  assert.equal(f.render().side.selected, null)
  assert.equal(f.apiLog.length, 3)
  const { history, provider, message, modelId } = f.apiLog.at(-1).body
  assert.equal(history.map((turn) => turn.content).join('|'), 'right history|ok')
  assert.equal(provider, 'local')
  assert.equal(message, 'right follow up')
  assert.equal(modelId, undefined)
  f.render().stage(file())
  f.render().side.send()
  f.render()
  await flushComparison()
  assert.equal(f.apiLog.length, 5)
  assert.equal(f.apiLog.at(-1).body.provider, 'claude')
  assert.equal(f.apiLog.at(-1).body.modelId, 'B')
  assert.equal(f.apiLog.at(-1).body.history.length, 0)
  f.render().choose(right)
  assert.equal(await f.render().file.text(), 'abc')
})

test('comparison identifies the draft separately from its same-name revised model', async () => {
  const f = await boot({ model: A }, { wide: true })
  f.reply = async () => ({ provider: 'local', model: A, reply: 'A' })
  await f.send('first')
  f.reply = async () => ({ provider: 'local', model: B, reply: 'B' })
  await confirmRevision(f, 0, 'revised')
  const old = f.render().current
  f.render().newChat()
  f.reply = async () => ({ provider: 'local', reply: 'ok' })
  await f.send('separate')
  f.render().compare(old)
  const { side } = f.render()
  assert.equal(side.selected.name, B.name)
  assert.equal(side.selected.tag, '#A')
  assert.equal(side.differs, true)
  assert.equal('id' in side.selected, false)
  side.setText('follow up')
  f.render().side.send()
  f.render()
  await flushComparison()
  assert.equal(f.apiLog.at(-1).body.modelId, 'A')
})

test('comparison keeps a draft during streaming, never queues, and restores the cancelled question', async () => {
  const { f, right, left } = await comparisonFixture()
  let resolve
  f.transport = async (_, { onDelta }) => {
    onDelta('partial')
    return new Promise((done) => {
      resolve = done
    })
  }
  f.render().side.setText('cancel me')
  f.render().side.send()
  f.render()
  assert.equal(f.render().current, right)
  assert.equal(f.render().pending.getText(), 'partial')
  f.render().side.setText('keep on left')
  f.render().side.stage([file('left bytes')])
  assert.ok(f.render().side.blocked)
  f.render().side.send()
  f.render().stop()
  resolve({ reply: 'late' })
  await flushComparison()
  assert.equal(f.render().text, 'cancel me')
  assert.equal(f.render().side.text, 'keep on left')
  assert.equal(f.render().messages.length, 2)
  assert.equal(f.apiLog.length, 3)
  assert.ok(
    ![...Array(f.sessionStorage.length).keys()].some((i) =>
      /keep on left|cancel me|partial|left bytes/.test(f.sessionStorage.getItem(f.sessionStorage.key(i))),
    ),
  )
  f.render().choose(left)
  assert.equal(await f.render().file.text(), 'left bytes')
})

test('comparison blocks archived targets, batch attachments, temporary threads and stale sends', async () => {
  const { f, right, left } = await comparisonFixture()
  f.render().choose(right)
  f.render().stageFiles([file(), file('def')])
  f.render().choose(left)
  f.render().compare(right)
  f.render().side.setText('batch')
  assert.ok(f.render().side.blocked)
  f.render().side.send()
  assert.equal(f.render().current, left)
  f.render().setText('before')
  f.render().choose(right)
  f.render().compare(left)
  const beforeArchive = f.render()
  beforeArchive.store.archive(left, true)
  beforeArchive.side.send()
  assert.equal(f.render().current, right)
  f.render().newChat(true)
  assert.equal(f.render().canCompare, false)
  assert.equal(f.apiLog.length, 2)
})

test('comparison discards an invalidated handoff without sending on the new channel or retrying', async () => {
  const { f, right } = await comparisonFixture()
  f.render().side.setText('channel-bound draft')
  const before = f.render()
  before.side.send()
  // A route change before the layout commit may not grant consent to send.
  before.setProvider('claude')
  f.render()
  await flushComparison()
  assert.equal(f.render().current, right)
  assert.equal(f.render().text, 'channel-bound draft')
  assert.ok(f.render().error)
  f.render().setProvider('local')
  f.render()
  assert.equal(f.apiLog.length, 2)
})

test('rotation and keyboard keep only an attached reader at the end of the thread', async () => {
  const calls = []
  const service = {
    wide: true,
    scrollState: { isAtBottom: true },
    scrollToBottom: (options) => calls.push({ ...options }),
    ResizeObserver: class {
      constructor(callback) {
        service.resize = callback
      }
      observe() {}
      disconnect() {}
    },
  }
  const f = await boot({ model: A }, service)
  const pane = Object.assign(new EventTarget(), { scrollHeight: 1200, clientHeight: 650, scrollTop: 549 })
  f.pane = pane
  f.log = {}
  f.render()
  // Rotation reduces both heights, leaving the last controls 387 px below the pane.
  pane.scrollHeight = 1132
  pane.clientHeight = 196
  service.resize()
  service.resize()
  const follow = { animation: 'instant', wait: true, preserveScrollPosition: true }
  assert.deepEqual(calls, [follow])
  service.selection = { isCollapsed: true, containsNode: () => true }
  pane.scrollTop = 935
  pane.dispatchEvent(new Event('scroll'))
  pane.clientHeight -= 80
  service.resize()
  assert.deepEqual(calls, [follow, follow])

  function shrink(gap) {
    pane.clientHeight = 650
    pane.scrollTop = pane.scrollHeight - pane.clientHeight - gap
    pane.dispatchEvent(new Event('scroll'))
    pane.clientHeight = 196
    service.resize()
  }
  shrink(5) // Inside the library's 70 px near-bottom range, but reading above the end.
  service.scrollState.isAtBottom = false
  shrink(1) // stopScroll from a jump or inspecting an earlier model.
  service.scrollState.isAtBottom = true
  service.selection = { isCollapsed: false, containsNode: (node) => node === pane }
  shrink(1)
  assert.equal(calls.length, 2)
})

async function plainReply(scrollHeight, { detached = false } = {}) {
  const calls = []
  const service = {
    wide: true,
    scrollState: { isAtBottom: !detached, escapedFromLock: detached },
    scrollToBottom(options) {
      calls.push({ ...options })
      if (!options.preserveScrollPosition) this.scrollState.isAtBottom = true
    },
    stopScroll() {
      this.scrollState.isAtBottom = false
      this.scrollState.escapedFromLock = true
    },
    ResizeObserver: class {
      constructor(callback) {
        service.resize = callback
      }
      observe() {}
      disconnect() {}
    },
  }
  const f = await boot({}, service)
  await f.send('First question')
  f.render()
  await f.send('Next question')
  f.render()
  const pane = Object.assign(new EventTarget(), {
    clientHeight: 745,
    scrollHeight,
    getBoundingClientRect: () => ({ top: 40 }),
  })
  let y = 0
  Object.defineProperty(pane, 'scrollTop', {
    get: () => y,
    set: (v) => {
      y = Math.max(0, Math.min(v, pane.scrollHeight - pane.clientHeight))
    },
  })
  const anchor = { offsetHeight: 60, getBoundingClientRect: () => ({ top: 688 }) }
  f.pane = pane
  f.log = { querySelector: () => anchor }
  const frames = []
  f.frame = (cb) => frames.push(cb)
  await f.send('Is one roll enough for 983.75 g?')
  calls.length = 0
  f.render()
  for (const cb of frames) cb()
  pane.dispatchEvent(new Event('scroll'))
  pane.clientHeight = 653
  pane.scrollHeight += 252
  service.resize()
  return { calls, y }
}

test('a short local reply fitting at the end stays attached through a narrower viewport', async () => {
  const { calls, y } = await plainReply(997)
  assert.equal(y, 252)
  assert.deepEqual(calls, [
    { animation: 'instant' },
    { animation: 'instant', wait: true, preserveScrollPosition: true },
  ])
})

test('a long local reply starts at the question and keeps an earlier reader in place', async () => {
  assert.deepEqual(await plainReply(1800), { calls: [], y: 632 })
  assert.deepEqual(await plainReply(997, { detached: true }), { calls: [], y: 0 })
})

test('same-name local dimensions belong to a single queued file until explicitly uploaded', async () => {
  const f = await boot()
  f.render().stageFiles([file(), file('def')])
  const [a, b] = f.render().batch.items
  f.render().batch.measured(a.id, a.file, [16, 22, 8])
  f.render().batch.measured(b.id, b.file, [32, 22, 8])
  f.render().batch.measured(a.id, b.file, [44, 22, 8])
  assert.equal(f.apiLog.length, 0)
  assert.deepEqual(
    Array.from(f.render().batch.items, (i) => i.dimensions),
    [
      [16, 22, 8],
      [32, 22, 8],
    ],
  )
  await f.render().batch.run(b.id, true)
  const [first, second] = f.render().batch.items
  assert.equal(first.status, 'queued')
  assert.equal(second.status, 'ready')
  assert.equal(second.selected, true)
  assert.equal(f.apiLog.length, 1)
  f.render().batch.remove(a.id)
  f.render().batch.measured(a.id, a.file, [44, 22, 8])
  assert.equal(f.render().batch.items.length, 1)
  assert.equal(f.render().batch.items[0].id, b.id)
})

test('deleting the last library file keeps the text but blocks reuse in the composer and transcript', async () => {
  const f = await boot({ model: A })
  await f.send('measure')
  f.render().setText('draft for A')
  f.list([])
  const chat = f.render()
  assert.equal(chat.unresolved, 'A')
  assert.equal(chat.model, null)
  assert.equal(chat.models.length, 0)
  assert.equal(chat.text, 'draft for A')
  assert.equal(chat.committed[0].modelId, 'A')
  assert.equal(chat.committed[0].missingModel, true)
  await f.send('continue')
  assert.equal(f.apiLog.length, 1)
  f.list([B])
  assert.equal(f.render().unresolved, 'A')
  assert.equal(f.render().committed[0].missingModel, true)
  f.render().attach(B)
  await f.send('continue')
  assert.equal(f.apiLog.at(-1).body.modelId, 'B')
})
test('library refresh distinguishes pending, empty and restored snapshots and retains a local File', async () => {
  const f = await boot({ model: A })
  f.list([], false)
  assert.equal(f.render().model.id, A.id)
  f.list([])
  assert.equal(f.render().unresolved, A.id)
  f.list([A])
  assert.equal(f.render().model.id, A.id)
  f.render().attach(null)
  const local = file()
  f.render().stage(local)
  f.list([])
  assert.equal(f.render().file, local)
})
test('parked drafts cannot silently select a same-name replacement after a separate tab removes a file', async () => {
  const f = await boot()
  f.render().attach(A)
  f.render().setText('my draft')
  f.render().newChat()
  const first = f.render().parked[0]
  assert.ok(first)
  f.list([B])
  f.render().recoverDraft(first.key)
  assert.equal(f.render().model, null)
  assert.equal(f.render().unresolved, A.id)
  assert.equal(f.render().text, 'my draft')
})
test('an old batch confirmation cannot attach a removed item', async () => {
  const f = await boot()
  f.render().stageFiles([file(), file('def')])
  await f.render().batch.run()
  assert.equal(f.render().batch.items[0].model.id, A.id)
  f.list([B])
  const batch = f.render().batch
  assert.equal(batch.items[0].status, 'removed')
  assert.equal(batch.items[0].model, null)
  batch.finish(A)
  assert.ok(!f.render().model)
  assert.equal(f.render().batch.items.length, 2)
  f.render().batch.finish(B)
  assert.equal(f.render().model.id, B.id)
})

test('cancel replacement keeps the in-place edit, unsent question and original file separate', async () => {
  const f = await boot({ model: A })
  await f.send('first')
  const turn = { ...f.render().messages[0], content: 'corrected' }
  const pending = file()
  f.render().attach(null)
  f.render().stage(pending)
  f.render().setText('next question')
  let finished = 0
  const transfer = () => f.render().edit(turn, () => finished++)
  transfer()
  assert.equal(f.render().replace.turn.content, turn.content)
  f.render().setReplace(null)
  assert.equal(finished, 0)
  assert.equal(f.render().text, 'next question')
  assert.equal(f.render().file, pending)
  transfer()
  f.render().applyEdit(f.render().replace)
  assert.equal(finished, 1)
  assert.equal(f.render().replace, null)
  assert.equal(f.render().text, 'corrected')
  assert.equal(f.render().model.id, A.id)
  assert.equal(f.render().file, null)
  assert.equal(f.render().messages[0].content, 'first')
  assert.equal(f.apiLog.length, 1)
})
test('a model selected on its own requires confirmation to change, including a missing reference', async () => {
  const f = await boot({ model: A })
  await f.send('first')
  const turn = { ...f.render().messages[0], content: 'new text' }
  f.render().attach(B)
  f.render().edit(turn)
  assert.equal(f.render().replace.turn.model.id, A.id)
  assert.equal(f.render().model.id, B.id)
  f.render().setReplace(null)
  f.list([A])
  assert.equal(f.render().unresolved, B.id)
  f.render().edit(turn)
  assert.equal(f.render().replace.turn.content, turn.content)
  assert.equal(f.render().unresolved, B.id)
  f.render().applyEdit(f.render().replace)
  assert.equal(f.render().unresolved, null)
  assert.equal(f.render().model.id, A.id)
  assert.equal(f.apiLog.length, 1)
})
test('an unchanged model and empty composer allow immediate transfer without a request', async () => {
  const f = await boot({ model: A })
  await f.send('first')
  const turn = { ...f.render().messages[0], content: 'new text' }
  let finished = 0
  f.render().edit(turn, () => finished++)
  assert.equal(finished, 1)
  assert.equal(f.render().replace, null)
  assert.equal(f.render().text, 'new text')
  assert.equal(f.render().model.id, A.id)
  assert.equal(f.apiLog.length, 1)
})
test('pending files with a model stay in the batch until the replacement is accepted', async () => {
  const f = await boot({ model: A })
  await f.send('first')
  const turn = { ...f.render().messages[0], content: 'edited' }
  const pending = [file('left'), file('right')]
  f.render().stageFiles(pending)
  f.render().batch.show(false)
  f.render().edit(turn)
  assert.ok(f.render().replace)
  f.render().setReplace(null)
  assert.equal(f.render().model.id, A.id)
  assert.deepEqual(
    Array.from(f.render().batch.items, (item) => item.file),
    pending,
  )
  f.render().edit(turn)
  f.render().applyEdit(f.render().replace)
  assert.equal(f.render().batch.items.length, 0)
  assert.equal(f.render().text, 'edited')
  assert.equal(f.apiLog.length, 1)
})

function storedText(storage) {
  return Array.from({ length: storage.length }, (_, i) => storage.getItem(storage.key(i))).join(' ')
}

function deferAnswer(f) {
  const gate = Promise.withResolvers()
  f.reply = () => gate.promise
  return gate
}

test('write ahead keeps the next question unsent and calls out a new attachment', async () => {
  const f = await boot({ model: A })
  const gate = deferAnswer(f)
  const pending = f.send('切换颜色')
  f.render().setText('再缩到宽 48 mm')
  await f.send('请勿重复提交')
  f.render().setProvider('claude')
  f.render().stageFiles([file()])
  assert.equal(f.render().busy, 'send')
  gate.resolve({ reply: '新的模型', model: B })
  await pending
  const chat = f.render()
  assert.equal(chat.model.id, B.id)
  assert.equal(chat.provider, 'local')
  assert.equal(chat.text, '再缩到宽 48 mm')
  assert.match(chat.notice, /核对.*附件/)
  assert.equal(chat.uploadCount, 0)
  assert.equal(f.apiLog.length, 1)
  assert.equal(chat.messages.length, 2)
  assert.doesNotMatch(storedText(f.sessionStorage), /再缩到/)
})

test('write ahead can swap back a failed question and a second draft, neither is auto-sent', async () => {
  const f = await boot({ model: A })
  const gate = deferAnswer(f)
  const pending = f.send('原问题')
  f.render().setText('下一问')
  gate.reject(Error('断网'))
  await pending
  assert.equal(f.render().text, '下一问')
  assert.equal(f.render().heldText.length, 1)
  f.render().setProvider('claude')
  f.render().swapText()
  assert.equal(f.render().text, '原问题')
  assert.equal(f.render().provider, 'local')
  assert.equal(f.render().model.id, A.id)
  f.render().setText('改过的原问题')
  f.render().swapText()
  assert.equal(f.render().text, '下一问')
  f.render().setText('')
  f.render().swapText()
  assert.equal(f.render().text, '改过的原问题')
  assert.equal(f.render().heldText.length, 0)
  assert.equal(f.apiLog.length, 1)
  assert.equal(f.render().messages.length, 0)
})

test('write ahead survives stop and conversation changes but never leaves a temporary or deleted session', async () => {
  const f = await boot()
  await f.send('已答问题')
  const id = f.render().current
  const gate = deferAnswer(f)
  const sending = f.send('中途停止的问题')
  f.render().setText('保留下一问')
  f.render().stop()
  gate.resolve({ reply: 'too late' })
  await sending
  assert.equal(f.render().text, '保留下一问')
  f.render().choose(null)
  assert.equal(f.render().text, '')
  assert.equal(f.render().heldText.length, 0)
  f.render().choose(id)
  f.render().swapText()
  assert.equal(f.render().text, '中途停止的问题')
  f.render().newChat(true)
  const temp = deferAnswer(f)
  const asyncReply = f.send('临时原文')
  f.render().setText('临时下一问')
  temp.reject(Error('offline'))
  await asyncReply
  assert.equal(f.render().text, '临时下一问')
  assert.equal(f.render().heldText.length, 1)
  f.render().choose(id, false, true)
  assert.equal(f.render().text, '中途停止的问题')
  f.render().swapText()
  assert.equal(f.render().text, '保留下一问')
  assert.equal(f.render().parked.length, 0)
  assert.doesNotMatch(storedText(f.sessionStorage), /中途停止的问题|保留下一问|临时原文|临时下一问/)
  assert.equal(f.changeUser('b'.repeat(32)).heldText.length, 0)
})

test('write ahead restores the original if the draft was cleared, and keeps retry drafts separate', async () => {
  const f = await boot()
  await f.send('已答问题')
  const gate = deferAnswer(f)
  const stopped = f.send('再试一次')
  f.render().setText('放弃')
  f.render().setText('')
  f.render().stop()
  gate.resolve({ reply: 'too late' })
  await stopped
  assert.equal(f.render().text, '再试一次')
  assert.equal(f.render().heldText.length, 0)
  const retry = deferAnswer(f)
  const sending = confirmRevision(f, 0)
  f.render().setText('重试中输入的新问题')
  retry.reject(Error('offline'))
  await sending
  assert.equal(f.render().text, '重试中输入的新问题')
  assert.equal(f.render().heldText.length, 0)
  assert.equal(f.render().messages[0].content, '已答问题')
})

test('recovery picks a specific unsent draft without rotating through or sending the rest', async () => {
  const f = await boot({ model: A })
  for (const [question, newText] of [
    ['对比第一件', '第二件怎么上色？'],
    ['第二件怎么上色？', '下一问，留着\n  '],
  ]) {
    const gate = deferAnswer(f)
    const sending = f.send(question)
    f.render().setText(newText)
    gate.reject(Error('暂时不可用'))
    await sending
  }
  const held = () => Array.from(f.render().heldText, (d) => d.text)
  assert.deepEqual(held(), ['第二件怎么上色？', '对比第一件'])
  f.render().swapText(1)
  assert.equal(f.render().text, '对比第一件')
  assert.deepEqual(held(), ['第二件怎么上色？', '下一问，留着\n  '])
  f.render().swapText(3)
  assert.equal(f.render().text, '对比第一件')
  f.render().swapText(1)
  assert.equal(f.render().text, '下一问，留着\n  ')
  assert.equal(f.render().model.id, A.id)
  assert.equal(f.apiLog.length, 2)
  assert.equal(f.render().messages.length, 0)
  assert.doesNotMatch(storedText(f.sessionStorage), /下一问|第一件|第二件/)
})
