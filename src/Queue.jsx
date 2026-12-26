import Statistic from '@lobehub/ui/es/Statistic/Statistic'
import QueueBadge from '@lobehub/ui/es/Badge/Badge'
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { writeClipboard } from './upstream/arc/use-copy-feedback'
import { Button } from './upstream/coss/ui/button'
import { Label } from './upstream/coss/ui/label'
import {
  Menu,
  MenuTrigger,
  MenuPopup,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuLinkItem,
  MenuSeparator,
} from './upstream/coss/ui/menu'
import { Checkbox } from './upstream/coss/ui/checkbox'
import { Input } from './upstream/coss/ui/input'
import { Textarea } from './upstream/coss/ui/textarea'
import { Progress } from './upstream/coss/ui/progress'
import { InputGroup, InputGroupAddon, InputGroupInput } from './upstream/coss/ui/input-group'
import { SegmentedControl, SegmentedControlItem } from './upstream/coss/ui/segmented-control'
import {
  AlertDialog,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogPopup,
  AlertDialogHeader,
  AlertDialogFooter,
} from './upstream/coss/ui/alert-dialog'
import { EmptyState } from './upstream/affect/empty-state'
import { StatusDot } from './upstream/arc/status-dot'
import { ValuePill } from './upstream/beautiful/raw/components/atoms/ValuePill'
import GlideMenu from './upstream/beautiful/raw/components/primitives/GlideMenu'
import {
  ArrowDown,
  ArrowUp,
  Box,
  Check,
  ChevronDown,
  Clock3,
  CloudOff,
  Copy,
  Download,
  Ellipsis,
  TriangleAlert,
  History,
  Inbox,
  LockKeyhole,
  MessagesSquare,
  PackageCheck,
  Pause,
  Plus,
  Printer,
  RotateCcw,
  ChartNoAxesCombined,
  Search,
  SearchX,
  ShieldCheck,
  Timer,
  X,
} from 'lucide-react'
import StudioReceipt, { MaterialCheck } from './StudioReceipt'
import { durationChange, revealJobReview, taskContext } from './queue-review.mjs'
import { localModels } from './workshop/catalog.mjs'
import './Queue.css'

const pendingLabel = import.meta.env?.VITE_PRINTROOM_PENDING?.trim()
const pendingNote = import.meta.env?.VITE_PRINTROOM_PENDING_NOTE?.trim()
const isOnline = (p) => Boolean(p?.connected && p.state !== 'offline')
const states = {
  queued: '待审核',
  held: '已暂缓',
  ready: '待开打',
  printing: '打印中',
  paused: '已暂停',
  awaiting_clear: '待清台',
  completed: '已完成',
  failed: '打印失败',
  cancelled: '已取消',
}
const device = {
  offline: '未连接',
  idle: '空闲',
  printing: '正在打印',
  paused: '已暂停',
  error: '设备异常',
}
const history = (j) => ['completed', 'failed', 'cancelled'].includes(j.status)
const deliveryPending = (j) =>
  j.status === 'completed' && ['awaiting_pickup', 'awaiting_shipping'].includes(j.deliveryStatus)
const stage = (j) =>
  j.status === 'held' ? 'held' : deliveryPending(j) ? 'delivery' : history(j) ? 'archive' : 'queue'
const deliveryName = (j) => (j.delivery === 'shipping' ? '已寄出' : '已取件')
function label(j) {
  if (j.deliveryStatus === 'delivered') return deliveryName(j)
  if (deliveryPending(j)) return j.deliveryStatus === 'awaiting_shipping' ? '待寄出' : '待自提'
  return states[j.status]
}
const emptyCopy = {
  queue: ['队列里还没有任务', '提交模型后，可以在这里跟踪审核、打印和清台进度。'],
  held: ['没有暂缓任务', '缺料或需要调整的任务可暂缓，解决后由机主恢复排队。'],
  delivery: ['没有待交付的成品', '机主清台后，待自提和待寄出的成品会显示在这里。'],
  archive: ['还没有历史记录', '已交付、失败和取消的任务会显示在这里。'],
}
const occupied = (j) => ['printing', 'paused', 'awaiting_clear'].includes(j.status)
const locked = (j, user) => j.private && !j.own && user.role !== 'admin'
const titleOf = (j, user) => (locked(j, user) ? '私密任务' : j.title || '打印任务')
const actionText = {
  hold: ['暂缓排队', '暂缓后让后面的任务先行，当前任务仍占一个提交名额。原因仅提交者和机主可见。'],
  release: ['恢复排队', '确认缺料或模型问题已解决。恢复后将排到队尾，重新等待机主审核。'],
  deliver: ['登记交付', '请核对成品与任务提交者。确认后该任务会移入历史记录。'],
  approve: ['审核通过', '请先核对模型、耗材、尺寸和切片设置。审核通过后仍需机主确认开打。'],
  handoff: ['生成交接单', '将此任务交给机主在对应切片软件中复核并切片。此操作不会自动启动打印机。'],
  start: [
    '登记已开打',
    '只有在现场确认打印板已清空、材料与切片参数一致，且机器已开始打印此任务后，才可登记。',
  ],
  finish: ['登记打印完成', '确认打印机已停稳并成功完成任务。队列将等待机主清台。'],
  clear: [
    '确认清台',
    '确认模型、支撑和废料已取走，打印板已复位且机内无人操作。清台后才可开打下一单。成品交付需要单独登记。',
  ],
  cancel: ['取消任务', '该任务将退出队列。若要再次排队，需要重新提交。'],
  fail: ['登记打印失败', '请先在设备上安全停止打印，确认机器停稳。仍需清理打印板并确认清台。'],
  pause: ['登记已暂停', '请先在打印机上暂停任务，确认打印已暂停后更新队列。'],
  resume: ['登记已恢复', '请先在打印机上恢复任务，确认打印已继续后更新队列。'],
  up: ['向上移动', '此任务将提前一位，其他人的预计等待时间也会更新。'],
  down: ['向下移动', '此任务将推后一位，其他人的预计等待时间也会更新。'],
}
const critical = ['start', 'clear', 'handoff', 'deliver']
const fmt = new Intl.DateTimeFormat('zh-CN', {
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})
function duration(min) {
  if (!Number.isFinite(min) || min < 0) return '待估算'
  const n = Math.ceil(min)
  return n < 60 ? n + ' 分钟' : Math.floor(n / 60) + ' 小时' + (n % 60 ? ' ' + (n % 60) + ' 分钟' : '')
}
function when(j, online) {
  if (j.status === 'held') return '不计等待时间'
  if (deliveryPending(j)) return '已清台'
  if (history(j)) return '已归档'
  if (j.status === 'awaiting_clear') return j.failedPending ? '失败待清台' : '等待机主清台'
  if (j.status === 'paused') return '等待恢复'
  if (j.status === 'printing')
    return Number.isFinite(j.remainingMin) ? '预计还需 ' + duration(j.remainingMin) : '正在执行'
  if (!online && Number.isFinite(j.waitMin))
    return j.waitMin === 0 ? '队首 · 待机主确认' : '本单前方约 ' + duration(j.waitMin)
  return j.waitMin === 0
    ? '队首 · 待机主确认'
    : Number.isFinite(j.waitMin)
      ? '等约 ' + duration(j.waitMin)
      : '等待估算'
}

const queueStatisticSlots = { title: 'pq-stat-title', value: 'pq-stat-value' }

function waitStatistic(value) {
  if (!Number.isFinite(value) || value < 0) return '待估算'
  const minutes = Math.ceil(value)
  return (
    <>
      {minutes >= 60 && (
        <>
          {Math.floor(minutes / 60)}
          <small>小时</small>
        </>
      )}
      {(minutes < 60 || minutes % 60 !== 0) && (
        <>
          {minutes % 60}
          <small>分钟</small>
        </>
      )}
    </>
  )
}

// Only decompose the published queue total if all components reconcile with it.
// jobs[].waitMin excludes that job; waitMin includes every active job plus each bed reset.
function workload(line, waitMin, turnaroundMin) {
  if (!Number.isFinite(waitMin) || waitMin < 0) return ''
  if (waitMin === 0) return ''
  const external = line[0]?.waitMin ?? (line.length ? 0 : waitMin)
  if (external > 0) return '含队列外的设备占用和清台。'
  if (!Number.isFinite(turnaroundMin) || turnaroundMin < 0) return '含预计打印和清台用时。'
  const cleanup = line.length * turnaroundMin
  const printing = line.reduce((sum, j) => sum + (j.remainingMin ?? (!occupied(j) ? j.durationMin : NaN)), 0)
  if (!Number.isFinite(printing) || printing < 0 || printing + cleanup !== waitMin)
    return '每单预留 ' + duration(turnaroundMin) + ' 清台。'
  if (printing === 0) return '清台预留 ' + duration(cleanup) + '。'
  return '打印 ' + duration(printing) + (cleanup ? ' ＋ 清台 ' + duration(cleanup) : '')
}
function Overview({ printer = {}, deviceInfo, active, waiting, line = [], waitMin, turnaroundMin, user }) {
  const online = isOnline(printer)
  const linked = online && printer.state === 'printing' && active?.status === 'printing'
  const progress =
    linked && Number.isFinite(printer.progress) ? Math.min(100, Math.max(0, printer.progress)) : null
  const Icon =
    active?.status === 'awaiting_clear'
      ? PackageCheck
      : active?.status === 'paused'
        ? Pause
        : online
          ? Printer
          : CloudOff
  const warning = !online
    ? pendingNote || '设备离线，可以先排队。'
    : printer.state === 'error'
      ? '设备异常，等待机主检查。'
      : ''
  const timing =
    active?.status === 'awaiting_clear'
      ? '机主确认清台后才能开打下一单。'
      : active?.status === 'paused' || printer.state === 'paused'
        ? '暂停时间另计，等待机主恢复。'
        : (!online && !active && !waiting) || warning.includes('开打时间待机主确认')
          ? ''
          : '开打时间待机主确认。'
  const breakdown = workload(line, waitMin, turnaroundMin)
  return (
    <section className="pq-summary" aria-label="当前排队情况">
      <div className="pq-focus">
        <div className={'pq-machine ' + (linked ? 'is-live' : '')}>
          <Icon />
        </div>
        <div className="pq-info">
          <div className="pq-sub">
            {deviceInfo.model || printer.model || '打印机'}
            <StatusDot
              size="sm"
              showLabel
              announce
              pulse={linked}
              status={
                !online
                  ? 'offline'
                  : printer.state === 'error'
                    ? 'degraded'
                    : printer.state === 'paused'
                      ? 'away'
                      : 'online'
              }
              label={online ? device[printer.state] || '状态未知' : pendingLabel || '未连接'}
            />
            {active && '  /  队列' + states[active.status]}
          </div>
          <div className="pq-current" role="status" title={active ? titleOf(active, user) : undefined}>
            {active
              ? titleOf(active, user)
              : online && printer.state === 'printing'
                ? '设备正在执行其他任务'
                : waiting
                  ? '等待机主处理'
                  : online
                    ? '暂无执行中的任务'
                    : '开打时间待确认'}
          </div>
          {progress !== null && (
            <div className="pq-progress">
              <Progress max={100} value={progress} aria-label="设备打印进度" />
              <span>{Math.round(progress)}%</span>
              {Number.isFinite(printer.remainingMin) && <span>余 {duration(printer.remainingMin)}</span>}
            </div>
          )}
        </div>
      </div>
      <Statistic
        className="pq-metric"
        classNames={queueStatisticSlots}
        title={
          <>
            <Timer aria-hidden />
            队列任务
          </>
        }
        value={line.length}
        suffix="项"
      />
      <Statistic
        className="pq-metric"
        classNames={queueStatisticSlots}
        title={
          <>
            <Clock3 aria-hidden />
            {line[0]?.waitMin > 0 || (!line.length && waitMin > 0)
              ? '设备预计占用'
              : active
                ? '队列剩余工时'
                : '队列预计工时'}
          </>
        }
        value={waitMin}
        formatter={deviceInfo.support === 'display' ? () => '仅展示' : waitStatistic}
      />
      <div className="pq-footnote">
        {deviceInfo.support === 'display' ? (
          '当前设备仅供展示，暂不接受新任务。'
        ) : (
          <>
            {breakdown && <span className="pq-workload">{breakdown}</span>}
            <span>
              {warning && warning.replace(/[。.]?$/u, '。')}
              {timing}
            </span>
          </>
        )}
      </div>
    </section>
  )
}

function ConfirmAction({ materials, pending, close, busy, error, submit }) {
  const { job, action } = pending
  const timeHelp = useId()
  const [minutes, setMinutes] = useState('')
  const [reason, setReason] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [text, notice] = actionText[action]
  const checkText = {
    start: '实体机正在打印这个任务',
    clear: '我已现场确认清台完毕',
    handoff: '我已核对任务和模型',
    deliver: job.delivery === 'shipping' ? '成品已交给快递，无需等待签收' : '提交者或指定人员已取走成品',
  }
  const attest = critical.includes(action)
  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close()
      }}
    >
      <AlertDialogPopup className="pq-modal bui-theme">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (!busy && (!attest || confirmed) && (action !== 'hold' || reason.trim()))
              submit(minutes, confirmed, reason)
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>{text}</AlertDialogTitle>
            <div className="pq-target">
              <ValuePill>#{job.id.slice(0, 8)}</ValuePill> {job.title}
            </div>
            <AlertDialogDescription>{notice}</AlertDialogDescription>
          </AlertDialogHeader>
          {['approve', 'start'].includes(action) && (
            <Label className="pq-field">
              切片时长（分钟，选填）
              <Input
                nativeInput
                type="number"
                min="1"
                max="43200"
                step="1"
                value={minutes}
                placeholder="留空保留原时长"
                aria-describedby={timeHelp}
                onChange={(e) => setMinutes(e.target.value)}
              />
            </Label>
          )}
          {['approve', 'start'].includes(action) && (
            <p id={timeHelp} className="pq-sub">
              当前{job.estimated ? '粗估' : '计划'} {duration(job.durationMin)}
              。留空沿用原时长和标记，填入切片结果后按新时长排队。
            </p>
          )}
          {['approve', 'handoff', 'start'].includes(action) && (
            <MaterialCheck job={job} materials={materials} />
          )}
          {action === 'hold' && (
            <Label className="pq-field">
              暂缓原因
              <Textarea
                rows={3}
                maxLength={120}
                placeholder="例如，蓝色 PLA 缺料，待补货后恢复"
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </Label>
          )}
          {attest && (
            <ApprovalCard
              option={checkText[action]}
              on={confirmed}
              onCheckedChange={setConfirmed}
              disabled={busy}
            />
          )}
          {error && (
            <p className="pq-error" role="alert">
              {error}
            </p>
          )}
          <AlertDialogFooter variant="bare">
            <Button type="button" disabled={busy} variant="outline" onClick={close}>
              返回
            </Button>
            <Button
              type="submit"
              loading={busy}
              variant={['cancel', 'fail'].includes(action) ? 'destructive' : 'default'}
              disabled={(attest && !confirmed) || (action === 'hold' && !reason.trim())}
            >
              {text}
            </Button>
          </AlertDialogFooter>
        </form>
      </AlertDialogPopup>
    </AlertDialog>
  )
}

// Beautiful UI ApprovalCard, MIT. Adapt the check row with coss Label and Checkbox inside GlideMenu.
// An explicit second button commits the action. No demo auto-advance, skips or free-text approvals.
function ApprovalCard({ option, on, onCheckedChange, disabled }) {
  return (
    <div className="pq-attest">
      <GlideMenu className="flex flex-col gap-1" highlightClassName="inset-x-0 rounded-control bg-hover">
        <Label
          data-menu-row
          className="relative z-10 flex items-center gap-2 rounded-control px-2 py-3 text-left transition-colors duration-100"
        >
          <Checkbox
            checked={on}
            onCheckedChange={onCheckedChange}
            onKeyDown={(event) => {
              // A checked box must not forward Enter to the form's first submitter.
              if (event.key === 'Enter') event.preventDefault()
            }}
            required
            disabled={disabled}
            aria-label={option}
          />
          <span className={on ? 'text-ink' : 'text-ink-2'}>{option}</span>
        </Label>
      </GlideMenu>
    </div>
  )
}

function JobNumber({ id, notify }) {
  const number = useRef(null)
  async function copy() {
    try {
      await writeClipboard(id)
      notify('已复制完整任务编号')
    } catch {
      if (!number.current) return
      const selection = window.getSelection()
      selection?.selectAllChildren(number.current)
      notify('请手动复制任务编号', 'error')
    }
  }
  return (
    <div className="pq-ticket">
      <span>任务编号</span>
      <code ref={number}>{id}</code>
      <Button
        type="button"
        size="icon-sm"
        variant="ghost"
        aria-label="复制完整任务编号"
        title="复制完整任务编号"
        onClick={copy}
      >
        <Copy />
      </Button>
    </div>
  )
}
// Adapted from https://www.beautifului.dev/r/task-rows.json · MIT, see ui/LICENSE.beautiful-ui.
// Real queue transitions replace the demo playback. Only registered printing animates.
function SpinnerRing({ active, children }) {
  const size = 24,
    stroke = 2
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  return (
    <span
      className="relative inline-flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
    >
      <svg
        width={size}
        height={size}
        className="absolute inset-0"
        style={active ? { animation: 'spin 1.1s linear infinite' } : undefined}
      >
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--line)" strokeWidth={stroke} />
        {active && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="var(--ink-3)"
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${c * 0.28} ${c * 0.72}`}
          />
        )}
      </svg>
      <span className="relative text-[10.5px] font-semibold tabular-nums text-ink">{children}</span>
    </span>
  )
}

function Badge({ tone, children }) {
  return (
    <span
      className={`flex size-5.5 shrink-0 items-center justify-center rounded-full text-white
        ${tone === 'red' ? 'bg-red' : 'bg-green'}`}
      style={{ animation: 'pop-in 300ms cubic-bezier(0.23,1,0.32,1) both' }}
    >
      {children}
    </span>
  )
}

const XIcon = (
  <svg
    width="12"
    height="12"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="3.5"
    strokeLinecap="round"
  >
    <path d="M18 6L6 18M6 6l12 12" />
  </svg>
)
const CheckIcon = (
  <svg
    width="13"
    height="13"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="3.5"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M20 6L9 17l-5-5" />
  </svg>
)

// Beautiful UI TaskRowsPlan · FaceFold, MIT. State comes from the queue.
function FaceFold({ open, children }) {
  return (
    <div
      inert={!open}
      className="grid transition-[grid-template-rows,opacity]"
      style={{
        gridTemplateRows: open ? '1fr' : '0fr',
        opacity: open ? 1 : 0,
        transitionDuration: open ? '260ms, 220ms' : '260ms, 120ms',
        transitionTimingFunction: 'cubic-bezier(0.23,1,0.32,1)',
      }}
    >
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  )
}
// Beautiful UI raw/components/primitives/Flowchart.tsx (MIT, upstream/beautiful/LICENSE).
// Reuse StepBody, tinted tiles, measured SVG connectors and selection. Queue order is read-only:
// a responsive grid replaces the free dragging canvas so touch scroll and keyboard focus stay native.
const mix = (hue, pct, base = 'var(--surface)') => `color-mix(in srgb, ${hue} ${pct}%, ${base})`

// Lobe UI src/Steps/Steps.tsx · MIT. Status overrides matter when a failed print still needs clearance.
function getStatus(index, current, item) {
  if (item.status) return item.status
  if (current === undefined) return undefined
  if (index < current) return 'finish'
  if (index === current) return 'process'
  return 'wait'
}

function renderIndicator(item, index, status) {
  if (status === 'error') return <Badge tone="red">{XIcon}</Badge>
  if (status === 'finish') return <Badge tone="green">{CheckIcon}</Badge>
  if (status === 'process' && item.active) return <SpinnerRing active>{index + 1}</SpinnerRing>
  return index + 1
}

function StepBody({ node, index, status }) {
  return (
    <span className="pq-step-body">
      <span
        className="pq-indicator"
        aria-hidden="true"
        data-status={status}
        style={{ '--tile-color': mix(node.hue, 12), '--tile-shadow': mix(node.hue, 20) }}
      >
        {renderIndicator(node, index, status)}
      </span>
      <span className="pq-step-text">
        <span className="pq-step-title" data-status={status}>
          {node.title}
        </span>
        <span className="pq-step-caption">{node.caption}</span>
      </span>
    </span>
  )
}

function Steps({ items, current, renderButton }) {
  return (
    <ol className="pq-steps" aria-label="打印步骤">
      {items.map((item, index) => {
        const status = getStatus(index, current, item) ?? 'guide'
        const isLast = index === items.length - 1
        return (
          <li key={item.id} data-status={status} aria-current={index === current ? 'step' : undefined}>
            {renderButton(item, index, <StepBody node={item} index={index} status={status} />)}
            {!isLast && <span aria-hidden="true" data-status={status} className="pq-connector" />}
          </li>
        )
      })}
    </ol>
  )
}

function bezier(from, to) {
  const horizontal = to.left > from.left
  const start = horizontal
    ? { x: from.left + from.w, y: from.top + from.h / 2 }
    : { x: from.left + from.w / 2, y: from.top + from.h }
  const end = horizontal ? { x: to.left, y: to.top + to.h / 2 } : { x: to.left + to.w / 2, y: to.top }
  const k = Math.min(Math.abs(horizontal ? end.x - start.x : end.y - start.y) * 0.55, 84)
  const dx = horizontal ? k : 0,
    dy = horizontal ? 0 : k
  return `M ${start.x} ${start.y} C ${start.x + dx} ${start.y + dy}, ${end.x - dx} ${end.y - dy}, ${end.x} ${end.y}`
}

function Flowchart({ steps, phase }) {
  const canvasRef = useRef(null)
  const nodeRefs = useRef(new Map())
  const [edges, setEdges] = useState([])
  const [choice, setChoice] = useState(null)
  const id = useId()
  const current = steps.find((node) => node.current)
  const selected = choice?.phase === phase ? choice.id : current?.id
  const selectedNode = steps.find((node) => node.id === selected)
  const order = steps.map((n) => n.id).join(',')
  useLayoutEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ids = order.split(',')
    const measure = () => {
      const elements = ids.map((key) => nodeRefs.current.get(key))
      if (elements.some((el) => !el)) return
      const canvasBounds = canvas.getBoundingClientRect()
      const boxes = elements.map((el) => {
        const bounds = el.getBoundingClientRect()
        return {
          left: bounds.left - canvasBounds.left,
          top: bounds.top - canvasBounds.top,
          w: bounds.width,
          h: bounds.height,
        }
      })
      setEdges(ids.slice(1).map((to, i) => ({ from: ids[i], to, d: bezier(boxes[i], boxes[i + 1]) })))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(canvas)
    nodeRefs.current.forEach((el) => observer.observe(el))
    return () => observer.disconnect()
  }, [order])
  const isLit = (edge) => selected === edge.from || selected === edge.to
  function move(event, index) {
    if (event.altKey || event.ctrlKey || event.metaKey) return
    const next = {
      Home: 0,
      End: steps.length - 1,
      ArrowLeft: index - 1,
      ArrowUp: index - 1,
      ArrowRight: index + 1,
      ArrowDown: index + 1,
    }[event.key]
    if (next === undefined) return
    event.preventDefault()
    const target = steps[(next + steps.length) % steps.length]
    nodeRefs.current.get(target.id)?.focus()
  }
  return (
    <div role="group" aria-label="任务进度" className="pq-tasks">
      <div
        ref={canvasRef}
        className="pq-flow relative w-full rounded-card bg-page shadow-hairline"
        style={{
          backgroundImage: 'radial-gradient(var(--line-strong) 1px, transparent 1.25px)',
          backgroundSize: '22px 22px',
          backgroundPosition: 'center',
        }}
      >
        <svg aria-hidden="true" width="100%" height="100%" className="pointer-events-none absolute inset-0">
          {edges.map((edge) => (
            <path
              key={edge.from + '-' + edge.to}
              d={edge.d}
              fill="none"
              stroke={isLit(edge) ? 'var(--ink-2)' : 'var(--line-strong)'}
              strokeWidth="1.5"
              className="transition-[stroke] duration-150"
            />
          ))}
        </svg>
        <Steps
          items={steps}
          current={steps.indexOf(current)}
          renderButton={(node, index, body) => {
            const active = selected === node.id
            return (
              <Button
                key={node.id}
                variant="ghost"
                ref={(el) => {
                  if (el) nodeRefs.current.set(node.id, el)
                  else nodeRefs.current.delete(node.id)
                }}
                onClick={() => setChoice({ phase, id: active ? null : node.id })}
                onKeyDown={(event) => move(event, index)}
                aria-expanded={active}
                aria-controls={id}
                className={`pq-step w-full min-w-0 h-auto sm:h-auto cursor-pointer rounded-[14px] bg-surface text-left whitespace-normal outline-none transition-shadow duration-150
        ${active ? 'shadow-[0_0_0_1.5px_var(--ink-2),0_2px_10px_rgba(0,0,0,0.045)]' : 'shadow-card hover:shadow-raised'}`}
              >
                {body}
              </Button>
            )
          }}
        />
      </div>
      <div id={id} aria-live="polite" aria-atomic="true">
        <FaceFold open={!!selectedNode}>
          {selectedNode && (
            <p key={selectedNode.id} className="pq-flow-detail">
              <strong>{selectedNode.title}</strong>　{selectedNode.details}
            </p>
          )}
        </FaceFold>
      </div>
    </div>
  )
}
function TaskRows({ job, online, turnaroundMin }) {
  const { status } = job
  if (status === 'cancelled') return <p className="pq-sub">任务已取消，已退出排队。</p>
  const held = status === 'held'
  const queued = held || status === 'queued'
  const printing = status === 'printing'
  const paused = status === 'paused'
  const clearing = status === 'awaiting_clear'
  const cleared = status === 'completed' || status === 'failed'
  const failed = status === 'failed' || job.failedPending
  const sent = job.deliveryStatus === 'delivered'
  const shipping = job.delivery === 'shipping'
  const delivering = !failed && job.delivery && (deliveryPending(job) || sent || !cleared)
  const steps = [
    {
      id: 'queue',
      title: '审核',
      current: queued,
      done: !queued,
      caption: held ? '已暂缓' : queued ? '待审核' : '已通过',
      details: held
        ? '暂缓期间不计入等待时间。机主恢复后，任务将在队尾重新排队。'
        : queued
          ? [
              when(job, online) + '。',
              Number.isFinite(turnaroundMin) ? '每单另预留 ' + duration(turnaroundMin) + ' 清台。' : '',
              online ? '实际进度以机主确认和打印板状态为准。' : '设备离线，排队工时仅供参考。',
            ].join('')
          : '任务已通过审核，开打和清台由机主登记。',
    },
    {
      id: 'print',
      title: '打印',
      active: printing,
      current: !queued && !clearing && !cleared,
      failed,
      done: (cleared || clearing) && !failed,
      caption: failed
        ? '打印失败'
        : cleared || clearing
          ? '已完成'
          : paused
            ? '已暂停'
            : printing
              ? '打印中'
              : status === 'ready'
                ? '待开打'
                : '未开始',
      details:
        (job.estimated ? '粗估用时 ' : '计划用时 ') +
        duration(job.durationMin) +
        '。' +
        (failed
          ? '此次打印中断，请核对实际消耗。'
          : printing || paused
            ? when(job, online) + '。'
            : status === 'ready'
              ? '请在现场核对模型、材料和打印板。机主在设备上开打后登记。'
              : '预计用时不含排队、清台和取件。'),
    },
    {
      id: 'clear',
      title: '清台',
      current: clearing || (cleared && !delivering),
      done: cleared,
      caption: cleared ? '已清台' : clearing ? '待清台' : '待打印结束',
      details: cleared
        ? failed
          ? '已清理打印板。失败任务不进入交付，请记录实际消耗。'
          : '打印板已清空，可安排下一个任务。'
        : clearing
          ? failed
            ? '打印已中断，等待机主清理打印板。清台后记录为失败。'
            : '打印完成，等待机主清台。清台后成品会进入待交付列表。'
          : '机主确认取走成品、支撑和废料并复位打印板后，才可开打下一单。',
    },
  ]
  if (delivering)
    steps.push({
      id: 'delivery',
      title: shipping ? '快递' : '自提',
      current: cleared,
      done: sent,
      caption: sent ? deliveryName(job) : deliveryPending(job) ? label(job) : '待清台后安排',
      details: sent
        ? (job.deliveredAt ? fmt.format(new Date(job.deliveredAt)) + ' · ' : '') +
          (shipping ? '机主已登记寄出，签收情况以快递信息为准。' : '已登记领取。')
        : shipping
          ? '清台后请私下确认收件方式和运费，交给快递后由机主登记寄出。'
          : '清台后请私下约定取件时间。领取时核对任务编号，由机主登记取件。',
    })
  return (
    <Flowchart
      phase={[status, job.deliveryStatus, failed].join(':')}
      steps={steps.map((node) => ({
        ...node,
        status: node.failed ? 'error' : node.done ? 'finish' : undefined,
        hue: node.failed
          ? 'var(--red)'
          : node.done
            ? 'var(--green)'
            : node.current
              ? 'var(--ink)'
              : 'var(--ink-3)',
      }))}
    />
  )
}

function Detail({
  api,
  refresh,
  chat,
  online,
  turnaroundMin,
  job: j,
  user,
  materials,
  model,
  request,
  repeat,
  canMove,
  deviceInfo,
  metrics,
  notify,
}) {
  if (locked(j, user)) return null
  const mismatched = !!(j.printerId && deviceInfo.id && j.printerId !== deviceInfo.id)
  const unavailable = deviceInfo.support === 'display' || mismatched
  const native = deviceInfo.support === 'h3c' && deviceInfo.id === 'h3c' && deviceInfo.model === 'H3C'
  const permitted = j.own || user.role === 'admin'
  const context = taskContext(model, j, materials, deviceInfo)
  const s = j.settings
  const attrs = s
    ? [
        ['层高', s.layerHeight + ' mm'],
        ['喷嘴', s.nozzle + ' mm'],
        ['填充', s.infill + '%'],
        ['壁数', s.walls],
        ['支撑', s.supports ? '开启' : '关闭'],
        ['缩放', s.scale + '%'],
        ['数量', s.copies + ' 件'],
        ...(permitted
          ? [['交付', j.delivery === 'shipping' ? '快递' : j.delivery === 'pickup' ? '自提' : '待确认']]
          : []),
      ]
    : []
  const actions = (j.actions || [])
    .filter((a) => !unavailable || !['approve', 'handoff', 'start'].includes(a))
    .flatMap((a) => (a === 'reorder' ? canMove : [a]))
    .filter((a) => actionText[a] && (user.role === 'admin' || (j.own && a === 'cancel')))
  return (
    <div className="pq-details">
      {permitted && <TaskRows job={j} online={online} turnaroundMin={turnaroundMin} />}
      <div className="pq-tags">
        {s?.materialIds?.map((id) => {
          const m = materials.get(id)
          return (
            <span key={id}>
              {m ? (
                <>
                  <i style={{ backgroundColor: m.hex }} />
                  {m.material} · {m.color}
                </>
              ) : (
                '库存中未找到该材料'
              )}
            </span>
          )
        })}
        {j.createdAt && <span>提交于 {fmt.format(new Date(j.createdAt))}</span>}
      </div>
      {s && (
        <dl>
          {attrs.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      )}
      <JobNumber id={j.id} notify={notify} />
      {s?.notes && (j.own || user.role === 'admin') && <p className="pq-notes">{s.notes}</p>}
      {mismatched && <p className="pq-sub">该任务对应其他设备，不能直接在当前机型上开打或重打。</p>}
      {j.handoffId && !unavailable && user.role === 'admin' && (
        <div className="pq-notes">
          <strong>交接单已生成</strong>
          <p>
            请在机主电脑上核对交接编号，前往
            {native ? ' Bambu Studio ' : '对应机型的切片软件'}复核切片并发送。
          </p>
          <code>{j.handoffId}</code>
        </div>
      )}
      {user.role === 'admin' && native && !unavailable && j.status === 'ready' && j.handoffId && (
        <StudioReceipt
          key={j.handoffId}
          materials={materials}
          model={model}
          job={j}
          api={api}
          notify={notify}
          refresh={refresh}
          onEstimate={({ grams, durationMin }) => metrics(j.id, { jobId: j.id, grams, durationMin })}
        />
      )}
      {j.private && <p className="pq-sub">只有任务提交者和机主可查看详情。</p>}
      {j.status === 'held' && (j.own || user.role === 'admin') && (
        <div className="pq-notes">
          <strong>暂缓原因</strong>
          <p>{j.holdReason || '请联系机主确认原因。'}</p>
        </div>
      )}
      {!permitted && j.status === 'awaiting_clear' && <p className="pq-sub">等待机主清理打印板。</p>}
      {permitted && (
        <JobActions
          job={j}
          user={user}
          actions={actions}
          request={request}
          metrics={metrics}
          onChat={context ? () => chat(context) : null}
          onRepeat={
            !unavailable && stage(j) === 'archive' && context && s ? () => repeat(context, s, j.title) : null
          }
        />
      )}
    </div>
  )
}

// coss Menu keeps secondary choices keyboard-accessible. Both menu and primary actions
// use ConfirmAction against the latest job; neither button dispatches a printer command.
const jobIcons = {
  up: ArrowUp,
  down: ArrowDown,
  hold: Pause,
  pause: Pause,
  approve: ShieldCheck,
  clear: Check,
  start: Printer,
  finish: Check,
  deliver: PackageCheck,
  release: RotateCcw,
  resume: RotateCcw,
  handoff: Box,
  cancel: X,
  fail: TriangleAlert,
}
function JobActions({ job, user, actions, request, metrics, onChat, onRepeat }) {
  const title = titleOf(job, user)
  const ready = job.handoffId ? ['start', 'handoff'] : ['handoff', 'start']
  const primary = ['approve', 'release', ...ready, 'resume', 'finish', 'clear', 'deliver'].find((a) =>
    actions.includes(a),
  )
  const PrimaryIcon = jobIcons[primary]
  const danger = actions.filter((a) => a === 'cancel' || a === 'fail')
  const secondary = actions.filter((a) => a !== primary && !danger.includes(a))
  const caption = (a) => (a === 'deliver' ? '登记' + deliveryName(job) : actionText[a][0])
  const menuItem = (a) => {
    const Icon = jobIcons[a]
    return (
      <MenuItem
        key={a}
        variant={danger.includes(a) ? 'destructive' : 'default'}
        onClick={() => request(job, a)}
      >
        {Icon && <Icon aria-hidden />}
        {caption(a)}
      </MenuItem>
    )
  }
  const costs = ['completed', 'failed'].includes(job.status)
  const stats = costs
    ? user.role === 'admin'
      ? '结算与耗时'
      : '费用与耗时'
    : job.status === 'cancelled'
      ? '查看耗时'
      : user.role === 'admin'
        ? '成本预估与耗时'
        : '预估与耗时'
  return (
    <div className="pq-actions" role="group" aria-label={title + ' 的任务操作'}>
      <div className="pq-identity">
        <strong title={title}>
          {job.private && <LockKeyhole aria-label="私密" size={13} />}
          <span>{title}</span>
        </strong>
        <code>#{job.id.slice(0, 8)}</code>
      </div>
      {onChat && (
        <Button
          className="pq-continue"
          size="sm"
          variant="outline"
          onClick={onChat}
          title="用模型继续对话"
          aria-label="用模型继续对话"
        >
          <MessagesSquare aria-hidden />
          <span>用模型继续对话</span>
          <span aria-hidden>续聊</span>
        </Button>
      )}
      {primary ? (
        <Button size="sm" onClick={() => request(job, primary)}>
          <PrimaryIcon aria-hidden />
          {caption(primary)}
        </Button>
      ) : onRepeat ? (
        <Button size="sm" onClick={onRepeat}>
          <RotateCcw aria-hidden />
          再次打印
        </Button>
      ) : null}
      <Menu>
        <MenuTrigger
          render={<Button size="sm" variant="outline" className="pq-more" />}
          aria-label="更多任务操作"
          title="更多任务操作"
        >
          <Ellipsis aria-hidden />
          <span>更多</span>
        </MenuTrigger>
        <MenuPopup align="end" side="top" sideOffset={6} className="pq-menu" aria-label="更多任务操作">
          <MenuGroup>
            <MenuGroupLabel className="truncate">{title}</MenuGroupLabel>
            {secondary.map(menuItem)}
            {job.modelId && (
              <MenuLinkItem download href={'/api/models/' + encodeURIComponent(job.modelId) + '/download'}>
                <Download aria-hidden />
                下载模型
              </MenuLinkItem>
            )}
            <MenuItem onClick={() => metrics(job.id)}>
              <ChartNoAxesCombined aria-hidden />
              {stats}
            </MenuItem>
          </MenuGroup>
          {danger.length > 0 && (
            <>
              <MenuSeparator />
              <MenuGroup>
                <MenuGroupLabel>需再次确认</MenuGroupLabel>
                {danger.map(menuItem)}
              </MenuGroup>
            </>
          )}
        </MenuPopup>
      </Menu>
    </div>
  )
}

// Beautiful UI FilterTable, MIT. Source the counts and rows from visible jobs only.
function FilterTable({ filters, filter, setFilter }) {
  return (
    <div
      role="group"
      aria-label="任务范围"
      className="pq-filters -mx-1 mb-1 flex items-center gap-1 overflow-x-auto px-1 py-1"
      style={{ scrollbarWidth: 'none' }}
    >
      {filters.map((f) => {
        const active = filter === f.key
        return (
          <button
            key={f.key}
            type="button"
            aria-pressed={active}
            onClick={() => setFilter(f.key)}
            className={`flex min-h-8 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[12px]
                font-medium transition-[background-color,box-shadow,color] duration-200
                ${active ? 'bg-field text-ink' : 'text-ink-2 hover:bg-hover'}`}
          >
            {f.label}
            <span
              className={`rounded-[4px] px-1 text-[10.5px] tabular-nums
                  ${active ? 'bg-surface text-ink-2' : 'text-ink-3'}`}
            >
              {f.count}
            </span>
          </button>
        )
      })}
    </div>
  )
}

export default function Queue({ data, user, api, refresh, notify, navigate, initial, setInitial }) {
  const { jobs = [], printer, waitMin } = data
  const deviceInfo = data.catalog?.active || {
    ...printer,
    id: printer?.printerId,
  }
  const displayOnly = deviceInfo.support === 'display'
  const [page, setPage] = useState('queue')
  const [scope, setScope] = useState('all')
  const [query, setQuery] = useState('')
  const [expanded, setExpanded] = useState(null)
  const [pending, setPending] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const lock = useRef(false)
  const cards = useRef(new Map())
  const materials = useMemo(() => new Map((data.materials || []).map((m) => [m.id, m])), [data.materials])
  const pools = { queue: [], held: [], delivery: [], archive: [] }
  for (const job of jobs) pools[stage(job)].push(job)
  const line = pools.queue
  const waiting = line.filter((j) => !occupied(j))
  const active = line.find(occupied)
  const pool = pools[page]
  const tabs = [
    ['all', '全部', pool],
    ['own', '我的', pool.filter((j) => j.own)],
    ['public', '公开', pool.filter((j) => !j.private)],
  ]
  const search = query.trim().toLowerCase()
  const visible = tabs
    .find(([key]) => key === scope)[2]
    .filter((j) =>
      [
        titleOf(j, user),
        locked(j, user) ? '' : j.owner,
        locked(j, user) ? '' : '#' + j.id,
        states[j.status],
        label(j),
        !locked(j, user) && deliveryPending(j)
          ? j.delivery === 'shipping'
            ? '快递 寄送 待交付'
            : '取件 领取 待交付'
          : '',
      ]
        .join(' ')
        .toLowerCase()
        .includes(search),
    )
  useEffect(() => {
    if (!initial?.jobId) return
    const job = jobs.find((j) => j.id === initial.jobId)
    if (!job) return
    setPage(stage(job))
    setScope('all')
    setQuery('')
    if (!locked(job, user)) setExpanded(job.id)
    setInitial((prev) => ({ ...prev, jobId: undefined }))
    requestAnimationFrame(() => {
      const card = cards.current.get(job.id)
      if (locked(job, user)) card?.scrollIntoView({ block: 'center' })
      else revealJobReview(card)
    })
  }, [initial?.jobId, jobs, user, setInitial])
  function request(job, action) {
    setError('')
    setPending({ job, action })
  }
  function metrics(id, studioEstimate) {
    setInitial((prev) => ({ ...prev, metricJobId: id, studioEstimate }))
    navigate('metrics')
  }
  function repeat(context, settings, title) {
    setInitial({
      ...context,
      settings,
      draft: { ...context.draft, title },
    })
    navigate('submit')
  }
  function changePage(h) {
    setPage(h)
    setScope('all')
    setExpanded(null)
    setQuery('')
  }
  async function submit(minutes, confirmed, reason) {
    if (lock.current) return
    const { job, action } = pending
    const current = jobs.find((j) => j.id === job.id)
    const reorder = action === 'up' || action === 'down'
    const body = reorder ? { action: 'reorder', direction: action } : { action }
    if (
      !current ||
      !current.actions?.includes(body.action) ||
      current.status !== job.status ||
      current.updatedAt !== job.updatedAt ||
      current.durationMin !== job.durationMin ||
      current.estimated !== job.estimated ||
      current.handoffId !== job.handoffId ||
      (reorder && current.position !== job.position)
    ) {
      setError('队列已变化，请关闭弹窗并重新核对。')
      return
    }
    if (critical.includes(action)) body.confirmed = confirmed
    if (action === 'hold') body.reason = reason.trim().replace(/[\r\n\t]+/g, ' ')
    Object.assign(body, durationChange(action, minutes))
    lock.current = true
    setBusy(true)
    setError('')
    try {
      const response = await api('/api/jobs/' + encodeURIComponent(job.id) + '/action', {
        method: 'POST',
        body,
      })
      setPending(null)
      if (response.job && stage(response.job) !== page) {
        if (deliveryPending(response.job)) {
          changePage('delivery')
          setExpanded(job.id)
        } else setExpanded(null)
      }
      notify(
        response.handoff?.message || (reorder ? '队列顺序已更新' : '任务已更新 · ' + label(response.job)),
      )
      try {
        await refresh()
      } catch {
        notify('操作已保存，刷新页面以获取最新队列。', 'error')
      }
    } catch (e) {
      setError(e.message || '未能确认操作结果，请先刷新队列。')
      try {
        await refresh()
      } catch {
        /* Keep the original error visible. */
      }
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  return (
    <div className="pq bui-theme">
      <div className="page-heading">
        <h1>打印队列</h1>
        {!displayOnly && (page !== 'queue' || line.length > 0) && (
          <Button className="rounded-full" size="lg" onClick={() => navigate('submit')}>
            <Plus />
            提交模型
          </Button>
        )}
      </div>
      <div className="pq-layout">
        <Overview
          line={line}
          turnaroundMin={data.turnaroundMin}
          printer={printer}
          deviceInfo={deviceInfo}
          active={active}
          waiting={waiting.length}
          waitMin={waitMin}
          user={user}
        />
        <div className="pq-list">
          <div className="pq-tools">
            <SegmentedControl className="pq-modes" role="group" aria-label="任务时间">
              {[
                ['queue', '当前队列', Box],
                ['held', '暂缓', Pause],
                ['delivery', '待交付', PackageCheck],
                ['archive', '历史记录', History],
              ].map(([key, name, Icon]) => (
                <SegmentedControlItem
                  data-checked={page === key ? '' : undefined}
                  key={key}
                  aria-pressed={page === key}
                  onClick={() => changePage(key)}
                >
                  <Icon />
                  {name}
                  {['held', 'delivery'].includes(key) && pools[key].length > 0 && (
                    <QueueBadge
                      className="pq-count"
                      size="small"
                      title={String(pools[key].length)}
                      count={pools[key].length}
                    />
                  )}
                </SegmentedControlItem>
              ))}
            </SegmentedControl>
            {pool.length > 0 && (
              <InputGroup className="pq-search">
                <InputGroupAddon>
                  <Search aria-hidden="true" />
                </InputGroupAddon>
                <InputGroupInput
                  nativeInput
                  type="search"
                  aria-label="搜索任务"
                  placeholder="搜索任务、编号、用户或状态"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </InputGroup>
            )}
          </div>
          {pool.length > 0 && (
            <div className="pq-filterline">
              <FilterTable
                filters={tabs.map(([key, label, rows]) => ({ key, label, count: rows.length }))}
                filter={scope}
                setFilter={setScope}
              />
              {page !== 'queue' && user.role !== 'admin' && <small>仅显示自己的任务</small>}
            </div>
          )}
          {page === 'archive' && pool.length >= 100 && (
            <p className="pq-sub">这里只列出最近 100 项，较早的任务可到统计页查找。</p>
          )}
          {!visible.length ? (
            <EmptyState
              bare
              className="pq-empty"
              icon={
                pool.length ? (
                  <SearchX />
                ) : page === 'held' ? (
                  <Pause />
                ) : page === 'archive' ? (
                  <History />
                ) : page === 'delivery' ? (
                  <PackageCheck />
                ) : (
                  <Inbox />
                )
              }
              title={pool.length ? '没有匹配的任务' : emptyCopy[page][0]}
              text={
                pool.length
                  ? '试试其他关键词，或查看全部任务。'
                  : displayOnly && page === 'queue'
                    ? '此机型仅供展示。'
                    : emptyCopy[page][1]
              }
              action={
                pool.length ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setQuery('')
                      setScope('all')
                    }}
                  >
                    重置筛选
                  </Button>
                ) : page !== 'queue' ? (
                  <Button size="sm" variant="outline" onClick={() => changePage('queue')}>
                    返回当前队列
                  </Button>
                ) : (
                  !displayOnly && (
                    <>
                      <div className="pq-buttons">
                        <Button size="lg" className="rounded-full" onClick={() => navigate('submit')}>
                          <Plus aria-hidden /> 上传模型
                        </Button>
                        <Button
                          size="lg"
                          variant="outline"
                          className="rounded-full"
                          onClick={() => navigate('chat')}
                        >
                          <MessagesSquare aria-hidden="true" /> 对话建模
                        </Button>
                      </div>
                      <div className="pq-discover">
                        <Button variant="ghost" onClick={() => navigate('workshop')}>
                          从创意工坊挑选 <ArrowUp className="rotate-45" aria-hidden />
                        </Button>
                        <div className="pq-samples">
                          {localModels.slice(0, 3).map((model) => (
                            <Button
                              key={model.id}
                              variant="ghost"
                              onClick={() => {
                                setInitial((prev) => ({ ...prev, workshopModelId: model.id }))
                                navigate('workshop')
                              }}
                            >
                              <img src={model.image} alt="" />
                              {model.title}
                            </Button>
                          ))}
                        </div>
                      </div>
                    </>
                  )
                )
              }
            />
          ) : (
            <ol className="pq-jobs" aria-label="打印任务">
              {visible.map((j) => {
                const hidden = locked(j, user)
                const open = !hidden && expanded === j.id
                const move = waiting.findIndex((w) => w.id === j.id)
                const canMove = [
                  ...(move > 0 ? ['up'] : []),
                  ...(move >= 0 && move < waiting.length - 1 ? ['down'] : []),
                ]
                const colors = (hidden ? [] : j.settings?.materialIds || [])
                  .map((id) => materials.get(id))
                  .filter(Boolean)
                const summary = (
                  <>
                    <div className="pq-pin">
                      {j.status === 'held' ? (
                        <Pause />
                      ) : deliveryPending(j) ? (
                        <PackageCheck />
                      ) : history(j) ? (
                        j.status === 'completed' ? (
                          <Check />
                        ) : (
                          <X />
                        )
                      ) : (
                        String(j.position || '–').padStart(2, '0')
                      )}
                    </div>
                    <div className="pq-title">
                      <strong>
                        {j.private && <LockKeyhole aria-label="私密" />}
                        <span>{titleOf(j, user)}</span>
                      </strong>
                      <div className="pq-meta">
                        {!hidden && <code title={j.id}>#{j.id.slice(0, 8)}</code>}
                        {!hidden && <span>{j.own ? '我的任务' : j.owner}</span>}
                        {hidden && <span>详情仅对提交者与机主可见</span>}
                        {colors.length > 0 && (
                          <div className="pq-colors">
                            {colors.slice(0, 6).map((m) => (
                              <i key={m.id} title={m.color} style={{ backgroundColor: m.hex }} />
                            ))}
                            <span>
                              {colors[0].material}
                              {colors.length > 1 ? ' 等 ' + colors.length + ' 色' : ' · ' + colors[0].color}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="pq-date">
                      <strong>{when(j, isOnline(printer))}</strong>
                      <span>
                        {j.estimated ? '粗估打印' : '计划打印'} {duration(j.durationMin)}
                      </span>
                    </div>
                    <QueueBadge
                      className="pq-status"
                      status={
                        j.status === 'failed'
                          ? 'error'
                          : j.status === 'printing'
                            ? 'processing'
                            : j.status === 'completed'
                              ? 'success'
                              : ['held', 'paused', 'awaiting_clear'].includes(j.status)
                                ? 'warning'
                                : 'default'
                      }
                      text={label(j)}
                    />
                    {!hidden && <ChevronDown className="pq-chevron" />}
                  </>
                )
                return (
                  <li
                    key={j.id}
                    ref={(node) => {
                      if (node) cards.current.set(j.id, node)
                      else cards.current.delete(j.id)
                    }}
                    data-stage={deliveryPending(j) ? 'delivery' : j.status}
                  >
                    {hidden ? (
                      <div className="pq-job">{summary}</div>
                    ) : (
                      <Button
                        variant="ghost"
                        className="pq-job h-auto whitespace-normal sm:h-auto"
                        aria-expanded={open}
                        onClick={() => {
                          setExpanded(open ? null : j.id)
                          if (!open) requestAnimationFrame(() => revealJobReview(cards.current.get(j.id)))
                        }}
                      >
                        {summary}
                      </Button>
                    )}
                    {open && (
                      <Detail
                        api={api}
                        refresh={refresh}
                        job={j}
                        user={user}
                        materials={materials}
                        model={data.models?.find((m) => m.id === j.modelId)}
                        online={isOnline(printer)}
                        turnaroundMin={data.turnaroundMin}
                        chat={(context) => {
                          setInitial({
                            ...context,
                            chatDraft: {
                              text: '请帮我检查这个模型的尺寸、适用材料和打印参数。',
                            },
                          })
                          navigate('chat')
                        }}
                        request={request}
                        repeat={repeat}
                        notify={notify}
                        metrics={metrics}
                        deviceInfo={deviceInfo}
                        canMove={canMove}
                      />
                    )}
                  </li>
                )
              })}
            </ol>
          )}
        </div>
      </div>
      {pending && (
        <ConfirmAction
          materials={materials}
          pending={pending}
          close={() => setPending(null)}
          busy={busy}
          error={error}
          submit={submit}
        />
      )}
    </div>
  )
}
