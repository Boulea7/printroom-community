/*! Adapted from assistant-ui/assistant-ui @ 051af3400680fbbdf0aa84365359320d0f903ac3:
 examples/with-external-store/app/MyRuntimeProvider.tsx
 examples/recipe-chat-history/app/page.tsx
 apps/docs/components/pages/home/demo/thread-shortcuts.ts
 packages/core/src/adapters/speech.ts
 MIT License

Copyright (c) 2026 AgentbaseAI Inc.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { AssistantRuntimeProvider, ThreadPrimitive, useExternalStoreRuntime } from '@assistant-ui/react'
import { ArrowDown, Box, Clock3, Layers, RotateCcw, SlidersHorizontal } from 'lucide-react'
import { Button } from './upstream/coss/ui/button'
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from './upstream/coss/ui/dialog'
import { getThreadShortcut as assistantShortcut } from './upstream/assistant/thread-shortcuts'
import { useStickToBottom } from 'use-stick-to-bottom'
import { createChatHistory } from './chat-history.mjs'
import Sidebar from './chat/Sidebar'
import History from './chat/History'
import Composer from './chat/Composer'
import Thread from './chat/Thread'
import Toolbar from './chat/Toolbar'
import './Chat.css'

const sources = { local: '本地规则', codex: 'Codex', claude: 'Claude' }

const examples = [
  [Box, '生成模型', '做一个 40×18×2 mm 的蓝色标签，孔径 4 mm'],
  [Layers, '搭配颜色', '有哪些颜色可以打印？现在上盘了哪些？'],
  [SlidersHorizontal, '调整参数', '用白色 PLA，层高 0.16，填充 20%，打印 2 份，要支撑'],
  [Clock3, '看看排期', '现在提交任务要排多久？'],
]

// assistant-ui WebSpeechSynthesisAdapter, narrowed to an installed local voice.
function useLocalSpeech() {
  const [voice, setVoice] = useState(null)
  useEffect(() => {
    const engine = window.speechSynthesis
    if (!engine || !window.SpeechSynthesisUtterance) return
    const update = () =>
      setVoice(engine.getVoices().find((v) => v.localService && /^zh/i.test(v.lang)) || null)
    update()
    engine.addEventListener('voiceschanged', update)
    return () => engine.removeEventListener('voiceschanged', update)
  }, [])
  return useMemo(
    () => (voice ? { speech: { speak: (text) => speakLocally(voice, text) } } : undefined),
    [voice],
  )
}

function speakLocally(voice, text) {
  const utterance = new SpeechSynthesisUtterance(text)
  utterance.voice = voice
  utterance.lang = voice.lang
  const subscribers = new Set()
  function handleEnd(reason, error) {
    if (res.status.type === 'ended') return
    res.status = { type: 'ended', reason, error }
    for (const callback of subscribers) callback()
  }
  utterance.addEventListener('end', () => handleEnd('finished'))
  utterance.addEventListener('error', (e) => handleEnd('error', e.error))
  const res = {
    status: { type: 'running' },
    cancel() {
      if (res.status.type === 'ended') return
      window.speechSynthesis.cancel()
      handleEnd('cancelled')
    },
    subscribe(callback) {
      subscribers.add(callback)
      if (res.status.type === 'ended') queueMicrotask(() => subscribers.has(callback) && callback())
      return () => subscribers.delete(callback)
    },
  }
  window.speechSynthesis.speak(utterance)
  return res
}

function getThreadShortcut(event) {
  if (event.defaultPrevented || event.isComposing || event.repeat) return
  const shortcut = assistantShortcut(event)
  if (shortcut) return shortcut
  if (!event.altKey && (event.metaKey || event.ctrlKey)) {
    if (event.shiftKey) return { KeyO: 'new', KeyS: 'sidebar' }[event.code]
    if (event.code === 'KeyK') return 'search'
  }
}

function useThreadShortcuts(chat, locked) {
  useEffect(() => {
    function handle(event) {
      const command = getThreadShortcut(event)
      if (
        (command === 'next' || command === 'previous') &&
        event.target?.matches?.('input,textarea,[contenteditable]')
      )
        return
      if (!command || locked || chat.action || document.querySelector('[role="dialog"],dialog[open]')) return
      const { current, rows, store } = chat
      const index = rows.findIndex((r) => r.id === current)
      const active = rows[index]
      if (['archive', 'rename', 'pin'].includes(command) && !active) return
      event.preventDefault()
      switch (command) {
        case 'sidebar':
          return chat.mobile ? chat.setDrawer(!chat.drawer) : chat.setCollapsed(!chat.collapsed)
        case 'composer':
          return chat.composer.current?.focus()
        case 'search':
          return chat.setAction({ kind: 'search' })
      }
      if (chat.busy) return
      switch (command) {
        case 'new':
          return chat.newChat()
        case 'rename':
          return chat.setAction({ ...active, kind: 'rename' })
        case 'archive':
          if (store.archive(current, true)) {
            chat.syncHistory()
            chat.newChat()
          }
          return
        case 'pin':
          store.pin(current, !active.pinned)
          return chat.syncHistory()
        case 'previous':
        case 'next': {
          const next = rows[index + (command === 'next' ? 1 : -1)]
          if (next) chat.choose(next.id)
        }
      }
    }
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  }, [chat, locked])
}

const convertMessage = (message) => ({
  id: message.working ? 'working' : 'turn-' + message.key,
  role: message.role,
  content: message.working ? [] : [{ type: 'text', text: message.content }],
  ...(message.working ? { status: { type: 'running' } } : {}),
})

// One external store owns the entire active thread. A new scope resets assistant-ui's
// message repository so older branches and temporary turns cannot reappear.
function RuntimeProvider({ chat, children }) {
  const { messages, pending, send, stop, adapters } = chat
  const turns = useMemo(
    () => (pending ? [...messages, pending, { role: 'assistant', working: true }] : messages),
    [messages, pending],
  )
  const onNew = async (message) => {
    if (message.content.length !== 1 || message.content[0]?.type !== 'text')
      return chat.setError('请使用文字描述需求，模型请从附件入口选择。')
    await send(undefined, message.content[0].text)
  }
  const runtime = useExternalStoreRuntime({
    messages: turns,
    isRunning: !!pending,
    onNew,
    onCancel: stop,
    convertMessage,
    adapters,
  })
  return <AssistantRuntimeProvider runtime={runtime}>{children}</AssistantRuntimeProvider>
}

function latestPreview(messages) {
  const last = messages?.at(-1)
  return last?.role === 'assistant' && (last.modelId || last.sourceModelId) ? last.key : null
}

function printContext(settings) {
  const valid = ['layerHeight', 'nozzle', 'infill', 'walls', 'copies', 'scale', 'supports', 'materialIds']
  const values = Object.entries(settings || {}).filter(([k, v]) => valid.includes(k) && v != null && v !== '')
  return values.length ? Object.fromEntries(values) : undefined
}

// The editor changes on every keystroke. Keep the message tree separate, while
// action callbacks always use the latest editor state (including unsent drafts).
function useMessageList(chat) {
  const actions = useRef(chat)
  useLayoutEffect(() => {
    actions.current = chat
  }, [chat])
  const { current, messages, pending, temporary, preview, setPreview, busy, data, provider, speechReady } =
    chat
  return useMemo(() => {
    const thread = {
      current,
      messages,
      pending,
      temporary,
      preview,
      setPreview,
      busy,
      data,
      provider,
      sources,
      speechReady,
      notify: (...args) => actions.current.notify(...args),
      apply: (entry) => actions.current.apply(entry),
      edit: (entry) => actions.current.edit(entry),
      retry: (index) => actions.current.retry(index),
      fork: (index) => actions.current.fork(index),
    }
    return <Thread chat={thread} />
  }, [current, messages, pending, temporary, preview, setPreview, busy, data, provider, speechReady])
}

function Conversation(props) {
  const { data, api, user, refresh, navigate, initial, setInitial } = props
  const adapters = useLocalSpeech()
  const [mobile, setMobile] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width:768px)').matches,
  )
  const [temporary, setTemporary] = useState(false)
  const [leaving, setLeaving] = useState(null)
  const [scope, setScope] = useState(0)
  useEffect(() => {
    const query = window.matchMedia('(max-width:768px)')
    const change = () => {
      setMobile(query.matches)
      setDrawer(false)
    }
    query.addEventListener('change', change)
    return () => query.removeEventListener('change', change)
  }, [])
  const [store] = useState(() => createChatHistory(user.historyId))
  const [rows, setRows] = useState(() => store.list().filter((r) => !r.archived))
  function syncHistory() {
    setRows(store.list().filter((r) => !r.archived))
  }
  const [action, setAction] = useState(null)
  const [collapsed, setCollapsed] = useState(false)
  const [drawer, setDrawer] = useState(false)
  const [boot] = useState(() =>
    initial?.chatDraft || initial?.model || initial?.message || initial?.draft
      ? null
      : store.current(data.models),
  )
  const [current, setCurrent] = useState(boot?.id || null)
  const [messages, setMessages] = useState(boot?.messages || [])
  const [model, setModel] = useState(initial?.model || boot?.model || null)
  const [file, setFile] = useState(initial?.chatDraft?.file || null)
  const [text, setText] = useState(initial?.chatDraft?.text || initial?.message || '')
  const [notice, setNotice] = useState('')
  const [drafts] = useState(() => new Map())
  // Keep the submit form intact when reading a different conversation.
  const [context, setContext] = useState(() => ({ ...initial, message: '', chatDraft: undefined }))
  const title = temporary ? '临时对话' : rows.find((r) => r.id === current)?.title || '新对话'
  useEffect(() => {
    if (initial?.chatDraft || initial?.message)
      setInitial((prev) => ({ ...prev, message: '', chatDraft: undefined }))
  }, [])
  const [localModels, setLocalModels] = useState([])
  const [provider, setProvider] = useState('local')
  const [providers, setProviders] = useState([])
  const [providerError, setProviderError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  // Only the active response mounts ModelViewer, including when a thread is restored.
  const [preview, setPreview] = useState(() => latestPreview(boot?.messages))
  const [dragging, setDragging] = useState(false)
  const [pending, setPending] = useState(null)
  const { scrollRef, contentRef, scrollToBottom, stopScroll, isAtBottom, isNearBottom } = useStickToBottom({
    initial: 'instant',
    resize: 'instant',
  })
  const [codexMode, setCodexMode] = useState(null)

  const focusAfter = useRef(false)
  const request = useRef(null)
  const composer = useRef(null)
  const rootRef = useRef(null)
  useEffect(() => {
    const viewport = window.visualViewport
    const root = rootRef.current
    if (!viewport || !root) return
    // Mobile browsers can resize the visual viewport alone when the keyboard opens.
    function resize() {
      const typing = viewport.scale === 1 && window.innerHeight - viewport.height > 110
      root.toggleAttribute('data-keyboard', typing)
      if (typing) root.style.setProperty('--chat-screen', viewport.height + 'px')
      else root.style.removeProperty('--chat-screen')
    }
    resize()
    viewport.addEventListener('resize', resize)
    return () => viewport.removeEventListener('resize', resize)
  }, [])

  const apiRef = useRef(api)
  apiRef.current = api
  const models = useMemo(
    () => [
      ...new Map(
        [model, ...localModels, ...(data.models || [])].filter(Boolean).map((x) => [x.id, x]),
      ).values(),
    ],
    [model, localModels, data.models],
  )
  const empty = !messages.length && !pending

  useEffect(() => {
    let active = true
    apiRef
      .current('/api/chat')
      .then((result) => {
        if (!active) return
        const list = result.providers.filter((v) => Object.hasOwn(sources, v))
        if (!list.length) throw Error('无可用助手')
        setCodexMode(result.codexMode)
        setProviders(list)
        setProvider(list.includes('local') ? 'local' : '')
        setProviderError(false)
      })
      .catch(() => {
        if (active) setProviderError(true)
      })
    return () => {
      active = false
    }
  }, [attempt])
  useEffect(
    () => () => {
      request.current?.abort()
    },
    [],
  )
  function latest() {
    void scrollToBottom({ animation: 'instant' })
  }
  // Keep the start of a tall answer visible instead of landing on its parameter table.
  useLayoutEffect(() => {
    if (pending || !focusAfter.current || !isAtBottom || error) return
    const pane = scrollRef.current
    const answer = contentRef.current?.lastElementChild
    if (!pane || !answer || answer.offsetHeight + 32 <= pane.clientHeight) return
    stopScroll()
    pane.scrollTop += answer.getBoundingClientRect().top - pane.getBoundingClientRect().top - 20
  }, [messages, pending, error, isAtBottom, stopScroll, scrollRef, contentRef])
  useEffect(() => {
    if (pending) latest()
    if (focusAfter.current && !pending) {
      if (!window.matchMedia('(pointer: coarse)').matches) composer.current?.focus({ preventScroll: true })
      focusAfter.current = false
    }
  }, [messages, pending, error])
  function attach(value) {
    setFile(null)
    setUnresolved(null)
    setModel(value)
    setError('')
  }
  function storeModel(value) {
    attach(value)
    setLocalModels((prev) => [value, ...prev.filter((x) => x.id !== value.id)])
    Promise.resolve(refresh()).catch(() => setError('模型已保存，库存刷新失败。'))
  }

  const [unresolved, setUnresolved] = useState(boot?.missingModel ? boot.modelId : null)
  // A hash navigation can mount this page before the model list arrives.
  useEffect(() => {
    if (!data.models?.length) return
    const byId = new Map(data.models.map((m) => [m.id, m]))
    if (unresolved && byId.has(unresolved)) {
      setModel(byId.get(unresolved))
      setUnresolved(null)
    }
    setMessages((prev) =>
      prev.some((m) => m.missingModel || m.missingSourceModel)
        ? prev.map((m) => {
            const src = m.sourceModel || byId.get(m.sourceModelId),
              obj = m.model || byId.get(m.modelId)
            return {
              ...m,
              sourceModel: src,
              model: obj,
              missingModel: m.missingModel && !obj,
              missingSourceModel: m.missingSourceModel && !src,
            }
          })
        : prev,
    )
  }, [data.models, unresolved])

  // Temporary threads stay out of the browser history store, including unsent drafts.
  function protect(callback) {
    if (temporary && (messages.length || file || text.trim())) {
      setAction(null)
      setDrawer(false)
      setLeaving(() => callback)
    } else callback()
  }
  function choose(id, nextTemporary = false, confirmed = false) {
    if (request.current) return
    if (!confirmed && temporary) return protect(() => choose(id, nextTemporary, true))
    setDrawer(false)
    setAction(null)
    if (id && current === id) return
    const next = id ? store.get(id, models) : null
    if (id && !next) {
      syncHistory()
      return props.notify('这条对话已不存在。', 'error')
    }
    if (!temporary && (current !== id || nextTemporary) && (!current || store.get(current))) {
      drafts.set(current, { file, text, model, unresolved, context })
    }
    if (!temporary && !nextTemporary && !current && !id) drafts.delete(null)
    const savedDraft = nextTemporary ? null : drafts.get(id)
    setModel(savedDraft ? savedDraft.model : next?.model || null)
    setUnresolved(savedDraft ? savedDraft.unresolved : next?.missingModel ? next.modelId : null)
    setMessages(next?.messages || [])
    setTemporary(!!nextTemporary)
    if (!nextTemporary) store.select(id)
    setScope((v) => v + 1)
    setCurrent(id)
    setText(savedDraft?.text || '')
    setFile(savedDraft?.file || null)
    setContext(savedDraft?.context || {})
    setProvider(providers.includes('local') ? 'local' : '')
    setPreview(latestPreview(next?.messages))
    setError('')
    setNotice('')
    requestAnimationFrame(() => {
      if (next?.messages.length) latest()
      if (!mobile) composer.current?.focus({ preventScroll: true })
    })
  }
  function newChat(isTemporary = false) {
    choose(null, isTemporary === true)
  }
  function discard(id) {
    if (id) drafts.delete(id)
    else drafts.clear()
  }
  function fork(index, id = current) {
    if (!id || request.current) return
    protect(() => {
      const saved = store.get(id)
      // The browser store keeps only the newest 80 turns. Never branch at the wrong message.
      const offset = id === current && saved ? messages.length - saved.messages.length : 0
      const until = index == null ? undefined : index - offset
      if (until < 0) return props.notify('这条消息已超过本机历史保留范围。', 'error')
      const branch = store.fork(id, until)
      if (!branch) return props.notify(store.warning || '未能创建分支，请检查本机历史。', 'error')
      syncHistory()
      choose(branch, false, true)
    })
  }
  function stop() {
    request.current?.abort()
  }
  function retryProvider() {
    setProviderError(false)
    setAttempt((n) => n + 1)
  }
  function retry(index) {
    edit(messages[index - 1])
  }
  const attached = file || model
  const lastReply = messages.at(-1)
  const inlineModel = !!model && !file && (lastReply?.model || lastReply?.sourceModel)?.id === model.id
  const choices = examples.map(([Icon, label, prompt], i) =>
    i === 0 && attached ? [Icon, '调整模型', '等比改到宽 48 mm，保留原文件'] : [Icon, label, prompt],
  )
  const commands = [
    ...choices,
    [Layers, '常用材料', '常用的非 PLA 材料有哪些？'],
    [Clock3, '时间成本', '如何查看打印时间和成本？'],
  ]
  function pick(prompt) {
    setText(prompt)
    composer.current?.focus()
  }
  function edit(turn) {
    if (!turn) return
    setText(turn.content)
    setModel(turn.model || null)
    setFile(null)
    setUnresolved(turn.missingModel ? turn.modelId : null)
    setNotice('已复制到输入框。修改后发送，原消息会保留。')
    setProvider(providers.includes('local') ? 'local' : '')
    composer.current?.focus()
  }
  function stage(f) {
    if (!f || request.current) return
    if (!/\.(stl|obj|3mf)$/i.test(f.name) || f.size > 80 * 1024 * 1024 || !f.size) {
      setError('请选择不超过 80 MB 的非空 STL、OBJ 或 3MF 文件。')
      return
    }
    attach(null)
    setFile(f)
    setNotice('')
  }
  async function send(e, submittedText) {
    e?.preventDefault?.()
    const content = (submittedText ?? text).trim() || (file ? '请检查模型尺寸，给出打印建议。' : '')
    if (!content || request.current || !providers.includes(provider) || unresolved) return
    if (content.length > 2000) return setError('请输入不超过 2000 字的消息。')
    const control = new AbortController()
    request.current = control
    let source = model
    setError('')
    setNotice('')
    setText('')
    focusAfter.current = true
    const turn = { role: 'user', content, model: file || model, provider, key: messages.length }
    setPending(turn)
    try {
      if (file) {
        setBusy('upload')
        const body = new FormData()
        body.append('file', file)
        const result = await api('/api/models', { method: 'POST', body, signal: control.signal })
        if (control.signal.aborted) throw Error()
        source = result.model
        storeModel(source)
      }
      setBusy('send')
      const history = messages
        .filter((m) => m.provider === provider)
        .slice(-8)
        .map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }))
      const previous = messages.findLast(
        (m) =>
          m.role === 'assistant' &&
          m.provider === provider &&
          m.settings &&
          !m.missingModel &&
          !m.missingSourceModel &&
          (m.model || m.sourceModel)?.id === source?.id,
      )
      const useContext = !context.model || source?.id === context.model.id
      const settings = printContext({
        ...(useContext && context.settings),
        ...previous?.settings,
      })
      const result = await api('/api/chat', {
        method: 'POST',
        signal: control.signal,
        body: { message: content, modelId: source?.id, provider, history, settings },
      })
      if (control.signal.aborted) throw Error()
      if (result.model) storeModel(result.model)
      const next = [
        ...messages,
        { ...turn, model: source },
        {
          key: turn.key + 1,
          role: 'assistant',
          content: result.reply,
          provider: result.provider || provider,
          warning: result.warning,
          model: result.model,
          sourceModel: source,
          settings: result.settings,
        },
      ]
      setPreview(result.model || source ? turn.key + 1 : null)
      setMessages(next)
      if (!temporary) {
        const id = store.save({ id: current, messages: next, model: result.model || source })
        setCurrent(id)
        syncHistory()
        drafts.delete(current)
      }
    } catch (err) {
      setText(content)
      setError(
        control.signal.aborted
          ? '已停止等待。已生成的模型可在「我的模型」查找。'
          : err.message || '请求未完成，请重试。',
      )
      if (control.signal.aborted && composer.current) Promise.resolve(refresh()).catch(() => {})
    } finally {
      request.current = null
      setPending(null)
      setBusy('')
    }
  }
  function apply(entry) {
    protect(() => openDraft(entry))
  }
  function openDraft(entry) {
    const next = entry.model || entry.sourceModel || model
    const draft = context.draft ? { ...context.draft } : undefined
    if (draft && (next?.id !== context.model?.id || Object.keys(entry.settings || {}).length)) {
      draft.durationMin = ''
      if (next?.id !== context.model?.id) delete draft.title
    }
    setInitial({
      ...context,
      draft,
      model: next,
      settings: { ...context.settings, ...entry.settings },
      message: '',
    })
    navigate('submit')
  }

  const chat = {
    ...props,
    user,
    navigate: (...args) => protect(() => navigate(...args)),
    mobile,
    collapsed,
    setCollapsed,
    drawer,
    setDrawer,
    store,
    rows,
    current,
    title,
    action,
    setAction,
    choose,
    newChat,
    syncHistory,
    discard,
    fork,
    temporary,
    context,
    provider,
    setProvider,
    providers,
    sources,
    codexMode,
    providerError,
    retryProvider,
    messages,
    pending,
    busy,
    preview,
    setPreview,
    apply,
    edit,
    retry,
    scrollRef,
    contentRef,
    latest,
    isAtBottom,
    empty,
    file,
    model,
    models,
    unresolved,
    inlineModel,
    attach,
    stage,
    text,
    setText,
    composer,
    pick,
    choices,
    commands,
    send,
    stop,
    error,
    setError,
    notice,
    setNotice,
    adapters,
    speechReady: !!adapters?.speech,
  }
  useThreadShortcuts(chat, !!leaving)
  const messageList = useMessageList(chat)
  return (
    <section
      className="prc-chat bui-theme"
      data-empty={empty}
      data-collapsed={collapsed}
      ref={rootRef}
      aria-label="打印对话"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault()
          if (!busy) setDragging(true)
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        if (e.dataTransfer.files.length !== 1) setError('请一次选择一个模型。')
        else stage(e.dataTransfer.files[0])
      }}
    >
      <Sidebar chat={chat} />
      <RuntimeProvider key={scope} chat={chat}>
        <ThreadPrimitive.Root asChild>
          <section className="prc-main" aria-label={title}>
            <Toolbar chat={chat} />
            {!empty && (
              <ThreadPrimitive.Viewport asChild autoScroll={false}>
                <div className="prc-scroll" ref={scrollRef} role="log" aria-label="对话记录" tabIndex={0}>
                  <div className="prc-thread" ref={contentRef}>
                    {messageList}
                  </div>
                </div>
              </ThreadPrimitive.Viewport>
            )}
            <div className="prc-dock">
              {empty && (
                <header className="prc-hero">
                  <h1>
                    {temporary ? '临时对话' : model || file ? '想怎样调整这个模型？' : '今天想打印什么？'}
                  </h1>
                </header>
              )}
              {!isAtBottom && !isNearBottom && !empty && (
                <Button
                  className="prc-jump"
                  size="icon"
                  variant="outline"
                  onClick={latest}
                  aria-label="跳到最新"
                  title="跳到最新"
                >
                  <ArrowDown />
                </Button>
              )}
              {error && (
                <div role="alert" className="prc-warning">
                  {error}
                </div>
              )}
              {!temporary && store.warning && (
                <div role="status" className="prc-warning">
                  {store.warning}
                </div>
              )}
              {providerError && (
                <Button className="prc-retry" size="sm" variant="outline" onClick={retryProvider}>
                  <RotateCcw />
                  重新连接助手
                </Button>
              )}
              {notice && (
                <p role="status" className="prc-status">
                  {notice}
                </p>
              )}
              {provider && provider !== 'local' && (
                <p className="prc-warning">
                  {sources[provider]}
                  {provider === 'codex' && codexMode === 'cli' ? ' CLI' : ''}{' '}
                  将收到本条文字、该渠道最近的对话、材料与队列摘要和模型尺寸，不传模型文件。
                </p>
              )}
              {temporary && <p className="prc-status">此对话不记入历史。上传和生成的模型仍保存在模型库。</p>}
              <Composer chat={chat} />
            </div>
            <p className="prc-note">{temporary ? '临时对话' : '请核对模型与打印参数'} · 确认后才加入队列</p>
          </section>
        </ThreadPrimitive.Root>
      </RuntimeProvider>
      <History chat={chat} />
      {dragging && <div className="prc-drop">松开以添加模型，发送时上传</div>}
      <Dialog
        open={!!leaving}
        onOpenChange={(open) => {
          if (!open) setLeaving(null)
        }}
      >
        <DialogPopup className="overflow-y-auto overscroll-contain">
          <DialogHeader>
            <DialogTitle>离开临时对话？</DialogTitle>
            <DialogDescription>
              此处的消息和草稿无法恢复。已上传或生成的模型仍保留在模型库。
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>继续对话</DialogClose>
            <Button
              onClick={() => {
                setLeaving(null)
                leaving?.()
              }}
            >
              离开
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    </section>
  )
}

export default function Chat(props) {
  return <Conversation key={props.user.historyId ?? props.user.id} {...props} />
}
