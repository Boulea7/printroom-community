import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Box,
  Check,
  ChevronDown,
  Clock3,
  Copy,
  Download,
  FileBox,
  Layers,
  MessageSquarePlus,
  Paperclip,
  Printer,
  RotateCcw,
  SlidersHorizontal,
  Square,
  X,
} from 'lucide-react'
import { Button, Textarea, Spinner, ComposerActions, ComposerSubmit, ComposerStatus } from './ui/coss'
import { useStickToBottom } from 'use-stick-to-bottom'
import './Chat.css'

const ModelViewer = lazy(() => import('./ModelViewer'))
const sources = { local: '本地规则', codex: 'Codex', claude: 'Claude' }
const printerStates = { idle: '空闲', printing: '打印中', paused: '已暂停', error: '异常', offline: '离线' }
const examples = [
  [Box, '生成模型', '做一个 40×18×2 mm 的蓝色标签，孔径 4 mm'],
  [Layers, '搭配颜色', '有哪些颜色可以打印？现在上盘了哪些？'],
  [SlidersHorizontal, '调整参数', '用白色 PLA，层高 0.16，填充 20%，打印 2 份，要支撑'],
  [Clock3, '看看排期', '现在提交任务要排多久？'],
]
const formatTime = (minutes) => {
  if (!Number.isFinite(minutes)) return '时间待估'
  const n = Math.max(0, Math.ceil(minutes))
  if (!n) return '暂无排队时间'
  return '约 ' + (n >= 60 ? Math.floor(n / 60) + ' 小时 ' : '') + (n % 60 ? (n % 60) + ' 分钟' : '')
}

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
            <path d="m24 22 20-10 20 10-20 10Zm9 0 11-5 11 5-11 5Z" stroke="white" fill="none" strokeWidth="1.4" />
          )}
        </g>
      ))}
    </svg>
  )
}

function Context({ data }) {
  const [expanded, setExpanded] = useState(false)
  const { printer, materials = [], manualSlots = [], tools = [], jobs = [] } = data
  const device = data.catalog?.active
  const available = materials.filter((m) => m.available)
  const loaded = materials.filter((m) => m.loaded?.length)
  const active = jobs.filter((j) => ['queued', 'ready', 'printing', 'paused', 'awaiting_clear'].includes(j.status))
  const state = printer?.connected ? printerStates[printer.state] || '状态待核' : '未连接'
  return (
    <div className="prc-context">
      <Button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        <span>
          <Printer /> {device?.model || printer?.model || '打印机'} · {state}
        </span>
        <span>{data.connected ? available.length + ' 款材料' : '库存未连接'}</span>
        <span>{active.length ? formatTime(data.waitMin) : '暂无排队'}</span>
        <ChevronDown className={expanded ? 'prc-up' : ''} />
      </Button>
      {expanded && (
        <div className="prc-context-data">
          {device && (
            <p>
              <b>{[device.brand, device.model].filter(Boolean).join(' ')}</b>
              {[
                device.volume?.length && device.volume.join(' × ') + ' mm',
                device.nozzles?.length && '喷嘴 ' + device.nozzles.join(' / ') + ' mm',
                device.note,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}
          <p>
            <b>队列</b>
            {active.length} 项未结束 · {formatTime(data.waitMin)}。实际时间受清台和切片影响。
          </p>
          <p>
            <b>实机上料</b>
            {printer?.connected && loaded.length
              ? loaded.map((m) => m.loaded.join('/') + ' 号 ' + m.material + ' ' + m.color).join('、')
              : '尚未匹配到库存，不代表空盘。'}
          </p>
          {!!manualSlots.length && (
            <p>
              <b>手工登记</b>
              {manualSlots
                .map((s) => {
                  const m = materials.find((x) => x.id === s.materialId)
                  return s.slot + ' 号 ' + (m ? m.material + ' ' + m.color : '待核')
                })
                .join('、')}
            </p>
          )}
          {available.length > 0 && (
            <div className="prc-swatches">
              {available.map((m) => (
                <span key={m.id}>
                  <i style={{ background: m.hex }} />
                  {m.material} {m.color}
                  {!m.verified ? ' · 待核' : ''}
                </span>
              ))}
            </div>
          )}
          {tools.length > 0 && (
            <p>
              <b>设备与工具</b>
              {tools.map((t) => t.name + (t.verified ? '' : '（待核）')).join('、')}
            </p>
          )}
        </div>
      )}
    </div>
  )
}

function SettingsChips({ settings, materials }) {
  const names = {
    layerHeight: '层高',
    nozzle: '喷嘴',
    infill: '填充',
    walls: '壁圈',
    copies: '份数',
    scale: '缩放',
    supports: '支撑',
    notes: '备注',
  }
  return (
    <div className="prc-swatches">
      {(settings?.materialIds || []).map((id) => {
        const m = materials.find((x) => x.id === id)
        return (
          <span key={id}>
            {m ? (
              <>
                <i style={{ background: m.hex }} />
                {m.material} {m.color}
              </>
            ) : (
              '材料待核'
            )}
          </span>
        )
      })}
      {Object.entries(settings || {})
        .filter(([k, v]) => names[k] && v != null && v !== '')
        .map(([k, v]) => (
          <span key={k}>
            {names[k]} {typeof v === 'boolean' ? (v ? '开启' : '关闭') : String(v)}
            {['nozzle', 'layerHeight'].includes(k) ? ' mm' : ['infill', 'scale'].includes(k) ? '%' : ''}
          </span>
        ))}
    </div>
  )
}

/*! Adapted from Beautiful UI ChatComposer, https://www.beautifului.dev/r/chat-composer.json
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
// Bind the reply section to actual responses rather than scheduled demo phases.
function Section({ label, sub, body, action }) {
  return (
    <div className="prc-section flex w-full flex-col gap-1.5">
      <div className="prc-by">
        <img src="/mark.svg" alt="" />
        {label} <span>{sub}</span>
        {action}
      </div>
      <p className="prc-text">{body}</p>
    </div>
  )
}

function Reply({ entry, materials, apply, preview, setPreview, busy }) {
  const { model, settings, content, provider, warning } = entry
  const [copied, setCopied] = useState(false)
  const [copyError, setCopyError] = useState(false)
  const suggestions = settings && Object.keys(settings).length > 0
  const opened = preview === entry.key
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(content)
      setCopied(true)
      setCopyError(false)
      setTimeout(() => setCopied(false), 1600)
    } catch {
      setCopyError(true)
    }
  }
  return (
    <article className="prc-reply">
      <Section
        label="Printroom"
        sub={sources[provider] || provider}
        body={content}
        action={
          <Button className="prc-link prc-copy" aria-label="复制回复" title="复制回复" onClick={copy}>
            {copied ? <Check /> : <Copy />}
            {copied ? '已复制' : copyError ? '请手动复制' : ''}
          </Button>
        }
      />
      {warning && !(suggestions || model) && <p className="prc-warning">{warning}</p>}
      {(suggestions || model) && (
        <div className="prc-result">
          {model && (
            <>
              <div className="prc-file">
                <FileBox />
                <div>
                  <strong title={model.name}>{model.name}</strong>
                  <small>
                    {model.dimensions?.map((v) => Number(v.toFixed(2))).join(' × ')}
                    {model.dimensions ? ' mm · ' : ''}
                    {model.triangles?.toLocaleString() ?? '未知'} 面
                  </small>
                </div>
                <a
                  className="icon-btn"
                  href={'/api/models/' + encodeURIComponent(model.id) + '/download'}
                  download
                  aria-label="下载模型"
                  title="下载模型"
                >
                  <Download />
                </a>
              </div>
              {opened && (
                <div className="prc-preview">
                  <Suspense fallback="正在加载预览…">
                    <ModelViewer model={model} color="#ff5428" />
                  </Suspense>
                </div>
              )}
            </>
          )}
          {suggestions && <SettingsChips settings={settings} materials={materials} />}
          {warning && <p className="prc-result-note">{warning}</p>}
          <div className="prc-result-actions">
            {model && (
              <Button
                type="button"
                className="prc-link"
                onClick={() => setPreview(opened ? null : entry.key)}
                aria-expanded={opened}
              >
                <Box />
                {opened ? '收起预览' : '预览模型'}
              </Button>
            )}
            <Button type="button" className="btn primary sm" disabled={busy} onClick={() => apply(entry)}>
              {model ? '确认打印参数' : '采纳参数'}
              <ArrowRight />
            </Button>
          </div>
        </div>
      )}
    </article>
  )
}

function Conversation({ data, api, refresh, navigate, initial, setInitial }) {
  const [messages, setMessages] = useState([])
  const [text, setText] = useState(initial?.message || '')
  const [model, setModel] = useState(initial?.model || null)
  const [localModels, setLocalModels] = useState([])
  const [provider, setProvider] = useState('local')
  const [providers, setProviders] = useState([])
  const [providerError, setProviderError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [preview, setPreview] = useState(null)
  const [dragging, setDragging] = useState(false)
  const [pending, setPending] = useState(null)
  const { scrollRef, contentRef, scrollToBottom, isAtBottom, isNearBottom } = useStickToBottom({
    initial: 'instant',
    resize: 'instant',
  })
  const [codexMode, setCodexMode] = useState(null)

  const focusAfter = useRef(false)
  const request = useRef(null)
  const composer = useRef(null)

  const upload = useRef(null)
  const apiRef = useRef(api)
  apiRef.current = api
  const models = [
    ...new Map([model, ...localModels, ...(data.models || [])].filter(Boolean).map((x) => [x.id, x])).values(),
  ]
  const empty = !messages.length && !pending
  const selectedResult =
    !!model && messages.some((entry) => entry.role === 'assistant' && entry.model?.id === model.id)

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
        setProvider(list.includes('local') ? 'local' : list[0])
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
  useEffect(() => {
    if (pending) latest()
    if (focusAfter.current && !pending) {
      if (!window.matchMedia('(pointer: coarse)').matches) composer.current?.focus({ preventScroll: true })
      focusAfter.current = false
    }
  }, [messages, pending, error])
  function attach(value) {
    setModel(value)
    setError('')
  }
  function storeModel(value) {
    attach(value)
    setLocalModels((prev) => [value, ...prev.filter((x) => x.id !== value.id)])
    Promise.resolve(refresh()).catch(() => setError('模型已保存，库存刷新失败。'))
  }
  function reset() {
    if (request.current) return
    setMessages([])
    setText('')
    setError('')
    setModel(null)
    setPreview(null)
    setInitial({})
    composer.current?.focus()
  }
  async function addFile(file) {
    if (!file || request.current) return
    if (!/\.(stl|obj|3mf)$/i.test(file.name) || file.size > 80 * 1024 * 1024 || !file.size) {
      setError('请选择不超过 80 MB 的非空 STL、OBJ 或 3MF 文件。')
      return
    }
    const control = new AbortController()
    request.current = control
    setError('')
    setBusy('upload')
    try {
      const body = new FormData()
      body.append('file', file)
      const result = await api('/api/models', { method: 'POST', body, signal: control.signal })
      if (!control.signal.aborted) storeModel(result.model)
    } catch (e) {
      if (!control.signal.aborted) setError(e.message || '上传失败，请重试。')
    } finally {
      request.current = null
      setBusy('')
    }
  }
  async function send(e) {
    e.preventDefault()
    const content = text.trim()
    if (!content || request.current || !providers.includes(provider)) return
    const control = new AbortController()
    request.current = control
    const turn = { role: 'user', content, model, provider, key: messages.length }
    const history = messages
      .filter((m) => m.provider === provider)
      .slice(-8)
      .map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }))
    focusAfter.current = true
    setError('')
    setBusy('send')
    setPending(turn)
    setText('')
    try {
      const result = await api('/api/chat', {
        method: 'POST',
        signal: control.signal,
        body: { message: content, modelId: model?.id, provider, history },
      })
      if (control.signal.aborted) throw Error()
      if (result.model) storeModel(result.model)
      setMessages((prev) => [
        ...prev,
        turn,
        {
          key: turn.key + 1,
          role: 'assistant',
          content: result.reply,
          provider: result.provider,
          warning: result.warning,
          model: result.model,
          sourceModel: model,
          settings: result.settings,
        },
      ])
    } catch (e) {
      setText(content)
      setError(
        control.signal.aborted
          ? '已停止等待。若模型已生成，可从「我的模型」选择。'
          : e.message || '请求未完成，请重试。',
      )
      if (control.signal.aborted && composer.current) Promise.resolve(refresh()).catch(() => {})
    } finally {
      request.current = null
      setBusy('')
      setPending(null)
    }
  }
  function apply(entry) {
    const next = entry.model || entry.sourceModel || model
    const draft = initial?.draft ? { ...initial.draft } : undefined
    if (draft && (next?.id !== initial?.model?.id || Object.keys(entry.settings || {}).length)) {
      draft.durationMin = ''
      if (next?.id !== initial?.model?.id) delete draft.title
    }
    setInitial({
      ...initial,
      draft,
      model: next,
      settings: { ...initial?.settings, ...entry.settings },
      message: '',
    })
    navigate('submit')
  }
  return (
    <section
      className={'prc-chat ' + (empty ? 'prc-empty' : 'prc-active')}
      aria-label="打印助手"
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
        else addFile(e.dataTransfer.files[0])
      }}
    >
      {dragging && <div className="prc-drop">松开以上传一个模型</div>}
      <div className="prc-top">
        <h1>打印助手</h1>
        <Button
          type="button"
          className="btn sm"
          onClick={reset}
          disabled={!!busy || (!messages.length && !model && !text)}
        >
          <MessageSquarePlus />
          新对话
        </Button>
      </div>
      <Context data={data} />
      {empty ? (
        <header className="prc-hero">
          <Slices />
          <h2>今天想打印什么？</h2>
          <p>描述一个想法，或上传模型，一起选材料、调尺寸。</p>
        </header>
      ) : (
        <div className="prc-scroll" ref={scrollRef} role="log" aria-label="对话记录" tabIndex={0}>
          <div className="prc-thread" ref={contentRef}>
            {[...messages, ...(pending ? [pending] : [])].map((entry) =>
              entry.role === 'user' ? (
                <article key={entry.key} className="prc-user">
                  {entry.model && (
                    <span>
                      <FileBox />
                      {entry.model.name}
                    </span>
                  )}
                  <p className="prc-text">{entry.content}</p>
                </article>
              ) : (
                <Reply
                  key={entry.key}
                  entry={entry}
                  materials={data.materials || []}
                  apply={apply}
                  preview={preview}
                  setPreview={setPreview}
                  busy={!!busy}
                />
              ),
            )}
            {pending && (
              <ComposerStatus className="prc-thinking">
                <span>
                  {Array.from({ length: 7 }, (_, i) => (
                    <i key={i} style={{ '--i': i }} />
                  ))}
                </span>
                等待{sources[provider]}响应
              </ComposerStatus>
            )}
          </div>
        </div>
      )}
      <div className="prc-dock">
        {!isAtBottom && !isNearBottom && !empty && (
          <Button type="button" className="prc-jump" onClick={latest}>
            <ArrowDown />
            跳到最新
          </Button>
        )}
        {error && (
          <div role="alert" className="prc-warning">
            {error}
          </div>
        )}
        {providerError && (
          <Button
            type="button"
            className="prc-link"
            onClick={() => {
              setProviderError(false)
              setAttempt((a) => a + 1)
            }}
          >
            <RotateCcw />
            助手暂时不可用，重新连接
          </Button>
        )}
        {provider !== 'local' && (
          <p className="prc-warning">
            发送后，{sources[provider]}
            {provider === 'codex' && codexMode === 'cli' ? ' CLI' : ''}{' '}
            将收到文字、该渠道的对话、材料与队列摘要和模型尺寸，不传模型文件。
          </p>
        )}
        <form className="prc-composer" onSubmit={send}>
          {model && !selectedResult && (
            <div className="prc-file">
              <FileBox />
              <div>
                <strong title={model.name}>{model.name}</strong>
                <small>
                  {model.format?.toUpperCase()} · {model.triangles?.toLocaleString() ?? '未知'} 面
                </small>
              </div>
              <Button
                type="button"
                className="prc-link prc-use"
                disabled={!!busy}
                onClick={() => apply({ model })}
              >
                去确认
                <ArrowRight />
              </Button>
              <Button
                type="button"
                className="icon-btn"
                aria-label="移除附件"
                disabled={!!busy}
                onClick={() => attach(null)}
              >
                <X />
              </Button>
            </div>
          )}
          {model && model.format?.toLowerCase() !== 'stl' && (
            <p className="prc-convert">调整后将导出 STL，原有颜色和装配信息不会保留。</p>
          )}
          <Textarea
            ref={composer}
            value={text}
            disabled={busy === 'send'}
            rows={1}
            maxLength={2000}
            aria-label="输入打印需求"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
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
            placeholder={model ? '想调整哪里，或需要怎样的打印效果？' : '描述模型、询问耗材或排队时间…'}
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
                addFile(f)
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
              {busy === 'upload' ? <Spinner aria-label="模型上传中" /> : <Paperclip />}
            </Button>
            {models.length > 0 && (
              <div className={'prc-picker' + (selectedResult ? ' prc-chosen' : '')}>
                <Box />
                <span title={model?.name}>{selectedResult ? '当前模型' : '我的模型'}</span>
                <ChevronDown />
                <select
                  aria-label="我的模型"
                  value={model?.id || ''}
                  disabled={!!busy}
                  onChange={(e) => attach(models.find((m) => m.id === e.target.value) || null)}
                >
                  <option value="">不附加模型</option>
                  {models.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="prc-spacer" />
            {text.length > 1750 && <small>{text.length}/2000</small>}
            <div className="prc-picker">
              <span>{providers.length ? sources[provider] : providerError ? '离线' : '连接中'}</span>
              <ChevronDown />
              <select
                aria-label="选择助手"
                disabled={!!busy || !providers.length}
                value={provider}
                onChange={(e) => setProvider(e.target.value)}
              >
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
                disabled={!text.trim() || !!busy || !providers.length}
                aria-label="发送"
              >
                <ArrowUp />
              </ComposerSubmit>
            )}
          </ComposerActions>
        </form>
        {empty && (
          <div className="prc-examples">
            {examples.map(([Icon, label, prompt], i) => {
              const edit = i === 0 && model
              return (
                <Button
                  type="button"
                  key={label}
                  disabled={!!busy}
                  onClick={() => {
                    setText(edit ? '缩放到 80%，绕 Z 轴旋转 90 度，减面到 5000 面' : prompt)
                    composer.current?.focus()
                  }}
                >
                  <Icon />
                  {edit ? '修改模型' : label}
                </Button>
              )
            })}
          </div>
        )}
        {empty && (
          <p className="prc-note">
            {busy === 'upload' ? '正在上传模型…' : provider === 'local' ? '本地规则处理。' : ''}
            建议需确认后再排队。离开此页将清空对话，模型仍会保留。
          </p>
        )}
      </div>
    </section>
  )
}

export default function Chat(props) {
  return <Conversation key={props.user?.id} {...props} />
}
