import { useEffect, useState } from 'react'
import { ReceiptText, RefreshCw, TriangleAlert, Info } from 'lucide-react'
import { Alert, AlertDescription } from './upstream/coss/ui/alert'
import { Spinner } from './upstream/coss/ui/spinner'
import { Button } from './upstream/coss/ui/button'
import { Label } from './upstream/coss/ui/label'
import { Checkbox } from './upstream/coss/ui/checkbox'
import { ValuePill } from './upstream/beautiful/raw/components/atoms/ValuePill'
import './StudioReceipt.css'

export default function StudioReceipt(props) {
  return <Receipt key={props.job.handoffId} {...props} />
}

// Beautiful UI DiffTable (MIT). Keep the table and diff styling, never fake selections.
// Only time can be applied. A comparison of the remaining inputs is informational.
function DiffTable({ job, entry }) {
  const rows = [
    ['预计用时', job.durationMin, entry.durationMin, '分钟'],
    ['层高', job.settings?.layerHeight, entry.layerHeight, 'mm'],
    ['喷嘴', job.settings?.nozzle, entry.nozzle, 'mm'],
  ]
  const format = (v, unit) => (v == null ? '—' : v + ' ' + unit)
  return (
    <table aria-label="预切参数对照" className="w-full table-fixed border-collapse text-left">
      <colgroup>
        <col className="w-[34%]" />
        <col className="w-[30%]" />
        <col className="w-[36%]" />
      </colgroup>
      <thead>
        <tr className="border-b border-line">
          {['核对项', '当前任务', '预切回执'].map((h) => (
            <th scope="col" key={h} className="primitive-table-cell text-[12px] font-medium text-ink-3">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map(([label, before, after, unit]) => {
          const changed = before != null && after != null && Number(before) !== Number(after)
          return (
            <tr
              key={label}
              className="border-b border-line transition-[background-color,filter,opacity] duration-150 last:border-0"
            >
              <th scope="row">{label}</th>
              <td>{format(before, unit)}</td>
              <td>
                {changed ? (
                  <ValuePill tone={label === '预计用时' ? 'neutral' : 'orange'}>
                    <span className="sr-only">与任务不同，</span>
                    {format(after, unit)}
                  </ValuePill>
                ) : (
                  format(after, unit)
                )}
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
// Beautiful UI raw/components/primitives/ApprovalExpired.tsx, MIT (upstream/beautiful/LICENSE).
// Use only the lapsed strip + recovery action. No countdown or simulated approval.
function ApprovalExpired({ busy, retry }) {
  const strip = {
    tone: 'bg-orange-tint text-ink',
    label: '回执已变化',
    text: '请刷新队列，重新核对模型和交接编号。',
  }
  return (
    <div className="p-approval-expired-in flex flex-col" role="alert">
      <div
        className={`mx-4 -mb-2 rounded-t-control px-3 pt-[5px] pb-[13px] text-[12px] shadow-hairline transition-colors duration-200 ${strip.tone}`}
      >
        <p className="flex min-w-0 items-baseline gap-1.5">
          <span className="shrink-0 font-medium">{strip.label}</span>
          <span className="opacity-50" aria-hidden>
            ·
          </span>
          <span>{strip.text}</span>
        </p>
      </div>
      <div className="relative flex min-h-[47px] flex-wrap items-center justify-between gap-2 rounded-control bg-surface p-2.5 shadow-card">
        <span className="min-w-0 text-[12px] text-ink-2">旧回执不能继续采用</span>
        <Button size="sm" variant="outline" loading={busy} onClick={retry}>
          <RefreshCw />
          刷新队列和回执
        </Button>
      </div>
    </div>
  )
}
const isStale = (error) => error?.status === 409
function validateReceipt(receipt, job, previous) {
  if (!receipt?.handoffId || !receipt.version) throw new Error('回执信息不完整。')
  if (receipt.handoffId !== job.handoffId || (previous && receipt.version !== previous.version))
    throw Object.assign(new Error('交接单或回执版本已变化。'), { status: 409 })
  if (previous && !receipt.acceptedAt) throw new Error('尚未确认是否采用成功。')
  return receipt
}
function Receipt({ job, api, refresh, notify, onEstimate }) {
  const [entry, setEntry] = useState(null)
  const [problem, setProblem] = useState(null)
  const [busy, setBusy] = useState(true)
  const [checked, setChecked] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const path = '/api/admin/studio/' + encodeURIComponent(job.id)
  useEffect(() => {
    const ctrl = new AbortController()
    setBusy(true)
    setChecked(false)
    setEntry(null)
    setProblem(null)
    api(path, { signal: ctrl.signal })
      .then(({ receipt }) => {
        if (ctrl.signal.aborted) return
        setEntry(receipt ? validateReceipt(receipt, job) : null)
      })
      .catch((e) => {
        if (!ctrl.signal.aborted) setProblem(e)
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setBusy(false)
      })
    return () => ctrl.abort()
  }, [api, attempt, path, job.handoffId])
  async function retry() {
    if (busy) return
    setBusy(true)
    try {
      if (isStale(problem)) await refresh()
      setAttempt((n) => n + 1)
    } catch (e) {
      setBusy(false)
      notify(e.message || '队列未能刷新，请稍后重试。', 'error')
    }
  }
  async function adopt() {
    if (!checked || busy || !entry || entry.acceptedAt) return
    setBusy(true)
    try {
      const { receipt } = await api(path, {
        method: 'POST',
        body: { handoffId: job.handoffId, version: entry.version, confirmed: true },
      })
      setEntry(validateReceipt(receipt, job, entry))
      notify('已更新预计时长，未发送打印')
      try {
        await refresh()
      } catch {
        notify('已保存，请刷新队列查看新时长', 'error')
      }
    } catch (e) {
      setProblem(e)
      setEntry(null)
    } finally {
      setBusy(false)
    }
  }
  return (
    <ReceiptView
      job={job}
      entry={entry}
      busy={busy}
      checked={checked}
      setChecked={setChecked}
      problem={problem}
      retry={retry}
      adopt={adopt}
      onEstimate={onEstimate}
    />
  )
}

// Lobe UI src/ReceiptCard/ReceiptCard.tsx · MIT, adapted upstream from CopilotKit. Measure print work, never a charge.
function ReceiptCard({ merchant, orderId, date, status, tone, action, children, rows, total, footer }) {
  const meta = [orderId ? '交接单 #' + orderId.slice(0, 8) : null, date].filter(Boolean).join(' · ')
  return (
    <section className="studio-receipt bui-theme" aria-label="Bambu Studio 预切回执" data-status={tone}>
      <div className="studio-header">
        <div className="studio-main">
          <span className="studio-icon">
            <ReceiptText aria-hidden size={18} />
          </span>
          <div className="studio-header-text">
            <div className="studio-title">
              <strong>{merchant}</strong>
              {status && <ValuePill tone={tone}>{status}</ValuePill>}
            </div>
            {meta && <span className="studio-meta">{meta}</span>}
          </div>
        </div>
        {action}
      </div>
      <div className="studio-rule" />
      <div className="studio-items">{children}</div>
      {total && (
        <>
          <div className="studio-dashed" />
          <div className="studio-totals">
            {rows.map((row) => (
              <div key={row.label} className="studio-row">
                <span>{row.label}</span>
                <span>{row.value}</span>
              </div>
            ))}
            <div className="studio-total">
              <span>{total.label}</span>
              <strong>{total.value}</strong>
            </div>
          </div>
        </>
      )}
      {footer && <div className="studio-footer">{footer}</div>}
    </section>
  )
}

const stamp = new Intl.DateTimeFormat('zh-CN', {
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Shanghai',
  hourCycle: 'h23',
})
function ReceiptView({ job, entry, busy, checked, setChecked, problem, retry, adopt, onEstimate }) {
  const accepted = !!entry?.acceptedAt
  const date = Date.parse(entry?.createdAt)
  const minutes = Math.floor(entry?.seconds / 60)
  const seconds = entry?.seconds % 60
  const rows = entry
    ? [
        { label: '材料与打印板', value: 'PLA Basic · 纹理 PEI' },
        ...(Number.isFinite(entry.seconds)
          ? [
              {
                label: '切片预计打印时长',
                value:
                  [minutes ? minutes + ' 分' : '', seconds ? seconds + ' 秒' : '']
                    .filter(Boolean)
                    .join(' ') || '0 秒',
              },
            ]
          : []),
      ]
    : []
  return (
    <ReceiptCard
      merchant="Studio 预切"
      orderId={job.handoffId}
      date={Number.isFinite(date) ? stamp.format(date) + ' 北京时间' : null}
      status={entry ? (accepted ? '已采用预估' : '待核对') : null}
      tone={accepted ? 'green' : 'neutral'}
      action={
        !isStale(problem) && (
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={retry}
            aria-label="刷新回执"
            title="刷新回执"
          >
            <RefreshCw size={14} />
            <span>刷新回执</span>
          </Button>
        )
      }
      rows={rows}
      total={entry && { label: '预计总用料', value: entry.grams + ' g' }}
      footer={
        entry && (
          <>
            {accepted ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => onEstimate({ grams: entry.grams, durationMin: entry.durationMin })}
              >
                填入成本试算
              </Button>
            ) : (
              <>
                <Label>
                  <Checkbox
                    aria-label="已在 Studio 核对摆放、材料、参数和诊断"
                    checked={checked}
                    onCheckedChange={setChecked}
                    disabled={busy}
                  />
                  已在 Studio 核对摆放、材料、参数和诊断
                </Label>
                <Button size="sm" loading={busy} disabled={!checked} onClick={adopt}>
                  采用预估 · {entry.durationMin} 分钟
                </Button>
              </>
            )}
            <small>
              <Info size={14} aria-hidden />
              {accepted ? '采用预估只更新队列时长。' : '队列时长向上取整到分钟。'}请在 Studio 手动发送打印。
            </small>
          </>
        )
      }
    >
      {isStale(problem) ? (
        <ApprovalExpired busy={busy} retry={retry} />
      ) : problem ? (
        <Alert variant="error">
          <TriangleAlert aria-hidden />
          <AlertDescription>{problem.message} 请刷新预切回执。</AlertDescription>
        </Alert>
      ) : entry ? (
        <>
          <DiffTable job={job} entry={entry} />
          {entry.warning && (
            <Alert variant="warning">
              <TriangleAlert aria-hidden />
              <AlertDescription>{entry.warning}</AlertDescription>
            </Alert>
          )}
        </>
      ) : (
        <div role="status">
          {busy ? (
            <span className="inline-flex items-center gap-2">
              <Spinner aria-hidden className="size-4" />
              正在读取回执…
            </span>
          ) : (
            '尚无回执。请在机主的 Mac 上用本次交接编号运行 slice，再刷新回执。'
          )}
        </div>
      )}
    </ReceiptCard>
  )
}
