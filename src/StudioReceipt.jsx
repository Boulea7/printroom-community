import { useEffect, useState } from 'react'
import { Check, RefreshCw, TriangleAlert } from 'lucide-react'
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
    ['预计用料', null, entry.grams, 'g'],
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
function Receipt({ job, api, refresh, notify, onEstimate }) {
  const [entry, setEntry] = useState(null)
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const [checked, setChecked] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const path = '/api/admin/studio/' + encodeURIComponent(job.id)
  useEffect(() => {
    const ctrl = new AbortController()
    setBusy(true)
    setChecked(false)
    setEntry(null)
    setProblem('')
    api(path, { signal: ctrl.signal })
      .then(({ receipt }) => {
        if (ctrl.signal.aborted) return
        if (receipt && receipt.handoffId !== job.handoffId) setProblem('交接单已变化，请刷新队列。')
        else setEntry(receipt)
      })
      .catch((e) => {
        if (!ctrl.signal.aborted) setProblem(e.message)
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setBusy(false)
      })
    return () => ctrl.abort()
  }, [api, attempt, path, job.handoffId])
  async function adopt() {
    if (!checked || busy || !entry || entry.acceptedAt) return
    setBusy(true)
    try {
      const { receipt } = await api(path, {
        method: 'POST',
        body: { handoffId: job.handoffId, version: entry.version, confirmed: true },
      })
      if (receipt?.handoffId !== job.handoffId || receipt.version !== entry.version || !receipt.acceptedAt)
        throw new Error('回执已变化。')
      setEntry(receipt)
      notify('已更新预计时长，未发送打印')
      try {
        await refresh()
      } catch {
        notify('已保存，请刷新队列查看新时长', 'error')
      }
    } catch (e) {
      setProblem(e.message + ' 请刷新预切回执。')
      setEntry(null)
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="studio-receipt bui-theme" aria-label="Bambu Studio 预切回执">
      <div className="studio-top">
        <strong>Studio 预切</strong>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => setAttempt((n) => n + 1)}>
          <RefreshCw size={14} />
          刷新回执
        </Button>
      </div>
      <div role="status">
        {problem ||
          (!entry
            ? busy
              ? '正在读取回执…'
              : '尚无回执。机主在 Mac 上用本次交接编号运行 slice 后，点击刷新。'
            : null)}
      </div>
      {entry && (
        <>
          <DiffTable job={job} entry={entry} />
          <span>PLA Basic · 纹理 PEI · {new Date(entry.createdAt).toLocaleString('zh-CN')}</span>
          {entry.warning && (
            <div className="studio-warning">
              <TriangleAlert size={16} />
              {entry.warning}
            </div>
          )}
          {entry.acceptedAt ? (
            <div className="studio-top">
              <span>
                <Check size={15} /> 已采用预估
              </span>
              <Button
                size="sm"
                variant="outline"
                onClick={() => onEstimate({ grams: entry.grams, durationMin: entry.durationMin })}
              >
                填入成本试算
              </Button>
            </div>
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
          <small>只更新预计用时。请在 Studio 核对参数差异，手动发送打印。</small>
        </>
      )}
    </section>
  )
}
