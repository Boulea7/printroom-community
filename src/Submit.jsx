import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  Box,
  Check,
  ChevronDown,
  Clock3,
  Download,
  FileBox,
  Globe,
  LoaderCircle,
  LockKeyhole,
  MapPin,
  MessageCircle,
  Package,
  Plus,
  RotateCcw,
  TriangleAlert,
  UploadCloud,
  X,
} from 'lucide-react'
import ModelViewer from './ModelViewer'
import {
  settingsFrom,
  formatTime,
  estimate,
  materialWarning,
  fitWarning,
  maxScale,
} from './preview-settings.mjs'
import { h3c } from './catalog.mjs'
import './Submit.css'

const nfmt = (n) => Number(n.toFixed(2)).toLocaleString('zh-CN')
const basename = (model) => model?.name?.replace(/\.[^.]+$/, '') || ''
const label = (m) => m.color + ' · ' + m.material
const size = (n) => (n >= 1048576 ? nfmt(n / 1048576) + ' MiB' : Math.ceil(n / 1024) + ' KiB')
const mass = (n) => (n >= 1000 ? nfmt(n / 1000) + ' kg' : nfmt(n) + ' g')
const dimension = (model, scale) => model?.dimensions?.map((n) => (n * scale) / 100)
const dimensionsText = (v) => v?.map(nfmt).join(' × ') + ' mm'
function InputNumber({ text, unit, value, onChange, ...props }) {
  return (
    <label className="field ps-number">
      {text}
      <span>
        <input
          type="number"
          inputMode="decimal"
          value={value}
          onChange={(e) => onChange(e.target.value === '' ? '' : Number(e.target.value))}
          {...props}
        />
        {unit && <small>{unit}</small>}
      </span>
    </label>
  )
}
function Toggle({ checked, onChange, children }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className="ps-toggle"
      onClick={() => onChange(!checked)}
    >
      <span>{children}</span>
      <i aria-hidden="true" />
    </button>
  )
}
function FileArea({ active, model, models, uploading, choose, upload, color, scale, chat, fileError }) {
  const file = useRef(null)
  const [drag, setDrag] = useState(false)
  const dims = dimension(model, scale)
  const oversize = dims?.some((d, i) => d > active.volume[i])
  const tooLarge = scale > maxScale(model, active) + 1e-7
  function handleFiles(files) {
    if (files?.length) upload(files)
  }
  return (
    <div className="panel ps-file">
      <div className="ps-head">
        <h2>模型文件</h2>
        {model && (
          <button type="button" className="btn sm" onClick={() => file.current.click()} disabled={uploading}>
            <UploadCloud />
            更换文件
          </button>
        )}
      </div>
      <p className="ps-caption">
        {active.model} · 成型空间 {dimensionsText(active.volume)}
      </p>
      <input
        hidden
        ref={file}
        type="file"
        accept=".stl,.obj,.3mf"
        onChange={(e) => {
          handleFiles(e.target.files)
          e.target.value = ''
        }}
      />
      <div
        className={'ps-stage' + (drag ? ' is-drag' : '')}
        onDragOver={(e) => {
          e.preventDefault()
          setDrag(true)
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setDrag(false)
        }}
        onDrop={(e) => {
          e.preventDefault()
          setDrag(false)
          handleFiles(e.dataTransfer.files)
        }}
      >
        {uploading ? (
          <div className="ps-drop" role="status">
            <LoaderCircle className="pv-spin" />
            <strong>正在上传并检查模型…</strong>
          </div>
        ) : model ? (
          <ModelViewer model={model} color={color} />
        ) : (
          <button className="ps-drop" type="button" onClick={() => file.current.click()}>
            <span className="ps-box">
              <Box />
              <i>
                <Plus />
              </i>
            </span>
            <strong>{drag ? '松开即可上传' : '将模型拖到这里'}</strong>
            <span>STL、OBJ 或 3MF · 单文件 ≤ 80 MiB</span>
            <span className="btn">
              <UploadCloud />
              选择文件
            </span>
          </button>
        )}
      </div>
      {fileError && (
        <div role="alert" className="ps-warn">
          <TriangleAlert />
          {fileError}
        </div>
      )}
      {model ? (
        <>
          <div className="ps-info">
            <FileBox />
            <div>
              <strong title={model.name}>{model.name}</strong>
              <small>
                {size(model.size)} · {model.triangles?.toLocaleString()} 面
              </small>
            </div>
            <a
              className="icon-btn"
              href={'/api/models/' + encodeURIComponent(model.id) + '/download'}
              download={model.name}
              aria-label="下载原始模型"
              title="下载原始模型"
            >
              <Download />
            </a>
          </div>
          {dims && (
            <div className="ps-size">
              <span>单件尺寸 · {scale}%</span>
              <strong>{dimensionsText(dims)}</strong>
            </div>
          )}
          {oversize && !tooLarge && (
            <div className="ps-warn">
              <TriangleAlert />
              当前朝向超出 {dimensionsText(active.volume)}，请在切片时转向摆放。
            </div>
          )}
          <p className="ps-caption">仅预览几何和第一种选色。实际分色、支撑与摆放由机主切片确认。</p>
        </>
      ) : (
        <p className="ps-caption">上传后仅你和机主可以下载文件。请勿上传带设备指令的切片文件。</p>
      )}
      {models.length > 0 && (
        <label className="field">
          从我的模型中选择
          <select
            value={model?.id || ''}
            onChange={(e) => choose(models.find((m) => m.id === e.target.value) || null)}
            disabled={uploading}
          >
            <option value="">选择已上传的文件</option>
            {models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} · {size(m.size)} · {m.id.slice(0, 6)}
              </option>
            ))}
          </select>
        </label>
      )}
      <button type="button" className="ps-link" onClick={chat} disabled={uploading}>
        <MessageCircle />
        {model ? '和助手调整模型或面数' : '让助手帮我建模'}
        <ArrowRight />
      </button>
    </div>
  )
}

function Materials({ active, list, selected, ids, choose, manualSlots, connected }) {
  const [expanded, setExpanded] = useState(false)
  const fits = (m) => active.slotDiameters.includes(m.diameter)
  const disabled = (m) => !ids.includes(m.id) && (!fits(m) || !m.available || !m.grams)
  const toggle = (id) => choose(ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id])
  const ordered = [...list].sort((a, b) => Boolean(b.loaded?.length) - Boolean(a.loaded?.length))
  const groupNames = [...new Set(ordered.map((m) => m.material))]
  const first = selected[0]
  return (
    <div className="ps-materials">
      <div className="ps-head">
        <h2>材料与配色</h2>
        <span className="ps-caption">
          已选 {ids.length} / {active.slotDiameters.length}
        </span>
      </div>
      {!connected ? (
        <p className="ps-warn">库存未连接，暂时不能排队。</p>
      ) : !list.length ? (
        <p>暂时没有可用材料。</p>
      ) : (
        <>
          {groupNames.map((name) => (
            <div className="ps-chips" key={name}>
              <span>{name}</span>
              <div>
                {ordered
                  .filter((m) => m.material === name)
                  .map((m) => {
                    const title = [
                      m.brand,
                      label(m),
                      mass(m.grams),
                      m.loaded?.length ? '已上机 ' + m.loaded.join('、') + ' 号' : '库存',
                      !m.verified ? '待验收' : '',
                      !fits(m) ? '线径不匹配' : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')
                    return (
                      <button
                        type="button"
                        key={m.id}
                        title={title}
                        aria-label={title}
                        aria-pressed={ids.includes(m.id)}
                        disabled={disabled(m)}
                        onClick={() => toggle(m.id)}
                      >
                        <i className="ps-dot" style={{ backgroundColor: m.hex }} />
                        {ids.includes(m.id) && <b>{ids.indexOf(m.id) + 1}</b>}
                        {!!m.loaded?.length && <em />}
                      </button>
                    )
                  })}
              </div>
            </div>
          ))}
          <div className="ps-head">
            <span className="ps-caption">可多选 · 绿点表示实机已上盘</span>
            <button
              className="ps-text"
              type="button"
              aria-expanded={expanded}
              onClick={() => setExpanded((v) => !v)}
            >
              {expanded ? '收起明细' : '按名称选择'}
              <ChevronDown />
            </button>
          </div>
          {(expanded || ids.length > 0) && (
            <div className="ps-options">
              {(expanded ? [...ordered, ...selected.filter((x) => !x)] : selected).map((m, i) => {
                if (!m) {
                  const key = expanded ? ids.filter((id, j) => !selected[j])[i - ordered.length] : ids[i]
                  return (
                    <button key={key} type="button" onClick={() => toggle(key)}>
                      移除已失效材料
                      <X />
                    </button>
                  )
                }
                const manual = manualSlots.filter((s) => s.materialId === m.id).map((s) => s.slot)
                return (
                  <button
                    key={m.id}
                    type="button"
                    disabled={disabled(m)}
                    onClick={() => toggle(m.id)}
                    aria-pressed={ids.includes(m.id)}
                  >
                    <i className="ps-dot" style={{ backgroundColor: m.hex }} />
                    <span>
                      {label(m)}{' '}
                      <small>
                        {m.loaded?.length
                          ? '已上机 ' + m.loaded.join('、') + ' 号'
                          : manual.length
                            ? '手动登记 ' + manual.join('、') + ' 号'
                            : '库存'}{' '}
                        · {m.diameter} mm{!fits(m) && ' · 线径不匹配'}
                        {m.verified ? '' : ' · 待验收'}
                      </small>
                    </span>
                    <span>{mass(m.grams)}</span>
                    {ids.includes(m.id) ? expanded ? <Check /> : <X /> : <Plus />}
                  </button>
                )
              })}
            </div>
          )}
          {first && ids.length > 1 && (
            <p className="ps-caption">第一种颜色用于预览。请在备注中标明各颜色对应的部件。</p>
          )}
        </>
      )}
    </div>
  )
}

export default function Submit({ data, api, refresh, navigate, notify, initial, setInitial }) {
  const active = data.catalog?.active || h3c
  const isH3c = active.id === 'h3c' && active.support === 'h3c'
  const [model, setModel] = useState(initial?.model || null)
  const [settings, setSettings] = useState(() => settingsFrom(initial?.settings, active))
  const [draft, setDraft] = useState(() => ({
    title: basename(initial?.model),
    private: initial?.private === true,
    delivery: initial?.delivery === 'shipping' ? 'shipping' : 'pickup',
    durationMin: '',
    ...initial?.draft,
  }))
  const [fileError, setFileError] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const lock = useRef(false),
    key = useRef({}),
    alive = useRef(true)
  const materials = data.materials || []
  const selected = settings.materialIds.map((id) => materials.find((m) => m.id === id))
  const list = data.models || []
  const models = model && !list.some((m) => m.id === model.id) ? [model, ...list] : list
  const warning =
    active.support === 'display'
      ? '当前机型仅供展示，暂不接受打印任务。'
      : fitWarning(model, settings, active) || materialWarning(selected, settings, active)
  const device = data.printer?.connected ? data.printer.state : 'offline'
  const next = data.jobs?.find((job) => job.position === 1)
  const uncertain =
    device === 'error' ||
    device === 'paused' ||
    next?.status === 'paused' ||
    (device === 'printing' && !Number.isFinite(data.printer.remainingMin) && !next)
  const wait = uncertain ? null : data.waitMin
  const queueLabel =
    wait === 0
      ? '队列空闲 · 开打待确认'
      : (device === 'offline' ? '设备离线 · ' : '') +
        (Number.isFinite(wait) ? '预计等待 ' + formatTime(wait) : '开打时间待确认')
  const duration =
    draft.durationMin ||
    (model &&
    selected.length &&
    !warning &&
    settings.layerHeight &&
    settings.scale &&
    settings.copies &&
    settings.infill !== '' &&
    settings.walls
      ? estimate(model, settings)
      : null)
  const change = (patch) => {
    setSettings((prev) => ({ ...prev, ...patch }))
    if (Object.keys(patch).some((key) => key !== 'notes')) setDraft((prev) => ({ ...prev, durationMin: '' }))
    setError('')
  }
  const edit = (patch) => {
    setDraft((prev) => ({ ...prev, ...patch }))
    setError('')
  }
  const choose = (m) => {
    setFileError('')
    setModel(m)
    edit({ title: basename(m), durationMin: '' })
  }
  const chat = () => {
    setInitial({ model, settings, draft, message: '' })
    navigate('chat')
  }
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  useEffect(() => {
    setInitial({ model, settings, draft })
  }, [model, settings, draft, setInitial])
  async function upload(files) {
    if (lock.current) return
    if (files.length !== 1) return setFileError('一次只能上传一个模型。')
    const file = files[0]
    if (!/\.(obj|stl|3mf)$/i.test(file.name) || !file.size || file.size > 80 * 1024 * 1024)
      return setFileError('请选择有效的 STL、OBJ 或 3MF 文件，大小不超过 80 MiB。')
    lock.current = true
    setBusy('upload')
    setFileError('')
    setError('')
    try {
      const body = new FormData()
      body.append('file', file)
      const { model: m } = await api('/api/models', { method: 'POST', body })
      if (alive.current) choose(m)
      await refresh().catch(() => {})
    } catch (e) {
      setFileError(e.message)
    } finally {
      lock.current = false
      setBusy('')
    }
  }
  async function submit(event) {
    event.preventDefault()
    if (lock.current) return
    const msg = !model
      ? '请先选择模型。'
      : !draft.title.trim()
        ? '请填写任务名称。'
        : !selected.length
          ? '请先选择至少一种材料。'
          : warning
    if (msg) return setError(msg)
    lock.current = true
    setBusy('submit')
    setError('')
    const body = {
      modelId: model.id,
      title: draft.title.trim(),
      private: draft.private,
      delivery: draft.delivery,
      settings,
      ...(draft.durationMin ? { durationMin: draft.durationMin } : {}),
    }
    try {
      const fingerprint = JSON.stringify(body)
      if (key.current.fingerprint !== fingerprint) key.current = { fingerprint, id: crypto.randomUUID() }
      await api('/api/jobs', { method: 'POST', body, headers: { 'Idempotency-Key': key.current.id } })
    } catch (e) {
      lock.current = false
      setBusy('')
      setError(e.message)
      return
    }
    notify('任务已加入队列，等待机主审核。')
    if (alive.current) {
      setInitial({})
      navigate('queue')
    }
    await refresh().catch(() => notify('排队成功，队列刷新失败，请稍后刷新。', 'error'))
  }
  return (
    <div className="ps-page">
      <div className="page-heading">
        <h1>提交打印</h1>
        <span className="pill">
          <Clock3 />
          {queueLabel}
        </span>
      </div>
      <form onSubmit={submit}>
        <fieldset disabled={busy === 'submit'} className="ps-columns">
          <div className="ps-left">
            <FileArea
              active={active}
              fileError={fileError}
              model={model}
              models={models}
              uploading={busy === 'upload'}
              choose={choose}
              upload={upload}
              scale={settings.scale}
              color={selected[0]?.hex}
              chat={chat}
            />
          </div>
          <div className="ps-right">
            <section className="panel">
              <Materials
                active={active}
                list={materials}
                selected={selected}
                ids={settings.materialIds}
                choose={(materialIds) => change({ materialIds })}
                manualSlots={data.manualSlots || []}
                connected={data.connected}
              />
              <hr />
              <div className="ps-head">
                <h2>打印参数</h2>
                <button
                  type="button"
                  className="ps-text"
                  onClick={() =>
                    change(settingsFrom({ materialIds: settings.materialIds, notes: settings.notes }, active))
                  }
                >
                  <RotateCcw />
                  恢复默认
                </button>
              </div>
              <div className="ps-grid">
                <label className="field">
                  喷嘴直径
                  <select
                    value={settings.nozzle}
                    onChange={(e) => {
                      const nozzle = +e.target.value
                      change({
                        nozzle,
                        layerHeight: Math.min(settings.layerHeight || 0.2, Number((nozzle * 0.8).toFixed(2))),
                      })
                    }}
                  >
                    {!active.nozzles.includes(settings.nozzle) && (
                      <option value={settings.nozzle} disabled>
                        请重新选择
                      </option>
                    )}
                    {active.nozzles.map((n) => (
                      <option key={n} value={n}>
                        {n} mm{isH3c && n === 0.4 ? ' · 标配' : ''}
                      </option>
                    ))}
                  </select>
                </label>
                <InputNumber
                  text="层高"
                  unit="mm"
                  value={settings.layerHeight}
                  min={0.04}
                  max={Math.min(0.48, +(0.8 * settings.nozzle).toFixed(2))}
                  step="any"
                  required
                  onChange={(layerHeight) => change({ layerHeight })}
                />
                <InputNumber
                  text="填充"
                  unit="%"
                  min={0}
                  max={100}
                  step="any"
                  required
                  value={settings.infill}
                  onChange={(infill) => change({ infill })}
                />
                <InputNumber
                  text="墙层数"
                  unit="层"
                  min={1}
                  max={20}
                  required
                  value={settings.walls}
                  onChange={(walls) => change({ walls })}
                />
                <InputNumber
                  text="缩放比例"
                  unit="%"
                  min={1}
                  max={1000}
                  step="any"
                  required
                  value={settings.scale}
                  onChange={(scale) => change({ scale })}
                />
                <InputNumber
                  text="打印数量"
                  unit="件"
                  min={1}
                  max={100}
                  required
                  value={settings.copies}
                  onChange={(copies) => change({ copies })}
                />
              </div>
              <Toggle checked={settings.supports} onChange={(supports) => change({ supports })}>
                添加支撑
              </Toggle>
              {isH3c && settings.nozzle !== 0.4 && (
                <p className="ps-caption">非标配口径，提交后需机主核对可用喷嘴。</p>
              )}
              {warning && (
                <div className="ps-warn" role="alert">
                  <TriangleAlert />
                  {warning}
                </div>
              )}
            </section>
            <section className="panel">
              <div className="ps-head">
                <h2>任务信息</h2>
                <span className="ps-caption">
                  {draft.private ? (
                    <>
                      <LockKeyhole /> 私密
                    </>
                  ) : (
                    <>
                      <Globe /> 成员可见
                    </>
                  )}
                </span>
              </div>
              <label className="field">
                任务名称
                <input
                  required
                  maxLength={120}
                  placeholder="选择模型后自动填写"
                  value={draft.title}
                  onChange={(e) => edit({ title: e.target.value })}
                />
              </label>
              <Toggle checked={draft.private} onChange={(v) => edit({ private: v })}>
                私密打印
              </Toggle>
              <p className="ps-caption">
                {draft.private
                  ? '其他成员仅见排队占位与时间，机主仍可查看处理。'
                  : '其他成员可查看任务名和参数。请勿填写住址或联系方式。'}
              </p>
              <div role="group" aria-label="交付方式" className="ps-collect">
                <button
                  type="button"
                  aria-pressed={draft.delivery === 'pickup'}
                  onClick={() => edit({ delivery: 'pickup' })}
                >
                  <MapPin />
                  {import.meta.env.VITE_PRINTROOM_PICKUP || '本地自取'}
                </button>
                <button
                  type="button"
                  aria-pressed={draft.delivery === 'shipping'}
                  onClick={() => edit({ delivery: 'shipping' })}
                >
                  <Package />
                  希望寄送
                </button>
              </div>
              {draft.delivery === 'shipping' && (
                <p className="ps-caption">仅登记意向，收件地址和费用请另与机主确认。</p>
              )}
              <label className="field">
                打印备注
                <textarea
                  value={settings.notes}
                  maxLength={2000}
                  rows={2}
                  placeholder="例如，主体灰色，顶面文字白色"
                  onChange={(e) => change({ notes: e.target.value })}
                />
              </label>
              <InputNumber
                text="切片时长（选填，含全部份数）"
                placeholder="有切片结果时填写"
                min={1}
                max={43200}
                unit="分钟"
                value={draft.durationMin}
                onChange={(durationMin) => edit({ durationMin })}
              />
              <hr />
              <div className="ps-summary">
                <span>
                  {wait === 0 ? (
                    '队列空闲'
                  ) : (
                    <>
                      预计等待 <b>{formatTime(wait)}</b>
                    </>
                  )}
                </span>
                <span>
                  {draft.durationMin ? '切片用时' : '粗估用时'} <b>{formatTime(duration)}</b>
                </span>
              </div>
              <p className="ps-caption">
                {!draft.durationMin && '按尺寸、份数与参数粗估，未计入机型速度差异，以实际切片为准。'}
                {device === 'offline'
                  ? '设备离线，可先排队，开打时间由机主确认。'
                  : next?.status === 'awaiting_clear'
                    ? '上一件等待取件，清台后才能开打。'
                    : uncertain
                      ? '设备状态待确认，恢复后会重新估算。'
                      : '机主审核、取件清台会影响开打时间。'}
              </p>
              {error && (
                <div role="alert" className="ps-warn">
                  <TriangleAlert />
                  {error}
                </div>
              )}
              <button
                type="submit"
                className="btn primary ps-send"
                disabled={!!busy || !model || !selected.length || !data.connected || !!warning}
              >
                {busy === 'submit' ? (
                  <>
                    <LoaderCircle className="pv-spin" />
                    正在提交…
                  </>
                ) : (
                  <>
                    加入打印队列
                    <ArrowRight />
                  </>
                )}
              </button>
              {!model || !selected.length ? (
                <span className="ps-caption ps-hint">
                  {!model ? '先上传或选择一个模型' : '请选择至少一种材料'}
                </span>
              ) : null}
            </section>
          </div>
        </fieldset>
      </form>
    </div>
  )
}
