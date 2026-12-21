/*! Beautiful UI · MIT © 2026 Shane Levine. Source adaptations below, see
 * src/upstream/beautiful/{LICENSE,manifest.json,raw/components/primitives}. */
import { useRef, useState } from 'react'
import {
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Box,
  Check,
  ChevronDown,
  CloudOff,
  FileBox,
  FolderOpen,
  Layers3,
  LockKeyhole,
  MessageCircle,
  Paperclip,
  Plus,
  Tag,
  Upload,
  X,
} from 'lucide-react'
import { ChatComposer } from './upstream/beautiful/Chat'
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
  queued: '排队中',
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

function QuickChat({ open, navigate }) {
  const [text, setText] = useState('')
  const [file, setFile] = useState(null)
  const [error, setError] = useState('')
  const input = useRef(null)
  const picker = useRef(null)
  function attach(event) {
    const upload = event.target.files?.[0]
    event.target.value = ''
    if (!upload) return
    if (!/\.(stl|obj|3mf)$/i.test(upload.name) || !upload.size || upload.size > 80 * 1024 * 1024) {
      setError('请选择不超过 80 MiB 的 STL、OBJ 或 3MF 文件。')
      return
    }
    setFile(upload)
    setError('')
    input.current?.focus()
  }
  function proceed() {
    open({ text: text.trim(), file })
  }
  return (
    <section className="ph-start" aria-labelledby="ph-question">
      <h1 id="ph-question">今天想打印什么？</h1>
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
        placeholder="描述想法、询问材料，或添加模型文件…"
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
            <Button variant="ghost" className="rounded-full text-sm" onClick={proceed}>
              <MessageCircle />
              打开对话
            </Button>
          </>
        }
      >
        <ArrowUp />
      </ChatComposer>
      <div className="ph-shortcuts">
        <Button className="rounded-full px-4 text-sm" size="lg" onClick={() => navigate('submit')}>
          <Upload />
          上传模型
        </Button>
        <Button
          className="rounded-full px-4 text-sm"
          size="lg"
          variant="outline"
          onClick={() => navigate('models')}
        >
          <FolderOpen />
          我的模型
        </Button>
      </div>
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
          <dt>{waitingForDevice ? '预计开打' : offline ? '前方队列估时' : '新任务预计等待'}</dt>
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

// RecommendationCard.tsx · alternatives drawer, selector and action. A draft
// takes the place of the sample's simulated "accepted" state.
function RecommendationCard({ openChat }) {
  const [selected, setSelected] = useState(0)
  const [open, setOpen] = useState(false)
  const active = ideas[selected]
  const others = ideas.map((o, i) => ({ o, i })).filter(({ i }) => i !== selected)
  return (
    <Card className="ph-tip overflow-hidden">
      <div className="flex items-center gap-4 p-4">
        <span className="ph-tip-icon">
          <active.icon />
        </span>
        <div className="min-w-0 flex-1">
          <strong className="text-sm font-medium">队列为空</strong>
          <p key={active.key} className="mt-1 text-[13px] leading-relaxed text-ink-2">
            {active.body}
          </p>
        </div>
        <div className="ph-tip-actions">
          <Button variant="ghost" size="sm" aria-expanded={open} onClick={() => setOpen(!open)}>
            换个想法
            <ChevronDown />
          </Button>
          <Button variant="outline" size="sm" onClick={() => openChat({ text: active.prompt })}>
            在对话中试试
            <ArrowRight />
          </Button>
        </div>
      </div>
      <div
        className="grid transition-[grid-template-rows,opacity] duration-300"
        inert={!open}
        style={{
          gridTemplateRows: open ? '1fr' : '0fr',
          opacity: open ? 1 : 0,
          transitionTimingFunction: 'cubic-bezier(0.16,1,0.3,1)',
        }}
      >
        <div className="overflow-hidden">
          <div className="border-t border-line bg-surface p-2">
            {others.map(({ o, i }) => (
              <Button
                key={o.key}
                variant="ghost"
                className="flex w-full items-center justify-start gap-2.5 text-left text-sm"
                onClick={() => {
                  setSelected(i)
                  setOpen(false)
                }}
              >
                <o.icon />
                {o.short}
              </Button>
            ))}
          </div>
        </div>
      </div>
    </Card>
  )
}

// TaskRows.tsx · list variant and expandable details. No scripted ticks,
// progress transitions or automatic retry. Every status comes from a job.
function TaskRows({ rows, inspect }) {
  const [manualOpen, setManualOpen] = useState({})
  return (
    <Card className="flex w-full flex-col gap-0 self-start overflow-hidden">
      {rows.map((row, i) => {
        const open = manualOpen[row.key] ?? false
        return (
          <div
            key={row.key}
            className="self-stretch overflow-hidden border-b border-line transition-colors duration-300 last:border-0 hover:bg-inset"
            style={{ animationDelay: i * 80 + 'ms' }}
          >
            <Button
              variant="ghost"
              aria-expanded={open}
              onClick={() => setManualOpen((current) => ({ ...current, [row.key]: !open }))}
              className="flex h-14 w-full items-center gap-2.5 rounded-none px-3 text-left sm:h-14"
            >
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-field text-xs">
                {row.step}
              </span>
              {row.private && <LockKeyhole />}
              <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink">{row.label}</span>
              {row.own && <Badge variant="outline">我的</Badge>}
              <span className="hidden text-[12.5px] tabular-nums text-ink-2 sm:inline">{row.amount}</span>
              <Badge variant={row.status === 'printing' ? 'success' : 'secondary'}>
                {jobLabels[row.status]}
              </Badge>
              <ChevronDown
                className="transition-transform duration-300"
                style={{ transform: open ? 'rotate(180deg)' : 'rotate(0)' }}
              />
            </Button>
            <div
              className="grid transition-[grid-template-rows,opacity] duration-300"
              inert={!open}
              style={{
                gridTemplateRows: open ? '1fr' : '0fr',
                opacity: open ? 1 : 0,
                transitionTimingFunction: 'cubic-bezier(0.23,1,0.32,1)',
              }}
            >
              <div className="overflow-hidden">
                <div className="mb-3 grid grid-cols-[24px_1fr] gap-2.5 px-3">
                  <span aria-hidden className="mx-auto h-full w-px bg-line" />
                  <div className="flex flex-col gap-1.5">
                    {row.details.map((d) => (
                      <div key={d.label} className="flex items-center justify-between text-[13px]">
                        <span className="text-ink-2">{d.label}</span>
                        <span className="tabular-nums">{d.meta}</span>
                      </div>
                    ))}
                    <Button
                      variant="outline"
                      size="sm"
                      className="mt-1 self-start"
                      onClick={() => inspect(row.key)}
                    >
                      查看任务
                      <ArrowRight />
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )
      })}
    </Card>
  )
}

function Jobs({ active, open, go, openChat }) {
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
      ...(['printing', 'paused'].includes(j.status)
        ? [{ label: '剩余用时', meta: formatTime(j.remainingMin) }]
        : j.status === 'awaiting_clear'
          ? [{ label: '下一步', meta: '取件并清台' }]
          : [{ label: '前方队列估时', meta: formatTime(j.waitMin) }]),
    ],
  }))
  return (
    <section>
      <div className="ph-rowhead">
        <h2>打印队列</h2>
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
  { value: 'stock', label: '在库' },
  { value: 'live', label: '机上' },
  { value: 'manual', label: '手动登记' },
]

// InsightCards.tsx → AllocationCard. Keep the selected segment, segmented
// bar, legend and detail area. Use mass rather than price. A minimum hit
// area keeps nearly empty spools operable. Slot mode has equal-width cells.
function AllocationCard({ segments, select, bySlot }) {
  const [selected, setSelected] = useState()
  const active = segments.find((s) => s.name === selected && s.id) ?? segments.find((s) => s.id)
  return (
    <>
      <div className="ph-segments mt-4 flex gap-1" role="group" aria-label="选择耗材颜色">
        {segments.map((s) => (
          <Button
            key={s.name}
            variant="ghost"
            size="icon"
            disabled={!s.id}
            aria-pressed={active === s}
            aria-label={s.label}
            title={s.label + (s.id ? ' · ' + s.amount : '')}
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
            {active === s && <Check className="relative rounded-full bg-white p-0.5 text-black" />}
          </Button>
        ))}
      </div>
      {active ? (
        <div className="ph-legend mt-auto flex min-w-0 items-center justify-between gap-2 pt-4">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-sm font-medium text-ink">
              <span
                className="size-2.5 shrink-0 rounded-full border border-black/10"
                style={{ background: active.hex }}
              />
              <span className="truncate" title={active.label}>
                {active.label}
              </span>
            </div>
            <span className="mt-1 block text-[13px] tabular-nums text-ink-2">
              {active.amount} · {active.diameter} mm
            </span>
          </div>
          {active.available && (
            <Button size="sm" variant="outline" onClick={() => select(active.id)}>
              用此材料
              <ArrowRight />
            </Button>
          )}
        </div>
      ) : (
        <p className="mt-2 text-sm text-ink-2">料槽尚未匹配库存。</p>
      )}
    </>
  )
}

function Shelf({ data, select, go }) {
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
    label: (m.slot ? '槽 ' + m.slot + ' · ' : '') + (m.id ? fullName(m) : '未匹配库存'),
  }))
  const empty = !connected
    ? '尚未连接库存。'
    : mode === 'live'
      ? printer?.connected
        ? '设备尚未上报料槽。'
        : '设备未连接，实际装载未知。'
      : mode === 'manual'
        ? '机主暂未登记料槽。'
        : '暂无可选耗材。'
  return (
    <Card className="ph-shelf" render={<section aria-label="可选耗材" />}>
      <div className="ph-rowhead">
        <h2>可选耗材</h2>
        <Button variant="ghost" size="sm" onClick={go}>
          材料与工具
          <ArrowUpRight />
        </Button>
      </div>
      <SegmentedControl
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
        </Empty>
      )}
    </Card>
  )
}

export default function Home({ data, navigate, initial, setInitial }) {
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
      <QuickChat open={openChat} navigate={navigate} />
      <div className="ph-summary">
        <Device {...{ profile, printer, materials, active, waitMin, navigate }} />
        <Shelf {...{ data, select }} go={() => navigate('materials')} />
      </div>
      <Jobs {...{ active, open, openChat }} go={() => navigate('queue')} />
    </div>
  )
}
