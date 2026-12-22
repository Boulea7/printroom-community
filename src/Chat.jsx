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
import { ArrowDown, X, Box, ChevronDown, Clock3, Layers, RotateCcw, SlidersHorizontal } from 'lucide-react'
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
import { ActionIconGroup } from './chat/AttachmentPromptBar'
import { AssistantAvatar, PreviewPanel } from './ui/ChatParts'
import { Uploads, useUploads, uploadModel } from './chat/Uploads'
import { createDraftBuffer, conversationInput, submissionDraft, resultingModel } from './chat/draft.mjs'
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
        event.target?.closest?.('input,textarea,[contenteditable],[role="menu"],[role="listbox"]')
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

// The editor changes on every keystroke. Keep the message tree separate, while
// action callbacks always use the latest editor state (including unsent drafts).
function useMessageList(chat) {
  const actions = useRef(chat)
  useLayoutEffect(() => {
    actions.current = chat
  }, [chat])
  const { current, messages, pending, temporary, preview, setPreview, busy, data, provider, speechReady } =
    chat
  const selectedId = chat.model?.id
  const staged = !!chat.file || chat.uploadBlocking
  return useMemo(() => {
    const thread = {
      selectedId,
      staged,
      dockId: chat.dockId,
      dockModel: chat.canDock ? (...args) => actions.current.dockModel(...args) : null,
      followUp: (message) => actions.current.append(message),
      useSource: (model) => actions.current.useSource(model),
      current,
      messages,
      pending,
      temporary,
      preview,
      setPreview,
      busy,
      data,
      provider,
      sources: chat.sources,
      speechReady,
      notify: (...args) => actions.current.notify(...args),
      apply: (entry) => actions.current.apply(entry),
      edit: (entry) => actions.current.edit(entry),
      retry: (index) => actions.current.retry(index),
      fork: (index) => actions.current.fork(index),
    }
    return <Thread chat={thread} />
  }, [
    current,
    messages,
    pending,
    temporary,
    preview,
    setPreview,
    busy,
    data,
    provider,
    speechReady,
    selectedId,
    staged,
    chat.sources,
    chat.dockId,
    chat.canDock,
  ])
}

/*! Adapted from Beautiful UI AgentAsk.tsx, MIT © 2026 Shane Levine.
 * src/upstream/beautiful/raw/components/primitives/AgentAsk.tsx · src/ui/LICENSE.beautiful-ui
 * Use the pill/card transition and focus management, with real editable print suggestions.
 */
const EASE = 'cubic-bezier(0.23,1,0.32,1)'
const OPEN_MS = 280
const FOLD_MS = 180
function Tile({ children, size = 24 }) {
  return (
    <span
      aria-hidden
      className="flex shrink-0 items-center justify-center rounded-chip bg-surface shadow-hairline"
      style={{ width: size, height: size }}
    >
      {children}
    </span>
  )
}
function AgentAsk({ chat, append }) {
  const [folded, setFolded] = useState(true)
  const [outgoing, setOutgoing] = useState(null)
  const primaryRef = useRef(null),
    pillRef = useRef(null),
    surfaceRef = useRef(null)
  const fromSize = useRef(null),
    focusAfter = useRef(null)
  const attached = chat.file || chat.model
  const material = chat.data.materials?.find(
    (item) => item.available && item.verified && item.material?.startsWith('PLA'),
  )
  const startsWithModel = !!attached || /收纳盒|标签|圆垫|模型/.test(chat.text)
  const title = startsWithModel ? '这次更看重什么？' : '想先试做哪一种？'
  const asks = startsWithModel
    ? [
        [Clock3, '快速试样', '我想先试打 1 份，层高 0.20 mm，填充 15%，请估算时间。'],
        [Layers, '细节优先', '我更在意表面效果，层高 0.16 mm，帮我检查支撑。'],
        [Box, '提高强度', '我更在意强度，壁圈 4 圈，填充 30%，帮我核对参数。'],
      ]
    : [
        [Box, '桌面收纳盒', '做一个 80×60×32 mm 的开口收纳盒，壁厚 2 mm。'],
        [Layers, '带孔标签', '做一个 40×18×2 mm 的带孔标签，孔径 4 mm。'],
        [SlidersHorizontal, '圆形脚垫', '做一个 24×3 mm 的圆垫。'],
      ]
  function fold(next, focus) {
    if (folded === next) return
    const el = surfaceRef.current
    fromSize.current = el ? { w: el.offsetWidth, h: el.offsetHeight } : null
    focusAfter.current = focus ? (next ? 'pill' : 'primary') : null
    setOutgoing(next ? 'card' : 'pill')
    setFolded(next)
  }
  /* ── the morph: one surface easing from its old size to its new ── */
  useLayoutEffect(() => {
    const el = surfaceRef.current
    if (!el || outgoing === null) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const opening = !folded
    const ms = opening ? OPEN_MS : FOLD_MS
    el.style.transition = 'none'
    el.style.width = ''
    el.style.height = ''
    const to = { w: el.offsetWidth, h: el.offsetHeight }
    const from = fromSize.current
    if (from && !reduce) {
      el.style.width = `${from.w}px`
      el.style.height = `${from.h}px`
      void el.offsetWidth
      el.style.transition = `width ${ms}ms ${EASE}, height ${ms}ms ${EASE}, border-radius ${ms}ms ${EASE}`
      el.style.width = `${to.w}px`
      el.style.height = `${to.h}px`
    }
    if (focusAfter.current === 'primary') primaryRef.current?.focus({ preventScroll: true })
    if (focusAfter.current === 'pill') pillRef.current?.focus({ preventScroll: true })
    focusAfter.current = null
    const t = setTimeout(
      () => {
        el.style.transition = ''
        el.style.width = ''
        el.style.height = ''
        setOutgoing(null)
      },
      reduce ? 160 : ms,
    )
    return () => clearTimeout(t)
  }, [outgoing, folded])

  return (
    <div
      className="prc-ask"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !folded) {
          e.preventDefault()
          fold(true, true)
        }
      }}
    >
      <div className="prc-ask-surface" ref={surfaceRef} data-folded={folded}>
        {folded ? (
          <button
            ref={pillRef}
            type="button"
            aria-expanded={false}
            onClick={() => fold(false, true)}
            className="inline-flex h-9 w-max shrink-0 items-center gap-2 rounded-full p-1.5 pr-3.5 transition-colors duration-150 hover:bg-hover"
          >
            <span className="flex -space-x-1.5">
              {asks.map(([Icon, label]) => (
                <span key={label} className="flex rounded-chip ring-2 ring-surface">
                  <Tile>
                    <Icon size={14} />
                  </Tile>
                </span>
              ))}
            </span>
            <span className="text-[12.5px] font-medium whitespace-nowrap">帮我选打印方案</span>
          </button>
        ) : (
          <section aria-label={title} className="prc-ask-card">
            <div>
              <h2>{title}</h2>
              <Button
                variant="ghost"
                size="icon"
                aria-label="收起建议"
                aria-expanded
                onClick={() => fold(true, true)}
              >
                <ChevronDown />
              </Button>
            </div>
            <p>
              {startsWithModel && material
                ? '可选材料有 ' + material.material + ' ' + material.color + '。'
                : ''}
              选项会填入输入框，可继续修改。
            </p>
            <div>
              {asks.map(([Icon, label, prompt], i) => (
                <Button
                  key={label}
                  ref={i === 0 ? primaryRef : undefined}
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    append(prompt)
                    fold(true, false)
                  }}
                >
                  <Icon />
                  {label}
                </Button>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  )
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
  const [drafts] = useState(createDraftBuffer)
  const [recovering, setRecovering] = useState(false)
  const parked = drafts.list()
  // Keep the submit form intact when reading a different conversation.
  const [context, setContext] = useState(() => ({
    ...initial,
    private: initial?.private === true || boot?.private === true,
    message: '',
    chatDraft: undefined,
  }))
  const title = temporary ? '临时对话' : rows.find((r) => r.id === current)?.title || '新对话'
  useEffect(() => {
    if (initial?.chatDraft || initial?.message)
      setInitial((prev) => ({ ...prev, message: '', chatDraft: undefined }))
  }, [])
  const [localModels, setLocalModels] = useState([])
  // Only a blank thread inherits the server default. A restored draft owns its channel.
  const [defaultProvider, setDefaultProvider] = useState('local')
  const preferenceKey = user.historyId ? 'printroom:local-only:' + user.historyId : null
  const [preference, setPreference] = useState(() => {
    try {
      if (preferenceKey && sessionStorage.getItem(preferenceKey) === '1') return 'local'
    } catch {
      /* Storage may be disabled. The page-level choice still applies. */
    }
    return null
  })
  const [selection, setSelection] = useState(() => {
    if (initial?.chatDraft?.provider === 'default') return null
    if (initial?.chatDraft || initial?.message || initial?.draft || initial?.fromSubmit)
      return initial?.chatDraft?.provider || 'local'
    if (boot?.messages.length) return preference || boot.messages.at(-1).provider || 'local'
    return null
  })
  const provider = selection ?? preference ?? defaultProvider
  function setProvider(id) {
    if (request.current || !providers.includes(id)) return
    setSelection(id)
    setPreference(id)
    try {
      // Persist only an opt-out, never consent to send text to a remote service.
      if (preferenceKey) {
        if (id === 'local') sessionStorage.setItem(preferenceKey, '1')
        else sessionStorage.removeItem(preferenceKey)
      }
    } catch {
      /* Keep the in-memory preference. */
    }
  }
  const [providers, setProviders] = useState([])
  const [providerError, setProviderError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [refreshingProviders, setRefreshingProviders] = useState(false)
  const [providerStatus, setProviderStatus] = useState('')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  // Only the active response mounts ModelViewer, including when a thread is restored.
  const [preview, setPreview] = useState(() => latestPreview(boot?.messages))
  const [dock, setDock] = useState(null)
  const [canDock, setCanDock] = useState(false)
  useLayoutEffect(() => {
    const query = window.matchMedia(
      '(min-width: ' + (collapsed ? 1040 : 1240) + 'px) and (min-height: 560px)',
    )
    function resize() {
      setCanDock(query.matches)
      if (!query.matches) setDock(null)
    }
    resize()
    query.addEventListener('change', resize)
    return () => query.removeEventListener('change', resize)
  }, [collapsed])
  const showInline = useMemo(
    () => (key) => {
      setDock(null)
      setPreview(key)
    },
    [],
  )
  function closePanel() {
    const trigger = dock?.trigger
    setDock(null)
    requestAnimationFrame(() => {
      if (trigger?.isConnected) trigger.focus({ preventScroll: true })
    })
  }
  const [dragging, setDragging] = useState(false)
  const [pending, setPending] = useState(null)
  const {
    scrollRef,
    contentRef,
    scrollToBottom,
    stopScroll,
    isAtBottom,
    isNearBottom,
    state: scrollState,
  } = useStickToBottom({
    initial: 'instant',
    resize: 'instant',
  })
  const [codexMode, setCodexMode] = useState(null)
  const labels = useMemo(
    () => (codexMode === 'cli' ? { ...sources, codex: '本机 Codex' } : sources),
    [codexMode],
  )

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
        if (attempt > 0) {
          // Refresh capabilities, not consent. Keep the old route for any draft opened during this request.
          setSelection((current) => {
            const pinned = current ?? preference ?? defaultProvider
            if (!list.includes(pinned) || (pinned === 'codex' && result.codexMode !== codexMode)) return ''
            return pinned
          })
          setProviderStatus('已刷新，当前可用 ' + list.length + ' 项')
        }
        setCodexMode(result.codexMode)
        setProviders(list)
        setDefaultProvider(
          result.defaultProvider === 'codex' &&
            result.codexMode === 'cli' &&
            user.role === 'admin' &&
            list.includes('codex')
            ? 'codex'
            : 'local',
        )
        setProviderError(false)
      })
      .catch(() => {
        if (!active) return
        if (providers.length) setProviderStatus('刷新失败，已保留原列表。请稍后重试。')
        else setProviderError(true)
      })
      .finally(() => {
        if (active) setRefreshingProviders(false)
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
  function latest(event) {
    const animate = event && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    void scrollToBottom({ animation: animate ? { damping: 0.8, stiffness: 0.15, mass: 1 } : 'instant' })
    if (event?.detail === 0) scrollRef.current?.focus({ preventScroll: true })
  }
  // Detach before assistant-ui commits the response and its lazy viewer changes height.
  // Keep a previous manual scroll, otherwise align the new question with the top edge.
  useLayoutEffect(() => {
    if (pending || !focusAfter.current || error || (scrollState?.escapedFromLock && !scrollState.isAtBottom))
      return
    const pane = scrollRef.current
    if (!pane) return
    stopScroll()
    let frame,
      attempts = 0
    const cancel = () => cancelAnimationFrame(frame)
    function align() {
      const question = contentRef.current?.querySelector('[data-turn="' + messages.at(-2)?.key + '"]')
      if (!question && ++attempts < 5) {
        frame = requestAnimationFrame(align)
        return
      }
      if (!question) return
      const distance = question.getBoundingClientRect().top - pane.getBoundingClientRect().top
      const offset = Math.max(0, question.offsetHeight - pane.clientHeight * 0.45)
      pane.scrollTop = messages.length === 2 && !offset ? 0 : pane.scrollTop + distance + offset - 16
    }
    frame = requestAnimationFrame(align)
    const events = ['wheel', 'touchstart', 'keydown', 'pointerdown']
    for (const event of events) pane.addEventListener(event, cancel, { passive: true })
    return () => {
      cancel()
      for (const event of events) pane.removeEventListener(event, cancel)
    }
  }, [messages, pending, error, stopScroll, scrollRef, contentRef, scrollState])
  useEffect(() => {
    if (pending) latest()
    if (focusAfter.current && !pending) {
      if (
        !window.matchMedia('(pointer: coarse)').matches &&
        (document.activeElement === document.body || document.activeElement === composer.current)
      )
        composer.current?.focus({ preventScroll: true })
      focusAfter.current = false
    }
  }, [messages, pending, error])
  function attach(value) {
    setFile(null)
    setUnresolved(null)
    setModel(value)
    setError('')
  }
  function addModel(value) {
    setLocalModels((prev) => [value, ...prev.filter((x) => x.id !== value.id)])
  }
  function storeModel(value, select = true) {
    if (select) attach(value)
    addModel(value)
    Promise.resolve(refresh()).catch(() => setError('模型已保存，库存刷新失败。'))
  }

  const [unresolved, setUnresolved] = useState(boot?.missingModel ? boot.modelId : null)
  const batch = useUploads({
    api,
    refresh,
    request,
    model,
    file,
    setFile,
    setBusy,
    setError,
    setNotice,
    attach,
    storeModel,
    addModel,
    notify: props.notify,
  })
  const hasFiles = !!file || batch.items.length > 0
  const pendingFiles = hasFiles || drafts.hasFiles()
  const [regenerate, setRegenerate] = useState(null)
  const [replace, setReplace] = useState(null)
  useEffect(() => {
    if (!pendingFiles && !batch.running) return
    function warn(event) {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [pendingFiles, batch.running])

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
  function protect(callback, leavingPage = false) {
    if ((temporary && (messages.length || hasFiles || text.trim())) || (leavingPage && pendingFiles)) {
      setAction(null)
      setDrawer(false)
      setLeaving(() => callback)
    } else callback()
  }
  function choose(id, nextTemporary = false, confirmed = false, recovered) {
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
    if (!current || store.get(current)) {
      drafts.park(
        current,
        { file, text, model, unresolved, context, provider, uploads: batch.items },
        temporary,
      )
    }
    // Only an explicit recovery can attach a file to a brand-new conversation.
    const savedDraft = recovered || (id && !nextTemporary ? drafts.take(id) : undefined)
    setModel(savedDraft ? savedDraft.model : next?.model || null)
    setUnresolved(savedDraft ? savedDraft.unresolved : next?.missingModel ? next.modelId : null)
    setMessages(next?.messages || [])
    setTemporary(!!nextTemporary)
    if (!nextTemporary) store.select(id)
    setScope((v) => v + 1)
    setCurrent(id)
    setText(savedDraft?.text || '')
    setFile(savedDraft?.file || null)
    batch.restore(savedDraft?.uploads)
    setContext({
      ...savedDraft?.context,
      private: savedDraft?.context?.private === true || next?.private === true,
    })
    setSelection(
      preference === 'local'
        ? 'local'
        : savedDraft
          ? savedDraft.provider || 'local'
          : next
            ? next.messages.at(-1)?.provider || 'local'
            : null,
    )
    showInline(latestPreview(next?.messages))
    setError('')
    setNotice('')
    requestAnimationFrame(() => {
      if (next?.messages.length) latest()
      if (!mobile) composer.current?.focus({ preventScroll: true })
    })
  }
  function recoverDraft(key) {
    if (request.current || temporary || current) return
    const value = drafts.recover(key)
    if (!value) return
    setRecovering(false)
    choose(null, false, false, value)
  }
  function newChat(isTemporary = false) {
    choose(null, isTemporary === true)
  }
  function discard(id) {
    drafts.discard(id)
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
    if (request.current || refreshingProviders) return
    setSelection(provider)
    setRefreshingProviders(true)
    setProviderStatus('')
    setProviderError(false)
    setAttempt((n) => n + 1)
  }
  function retry(index) {
    const original = messages[index - 1]
    const channel = original?.provider
    if (request.current || original?.role !== 'user') return
    if (original.missingModel) return setError('原附件已不可用。请编辑问题并重新选择模型。')
    if (!providers.includes(channel)) return setError('原助手暂不可用。请编辑问题并选择新的助手。')
    if (channel === 'codex' && original.codexMode !== codexMode)
      return setError('Codex 连接方式已变化。请编辑原问题，检查内容并重新选择助手。')
    if (hasFiles) return setError('请先处理输入框中的待上传文件。')
    setRegenerate({ index, original, channel })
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
  function append(prompt) {
    const next = text ? text.trimEnd() + '\n' + prompt : prompt
    if (next.length > 2000) return setError('加入后将超过 2000 字，请缩短内容后再试。')
    setText(next)
    setNotice('')
    setError('')
    composer.current?.focus()
    requestAnimationFrame(() => composer.current?.setSelectionRange?.(next.length, next.length))
  }
  useEffect(() => {
    function quote(event) {
      const value = event.detail?.text
      if (typeof value !== 'string' || !value.trim()) return
      if (request.current) return props.notify('请等待当前操作结束后再引用。', 'error')
      const localQuote =
        event.detail.provider &&
        (event.detail.provider !== provider || (provider === 'codex' && event.detail.codexMode !== codexMode))
      if (localQuote) setSelection('local')
      append(
        value
          .trim()
          .split(/\r?\n/)
          .map((line) => '> ' + line)
          .join('\n') + '\n\n',
      )
      if (localQuote) setNotice('为保护跨助手引用，已切换到本地规则。')
    }
    function paste(event) {
      if (
        event.defaultPrevented ||
        event.target?.closest?.('input,textarea,[contenteditable],[role="dialog"]')
      )
        return
      const files = event.clipboardData?.files
      if (files?.length) {
        event.preventDefault()
        batch.stageFiles(files)
      }
    }
    window.addEventListener('printroom:quote', quote)
    window.addEventListener('paste', paste)
    return () => {
      window.removeEventListener('printroom:quote', quote)
      window.removeEventListener('paste', paste)
    }
  })
  function pick(prompt) {
    if (text.trim() && !text.startsWith('/')) return append(prompt)
    setText(prompt)
    composer.current?.focus()
  }
  function edit(turn, confirmed = false) {
    if (!turn) return
    if (!confirmed && (text.trim() || hasFiles)) return setReplace(turn)
    batch.restore()
    setText(turn.content)
    setModel(turn.model || null)
    setFile(null)
    setUnresolved(turn.missingModel ? turn.modelId : null)
    const localEdit = provider !== turn.provider || (provider === 'codex' && turn.codexMode !== codexMode)
    setNotice(localEdit ? '已复制到本地规则，原消息会保留。' : '已复制到输入框。修改后发送，原消息会保留。')
    setSelection(localEdit ? 'local' : turn.provider)
    composer.current?.focus()
  }
  function stage(f) {
    if (f) batch.stageFiles([f])
  }
  async function send(e, submittedText, retryTurn) {
    e?.preventDefault?.()
    if (batch.items.length) {
      batch.show(true)
      return
    }
    const content =
      (submittedText ?? text).trim() ||
      (file || (model && !inlineModel) ? '请检查模型尺寸，给出打印建议。' : '')
    const channel = retryTurn?.channel || provider
    if (!content || request.current || !providers.includes(channel) || (unresolved && !retryTurn)) return
    if (content.length > 2000) return setError('请输入不超过 2000 字的消息。')
    const control = new AbortController()
    request.current = control
    let source = retryTurn ? retryTurn.original.model : model
    setError('')
    setNotice('')
    if (!retryTurn) setText('')
    focusAfter.current = true
    const turn = { role: 'user', content, model: file || source, provider: channel, key: messages.length }
    setPending(turn)
    try {
      if (file) {
        setBusy('upload')
        source = await uploadModel(api, file, control.signal)
        if (control.signal.aborted) throw Error()
        storeModel(source)
      }
      setBusy('send')
      // Older clients stored the requested channel even for questions handled locally.
      // Exclude those turns, including legacy Codex turns with an unknown CLI/API route.
      const scoped =
        channel === 'local'
          ? messages
          : messages.map((turn, i) => {
              const reply = turn.role === 'user' ? messages[i + 1] : turn
              if (reply?.provider !== channel || (channel === 'codex' && reply.codexMode !== codexMode))
                return { ...turn, provider: 'local' }
              return turn
            })
      const { history, settings } = conversationInput({
        messages: scoped,
        context,
        source,
        channel,
        materials: data.materials,
        until: retryTurn ? retryTurn.index - 1 : undefined,
      })
      const result = await api('/api/chat', {
        method: 'POST',
        signal: control.signal,
        body: {
          message: content,
          modelId: source?.id,
          provider: channel,
          ...(channel === 'codex' && codexMode && { codexMode }),
          history,
          settings,
        },
      })
      if (control.signal.aborted) throw Error()
      if (result.model) storeModel(result.model, !retryTurn)
      const route = { provider: result.provider || channel }
      if (route.provider === 'codex') route.codexMode = result.codexMode || codexMode
      const next = [
        ...messages,
        { ...turn, ...route, model: source },
        {
          key: turn.key + 1,
          role: 'assistant',
          content: result.reply,
          ...route,
          localReason: route.provider === 'local' ? result.localReason : undefined,
          warning: result.warning,
          model: result.model,
          modelOperation: result.modelOperation,
          sourceModel: source,
          settings: result.settings,
        },
      ]
      setPreview(result.model || source ? turn.key + 1 : null)
      setMessages(next)
      if (!temporary) {
        const active = resultingModel({ retryTurn, current: model, generated: result.model, source })
        const id = store.save({
          id: current,
          messages: next,
          model: active,
          private: context.private === true || context.draft?.private === true,
        })
        setCurrent(id)
        syncHistory()
      }
    } catch (err) {
      if (!retryTurn) setText(content)
      setError(
        control.signal.aborted
          ? '已停止等待。已生成的模型可在「我的模型」查找。'
          : labels[channel] + ' · ' + (err.message || '请求未完成，请重试。'),
      )
      if (control.signal.aborted && composer.current) Promise.resolve(refresh()).catch(() => {})
    } finally {
      request.current = null
      setPending(null)
      setBusy('')
    }
  }
  function apply(entry) {
    protect(() => openDraft(entry), true)
  }
  function openDraft(entry) {
    const original =
      entry.key == null ? null : messages.find((m) => m.role === 'assistant' && m.key === entry.key)
    setInitial(submissionDraft({ context, entry, original, materials: data.materials }))
    navigate('submit')
  }

  const chat = {
    ...props,
    user,
    navigate: (...args) => protect(() => navigate(...args), true),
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
    sources: labels,
    codexMode,
    providerError,
    refreshingProviders,
    providerStatus,
    retryProvider,
    messages,
    pending,
    busy,
    preview: dock || batch.visible ? null : preview,
    setPreview: showInline,
    canDock,
    dockId: dock?.id,
    dockModel(id, key, trigger) {
      if (dock?.id === id) return closePanel()
      setPreview(key)
      setDock({ id, trigger })
    },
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
    stageFiles: batch.stageFiles,
    previewFile: batch.previewFile,
    uploadCount: batch.items.length,
    openUploads: () => batch.show(true),
    uploadBlocking: batch.items.length > 0,
    text,
    setText,
    composer,
    pick,
    append,
    useSource(value) {
      if (!value?.id || request.current || hasFiles) return
      attach(value)
      setNotice('已选用「' + value.name + '」。发送前仍可更换模型。')
      composer.current?.focus()
    },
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
  useThreadShortcuts(chat, !!leaving || batch.visible || !!regenerate || !!replace || recovering)
  const messageList = useMessageList(chat)
  const [scrolled, setScrolled] = useState(false)
  useLayoutEffect(() => {
    setScrolled((scrollRef.current?.scrollTop ?? 0) > 4)
  }, [scope, empty, scrollRef])
  return (
    <section
      className="prc-chat bui-theme"
      data-empty={empty}
      data-docked={!!dock}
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
        if (!busy && !batch.visible && e.dataTransfer.types.includes('Files'))
          batch.stageFiles(e.dataTransfer.files)
      }}
    >
      <Sidebar chat={chat} />
      <RuntimeProvider key={scope} chat={chat}>
        <ThreadPrimitive.Root asChild>
          <section className="prc-main" aria-label={title} data-scrolled={scrolled && !empty}>
            <Toolbar chat={chat} />
            {!empty && (
              <ThreadPrimitive.Viewport
                asChild
                autoScroll={false}
                scrollToBottomOnRunStart={false}
                scrollToBottomOnInitialize={false}
                scrollToBottomOnThreadSwitch={false}
              >
                <div
                  className="prc-scroll"
                  ref={scrollRef}
                  onScroll={(event) => setScrolled(event.currentTarget.scrollTop > 4)}
                  onKeyDown={(event) => {
                    if (
                      event.target !== event.currentTarget ||
                      event.defaultPrevented ||
                      event.isComposing ||
                      event.altKey ||
                      event.shiftKey
                    )
                      return
                    if (event.key === 'End') {
                      event.preventDefault()
                      latest()
                    } else if (event.key === 'Home') {
                      event.preventDefault()
                      stopScroll()
                      event.currentTarget.scrollTop = 0
                    }
                  }}
                  role="log"
                  aria-label="对话记录"
                  tabIndex={0}
                >
                  <div className="prc-thread" ref={contentRef}>
                    {messageList}
                  </div>
                </div>
              </ThreadPrimitive.Viewport>
            )}
            <div className="prc-dock">
              {empty && (
                <header className="prc-hero">
                  <AssistantAvatar provider={provider} size={48} />
                  <h1>
                    {temporary ? '临时对话' : model || file ? '想怎样调整这个模型？' : '今天想打印什么？'}
                  </h1>
                </header>
              )}
              {!isAtBottom && !isNearBottom && !empty && (
                // Lobe UI src/chat/BackBottom/BackBottom.tsx · MIT. Use the thread scroll controller.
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
              {!providerError && providers.length > 0 && !providers.includes(provider) && (
                <p role="alert" className="prc-warning">
                  助手连接已变化，请在顶部选择助手后再发送。
                </p>
              )}
              {temporary && <p className="prc-status">此对话不记入历史。上传和生成的模型仍保存在模型库。</p>}
              {batch.items.length > 0 && (
                <Button className="prc-uploads" variant="outline" size="sm" onClick={chat.openUploads}>
                  <Box />
                  处理 {batch.items.length} 个模型 · 选择本次附件
                </Button>
              )}
              {empty && !temporary && parked.length > 0 && (
                <Button
                  className="prc-uploads"
                  variant="outline"
                  size="sm"
                  onClick={() => setRecovering(true)}
                >
                  取回未发送草稿（{parked.length}）
                </Button>
              )}
              <Composer chat={chat} />
              {empty && !temporary && !hasFiles && <AgentAsk chat={chat} append={append} />}
            </div>
            <p
              className="prc-note"
              role="status"
              data-online={provider !== 'local' && providers.includes(provider)}
            >
              {provider !== 'local' && providers.includes(provider)
                ? (provider === 'codex' && codexMode === 'cli'
                    ? '通过本机 Codex'
                    : provider === 'codex'
                      ? '通过 OpenAI API'
                      : '通过 Anthropic API') + ' 在线处理文字与打印摘要，不发送模型文件。'
                : '请核对模型与参数，确认提交后才会排队。'}
            </p>
          </section>
        </ThreadPrimitive.Root>
      </RuntimeProvider>
      {dock && canDock && (
        <PreviewPanel
          id={dock.id}
          messages={messages}
          volume={data.catalog?.active?.volume}
          paused={batch.visible}
          onChange={(id) => setDock({ ...dock, id })}
          onClose={closePanel}
          actions={
            <ActionIconGroup
              variant="borderless"
              items={[{ icon: X, key: 'close', label: '关闭右侧预览', onClick: closePanel }]}
            />
          }
        />
      )}
      <History chat={chat} />
      <Dialog open={recovering} onOpenChange={setRecovering}>
        <DialogPopup className="overflow-y-auto overscroll-contain">
          <DialogHeader>
            <DialogTitle>取回未发送草稿</DialogTitle>
            <DialogDescription>
              草稿仅在此页面暂存。选择一份恢复文字和附件，不会自动上传或发送。当前草稿会留在此列表。
            </DialogDescription>
          </DialogHeader>
          <div className="prc-recover">
            {parked.map((item) => (
              <div key={item.key}>
                <span>{item.name}</span>
                <small>{item.count ? item.count + ' 个附件' : '仅文字'}</small>
                <Button size="sm" variant="outline" onClick={() => recoverDraft(item.key)}>
                  取回
                </Button>
              </div>
            ))}
          </div>
        </DialogPopup>
      </Dialog>
      {dragging && !batch.visible && <div className="prc-drop">松开以添加模型 · STL、OBJ、3MF</div>}
      {batch.visible && <Uploads batch={batch} previous={model} clearPreview={() => showInline(null)} />}
      <Dialog
        open={!!replace || !!regenerate}
        onOpenChange={(open) => {
          if (!open) {
            setReplace(null)
            setRegenerate(null)
          }
        }}
      >
        <DialogPopup>
          <DialogHeader>
            <DialogTitle>{replace ? '替换当前草稿？' : '重新生成回复？'}</DialogTitle>
            <DialogDescription>
              {replace
                ? '将替换未发送的文字和待上传文件，已入库的模型不受影响。'
                : '向 ' +
                  (labels[regenerate?.channel] || '原助手') +
                  ' 发送原问题、模型尺寸和此前最多 8 条同一助手的消息。' +
                  (regenerate?.channel === 'codex' && codexMode === 'cli'
                    ? '文字交由官方 Codex 处理，不传模型文件。'
                    : '新回复会添加到对话末尾。')}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>取消</DialogClose>
            <Button
              onClick={() => {
                if (replace) {
                  edit(replace, true)
                  setReplace(null)
                } else if (regenerate) {
                  setRegenerate(null)
                  send(undefined, regenerate.original.content, regenerate)
                }
              }}
            >
              {replace ? '替换草稿' : '确认重新生成'}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
      <Dialog
        open={!!leaving}
        onOpenChange={(open) => {
          if (!open) setLeaving(null)
        }}
      >
        <DialogPopup className="overflow-y-auto overscroll-contain">
          <DialogHeader>
            <DialogTitle>{temporary ? '离开临时对话？' : '放弃待上传文件？'}</DialogTitle>
            <DialogDescription>
              {temporary ? '此处的消息和草稿无法恢复。' : '尚未入库的文件将从本页移除。'}
              已上传或生成的模型仍保留在模型库。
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
