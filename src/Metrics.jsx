import { useState, useEffect, useRef } from 'react'
import {
  Activity,
  ChevronDown,
  Clock3,
  Download,
  Layers3,
  RefreshCw,
  SlidersHorizontal,
  ReceiptText,
  Timer,
  X,
} from 'lucide-react'
import { Button, Input, Spinner } from './ui/coss'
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
function usageFor(job, admin) {
  const { id, status, actual } = job
  if (
    !admin ||
    !['completed', 'failed'].includes(status) ||
    !Number.isFinite(actual?.grams) ||
    Math.round(actual.grams * 100) <= 0
  )
    return null
  const fields = [
    'grams',
    'wasteG',
    'machineMin',
    'laborMin',
    'energyKwh',
    'shipping',
    'other',
    'compensation',
  ]
  return {
    schema: 'printroom.usage.v1',
    id,
    status,
    actual: Object.fromEntries(fields.map((k) => [k, Number.isFinite(actual[k]) ? actual[k] : null])),
  }
}
function downloadUsage(record) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify(record, null, 2)], { type: 'application/json' }))
  a.download = 'printroom-usage-' + record.id + '.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
function Breakdown({ title, items, format }) {
  const max = Math.max(0, ...items.map(([, n]) => n || 0))
  return (
    <div className="mt-break">
      <h3>{title}</h3>
      {items.map(([label, value]) => (
        <div key={label}>
          <span>{label}</span>
          <div aria-hidden="true">
            <i style={{ width: (max && value ? (value / max) * 100 : 0) + '%' }} />
          </div>
          <b>{format(value)}</b>
        </div>
      ))}
    </div>
  )
}

function Comparison({ rows, failed }) {
  const priced = rows.filter(
    (j) => j.actual?.cost.missing.length === 0 && j.estimate?.cost.missing.length === 0,
  )
  const timed = rows.filter((j) => j.status === 'completed' && j.printMin != null && j.durationMin != null)
  const costDelta = sum(priced, (j) => j.actual.cost.total - j.estimate.cost.total)
  const timeDelta = sum(timed, (j) => j.printMin - j.durationMin)
  return (
    <details className="mt-compare">
      <summary>失败损耗与预估偏差</summary>
      <dl>
        <div>
          <dt>失败任务已记成本</dt>
          <dd>{money(sum(failed, (j) => j.actual?.cost.total))}</dd>
        </div>
        <div>
          <dt>失败任务净打印</dt>
          <dd>{time(sum(failed, (j) => j.printMin))}</dd>
        </div>
        <div>
          <dt>成本偏差 · {priced.length} 项</dt>
          <dd>
            {costDelta == null
              ? '—'
              : Math.abs(costDelta) < 0.005
                ? '持平'
                : (costDelta > 0 ? '超出 ' : '节省 ') + money(Math.abs(costDelta))}
          </dd>
        </div>
        <div>
          <dt>时长偏差 · {timed.length} 项</dt>
          <dd>
            {timeDelta == null
              ? '—'
              : Math.abs(timeDelta) < 0.005
                ? '持平'
                : (timeDelta > 0 ? '多用 ' : '少用 ') + time(Math.abs(timeDelta))}
          </dd>
        </div>
      </dl>
      <p>
        成本只比较预估与实际费用都完整的任务。时长只比较有预估和净打印记录的已完成任务。失败损耗已包含在总计内。
      </p>
    </details>
  )
}

function Overview({ rows, admin }) {
  const records = rows.filter((j) => hasMeasurement(j.actual))
  const failed = rows.filter((j) => j.status === 'failed')
  const counted = records.filter((j) => j.actual.cost.total != null)
  const actual = (key) => sum(records, (j) => j.actual[key])
  const total = sum(records, (j) => j.actual.cost.total)
  const tiles = [
    [
      Layers3,
      '任务数',
      rows.length,
      '完成 ' + rows.filter((j) => j.status === 'completed').length + ' · 失败 ' + failed.length,
    ],
    [Timer, '净打印', time(sum(rows, (j) => j.printMin)), '暂停 ' + time(sum(rows, (j) => j.pauseMin))],
    ...(admin
      ? [
          [
            Activity,
            '实耗',
            grams(actual('grams')),
            '废料 ' +
              grams(actual('wasteG')) +
              ' · 失败任务用料 ' +
              grams(sum(failed, (j) => j.actual?.grams)),
          ],
          [
            ReceiptText,
            '已记成本',
            money(total),
            '支出 ' + money(sum(records, (j) => j.actual.cost.cash)) + ' · 人工 ' + time(actual('laborMin')),
          ],
        ]
      : [
          [Clock3, '等待', time(sum(rows, (j) => j.waitMin)), '含开打前的暂缓时间'],
          [Activity, '待清盘', time(sum(rows, (j) => j.clearMin)), '打印结束至清盘'],
        ]),
  ]
  return (
    <section aria-label="统计概览" className="panel mt-overview">
      <div className="mt-tiles">
        {tiles.map(([Icon, label, value, note]) => (
          <div key={label}>
            <span className="row">
              <Icon size={16} />
              {label}
            </span>
            <strong>{value}</strong>
            <small>{note}</small>
          </div>
        ))}
      </div>
      {admin && (
        <>
          <div className="mt-charts">
            <Breakdown
              title="时间分布"
              items={[
                ...Object.entries(timeFields).map(([k, label]) => [label, sum(rows, (j) => j[k])]),
                ['人工', actual('laborMin')],
              ]}
              format={time}
            />
            <Breakdown
              title="成本构成"
              items={Object.entries(fees).map(([k, label]) => [
                label,
                sum(records, (j) => feeValue(j.actual, k)),
              ])}
              format={money}
            />
          </div>
          <Comparison rows={rows} failed={failed} />
          <p className="mt-foot">
            已补记用量或成本 {records.length} / {rows.length} 项，
            {counted.length} 项有金额，
            {counted.filter((j) => j.actual.cost.missing.length).length}{' '}
            项费用不全。已记成本含人工和设备，预估费用单列。用电{' '}
            {actual('energyKwh') == null ? '—' : display(actual('energyKwh')) + ' kWh'}。
          </p>
        </>
      )}
    </section>
  )
}

function Expense({ entry, kind, edit, admin }) {
  const label = kind === 'estimate' ? '预估' : '实际'
  if (!admin && (kind !== 'estimate' || !entry)) return null
  return (
    <div className="mt-expense">
      <div className="mt-flex">
        <b>
          {label}成本　{money(entry?.cost?.total)}
        </b>
        {admin && (
          <Button className="btn sm" onClick={() => edit(kind)}>
            {entry ? '修改' : '记录'}
            {label}
          </Button>
        )}
      </div>
      {entry && (
        <>
          {admin && (
            <>
              <p>
                用料 {grams(entry.grams)} · 废料 {grams(entry.wasteG)} · 人工 {time(entry.laborMin)} ·
                计费机时 {time(entry.machineMin)}
              </p>
              <dl>
                {Object.entries(fees)
                  .filter(([k]) => feeValue(entry, k) != null)
                  .map(([k, label]) => (
                    <div key={k}>
                      <dt>{label}</dt>
                      <dd>{money(feeValue(entry, k))}</dd>
                    </div>
                  ))}
              </dl>
              {entry.note && <p>{entry.note}</p>}
            </>
          )}
          {entry.cost?.missing?.length > 0 && (
            <p>{admin ? missing(entry.cost) + '未计入' : '部分费用未计入'}</p>
          )}
        </>
      )}
    </div>
  )
}

function JobNumber({ id, short = false }) {
  return short ? (
    <code className="mt-ticket" title={id}>
      #{id.slice(0, 8)}
    </code>
  ) : (
    <p className="mt-ticket-full">
      任务编号 <code>{id}</code>
    </p>
  )
}

// Beautiful UI DiffTable · MIT https://www.beautifului.dev/r/diff-table.json
// See ui/LICENSE.beautiful-ui. Filter real measurements instead of accepting demo mutations.
function IncludedMark({ included }) {
  return (
    <span
      aria-hidden
      className={`flex size-4.5 shrink-0 items-center justify-center rounded-[5px] transition-[background-color,color,transform,translate,scale] duration-150 ${
        included ? 'mt-mark-on' : 'mt-mark'
      }`}
      style={{ transform: included ? 'scale(1)' : 'scale(0.92)' }}
    >
      {included ? (
        <svg
          width="11"
          height="11"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M20 6L9 17l-5-5" />
        </svg>
      ) : null}
    </span>
  )
}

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
    <div className="mt-diff relative overflow-hidden">
      <div className="mt-flex">
        <b>预估与实际</b>
        <button
          type="button"
          className="inline-flex items-center gap-1.5"
          aria-pressed={changesOnly}
          onClick={() => setChangesOnly((value) => !value)}
        >
          <IncludedMark included={changesOnly} />
          只看变化
        </button>
      </div>
      <table className="w-full table-fixed border-collapse text-left">
        <thead>
          <tr>
            {['项目', '预估', '实际', '差额'].map((h) => (
              <th key={h} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows
            .filter((row) => !changesOnly || row.delta !== 0)
            .map((row) => {
              const out = row.delta > 0
              return (
                <tr
                  key={row.key}
                  data-tone={out ? 'over' : row.delta < 0 ? 'under' : 'same'}
                  className="transition-colors duration-150"
                >
                  <th scope="row">{row.label}</th>
                  <td>{row.before}</td>
                  <td>{row.after}</td>
                  <td>{row.formatted}</td>
                </tr>
              )
            })}
        </tbody>
      </table>
      <div className="mt-footnote" role="status">
        {increases + decreases ? increases + ' 项增加 · ' + decreases + ' 项减少' : '全部持平'} ·
        只比较两侧都有数据的项目。总成本须两侧费用完整。
      </div>
    </div>
  )
}

function JobRow({ job: j, admin, open, onClick, edit }) {
  if (!admin && !j.own) return null
  const usage = open ? usageFor(j, admin) : null
  const record = admin && j.actual?.cost?.total != null ? j.actual : j.estimate
  return (
    <article className="mt-job">
      <button type="button" aria-expanded={open} onClick={onClick}>
        <span>
          <b>{j.title}</b>
          <small>
            <JobNumber id={j.id} short /> · {date(j.createdAt)} · {status[j.status] || j.status}
          </small>
        </span>
        <span>
          <small>{j.printMin == null ? '预计打印' : '净打印'}</small>
          {time(j.printMin ?? j.durationMin)}
        </span>
        {(admin || record) && (
          <span>
            <small>
              {record && record === j.actual ? '实记' : '预估'}
              {record?.cost.missing.length ? ' · 不全' : ''}
            </small>
            {money(record?.cost.total)}
          </span>
        )}
        <ChevronDown size={16} />
      </button>
      {open && (
        <div className="mt-open">
          <JobNumber id={j.id} />
          <dl>
            {Object.entries({ durationMin: '预计打印', ...timeFields }).map(([k, label]) => (
              <div key={k}>
                <dt>{label}</dt>
                <dd>{time(j[k])}</dd>
              </div>
            ))}
          </dl>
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
              {usage && (
                <Button className="btn sm" onClick={() => downloadUsage(usage)}>
                  <Download />
                  导出用料 JSON
                </Button>
              )}
            </div>
          )}
        </div>
      )}
    </article>
  )
}
function Editor({ job, kind, rates, api, close, saved, studio }) {
  const dialog = useRef()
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
  useEffect(() => {
    const el = dialog.current
    el.showModal()
    return () => el.close()
  }, [])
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
    <dialog
      ref={dialog}
      className="mt-editor"
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) close()
      }}
    >
      <form onSubmit={submit}>
        <div className="mt-flex">
          <div>
            <h2>{label}</h2>
            {job && !isRate && <JobNumber id={job.id} />}
          </div>
          <Button className="icon-btn" aria-label="关闭" disabled={busy} onClick={close}>
            <X />
          </Button>
        </div>
        <div className="mt-body stack">
          {job && <strong>{job.title}</strong>}
          {studio && (
            <div className="mt-studio">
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
            </div>
          )}
          <p>
            {isRate
              ? '新费率仅用于新记录。已有记录保留原费率，可逐条更新。'
              : '留空表示未知，填 0 表示没有这项开销。填写耗材总价可覆盖按重量计算的金额。'}
          </p>
          <div className="mt-fields">
            {Object.entries(fields).map(([k, name]) => (
              <label className="field" key={k}>
                {name}
                <Input
                  nativeInput
                  min="0"
                  max={k === 'wasteG' ? (numbers.grams ?? 1000000) : 1000000}
                  type="number"
                  inputMode="decimal"
                  step="any"
                  value={draft[k] ?? ''}
                  onChange={(e) => setDraft({ ...draft, [k]: e.target.value })}
                />
              </label>
            ))}
          </div>
          {isRate ? (
            <label>
              <input
                type="checkbox"
                checked={!!draft.shareEstimate}
                onChange={(e) => setDraft({ ...draft, shareEstimate: e.target.checked })}
              />{' '}
              允许成员查看本人任务的预估总价
            </label>
          ) : (
            <>
              {measured != null && (
                <Button className="btn sm" onClick={() => setDraft({ ...draft, machineMin: measured })}>
                  用{kind === 'estimate' ? '预计时长' : '净打印时长'}填入机时 · {time(measured)}
                </Button>
              )}
              <label className="field">
                机主备注
                <textarea
                  rows="2"
                  maxLength="500"
                  value={draft.note ?? ''}
                  onChange={(e) => setDraft({ ...draft, note: e.target.value })}
                />
              </label>
              {current && (
                <label>
                  <input
                    type="checkbox"
                    checked={!!draft.reprice}
                    onChange={(e) => setDraft({ ...draft, reprice: e.target.checked })}
                  />{' '}
                  用最新费率重新核算这条记录
                </label>
              )}
              <p>
                {Object.entries(rateFields)
                  .map(([k, name]) => name + ' ' + display(activeRates?.[k]))
                  .join('　')}
              </p>
              {preview.missing.length > 0 && <p>{missing(preview)}未计入</p>}
            </>
          )}
        </div>
        <div>
          {error && (
            <p className="mt-error" role="alert">
              {error}
            </p>
          )}
          <div className="mt-flex">
            <strong aria-live="polite">
              {isRate
                ? ''
                : kind === 'actual' && !hasMeasurement(numbers)
                  ? '未填数值，保存后仍待补记'
                  : label + ' ' + money(preview.total) + (preview.missing.length ? ' · 有缺项' : '')}
            </strong>
            <Button className="btn primary" type="submit" loading={busy}>
              保存{label}
            </Button>
          </div>
        </div>
      </form>
    </dialog>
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
    return (
      <div className="row" role="status">
        {error ? (
          <>
            {error}
            <Button className="btn" onClick={reload}>
              重试
            </Button>
          </>
        ) : (
          <>
            <Spinner />
            正在读取统计
          </>
        )}
      </div>
    )
  const { admin, jobs, rates } = report
  const periods = Array.from(new Set([period, month(Date.now()), ...jobs.map((j) => month(j.createdAt))]))
    .filter((k) => k !== 'all')
    .sort()
    .reverse()
  const rows = jobs.filter((j) => period === 'all' || month(j.createdAt) === period)
  const search = query.trim().toLowerCase()
  const filtered = rows.filter(
    (j) =>
      (filter === 'all' || (filter === 'missing' ? !hasMeasurement(j.actual) : j.status === filter)) &&
      (!search || [j.title, '#' + j.id, date(j.createdAt)].some((v) => v?.toLowerCase().includes(search))),
  )
  const reset = () => {
    setFilter('all')
    setQuery('')
    setLimit(30)
  }
  return (
    <div className="mt-page">
      <div className="page-heading">
        <div>
          <h1>{admin ? '打印统计' : '我的打印统计'}</h1>
          <p>按北京时区的提交月份汇总。空缺值不计入合计。</p>
        </div>
        <div className="row">
          <Button className="icon-btn" aria-label="刷新统计" title="刷新统计" onClick={reload}>
            <RefreshCw />
          </Button>
          {admin && (
            <Button className="btn" onClick={() => setEditing({ kind: 'rates' })}>
              <SlidersHorizontal />
              费率
            </Button>
          )}
          <Button className="btn" disabled={!rows.length} onClick={() => download(rows, admin, period)}>
            <Download />
            导出{period === 'all' ? '全部' : '当月'} CSV
          </Button>
        </div>
      </div>
      <div className="stack">
        <div className="mt-flex">
          <h2>概览</h2>
          <select
            aria-label="统计月份"
            value={period}
            onChange={(e) => {
              setPeriod(e.target.value)
              reset()
              setExpanded(null)
            }}
          >
            <option value="all">全部月份</option>
            {periods.map((k) => (
              <option key={k} value={k}>
                {k.replace('-', ' 年 ')} 月
              </option>
            ))}
          </select>
        </div>
        {rows.length ? (
          <>
            <Overview rows={rows} admin={admin} />
            <div className="mt-flex">
              <h2>
                任务明细 <small>{filtered.length}</small>
              </h2>
              <div className="mt-search">
                <Input
                  type="search"
                  placeholder="搜索标题、编号或日期"
                  aria-label="搜索标题、编号或日期"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value)
                    setLimit(30)
                  }}
                />
                <select
                  aria-label="筛选任务"
                  value={filter}
                  onChange={(e) => {
                    setFilter(e.target.value)
                    setLimit(30)
                  }}
                >
                  <option value="all">全部任务</option>
                  {admin && <option value="missing">待补记</option>}
                  <option value="failed">失败任务</option>
                  <option value="completed">已完成</option>
                  {Object.entries(status)
                    .filter(([id]) => !['failed', 'completed'].includes(id))
                    .map(([id, name]) => (
                      <option value={id} key={id}>
                        {name}
                      </option>
                    ))}
                </select>
              </div>
            </div>
            <div className="panel">
              {filtered.slice(0, limit).map((j) => (
                <JobRow
                  job={j}
                  key={j.id}
                  admin={admin}
                  open={expanded === j.id}
                  onClick={() => setExpanded(expanded === j.id ? null : j.id)}
                  edit={(kind) => setEditing({ job: j, kind })}
                />
              ))}
              {!filtered.length && (
                <div className="mt-empty">
                  没有符合条件的任务。
                  <Button className="btn sm" onClick={reset}>
                    重置筛选
                  </Button>
                </div>
              )}
            </div>
            {filtered.length > limit && (
              <Button className="btn" onClick={() => setLimit(limit + 30)}>
                加载更多
              </Button>
            )}
          </>
        ) : (
          <div className="panel mt-empty">
            <ReceiptText size={30} />
            <h3>这段时间还没有任务</h3>
            <p>{jobs.length ? '可切换月份查看其他记录。' : '提交任务后，这里会按月汇总等待和打印时间。'}</p>
            {!jobs.length && navigate && (
              <div className="row">
                {data?.catalog?.active?.support !== 'display' && (
                  <Button className="btn primary" onClick={() => navigate('submit')}>
                    上传模型
                  </Button>
                )}
                <Button className="btn" onClick={() => navigate('chat')}>
                  对话建模
                </Button>
              </div>
            )}
            {jobs.length > 0 && (
              <Button className="btn sm" onClick={() => setPeriod('all')}>
                查看全部月份
              </Button>
            )}
          </div>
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
