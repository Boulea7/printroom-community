import { usageFor } from './usage-export.mjs'
import LobeStatistic from '@lobehub/ui/es/Statistic/Statistic'
import Empty from '@lobehub/ui/es/Empty/Empty'
import { useState, useMemo, useEffect, useRef } from 'react'
import {
  Calculator,
  Weight,
  ArrowRight,
  ListChecks,
  Hourglass,
  CalendarDays,
  ChevronDown,
  Clock3,
  Download,
  Layers3,
  RefreshCw,
  SlidersHorizontal,
  ReceiptText,
  Timer,
  Activity,
  SearchX,
  Upload,
  MessageSquare,
  ChartNoAxesColumn,
  Search,
  X,
  Copy,
  Check,
  CircleAlert,
  ArrowDown,
} from 'lucide-react'
// Use registry implementations directly. Provenance and MIT licenses are in src/upstream/{coss,beautiful,arc,affect}.
import {
  AlertDialog,
  AlertDialogTrigger,
  AlertDialogPopup,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogClose,
} from './upstream/coss/ui/alert-dialog'
import { Alert, AlertDescription, AlertTitle, AlertAction } from './upstream/coss/ui/alert'
import { InputGroup, InputGroupAddon, InputGroupInput } from './upstream/coss/ui/input-group'
import { useCopyFeedback } from './upstream/arc/use-copy-feedback'
import { Button } from './upstream/coss/ui/button'
import { Card, CardPanel } from './upstream/coss/ui/card'
import { Input } from './upstream/coss/ui/input'
import { Textarea } from './upstream/coss/ui/textarea'
import { Form } from './upstream/coss/ui/form'
import { Checkbox } from './upstream/coss/ui/checkbox'
import { Field, FieldLabel, FieldError } from './upstream/coss/ui/field'
import {
  Dialog,
  DialogPopup,
  DialogTitle,
  DialogHeader,
  DialogFooter,
  DialogPanel,
} from './upstream/coss/ui/dialog'
import { Select, SelectTrigger, SelectPopup, SelectItem, SelectValue } from './upstream/coss/ui/select'
import { Collapsible, CollapsibleTrigger, CollapsiblePanel } from './upstream/coss/ui/collapsible'
import { Badge } from './upstream/affect/badge'
import { EmptyState } from './upstream/affect/empty-state'
import { Progress } from './upstream/arc/progress'
import { ValuePill } from './upstream/beautiful/raw/components/atoms/ValuePill'
import LoadingState from './upstream/beautiful/raw/components/primitives/LoadingState'
import { estimateCost, hasMeasurement } from './estimate-cost.mjs'
import './Metrics.css'

const status = {
  queued: '排队中',
  held: '暂缓',
  ready: '已就绪',
  printing: '打印中',
  paused: '已暂停',
  awaiting_clear: '待清盘',
  completed: '已完成',
  failed: '失败',
  cancelled: '已取消',
}
// Match the queue labels on screen while retaining the existing CSV status vocabulary.
const queueLabels = {
  ...status,
  queued: '待审核',
  held: '已暂缓',
  ready: '待开打',
  awaiting_clear: '待清台',
  failed: '打印失败',
}
// The printer only reports a final outcome after the bed has been cleared.
// Review progress is a separate cohort. All actual entries still count toward totals.
const ended = (job) => job.status === 'completed' || job.status === 'failed'
const needsReview = (job) => ended(job) && !hasMeasurement(job.actual)
const beforeStart = (job) => ['queued', 'held', 'ready'].includes(job.status)
const visibleMinutes = (job) => (beforeStart(job) ? job.durationMin : (job.printMin ?? job.durationMin))
const fees = {
  material: '耗材',
  electricity: '电费',
  labor: '人工',
  machine: '设备',
  shipping: '运费',
  other: '杂费',
  compensation: '赔付',
}
const timeFields = {
  waitMin: '等待',
  printMin: '净打印',
  pauseMin: '暂停',
  clearMin: '待清盘',
}
const rateFields = {
  materialPerKg: '耗材 · 元/kg',
  electricityPerKwh: '电费 · 元/kWh',
  laborPerHour: '人工 · 元/h',
  machinePerHour: '设备 · 元/h',
}
const inputs = {
  grams: '总耗材 · g',
  wasteG: '其中废料 · g',
  materialCost: '耗材总价 · 元',
  energyKwh: '用电量 · kWh',
  machineMin: '计费机时 · 分钟',
  laborMin: '人工 · 分钟',
  shipping: '运费 · 元',
  other: '杂费 · 元',
  compensation: '赔付 · 元',
}
const display = (n) => (n == null ? '—' : n.toLocaleString('zh-CN', { maximumFractionDigits: 3 }))
const money = (n) =>
  n == null
    ? '—'
    : '¥' +
      n.toLocaleString('zh-CN', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })
const grams = (n) => (n == null ? '—' : display(n) + ' g')
function time(n) {
  if (n == null) return '—'
  if (n > 0 && n < 1) return '<1 分'
  const m = Math.round(n)
  return m < 60 ? m + ' 分' : Math.floor(m / 60) + ' 时' + (m % 60 ? ' ' + (m % 60) + ' 分' : '')
}
function sum(rows, get) {
  const values = rows.map(get).filter(Number.isFinite)
  return values.length ? values.reduce((a, b) => a + b, 0) : null
}
const dateFormat = new Intl.DateTimeFormat('sv-SE', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  timeZone: 'Asia/Shanghai',
})
const date = (iso) => dateFormat.format(new Date(iso))
const month = (iso) => date(iso).slice(0, 7)
const missing = (cost) => cost?.missing?.map((k) => fees[k] || k).join('、')
const feeValue = (entry, key) => entry?.cost?.[key] ?? entry?.[key]

// coss AlertDialog keeps focus on the originating action and permits keyboard cancellation.
function ExportDialog({ usage, rows, filtered, admin, period }) {
  const csv = !usage
  const allMonths = period === 'all'
  if (csv && !rows.length) return null
  const scopeLabel = allMonths ? '所有月份' : '当月全部'
  const label = csv ? '导出' + scopeLabel + ' CSV' : '导出用料 JSON'
  const scope = allMonths ? '全部月份' : period?.replace('-', ' 年 ') + ' 月'
  const allowSubset = csv && filtered.length > 0 && filtered.length < rows.length
  return (
    <AlertDialog>
      <AlertDialogTrigger
        aria-label={label}
        render={<Button variant="outline" size={csv ? 'default' : 'sm'} />}
      >
        <Download />
        {csv ? (
          <span>
            导出{scopeLabel}
            <span className="mt-filetype"> CSV</span>
          </span>
        ) : (
          label
        )}
      </AlertDialogTrigger>
      <AlertDialogPopup className="mt-export max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle>{csv ? '导出任务明细' : '导出实际用料'}</AlertDialogTitle>
          <AlertDialogDescription>
            {csv
              ? scope +
                '共 ' +
                rows.length +
                ' 项任务。' +
                (admin
                  ? '文件含所有成员的任务标题、成本、费率与机主备注，请妥善保管。'
                  : '仅包含你的任务、耗时及机主已共享的预估金额。') +
                (allowSubset
                  ? '也可以只导出下方筛选结果。'
                  : !filtered.length
                    ? '当前筛选没有匹配项，继续将导出本期全部任务。'
                    : '')
              : status[usage.status] +
                ' · 耗材 ' +
                grams(usage.actual.grams) +
                '。文件包含实际用料、工时、电量、运杂费和赔付。导出不会扣减库存。'}
          </AlertDialogDescription>
          {!csv && (
            <>
              <p className="mt-meta">
                净打印 {time(usage.actual.printMin)} · 计费机时 {time(usage.actual.machineMin)}
                。账本按计费机时计入设备成本。
              </p>
              <JobNumber id={usage.id} />
            </>
          )}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogClose render={<Button variant="ghost" />}>取消</AlertDialogClose>
          {allowSubset && (
            <AlertDialogClose
              render={<Button variant="outline" />}
              onClick={() => download(filtered, admin, period + '-filtered')}
            >
              仅筛选的 {filtered.length} 项
            </AlertDialogClose>
          )}
          <AlertDialogClose
            render={<Button />}
            onClick={() => (csv ? download(rows, admin, period) : downloadUsage(usage))}
          >
            {csv ? '导出全部 ' + rows.length + ' 项' : '导出 JSON'}
          </AlertDialogClose>
        </AlertDialogFooter>
      </AlertDialogPopup>
    </AlertDialog>
  )
}

function download(rows, admin, period) {
  const columns = [
    '任务编号',
    '任务',
    '提交日（北京时间）',
    '状态',
    '预计打印（分）',
    ...Object.values(timeFields).map((x) => x + '（分）'),
  ]
  const types = admin ? ['estimate', 'actual'] : ['estimate']
  for (const type of types) {
    const label = type === 'estimate' ? '预计' : '实际'
    columns.push(
      ...[
        '总成本（元）',
        '未计入',
        ...(admin
          ? [
              '现金支出（元）',
              ...Object.values(inputs),
              ...Object.values(rateFields),
              '耗材费（元）',
              '电费（元）',
              '人工费（元）',
              '设备费（元）',
              '备注',
            ]
          : []),
      ].map((x) => label + x),
    )
  }
  const cell = (value) => {
    const s = String(value ?? '')
    return '"' + (/^[\s\u0000-\u001f]*[=+@\-＝＋－＠]/.test(s) ? "'" : '') + s.replaceAll('"', '""') + '"'
  }
  const body = rows
    .filter((j) => admin || j.own)
    .map((j) => {
      const row = [
        j.id,
        j.title,
        date(j.createdAt),
        status[j.status] || j.status,
        j.durationMin,
        ...Object.keys(timeFields).map((k) => j[k]),
      ]
      for (const type of types) {
        const entry = j[type]
        row.push(
          entry?.cost?.total,
          admin ? missing(entry?.cost) : entry?.cost?.missing?.length ? '有缺项' : '',
        )
        if (admin)
          row.push(
            entry?.cost?.cash,
            ...Object.keys(inputs).map((k) => entry?.[k]),
            ...Object.keys(rateFields).map((k) => entry?.rates?.[k]),
            ...['material', 'electricity', 'labor', 'machine'].map((k) => entry?.cost?.[k]),
            entry?.note,
          )
      }
      return row
    })
  const csv = [columns, ...body].map((row) => row.map(cell).join(',')).join('\r\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }))
  a.download = 'printroom-' + period + '.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}

// Use a whitelist. Never send a model name, note, private cost rate or owner profile to another ledger.
function downloadUsage(record) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify(record, null, 2)], { type: 'application/json' }))
  a.download = 'printroom-usage-' + record.id + '.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
// Beautiful UI InsightCards carousel, sourced from raw/components/primitives/InsightCards.tsx.
// Keep upstream pager and page navigation. Replace the stock ticker and inert CTA with ledger panels.
function InsightCards({ pages }) {
  const [page, setPage] = useState(0)

  const move = (direction) => {
    setPage((current) => (current + direction + pages.length) % pages.length)
  }

  const { prose, content, pill } = pages[page]

  return (
    <div className="w-full min-w-0">
      {/* pager header */}
      <div className="flex items-center justify-between">
        <span className="flex items-baseline gap-1.5">
          <span className="text-[13px] font-semibold text-ink">{pages[page].title}</span>
          <span className="text-[13px] text-ink-3 tabular-nums">
            {page + 1} / {pages.length}
          </span>
        </span>
        <span className="flex items-center gap-0.5">
          {['M15 18l-6-6 6-6', 'M9 6l6 6-6 6'].map((d, i) => (
            <Button
              variant="ghost"
              size="icon"
              key={i}
              aria-label={i === 0 ? '上一项分析' : '下一项分析'}
              onClick={() => move(i === 0 ? -1 : 1)}
              className="flex size-8 items-center justify-center rounded-[6px] text-ink-3
                transition-[background-color,color,transform,translate,scale] duration-100 hover:bg-hover
                hover:text-ink active:scale-[0.96]"
            >
              <svg
                width="13"
                height="13"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d={d} />
              </svg>
            </Button>
          ))}
        </span>
      </div>

      {/* page content — blurred crossfade */}
      <div className="transition-[opacity,filter] duration-250" aria-live="polite">
        <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink-2">{prose}</p>
        <div className="mt-2">{content}</div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => move(1)}
          className="mt-2 rounded-full bg-surface px-3 py-1.5 text-left text-[12px] text-ink
            shadow-btn transition-colors duration-100 hover:bg-hover"
        >
          {pill}
        </Button>
      </div>
    </div>
  )
}

function Breakdown({ items, format, emptyTitle, emptyText }) {
  if (!items.some(([, n]) => Number.isFinite(n)))
    return (
      <EmptyState
        bare
        icon={format === money ? <ReceiptText /> : <Timer />}
        title={emptyTitle}
        text={emptyText}
      />
    )
  const max = Math.max(0, ...items.map(([, n]) => n || 0))
  return (
    <div className="mt-break">
      {items.map(([label, value]) => (
        <div key={label}>
          <span>{label}</span>
          <div aria-hidden="true">{value != null && <Progress value={value} max={max || 1} />}</div>
          <b>{format(value)}</b>
        </div>
      ))}
    </div>
  )
}

// Keep null or incomplete measurements distinct from a recorded zero.
function Statistic({ title, icon: Icon, formatter, value, prefix, suffix, hint }) {
  return (
    <div className="mt-stat">
      <LobeStatistic
        title={
          <>
            <Icon size={15} aria-hidden />
            {title}
          </>
        }
        classNames={{ title: 'mt-stat-title', value: 'mt-stat-value' }}
        formatter={formatter ?? display}
        value={value}
        prefix={prefix}
        suffix={suffix}
      />
      {hint && <small>{hint}</small>}
    </div>
  )
}

// Lobe UI src/Descriptions/Descriptions.tsx
function Descriptions({ column = 1, title, extra, items, bordered = false }) {
  const columnCount = Math.max(1, Math.floor(column))

  let cursor = 0
  const placements = items.map((item) => {
    const span = Math.min(Math.max(Math.floor(item.span ?? 1), 1), columnCount)
    if (cursor + span > columnCount) cursor = 0
    const start = cursor
    cursor = (cursor + span) % columnCount
    return { span, start }
  })

  return (
    <div className="mt-descriptions" data-bordered={bordered || undefined}>
      {(title != null || extra != null) && (
        <div className="mt-flex">
          <h3>{title}</h3>
          {extra}
        </div>
      )}
      <dl style={{ '--description-count': columnCount }}>
        {items.map((item, index) => {
          const { span, start } = placements[index]
          const contentStart = String(start * 2 + 2)
          return (
            <div key={item.key ?? item.label}>
              <dt style={{ '--description-placement': String(start * 2 + 1) }}>{item.label}</dt>
              <dd
                style={{
                  '--description-placement':
                    span > 1 ? contentStart + ' / span ' + (span * 2 - 1) : contentStart,
                }}
              >
                {item.children}
                {item.hint != null && <div className="mt-description-hint">{item.hint}</div>}
              </dd>
            </div>
          )
        })}
      </dl>
    </div>
  )
}

// Lobe UI src/DiffStat/DiffStat.tsx
function DiffStat({ additions = 0, deletions = 0, hideZero = false }) {
  const hasCounts = additions !== 0 || deletions !== 0
  if (!hasCounts) return null

  const showAdditions = hasCounts && (!hideZero || additions > 0)
  const showDeletions = hasCounts && (!hideZero || deletions > 0)

  return (
    <span className="mt-diff-stat" role="img" aria-label={additions + ' 项增加，' + deletions + ' 项减少'}>
      {showAdditions && <span title="增加">+{additions}</span>}
      {showDeletions && <span title="减少">−{deletions}</span>}
    </span>
  )
}

// Lobe UI src/ComparisonTable/ComparisonTable.tsx
// Upstream adapts CopilotKit (MIT), ComparisonTable in renderers/data.tsx.
const useScrollFade = () => {
  const ref = useRef(null)
  const [fade, setFade] = useState('none')
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const update = () => {
      const max = el.scrollWidth - el.clientWidth
      const left = el.scrollLeft > 2
      const right = max > 2 && el.scrollLeft < max - 2
      setFade(left && right ? 'both' : left ? 'left' : right ? 'right' : 'none')
    }
    update()
    el.addEventListener('scroll', update, { passive: true })
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update)
    observer?.observe(el)
    if (el.firstElementChild) observer?.observe(el.firstElementChild)
    return () => {
      el.removeEventListener('scroll', update)
      observer?.disconnect()
    }
  }, [])
  return { fade, ref }
}

function ComparisonTable({ featureLabel, options, rows, highlight = -1, title }) {
  const { fade, ref: scrollRef } = useScrollFade()
  const renderValue = (value) =>
    value == null || value === '' ? <span className="text-muted-foreground">—</span> : value
  return (
    <div
      ref={scrollRef}
      className="mt-comparison-scroll"
      data-fade={fade}
      tabIndex={fade === 'none' ? undefined : 0}
      role="region"
      aria-label={title}
    >
      <table aria-label={title}>
        <thead>
          <tr>
            <th scope="col" className="primitive-table-cell">
              {featureLabel}
            </th>
            {options.map((option, index) => (
              <th
                scope="col"
                className="primitive-table-cell"
                data-highlighted={index === highlight || undefined}
                key={option}
              >
                {option}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} className="transition-colors duration-150">
              <th scope="row" className="primitive-table-cell">
                {row.feature}
              </th>
              {options.map((option, index) => (
                <td
                  key={option}
                  data-highlighted={index === highlight || undefined}
                  className="primitive-table-cell"
                >
                  {renderValue(row.values?.[index])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Comparison({ rows, failed }) {
  const priced = rows.filter(
    (j) => j.actual?.cost.missing.length === 0 && j.estimate?.cost.missing.length === 0,
  )
  const timed = rows.filter((j) => j.status === 'completed' && j.printMin != null && j.durationMin != null)
  if (!priced.length && !timed.length && !failed.length) {
    const items = Object.entries(queueLabels)
      .map(([key, label]) => ({ key, label, children: rows.filter((j) => j.status === key).length }))
      .filter((item) => item.children > 0)
    return (
      <div className="mt-compare">
        <Descriptions title="任务进度" items={items} bordered />
        <p>有可比较的预估和实际记录后，这里会显示偏差。已取消的任务无需补记。</p>
      </div>
    )
  }
  const costDelta = sum(priced, (j) => j.actual.cost.total - j.estimate.cost.total)
  const timeDelta = sum(timed, (j) => j.printMin - j.durationMin)
  const deviation = (n, format, more, less) =>
    n == null ? '—' : Math.abs(n) < 0.005 ? '持平' : (n > 0 ? more : less) + format(Math.abs(n))
  const items = [
    {
      label: '成本偏差',
      children: deviation(costDelta, money, '超出 ', '节省 '),
      hint: priced.length + ' 项费用完整',
    },
    {
      label: '时长偏差',
      children: deviation(timeDelta, time, '多用 ', '少用 '),
      hint: timed.length + ' 项已完成',
    },
    { label: '失败成本', children: money(sum(failed, (j) => j.actual?.cost.total)) },
    { label: '失败耗时', children: time(sum(failed, (j) => j.printMin)) },
  ]
  return (
    <div className="mt-compare">
      <Descriptions title="预估偏差与失败损耗" items={items} bordered />
      <p>仅比较有预估与实测的任务，成本还需费用完整。失败损耗已计入总额。</p>
    </div>
  )
}

function Overview({ rows, admin, navigate, setInitial }) {
  const records = admin ? rows.filter((j) => hasMeasurement(j.actual)) : []
  const finalized = rows.filter(ended)
  const outstanding = finalized.filter(needsReview).length
  const noFinals = !finalized.length
  const notStarted = rows.every(beforeStart)
  const infoOnly = noFinals && !records.length
  const allCancelled = rows.every((j) => j.status === 'cancelled')
  const failed = rows.filter((j) => j.status === 'failed')
  const counted = records.filter((j) => j.actual.cost.total != null)
  const actual = (key) => sum(records, (j) => j.actual[key])
  const total = sum(records, (j) => j.actual.cost.total)
  const printed = sum(rows, (j) => j.printMin)
  const wait = sum(rows, (j) => j.waitMin)
  const projected = sum(rows, (j) => j.durationMin)
  const estimates = rows.filter((j) => j.estimate?.cost.total != null)
  const planOnly = notStarted && !records.length
  const waiting = {
    icon: notStarted ? Hourglass : Clock3,
    title: rows.length === 1 ? '已等待' : '累计已等待',
    value: wait,
    formatter: time,
    hint: rows.length === 1 ? '开打前累计，含暂缓' : '各任务等待时间之和，含暂缓',
  }
  const preflight =
    rows.length === 1
      ? {
          queued: '尚未开打，开始时间由机主确认。',
          ready: '审核已通过，等待机主开打。',
          held: '任务已暂缓，开始时间待确认。',
        }[rows[0].status]
      : '这些任务均未开打。'
  const openQueue = () => {
    if (rows.length === 1) setInitial?.((prev) => ({ ...prev, jobId: rows[0].id }))
    navigate('queue')
  }

  const totals = [
    {
      icon: Layers3,
      title: '任务数',
      value: rows.length,
      suffix: '项',
      hint: planOnly
        ? ['queued', 'ready', 'held']
            .map((state) => [state, rows.filter((j) => j.status === state).length])
            .filter(([, n]) => n)
            .map(([key, n]) => queueLabels[key] + ' ' + n)
            .join(' · ')
        : '完成 ' + rows.filter((j) => j.status === 'completed').length + ' · 失败 ' + failed.length,
    },
    ...(planOnly
      ? [
          {
            icon: Timer,
            title: rows.length === 1 ? '预计打印' : '预计打印合计',
            value: projected,
            formatter: time,
            hint: '不含等待和清台',
          },
          waiting,
          {
            icon: ReceiptText,
            title: '预估成本',
            value: sum(estimates, (j) => j.estimate.cost.total),
            formatter: money,
            hint: estimates.length
              ? estimates.length +
                ' 项有金额' +
                (estimates.some((j) => j.estimate.cost.missing.length) ? ' · 有缺项' : '')
              : admin
                ? '尚未填写预估'
                : '暂无共享金额',
          },
        ]
      : [
          {
            icon: Timer,
            title: '净打印',
            value: printed,
            formatter: time,
            hint: '暂停 ' + time(sum(rows, (j) => j.pauseMin)),
          },
          ...(admin
            ? [
                {
                  icon: Weight,
                  title: '实际耗材',
                  value: actual('grams'),
                  suffix: actual('grams') == null ? null : 'g',
                  hint:
                    '废料 ' +
                    grams(actual('wasteG')) +
                    ' · 失败用料 ' +
                    grams(sum(failed, (j) => j.actual?.grams)),
                },
                {
                  icon: ReceiptText,
                  title: '已记成本',
                  value: total,
                  formatter: money,
                  hint:
                    '支出 ' +
                    money(sum(records, (j) => j.actual.cost.cash)) +
                    ' · 人工 ' +
                    time(actual('laborMin')),
                },
              ]
            : [
                waiting,
                {
                  icon: Activity,
                  title: '待清台',
                  value: sum(rows, (j) => j.clearMin),
                  formatter: time,
                  hint: '打印结束至清台',
                },
              ]),
        ]),
  ]
  return (
    <section className="mt-overview" aria-label="统计概览">
      <Card className="mt-summary-card">
        <CardPanel className="mt-summary">
          {totals.map((tile) => (
            <Statistic key={tile.title} {...tile} />
          ))}
        </CardPanel>
        {planOnly ? (
          <div className="mt-queue-info">
            <div>
              <ListChecks size={17} />
              <span>
                {preflight}
                {admin ? '清台后再核对实耗。' : ''}
              </span>
            </div>
            {navigate && (
              <Button variant="ghost" size="sm" onClick={openQueue}>
                查看队列
                <ArrowRight />
              </Button>
            )}
          </div>
        ) : (
          admin && (
            <div className="mt-coverage">
              {!noFinals && (
                <Progress
                  value={finalized.length - outstanding}
                  max={finalized.length}
                  label={
                    '已结束任务 · 已补记 ' +
                    (finalized.length - outstanding) +
                    ' / ' +
                    finalized.length +
                    ' 项'
                  }
                  showValue
                />
              )}
              <p>
                {records.length
                  ? '本期 ' +
                    records.length +
                    ' 项已记用量或成本，' +
                    counted.length +
                    ' 项有金额，' +
                    records.filter((j) => j.actual.cost.missing.length).length +
                    ' 项费用不全。'
                  : noFinals
                    ? '本期暂无已结束的打印。'
                    : '展开已结束的任务，选择「记录实际」填写消耗。'}
                {actual('energyKwh') != null && '用电 ' + display(actual('energyKwh')) + ' kWh。'}
              </p>
            </div>
          )
        )}
      </Card>
      {admin && !planOnly && (
        <div className="mt-analysis">
          <Card>
            <CardPanel>
              <InsightCards
                pages={[
                  {
                    title: '时间分布',
                    prose: '等待为各任务已等待时间之和，含暂缓。净打印不含暂停。',
                    pill: '查看成本构成 →',
                    content: (
                      <Breakdown
                        items={[
                          ...Object.entries(timeFields).map(([k, label]) => [label, sum(rows, (j) => j[k])]),
                          ['人工', actual('laborMin')],
                          ['计费机时', actual('machineMin')],
                        ]}
                        format={time}
                        emptyTitle="还没有用时记录"
                        emptyText="新任务会自动记录各阶段用时。"
                      />
                    ),
                  },
                  {
                    title: '成本构成',
                    prose: '已记成本含人工和设备，预估费用单列。',
                    pill: '查看时间分布 →',
                    content: (
                      <Breakdown
                        items={Object.entries(fees).map(([k, label]) => [
                          label,
                          sum(records, (j) => feeValue(j.actual, k)),
                        ])}
                        format={money}
                        emptyTitle="还没有成本记录"
                        emptyText={
                          allCancelled
                            ? '所有任务均已取消，无需补记。'
                            : infoOnly
                              ? '清台后再核对用量和费用。'
                              : '请核对实际用量、费用与费率。'
                        }
                      />
                    ),
                  },
                ]}
              />
            </CardPanel>
          </Card>
          <Card>
            <CardPanel>
              <Comparison rows={rows} failed={failed} />
            </CardPanel>
          </Card>
        </div>
      )}
    </section>
  )
}
function Expense({ entry, kind, edit, admin }) {
  const label = kind === 'estimate' ? '预估' : '实际'
  if (!admin && (kind !== 'estimate' || !entry)) return null
  return (
    <Card className="mt-expense">
      <div className="mt-flex">
        <b>
          {label}成本　{entry?.cost?.total != null ? money(entry.cost.total) : entry ? '待核算' : '未录入'}
        </b>
        {admin && (
          <Button variant="outline" size="sm" onClick={() => edit(kind)}>
            {entry ? '修改' : '记录'}
            {label}
          </Button>
        )}
      </div>
      {entry && (
        <>
          {admin && (
            <>
              {hasMeasurement(entry) && (
                <p>
                  用料 {grams(entry.grams)} · 废料 {grams(entry.wasteG)} · 人工 {time(entry.laborMin)} ·
                  计费机时 {time(entry.machineMin)} · 用电{' '}
                  {entry.energyKwh == null ? '—' : display(entry.energyKwh) + ' kWh'}
                </p>
              )}
              {entry.cost?.total != null && (
                <Descriptions
                  items={Object.entries(fees)
                    .filter(([k]) => feeValue(entry, k) != null)
                    .map(([k, label]) => ({ label, children: money(feeValue(entry, k)) }))}
                />
              )}
              {entry.note && <p>{entry.note}</p>}
            </>
          )}
          {entry.cost?.missing?.length > 0 && (
            <p>
              {admin
                ? hasMeasurement(entry)
                  ? missing(entry.cost) + '未计入'
                  : '尚未填写用量或费用。'
                : '部分费用未计入'}
            </p>
          )}
        </>
      )}
    </Card>
  )
}

function JobNumber({ id, short = false }) {
  if (short)
    return (
      <code className="mt-ticket" title={id}>
        #{id.slice(0, 8)}
      </code>
    )
  return <Ticket id={id} />
}

// Arc's copy feedback hook includes its keyboard-selection-preserving fallback.
function Ticket({ id }) {
  const { state, copy } = useCopyFeedback()
  const label =
    state === 'copied'
      ? '已复制任务编号'
      : state === 'error'
        ? '复制失败，请选中编号手动复制'
        : '复制任务编号'
  return (
    <div className="mt-ticket-full">
      <span>
        任务编号 <code>{id}</code>
      </span>
      <Button size="icon-sm" variant="ghost" aria-label={label} title={label} onClick={() => copy(id)}>
        {state === 'copied' ? <Check /> : state === 'error' ? <CircleAlert /> : <Copy />}
      </Button>
      <span role="status" className={state === 'error' ? 'text-destructive' : 'sr-only'}>
        {state !== 'idle' && label}
      </span>
    </div>
  )
}

// Beautiful UI DiffTable · MIT https://www.beautifului.dev/r/diff-table.json
// Use its data cells and row transitions, with a coss Checkbox for the read-only filter.
function DiffTable({ job }) {
  const [changesOnly, setChangesOnly] = useState(false)
  const { estimate, actual } = job
  const rows = []
  function pair(key, label, before, after, format) {
    if (!Number.isFinite(before) || !Number.isFinite(after)) return
    const delta = Math.round((after - before) * 1000) / 1000
    rows.push({
      key,
      label,
      before: format(before),
      after: format(after),
      delta,
      formatted: delta === 0 ? '持平' : (delta > 0 ? '+' : '−') + format(Math.abs(delta)),
    })
  }
  const decimalMins = (n) => display(n) + ' 分'
  if (job.status === 'completed') pair('duration', '净打印', job.durationMin, job.printMin, decimalMins)
  if (estimate && actual) {
    if (!estimate.cost.missing.length && !actual.cost.missing.length)
      pair('total', '总成本', estimate.cost.total, actual.cost.total, money)
    for (const [k, v] of Object.entries(fees)) pair(k, v, feeValue(estimate, k), feeValue(actual, k), money)
    pair('grams', '总耗材', estimate.grams, actual.grams, grams)
    pair('waste', '废料', estimate.wasteG, actual.wasteG, grams)
    pair('power', '电量', estimate.energyKwh, actual.energyKwh, (n) => display(n) + ' kWh')
    pair('laborMin', '人工用时', estimate.laborMin, actual.laborMin, decimalMins)
    pair('machineMin', '计费机时', estimate.machineMin, actual.machineMin, decimalMins)
  }
  if (!rows.length) return null
  const increases = rows.filter((r) => r.delta > 0).length
  const decreases = rows.filter((r) => r.delta < 0).length
  return (
    <div className="mt-diff relative overflow-hidden rounded-card bg-surface shadow-card">
      <div className="primitive-card-bar flex items-center justify-between border-b border-line">
        <span className="inline-flex flex-wrap items-center gap-2 text-[13px] font-medium text-ink">
          预估与实际 <DiffStat additions={increases} deletions={decreases} hideZero />
        </span>
        <Field>
          <FieldLabel className="text-xs">
            <Checkbox checked={changesOnly} onCheckedChange={setChangesOnly} />
            只看变化
          </FieldLabel>
        </Field>
      </div>

      {changesOnly && increases + decreases === 0 ? (
        <EmptyState bare icon={null} title="所有可比较项目都与预估一致" />
      ) : (
        <ComparisonTable
          featureLabel="项目"
          title="预估与实际"
          options={['预估', '实际', '差额']}
          highlight={1}
          rows={rows
            .filter((row) => !changesOnly || row.delta !== 0)
            .map((row) => ({
              key: row.key,
              feature: row.label,
              values: [
                row.before,
                row.after,
                <ValuePill tone={row.delta > 0 ? 'red' : row.delta < 0 ? 'green' : 'neutral'}>
                  {row.formatted}
                </ValuePill>,
              ],
            }))}
        />
      )}
      <div className="mt-footnote" role="status">
        {increases + decreases ? increases + ' 项增加 · ' + decreases + ' 项减少' : '全部持平'} ·
        只比较两侧都有数据的项目。总成本须两侧费用完整。
      </div>
    </div>
  )
}

// Beautiful UI FilterTable status chip strip. Derive every count from the same member-scoped dataset.
function FilterTable({ rows, admin, filter, setFilter }) {
  const missingCount = admin ? rows.filter(needsReview).length : 0
  const FILTERS = [
    { key: 'all', label: '全部任务', count: rows.length },
    ...(admin && (missingCount || filter === 'missing')
      ? [
          {
            key: 'missing',
            label: '已结束待补记',
            dot: 'var(--orange)',
            count: missingCount,
          },
        ]
      : []),
    ...Object.entries(queueLabels)
      .map(([key, label]) => ({
        key,
        label,
        dot: key === 'failed' ? 'var(--red)' : key === 'completed' ? 'var(--green)' : undefined,
        count: rows.filter((j) => j.status === key).length,
      }))
      .filter((f) => f.count || f.key === filter),
  ]
  return (
    <>
      {/* filter chips */}
      <div
        className="-mx-1 mb-1 flex items-center gap-1 flex-wrap px-1 py-1"
        role="group"
        aria-label="筛选任务"
      >
        {FILTERS.map((f) => {
          const active = filter === f.key
          return (
            <Button
              variant="ghost"
              size="sm"
              key={f.key}
              type="button"
              aria-pressed={active}
              onClick={() => setFilter(f.key)}
              className={`flex h-8 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[12px]
                font-medium transition-[background-color,box-shadow,color] duration-200
                ${active ? 'bg-surface text-ink shadow-btn' : 'text-ink-2 hover:bg-hover'}`}
            >
              {f.dot && <span className="size-1.5 rounded-full" style={{ background: f.dot }} />}
              {f.label}
              <span
                className={`rounded-[4px] px-1 text-[10.5px] tabular-nums
                  ${active ? 'bg-field text-ink-2' : 'text-ink-3'}`}
              >
                {f.count}
              </span>
            </Button>
          )
        })}
      </div>
    </>
  )
}

// Beautiful UI RecordsTable. Consolidate the header's nested button into one keyboard-accessible sort button.
function HeaderCell({ label, sortKey, sort, onSort, className = '' }) {
  return (
    <th
      scope="col"
      aria-sort={sort.key === sortKey ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}
      className={'records-header-cell ' + className}
    >
      <Button
        variant="ghost"
        className="records-header-button justify-start"
        onClick={() => onSort(sortKey)}
        aria-label={label + '排序'}
      >
        <span className="truncate">
          {sortKey === 'time' ? (
            <>
              <span className="mt-label-extra">打印</span>时长
            </>
          ) : (
            label
          )}
        </span>
        {sortKey && (
          <span
            className={`records-sort ${sort.key === sortKey ? 'is-visible' : ''}`}
            style={{ transform: sort.key === sortKey && sort.dir === 1 ? 'rotate(180deg)' : undefined }}
          >
            <ArrowDown size={13} aria-hidden="true" />
          </span>
        )}
      </Button>
    </th>
  )
}
function costEntry(j, admin) {
  return admin && j.actual?.cost?.total != null ? j.actual : j.estimate
}
function RecordsTable({ rows, admin, expanded, setExpanded, limit, setEditing }) {
  const [sort, setSort] = useState({ key: 'createdAt', dir: -1 })
  const toggleSort = (key) =>
    setSort((current) => (current.key === key ? { key, dir: current.dir * -1 } : { key, dir: 1 }))
  const visibleRows = useMemo(() => {
    const value = (j) =>
      sort.key === 'cost'
        ? costEntry(j, admin)?.cost.total
        : sort.key === 'time'
          ? visibleMinutes(j)
          : j[sort.key]
    return [...rows].sort((a, b) => {
      const x = value(a),
        y = value(b)
      if (x == null || y == null) return Number(x == null) - Number(y == null)
      return (typeof x === 'number' ? x - y : x.localeCompare(y, 'zh-CN')) * sort.dir
    })
  }, [rows, sort, admin])
  return (
    <div className="records-shell rounded-card bg-surface shadow-card">
      <div className="records-scroll">
        <table className="records-table" aria-label="任务明细">
          <thead>
            <tr>
              {[
                ['title', '任务'],
                ['createdAt', '提交日期'],
                ['status', '状态'],
                ['time', '打印时长'],
                ['cost', admin ? '成本' : '预估'],
              ].map(([key, label]) => (
                <HeaderCell
                  key={key}
                  className={'mt-col-' + key}
                  label={label}
                  sortKey={key}
                  sort={sort}
                  onSort={toggleSort}
                />
              ))}
            </tr>
          </thead>

          {visibleRows.slice(0, limit).map((j) => (
            <JobRow
              job={j}
              key={j.id}
              admin={admin}
              open={expanded === j.id}
              onClick={() => setExpanded(expanded === j.id ? null : j.id)}
              edit={(kind) => setEditing({ job: j, kind })}
            />
          ))}
        </table>
      </div>
    </div>
  )
}

function JobRow({ job: j, admin, open, onClick, edit }) {
  if (!admin && !j.own) return null
  const usage = open ? usageFor(j, admin) : null
  const record = costEntry(j, admin)
  const state = (
    <Badge
      dot
      tone={
        {
          queued: 'warning',
          failed: 'danger',
          completed: 'success',
          printing: 'info',
          held: 'warning',
          paused: 'warning',
        }[j.status]
      }
    >
      {queueLabels[j.status] || j.status}
    </Badge>
  )
  return (
    <Collapsible render={<tbody data-sound-silent="" />} open={open} onOpenChange={onClick}>
      <tr
        className={'records-row mt-job ' + (open ? 'is-selected' : '')}
        onClick={(e) => {
          if (!e.target.closest('button')) onClick()
        }}
      >
        <td className="records-cell records-company-cell">
          <CollapsibleTrigger
            render={
              <Button variant="ghost" className="h-auto w-full justify-start whitespace-normal sm:h-auto" />
            }
          >
            <ChevronDown size={15} />
            <span className="min-w-0">
              <b className="records-company-name block truncate" title={j.title}>
                {j.title}
              </b>
              <span className="mt-meta">
                <JobNumber id={j.id} short /> <span>{date(j.createdAt)}</span>
              </span>
              <span className="mt-mobile-state">{state}</span>
            </span>
          </CollapsibleTrigger>
        </td>
        <td className="records-cell mt-col-createdAt">{date(j.createdAt)}</td>
        <td className="records-cell mt-col-status">{state}</td>
        <td className="records-cell mt-col-time">
          {time(visibleMinutes(j))}
          <small>{beforeStart(j) || j.printMin == null ? '预计打印' : '净打印'}</small>
        </td>
        <td className="records-cell mt-col-cost">
          {money(record?.cost.total)}
          <small>
            {record
              ? (record === j.actual ? '实记' : '预估') + (record.cost.missing.length ? ' · 不全' : '')
              : admin && needsReview(j)
                ? '待补记'
                : admin && beforeStart(j)
                  ? '未填预估'
                  : ''}
          </small>
        </td>
      </tr>
      <tr>
        <td colSpan={5}>
          <CollapsiblePanel>
            <div className="mt-open">
              <JobNumber id={j.id} />
              <Descriptions
                column={2}
                bordered
                items={Object.entries({ durationMin: '预计打印', ...timeFields }).map(([k, label], i) => ({
                  key: k,
                  label,
                  children: time(j[k]),
                  span: i === 4 ? 2 : 1,
                }))}
              />
              {admin && <DiffTable job={j} />}
              <div className="mt-pair">
                {['estimate', 'actual'].map((kind) => (
                  <Expense key={kind} kind={kind} entry={j[kind]} admin={admin} edit={edit} />
                ))}
              </div>
              {admin && ['completed', 'failed'].includes(j.status) && (
                <div className="mt-flex mt-usage">
                  <p>
                    {usage
                      ? '只含任务编号、结果、用料、时间、电量、运杂费和赔付。导入账本后再确认扣料。'
                      : '填写实际耗材重量后可导出用料记录。'}
                  </p>
                  {usage && <ExportDialog usage={usage} />}
                </div>
              )}
            </div>
          </CollapsiblePanel>
        </td>
      </tr>
    </Collapsible>
  )
}
function Editor({ job, kind, rates, api, close, saved, studio }) {
  const titleRef = useRef(null)
  const isRate = kind === 'rates'
  const fields = isRate ? rateFields : inputs
  const current = isRate ? rates : job[kind]
  const [draft, setDraft] = useState(() =>
    studio ? { ...current, grams: studio.grams, machineMin: studio.durationMin } : current || {},
  )
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const numbers = Object.fromEntries(
    Object.keys(fields).map((k) => [k, draft[k] === '' || draft[k] == null ? null : Number(draft[k])]),
  )
  const activeRates = draft.reprice ? rates : current?.rates || rates
  const preview = !isRate && estimateCost(numbers, activeRates)
  const label = isRate ? '核算费率' : kind === 'estimate' ? '预估成本' : '实际成本'
  const measured = job?.[kind === 'estimate' ? 'durationMin' : 'printMin']
  async function submit(e) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    const body = { ...numbers, version: current?.version ?? 0 }
    if (isRate) body.shareEstimate = !!draft.shareEstimate
    else
      Object.assign(body, {
        kind,
        note: draft.note || '',
        reprice: !!draft.reprice,
        ratesVersion: activeRates.version,
      })
    try {
      const result = await api('/api/admin/metrics/' + (isRate ? 'rates' : encodeURIComponent(job.id)), {
        method: 'POST',
        body,
      })
      saved(result)
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close()
      }}
    >
      <DialogPopup
        initialFocus={titleRef}
        className="mt-editor max-w-xl"
        closeProps={{ 'aria-label': '关闭', disabled: busy }}
      >
        <Form onSubmit={submit} className="flex min-h-0 flex-col">
          <DialogHeader className="pr-12">
            <DialogTitle ref={titleRef} tabIndex={-1} className="outline-none">
              {label}
            </DialogTitle>
            {job && !isRate && <JobNumber id={job.id} />}
          </DialogHeader>
          <DialogPanel className="grid min-w-0 gap-4" scrollFade={false}>
            {job && <strong>{job.title}</strong>}
            {studio && (
              <Alert className="mt-studio" role="status">
                <AlertTitle>切片预估</AlertTitle>
                <AlertDescription>
                  <p>
                    已带入 Studio 预估 {grams(studio.grams)} 和 {time(studio.durationMin)}
                    。核对后保存，不会登记实际消耗。
                  </p>
                  {current && (
                    <p>
                      原预估 {grams(current.grams)} · {time(current.machineMin)}。关闭可保留原记录。
                    </p>
                  )}
                  {numbers.materialCost != null && <p>已有耗材总价覆盖按重量估算，请核对或留空重算。</p>}
                </AlertDescription>
              </Alert>
            )}
            <p>
              {isRate
                ? '新费率仅用于新记录。已有记录保留原费率，可逐条更新。'
                : '留空表示未知，填 0 表示没有这项开销。填写耗材总价可覆盖按重量计算的金额。'}
            </p>
            <div className="mt-fields">
              {Object.entries(fields).map(([k, name]) => (
                <Field key={k} name={k} className="min-w-0">
                  <FieldLabel>{name}</FieldLabel>
                  <Input
                    placeholder="未填"
                    min="0"
                    max={k === 'wasteG' ? (numbers.grams ?? 1000000) : 1000000}
                    type="number"
                    inputMode="decimal"
                    step="any"
                    value={draft[k] ?? ''}
                    onChange={(e) => setDraft({ ...draft, [k]: e.target.value })}
                  />
                  <FieldError />
                </Field>
              ))}
            </div>
            {isRate ? (
              <Field>
                <FieldLabel>
                  <Checkbox
                    checked={!!draft.shareEstimate}
                    onCheckedChange={(checked) => setDraft({ ...draft, shareEstimate: checked })}
                  />
                  允许成员查看本人任务的预估总价
                </FieldLabel>
              </Field>
            ) : (
              <>
                {measured != null && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-auto whitespace-normal py-2 sm:h-auto"
                    onClick={() => setDraft({ ...draft, machineMin: measured })}
                  >
                    用{kind === 'estimate' ? '预计时长' : '净打印时长'}填入机时 · {time(measured)}
                  </Button>
                )}
                <Field name="note">
                  <FieldLabel>机主备注</FieldLabel>
                  <Textarea
                    rows="2"
                    maxLength="500"
                    value={draft.note ?? ''}
                    onChange={(e) => setDraft({ ...draft, note: e.target.value })}
                  />
                </Field>
                {current && (
                  <Field>
                    <FieldLabel>
                      <Checkbox
                        checked={!!draft.reprice}
                        onCheckedChange={(checked) => setDraft({ ...draft, reprice: checked })}
                      />
                      用最新费率重新核算这条记录
                    </FieldLabel>
                  </Field>
                )}
                <p>
                  {Object.entries(rateFields)
                    .map(([k, name]) => name + ' ' + display(activeRates?.[k]))
                    .join('　')}
                </p>
                {preview.missing.length > 0 && hasMeasurement(numbers) && <p>{missing(preview)}未计入</p>}
              </>
            )}
          </DialogPanel>
          <DialogFooter className="flex-col sm:flex-col">
            {error && (
              <Alert variant="error" className="mt-error">
                <CircleAlert />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
            <div className="mt-flex">
              <strong aria-live="polite">
                {isRate
                  ? ''
                  : kind === 'actual' && !hasMeasurement(numbers)
                    ? ended(job)
                      ? '未填数值，保存后仍待补记'
                      : '未填数值，不计入实耗'
                    : preview.total == null
                      ? '尚无可计费项目'
                      : label + ' ' + money(preview.total) + (preview.missing.length ? ' · 有缺项' : '')}
              </strong>
              <Button type="submit" loading={busy}>
                保存{label}
              </Button>
            </div>
          </DialogFooter>
        </Form>
      </DialogPopup>
    </Dialog>
  )
}

// Lobe UI src/Empty/Empty.tsx
// Page variant uses the existing coss actions. First-use and empty-month paths are kept separate.
// A local what-if calculation. No placeholder rates, no persistent ledger edits.
function CostPreview({ rates }) {
  const [draft, setDraft] = useState({})
  const fields = [
    ['grams', '总耗材 · g'],
    ['materialPerKg', '耗材 · 元/kg'],
    ['machineMin', '计费机时 · 分钟'],
    ['machinePerHour', '设备 · 元/h'],
  ]
  const numbers = Object.fromEntries(
    fields.map(([key]) => {
      const raw = draft[key] ?? rates[key]
      return [key, raw == null || raw === '' ? null : Number(raw)]
    }),
  )
  const invalid = Object.values(numbers).some(
    (value) => value != null && (!Number.isFinite(value) || value < 0 || value > 1000000),
  )
  const cost = invalid ? {} : estimateCost(numbers, numbers)
  const partial = cost.total != null && (cost.machine == null || cost.material == null)
  return (
    <Card className="mt-preview">
      <CardPanel>
        <div className="mt-flex">
          <h2>打印成本试算</h2>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setDraft({})}
            disabled={!Object.keys(draft).length}
          >
            重置
          </Button>
        </div>
        <p className="mt-meta">可临时调整单价。试算不会修改费率或写入账本。</p>
        <div className="mt-preview-grid">
          <div className="mt-fields">
            {fields.map(([key, label]) => (
              <Field key={key} className="min-w-0">
                <FieldLabel>{label}</FieldLabel>
                <Input
                  type="number"
                  min="0"
                  max="1000000"
                  step="any"
                  inputMode="decimal"
                  placeholder="未填"
                  value={draft[key] ?? rates[key] ?? ''}
                  onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}
                />
              </Field>
            ))}
          </div>
          <div className="mt-trial" role="status" aria-atomic="true">
            <Statistic
              icon={ReceiptText}
              title={partial ? '已填部分小计' : '耗材与设备小计'}
              value={cost.total ?? null}
              formatter={money}
            />
            <div className="mt-flex">
              <span>耗材</span>
              {money(cost.material)}
            </div>
            <div className="mt-flex">
              <span>设备</span>
              {money(cost.machine)}
            </div>
            <p className="mt-meta">
              {invalid ? '请填写 0 到 1,000,000 之间的数值。' : '未含电费、人工和运杂费。'}
            </p>
          </div>
        </div>
      </CardPanel>
    </Card>
  )
}

function EmptyReport({ history, period, onShowAll, navigate, allowUpload }) {
  const Icon = history ? CalendarDays : ChartNoAxesColumn
  const title = history
    ? period === month(Date.now())
      ? '本月暂无记录'
      : '这个月暂无记录'
    : '还没有打印记录'
  const description = history
    ? '已提交的任务保留在其他月份。'
    : allowUpload
      ? '上传模型并提交任务后，这里会按月显示已等待时间和打印时长。'
      : '当前机型仅供展示。可以先通过对话准备模型。'
  const actionNode = history ? (
    <Button variant="outline" onClick={onShowAll}>
      查看全部月份
      <ArrowRight />
    </Button>
  ) : (
    navigate && (
      <>
        {allowUpload && (
          <Button onClick={() => navigate('submit')}>
            <Upload />
            上传模型
          </Button>
        )}
        <Button variant={allowUpload ? 'outline' : 'default'} onClick={() => navigate('chat')}>
          <MessageSquare />
          对话建模
        </Button>
      </>
    )
  )
  return (
    <Card>
      <Empty
        className="mt-blank"
        type="page"
        icon={Icon}
        iconColor="var(--muted)"
        title={title}
        titleProps={{ as: 'h2' }}
        description={description}
        descriptionProps={{ as: 'p', color: 'var(--muted)' }}
        action={actionNode}
        actionProps={{ className: 'mt-blank-actions' }}
      />
    </Card>
  )
}

export default function Metrics(props) {
  return <Report key={props.user.id + '-' + props.user.role} {...props} />
}

function Report({ api, user, notify, initial, setInitial, navigate, data }) {
  const [report, setReport] = useState(null)
  const [period, setPeriod] = useState(month(Date.now()))
  const [expanded, setExpanded] = useState(null)
  const [editing, setEditing] = useState(null)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const [limit, setLimit] = useState(30)
  const [query, setQuery] = useState('')
  const searchInput = useRef(null)
  const [filter, setFilter] = useState('all')
  const target = useRef(initial?.metricJobId)
  const fromStudio = useRef(initial?.studioEstimate)
  const targetRef = useRef(null)
  const reload = () => {
    setError('')
    setReport(null)
    setRevision((x) => x + 1)
  }
  useEffect(() => {
    const controller = new AbortController()
    api('/api/metrics', { signal: controller.signal })
      .then((result) => {
        if (controller.signal.aborted) return
        const admin = result.admin && user.role === 'admin'
        const jobs = result.jobs
          .filter((j) => admin || j.own)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        if (target.current) {
          const job = jobs.find((j) => j.id === target.current)
          if (job) {
            const selected = month(job.createdAt)
            setPeriod(selected)
            setFilter('all')
            setLimit(Math.max(30, jobs.filter((j) => month(j.createdAt) === selected).indexOf(job) + 1))
            setExpanded(job.id)
            const studio = fromStudio.current
            if (
              admin &&
              studio &&
              studio.jobId === job.id &&
              Number.isFinite(studio.grams) &&
              studio.grams > 0 &&
              Number.isFinite(studio.durationMin) &&
              studio.durationMin > 0 &&
              job.durationMin === studio.durationMin
            ) {
              setEditing({ job, kind: 'estimate', studio })
            } else {
              if (admin && studio) notify('切片时长与最新任务不符，请重新核对。', 'error')
              targetRef.current = true
            }
          } else notify('该任务没有可查看的记录。', 'error')
        }
        setReport({ admin, jobs, rates: result.rates })
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message)
      })
    return () => controller.abort()
  }, [api, user.id, user.role, revision, target])
  useEffect(() => {
    if (!report || !target.current) return
    target.current = null
    if (targetRef.current) {
      const el = document.querySelector('.mt-job button[aria-expanded="true"]')
      el?.focus({ preventScroll: true })
      el?.scrollIntoView({ block: 'center' })
      targetRef.current = false
    }
    setInitial((prev) => ({ ...prev, metricJobId: undefined, studioEstimate: undefined }))
  }, [report, target, setInitial])
  if (!report)
    return error ? (
      <Alert variant="error" className="mt-failure">
        <CircleAlert />
        <AlertTitle>未能读取打印统计</AlertTitle>
        <AlertDescription>{error}</AlertDescription>
        <AlertAction>
          <Button variant="outline" onClick={reload}>
            <RefreshCw />
            重新加载
          </Button>
        </AlertAction>
      </Alert>
    ) : (
      <div className="bui-theme flex items-center gap-3 py-8">
        <LoadingState label="正在读取统计" variant="Drive" />
      </div>
    )
  const { admin, jobs, rates } = report
  const periods = Array.from(new Set([period, month(Date.now()), ...jobs.map((j) => month(j.createdAt))]))
    .filter((k) => k !== 'all')
    .sort()
    .reverse()
  const rows = jobs.filter((j) => period === 'all' || month(j.createdAt) === period)
  const search = query.trim().toLowerCase()
  const matched = search
    ? rows.filter((j) =>
        [j.title, '#' + j.id, date(j.createdAt)].some((v) => v?.toLowerCase().includes(search)),
      )
    : rows
  const filtered = matched.filter(
    (j) => filter === 'all' || (filter === 'missing' ? needsReview(j) : j.status === filter),
  )
  const reset = () => {
    setFilter('all')
    setQuery('')
    setLimit(30)
  }
  return (
    <div className="mt-page bui-theme">
      <Collapsible>
        <div className="page-heading">
          <div>
            <h1>{admin ? '打印统计' : '我的打印统计'}</h1>
          </div>
          <div className="row">
            <Button variant="ghost" size="icon" aria-label="刷新统计" title="刷新统计" onClick={reload}>
              <RefreshCw />
            </Button>
            {admin && jobs.length > 0 && rates && (
              <CollapsibleTrigger render={<Button variant="outline" />}>
                <Calculator aria-hidden />
                试算
                <ChevronDown aria-hidden className="[[aria-expanded=true]_&]:rotate-180" />
              </CollapsibleTrigger>
            )}
            {admin && (
              <Button variant="outline" onClick={() => setEditing({ kind: 'rates' })}>
                <SlidersHorizontal />
                费率
              </Button>
            )}
          </div>
        </div>
        {admin && jobs.length > 0 && rates && (
          <CollapsiblePanel className="motion-reduce:transition-none">
            <div className="pb-4">
              <CostPreview rates={rates} />
            </div>
          </CollapsiblePanel>
        )}
      </Collapsible>
      <div className="stack">
        {jobs.length > 0 && (
          <div className="mt-flex mt-period">
            <div>
              <h2>{period === 'all' ? '全部月份' : '月度概览'}</h2>
              <p>按提交月份汇总（北京时间），缺失值不计入合计。</p>
            </div>
            <div className="mt-range-actions">
              <Select
                items={Object.fromEntries(
                  ['all', ...periods].map((k) => [
                    k,
                    k === 'all' ? '全部月份' : k.replace('-', ' 年 ') + ' 月',
                  ]),
                )}
                value={period}
                onValueChange={(next) => {
                  if (next) {
                    setPeriod(next)
                    reset()
                    setExpanded(null)
                  }
                }}
              >
                <SelectTrigger
                  className="w-auto min-w-0"
                  aria-label="统计月份"
                  aria-describedby="metrics-period-label"
                >
                  <CalendarDays />
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  <SelectItem value="all">全部月份</SelectItem>
                  {periods.map((k) => (
                    <SelectItem key={k} value={k}>
                      {k.replace('-', ' 年 ')} 月
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
              <span className="sr-only" id="metrics-period-label">
                {period === 'all' ? '已选全部月份' : '已选' + period.replace('-', ' 年 ') + ' 月'}
              </span>
              <ExportDialog rows={rows} filtered={filtered} admin={admin} period={period} />
            </div>
          </div>
        )}
        {rows.length ? (
          <>
            <Overview rows={rows} admin={admin} navigate={navigate} setInitial={setInitial} />
            <div className="mt-flex mt-record-heading">
              <div>
                <h2>
                  任务明细 <ValuePill>{filtered.length}</ValuePill>
                </h2>
                <p role="status" id="metrics-range-hint">
                  {search || filter !== 'all'
                    ? filtered.length > 0 && filtered.length < rows.length
                      ? '筛选只影响明细。导出时可选全部 ' +
                        rows.length +
                        ' 项或筛选的 ' +
                        filtered.length +
                        ' 项。'
                      : !filtered.length
                        ? '没有匹配项。导出仍包含本期全部 ' + rows.length + ' 项。'
                        : '筛选结果覆盖本期全部任务。'
                    : '搜索仅筛选明细，导出时可选范围。'}
                </p>
              </div>
              <InputGroup className="mt-search">
                <InputGroupAddon>
                  <Search aria-hidden="true" />
                </InputGroupAddon>
                <InputGroupInput
                  ref={searchInput}
                  aria-describedby="metrics-range-hint"
                  type="search"
                  placeholder="搜索标题、编号或日期"
                  aria-label="搜索标题、编号或日期"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value)
                    setLimit(30)
                  }}
                />
                {query && (
                  <InputGroupAddon align="inline-end">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="清空搜索"
                      onClick={() => {
                        setQuery('')
                        setLimit(30)
                        searchInput.current?.focus()
                      }}
                    >
                      <X />
                    </Button>
                  </InputGroupAddon>
                )}
              </InputGroup>
            </div>
            <FilterTable
              rows={matched}
              admin={admin}
              filter={filter}
              setFilter={(next) => {
                setFilter(next)
                setLimit(30)
              }}
            />
            {filtered.length ? (
              <RecordsTable
                rows={filtered}
                admin={admin}
                limit={limit}
                expanded={expanded}
                setExpanded={setExpanded}
                setEditing={setEditing}
              />
            ) : (
              <EmptyState
                icon={<SearchX />}
                title="没有符合条件的任务"
                action={
                  <Button variant="outline" onClick={reset}>
                    重置筛选
                  </Button>
                }
              />
            )}
            {filtered.length > limit && (
              <Button variant="outline" onClick={() => setLimit(limit + 30)}>
                加载更多
              </Button>
            )}
          </>
        ) : (
          <>
            <EmptyReport
              history={jobs.length > 0}
              period={period}
              navigate={navigate}
              allowUpload={data?.catalog?.active?.support !== 'display'}
              onShowAll={() => {
                setPeriod('all')
                reset()
                setExpanded(null)
              }}
            />
            {admin && !jobs.length && rates && <CostPreview rates={rates} />}
          </>
        )}
      </div>
      {editing && admin && (
        <Editor
          {...editing}
          rates={rates}
          api={api}
          close={() => setEditing(null)}
          saved={({ job, rates }) => {
            setEditing(null)
            notify('已保存')
            setReport((current) =>
              rates
                ? { ...current, rates }
                : {
                    ...current,
                    jobs: current.jobs.map((j) => (j.id === job.id ? job : j)),
                  },
            )
          }}
        />
      )}
    </div>
  )
}
