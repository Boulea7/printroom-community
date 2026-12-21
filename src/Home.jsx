// Lobe UI and CopilotKit licenses: src/upstream/lobe/LICENSE
/*! Beautiful UI · MIT © 2026 Shane Levine. Source adaptations below, see
 * src/upstream/beautiful/{LICENSE,manifest.json,raw/components/primitives}. */
import { Accordion as BaseUIAccordion } from '@base-ui/react/accordion'
import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Box,
  Check,
  ChevronDown,
  Clock3,
  CloudOff,
  FileBox,
  FolderOpen,
  Layers3,
  LockKeyhole,
  ListPlus,
  ListOrdered,
  Spool,
  Paperclip,
  Plus,
  Tag,
  Upload,
  X,
} from 'lucide-react'
import { ChatComposer } from './upstream/beautiful/Chat'
import { StreamText } from './upstream/beautiful/raw/components/atoms/StreamText'
import { AssistantAvatar } from './chat/AssistantAvatar'
import { SegmentedControl } from './upstream/affect/segmented-control'
import { StatusDot } from './upstream/arc/status-dot'
import { AnimatedCounter } from './upstream/arc/animated-counter'
import { Button } from './upstream/coss/ui/button'
import { Badge } from './upstream/coss/ui/badge'
import { Card } from './upstream/coss/ui/card'
import { Progress } from './upstream/coss/ui/progress'
import { Textarea } from './upstream/coss/ui/textarea'
import { Empty, EmptyMedia, EmptyDescription } from './upstream/coss/ui/empty'
import Printer3D from './Printer3D'
import { h3c, presets } from './catalog.mjs'
import './Home.css'

const pendingLabel = import.meta.env?.VITE_PRINTROOM_PENDING?.trim()
const pendingNote = import.meta.env?.VITE_PRINTROOM_PENDING_NOTE?.trim()

const deviceLabels = {
  idle: '空闲',
  printing: '打印中',
  paused: '已暂停',
  error: '需要检查',
  offline: '未连接',
}
const jobLabels = {
  queued: '待审核',
  ready: '待打印',
  printing: '打印中',
  paused: '已暂停',
  awaiting_clear: '待清台',
}
const formatTime = (minutes) => {
  if (!Number.isFinite(minutes) || minutes < 0) return '待估算'
  const n = Math.ceil(minutes)
  return n < 60 ? n + ' 分钟' : Math.floor(n / 60) + ' 小时' + (n % 60 ? ' ' + (n % 60) + ' 分钟' : '')
}
const fullName = (m) => m.material + ' · ' + m.color + (m.color.length === 1 ? '色' : '')
const quantity = (m) =>
  (m.verified ? '' : '约 ') +
  (m.grams >= 1000 && m.grams % 10 === 0 ? m.grams / 1000 + ' kg' : m.grams + ' g')

function deviceProfile(catalog, printer) {
  if (catalog?.active) return catalog.active
  if (!printer.model) return h3c
  const sameModel = (item) => item.model.toLowerCase() === printer.model.toLowerCase()
  return (
    catalog?.models?.find(sameModel) ||
    presets.find(sameModel) || {
      brand: printer.brand,
      model: printer.model,
      family: 'generic',
    }
  )
}

// Beautiful UI StreamText animates the fixed page title only. Keep the full
// accessible heading in flow for stable measurements and a single announcement.
const title = '今天想打印什么？'
let introduced = false
function Welcome() {
  const [animate, setAnimate] = useState(
    () =>
      !introduced &&
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches,
  )
  useEffect(() => {
    introduced = true
  }, [])
  return (
    <h1 id="ph-question">
      <span className={animate ? 'opacity-0' : undefined}>{title}</span>
      {animate && (
        <span aria-hidden="true" className="absolute inset-0 pointer-events-none">
          <StreamText
            text={title}
            charsPerTick={1}
            tickMs={34}
            blurTail={2}
            caret={false}
            onDone={() => setAnimate(false)}
          />
        </span>
      )}
    </h1>
  )
}

function fileIssue(file) {
  return !/\.(stl|obj|3mf)$/i.test(file.name) || !file.size || file.size > 80 * 1024 * 1024
    ? '请选择不超过 80 MiB 的 STL、OBJ 或 3MF 文件。'
    : ''
}

function QuickChat({ open, navigate, api, setInitial }) {
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState('')
  const uploadControl = useRef(null)
  const modelPicker = useRef(null)
  useEffect(() => () => uploadControl.current?.abort(), [])
  async function uploadModel(modelFile) {
    if (!modelFile || uploadControl.current) return
    const problem = fileIssue(modelFile)
    setUploadError(problem)
    if (problem) return
    const request = new AbortController()
    uploadControl.current = request
    setUploading(true)
    try {
      const body = new FormData()
      body.append('file', modelFile)
      const { model } = await api('/api/models', { method: 'POST', body, signal: request.signal })
      if (request.signal.aborted) return
      setInitial({ model })
      navigate('submit')
    } catch (error) {
      if (!request.signal.aborted) setUploadError(error.message || '上传未完成，请重试。')
    } finally {
      uploadControl.current = null
      if (!request.signal.aborted) setUploading(false)
    }
  }
  const [text, setText] = useState('')
  const [file, setFile] = useState(null)
  const [error, setError] = useState('')
  const input = useRef(null)
  const picker = useRef(null)
  function attach(event) {
    const upload = event.target.files?.[0]
    event.target.value = ''
    if (!upload) return
    const problem = fileIssue(upload)
    setError(problem)
    if (problem) return
    setFile(upload)
    input.current?.focus()
  }
  function proceed() {
    open({ text: text.trim(), file })
  }
  return (
    <section className="ph-start" aria-labelledby="ph-question">
      <Welcome />
      <input
        type="file"
        ref={picker}
        accept=".stl,.obj,.3mf"
        hidden
        aria-label="选择模型文件"
        onChange={attach}
      />
      <ChatComposer
        allowEmpty={Boolean(file)}
        className="ph-entry"
        value={text}
        onChange={setText}
        inputRef={input}
        Input={Textarea}
        Send={Button}
        inputProps={{ unstyled: true, name: 'prompt', autoComplete: 'off', 'aria-label': '描述想打印的物件' }}
        placeholder="描述想法，或添加模型询问打印建议…"
        maxLength={2000}
        onSubmit={proceed}
        sendProps={{ 'aria-label': '在对话中继续', title: '在对话中继续', size: 'icon-lg', variant: 'ghost' }}
        attachment={
          <>
            {file && (
              <div className="ph-attach">
                <FileBox />
                <span className="truncate">{file.name}</span>
                <Button variant="ghost" size="icon-xs" aria-label="移除附件" onClick={() => setFile(null)}>
                  <X />
                </Button>
              </div>
            )}
            {error && (
              <p role="alert">
                {error}
                <Button variant="ghost" size="icon-xs" onClick={() => setError('')} aria-label="清除提示">
                  <X />
                </Button>
              </p>
            )}
          </>
        }
        actions={
          <>
            <Button
              variant="outline"
              size="icon-lg"
              className="rounded-full"
              title="添加 STL、OBJ 或 3MF 模型"
              aria-label="添加对话附件"
              onClick={() => picker.current?.click()}
            >
              {file ? <Paperclip /> : <Plus />}
            </Button>
            <Button
              variant="ghost"
              className="ph-assistant rounded-full text-sm"
              onClick={proceed}
              aria-label="打开打印助手对话"
            >
              <span aria-hidden="true">
                <AssistantAvatar provider="local" size={36} />
              </span>
              打印助手
            </Button>
          </>
        }
      >
        <ArrowUp />
      </ChatComposer>
      <input
        type="file"
        hidden
        ref={modelPicker}
        accept=".stl,.obj,.3mf"
        aria-label="选择要打印的模型"
        onChange={(event) => {
          const next = event.target.files?.[0]
          event.target.value = ''
          uploadModel(next)
        }}
      />
      <div className="ph-shortcuts">
        <Button
          className="rounded-full px-4 text-sm"
          size="lg"
          disabled={uploading}
          onClick={() => (file ? uploadModel(file) : modelPicker.current?.click())}
          title="上传后进入参数确认页，不会自动排队"
        >
          <Upload />
          {uploading ? '正在上传…' : file ? '用附件新建任务' : '上传模型'}
        </Button>
        <Button
          className="rounded-full px-4 text-sm"
          size="lg"
          variant="outline"
          disabled={uploading}
          onClick={() => navigate('submit')}
        >
          <ListPlus />
          新建任务
        </Button>
        <Button
          className="rounded-full px-4 text-sm"
          size="lg"
          variant="ghost"
          disabled={uploading}
          onClick={() => navigate('models')}
        >
          <FolderOpen />
          我的模型
        </Button>
      </div>
      {uploadError && (
        <p className="mt-2 text-center text-sm text-destructive-foreground" role="alert">
          {uploadError}
        </p>
      )}
    </section>
  )
}
function Device({ profile, printer, materials, active, waitMin, navigate }) {
  const { brand, model, volume } = profile
  const isH3C = profile.id === h3c.id
  const hasVolume = volume?.length === 3 && volume.every((n) => Number.isFinite(n) && n > 0)
  const state = printer.connected ? printer.state : 'offline'
  const offline = state === 'offline'
  const status = (offline && pendingLabel) || deviceLabels[state] || '未知'
  const waitingForDevice = offline && !active.length
  const blocked = active[0]?.status === 'awaiting_clear'
  const printing = state === 'printing' || state === 'paused'
  const progress =
    printing && Number.isFinite(printer.progress) ? Math.max(0, Math.min(100, printer.progress)) : null
  let note = '提交任务后，机主会核对材料和切片。'
  if (blocked) note = '上一件等待取件，清台后才能开始下一单。'
  else if (offline) note = pendingNote || '可先提交模型，实际开打时间由机主确认。'
  else if (state === 'paused') note = '打印已暂停，恢复后重新估算等待时间。'
  else if (state === 'error') note = '设备需要机主处理，开打时间待确认。'
  else if (printing)
    note =
      '本次打印' +
      (Number.isFinite(printer.remainingMin)
        ? '预计还需 ' + formatTime(printer.remainingMin)
        : '剩余时间待更新')
  const unknown =
    waitingForDevice ||
    state === 'paused' ||
    state === 'error' ||
    active[0]?.status === 'paused' ||
    (printing && !Number.isFinite(printer.remainingMin) && !active.length)

  const signal =
    { printing: 'online', idle: 'online', offline: 'offline', paused: 'away', error: 'degraded' }[state] ||
    'offline'
  return (
    <Card className="ph-device" render={<section aria-label="设备概况" />}>
      <div className="ph-machine">
        <div className="min-w-0">
          <StatusDot status={signal} label={status} pulse={state === 'printing'} announce size="sm" />
          <h2>
            {brand} {model}
          </h2>
          <div className="ph-spec">
            {isH3C && <span>AMS 3H</span>}
            {hasVolume && <span>{volume.join(' × ')} mm</span>}
          </div>
          <p>{note}</p>
          {progress !== null && (
            <div className="flex items-center gap-2">
              <Progress value={progress} aria-label="设备打印进度" />
              <span>{Math.round(progress)}%</span>
            </div>
          )}
        </div>
        <div className="ph-model">
          <Printer3D printer={printer} materials={materials} profile={profile} />
        </div>
      </div>
      <dl className="ph-figures">
        <div>
          <dt>队列任务</dt>
          <dd>
            <AnimatedCounter value={active.length} locale="zh-CN" /> 项
          </dd>
        </div>
        <div>
          <dt>
            {waitingForDevice
              ? '预计开打'
              : active.length || printing
                ? '队列剩余估时（含清台）'
                : '新任务预计等待'}
          </dt>
          <dd>{unknown ? '待确认' : formatTime(waitMin)}</dd>
        </div>
        <Button size="icon" variant="ghost" aria-label="进入打印队列" onClick={() => navigate('queue')}>
          <ArrowUpRight />
        </Button>
      </dl>
    </Card>
  )
}

const ideas = [
  {
    key: 'tag',
    icon: Tag,
    short: '带孔小标签',
    body: '先做一块 40 × 18 mm 的小标签，试试文字与颜色。',
    prompt: '做一个 40 × 18 × 2 mm 的标签，孔径 4 mm。',
  },
  {
    key: 'box',
    icon: Box,
    short: '桌面收纳盒',
    body: '从一个小收纳盒开始，先确认尺寸和壁厚。',
    prompt: '做一个 60 × 40 × 25 mm 的开口收纳盒，壁厚 2 mm。',
  },
  {
    key: 'palette',
    icon: Layers3,
    short: '选颜色',
    body: '查一下手头有哪些颜色，选两种适合搭配的材料。',
    prompt: '目前在库与机上的材料分别有哪些？我想打印双色小标签。',
  },
]

// Lobe UI src/FollowUp/FollowUp.tsx
// Use the same item protocol for picking a prompt and opening it as a draft.
function FollowUp({ items, onFollowUp, title, selected }) {
  if (!items.length) return null
  return (
    <div className="ph-followup">
      {title != null && <span>{title}</span>}
      <div className="ph-followup-items">
        {items.map((raw, index) => {
          const item = typeof raw === 'string' ? { label: raw, message: raw } : raw
          const message = item.message ?? (typeof item.label === 'string' ? item.label : String(index))
          return (
            <Button
              key={item.key ?? message + '-' + index}
              type="button"
              variant="outline"
              aria-pressed={item.key === selected}
              onClick={(event) => {
                event.stopPropagation()
                onFollowUp?.(message, item, index)
              }}
            >
              {item.label}
            </Button>
          )
        })}
      </div>
    </div>
  )
}

// Lobe UI src/GuideCard/GuideCard.tsx
function GuideCard({ cover, onClose, title, desc, children }) {
  return (
    <Card className="ph-guide" data-variant="filled">
      {onClose && (
        <Button
          size="icon-sm"
          variant="ghost"
          className="ph-guide-close"
          aria-label="收起打印灵感"
          onClick={onClose}
        >
          <X />
        </Button>
      )}
      {cover && (
        <span className="ph-guide-cover" aria-hidden>
          {cover}
        </span>
      )}
      <div className="ph-guide-content">
        {title && <h3>{title}</h3>}
        {desc && <p>{desc}</p>}
        {children}
      </div>
    </Card>
  )
}

// Beautiful UI RecommendationCard selector and draft action, now inline.
function RecommendationCard({ openChat }) {
  const [selected, setSelected] = useState(0)
  const [show, setShow] = useState(true)
  const active = ideas[selected]
  if (!show)
    return (
      <div className="ph-empty-row">
        <span>队列为空</span>
        <Button size="sm" variant="ghost" onClick={() => setShow(true)}>
          查看打印灵感
          <ChevronDown />
        </Button>
      </div>
    )
  return (
    <GuideCard
      cover={<active.icon size={21} />}
      title="队列为空"
      desc={active.body}
      onClose={() => setShow(false)}
    >
      <div className="ph-guide-actions">
        <FollowUp
          selected={active.key}
          items={ideas.map((idea) => ({ key: idea.key, label: idea.short, message: idea.prompt }))}
          onFollowUp={(_, __, index) => setSelected(index)}
        />
        <Button variant="ghost" size="sm" onClick={() => openChat({ text: active.prompt })}>
          在对话中试试
          <ArrowRight />
        </Button>
      </div>
    </GuideCard>
  )
}

// Lobe UI src/Accordion/Accordion.tsx
// Lobe UI src/Accordion/atoms.tsx
// Base UI handles keyboard navigation, panel relationships and focus.
function Accordion({ items, multiple = true, keepMounted = false }) {
  return (
    <BaseUIAccordion.Root multiple={multiple} className="ph-accordion">
      {items.map((item) => (
        <BaseUIAccordion.Item key={item.key} value={item.key} disabled={item.disabled}>
          <BaseUIAccordion.Header className="ph-accordion-head">
            <BaseUIAccordion.Trigger className="ph-accordion-trigger">
              {item.title}
              <ChevronDown size={16} className="ph-indicator" />
            </BaseUIAccordion.Trigger>
            {item.action && <span className="ph-accordion-action">{item.action}</span>}
          </BaseUIAccordion.Header>
          <BaseUIAccordion.Panel className="ph-panel" keepMounted={keepMounted}>
            <div className="ph-panel-content">{item.children}</div>
          </BaseUIAccordion.Panel>
        </BaseUIAccordion.Item>
      ))}
    </BaseUIAccordion.Root>
  )
}

// Beautiful UI TaskRows list, each job is an independently expandable item.
function TaskRows({ rows, inspect }) {
  const items = rows.map((row) => ({
    key: row.key,
    title: (
      <>
        <span className="ph-position">{row.step}</span>
        <span className="ph-job">
          <span className="ph-job-title">
            {row.private && <LockKeyhole size={14} aria-label="私密任务" />}
            <span className="truncate" title={row.label}>
              {row.label}
            </span>
            {row.own && <Badge variant="outline">我的</Badge>}
          </span>
          <span className="ph-job-time">{row.amount}</span>
        </span>
        <Badge variant={row.status === 'printing' ? 'success' : 'secondary'}>{jobLabels[row.status]}</Badge>
      </>
    ),
    action: (
      <Button
        variant="ghost"
        size="icon"
        aria-label={'查看任务 ' + row.label}
        onClick={() => inspect(row.key)}
      >
        <ArrowUpRight />
      </Button>
    ),
    children: (
      <dl>
        {row.details.map((d) => (
          <div key={d.label}>
            <dt>{d.label}</dt>
            <dd>{d.meta}</dd>
          </div>
        ))}
      </dl>
    ),
  }))
  return (
    <Card className="ph-jobs">
      <Accordion items={items} keepMounted />
    </Card>
  )
}

function Jobs({ active, open, go, openChat, turnaroundMin }) {
  const rows = active.slice(0, 3).map((j) => ({
    key: j.id,
    step: j.position,
    label: j.title,
    status: j.status,
    private: j.private,
    own: j.own,
    amount:
      j.status === 'awaiting_clear'
        ? '等待取件'
        : j.status === 'paused'
          ? '待恢复'
          : j.status === 'printing'
            ? '剩 ' + formatTime(j.remainingMin)
            : formatTime(j.durationMin),
    details: [
      { label: '预计用时', meta: formatTime(j.durationMin) },
      ...(turnaroundMin > 0 ? [{ label: '清台预留', meta: formatTime(turnaroundMin) }] : []),
      ...(['printing', 'paused'].includes(j.status)
        ? [{ label: '剩余用时', meta: formatTime(j.remainingMin) }]
        : j.status === 'awaiting_clear'
          ? [{ label: '下一步', meta: '取件并清台' }]
          : [{ label: '前方工作量', meta: j.waitMin === 0 ? '队首 · 前方无任务' : formatTime(j.waitMin) }]),
    ],
  }))
  return (
    <section>
      <div className="ph-rowhead">
        <h2>
          <ListOrdered />
          打印队列
        </h2>
        <Button variant="ghost" size="sm" onClick={go}>
          全部任务
          <ArrowUpRight />
        </Button>
      </div>
      {rows.length ? <TaskRows rows={rows} inspect={open} /> : <RecommendationCard openChat={openChat} />}
    </section>
  )
}

const shelfModes = [
  { value: 'stock', label: '库存' },
  { value: 'live', label: '机上' },
  { value: 'manual', label: '手动登记' },
]

// Lobe UI src/EntityCard/EntityCard.tsx
// Horizontal image slot with coss tags and actions. No external links or ratings.
function EntityCard({ image, subtitle, badge, title, description, actions, onAction }) {
  const shownActions = (actions ?? []).slice(0, 3)
  function runAction(action, index, event) {
    event.stopPropagation()
    if (action.onClick) action.onClick(event)
    else onAction?.(action, index)
  }
  return (
    <div data-layout="horizontal" className="ph-entity">
      {image != null && <div className="ph-entity-image">{image}</div>}
      <div className="ph-entity-body">
        {(subtitle != null || badge != null) && (
          <div className="ph-entity-head">
            {subtitle != null && <span>{subtitle}</span>}
            {badge && <Badge variant={badge.color ?? 'secondary'}>{badge.label}</Badge>}
          </div>
        )}
        <strong>{title}</strong>
        {description != null && <span>{description}</span>}
        {shownActions.length > 0 && (
          <div className="ph-entity-actions">
            {shownActions.map((action, index) => (
              <Button
                key={action.key ?? index}
                size="sm"
                variant={action.variant ?? 'outline'}
                onClick={(event) => runAction(action, index, event)}
              >
                {action.label}
              </Button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

// InsightCards.tsx → AllocationCard. Keep the selected segment, segmented
// bar, legend and detail area. Use mass rather than price. A minimum hit
// area keeps nearly empty spools operable. Slot mode has equal-width cells.
function AllocationCard({ segments, select, bySlot }) {
  const [selected, setSelected] = useState()
  const active = segments.find((s) => s.name === selected && s.id) ?? segments.find((s) => s.id)
  return (
    <>
      {(segments.length > 1 || bySlot) && (
        <div className="ph-segments mt-4 flex gap-1" role="group" aria-label="选择耗材颜色">
          {segments.map((s) => (
            <Button
              key={s.name}
              variant="ghost"
              size="icon"
              disabled={!s.id}
              aria-pressed={active === s}
              aria-label={s.label + (s.notice ? ' · ' + s.notice : '')}
              title={s.label + (s.id ? ' · ' + s.amount + (s.notice ? ' · ' + s.notice : '') : '')}
              onClick={() => setSelected(s.name)}
              className="relative h-full overflow-hidden rounded-full transition-[opacity,transform,box-shadow] duration-300 active:scale-[0.98]"
              style={{
                flexGrow: bySlot ? 1 : s.grams,
                background: s.hex,
                opacity: active && active !== s ? 0.86 : 1,
                transitionTimingFunction: 'cubic-bezier(0.16,1,0.3,1)',
              }}
            >
              <span
                className="absolute inset-y-1 left-1 rounded-full bg-white/25 transition-[width,opacity] duration-500"
                style={{ width: active === s ? 'calc(100% - 8px)' : '0%', opacity: active === s ? 1 : 0 }}
              />
              {active === s &&
                (s.verified && s.available ? (
                  <Check className="relative rounded-full bg-white p-0.5 text-black" />
                ) : (
                  <Clock3 className="relative rounded-full bg-white text-black" />
                ))}
            </Button>
          ))}
        </div>
      )}
      {active ? (
        <EntityCard
          image={<span className="ph-reel" aria-hidden style={{ '--spool': active.hex }} />}
          badge={active.notice ? { label: active.notice, color: 'warning' } : null}
          title={active.label}
          subtitle={active.amount + ' · ' + active.diameter + ' mm'}
          description={
            active.available && !active.verified ? '数量为预估，需机主验收并装料后才能打印。' : null
          }
          actions={
            active.available
              ? [
                  {
                    key: active.id,
                    label: (
                      <>
                        {active.verified ? '用此材料' : '预选材料'}
                        <ArrowRight />
                      </>
                    ),
                  },
                ]
              : []
          }
          onAction={(action) => select(action.key)}
        />
      ) : (
        <p className="mt-2 text-sm text-ink-2">料槽尚未匹配库存。</p>
      )}
    </>
  )
}

function Shelf({ data, select, go, admin }) {
  const [mode, change] = useState('stock')
  const { materials = [], manualSlots = [], liveSlots = [], connected, printer } = data
  const bySlot = mode !== 'stock'
  const slots = mode === 'live' ? liveSlots : manualSlots
  const colors = bySlot
    ? slots.map((s) => ({ ...s, ...materials.find((m) => m.id === s.materialId) }))
    : materials.filter((m) => m.available)
  const segments = colors.map((m) => ({
    ...m,
    name: m.slot ?? m.id,
    amount: m.id ? quantity(m) : '',
    notice: !m.id ? '' : !m.available ? '暂不可选' : !m.verified ? '待验收' : '',
    label: (m.slot ? '槽 ' + m.slot + ' · ' : '') + (m.id ? fullName(m) : '未匹配库存'),
  }))
  const empty = !connected
    ? '库存未连接，暂时无法确认可用材料。'
    : mode === 'live'
      ? printer?.connected
        ? '设备尚未上报料槽。'
        : '设备未连接，实际装载未知。'
      : mode === 'manual'
        ? '机主暂未登记料槽。'
        : admin
          ? '尚无可用耗材，登记后即可供成员选择。'
          : '暂无可用耗材，仍可上传模型，等机主补料后再排队。'
  return (
    <Card className="ph-shelf" render={<section aria-label="可选耗材" />}>
      <div className="ph-rowhead">
        <h2>
          <Spool />
          可选耗材
        </h2>
        <Button variant="ghost" size="sm" onClick={go}>
          材料与工具
          <ArrowUpRight />
        </Button>
      </div>
      <SegmentedControl
        fullWidth
        size="sm"
        className="mt-2"
        aria-label="耗材来源"
        options={shelfModes}
        value={mode}
        onChange={change}
      />
      {segments.length ? (
        <AllocationCard key={mode} segments={segments} select={select} bySlot={bySlot} />
      ) : (
        <Empty className="gap-2 px-0 py-4 md:py-4">
          <EmptyMedia>{mode === 'live' ? <CloudOff /> : <Layers3 />}</EmptyMedia>
          <EmptyDescription>{empty}</EmptyDescription>
          {admin && (
            <Button variant="outline" size="sm" onClick={go}>
              {bySlot ? '核对料槽' : '管理库存'}
              <ArrowRight />
            </Button>
          )}
        </Empty>
      )}
    </Card>
  )
}

export default function Home({ data, navigate, initial, setInitial, api, user }) {
  const { printer = {}, materials = [], jobs = [], waitMin } = data
  const profile = deviceProfile(data.catalog, printer)
  const active = jobs.filter((j) => j.position != null && Object.hasOwn(jobLabels, j.status))
  function openChat(chatDraft) {
    setInitial({ chatDraft })
    navigate('chat')
  }
  function open(id) {
    setInitial({ ...initial, jobId: id })
    navigate('queue')
  }
  function select(id) {
    setInitial({
      ...initial,
      settings: { ...initial?.settings, materialIds: [id] },
    })
    navigate('submit')
  }
  return (
    <div className="ph bui-theme">
      <QuickChat open={openChat} navigate={navigate} api={api} setInitial={setInitial} />
      <div className="ph-summary">
        <Device {...{ profile, printer, materials, active, waitMin, navigate }} />
        <Shelf {...{ data, select }} admin={user?.role === 'admin'} go={() => navigate('materials')} />
      </div>
      <Jobs {...{ active, open, openChat }} turnaroundMin={data.turnaroundMin} go={() => navigate('queue')} />
    </div>
  )
}
