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
import { Flexbox } from '@lobehub/ui/es/Flex/index'
import { AssistantRuntimeProvider, ThreadPrimitive, useExternalStoreRuntime } from '@assistant-ui/react'
import { X, Box, Clock3, Layers, RotateCcw, SlidersHorizontal } from 'lucide-react'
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
import { Welcome } from './chat/Welcome'
import { branchFrom, versionOptions, switchVersion, versionState } from './chat/versions.mjs'
import Sidebar from './chat/Sidebar'
import History from './chat/History'
import Composer from './chat/Composer'
import Thread from './chat/Thread'
import Toolbar from './chat/Toolbar'
import { ActionIconGroup } from './chat/AttachmentPromptBar'
import { PreviewPanel, TopicPanel } from './ui/ChatParts'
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
  return last?.role === 'assistant' && (last.model || last.modelId || last.sourceModel || last.sourceModelId)
    ? last.key
    : null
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
      progressLabel: chat.progressLabel,
      speechReady,
      notify: (...args) => actions.current.notify(...args),
      apply: (entry) => actions.current.apply(entry),
      edit: (entry) => actions.current.edit(entry),
      revise: (...args) => actions.current.revise(...args),
      versionAt(index) {
        const v = chat.versionAt(index)
        if (!v) return null
        return {
          ...v,
          prev: v.prev && (() => actions.current.versionAt(index)?.prev?.()),
          next: v.next && (() => actions.current.versionAt(index)?.next?.()),
        }
      },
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
    chat.versions,
    chat.sources,
    chat.progressLabel,
    chat.dockId,
    chat.canDock,
  ])
}

function PlainFrame({ children }) {
  return children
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
    const active = store.list().filter((r) => !r.archived)
    setRows(active)
    setDock((prev) => (prev?.topicId && !active.some((row) => row.id === prev.topicId) ? null : prev))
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
  const [versions, setVersions] = useState(() => versionState(boot))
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
      const target = trigger?.isConnected ? trigger : composer.current
      target?.focus({ preventScroll: true })
    })
  }
  const [dragging, setDragging] = useState(false)
  const [progressLabel, setProgressLabel] = useState('')
  const [pending, setPending] = useState(null)
  const [failedEdit, setFailedEdit] = useState(null)
  // The accepted path remains untouched until the response arrives. Render only
  // the prefix the edited question belongs to, never the superseded replies.
  const revising = !!pending && pending.key < messages.length
  const visibleMessages = useMemo(
    () => (revising ? messages.slice(0, pending.key) : messages),
    [messages, pending, revising],
  )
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
    void scrollToBottom({
      animation: animate ? { damping: 0.8, stiffness: 0.15, mass: 1 } : 'instant',
    })
    if (event?.detail === 0) scrollRef.current?.focus({ preventScroll: true })
  }
  // Detach before assistant-ui commits the response and its lazy viewer changes height.
  // Keep manual scroll. Read a model reply from its heading so the controls fit when possible.
  useLayoutEffect(() => {
    if (pending || !focusAfter.current || error || (scrollState?.escapedFromLock && !scrollState.isAtBottom))
      return
    const pane = scrollRef.current
    if (!pane) return
    stopScroll()
    let frame,
      attempts = 0
    const modelTurn = latestPreview(messages)
    const anchorKey = modelTurn ?? messages.at(-2)?.key
    let observer, timeout
    const cancel = () => {
      cancelAnimationFrame(frame)
      observer?.disconnect()
      clearTimeout(timeout)
    }
    function align() {
      const anchor = contentRef.current?.querySelector('[data-turn="' + anchorKey + '"]')
      if (!anchor && ++attempts < 5) {
        frame = requestAnimationFrame(align)
        return
      }
      if (!anchor) return
      const top = anchor.getBoundingClientRect().top
      const distance = top - pane.getBoundingClientRect().top
      if (modelTurn != null) {
        // The loaded canvas can be taller than its placeholder. Refit once it settles,
        // never skip the start of a long answer or track later changes to the draft.
        const card = anchor.querySelector('.bcp-draft') || anchor
        const spare = pane.clientHeight - (card.getBoundingClientRect().bottom - top)
        pane.scrollTop += distance - Math.max(0, Math.min(16, spare / 2))
        if (!observer) {
          observer = new ResizeObserver(align)
          observer.observe(anchor)
          observer.observe(pane)
          timeout = setTimeout(() => observer.disconnect(), 1500)
        }
        return
      }
      const offset = Math.max(0, anchor.offsetHeight - pane.clientHeight * 0.45)
      pane.scrollTop = messages.length === 2 && !offset ? 0 : pane.scrollTop + distance + offset - 16
    }
    frame = requestAnimationFrame(align)
    const events = ['wheel', 'touchstart', 'keydown', 'pointerdown']
    const region = rootRef.current || pane
    for (const event of events) region.addEventListener(event, cancel, { passive: true })
    return () => {
      cancel()
      for (const event of events) region.removeEventListener(event, cancel)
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
    if (
      (temporary && (messages.length || hasFiles || text.trim())) ||
      (leavingPage && (pendingFiles || text.trim() || parked.length))
    ) {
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
    const hit = typeof nextTemporary === 'number' ? nextTemporary : null
    if (hit != null) nextTemporary = false
    if (id && current === id) {
      if (hit != null) {
        // The current UI may retain turns already trimmed from the searchable history.
        const saved = store.get(id)
        if (saved && hit >= 0 && hit < saved.messages.length)
          locate(messages.length - saved.messages.length + hit)
      }
      return
    }
    const next = id ? store.get(id, models) : null
    if (id && !next) {
      syncHistory()
      return props.notify('这条对话已不存在。', 'error')
    }
    if (!current || store.get(current)) {
      drafts.park(
        current,
        {
          file,
          text,
          model,
          unresolved,
          context,
          provider,
          uploads: batch.items,
        },
        temporary,
      )
    }
    // Only an explicit recovery can attach a file to a brand-new conversation.
    const savedDraft = recovered || (id && !nextTemporary ? drafts.take(id) : undefined)
    setModel(savedDraft ? savedDraft.model : next?.model || null)
    setUnresolved(savedDraft ? savedDraft.unresolved : next?.missingModel ? next.modelId : null)
    setFailedEdit(null)
    setVersions(versionState(next))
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
      if (hit != null) return locate(hit)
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
  function locate(key) {
    if (!Number.isSafeInteger(key)) return
    let tries = 0
    function scroll() {
      const pane = scrollRef.current
      const entry = contentRef.current?.querySelector('[data-turn="' + key + '"]')
      if (!entry || !pane) {
        if (++tries < 6) requestAnimationFrame(scroll)
        return
      }
      stopScroll()
      pane.scrollTop += entry.getBoundingClientRect().top - pane.getBoundingClientRect().top - 18
      pane.focus({ preventScroll: true })
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches)
        entry.animate?.([{ backgroundColor: 'var(--soft)' }, { backgroundColor: 'transparent' }], {
          duration: 1200,
        })
    }
    requestAnimationFrame(scroll)
  }
  function savePath(next, state, active) {
    setMessages(next)
    setVersions(state)
    if (!temporary) {
      const id = store.save({
        id: current,
        messages: next,
        ...state,
        model: active,
        private: context.private === true || context.draft?.private === true,
      })
      setCurrent(id)
      syncHistory()
    }
  }

  function versionAt(index) {
    const options = versionOptions(versions, messages, index)
    if (!options) return null
    const change = (path) => () => {
      if (!path || request.current) return
      // An open draft and its attachment are independent of the conversation viewport.
      const state = switchVersion(versions, messages, model?.id ?? unresolved, path)
      const byId = new Map(models.map((m) => [m.id, m]))
      const next = path.messages.map((turn) => {
        const item = byId.get(turn.model?.id ?? turn.modelId)
        const source = byId.get(turn.sourceModel?.id ?? turn.sourceModelId)
        return {
          ...turn,
          model: item,
          sourceModel: source,
          modelId: turn.model?.id ?? turn.modelId,
          sourceModelId: turn.sourceModel?.id ?? turn.sourceModelId,
          missingModel: !item && !!(turn.model || turn.modelId),
          missingSourceModel: !source && !!(turn.sourceModel || turn.sourceModelId),
        }
      })
      const keepDraft =
        text.trim() ||
        hasFiles ||
        unresolved ||
        model?.id !== (messages.at(-1)?.model || messages.at(-1)?.sourceModel)?.id
      const active = keepDraft ? model : byId.get(path.modelId)
      if (!keepDraft) {
        setModel(active || null)
        setUnresolved((!active && path.modelId) || null)
      }
      savePath(
        next,
        state,
        active ||
          ((keepDraft ? unresolved : path.modelId) ? { id: keepDraft ? unresolved : path.modelId } : null),
      )
      setScope((v) => v + 1)
      setFailedEdit(null)
      showInline(latestPreview(next))
      setError('')
      setNotice(keepDraft ? '已切换版本，当前草稿及附件不变。' : '')
      locate(next[index]?.key)
    }
    return {
      index: options.index,
      count: options.count,
      disabled: !!busy,
      prev: options.prev && change(options.prev),
      next: options.next && change(options.next),
    }
  }
  function revise(index, content) {
    if (typeof content !== 'string' || !content.trim() || content.trim().length > 2000) {
      setError('请输入 1 到 2000 字的消息。')
      return false
    }
    return retry(index + 1, content.trim()) === true
  }
  function retry(index, revision) {
    const original = messages[index - 1]
    const channel = original?.provider
    if (request.current || original?.role !== 'user') return
    if (original.missingModel) return setError('原附件已不可用。请编辑问题并重新选择模型。')
    if (!providers.includes(channel)) return setError('原助手暂不可用。请编辑问题并选择新的助手。')
    if (channel === 'codex' && original.codexMode !== codexMode)
      return setError('Codex 连接方式已变化。请编辑原问题，检查内容并重新选择助手。')
    if (hasFiles) return setError('请先处理输入框中的待上传文件。')
    if (refreshingProviders || providerError) return setError('请先检查助手连接。')
    setRegenerate({ index, original, channel, revision })
    return true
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
    setFailedEdit(null)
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
    const turn = {
      role: 'user',
      content,
      model: file || source,
      provider: channel,
      key: retryTurn ? retryTurn.index - 1 : messages.length,
    }
    setFailedEdit(null)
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
        onStage(stage) {
          if (request.current !== control || control.signal.aborted) return
          setProgressLabel(
            {
              planning: '等待 ' + labels[channel] + ' 响应',
              validating: '正在校验生成方案',
              modeling: '正在生成模型',
              saving: '正在保存模型',
            }[stage],
          )
        },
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
      const pair = [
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
      const active = resultingModel({
        retryTurn,
        current: model,
        generated: result.model,
        source,
      })
      if (retryTurn) {
        const at = retryTurn.index - 1
        const branch = branchFrom(versions, messages, model?.id ?? unresolved, at, ...pair)
        savePath(branch.messages, branch.state, active || (unresolved ? { id: unresolved } : null))
        setScope((v) => v + 1)
        showInline(result.model || source ? at + 1 : null)
        focusAfter.current = false
        locate(at)
        if (model?.id !== (result.model || source)?.id)
          setNotice('新版本已保存，输入框附件未变。要沿用新模型，请在回复中选择。')
      } else {
        setPreview(result.model || source ? turn.key + 1 : null)
        savePath([...messages, ...pair], versions, active)
      }
    } catch (err) {
      if (!retryTurn) setText(content)
      else {
        focusAfter.current = false
        if (retryTurn.revision) setFailedEdit({ ...retryTurn.original, content })
        locate(retryTurn.index - 1)
      }
      setError(
        control.signal.aborted
          ? '已停止等待。已生成的模型可在「我的模型」查找。'
          : labels[channel] + ' · ' + (err.message || '请求未完成，请重试。'),
      )
      if (control.signal.aborted && composer.current) Promise.resolve(refresh()).catch(() => {})
    } finally {
      request.current = null
      setPending(null)
      setProgressLabel('')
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

  // Topics and model previews share one dock. Never pass sibling paths, file
  // objects, or the user's unsent draft to the read-only comparison.
  const canCompare = canDock && !temporary && !mobile && !!user.historyId
  const topicId = canCompare && current !== dock?.topicId ? dock?.topicId : null
  const comparison = useMemo(() => {
    if (!topicId || !rows.some((row) => row.id === topicId)) return null
    const row = store.get(topicId, models)
    if (!row || row.archived) return null
    const summary = (file) => file && { name: file.name, dimensions: file.dimensions }
    const messages = row.messages.map(
      ({
        key,
        role,
        content,
        provider,
        codexMode,
        model,
        sourceModel,
        missingModel,
        missingSourceModel,
      }) => ({
        key,
        role,
        content,
        provider,
        codexMode,
        model: summary(model),
        sourceModel: summary(sourceModel),
        missingModel,
        missingSourceModel,
      }),
    )
    return { id: row.id, title: row.title, messages }
  }, [topicId, rows, store, models])
  const showModel = !!dock?.id && canDock && !revising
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
    locate,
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
    messages: visibleMessages,
    pending,
    progressLabel,
    busy,
    preview: dock || batch.visible ? null : preview,
    setPreview: showInline,
    canCompare,
    comparing: comparison?.id,
    compare(id, trigger) {
      if (!canCompare || busy || request.current || current === id || !rows.some((row) => row.id === id))
        return
      setDock({ topicId: id, trigger })
    },
    canDock,
    dockId: dock?.id,
    dockModel(id, key, trigger) {
      if (dock?.id === id) return closePanel()
      setPreview(key)
      setDock({ id, trigger })
    },
    apply,
    versions,
    versionAt,
    revise,
    edit,
    retry,
    scrollRef,
    contentRef,
    // Lobe UI src/chat/BackBottom/BackBottom.tsx · MIT. Reserve a toolbar slot outside the messages.
    latest,
    canJump: !isAtBottom && !isNearBottom,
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
  const Frame = empty ? Welcome : PlainFrame
  const [scrolled, setScrolled] = useState(false)
  useLayoutEffect(() => {
    setScrolled((scrollRef.current?.scrollTop ?? 0) > 4)
  }, [scope, empty, scrollRef])
  return (
    <section
      className="prc-chat bui-theme"
      data-empty={empty}
      data-docked={showModel || !!comparison}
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
      <RuntimeProvider key={revising ? 'pending-' + scope : scope} chat={chat}>
        <ThreadPrimitive.Root asChild>
          <Flexbox
            as="section"
            direction="vertical"
            allowShrink
            className="prc-main"
            aria-label={title}
            data-scrolled={scrolled && !empty}
          >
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
            <Frame chat={chat}>
              <div className="prc-dock">
                {error && (
                  <div role="alert" className="prc-warning">
                    {error}
                  </div>
                )}
                {failedEdit && (
                  <Button
                    className="prc-uploads"
                    variant="outline"
                    size="sm"
                    onClick={() => edit(failedEdit)}
                  >
                    取回修改后的问题
                  </Button>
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
                {temporary && (
                  <p className="prc-status">此对话不记入历史。上传和生成的模型仍保存在模型库。</p>
                )}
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
            </Frame>
          </Flexbox>
        </ThreadPrimitive.Root>
      </RuntimeProvider>
      {comparison && (
        <TopicPanel
          key={comparison.id}
          row={comparison}
          sources={labels}
          busy={!!busy}
          close={closePanel}
          open={() => choose(comparison.id)}
        />
      )}
      {showModel && (
        <PreviewPanel
          id={dock.id}
          messages={messages}
          materials={data.materials}
          volume={data.catalog?.active?.volume}
          paused={batch.visible}
          onChange={(id) => setDock({ ...dock, id })}
          onClose={closePanel}
          actions={
            <ActionIconGroup
              variant="borderless"
              items={[
                {
                  icon: X,
                  key: 'close',
                  label: '关闭右侧预览',
                  onClick: closePanel,
                },
              ]}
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
            <DialogTitle>
              {replace ? '替换当前草稿？' : regenerate?.revision ? '发送修改后的提问？' : '重新生成回复？'}
            </DialogTitle>
            <DialogDescription>
              {replace
                ? '将替换未发送的文字和待上传文件，已入库的模型不受影响。'
                : '向 ' +
                  (labels[regenerate?.channel] || '原助手') +
                  (regenerate?.revision ? ' 发送修改后的问题' : ' 发送原问题') +
                  '、模型尺寸和此前最多 8 条同一助手的消息。' +
                  (regenerate?.channel === 'codex' && codexMode === 'cli'
                    ? '文字交由官方 Codex 处理，不传模型文件。'
                    : regenerate?.channel === 'local'
                      ? ''
                      : '文字将联网处理，不上传模型文件。') +
                  '可在消息上切回原对话。' +
                  (versions.alternatives.length >= 8 ? '版本已满，将移除最早留存的非当前版本。' : '')}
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
                  send(undefined, regenerate.revision ?? regenerate.original.content, regenerate)
                }
              }}
            >
              {replace ? '替换草稿' : regenerate?.revision ? '确认发送' : '确认重新生成'}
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
            <DialogTitle>{temporary ? '离开临时对话？' : '离开并放弃草稿？'}</DialogTitle>
            <DialogDescription>
              {temporary ? '此处的消息和草稿无法恢复。' : '未发送的文字与待上传文件将从本页移除。'}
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
