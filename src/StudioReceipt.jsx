import { useEffect, useState } from 'react'
import { Check, RefreshCw, TriangleAlert } from 'lucide-react'
import { Button } from './ui/coss'
import './StudioReceipt.css'

export default function StudioReceipt(props) {
  return <Receipt key={props.job.handoffId} {...props} />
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
    <section className="studio-receipt" aria-label="Bambu Studio 预切回执">
      <div className="studio-top">
        <strong>Studio 预切</strong>
        <Button className="btn sm" disabled={busy} onClick={() => setAttempt((n) => n + 1)}>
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
          <dl>
            {[
              ['预计用时', entry.durationMin + ' 分钟'],
              ['预计用料', entry.grams + ' g'],
              ['层高', entry.layerHeight + ' mm'],
              ['喷嘴', entry.nozzle + ' mm'],
            ].map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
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
                className="btn sm"
                onClick={() => onEstimate({ grams: entry.grams, durationMin: entry.durationMin })}
              >
                填入成本试算
              </Button>
            </div>
          ) : (
            <>
              <label>
                <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
                已在 Studio 核对摆放、材料、参数和诊断
              </label>
              <Button className="btn sm" disabled={!checked || busy} onClick={adopt}>
                将队列用时从 {job.durationMin} 改为 {entry.durationMin} 分钟
              </Button>
            </>
          )}
          <small>仅更新预估，不扣料、不开打。</small>
        </>
      )}
    </section>
  )
}
