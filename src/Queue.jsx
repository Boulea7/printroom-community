import { useEffect, useMemo, useRef, useState } from 'react'
import { Dialog } from '@base-ui/react/dialog'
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
  History,
  Inbox,
  LockKeyhole,
  PackageCheck,
  Pause,
  Plus,
  Printer,
  RotateCcw,
  ChartNoAxesCombined,
  Search,
  ShieldCheck,
  Timer,
  X,
} from 'lucide-react'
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
const device = { offline: '未连接', idle: '空闲', printing: '正在打印', paused: '已暂停', error: '设备异常' }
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
    return j.waitMin === 0 ? '队首 · 待机主确认' : '前方工作量约 ' + duration(j.waitMin)
  return j.waitMin === 0
    ? '队首 · 待机主确认'
    : Number.isFinite(j.waitMin)
      ? '等约 ' + duration(j.waitMin)
      : '等待估算'
}

function Overview({ printer = {}, deviceInfo, active, waiting, waitMin, user }) {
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
  const warning =
    active?.status === 'awaiting_clear'
      ? '机主取下模型并确认清台后才能继续'
      : active?.status === 'paused'
        ? '暂停期间的等待时间可能延长'
        : !online
          ? pendingNote || '设备离线，可以先排队'
          : '估算包含换台时间，实际进度以机主确认和设备反馈为准'
  return (
    <section className="pq-summary panel" aria-label="当前排队情况">
      <div className="pq-focus">
        <div className={'pq-machine ' + (linked ? 'is-live' : '')}>
          <Icon />
        </div>
        <div className="pq-info">
          <div className="pq-sub">
            {deviceInfo.model || printer.model || '打印机'} ·{' '}
            {online ? device[printer.state] || '状态未知' : pendingLabel || '未连接'}
            {active && '  /  队列' + states[active.status]}
          </div>
          <div className="pq-current">
            {active
              ? titleOf(active, user)
              : online && printer.state === 'printing'
                ? '设备正在执行其他任务'
                : waiting
                  ? '等待机主处理'
                  : '暂无执行中的任务'}
          </div>
          {progress !== null && (
            <div className="pq-progress">
              <progress max="100" value={progress} aria-label="设备打印进度" />
              <span>{Math.round(progress)}%</span>
              {Number.isFinite(printer.remainingMin) && <span>余 {duration(printer.remainingMin)}</span>}
            </div>
          )}
        </div>
      </div>
      <div className="pq-metric">
        <span>
          <Timer /> 排队中
        </span>
        <b>
          {waiting}
          <small> 项</small>
        </b>
      </div>
      <div className="pq-metric">
        <span>
          <Clock3 /> {online ? '新任务预计等待' : '前方工作量'}
        </span>
        <b>{deviceInfo.support === 'display' ? '仅展示' : duration(waitMin)}</b>
      </div>
      <div className="pq-footnote">
        {deviceInfo.support === 'display' ? (
          '当前设备仅供展示，暂不接受新任务。'
        ) : !online ? (
          <>
            {warning.replace(/[。.]$/u, '')}。
            {!warning.includes('开打时间待机主确认') && '开打时间待机主确认。'}
            {waitMin === 0 ? '0 分钟仅表示前方没有任务。' : '工作量按任务与清台用时估算。'}
          </>
        ) : (
          warning + '。提交后不会自动开打。'
        )}
      </div>
    </section>
  )
}

function ConfirmAction({ pending, close, busy, error, submit }) {
  const { job, action } = pending
  const [minutes, setMinutes] = useState(job.durationMin ?? '')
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
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open && !busy) close()
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="pq-backdrop" />
        <Dialog.Popup className="pq-modal">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              submit(minutes, confirmed, reason)
            }}
          >
            <div className="pq-line">
              <Dialog.Title>{text}</Dialog.Title>
              <Dialog.Close type="button" className="icon-btn" aria-label="关闭" disabled={busy}>
                <X />
              </Dialog.Close>
            </div>
            <div className="pq-target">
              <code className="pq-short">#{job.id.slice(0, 8)}</code>
              {job.title}
            </div>
            <Dialog.Description>{notice}</Dialog.Description>
            {['approve', 'start'].includes(action) && (
              <label className="field">
                预计打印时长（分钟）
                <input
                  type="number"
                  min="1"
                  max="43200"
                  step="1"
                  value={minutes}
                  placeholder="按切片结果填写"
                  onChange={(e) => setMinutes(e.target.value)}
                  required
                />
              </label>
            )}
            {action === 'hold' && (
              <label className="field">
                暂缓原因
                <textarea
                  rows={3}
                  maxLength={120}
                  placeholder="例如，蓝色 PLA 缺料，待补货后恢复"
                  required
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
            )}
            {attest && (
              <label className="pq-attest">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                  required
                />
                {checkText[action]}
              </label>
            )}
            {error && (
              <p className="pq-error" role="alert">
                {error}
              </p>
            )}
            <div className="pq-buttons">
              <button type="button" disabled={busy} className="btn" onClick={close}>
                返回
              </button>
              <button
                type="submit"
                className={'btn ' + (['cancel', 'fail'].includes(action) ? 'danger' : 'primary')}
                disabled={busy || (attest && !confirmed) || (action === 'hold' && !reason.trim())}
              >
                {busy ? '处理中…' : text}
              </button>
            </div>
          </form>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function JobNumber({ id, notify }) {
  const number = useRef(null)
  async function copy() {
    try {
      await navigator.clipboard.writeText(id)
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
      <button
        type="button"
        className="icon-btn"
        aria-label="复制完整任务编号"
        title="复制完整任务编号"
        onClick={copy}
      >
        <Copy />
      </button>
    </div>
  )
}
function Detail({ job: j, user, materials, model, request, repeat, canMove, deviceInfo, metrics, notify }) {
  const mismatched = !!(j.printerId && deviceInfo.id && j.printerId !== deviceInfo.id)
  const unavailable = deviceInfo.support === 'display' || mismatched
  const native = deviceInfo.support === 'h3c' && deviceInfo.id === 'h3c' && deviceInfo.model === 'H3C'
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
        ['交付', j.delivery === 'shipping' ? '快递' : j.delivery === 'pickup' ? '自提' : '待确认'],
      ]
    : []
  const actions = (j.actions || [])
    .filter((a) => !unavailable || !['approve', 'handoff', 'start'].includes(a))
    .flatMap((a) => (a === 'reorder' ? canMove : [a]))
    .filter((a) => actionText[a] && (user.role === 'admin' || (j.own && a === 'cancel')))
  return (
    <div className="pq-details">
      <JobNumber id={j.id} notify={notify} />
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
      {s?.notes && <p className="pq-notes">{s.notes}</p>}
      {mismatched && <p className="pq-sub">该任务对应其他设备，不能直接在当前机型上开打或重打。</p>}
      {j.handoffId && !unavailable && user.role === 'admin' && (
        <div className="pq-notes">
          <strong>交接单已生成</strong>
          <p>
            请在机主电脑上核对交接编号，前往{native ? ' Bambu Studio ' : '对应机型的切片软件'}复核切片并发送。
          </p>
          <code>{j.handoffId}</code>
        </div>
      )}
      {j.private && <p className="pq-sub">只有任务提交者和机主可查看详情。</p>}
      {j.status === 'held' && (j.own || user.role === 'admin') && (
        <div className="pq-notes">
          <strong>暂缓原因</strong>
          <p>{j.holdReason || '请联系机主确认原因。'}</p>
          <p className="pq-sub">暂缓时不占用打印机，恢复后回到队尾重新审核。</p>
        </div>
      )}
      {deliveryPending(j) && (
        <div className="pq-hint">
          <PackageCheck />
          {j.delivery === 'shipping'
            ? '打印板已清空，请私下联系机主确认寄送方式。交给快递后由机主登记寄出。'
            : '打印板已清空，请私下联系机主约定自提时间。领取后由机主登记取件。'}
        </div>
      )}
      {j.deliveredAt && (
        <p className="pq-sub">
          {label(j)} · {fmt.format(new Date(j.deliveredAt))}
        </p>
      )}
      {j.deliveryStatus === 'delivered' && j.delivery === 'shipping' && (
        <p className="pq-sub">机主已登记寄出，签收情况以快递信息为准。</p>
      )}
      {j.status === 'awaiting_clear' && (
        <div className="pq-hint">
          <PackageCheck />{' '}
          {j.failedPending
            ? '打印已中断，等待机主清理打印板。'
            : '打印完成，等待机主清台。清台后成品会进入待交付列表。'}
        </div>
      )}
      <div className="pq-buttons">
        {j.modelId && (j.own || user.role === 'admin') && (
          <a className="btn sm" href={'/api/models/' + encodeURIComponent(j.modelId) + '/download'} download>
            <Download />
            下载模型
          </a>
        )}
        {(j.own || user.role === 'admin') && (
          <button className="btn sm" onClick={() => metrics(j.id)}>
            <ChartNoAxesCombined aria-hidden="true" />
            {user.role === 'admin' ? '结算与耗时' : '费用与耗时'}
          </button>
        )}
        {!unavailable && stage(j) === 'archive' && j.own && model && s && (
          <button className="btn sm" onClick={() => repeat(model, s, j)}>
            <RotateCcw />
            再次打印
          </button>
        )}
        {actions.map((a) => (
          <button
            key={a}
            onClick={() => request(j, a)}
            className={
              'btn sm ' +
              (['cancel', 'fail'].includes(a)
                ? 'danger'
                : ['approve', 'start', 'finish', 'clear', 'release', 'deliver'].includes(a)
                  ? 'primary'
                  : '')
            }
          >
            {a === 'up' ? (
              <ArrowUp />
            ) : a === 'down' ? (
              <ArrowDown />
            ) : a === 'approve' ? (
              <ShieldCheck />
            ) : a === 'clear' ? (
              <Check />
            ) : null}
            {a === 'deliver' ? '登记' + deliveryName(j) : actionText[a][0]}
          </button>
        ))}
      </div>
    </div>
  )
}

export default function Queue({ data, user, api, refresh, notify, navigate, initial, setInitial }) {
  const { jobs = [], printer, waitMin } = data
  const deviceInfo = data.catalog?.active || { ...printer, id: printer?.printerId }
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
    requestAnimationFrame(() => cards.current.get(job.id)?.scrollIntoView({ block: 'center' }))
  }, [initial?.jobId, jobs, user, setInitial])
  function request(job, action) {
    setError('')
    setPending({ job, action })
  }
  function metrics(id) {
    setInitial((prev) => ({ ...prev, metricJobId: id }))
    navigate('metrics')
  }
  function repeat(model, settings, job) {
    setInitial({ model, settings, draft: { title: job.title, private: job.private, delivery: job.delivery } })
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
      !current.actions.includes(body.action) ||
      current.status !== job.status ||
      current.updatedAt !== job.updatedAt ||
      (reorder && current.position !== job.position)
    ) {
      setError('队列已变化，请关闭弹窗并重新核对。')
      return
    }
    if (critical.includes(action)) body.confirmed = confirmed
    if (action === 'hold') body.reason = reason.trim().replace(/[\r\n\t]+/g, ' ')
    if (['approve', 'start'].includes(action) && minutes !== '') body.durationMin = Number(minutes)
    lock.current = true
    setBusy(true)
    setError('')
    try {
      const response = await api('/api/jobs/' + encodeURIComponent(job.id) + '/action', {
        method: 'POST',
        body,
      })
      setPending(null)
      if (response.job && stage(response.job) !== page) setExpanded(null)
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
    <div className="pq">
      <div className="page-heading">
        <h1>打印队列</h1>
        {!displayOnly && (
          <button className="btn primary" onClick={() => navigate('submit')}>
            <Plus />
            提交模型
          </button>
        )}
      </div>
      <Overview
        printer={printer}
        deviceInfo={deviceInfo}
        active={active}
        waiting={waiting.length}
        waitMin={waitMin}
        user={user}
      />
      <div className="pq-tools">
        <div className="pq-modes" role="group" aria-label="任务时间">
          {[
            ['queue', '当前队列', Box],
            ['held', '暂缓', Pause],
            ['delivery', '待交付', PackageCheck],
            ['archive', '历史记录', History],
          ].map(([key, name, Icon]) => (
            <button key={key} aria-pressed={page === key} onClick={() => changePage(key)}>
              <Icon />
              {name}
              {['held', 'delivery'].includes(key) && pools[key].length > 0 && (
                <span>{pools[key].length}</span>
              )}
            </button>
          ))}
        </div>
        <div className="pq-search">
          <Search />
          <input
            type="search"
            aria-label="搜索任务"
            placeholder="搜索任务、编号、用户或状态"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>
      <div className="pq-filters" role="group" aria-label="任务范围">
        {tabs.map(([key, label, rows]) => (
          <button key={key} aria-pressed={scope === key} onClick={() => setScope(key)}>
            {label} <span>{rows.length}</span>
          </button>
        ))}
        {page !== 'queue' && user.role !== 'admin' && <small>仅显示自己的任务</small>}
      </div>
      {!visible.length ? (
        <div className="panel pq-empty">
          <span>
            <Inbox />
          </span>
          <h3>{pool.length ? '没有匹配的任务' : emptyCopy[page][0]}</h3>
          <p>
            {pool.length
              ? '试试其他关键词，或查看全部任务。'
              : displayOnly && page === 'queue'
                ? '此机型仅供展示。'
                : emptyCopy[page][1]}
          </p>
          {pool.length ? (
            <button
              className="btn sm"
              onClick={() => {
                setQuery('')
                setScope('all')
              }}
            >
              重置筛选
            </button>
          ) : (
            !displayOnly &&
            page === 'queue' && (
              <button className="btn sm" onClick={() => navigate('submit')}>
                提交第一个模型
              </button>
            )
          )}
        </div>
      ) : (
        <ol className="pq-jobs panel">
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
                    {j.estimated ? '估计' : '计划'}用时 {duration(j.durationMin)}
                  </span>
                </div>
                <span className="pq-badge">{label(j)}</span>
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
                  <button
                    className="pq-job"
                    aria-expanded={open}
                    onClick={() => setExpanded(open ? null : j.id)}
                  >
                    {summary}
                  </button>
                )}
                {open && (
                  <Detail
                    job={j}
                    user={user}
                    materials={materials}
                    model={data.models?.find((m) => m.id === j.modelId)}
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
      {pending && (
        <ConfirmAction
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
