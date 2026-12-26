import { useEffect, useState } from 'react'
import { ReceiptText, RefreshCw, TriangleAlert, Info, Copy, Check, ChevronDown } from 'lucide-react'
import { Alert, AlertDescription } from './upstream/coss/ui/alert'
import { Spinner } from './upstream/coss/ui/spinner'
import { Button } from './upstream/coss/ui/button'
import { Label } from './upstream/coss/ui/label'
import { Checkbox } from './upstream/coss/ui/checkbox'
import { ValuePill } from './upstream/beautiful/raw/components/atoms/ValuePill'
import { useCopyFeedback } from './upstream/arc/use-copy-feedback'
import { Collapsible, CollapsibleTrigger, CollapsiblePanel } from './upstream/coss/ui/collapsible'
import { stockOf } from './material-stock.mjs'
import { checkMaterials } from './queue-review.mjs'
import { stockCheck, stockLine } from './submission-check.mjs'
import { studioPlan, matchesProfile } from './studio-settings.mjs'
import './StudioReceipt.css'

export function MaterialCheck({ job, materials, grams }) {
  const review = checkMaterials(job.settings?.materialIds, materials, grams)
  if (!review) return null
  const { pending, missing, multiple, total, deficit } = review
  const ids = [...new Set(job.settings.materialIds)]
  const selected = ids.map((id) => materials?.get(id)).filter((m) => m?.available !== false && m?.grams > 0)
  const single = !multiple && selected[0]
  const roll = single && stockOf(single).maxVerifiedRollG
  const warning = !!(
    pending.length ||
    missing.length ||
    deficit ||
    (single && grams > 0 && (roll == null || roll < grams))
  )
  if (!warning && deficit === null && !multiple) return null
  const Icon = warning ? TriangleAlert : Info
  return (
    <Alert variant={warning ? 'warning' : 'default'} role="status" className="studio-check">
      <Icon aria-hidden />
      <AlertDescription>
        {missing.length > 0 && <span>库存不可用或未知 · {missing.join('、')}</span>}
        {selected.map((item) => (
          <span key={item.id}>
            {item.material} · {item.color}　{stockLine(item)}
          </span>
        ))}
        {deficit !== null &&
          (multiple ? (
            <span>
              账面合计 {total} g，预计共用 {grams} g。{deficit > 0 && <strong>至少缺 {deficit} g。</strong>}
            </span>
          ) : (
            <span>
              预计用料 {grams} g。{stockCheck(single, grams)}
            </span>
          ))}
        <span>{multiple ? '请逐色核对切片用量与实物余量。' : '请确认实际装料。'}库存未预留。</span>
      </AlertDescription>
    </Alert>
  )
}

export default function StudioReceipt(props) {
  return <Receipt key={props.job.handoffId} {...props} />
}

// Beautiful UI DiffTable (MIT). Keep the table and diff styling, never fake selections.
// Only time can be applied. A comparison of the remaining inputs is informational.
function DiffTable({ job, entry, plan }) {
  const a = entry.applied
  const support = (value) => (value == null ? null : value ? '开' : '关')
  const rows = [
    ['预计用时', job.durationMin, entry.durationMin, '分钟'],
    ['材料', plan.material, a?.material],
    ['色值', plan.hex, a?.hex],
    ['线径', plan.diameter, a?.diameter, 'mm'],
    ['喷嘴', job.settings?.nozzle, a?.nozzle, 'mm'],
    ['层高', job.settings?.layerHeight, a?.layerHeight, 'mm'],
    ['墙圈', job.settings?.walls, a?.walls],
    ['填充', job.settings?.infill, a?.infill, '%'],
    ['支撑', support(job.settings?.supports), support(a?.supports)],
    ['份数', job.settings?.copies, a?.copies, '份'],
  ]
  const format = (v, unit) => (v == null ? '—' : unit ? v + (unit === '%' ? '' : ' ') + unit : v)
  return (
    <table aria-label="预切参数对照" className="w-full table-fixed border-collapse text-left">
      <colgroup>
        <col className="w-[34%]" />
        <col className="w-[30%]" />
        <col className="w-[36%]" />
      </colgroup>
      <thead>
        <tr className="border-b border-line">
          {['核对项', '当前任务', 'Studio 回读'].map((h) => (
            <th scope="col" key={h} className="primitive-table-cell text-[12px] font-medium text-ink-3">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map(([label, before, after, unit]) => {
          const changed = before != null && after != null && before !== after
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
function Receipt({ job, api, refresh, notify, onEstimate, materials, model }) {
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
  const spools = job.settings?.materialIds?.map((id) => materials?.get(id))
  return (
    <ReceiptView
      job={job}
      entry={entry}
      plan={studioPlan(job.settings, spools, model?.format)}
      materials={materials}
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
function Commands({ handoffId, plan, prepare = false }) {
  const { copy, state } = useCopyFeedback()
  if (plan.reason) return <p className="studio-meta">{plan.reason}</p>
  if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(handoffId))
    return <p role="alert">交接编号不完整，请重新生成。</p>
  const launcher = import.meta.env?.VITE_PRINTROOM_STUDIO_LAUNCHER === '1'
  const command =
    (launcher ? 'printroom-studio ' : 'node scripts/printer-studio.mjs ') +
    (prepare ? 'prepare ' : 'slice ') +
    handoffId
  return (
    <div className="studio-commands">
      {prepare ? (
        <p>如需沿用排版，在机主 Mac 上导出合并 STL。按毫米导入 1 件，缩放 100%，再设置材料与工艺。</p>
      ) : (
        <p>
          {launcher
            ? '在机主 Mac 运行 printroom-studio inspect 核对交接编号，预切后刷新回执。'
            : '在机主 Mac 的项目目录核对 PRINTROOM_DATA 和交接编号，运行后刷新回执。'}
        </p>
      )}
      <code>{command}</code>
      <Button size="sm" variant="outline" onClick={() => copy(command)}>
        {state === 'copied' ? <Check aria-hidden /> : <Copy aria-hidden />}
        <span aria-live="polite">
          {state === 'copied'
            ? '已复制'
            : state === 'error'
              ? '请手动复制'
              : prepare
                ? '复制排版导出命令'
                : '复制预切命令'}
        </span>
      </Button>
    </div>
  )
}

function ReceiptView({
  job,
  entry,
  plan,
  materials,
  busy,
  checked,
  setChecked,
  problem,
  retry,
  adopt,
  onEstimate,
}) {
  const accepted = !!entry?.acceptedAt
  const a = entry?.applied
  const mismatch = !!a && !matchesProfile(plan, a)
  const summary = a ? a.material + ' · 纹理 PEI' : '旧版回执，未回读'
  const date = Date.parse(entry?.createdAt)
  const minutes = Math.floor(entry?.seconds / 60)
  const seconds = entry?.seconds % 60
  const rows = entry
    ? [
        { label: '材料与打印板', value: summary },
        ...(a ? [{ label: '单件尺寸', value: a.dimensions.join(' × ') + ' mm' }] : []),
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
            {mismatch ? (
              <span role="alert">材料已变动，请重新交接后预切。</span>
            ) : accepted ? (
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
          <div className="studio-difference">
            <strong>
              {accepted ? '已采用' : job.durationMin + ' → '} {entry.durationMin} 分钟
            </strong>
            {a && (
              <span>
                {a.copies} 份 · {a.filamentId} · {a.type === 'TPU285' ? '2.85 mm 专用头' : '标准热端'}
              </span>
            )}
          </div>
          <Collapsible className="studio-compare" defaultOpen={mismatch}>
            <CollapsibleTrigger className="studio-expand">
              核对任务与切片参数
              <ChevronDown size={16} aria-hidden />
            </CollapsibleTrigger>
            <CollapsiblePanel>
              <DiffTable job={job} entry={entry} plan={plan} />
              <p className="studio-meta">
                {a
                  ? '首层 ' +
                    a.initialLayer +
                    ' mm。按 ' +
                    job.settings.scale +
                    '% 核过单件包围盒，色值只供参考。'
                  : '旧回执只有时间和克重，缺少 Studio 参数回读。请在桌面端逐项核对。'}
              </p>
              {a?.infill === 100 && (
                <p className="studio-meta">100% 填充采用直线图案（Rectilinear），请在桌面同步选择。</p>
              )}
              {a && !mismatch && (
                <>
                  <p className="studio-meta">
                    机型与预设
                    <br />
                    {plan.machine}
                    <br />
                    {plan.filament}
                    <br />
                    {plan.process}
                  </p>
                  <Commands handoffId={job.handoffId} plan={plan} prepare />
                </>
              )}
            </CollapsiblePanel>
          </Collapsible>
          <MaterialCheck job={job} materials={materials} grams={entry.grams} />
          {a?.type === 'TPU285' && (
            <p className="studio-meta">
              请核实 8 号位的 2.85 mm 专用热端、直通进料及干燥状态。预切没有读取实机。
            </p>
          )}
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
            <Commands handoffId={job.handoffId} plan={plan} />
          )}
        </div>
      )}
    </ReceiptCard>
  )
}
