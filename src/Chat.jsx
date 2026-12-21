import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Box,
  ChevronDown,
  Clock3,
  FileBox,
  Layers,
  MessageSquarePlus,
  Paperclip,
  RotateCcw,
  SlidersHorizontal,
  Square,
  X,
  Search,
  PanelLeft,
  Ellipsis,
  MessageCircle,
  Trash2,
  LockKeyhole,
  Pencil,
  Check,
} from 'lucide-react'
import { Button, Textarea, ComposerActions, ComposerSubmit, ComposerStatus } from './ui/coss'
import { Context, Reply, Working, Attachment, MessageActions } from './ui/ChatParts'
import { createChatHistory } from './chat-history.mjs'
import { useStickToBottom } from 'use-stick-to-bottom'
import './Chat.css'

const sources = { local: '本地规则', codex: 'Codex', claude: 'Claude' }

const examples = [
  [Box, '生成模型', '做一个 40×18×2 mm 的蓝色标签，孔径 4 mm'],
  [Layers, '搭配颜色', '有哪些颜色可以打印？现在上盘了哪些？'],
  [SlidersHorizontal, '调整参数', '用白色 PLA，层高 0.16，填充 20%，打印 2 份，要支撑'],
  [Clock3, '看看排期', '现在提交任务要排多久？'],
]

function Slices() {
  return (
    <svg viewBox="0 0 88 78" className="prc-layers" aria-hidden="true">
      {[0, 1, 2, 3].map((n) => (
        <g key={n} style={{ '--i': n }}>
          <path
            transform={'translate(0 ' + (27 - 9 * n) + ')'}
            d="M7 22 44 4 81 22v4L44 44 7 26Z"
            fill="var(--surface)"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <path
            transform={'translate(0 ' + (27 - 9 * n) + ')'}
            d="M7 22 44 4 81 22 44 40Z"
            fill={n === 3 ? 'var(--accent)' : 'var(--soft)'}
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          {n === 3 && (
            <path
              d="m24 22 20-10 20 10-20 10Zm9 0 11-5 11 5-11 5Z"
              stroke="white"
              fill="none"
              strokeWidth="1.4"
            />
          )}
        </g>
      ))}
    </svg>
  )
}

/*! Adapted from Beautiful UI SidebarNav, Search, PromptBar and ChatComposer. https://www.beautifului.dev/r/{sidebar-nav,search,prompt-bar}.json https://www.beautifului.dev/r/chat-composer.json
MIT License

Copyright (c) 2026 Shane Levine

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

const sidebarMotion = {
  expandedWidth: 242,
  collapsedWidth: 52,
  duration: 280,
  easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
}
function Modal({ title, dismiss, children, drawer = false }) {
  const ref = useRef(null)
  useEffect(() => {
    const el = ref.current
    el.showModal()
    el.querySelector('[data-focus]')?.select()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className={drawer ? 'prc-drawer' : 'prc-modal'}
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) dismiss()
      }}
      onCancel={(e) => {
        e.preventDefault()
        dismiss()
      }}
    >
      {children}
    </dialog>
  )
}

function HistoryPanel({ store, rows, current, busy, choose, onAction, onSearch, query, close }) {
  const [searchOpen, setSearchOpen] = useState(Boolean(query))
  const searchRef = useRef(null)
  useEffect(() => {
    if (searchOpen) searchRef.current?.focus()
  }, [searchOpen])
  function hideSearch() {
    onSearch('')
    setSearchOpen(false)
  }
  const results = query ? store.list(query) : rows
  return (
    <aside className="prc-sidebar" aria-label="对话管理">
      <div className="prc-row">
        <Button className="btn prc-new" disabled={busy} onClick={() => choose(null)}>
          <MessageSquarePlus />
          新对话
        </Button>
        <Button className="icon-btn" aria-label="收起对话列表" onClick={close}>
          <PanelLeft />
        </Button>
      </div>
      <div className="prc-find">
        {!searchOpen ? (
          <>
            <b>最近对话</b>
            <Button className="icon-btn" aria-label="搜索对话" onClick={() => setSearchOpen(true)}>
              <Search />
            </Button>
          </>
        ) : (
          <div className="prc-finder">
            <Search />
            <input
              value={query}
              ref={searchRef}
              placeholder="搜索标题或正文"
              aria-label="搜索对话记录"
              onChange={(e) => onSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return
                if (e.key === 'Escape') {
                  e.preventDefault()
                  hideSearch()
                }
                if (e.key === 'Enter' && results.length && !busy) {
                  choose(results[0].id)
                  hideSearch()
                }
              }}
            />
            <Button
              className="icon-btn"
              aria-label={query ? '清空搜索' : '关闭搜索'}
              onClick={() => {
                if (query) {
                  onSearch('')
                  searchRef.current.focus()
                } else hideSearch()
              }}
            >
              <X />
            </Button>
          </div>
        )}
      </div>
      <div className="prc-recents">
        {!results.length && (
          <div className="prc-placeholder">
            {query ? (
              <>
                <Search />
                没有匹配的对话
              </>
            ) : (
              <>
                <MessageCircle />
                第一轮问答后，
                <br />
                记录会保存在这里。
              </>
            )}
          </div>
        )}
        {results.map((row) => (
          <div key={row.id} className="prc-recent" data-current={current === row.id}>
            <Button
              disabled={busy}
              title={row.title}
              aria-current={current === row.id ? 'true' : undefined}
              onClick={() => {
                choose(row.id)
                hideSearch()
              }}
            >
              <span>{row.title}</span>
              <small>
                {new Date(row.updatedAt).toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' })} ·{' '}
                {row.count} 条消息
              </small>
            </Button>
            <Button
              className="icon-btn"
              disabled={busy}
              onClick={() => onAction({ kind: 'manage', ...row })}
              aria-label={'管理对话 ' + row.title}
            >
              <Ellipsis />
            </Button>
          </div>
        ))}
      </div>
      <Button className="prc-privacy" disabled={busy} onClick={() => onAction({ kind: 'privacy' })}>
        <LockKeyhole />
        {store.persistent ? '本机保留 30 天' : '仅当前标签页'}
        <SlidersHorizontal />
      </Button>
    </aside>
  )
}

function HistoryAction({ action, store, dismiss, onChange, onAction, hasChats }) {
  const [label, setLabel] = useState(action.title || '')
  const { kind } = action
  const all = kind === 'clear'
  const title =
    kind === 'manage'
      ? '管理对话'
      : kind === 'privacy'
        ? '对话隐私'
        : all
          ? '清空全部对话？'
          : '删除这条对话？'
  return (
    <Modal title={title} dismiss={dismiss}>
      <div>
        <div className="prc-row">
          <h2>{title}</h2>
          <Button className="icon-btn" aria-label="关闭" onClick={dismiss}>
            <X />
          </Button>
        </div>
        {kind === 'manage' ? (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (label.trim()) onChange('rename', label.trim())
            }}
          >
            <label>
              对话名称
              <input data-focus value={label} maxLength={60} onChange={(e) => setLabel(e.target.value)} />
            </label>
            <div className="prc-row">
              <Button className="btn danger sm" onClick={() => onAction({ ...action, kind: 'delete' })}>
                <Trash2 />
                删除对话
              </Button>
              <Button className="btn primary sm" type="submit" disabled={!label.trim()}>
                <Check />
                保存名称
              </Button>
            </div>
          </form>
        ) : kind === 'privacy' ? (
          <>
            <p>默认只在当前标签页保留记录。启用后，此浏览器可恢复最近 30 天的对话。共用设备请保持关闭。</p>
            <label className="prc-setting">
              <input
                type="checkbox"
                checked={store.persistent}
                onChange={(e) => onChange('persist', e.target.checked)}
              />
              在此设备保留对话
            </label>
            <p>
              最多保存 32 条对话，每条保留最近 80
              条消息。未发送的内容不会写入浏览器存储。关闭保留后，记录将移到当前标签页。请勿输入密码或密钥。
            </p>
            <Button
              className="btn danger sm"
              disabled={!hasChats}
              onClick={() => onAction({ kind: 'clear' })}
            >
              <Trash2 />
              清空全部对话
            </Button>
          </>
        ) : (
          <>
            <p>
              {all ? '此浏览器中你的所有对话' : '「' + action.title + '」'}
              将被清除，无法恢复。已上传的模型和排队任务不受影响。
            </p>
            <div className="prc-row">
              <Button className="btn sm" onClick={dismiss}>
                取消
              </Button>
              <Button className="btn danger sm" onClick={() => onChange(kind)}>
                <Trash2 />
                {all ? '确认清空' : '确认删除'}
              </Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  )
}

function printContext(settings) {
  const valid = ['layerHeight', 'nozzle', 'infill', 'walls', 'copies', 'scale', 'supports', 'materialIds']
  const values = Object.entries(settings || {}).filter(([k, v]) => valid.includes(k) && v != null && v !== '')
  return values.length ? Object.fromEntries(values) : undefined
}

function Conversation({ data, api, user, refresh, navigate, initial, setInitial }) {
  const [store] = useState(() => createChatHistory(user.historyId))
  const [rows, setRows] = useState(() => store.list())
  const [action, setAction] = useState(null)
  const [collapsed, setCollapsed] = useState(false)
  const [drawer, setDrawer] = useState(false)
  const [query, setQuery] = useState('')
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
  const [menuIndex, setMenuIndex] = useState(0)
  const [dismissed, setDismissed] = useState(false)
  const [notice, setNotice] = useState('')
  const [drafts] = useState(() => new Map())
  // Keep the submit form intact when reading a different conversation.
  const [context, setContext] = useState(() => ({ ...initial, message: '', chatDraft: undefined }))
  const title = rows.find((r) => r.id === current)?.title || '新对话'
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
  const [preview, setPreview] = useState(() =>
    boot?.messages.at(-1)?.modelId ? boot.messages.at(-1).key : null,
  )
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
  const chat = useRef(null)
  useEffect(() => {
    const viewport = window.visualViewport
    const root = chat.current
    if (!viewport || !root) return
    // Mobile browsers can resize the visual viewport alone when the keyboard opens.
    function resize() {
      const typing = viewport.scale === 1 && window.innerHeight - viewport.height > 110
      root.toggleAttribute('data-keyboard', typing)
      if (typing) root.style.setProperty('--prc-screen', viewport.height + 'px')
      else root.style.removeProperty('--prc-screen')
    }
    resize()
    viewport.addEventListener('resize', resize)
    return () => viewport.removeEventListener('resize', resize)
  }, [])

  const upload = useRef(null)
  const apiRef = useRef(api)
  apiRef.current = api
  const models = [
    ...new Map(
      [model, ...localModels, ...(data.models || [])].filter(Boolean).map((x) => [x.id, x]),
    ).values(),
  ]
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
  useEffect(() => {
    const el = composer.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = Math.min(el.scrollHeight, 150) + 'px'
  }, [text, empty])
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

  const saved = !!user.historyId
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
  function choose(id, forget = false) {
    if (request.current) return
    setDrawer(false)
    setAction(null)
    setQuery('')
    if (id && current === id) return
    if (!forget && current !== id) drafts.set(current, { file, text, model, unresolved, context })
    if (!current && !id) drafts.delete(null)
    const next = id ? store.get(id, models) : null
    const savedDraft = drafts.get(id)
    setModel(savedDraft ? savedDraft.model : next?.model || null)
    setUnresolved(savedDraft ? savedDraft.unresolved : next?.missingModel ? next.modelId : null)
    setMessages(next?.messages || [])
    if (next?.messages.length) requestAnimationFrame(latest)
    store.select(id)
    setCurrent(id)
    setText(savedDraft?.text || '')
    setFile(savedDraft?.file || null)
    setContext(savedDraft?.context || {})
    setProvider(providers.includes('local') ? 'local' : '')
    const last = next?.messages.at(-1)
    setPreview(last?.modelId ? last.key : null)
    setError('')
    setNotice('')
    setDismissed(false)
    setMenuIndex(0)
    if (!window.matchMedia('(pointer: coarse)').matches) composer.current?.focus()
  }
  function changeHistory(kind, label) {
    const id = action.id
    if (kind === 'rename') store.rename(id, label)
    if (kind === 'persist') store.setPersistent(label)
    if (kind === 'delete') {
      store.remove(id)
      drafts.delete(id)
      if (id === current) choose(null, true)
    }
    if (kind === 'clear') {
      store.clear()
      drafts.clear()
      if (current) choose(null, true)
    }
    setRows(store.list())
    setAction(null)
  }
  const historyProps = {
    store,
    rows,
    current,
    busy: !!busy,
    choose,
    onSearch: setQuery,
    query,
    onAction: setAction,
  }
  const attached = file || model
  const inlineModel = !!model && !file && messages.at(-1)?.model?.id === model.id
  const choices = examples.map(([Icon, label, prompt], i) =>
    i === 0 && attached ? [Icon, '调整模型', '等比改到宽 48 mm，保留原文件'] : [Icon, label, prompt],
  )
  const commands = [
    ...choices,
    [Layers, '常用材料', '常用的非 PLA 材料有哪些？'],
    [Clock3, '时间成本', '如何查看打印时间和成本？'],
  ]
  const options =
    !dismissed && /^\/[^\s/]*$/.test(text)
      ? commands.filter(([, label]) => label.includes(text.slice(1)))
      : []
  function pick(prompt) {
    setText(prompt)
    setDismissed(false)
    composer.current?.focus()
  }
  function edit(turn) {
    if (!turn) return
    setText(turn.content)
    setDismissed(true)
    setMenuIndex(0)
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
  async function send(e) {
    e.preventDefault()
    const content = text.trim() || (file ? '请检查模型尺寸，给出打印建议。' : '')
    if (!content || request.current || !providers.includes(provider) || unresolved) return
    if (content.length > 2000) return setError('请输入不超过 2000 字的消息。')
    const control = new AbortController()
    request.current = control
    let source = model
    setError('')
    setNotice('')
    setText('')
    setDismissed(false)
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
      setPreview(result.model ? turn.key + 1 : null)
      setMessages(next)
      const id = store.save({ id: current, messages: next, model: result.model || source })
      setCurrent(id)
      setRows(store.list())
      drafts.delete(current)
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
  return (
    <section
      className={'prc-chat ' + (empty ? 'prc-empty' : 'prc-active')}
      aria-label="打印对话"
      ref={chat}
      style={{
        '--rail': (collapsed ? sidebarMotion.collapsedWidth : sidebarMotion.expandedWidth) + 'px',
        '--rail-time': sidebarMotion.duration + 'ms',
        '--rail-curve': sidebarMotion.easing,
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault()
          setDragging(true)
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
      {dragging && <div className="prc-drop">松开以添加模型，发送时上传</div>}

      <div className="prc-rail">
        {collapsed ? (
          <div className="prc-fold">
            <Button className="icon-btn" aria-label="展开对话列表" onClick={() => setCollapsed(false)}>
              <PanelLeft />
            </Button>
            <Button className="icon-btn" aria-label="新对话" disabled={!!busy} onClick={() => choose(null)}>
              <MessageSquarePlus />
            </Button>
          </div>
        ) : (
          <HistoryPanel {...historyProps} close={() => setCollapsed(true)} />
        )}
      </div>
      {drawer && (
        <Modal title="对话列表" drawer dismiss={() => setDrawer(false)}>
          <HistoryPanel {...historyProps} close={() => setDrawer(false)} />
        </Modal>
      )}
      {action && (
        <HistoryAction
          key={action.kind}
          {...{ action, store }}
          dismiss={() => setAction(null)}
          onChange={changeHistory}
          onAction={setAction}
          hasChats={!!rows.length}
        />
      )}
      <div className="prc-main">
        <div className="prc-top">
          <Button className="icon-btn prc-small" aria-label="打开对话列表" onClick={() => setDrawer(true)}>
            <PanelLeft />
          </Button>
          <h1 title={title}>{title}</h1>
          {current && (
            <Button
              className="icon-btn prc-manage"
              aria-label="管理当前对话"
              disabled={!!busy}
              onClick={() => setAction({ kind: 'manage', id: current, title })}
            >
              <Pencil />
            </Button>
          )}
          {context.fromSubmit && (
            <Button className="btn sm" disabled={!!busy} onClick={() => navigate('submit')}>
              返回参数
            </Button>
          )}
          <div className="prc-spacer" />
          <Context data={data} />
          <Button
            className="icon-btn prc-small"
            aria-label="新对话"
            disabled={!!busy}
            onClick={() => choose(null)}
          >
            <MessageSquarePlus />
          </Button>
        </div>
        {empty ? (
          <header className="prc-hero">
            <Slices />
            <h2>今天想打印什么？</h2>
            <p>从一句话开始设计，或上传模型一起调整。</p>
          </header>
        ) : (
          <div className="prc-scroll" ref={scrollRef} role="log" aria-label="对话记录" tabIndex={0}>
            <div className="prc-thread" ref={contentRef}>
              {[...messages, ...(pending ? [pending] : [])].map((entry, i) =>
                entry.role === 'user' ? (
                  <article key={entry.key} className="prc-user">
                    <div className="prc-bubble">
                      {(entry.model || entry.missingModel) && (
                        <span>
                          <FileBox />
                          {entry.model?.name || '原附件不可用'}
                        </span>
                      )}
                      <p className="prc-text" dir="auto">
                        {entry.content}
                      </p>
                    </div>
                    {entry !== pending && (
                      <MessageActions text={entry.content} disabled={!!busy} onEdit={() => edit(entry)} />
                    )}
                  </article>
                ) : (
                  <Reply
                    key={(current || 'new') + entry.key}
                    {...{ entry, apply, preview, setPreview }}
                    materials={data.materials || []}
                    busy={!!busy}
                    onRetry={messages[i - 1]?.role === 'user' ? () => edit(messages[i - 1]) : undefined}
                  />
                ),
              )}
              {pending && (
                <ComposerStatus>
                  <Working label={busy === 'upload' ? '正在上传模型' : '等待' + sources[provider] + '响应'} />
                </ComposerStatus>
              )}
            </div>
          </div>
        )}
        <div className="prc-dock">
          {!isAtBottom && !isNearBottom && !empty && (
            <Button className="prc-jump" onClick={latest}>
              <ArrowDown />
              跳到最新
            </Button>
          )}
          {error && (
            <div role="alert" className="prc-warning">
              {error}
            </div>
          )}
          {store.warning && (
            <div role="status" className="prc-warning">
              {store.warning}
            </div>
          )}
          {providerError && (
            <Button
              className="btn sm"
              onClick={() => {
                setProviderError(false)
                setAttempt((a) => a + 1)
              }}
            >
              <RotateCcw />
              重新连接助手
            </Button>
          )}
          {provider && provider !== 'local' && (
            <p className="prc-warning">
              发送后，{sources[provider]}
              {provider === 'codex' && codexMode === 'cli' ? ' CLI' : ''}{' '}
              将收到文字、该渠道的对话、材料与队列摘要和模型尺寸，不传模型文件。
            </p>
          )}
          {notice && (
            <small role="status" className="prc-convert">
              {notice}
            </small>
          )}
          <form className="prc-composer" onSubmit={send}>
            {options.length > 0 && (
              <div className="prc-commands" role="listbox" id="prc-commands" aria-label="快捷提示">
                {options.map(([Icon, label, prompt], i) => (
                  <Button
                    role="option"
                    key={label}
                    id={'prc-command-' + i}
                    aria-selected={menuIndex === i}
                    onMouseEnter={() => setMenuIndex(i)}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => pick(prompt)}
                  >
                    <Icon />
                    {label}
                    <small>{prompt}</small>
                  </Button>
                ))}
              </div>
            )}
            {unresolved && (
              <div className="prc-row">
                找不到原模型，请重新选择或移除。
                <Button onClick={() => attach(null)} className="btn sm">
                  移除
                </Button>
              </div>
            )}
            {!pending && attached && !inlineModel && (
              <Attachment
                model={attached}
                onRemove={() => attach(null)}
                disabled={!!busy}
                onApply={model ? () => apply({ model }) : undefined}
              />
            )}
            {file && !pending && (
              <p className="prc-convert">发送时上传 · {(file.size / 1048576).toFixed(2)} MB</p>
            )}
            {model && model.format?.toLowerCase() !== 'stl' && (
              <p className="prc-convert">调整后将导出 STL，原有颜色和装配信息不会保留。</p>
            )}
            <Textarea
              ref={composer}
              value={text}
              disabled={!!busy}
              rows={1}
              maxLength={2000}
              aria-label="输入打印需求"
              aria-controls={options.length ? 'prc-commands' : undefined}
              aria-activedescendant={options.length ? 'prc-command-' + menuIndex : undefined}
              onBlur={(e) => {
                if (!e.relatedTarget?.closest?.('.prc-commands')) setDismissed(true)
              }}
              onFocus={() => setDismissed(false)}
              onChange={(e) => {
                setText(e.target.value)
                setMenuIndex(0)
                setDismissed(false)
                setNotice('')
              }}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing || e.keyCode === 229) return
                if (options.length) {
                  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                    e.preventDefault()
                    const i = (menuIndex + (e.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length
                    setMenuIndex(i)
                    document.getElementById('prc-command-' + i)?.scrollIntoView({ block: 'nearest' })
                    return
                  }
                  if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') {
                    e.preventDefault()
                    pick(options[menuIndex][2])
                    return
                  }
                  if (e.key === 'Escape') {
                    e.preventDefault()
                    setDismissed(true)
                    return
                  }
                }
                if (
                  e.key === 'Enter' &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing &&
                  e.keyCode !== 229 &&
                  !window.matchMedia('(pointer: coarse)').matches
                ) {
                  e.preventDefault()
                  e.currentTarget.form.requestSubmit()
                }
              }}
              placeholder={
                attached ? '想调整哪里，或需要怎样的打印效果？' : '描述模型、询问耗材，或输入 / 选择提示…'
              }
            />
            <ComposerActions className="prc-actions">
              <input
                type="file"
                ref={upload}
                hidden
                accept=".stl,.obj,.3mf"
                aria-label="选择模型文件"
                onChange={(e) => {
                  const f = e.target.files[0]
                  e.target.value = ''
                  stage(f)
                }}
              />
              <Button
                type="button"
                className="icon-btn"
                disabled={!!busy}
                onClick={() => upload.current.click()}
                aria-label="上传模型"
                title="上传 STL、OBJ、3MF，最大 80 MB"
              >
                <Paperclip />
              </Button>
              {models.length > 0 && (
                <div className={'prc-picker' + (model ? ' prc-chosen' : '')}>
                  <Box />
                  <span title={model?.name}>
                    {inlineModel ? '沿用此模型' : model ? '当前模型' : '我的模型'}
                  </span>
                  <ChevronDown />
                  <select
                    aria-label="我的模型"
                    value={model?.id || ''}
                    disabled={!!busy}
                    onChange={(e) =>
                      e.target.value === '$library'
                        ? navigate('models')
                        : attach(models.find((m) => m.id === e.target.value) || null)
                    }
                  >
                    <option value="">不附加模型</option>
                    {models.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                    {!file && !text && <option value="$library">打开模型库…</option>}
                  </select>
                </div>
              )}
              {inlineModel && (
                <Button
                  className="icon-btn prc-clear"
                  disabled={!!busy}
                  aria-label="移除附件"
                  title="移除附件"
                  onClick={() => attach(null)}
                >
                  <X />
                </Button>
              )}
              <div className="prc-spacer" />
              {text.length > 1750 && <small>{text.length}/2000</small>}
              <div className="prc-picker">
                <span>
                  {providers.length ? sources[provider] || '选择助手' : providerError ? '离线' : '连接中'}
                </span>
                <ChevronDown />
                <select
                  aria-label="选择助手"
                  disabled={!!busy || !providers.length}
                  value={provider}
                  onChange={(e) => setProvider(e.target.value)}
                >
                  {!provider && <option value="">选择助手</option>}
                  {providers.map((id) => (
                    <option value={id} key={id}>
                      {sources[id]}
                    </option>
                  ))}
                </select>
              </div>
              {pending ? (
                <Button
                  key="stop"
                  type="button"
                  className="prc-send"
                  aria-label="停止等待"
                  onClick={() => request.current?.abort()}
                >
                  <Square fill="currentColor" />
                </Button>
              ) : (
                <ComposerSubmit
                  key="send"
                  type="submit"
                  className="prc-send"
                  disabled={
                    (!text.trim() && !file) || !!busy || !!unresolved || !providers.includes(provider)
                  }
                  aria-label="发送"
                >
                  <ArrowUp />
                </ComposerSubmit>
              )}
            </ComposerActions>
          </form>

          {empty && (
            <div className="prc-examples">
              {choices.map(([Icon, label, prompt]) => (
                <Button key={label} onClick={() => pick(prompt)}>
                  <Icon />
                  {label}
                </Button>
              ))}
            </div>
          )}
          <p className="prc-note">
            {saved ? (store.persistent ? '本机保留 30 天' : '仅当前标签页保留对话') : '离开页面后清空对话'} ·
            确认后才排队
          </p>
        </div>
      </div>
    </section>
  )
}
export default function Chat(props) {
  return <Conversation key={props.user.historyId ?? props.user.id} {...props} />
}
