import { useRef, useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  CloudOff,
  FolderOpen,
  Layers3,
  LockKeyhole,
  PackageOpen,
  Paperclip,
  X,
  MessagesSquare,
  Upload,
} from 'lucide-react'
import { Button, Input } from './ui/coss'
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

// Arc UI Animated Counter, https://uiarc.dev/r/animated-counter.json (MIT,
// src/ui/LICENSE.arc). Integer columns keep their place across changes in width.
// Native CSS reveals the new glyph without tweening through invented job counts.
const integerFormat = new Intl.NumberFormat('zh-CN', {
  numberingSystem: 'latn',
})
function AnimatedCounter({ value }) {
  const parts = integerFormat.formatToParts(value)
  let place = parts.reduce((count, part) => count + (part.type === 'integer' ? part.value.length : 0), 0)
  return (
    <span className="ph-count">
      <span className="ph-count-label">{integerFormat.format(value)}</span>
      <span aria-hidden="true">
        {parts.flatMap((part) =>
          part.type === 'integer' ? (
            [...part.value].map((char) => (
              <span key={'i' + --place} className="ph-digit">
                <span key={char}>{char}</span>
              </span>
            ))
          ) : (
            <span key={'g' + place}>{part.value}</span>
          ),
        )}
      </span>
    </span>
  )
}

function QuickChat({ open }) {
  const [file, setFile] = useState(null)
  const [error, setError] = useState('')
  const picker = useRef(null)
  function attach(event) {
    const model = event.target.files[0]
    event.target.value = ''
    if (!model) return
    if (!/\.(stl|obj|3mf)$/i.test(model.name) || !model.size || model.size > 80 * 1024 * 1024) {
      setFile(null)
      setError('请选择有效的 STL、OBJ 或 3MF，最大 80 MiB。')
      return
    }
    setFile(model)
    setError('')
  }
  return (
    <form
      className="ph-conversation"
      aria-label="开始对话"
      onSubmit={(event) => {
        event.preventDefault()
        const text = event.currentTarget.elements.namedItem('prompt').value.trim()
        open({ text, file })
      }}
    >
      {file && (
        <div className="ph-attachment">
          <span>{file.name}</span>
          <small>发送时上传</small>
          <Button type="button" aria-label="移除附件" onClick={() => setFile(null)}>
            <X />
          </Button>
        </div>
      )}
      {error && (
        <p role="alert">
          {error}
          <Button type="button" aria-label="清除提示" onClick={() => setError('')}>
            <X />
          </Button>
        </p>
      )}
      <div className="ph-composer">
        <input
          ref={picker}
          type="file"
          hidden
          accept=".stl,.obj,.3mf"
          aria-label="选择模型文件"
          onChange={attach}
        />
        <Button
          type="button"
          aria-label="添加对话附件"
          title="添加 STL、OBJ 或 3MF 模型"
          onClick={() => picker.current.click()}
        >
          <Paperclip />
        </Button>
        <Input
          nativeInput
          autoComplete="off"
          type="text"
          name="prompt"
          maxLength={2000}
          aria-label="描述想打印的物件"
          placeholder="想打印什么？"
          onKeyDown={(e) => {
            if (e.key === 'Enter' && e.nativeEvent.isComposing) e.preventDefault()
          }}
        />
        <Button type="submit" title="在对话中继续" aria-label="打开对话">
          <MessagesSquare /> 对话
        </Button>
      </div>
    </form>
  )
}

function Device({ openChat, profile, printer, materials, active, waitMin, navigate }) {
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
  return (
    <section className="ph-hero" data-device-profile={profile.id} aria-label="设备概况">
      <div className="ph-info">
        <div className="ph-kicker">
          <span />
          {brand?.toUpperCase() || '3D PRINTER'}
          {isH3C && (
            <>
              <i>/</i> AMS 3H
            </>
          )}
        </div>
        <div className="ph-title">
          <h1 className={model.length > 5 ? 'ph-title-long' : undefined}>{model}</h1>
          <span className="ph-state" data-device={state} role="status">
            <i />
            {status}
          </span>
        </div>
        {hasVolume && <p className="ph-volume">打印尺寸 {volume.join(' × ')} mm</p>}
        <p className="ph-note">{note}</p>
        {progress !== null && (
          <div className="ph-progress">
            <progress max="100" value={progress} aria-label="设备打印进度" />
            <span>
              <AnimatedCounter value={Math.round(progress)} />%
            </span>
          </div>
        )}
        <dl className="ph-figures">
          <div>
            <dt>队列任务</dt>
            <dd>
              <AnimatedCounter value={active.length} />
              <small>项</small>
            </dd>
          </div>
          <div>
            <dt>{waitingForDevice ? '预计开打' : offline ? '前方队列估时' : '新任务预计等待'}</dt>
            <dd>{unknown ? '待确认' : formatTime(waitMin)}</dd>
          </div>
        </dl>
        <div className="ph-buttons">
          <Button className="btn primary" onClick={() => navigate('submit')}>
            <Upload />
            上传模型
          </Button>
          <Button className="btn" onClick={() => navigate('models')}>
            <FolderOpen />
            我的模型
          </Button>
        </div>
        <QuickChat open={openChat} />
      </div>
      <div className="ph-product">
        <div className="ph-dots" aria-hidden="true" />
        {hasVolume && (
          <div className="ph-axis" aria-hidden="true">
            {volume.map((n, i) => (
              <span key={i}>
                {'XYZ'[i]} {n}
              </span>
            ))}
            <span>MM</span>
          </div>
        )}
        <div className="ph-model">
          <Printer3D printer={printer} materials={materials} profile={profile} />
        </div>
      </div>
    </section>
  )
}

function SectionHeader({ children, action, go }) {
  return (
    <div className="ph-heading">
      <h2>{children}</h2>
      <Button className="ph-more" onClick={go}>
        {action}
        <ArrowUpRight />
      </Button>
    </div>
  )
}

function Jobs({ active, jobs, open, go }) {
  const last = jobs
    .filter((j) => j.own && ['completed', 'failed', 'cancelled'].includes(j.status))
    .sort((a, b) => Date.parse(b.updatedAt || b.createdAt) - Date.parse(a.updatedAt || a.createdAt))[0]
  return (
    <section className="ph-jobs">
      <SectionHeader action="全部任务" go={go}>
        打印队列
      </SectionHeader>
      {!active.length ? (
        <div className="ph-quiet">
          <span>
            <PackageOpen />
          </span>
          <div>
            <strong>队列为空</strong>
            <p>{last ? '可在全部任务中查看打印记录。' : '提交的任务会在这里显示进度。'}</p>
          </div>
        </div>
      ) : (
        <ol>
          {active.slice(0, 3).map((job) => (
            <li key={job.id}>
              <Button className="ph-job" onClick={() => open(job.id)}>
                <span className="ph-index">{String(job.position).padStart(2, '0')}</span>
                <span className="ph-jobname">
                  {job.private && <LockKeyhole />}
                  <b>{job.title}</b>
                  {job.own && <small>我的</small>}
                </span>
                <span className="ph-jobstatus">{jobLabels[job.status]}</span>
                <span className="ph-length">
                  {job.status === 'awaiting_clear'
                    ? '等待取件'
                    : job.status === 'paused'
                      ? '待恢复'
                      : job.status === 'printing'
                        ? '剩 ' + formatTime(job.remainingMin)
                        : formatTime(job.durationMin)}
                </span>
                <ArrowRight />
              </Button>
            </li>
          ))}
        </ol>
      )}
      {!active.length && last && (
        <Button className="ph-recent" onClick={() => open(last.id)}>
          <FolderOpen />
          上次任务 <b>{last.title}</b>
          <ArrowUpRight />
        </Button>
      )}
    </section>
  )
}

function Shelf({ data, select, go }) {
  const [mode, change] = useState('stock')
  const [choice, pick] = useState(null)
  const { materials = [], manualSlots = [], liveSlots = [], connected, printer } = data
  const enrolled = materials.filter((m) => m.available)
  const slots = mode === 'live' ? liveSlots : manualSlots
  const colors =
    mode === 'stock'
      ? enrolled
      : slots.map((s) => ({
          ...s,
          ...materials.find((m) => m.id === s.materialId),
        }))
  const selected =
    colors.find((m) => m.id && m.id === choice?.id && m.slot === choice?.slot) || colors.find((m) => m.id)
  const tabs = [
    ['stock', '在库'],
    ['live', '机上'],
    ['manual', '手动登记'],
  ]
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
    <section className="ph-shelf">
      <SectionHeader go={go} action="材料与工具">
        可选耗材
      </SectionHeader>
      <div className="ph-switch">
        {tabs.map(([id, label]) => (
          <Button
            key={id}
            aria-pressed={mode === id}
            onClick={() => {
              change(id)
              pick(null)
            }}
          >
            {label}
          </Button>
        ))}
      </div>
      {colors.length ? (
        <>
          <div className="ph-spectrum">
            {colors.map((m) => {
              const name = (m.slot ? '槽 ' + m.slot + ' · ' : '') + (m.id ? fullName(m) : '未匹配库存')
              return (
                <Button
                  className="ph-swatch"
                  style={{ '--ph-color': m.hex }}
                  key={m.slot || m.id}
                  title={name}
                  aria-label={name}
                  aria-pressed={m === selected}
                  disabled={!m.id}
                  onClick={() => pick({ id: m.id, slot: m.slot })}
                />
              )
            })}
          </div>
          {selected ? (
            <div className="ph-chosen">
              <div>
                <b>
                  {selected.slot ? '槽 ' + selected.slot + ' · ' : ''}
                  {fullName(selected)}
                </b>
                <span>
                  {quantity(selected)} · {selected.diameter} mm
                </span>
              </div>
              {selected.available && (
                <Button className="ph-more" onClick={() => select(selected.id)}>
                  用此材料
                  <ArrowRight />
                </Button>
              )}
            </div>
          ) : (
            <p className="ph-none">料槽尚未匹配库存，请核对材料。</p>
          )}
        </>
      ) : (
        <p className="ph-none">
          {mode === 'live' ? <CloudOff /> : <Layers3 />}
          {empty}
        </p>
      )}
    </section>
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
    <div className="ph">
      <Device
        {...{
          openChat,
          profile,
          printer,
          materials,
          active,
          waitMin,
          navigate,
        }}
      />
      <div className="ph-details">
        <Jobs {...{ active, jobs, open }} go={() => navigate('queue')} />
        <Shelf {...{ data, select }} go={() => navigate('materials')} />
      </div>
    </div>
  )
}
