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
import ComparisonTable from '@lobehub/ui/es/ComparisonTable/ComparisonTable'
import { AssistantRuntimeProvider, ThreadPrimitive, useExternalStoreRuntime } from '@assistant-ui/react'
import { X, Box, Clock3, Layers, RotateCcw, SlidersHorizontal, ChevronDown } from 'lucide-react'
import { Button } from './upstream/coss/ui/button'
import { Popover, PopoverTrigger, PopoverPopup, PopoverTitle } from './upstream/coss/ui/popover'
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
import { useRailCollapsed } from './navigation.mjs'
import { createChatHistory, modelPreview } from './chat-history.mjs'
import { Welcome } from './chat/Welcome'
import {
  branchFrom,
  versionOptions,
  switchVersion,
  versionState,
  resolveVersionModels,
} from './chat/versions.mjs'
import Sidebar from './chat/Sidebar'
import History, { SyncStatus } from './chat/History'
import Composer from './chat/Composer'
import Thread from './chat/Thread'
import Toolbar from './chat/Toolbar'
import { ActionIconGroup } from './chat/AttachmentPromptBar'
import { PreviewPanel, TopicPanel } from './ui/ChatParts'
import { Uploads, useUploads, uploadModel, validateFile } from './chat/Uploads'
import {
  createDraftBuffer,
  conversationInput,
  submissionDraft,
  resultingModel,
  previewTarget,
  restoredChoice,
  resolvedChoice,
} from './chat/draft.mjs'
import { revisionAttachment } from './chat/question-editor.mjs'
import { resultChoice } from './chat/reply.mjs'
import './Chat.css'

const sources = { local: '本地规则', codex: 'Codex', claude: 'Claude' }

const examples = [
  [Box, '生成模型', '做一个 40×18×2 mm 的蓝色标签，孔径 4 mm'],
  [Layers, '搭配颜色', '有哪些颜色可以打印？现在上盘了哪些？'],
  [SlidersHorizontal, '调整参数', '用白色 PLA，层高 0.16，填充 20%，打印 2 份，要支撑'],
  [Clock3, '看看排期', '现在提交任务要排多久？'],
]

// assistant-ui WebSpeechSynthesisAdapter, narrowed to an installed local voice.
function useLocalSpeech(scope, provider, blocked, setNotice) {
  const [listening, setListening] = useState(false)
  const [mode, setMode] = useState('')
  const playback = useRef(null)
  const armed = useRef(false)
  function stop() {
    armed.current = false
    setMode('')
    const previous = playback.current
    playback.current = null
    previous?.cancel()
  }
  useLayoutEffect(() => {
    function hide() {
      if (document.hidden) stop()
    }
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('pagehide', stop)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('pagehide', stop)
      stop()
      setListening(false)
    }
  }, [scope, blocked])
  useLayoutEffect(() => {
    if (armed.current) stop()
  }, [provider])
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
  const adapters = useMemo(() => {
    if (!voice || listening) return undefined
    function speak(text) {
      stop()
      const session = speakLocally(voice, text)
      playback.current = session
      session.subscribe(() => {
        if (playback.current !== session) return
        playback.current = null
        setMode('')
        if (session.status.reason === 'error') setNotice('本机朗读失败，可在回复菜单中重试。')
      })
      return session
    }
    return { speech: { speak } }
  }, [voice, listening])
  return {
    adapters,
    mode,
    stop,
    listening,
    setListening,
    blocked,
    arm() {
      armed.current = true
      setMode('ready')
    },
    // Called only after an explicit, successful composer submission.
    reply(text) {
      if (!armed.current) return
      if (!text || blocked || document.hidden || !adapters) return stop()
      const session = adapters.speech.speak(text)
      if (session.status.type === 'running') setMode('speaking')
    },
  }
}

function speakLocally(voice, text) {
  const subscribers = new Set()
  function handleEnd(reason, error) {
    if (res.status.type === 'ended') return
    res.status = { type: 'ended', reason, error }
    for (const callback of subscribers) callback()
  }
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
  try {
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.voice = voice
    utterance.lang = voice.lang
    utterance.addEventListener('end', () => handleEnd('finished'))
    utterance.addEventListener('error', (e) => handleEnd('error', e.error))
    window.speechSynthesis.speak(utterance)
  } catch (error) {
    handleEnd('error', error)
  }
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
      if (event.key === 'Escape') {
        if (
          locked ||
          !chat.pending ||
          chat.busy !== 'send' ||
          chat.drawer ||
          chat.action ||
          chat.dockId ||
          chat.comparing ||
          event.defaultPrevented ||
          event.repeat ||
          event.isComposing ||
          event.keyCode === 229 ||
          event.altKey ||
          event.ctrlKey ||
          event.metaKey ||
          event.shiftKey ||
          (event.target !== document.body && !event.target?.closest?.('.prc-chat')) ||
          document.querySelector(
            '[role="dialog"],[role="alertdialog"],dialog[open],[role="menu"],[role="listbox"],.pt-edit,[aria-expanded="true"][aria-haspopup]',
          )
        )
          return
        event.preventDefault()
        return chat.stop()
      }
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
  if (last?.role !== 'assistant' || last.missingModel) return null
  if (last.model || last.modelId) return last.key
  const sourceId = last.sourceModel?.id ?? last.sourceModelId
  if (!sourceId || last.missingSourceModel) return null
  // An ordinary follow-up to a model is not a fresh color or geometry proposal.
  // Don't replace a colored result with the viewer's neutral default rendering.
  const repeated =
    !last.settings &&
    messages
      .slice(0, -1)
      .some(
        (turn) =>
          turn.role === 'assistant' &&
          [turn.model?.id, turn.modelId, turn.sourceModel?.id, turn.sourceModelId].includes(sourceId),
      )
  return repeated ? null : last.key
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
      dockKey: chat.dockKey,
      syncDock: (...args) => actions.current.syncDock(...args),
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
      edit: (entry, applied) => actions.current.edit(entry, applied),
      revise: (...args) => actions.current.revise(...args),
      versionAt(index) {
        const v = chat.versionAt(index)
        if (!v) return null
        return {
          ...v,
          apply: (path) => actions.current.versionAt(index)?.apply(path),
          prev: v.prev && (() => actions.current.versionAt(index)?.prev?.()),
          next: v.next && (() => actions.current.versionAt(index)?.next?.()),
        }
      },
      retry: (index) => actions.current.retry(index),
      fork: (index) => actions.current.fork(index),
      shareReply: (index) => actions.current.setShareIndex(index),
      stopScroll: () => actions.current.stopScroll(),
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
    chat.models,
    chat.sources,
    chat.progressLabel,
    chat.dockKey,
    chat.canDock,
  ])
}

function PlainFrame({ children }) {
  return children
}

// Show both bindings at the point of use. The preview and the composer
// intentionally remain independent when a question is edited or retried.
function ResultDifference({ chat }) {
  if (chat.busy || chat.file || chat.uploadBlocking) return null
  const change = chat.versionMismatch
  if (!change) return null
  const choice = resultChoice({ role: 'assistant', model: change.model }, chat.model, chat.unresolved)
  if (!choice) return null
  const { result, before, after } = choice
  const title = change.viewing ? '正在预览' : change.generated ? '本次结果' : '本次输入'
  const files = [chat.model, result]
  const rows = [
    { feature: '文件名', values: files.map((f) => f?.name) },
    { feature: '编号', values: choice.ids },
    ...['宽', '深', '高'].map((axis, i) => ({
      feature: axis + ' (mm)',
      values: files.map((f) => f?.dimensions?.[i]?.toString()),
    })),
    { feature: '面数', values: files.map((f) => f?.triangles) },
  ]
  return (
    <Flexbox
      direction="horizontal"
      align="center"
      className="prc-revision"
      role="group"
      aria-label="选择下次使用的模型"
    >
      <Popover>
        <PopoverTrigger
          className="prc-difference"
          aria-label={`对比模型，下一问引用 ${before}，${title} ${after}`}
        >
          <span>
            <span>下一问引用</span> {before}
          </span>
          <span>
            <span>{title}</span> {after}
          </span>
          <ChevronDown aria-hidden size={14} />
        </PopoverTrigger>
        <PopoverPopup className="prc-compare-popup" side="top" align="start">
          <PopoverTitle>文件原尺寸对比</PopoverTitle>
          <ComparisonTable featureLabel="模型" options={['下一问引用', title]} rows={rows} />
          <Button size="sm" variant="ghost" type="button" className="mt-3" onClick={change.keepCurrent}>
            保持当前附件，不再提示
          </Button>
        </PopoverPopup>
      </Popover>
      <Button type="button" size="sm" variant="outline" onClick={() => chat.useSource(result)}>
        {chat.model || chat.unresolved ? '改用' : '使用'}
        {change.viewing ? '预览版本' : title}
      </Button>
    </Flexbox>
  )
}

function Conversation(props) {
  const { data, api, user, refresh, navigate, initial, setInitial } = props
  const [mobile, setMobile] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width:799px)').matches,
  )
  const [temporary, setTemporary] = useState(false)
  const [leaving, setLeaving] = useState(null)
  const [scope, setScope] = useState(0)
  useEffect(() => {
    const query = window.matchMedia('(max-width:799px)')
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
  const [shareIndex, setShareIndex] = useState(null)
  const { collapsed, setCollapsed } = props
  const [drawer, setDrawer] = useState(false)
  const [boot] = useState(() =>
    initial?.chatDraft || initial?.model || initial?.message || initial?.draft || initial?.private
      ? null
      : store.current(data.modelLibraryReady === false ? null : data.models),
  )
  const [current, setCurrent] = useState(boot?.id || null)
  const [versions, setVersions] = useState(() => versionState(boot))
  const [messages, setMessages] = useState(boot?.messages || [])
  const [model, setModel] = useState(initial?.model || boot?.model || null)
  const [file, setFile] = useState(initial?.chatDraft?.file || null)
  const [text, writeText] = useState(initial?.chatDraft?.text || initial?.message || '')
  // A reply may settle in the same event as an edit, before React renders it.
  // Read the live draft instead of the submitting render's text in send().
  const liveText = useRef(text)
  function setText(value) {
    liveText.current = value
    writeText(value)
  }
  const [heldText, setHeldText] = useState([])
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
  const [codexMode, setCodexMode] = useState(null)
  const [selection, setSelection] = useState(() => {
    // An auto-generated question attached to a private task does not grant
    // permission to switch providers. The composer still offers an explicit choice.
    if (initial?.private || initial?.draft?.private || boot?.private) return 'local'
    if (initial?.chatDraft?.provider === 'default') return null
    if (initial?.chatDraft || initial?.message || initial?.draft || initial?.fromSubmit)
      return initial?.chatDraft?.provider || 'local'
    if (boot?.messages.length) return preference || restoredChoice(boot.messages.at(-1))
    return null
  })
  const provider = resolvedChoice(selection, codexMode) ?? preference ?? defaultProvider
  const voice = useLocalSpeech(
    scope,
    provider,
    !!(temporary || context.private || context.draft?.private),
    setNotice,
  )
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
  useLayoutEffect(() => {
    if (voice.mode === 'ready' && !busy && !text.trim()) voice.stop()
  }, [text, busy, voice.mode])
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
    dismissPanel(dock?.trigger)
  }
  function dismissPanel(trigger) {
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
    state: scrollState,
  } = useStickToBottom({
    initial: 'instant',
    resize: 'instant',
  })
  const labels = useMemo(
    () => (codexMode === 'cli' ? { ...sources, codex: '本机 Codex' } : sources),
    [codexMode],
  )

  const focusAfter = useRef(false)
  const streamed = useRef(false)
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
  // Workspace merges confirmed writes before returning them to the caller.
  // The last full list is authoritative, even when the last file was removed.
  const models = data.models || []
  const library = useMemo(
    () => (data.modelLibraryReady === false ? null : new Map(models.map((m) => [m.id, m]))),
    [models, data.modelLibraryReady],
  )
  const empty = !messages.length && !pending
  // use-stick-to-bottom treats the last 70 px as "near". A complete row
  // of reply controls can still be out of view at that point.
  const [canJump, setCanJump] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  useLayoutEffect(() => {
    const pane = scrollRef.current
    const content = contentRef.current
    if (!pane || !content) return
    let previous
    function measure() {
      const { clientHeight, scrollHeight, scrollTop } = pane
      const canJump = scrollHeight - clientHeight - scrollTop > 4
      // The library observes the thread only. Rotation or the keyboard can
      // shrink the pane even when text reflows into a shorter thread.
      if (
        previous &&
        clientHeight < previous.clientHeight &&
        !previous.canJump &&
        canJump &&
        scrollTop >= previous.scrollTop &&
        !revising &&
        scrollState.isAtBottom
      ) {
        const selection = window.getSelection()
        if (!selection || selection.isCollapsed || !selection.containsNode(pane, true)) {
          void scrollToBottom({ animation: 'instant', wait: true, preserveScrollPosition: true })
        }
      }
      previous = { clientHeight, scrollTop, canJump }
      setScrolled(scrollTop > 4)
      setCanJump(canJump)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(pane)
    observer.observe(content)
    pane.addEventListener('scroll', measure, { passive: true })
    return () => {
      observer.disconnect()
      pane.removeEventListener('scroll', measure)
    }
  }, [scope, empty, revising, scrollRef, contentRef, scrollState, scrollToBottom])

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
            const pinned = resolvedChoice(current, codexMode) ?? preference ?? defaultProvider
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
    // A streamed answer has already been read in place. Let use-stick-to-bottom
    // keep following it unless the reader has scrolled up to an earlier turn.
    if (streamed.current && latestPreview(messages) == null) return
    stopScroll()
    let frame,
      attempts = 0
    const modelTurn = latestPreview(messages)
    const anchorKey = modelTurn ?? messages.at(-2)?.key
    const followModel = streamed.current && modelTurn != null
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
        const box = card.getBoundingClientRect()
        const spare = pane.clientHeight - (box.bottom - top)
        const offset =
          followModel && spare < 0 ? Math.max(spare, top - box.top) : Math.min(16, Math.max(0, spare / 2))
        pane.scrollTop += distance - offset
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
      // Aligning a short reply clamps at the end. Its scroll event can be
      // ignored during a resize, leaving the reader detached on rotation.
      if (pane.scrollHeight - pane.clientHeight - pane.scrollTop <= 1) {
        void scrollToBottom({ animation: 'instant' })
      }
    }
    frame = requestAnimationFrame(align)
    const events = ['wheel', 'touchstart', 'keydown', 'pointerdown']
    const region = rootRef.current || pane
    for (const event of events) region.addEventListener(event, cancel, { passive: true })
    return () => {
      cancel()
      for (const event of events) region.removeEventListener(event, cancel)
    }
  }, [messages, pending, error, stopScroll, scrollToBottom, scrollRef, contentRef, scrollState])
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
  function storeModel(value, select = true) {
    if (select) attach(value)
    Promise.resolve(refresh()).catch(() => setError('模型已保存，库存刷新失败。'))
  }

  const [unresolved, setUnresolved] = useState(boot?.missingModel ? boot.modelId : null)
  const batch = useUploads({
    api,
    volume: data.catalog?.active?.volume,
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
    library,
    notify: props.notify,
  })
  const hasFiles = !!file || batch.items.length > 0
  const temporaryLoss = temporary && !!(messages.length || text.trim() || heldText.length || hasFiles)
  const hasUnsaved = !!(
    temporaryLoss ||
    hasFiles ||
    heldText.length ||
    drafts.hasUnsent() ||
    text.trim() ||
    pending ||
    batch.running
  )
  const [regenerate, setRegenerate] = useState(null)
  const [replace, setReplace] = useState(null)
  const transferred = useRef(false)
  useEffect(() => {
    if (!hasUnsaved) return
    function warn(event) {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [hasUnsaved])

  // The first navigation can precede /models. Reconcile only against a
  // confirmed list and use the exact ID for every recovery, including history.
  useEffect(() => {
    if (!library || busy) return
    // A confirmed deletion can arrive from a different tab. Do not leave
    // the empty right column hiding the rest of the conversation.
    setDock((prev) => (prev?.id && !library.has(prev.id) ? null : prev))
    if (model && !library.has(model.id)) {
      setUnresolved(model.id)
      setModel(null)
    } else if (unresolved && library.has(unresolved)) {
      setModel(library.get(unresolved))
      setUnresolved(null)
    }
    setMessages((prev) => {
      const changed = prev.some((m) => {
        const id = m.model?.id ?? m.modelId
        const source = m.sourceModel?.id ?? m.sourceModelId
        return (id && !!m.model !== library.has(id)) || (source && !!m.sourceModel !== library.has(source))
      })
      return changed ? resolveVersionModels(prev, library) : prev
    })
  }, [library, model, unresolved, busy])

  // Temporary threads stay out of the browser history store, including unsent drafts.
  function protect(callback, leavingPage = false, cancel) {
    if (temporaryLoss || (leavingPage && hasUnsaved)) {
      setAction(null)
      setDrawer(false)
      setLeaving({ proceed: callback, cancel })
    } else return callback()
  }
  function reconcileDraft(draft) {
    if (!library || !draft) return draft
    const id = draft.model?.id || draft.unresolved
    if (!id) return draft
    const value = library.get(id)
    return { ...draft, model: value || null, unresolved: value ? null : id }
  }
  function threadDraft(row, saved) {
    saved = reconcileDraft(saved)
    const provider =
      preference === 'local'
        ? 'local'
        : saved
          ? saved.provider
          : row.private
            ? 'local'
            : row.messages.at(-1)?.provider
    return {
      ...(saved || {
        model: row.model || null,
        unresolved: row.missingModel ? row.modelId : null,
      }),
      provider: provider ?? 'local',
      codexMode: saved ? saved.codexMode : row.messages.at(-1)?.codexMode,
      context: { ...saved?.context, private: saved?.context?.private === true || row.private === true },
    }
  }
  useLayoutEffect(() => {
    if (!props.exitGuard || !hasUnsaved) return
    const guard = props.exitGuard
    guard.current = (proceed, cancel) => {
      // A second history traversal can return to #chat before the first prompt is answered.
      if (!proceed) return setLeaving((dialog) => (dialog?.cancel ? null : dialog))
      protect(proceed, true, cancel)
    }
    return () => {
      guard.current = null
    }
  }, [props.exitGuard, hasUnsaved, temporaryLoss])
  function choose(id, nextTemporary = false, confirmed = false, recovered) {
    if (request.current) return
    if (!confirmed && temporary) return protect(() => choose(id, nextTemporary, true))
    setDrawer(false)
    setAction(null)
    setShareIndex(null)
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
    const next = id ? store.get(id, data.modelLibraryReady === false ? null : models) : null
    if (id && !next) {
      syncHistory()
      return props.notify('这条对话已不存在。', 'error')
    }
    // Restore only after leaving a temporary conversation was confirmed.
    if (next?.archived) {
      const restored = store.archive(id, false)
      syncHistory()
      if (!restored) return props.notify(store.warning || '未能恢复归档，请刷新后重试。', 'error')
    }
    if (!current || store.get(current)) {
      drafts.park(
        current,
        {
          file,
          text,
          heldText,
          model,
          unresolved,
          context,
          provider,
          codexMode,
          uploads: batch.items,
        },
        temporary,
      )
    }
    // Only an explicit recovery can attach a file to a brand-new conversation.
    const savedDraft = next ? threadDraft(next, drafts.take(id)) : reconcileDraft(recovered)
    setModel(savedDraft?.model || null)
    setUnresolved(savedDraft?.unresolved || null)
    setFailedEdit(null)
    setVersions(versionState(next))
    setMessages(next?.messages || [])
    setTemporary(!!nextTemporary)
    if (!nextTemporary) store.select(id)
    setScope((v) => v + 1)
    setCurrent(id)
    setText(savedDraft?.text || '')
    setHeldText(savedDraft?.heldText || [])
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
          ? restoredChoice(savedDraft)
          : next
            ? restoredChoice(next.messages.at(-1))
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
    return true
  }
  // Only text is exchanged. Never restore an old attachment or reconnect an online assistant.
  function swapText(index = 0) {
    const saved = heldText[index]
    if (request.current || voice.listening || !saved) return
    const rest = heldText.filter((_, position) => position !== index)
    const draft = liveText.current
    if (draft.trim()) rest.push({ text: draft, provider, codexMode })
    setHeldText(rest)
    setText(saved.text)
    const changed = saved.provider !== provider || (provider === 'codex' && saved.codexMode !== codexMode)
    if (changed) setSelection('local')
    setError('')
    setNotice(
      changed ? '已切到本地规则。发送前请核对助手和附件。' : rest.length ? '' : '已取回文字，请核对后发送。',
    )
    composer.current?.focus({ preventScroll: true })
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
      const next = resolveVersionModels(path.messages, byId)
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
      setShareIndex(null)
      showInline(latestPreview(next))
      setError('')
      setNotice(keepDraft && (hasFiles || text.trim()) ? '已切换版本，未发送的草稿仍保留。' : '')
      locate(next[index]?.key)
    }
    return {
      index: options.index,
      count: options.count,
      at: options.at,
      paths: options.paths,
      inspect(path) {
        if (!options.paths.includes(path)) return null
        const byId = new Map(models.map((m) => [m.id, m]))
        const current = resolveVersionModels(messages.slice(options.at), byId)
        const preview = path ? resolveVersionModels(path.messages.slice(options.at), byId) : current
        return { current, preview }
      },
      apply(path) {
        if (!busy && path && options.paths.includes(path)) change(path)()
      },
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
  const inlineModel =
    !!model &&
    !file &&
    !lastReply?.missingModel &&
    (lastReply?.model || lastReply?.sourceModel)?.id === model.id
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
        if (event.target?.closest?.('.bcp-topic')) return side?.stage(files)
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
    if (text.trim() && !/^\/[^\s/]*$/.test(text)) return append(prompt)
    setText(prompt)
    composer.current?.focus()
  }
  function edit(turn, applied) {
    if (!turn) return
    const draft = { turn, applied }
    const target = turn.model?.id ?? turn.modelId
    const selected = model?.id ?? unresolved
    if (text.trim() || hasFiles || (selected && selected !== target)) return setReplace(draft)
    applyEdit(draft)
  }
  function applyEdit({ turn, applied }) {
    batch.restore()
    setFailedEdit(null)
    setText(turn.content)
    setModel(turn.model || null)
    setFile(null)
    setUnresolved(turn.missingModel ? turn.modelId : null)
    const localEdit = provider !== turn.provider || (provider === 'codex' && turn.codexMode !== codexMode)
    setNotice(localEdit ? '已复制到本地规则，原消息会保留。' : '已复制到输入框。修改后发送，原消息会保留。')
    setSelection(localEdit ? 'local' : turn.provider)
    applied?.()
    if (replace) {
      transferred.current = true
      setReplace(null)
    } else composer.current?.focus()
    requestAnimationFrame(() => {
      const input = composer.current
      if (input && input.value === turn.content && input.selectionStart === input.value.length) {
        input.scrollTop = input.scrollHeight
      }
    })
  }
  function stage(f) {
    if (f) batch.stageFiles([f])
  }
  async function send(e, submittedText, retryTurn) {
    e?.preventDefault?.()
    if (request.current || busy || voice.listening) return
    if (batch.items.length) {
      batch.show(true)
      return
    }
    const content =
      (submittedText ?? text).trim() ||
      (file || (model && !inlineModel) ? '请检查模型尺寸，给出打印建议。' : '')
    const channel = retryTurn?.channel || provider
    if (!content || !providers.includes(channel) || (unresolved && !retryTurn)) return
    if (content.length > 2000) return setError('请输入不超过 2000 字的消息。')
    const control = new AbortController()
    request.current = control
    if (retryTurn || voice.mode === 'speaking') voice.stop()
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
    streamed.current = false
    // Only the working message subscribes to deltas. Never put preview text
    // into assistant-ui's completed messages, share previews or saved drafts.
    let partial = ''
    const listeners = new Set()
    function clearPreview() {
      partial = ''
      for (const listener of listeners) listener()
    }
    control.signal.addEventListener('abort', clearPreview, { once: true })
    setPending({
      ...turn,
      getText: () => partial,
      subscribe(listener) {
        listeners.add(listener)
        return () => listeners.delete(listener)
      },
    })
    try {
      if (file) {
        setBusy('upload')
        source = await uploadModel(api, file, control.signal, props.notify)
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
        onDelta(text) {
          if (!text || request.current !== control || control.signal.aborted) return
          if (!streamed.current) setProgressLabel('正在生成回复')
          streamed.current = true
          partial += text
          for (const listener of listeners) listener()
        },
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
          boxAxisMm: route.provider === 'local' ? result.boxAxisMm : undefined,
          warning: result.warning,
          model: result.model,
          modelOperation: result.modelOperation,
          ...modelPreview(result),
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
        showInline(latestPreview(branch.messages))
        focusAfter.current = false
        locate(at)
      } else {
        const next = [...messages, ...pair]
        setPreview(latestPreview(next))
        savePath(next, versions, active)
        if (liveText.current.trim() && active?.id && active.id !== source?.id)
          setNotice('已选中新模型。下一问尚未发送，请核对附件。')
        voice.reply(result.reply)
      }
    } catch (err) {
      if (voice.mode === 'ready') voice.stop()
      if (!retryTurn) {
        const draft = liveText.current.trim()
        if (!draft) setText(content)
        else if (draft !== content)
          setHeldText((prior) => [{ text: content, provider: channel, codexMode, failed: true }, ...prior])
      } else {
        focusAfter.current = false
        if (retryTurn.revision) setFailedEdit({ ...retryTurn.original, content })
        locate(retryTurn.index - 1)
      }
      if (control.signal.aborted) {
        setNotice('已停止等待。如已生成模型，可在「我的模型」查看。')
        if (composer.current) Promise.resolve(refresh()).catch(() => {})
      } else setError(labels[channel] + ' · ' + (err.message || '请求未完成，请重试。'))
    } finally {
      control.signal.removeEventListener('abort', clearPreview)
      partial = ''
      listeners.clear()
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
    const next = submissionDraft({ context, entry, original, materials: data.materials })
    setInitial(next)
    if (context.fromQueue && next.model && next.model.id !== context.model?.id)
      props.notify('已换用新模型，按本次勾选的参数重新估时。请核对配色与壁数。')
    navigate('submit')
  }

  // Keep the side panel on the selected path. Its editor only sees display
  // metadata and its own text. Files and submission context stay here.
  const canCompare = canDock && !temporary && !mobile && !!user.historyId
  const topicId = canCompare && current !== dock?.topicId ? dock?.topicId : null
  const compared = useMemo(() => {
    if (!topicId || !rows.some((row) => row.id === topicId)) return null
    const row = store.get(topicId, models)
    if (!row || row.archived) return null
    // Same filename and even equal dimensions are common after revision. Keep
    // display labels unique, without passing attachment IDs or File objects.
    const ids = models.map((m) => m.id).sort()
    const tags = new Map()
    // Only immediate neighbours can share a longer prefix in sorted order.
    ids.forEach((id, i) => {
      let n = 8
      while (n < id.length && [ids[i - 1], ids[i + 1]].some((other) => other?.startsWith(id.slice(0, n)))) n++
      tags.set(id, '#' + id.slice(0, n))
    })
    const summary = (file) => file && { name: file.name, dimensions: file.dimensions, tag: tags.get(file.id) }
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
    return { row, summary, view: { id: row.id, title: row.title, messages } }
  }, [topicId, rows, store, models])
  const comparison = compared?.view
  const handoff = useRef(null)
  const [, refreshDraft] = useState(0)
  function sideEditor() {
    if (!compared) return null
    const { row } = compared
    const draft = threadDraft(row, drafts.peek(row.id))
    const { provider: route, file, model, uploads, unresolved, text = '' } = draft
    const attachment = file || model
    const last = row.messages.at(-1)
    const latest = last?.missingModel ? null : last?.model || last?.sourceModel
    const blocked = voice.listening
      ? '左侧正在听写，可先写草稿'
      : busy
        ? '左侧正在处理，可先写草稿'
        : uploads?.length || unresolved
          ? '请打开话题处理附件'
          : providerError || refreshingProviders || !providers.includes(route)
            ? '请打开话题检查助手'
            : route === 'codex' && (!codexMode || draft.codexMode !== codexMode)
              ? '请打开话题确认 Codex 连接'
              : ''
    function update(change) {
      drafts.park(row.id, { ...draft, ...change })
      refreshDraft((v) => v + 1)
    }
    return {
      text,
      route: labels[route] || '助手不可用',
      online: route !== 'local',
      blocked,
      attachment: uploads?.length
        ? uploads.length + ' 个待处理附件'
        : unresolved
          ? '附件不可用'
          : attachment?.name,
      selected: !file && !uploads?.length && !unresolved ? compared.summary(model) : null,
      incomingBytes: file && !uploads?.length ? file.size : undefined,
      differs: !!(model && latest && model.id !== latest.id && !file),
      canAttach: !uploads?.length && !attachment && !unresolved,
      canRemove: !uploads?.length && !!(attachment || unresolved),
      setText: (text) => update({ text }),
      remove: () => update({ model: null, file: null, unresolved: null }),
      stage(files) {
        if (!files?.length) return
        const issue =
          uploads?.length || attachment || unresolved || files.length !== 1
            ? '对照话题仅支持一个附件，请先移除原附件或打开话题。'
            : validateFile(files[0])
        if (issue) return props.notify(issue, 'error')
        update({ file: files[0] })
      },
      send() {
        if (blocked || request.current || !text.trim() || text.length > 2000 || handoff.current) return
        const latest = store.get(row.id)
        if (!latest || latest.archived || latest.updatedAt !== row.updatedAt) {
          syncHistory()
          return props.notify('对照话题有变动，请重新检查后发送。', 'error')
        }
        if (!choose(row.id)) return
        if (current) setDock({ topicId: current })
        handoff.current = { id: row.id, text, route, codexMode, file, model }
      },
    }
  }
  const side = sideEditor()
  // One render only. Never retain a send intent while waiting for a request,
  // a provider change or an attachment to resolve.
  useLayoutEffect(() => {
    const target = handoff.current
    handoff.current = null
    if (!target) return
    if (
      busy ||
      request.current ||
      temporary ||
      current !== target.id ||
      text !== target.text ||
      provider !== target.route ||
      codexMode !== target.codexMode ||
      !providers.includes(provider) ||
      refreshingProviders ||
      providerError ||
      file !== (target.file || null) ||
      model?.id !== target.model?.id ||
      unresolved ||
      batch.items.length
    ) {
      setError('对话状态有变动，请检查内容、助手和附件后重新发送。')
      return
    }
    void send()
  })
  const showModel = !!dock?.id && canDock && !revising
  const last = visibleMessages.at(-1)
  const lastFile =
    last?.role === 'assistant' && !last.missingModel
      ? last.model || (!last.modelId && !last.missingSourceModel && last.sourceModel)
      : null
  const previewFile = previewTarget(visibleMessages, preview, showModel ? dock : null)
  const viewed = previewFile || lastFile
  // The acknowledgement applies to this exact version and attachment only.
  const [keptVersion, setKeptVersion] = useState(null)
  const mismatch =
    viewed?.id && viewed.id !== model?.id && viewed.id !== unresolved && !hasFiles && !pending
      ? JSON.stringify([scope, last?.key, viewed.id, model?.id || unresolved])
      : null
  useEffect(() => {
    setKeptVersion(null)
  }, [mismatch])
  const chat = {
    ...props,
    user,
    navigate: (...args) => protect(() => navigate(...args), true),
    openSettings: (tab) => protect(() => props.openSettings(tab), true),
    onLogout: () =>
      protect(async () => {
        try {
          await props.onLogout()
        } catch (error) {
          props.notify(error.message, 'error')
        }
      }, true),
    versionMismatch:
      mismatch && mismatch !== keptVersion
        ? {
            model: viewed,
            viewing: viewed.id !== lastFile?.id,
            generated: !!last?.model,
            keepCurrent: () => {
              setKeptVersion(mismatch)
              composer.current?.focus({ preventScroll: true })
            },
          }
        : null,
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
    shareIndex,
    setShareIndex,
    choose,
    locate,
    stopScroll,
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
    dockKey: dock?.key,
    dockModel(id, key, trigger) {
      setPreview(key)
      if (dock?.id === id && dock.key === key) return dismissPanel(trigger)
      setDock({ id, key, trigger })
    },
    syncDock(key, omitMaterial) {
      setDock((prev) =>
        prev?.key === key && !!prev.omitMaterial !== omitMaterial ? { ...prev, omitMaterial } : prev,
      )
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
    canJump: !empty && canJump,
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
    heldText,
    swapText,
    composer,
    pick,
    append,
    useSource(value) {
      if (!value?.id || request.current || hasFiles || model?.id === value.id) return
      if (
        !messages.some((m) => m.role === 'assistant' && [m.model?.id, m.sourceModel?.id].includes(value.id))
      )
        return
      attach(value)
      // This explicit selection belongs to the saved path. Keep any unsubmitted
      // text in the editor, but don't transfer the former model's print settings.
      savePath(messages, versions, value)
      setNotice('')
      props.notify(
        '已换用 ' + (value.dimensions?.length === 3 ? value.dimensions.join('×') + ' mm' : value.name),
      )
      composer.current?.focus({ preventScroll: true })
    },
    choices,
    commands,
    send,
    stop,
    error,
    setError,
    notice,
    setNotice,
    voice,
    adapters: voice.adapters,
    speechReady: !!voice.adapters?.speech && !voice.mode,
  }
  useThreadShortcuts(chat, !!leaving || batch.visible || !!regenerate || !!replace || recovering)
  const messageList = useMessageList(chat)
  const Frame = empty ? Welcome : PlainFrame
  return (
    <section
      className="prc-chat bui-theme"
      data-empty={empty}
      data-docked={showModel || !!comparison}
      data-collapsed={collapsed}
      ref={rootRef}
      aria-label="打印对话"
      onDragOver={(e) => {
        if (e.target.closest?.('.bcp-topic')) return setDragging(false)
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault()
          if (!busy && !batch.visible) setDragging(true)
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        if (e.target.closest?.('.bcp-topic')) return side?.stage(e.dataTransfer.files)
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
                {!temporary && <SyncStatus chat={chat} />}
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
                    助手连接已变化，请在输入框中重新选择助手再发送。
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
                <ResultDifference chat={chat} />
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
                  : provider === 'local' && (context.private || context.fromQueue)
                    ? (context.private ? '为保护私密任务' : '为保护原任务信息') +
                      '，默认使用本地规则' +
                      (providers.length > 1 ? '，点「本地规则」可切换助手。' : '，当前账号仅可在站内处理。')
                    : '请核对模型与参数，确认提交后才会排队。'}
              </p>
            </Frame>
          </Flexbox>
        </ThreadPrimitive.Root>
      </RuntimeProvider>
      {comparison && side && (
        <TopicPanel
          key={comparison.id}
          row={comparison}
          editor={side}
          sources={labels}
          busy={!!busy}
          close={closePanel}
          open={() => choose(comparison.id)}
        />
      )}
      {showModel && (
        <PreviewPanel
          id={dock.id}
          dockKey={dock.key}
          omitMaterial={dock.omitMaterial}
          messages={messages}
          materials={data.materials}
          volume={data.catalog?.active?.volume}
          paused={batch.visible}
          onChange={(id, key) => {
            setPreview(key ?? null)
            setDock({ id, key, trigger: dock.trigger })
          }}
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
        <DialogPopup
          className="overflow-y-auto overscroll-contain"
          finalFocus={() => {
            if (!transferred.current) return true
            transferred.current = false
            return composer.current || true
          }}
        >
          <DialogHeader>
            <DialogTitle>
              {replace ? '替换当前草稿？' : regenerate?.revision ? '发送修改后的提问？' : '重新生成回复？'}
            </DialogTitle>
            <DialogDescription>
              {replace
                ? '将替换输入框里的文字、附件和模型选择。取消后可以继续编辑，模型库里的文件会保留。'
                : '本轮选择「' +
                  (labels[regenerate?.channel] || '原助手') +
                  '」。' +
                  (regenerate?.channel === 'local'
                    ? '本站最多带入 8 条相关消息。'
                    : '联网时最多附上 6 条相关消息，不传模型文件。') +
                  (regenerate?.original.model ? '会带上模型的格式、尺寸和面数。' : '') +
                  '下一问的文字和附件会保留。' +
                  (versions.alternatives.length >= 8 ? '版本已满，将移除最早留存的非当前版本。' : '')}
            </DialogDescription>
            {(replace || regenerate) && (
              <p className="mt-1 text-balance text-sm [overflow-wrap:anywhere]">
                {replace ? '换入后' : '本轮引用'} ·{' '}
                <bdi>{revisionAttachment(replace?.turn ?? regenerate?.original, model)}</bdi>
              </p>
            )}
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>取消</DialogClose>
            <Button
              onClick={() => {
                if (replace) {
                  applyEdit(replace)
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
          if (!open) {
            leaving?.cancel?.()
            setLeaving(null)
          }
        }}
      >
        <DialogPopup className="overflow-y-auto overscroll-contain">
          <DialogHeader>
            <DialogTitle>{temporary ? '离开临时对话？' : '离开并放弃草稿？'}</DialogTitle>
            <DialogDescription>
              {pending || batch.running ? '离开会中断等待，已发出的请求可能仍会完成。' : ''}
              {temporary ? '此处的消息和草稿无法恢复。' : '未发送的文字与待上传文件将从本页移除。'}
              已上传或生成的模型仍保留在模型库。
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>继续对话</DialogClose>
            <Button
              onClick={() => {
                setLeaving(null)
                leaving?.proceed()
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
  const [collapsed, setCollapsed] = useRailCollapsed()
  return (
    <Conversation
      key={props.user.historyId ?? props.user.id}
      {...props}
      collapsed={collapsed}
      setCollapsed={setCollapsed}
    />
  )
}
