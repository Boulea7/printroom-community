import { useState, useEffect, useRef } from 'react'
import {
  BookOpen,
  ArrowUpRight,
  Check,
  ChevronDown,
  PencilLine,
  Search,
  X,
  Wrench,
  MessageCircle,
  SlidersHorizontal,
  PackageOpen,
  RefreshCw,
} from 'lucide-react'
import { filaments, filamentTiers } from './filaments.mjs'
import { SegmentedControl } from './ui/SegmentedControl'
import Reel from './Reel.jsx'
import { h3c } from './catalog.mjs'
import './Materials.css'

const suggested = [
  ['水口钳', '分段剪掉支撑，预留少量余边。'],
  ['护目镜', '剪支撑或修边时防止碎片飞溅。'],
  ['密封袋', '收好开封暂时不用的料卷。'],
  ['干燥剂', '配合密封袋保存，受潮后仍需烘干。'],
  ['锉刀', '需要修整边缘再选细齿什锦锉。'],
  ['数显卡尺', '先量配合尺寸，再印截面试配。'],
]
const stamp = (value) =>
  value &&
  new Date(value).toLocaleString('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
const grams = (n) => (n >= 1000 && n % 10 === 0 ? n / 1000 + ' kg' : n + ' g')
const normalized = (value) => value.normalize('NFKC').toLowerCase().replace(/\s/g, '')
const itemLabel = (m) => m.brand + ' ' + m.material + ' · ' + m.color
const slotLabel = (i) => String(i).padStart(2, '0')
const find = (items, id) => items.find((m) => m.id === id)
const slotMap = (rows) => Object.fromEntries(rows.map((s) => [s.slot, s.materialId]))

const colorName = (m) => (m.color.length === 1 ? m.color + '色' : m.color)

function Slots({ user, data, api, refresh, notify, select, selected }) {
  const { materials = [], manualSlots = [], liveSlots = [], manualUpdatedAt, printer } = data
  const device = data.catalog?.active ?? h3c
  const direct = device.id === 'h3c' && device.support === 'h3c'
  const diameters = device.slotDiameters
  const numbers = diameters.map((_, index) => index + 1)
  const [editor, setEditor] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const manual = slotMap(manualSlots)
  const live = slotMap(liveSlots)
  for (const item of materials) for (const n of item.loaded) live[n] = item.id
  const edit = () => {
    setError('')
    setEditor({ slots: manual, version: manualUpdatedAt ?? null })
  }
  async function save() {
    setSaving(true)
    setError('')
    try {
      const slots = numbers
        .filter((n) => editor.slots[n])
        .map((slot) => ({ slot, materialId: editor.slots[slot] }))
      await api('/api/admin/slots', {
        method: 'PUT',
        body: { slots, deviceId: device.id, manualUpdatedAt: editor.version },
      })
      setEditor(null)
      notify('已保存手动登记')
      await refresh()
    } catch (e) {
      if (editor) setError(e.message)
      notify(e.message, 'error')
    } finally {
      setSaving(false)
    }
  }
  return (
    <section className="panel mat-slots">
      <div className="mat-between">
        <div>
          <h2>
            {direct ? 'AMS 3H' : device.model + ' · 料槽'}{' '}
            <span className="muted">/ {slotLabel(numbers.length)}</span>
          </h2>
          <p className="muted">
            {!direct
              ? device.support === 'display'
                ? '仅供展示'
                : '手动模式，未同步实机槽位'
              : printer?.connected
                ? liveSlots.length
                  ? '以设备上报为准'
                  : '已连接，尚无槽位数据'
                : '设备离线，实际装载未知'}
            {manualUpdatedAt && ' · 手动登记于 ' + stamp(manualUpdatedAt)}
          </p>
        </div>
        {device.support !== 'display' && user?.role === 'admin' && !editor && (
          <button className="btn sm" disabled={!data.connected} onClick={edit}>
            <PencilLine />
            登记料槽
          </button>
        )}
      </div>
      {!editor ? (
        <div className="mat-rail" style={{ '--mat-slots': numbers.length }}>
          {numbers.map((n) => {
            const reported = Object.hasOwn(live, n)
            const m = find(materials, reported ? live[n] : manual[n])
            const other = find(materials, manual[n])
            const conflict = reported && manual[n] && live[n] !== manual[n]
            const title = m
              ? itemLabel(m)
              : reported
                ? '设备未匹配到库存'
                : manual[n]
                  ? '手动记录已失效'
                  : '无记录'
            return (
              <button
                className="mat-slot"
                key={n}
                disabled={!m?.available}
                aria-pressed={!!m && selected.some((item) => item.id === m.id)}
                title={title}
                onClick={() => select(m.id)}
                aria-label={n + ' 号 · ' + title + (reported ? ' · 设备上报' : m ? ' · 手动登记' : '')}
              >
                <span className="mat-slot-n">{slotLabel(n)}</span>
                <span className={'mat-wire' + (m ? ' has-color' : '')} style={{ '--wire': m?.hex }} />
                <strong>{m ? colorName(m) : reported ? '未匹配' : manual[n] ? '待更新' : '未知'}</strong>
                <small>{m?.material || diameters[n - 1] + ' mm'}</small>
                <span className="mat-source">{reported ? '设备上报' : m ? '手动登记' : '—'}</span>
                {conflict && <small>登记为{other?.color ?? '已失效'}</small>}
              </button>
            )
          })}
        </div>
      ) : (
        <div className="mat-editor">
          <div className="mat-fields">
            {numbers.map((n) => (
              <label className="field" key={n}>
                槽位 {slotLabel(n)} · {diameters[n - 1]} mm
                <select
                  value={editor.slots[n] || ''}
                  onChange={(e) => setEditor({ ...editor, slots: { ...editor.slots, [n]: e.target.value } })}
                >
                  <option value="">未登记</option>
                  {editor.slots[n] && !find(materials, editor.slots[n]) && (
                    <option disabled value={editor.slots[n]}>
                      库存已变，请重选
                    </option>
                  )}
                  {materials
                    .filter((m) => m.available && m.diameter === diameters[n - 1])
                    .map((m) => (
                      <option value={m.id} key={m.id}>
                        {itemLabel(m)} · {grams(m.grams)}
                        {!m.verified ? '（待核）' : ''}
                      </option>
                    ))}
                </select>
              </label>
            ))}
          </div>
          {error && <p role="alert">{error}</p>}
          <div className="mat-save">
            <button className="btn sm" disabled={saving} onClick={() => setEditor(null)}>
              取消
            </button>
            <button className="btn sm primary" disabled={saving} onClick={save}>
              {saving ? '保存中…' : '保存登记'}
            </button>
          </div>
        </div>
      )}
      <p className="mat-foot muted">
        {direct ? '8 号为 2.85 mm TPU 直入位。' : device.note} 手动登记仅供备料参考，不会改变机器设置。
      </p>
    </section>
  )
}

function ToolList({ tools }) {
  const missing = suggested.filter(
    ([name]) =>
      !tools.some(
        (t) =>
          t.name === name ||
          (name === '数显卡尺' && t.name.includes('卡尺')) ||
          (name === '锉刀' && t.name === '什锦锉'),
      ),
  )
  return (
    <details className="mat-tools panel">
      <summary>
        <Wrench />
        设备与工具 <span className="muted">已登记 {tools.length} 款</span>
        <ChevronDown />
      </summary>
      <div className="mat-tools-grid">
        <div>
          <h3>工作台清单</h3>
          {tools.length === 0 && <p className="muted">暂无已登记工具</p>}
          {tools.map((t) => (
            <div className="mat-tool" key={t.name}>
              <span>
                {t.name} × {t.count}
              </span>
              <small>{t.verified ? '已核对' : '待核对'}</small>
            </div>
          ))}
        </div>
        <div>
          <h3>可选工具 · 未登记</h3>
          {missing.length === 0 && <p className="muted">建议工具均已登记</p>}
          {missing.map(([name, why]) => (
            <div key={name} className="mat-tool">
              <span>{name}</span>
              <small>{why}</small>
            </div>
          ))}
        </div>
      </div>
    </details>
  )
}

function FilamentGuide({ device, item, onApply, navigate, ask }) {
  const [choice, setChoice] = useState(() => {
    if (!item) return filaments[0]?.id ?? ''
    return (
      filaments.find(
        (f) =>
          f.material === item.material &&
          f.diameter === item.diameter &&
          (!f.brand || f.brand === item.brand),
      )?.id ?? ''
    )
  })
  const template = filaments.find(
    (f) =>
      f.id === choice &&
      (!item ||
        (item.material === f.material &&
          item.diameter === f.diameter &&
          (!f.brand || f.brand === item.brand))),
  )
  function choose(id) {
    setChoice(id)
    const next = filaments.find((f) => f.id === id)
    if (next && onApply) onApply(next)
  }
  const quick = filaments.filter((f) => f.tier === '常用')
  return (
    <div className="mat-library">
      <label className="field">
        {onApply ? '快捷填入材料' : '选择材料了解用途'}
        <select value={template?.id || ''} onChange={(e) => choose(e.target.value)}>
          {onApply && <option value="">手动填写 · 保留现有内容</option>}
          {filamentTiers.map((t) => (
            <optgroup key={t} label={t}>
              {filaments
                .filter((f) => f.tier === t)
                .map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.brand || '通用'} · {f.material} · {f.diameter} mm
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      </label>
      <div className="mat-quick">
        {quick.map((f) => (
          <button type="button" key={f.id} onClick={() => choose(f.id)} aria-pressed={template?.id === f.id}>
            {f.material}
          </button>
        ))}
      </div>
      <p className="muted">
        {onApply
          ? '模板只预填材料、线径和适用品牌。可直接手改，颜色和净重请核对包装。'
          : '仅供选材参考。实际可选颜色和余量以在库清单为准。'}
      </p>
      {template && (
        <div className="mat-reference" aria-live="polite">
          <div>
            <h3>
              {template.material} · {template.diameter} mm
            </h3>
            <p>{template.use}</p>
            <p className="muted">{template.advice}</p>
          </div>
          <div>
            <h3>
              {device.slotDiameters.includes(template.diameter) ? '开打前核对' : '当前机型未配置该线径'}
            </h3>
            <p>{template.compatibility}</p>
            <p className="muted">{template.risk}</p>
          </div>
        </div>
      )}
      {!onApply && (
        <div className="mat-quick">
          {template?.source?.startsWith('https://') && (
            <a href={template.source} rel="noreferrer" target="_blank">
              参考来源 <ArrowUpRight />
            </a>
          )}
          {template && (
            <button
              type="button"
              onClick={() => ask(template.material + ' 的用途有哪些？请说明线径、料路要求与打印注意事项。')}
            >
              <MessageCircle />
              问这种材料
            </button>
          )}
          <button type="button" onClick={() => navigate('guide')}>
            使用指南 <ArrowUpRight />
          </button>
        </div>
      )}
    </div>
  )
}

function Refill({ item, onApply, open, setOpen }) {
  const [rolls, setRolls] = useState('1')
  const [weight, setWeight] = useState('')

  const total = Number((Number(item.grams) + Number(weight) * Number(rolls)).toFixed(2))
  const count = Number(item.rolls) + Number(rolls)
  const valid =
    Number.isInteger(Number(rolls)) &&
    Number(rolls) > 0 &&
    count <= 100000 &&
    Number(weight) > 0 &&
    Number(weight) === Number(Number(weight).toFixed(2)) &&
    total < 1e8
  if (!open)
    return (
      <div className="mat-quick">
        <button type="button" onClick={() => setOpen(true)}>
          同款补货
        </button>
      </div>
    )
  return (
    <div className="mat-refill">
      <div className="mat-fields">
        <label className="field">
          补货卷数
          <input type="number" min="1" step="1" value={rolls} onChange={(e) => setRolls(e.target.value)} />
        </label>
        <label className="field">
          单卷净重（g）
          <input
            type="number"
            min="0.01"
            step="0.01"
            placeholder="核对包装，不含料盘"
            value={weight}
            onChange={(e) => setWeight(e.target.value)}
          />
        </label>
      </div>
      <p className="muted" aria-live="polite">
        {valid
          ? '补货后共 ' + count + ' 卷 · ' + grams(total) + '。请核对包装和共享状态后保存。'
          : '填写同款同规格耗材的卷数与单卷净重。'}
      </p>
      <div className="mat-save">
        <button
          type="button"
          className="btn sm"
          disabled={!valid}
          onClick={() => {
            onApply({ rolls: count, grams: total, verified: false })
            setOpen(false)
            setWeight('')
            setRolls('1')
          }}
        >
          填入合计
        </button>
        <button type="button" className="btn sm" onClick={() => setOpen(false)}>
          收起
        </button>
      </div>
    </div>
  )
}

function InventoryManager({ api, notify, refresh, data }) {
  const [catalog, setCatalog] = useState(null)
  const [refilling, setRefilling] = useState(false)
  const [draft, setDraft] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function load() {
    setBusy(true)
    setError('')
    try {
      setCatalog(await api('/api/admin/inventory'))
    } catch (e) {
      notify(e.message, 'error')
    } finally {
      setBusy(false)
    }
  }
  function edit(kind, item) {
    setRefilling(false)
    setError('')
    const blank =
      kind === 'material'
        ? {
            brand: '',
            material: '',
            color: '',
            hex: '#818181',
            diameter: 1.75,
            rolls: 1,
            grams: '',
            pack: '带盘',
          }
        : { name: '', category: '', count: 1 }
    setDraft({ kind, item: item ?? { ...blank, active: true, verified: false } })
  }
  async function submit(e) {
    e.preventDefault()
    if (busy || refilling) return
    setBusy(true)
    setError('')
    try {
      const updated = await api('/api/admin/inventory', { method: 'POST', body: draft })
      setCatalog(updated)
      setDraft(null)
      notify('库存已保存')
      await refresh()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  function field(key) {
    return {
      value: draft.item[key],
      onChange: (e) => {
        const value = e.target.value
        const numeric = ['diameter', 'grams', 'rolls', 'count'].includes(key)
        setDraft({
          ...draft,
          item: { ...draft.item, [key]: numeric && value !== '' ? Number(value) : value },
        })
      },
    }
  }
  function applyTemplate(f) {
    setDraft({
      ...draft,
      item: {
        ...draft.item,
        material: f.material,
        diameter: f.diameter,
        brand: f.brand || draft.item.brand,
        verified: false,
      },
    })
  }
  if (!catalog)
    return (
      <div className="mat-manage-start">
        <button className="btn sm" onClick={load} disabled={busy}>
          <PencilLine />
          {busy ? '读取中…' : '管理库存'}
        </button>
      </div>
    )
  const tool = draft?.kind === 'tool'
  return (
    <section className="panel mat-manage">
      <div className="mat-between">
        <h2>{draft ? (draft.item.id ? '编辑' : '新增') + (tool ? '工具' : '耗材') : '管理库存'}</h2>
        {!draft && (
          <button aria-label="关闭库存管理" className="icon-btn" onClick={() => setCatalog(null)}>
            <X />
          </button>
        )}
      </div>
      {!draft ? (
        <>
          <div className="mat-save">
            <button className="btn sm primary" onClick={() => edit('material')}>
              新增耗材
            </button>
            <button className="btn sm" onClick={() => edit('tool')}>
              新增工具
            </button>
            <button className="btn sm" onClick={load} disabled={busy}>
              刷新清单
            </button>
          </div>
          <p className="muted">已启用且有余量的条目对所有登录成员可见。同款补货请直接更新原记录。</p>
          <div className="mat-manage-list">
            {[
              ['material', catalog.materials],
              ['tool', catalog.tools],
            ].map(([kind, items]) =>
              items.map((i) => (
                <button key={i.id} type="button" disabled={busy} onClick={() => edit(kind, i)}>
                  <span>
                    {kind === 'material'
                      ? itemLabel(i) + ' · ' + i.diameter + ' mm'
                      : i.category + ' · ' + i.name}
                  </span>
                  <span>
                    {!i.active
                      ? '已停用'
                      : kind === 'material'
                        ? i.rolls + ' 卷 · ' + grams(i.grams)
                        : i.count + ' 件'}{' '}
                    <PencilLine size={15} />
                  </span>
                </button>
              )),
            )}
          </div>
        </>
      ) : (
        <form onSubmit={submit}>
          {!tool && (
            <FilamentGuide device={data.catalog?.active ?? h3c} item={draft.item} onApply={applyTemplate} />
          )}
          {!tool && draft.item.id && (
            <Refill
              item={draft.item}
              open={refilling}
              setOpen={setRefilling}
              onApply={(values) => setDraft({ ...draft, item: { ...draft.item, ...values } })}
            />
          )}
          <div className="mat-fields">
            {tool ? (
              <>
                <label className="field">
                  工具名称
                  <input required maxLength={64} placeholder="如 水口钳" {...field('name')} />
                </label>
                <label className="field">
                  类别
                  <input required maxLength={64} placeholder="如 后处理" {...field('category')} />
                </label>
                <label className="field">
                  数量
                  <input required type="number" min="0" max="100000" {...field('count')} />
                </label>
              </>
            ) : (
              <>
                <label className="field">
                  品牌
                  <input required maxLength={64} placeholder="如 拓竹" {...field('brand')} />
                </label>
                <label className="field">
                  材料系列
                  <input required maxLength={64} placeholder="如 PLA Basic" {...field('material')} />
                </label>
                <label className="field">
                  颜色名称
                  <input required maxLength={64} placeholder="如 灰" {...field('color')} />
                </label>
                <label className="field">
                  示意色值
                  <input type="color" {...field('hex')} />
                </label>
                <label className="field">
                  线径（mm）
                  <select {...field('diameter')}>
                    <option>1.75</option>
                    <option>2.85</option>
                  </select>
                </label>
                <label className="field">
                  包装
                  <select {...field('pack')}>
                    {['带盘', '补充装', '待核盘', '混合包装'].map((p) => (
                      <option key={p}>{p}</option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  在库卷数
                  <input type="number" required min="0" max="100000" {...field('rolls')} />
                </label>
                <label className="field">
                  合计余量（g）
                  <input
                    type="number"
                    required
                    min="0"
                    step="0.01"
                    max="99999999.99"
                    placeholder="不含料盘"
                    {...field('grams')}
                  />
                </label>
              </>
            )}
            <label className="field">
              核对状态
              <select
                value={String(draft.item.verified)}
                onChange={(e) =>
                  setDraft({ ...draft, item: { ...draft.item, verified: e.target.value === 'true' } })
                }
              >
                <option value="false">待核对</option>
                <option value="true">已核对</option>
              </select>
            </label>
            <label className="field">
              共享状态
              <select
                value={String(draft.item.active)}
                onChange={(e) =>
                  setDraft({ ...draft, item: { ...draft.item, active: e.target.value === 'true' } })
                }
              >
                <option value="true">启用</option>
                <option value="false">停用</option>
              </select>
            </label>
          </div>
          <p className="muted">
            {tool
              ? '数量为零或停用后仅管理员可见。'
              : '用尽请将卷数与余量同时清零。停用、变更款式或卷数不足时将一并撤销该款手动槽位登记。'}
          </p>
          {error && <p role="alert">{error}</p>}
          <div className="mat-save">
            <button type="button" className="btn sm" disabled={busy} onClick={() => setDraft(null)}>
              取消
            </button>
            <button type="submit" disabled={busy || refilling} className="btn sm primary">
              {busy ? '保存中…' : '保存库存'}
            </button>
          </div>
        </form>
      )}
    </section>
  )
}

// Adapted from affectUI FilterMenu, MIT, see ui/LICENSE.affect.
// Keep the grouped selection + removable chips. Native checkboxes handle key navigation.
const groups = [
  { id: 'verification', label: '实物', options: ['已核对', '待核对'] },
  { id: 'pack', label: '包装', options: ['带盘', '补充装', '混合包装', '待核盘'] },
  { id: 'diameter', label: '线径', options: ['1.75 mm', '2.85 mm'] },
]
function FilterMenu({ value: picked, onChange: commit, open, reset }) {
  const pickedIn = (g) => (Array.isArray(picked[g]) ? picked[g] : [])
  const isOn = (g, o) => pickedIn(g).includes(o)
  const toggle = (g, o) => {
    const cur = pickedIn(g)
    commit({ ...picked, [g]: cur.includes(o) ? cur.filter((x) => x !== o) : [...cur, o] })
  }
  const chips = groups.flatMap((g) =>
    g.options.filter((o) => isOn(g.id, o)).map((o) => ({ group: g.id, label: o })),
  )
  return (
    <>
      {open && (
        <div className="mat-groups" id="mat-facets">
          {groups.map((g) => (
            <fieldset key={g.id}>
              <legend>{g.label}</legend>
              {g.options.map((o) => (
                <label key={o}>
                  <input type="checkbox" checked={isOn(g.id, o)} onChange={() => toggle(g.id, o)} />
                  {o}
                </label>
              ))}
            </fieldset>
          ))}
          <button className="btn sm" onClick={reset}>
            重置全部
          </button>
        </div>
      )}
      {!open && chips.length > 0 && (
        <div className="mat-quick mat-chips">
          {chips.map((c) => (
            <button
              key={c.group + c.label}
              aria-label={'移除筛选 ' + c.label}
              onClick={() => toggle(c.group, c.label)}
            >
              {c.label}
              <X />
            </button>
          ))}
          <button onClick={() => commit({})}>清空条件</button>
        </div>
      )}
    </>
  )
}

// Arc UI EmptyState (MIT, ui/LICENSE.arc). Use CSS to avoid loading an animation runtime.
function EmptyState({ title, description, action, icon, label }) {
  const glyph = icon ?? <PackageOpen width={24} height={24} strokeWidth={1.5} />
  return (
    <section className="mat-empty panel" role="status" aria-label={label}>
      <div className="mat-empty-icon" aria-hidden="true">
        {glyph}
      </div>
      <h3 key={title}>{title}</h3>
      <p className="muted">{description}</p>
      {action && <div className="mat-empty-actions">{action}</div>}
    </section>
  )
}

function fitsFacets(m, facets) {
  const values = {
    verification: m.verified ? '已核对' : '待核对',
    pack: m.pack,
    diameter: m.diameter + ' mm',
  }
  return groups.every((g) => !facets[g.id]?.length || facets[g.id].includes(values[g.id]))
}

export default function Materials(props) {
  const { data, navigate, initial, setInitial, notify, refresh } = props
  const { materials = [], tools = [], connected, updatedAt } = data
  const [query, setQuery] = useState(() =>
    typeof initial?.materialQuery === 'string' ? initial.materialQuery : '',
  )
  useEffect(() => {
    if (typeof initial?.materialQuery === 'string')
      setInitial((previous) => ({ ...previous, materialQuery: undefined }))
  }, [initial?.materialQuery, setInitial])
  const [type, setType] = useState('')
  const [selection, setSelection] = useState([])
  const tray = useRef(null)
  useEffect(() => {
    if (tray.current) tray.current.scrollLeft = tray.current.scrollWidth
  }, [selection.at(-1)])
  const [source, setSource] = useState('全库存')
  const [facets, setFacets] = useState({})
  const [advanced, setAdvanced] = useState(false)
  const reset = () => {
    setQuery('')
    setType('')
    setSource('全库存')
    setFacets({})
  }
  const count = Object.values(facets).flat().length
  const terms = query
    .trim()
    .split(/[，,、\s]+/)
    .map(normalized)
    .filter(Boolean)
  const live = new Set((data.liveSlots || []).map((s) => s.slot))
  const manuals = (data.manualSlots || []).filter((s) => !live.has(s.slot))
  const manualIds = new Set(manuals.map((s) => s.materialId))
  const [busy, setBusy] = useState(false)
  const device = data.catalog?.active ?? h3c
  const selected = selection.map((id) => find(materials, id)).filter((m) => m?.available)
  useEffect(() => {
    if (connected && selected.length < selection.length) {
      setSelection(selected.map((m) => m.id))
      notify('部分已选耗材不可用，请核对配色。', 'error')
    }
  }, [connected, selected.length, selection.length, notify])
  const types = [...new Set(materials.map((m) => m.material))]
  const activeType = types.includes(type) ? type : ''
  const shown = materials.filter((m) => {
    if (
      !fitsFacets(m, facets) ||
      (source === '实机上盘' && !m.loaded.length) ||
      (source === '手动登记' && !manualIds.has(m.id)) ||
      (source === '已选' && !selected.some((x) => x.id === m.id))
    )
      return false
    if (activeType && activeType !== m.material) return false
    if (!terms.length) return true
    const alias =
      m.material === 'PLA Palette'
        ? '调色盘 CMYKW ' + ({ 青: '蓝色 cyan', 品红: '粉色 magenta', 半透黑: '黑色' }[m.color] || '')
        : ''
    const haystack = normalized(
      [itemLabel(m), colorName(m), m.hex, m.diameter + ' mm', m.pack, alias].join(' '),
    )
    return terms.every((t) => haystack.includes(t))
  })
  function select(id) {
    const ids = selected.map((m) => m.id)
    if (ids.includes(id)) {
      if (ids.length === 1 && source === '已选') setSource('全库存')
      return setSelection(ids.filter((v) => v !== id))
    }
    const m = find(materials, id)
    if (!m?.available) return notify('耗材已不可用，请刷新库存', 'error')
    if (
      selected.filter((v) => v.diameter === m.diameter).length >=
      device.slotDiameters.filter((d) => d === m.diameter).length
    ) {
      return notify('当前设备的该线径槽位已选满', 'error')
    }
    setSelection([...ids, id])
  }
  function ask(text, items = []) {
    setInitial((prev) => ({
      ...prev,
      chatDraft: { text },
      ...(items.length ? { settings: { ...prev?.settings, materialIds: items.map((m) => m.id) } } : {}),
    }))
    navigate('chat')
  }
  const askPalette = () =>
    ask(
      selected.map(itemLabel).join('、') +
        (selected.length > 1
          ? '，请对比这些材料的用途和搭配注意事项。'
          : '，请介绍这款材料的用途、进料要求和打印注意事项。'),
      selected,
    )
  function submit() {
    setInitial({
      ...initial,
      draft: { ...initial?.draft, durationMin: '' },
      settings: { ...initial?.settings, materialIds: selected.map((m) => m.id) },
    })
    navigate('submit')
  }
  async function reload() {
    setBusy(true)
    try {
      await refresh()
    } catch (e) {
      notify(e.message, 'error')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="mat-page">
      <div className="page-heading">
        <div>
          <h1>耗材与工具</h1>
          <p className="muted">
            {connected
              ? materials.length +
                ' 款 · ' +
                materials.reduce((n, m) => n + m.rolls, 0) +
                ' 卷' +
                (updatedAt ? ' · 账本更新于 ' + stamp(updatedAt) : '')
              : '共享库存暂未连接'}
          </p>
        </div>
        <button className="icon-btn" aria-label="刷新库存" disabled={busy} onClick={reload}>
          <RefreshCw className={busy ? 'mat-spin' : ''} />
        </button>
      </div>
      {props.user?.role === 'admin' && data.inventoryMode === 'local' && <InventoryManager {...props} />}
      <Slots key={device.id} {...props} select={select} selected={selected} />
      <div className="mat-between mat-sources">
        <SegmentedControl
          label="按装载状态筛选"
          value={source}
          options={['全库存', '实机上盘', '手动登记', '已选']}
          onChange={(next) => {
            if (next === '已选') {
              setFacets({})
              setQuery('')
              setType('')
            }
            setSource(next)
          }}
        />
        <button className="btn sm" onClick={() => ask('现在有哪些颜色可以打印？哪些已经上盘？')}>
          <MessageCircle />
          对话选材
        </button>
      </div>
      <div className="mat-filter">
        <div className="mat-types">
          {['', ...types].map((t) => (
            <button key={t} aria-pressed={activeType === t} onClick={() => setType(t)}>
              {t || '全部'}
            </button>
          ))}
        </div>
        <div className="mat-search-wrap">
          <label className="mat-search">
            <Search />
            <input
              type="search"
              aria-label="搜索耗材"
              placeholder="搜索颜色、品牌或线径"
              maxLength={100}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <button
            className="btn sm mat-more"
            aria-expanded={advanced}
            aria-controls={advanced ? 'mat-facets' : undefined}
            onClick={() => setAdvanced(!advanced)}
          >
            <SlidersHorizontal />
            筛选{count ? ' · ' + count : ''}
          </button>
        </div>
      </div>
      <FilterMenu value={facets} onChange={setFacets} open={advanced} reset={reset} />
      <p className="muted mat-note">
        <span aria-live="polite">
          {shown.length} 款 · {grams(shown.reduce((n, m) => n + m.grams, 0))}
        </span>
        　可多选配色。账面余量未扣排队用料，未验收的卷仅供预排。
      </p>
      <div className="mat-grid">
        {shown.map((m) => {
          const picked = selected.some((v) => v.id === m.id)
          const manual = manuals.filter((s) => s.materialId === m.id).map((s) => s.slot)
          return (
            <button
              key={m.id}
              type="button"
              className="mat-card"
              aria-pressed={picked}
              onClick={() => select(m.id)}
              disabled={!m.available}
            >
              <div className="mat-between">
                <span className="mat-sub">{m.material}</span>
                <span className="mat-check">{picked && <Check size={14} />}</span>
              </div>
              <Reel hex={m.hex} refill={m.pack === '补充装'} />
              <div className="mat-between">
                <strong className="mat-name">
                  <i style={{ background: m.hex }} />
                  {colorName(m)}
                </strong>
                <span className="mat-amount">{grams(m.grams)}</span>
              </div>
              <span className="mat-sub">
                {m.brand} · {m.diameter} mm · {m.rolls} 卷
              </span>
              <span className="mat-sub">
                {m.pack}
                {m.verified ? ' · 已核对' : ' · 待核对'}
              </span>
              <span className="mat-status">
                {!m.available
                  ? device.support === 'display'
                    ? '设备仅展示'
                    : '线径不适配'
                  : m.loaded.length
                    ? '实机 ' +
                      m.loaded.join(' / ') +
                      ' 号' +
                      (manual.length ? ' · 手记 ' + manual.join(' / ') + ' 号' : '')
                    : manual.length
                      ? '手记 ' + manual.join(' / ') + ' 号'
                      : '在库'}
              </span>
            </button>
          )
        })}
      </div>
      {!shown.length && (
        <EmptyState
          label="库存结果"
          title={
            !connected
              ? '暂时读不到库存'
              : !materials.length
                ? '尚无在库耗材'
                : source === '实机上盘' && !data.printer?.connected
                  ? '设备离线，无法确认上盘'
                  : source === '已选' && !selected.length
                    ? '还没选择颜色'
                    : '没有匹配的耗材'
          }
          description={
            !connected
              ? '请联系机主核对账本连接。原登记保持不变。'
              : !materials.length
                ? '有余量的料卷会显示在这里。可以先了解材料特性。'
                : source === '实机上盘'
                  ? '手动登记与库存不能证明已经装载。也可以先按库存预排。'
                  : '试试其他颜色，或重置筛选条件。'
          }
          action={
            <>
              {' '}
              {materials.length > 0 && (
                <button className="btn sm" onClick={reset}>
                  查看全部库存
                </button>
              )}
              <button className="btn sm" onClick={() => ask('PLA、PETG 和 TPU 该怎么选？')}>
                <MessageCircle />
                问选材建议
              </button>
            </>
          }
        />
      )}
      <details className="mat-tools panel">
        <summary>
          <BookOpen />
          常用材料参考 <span className="muted">{filaments.length} 款 · 非库存</span>
          <ChevronDown />
        </summary>
        <FilamentGuide device={device} navigate={navigate} ask={ask} />
      </details>
      <ToolList tools={tools} />
      {selected.length > 0 && (
        <div className="mat-tray" role="region" aria-label="当前配色">
          <div className="mat-palette" aria-hidden="true">
            {selected.map((m) => (
              <i key={m.id} style={{ background: m.hex }} />
            ))}
          </div>
          <div className="mat-picked" ref={tray}>
            {selected.map((m) => (
              <button
                key={m.id}
                title={'移除 ' + itemLabel(m)}
                aria-label={'移除 ' + itemLabel(m)}
                onClick={() => select(m.id)}
              >
                <i style={{ background: m.hex }} />
                <span>
                  {m.material} · {m.color}
                </span>
                <X size={12} />
              </button>
            ))}
          </div>
          <div className="mat-actions">
            <button
              className="btn sm"
              onClick={() => {
                setSelection([])
                if (source === '已选') setSource('全库存')
              }}
            >
              清空
            </button>
            <button className="btn sm" onClick={askPalette}>
              <MessageCircle />
              {selected.length > 1 ? '问搭配' : '问用途'}
            </button>
            <button className="btn primary" onClick={submit}>
              使用 {selected.length} 款<ArrowUpRight />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
