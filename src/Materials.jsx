import { h3cDiameterWarning } from './preview-settings.mjs'
import { h3cOnly, h3cPreset, hotendPath } from './h3c-materials.mjs'
import { Collapsible, CollapsibleTrigger, CollapsiblePanel } from './upstream/coss/ui/collapsible'
import { useState, useEffect, useRef } from 'react'
import {
  BookOpen,
  ArrowUpRight,
  Check,
  ChevronDown,
  PencilLine,
  X,
  Wrench,
  MessageCircle,
  SlidersHorizontal,
  PackageOpen,
  RefreshCw,
} from 'lucide-react'
import { filaments, filamentTiers } from './filaments.mjs'
import { tpuSlotHint } from './preview-settings.mjs'
import { stockOf } from './material-stock.mjs'
import { addPendingStock, receiptError, receiptMode, setReceipt } from './material-receipt.mjs'
import {
  matchesFacets,
  matchesRoll,
  matchesStock,
  parseRollMinimum,
  rollLimitReason,
  stockTotals,
} from './material-filter.mjs'
import Segmented from '@lobehub/ui/es/Segmented/Segmented'
import Empty from '@lobehub/ui/es/Empty/Empty'
import { Button } from './upstream/beautiful/raw/components/atoms/Button'
import { EntityChip } from './upstream/beautiful/raw/components/atoms/EntityChip'
import { EmptyState } from './upstream/affect/empty-state'
import { StatusDot } from './upstream/arc/status-dot'
import { Button as FormButton } from './upstream/coss/ui/button'
import { Tooltip, TooltipPopup, TooltipTrigger } from './upstream/coss/ui/tooltip'
import ActionIcon from '@lobehub/ui/es/ActionIcon/ActionIcon'
import { ValuePill } from './upstream/beautiful/raw/components/atoms/ValuePill'
import { FilterMenu } from './guides/FilterMenu'
import { Badge } from './upstream/coss/ui/badge'
import { ToggleGroup, ToggleGroupItem } from './upstream/coss/ui/toggle-group'
import { Popover, PopoverTrigger, PopoverPopup, PopoverClose } from './upstream/coss/ui/popover'
import { Dialog, DialogPopup, DialogTitle, DialogPanel } from './upstream/coss/ui/dialog'
import { Form } from './upstream/coss/ui/form'
import { Input } from './upstream/coss/ui/input'
import { InputGroup, InputGroupAddon, InputGroupInput } from './upstream/coss/ui/input-group'
import { Select, SelectTrigger, SelectValue, SelectPopup, SelectItem } from './upstream/coss/ui/select'
import FilterTable from './guides/FilterTable'
import { SearchField } from './guides/SearchField'
import SelectionActions from './guides/SelectionActions'
import Reel from './Reel.jsx'
import FilamentViewer from './FilamentViewer.jsx'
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

// Lobe UI src/ColorSwatches/ColorSwatches.tsx and src/ChipSelect/ChipSelect.tsx · MIT, see ./upstream/lobe/LICENSE
// Keep the selected chips in inventory order. Color choices filter stock and never replace the print palette.
const swatchId = (m) => m.hex.toLowerCase()
function stockSwatches(materials) {
  const colors = new Map()
  for (const m of materials) {
    const color = swatchId(m)
    if (!colors.has(color)) colors.set(color, { color, names: new Set(), rolls: 0 })
    const group = colors.get(color)
    group.names.add(colorName(m))
    group.rolls += m.rolls
  }
  return [...colors.values()].map(({ color, names, rolls }) => ({
    color,
    title: [...names].join(' / '),
    rolls,
  }))
}
function readableCheck(color) {
  const [r, g, b] = [1, 3, 5].map((index) => {
    const c = parseInt(color.slice(index, index + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? '#111' : '#fff'
}
function ColorSwatches({ colors, value, onChange, size = 26 }) {
  const selected = Array.isArray(value) ? value : []
  const toggle = (optionValue) => {
    const next = selected.includes(optionValue)
      ? selected.filter((item) => item !== optionValue)
      : colors.map((c) => c.color).filter((v) => v === optionValue || selected.includes(v))
    onChange(next)
  }
  return (
    <div className="mat-swatch-line">
      <span className="mat-swatch-title">按颜色筛选</span>
      <div
        role="group"
        aria-label="按颜色筛选，可多选"
        className="mat-swatches"
        data-shape="circle"
        style={{ '--color-swatches-size': size + 'px' }}
      >
        {colors.map((c) => {
          const color = c.color
          const isActive = selected.includes(color)
          const label = c.title + ' · ' + c.rolls + ' 卷 · ' + color.toUpperCase()
          return (
            <Tooltip key={color}>
              <TooltipTrigger
                aria-label={label}
                aria-pressed={isActive}
                type="button"
                className="mat-swatch"
                onClick={() => toggle(color)}
              >
                <span className="mat-swatch-chip" style={{ background: color, color: readableCheck(color) }}>
                  {isActive && <Check aria-hidden size={14} strokeWidth={3.5} />}
                </span>
              </TooltipTrigger>
              <TooltipPopup>{label}</TooltipPopup>
            </Tooltip>
          )
        })}
      </div>
      {selected.length > 0 && (
        <Button variant="quiet" size="xs" onClick={() => onChange([])}>
          清空颜色 · {selected.length}
        </Button>
      )}
    </div>
  )
}

function Choice({ label, items, value, onChange }) {
  return (
    <Select
      items={items}
      value={value}
      onValueChange={(v) => {
        if (v !== null) onChange(v)
      }}
    >
      <SelectTrigger aria-label={label} className="min-w-0">
        <SelectValue />
      </SelectTrigger>
      <SelectPopup alignItemWithTrigger={false} className="mat-options">
        {items.map((o) => (
          <SelectItem value={o.value} key={o.value} disabled={o.disabled}>
            {o.label}
          </SelectItem>
        ))}
      </SelectPopup>
    </Select>
  )
}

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
  const slotHints = numbers
    .map((n) => tpuSlotHint(find(materials, (editor?.slots ?? manual)[n]), n, device))
    .filter(Boolean)
  const live = printer?.connected ? slotMap(liveSlots) : {}
  const estimates = new Map(liveSlots.map((s) => [s.slot, s.reportedG]))
  const edit = () => {
    setError('')
    setEditor({ slots: manual, version: manualUpdatedAt ?? null })
  }
  async function save() {
    const counts = new Map()
    for (const slot of numbers) {
      const id = editor.slots[slot]
      if (!id) continue
      const item = find(materials, id)
      if (!item?.available || item.diameter !== diameters[slot - 1])
        return setError(slot + ' 号槽位的耗材已不可用，请重选。')
      counts.set(id, (counts.get(id) ?? 0) + 1)
      if (counts.get(id) > item.rolls)
        return setError(itemLabel(item) + ' 仅登记 ' + item.rolls + ' 卷，请减少重复槽位。')
    }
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
  // coss Collapsible keeps the offline rail accessible without hiding real device or manual records.
  const [expanded, setExpanded] = useState(false)
  const compact = direct && !printer?.connected && !Object.keys(live).length && !manualSlots.length && !editor
  const register = device.support !== 'display' && user?.role === 'admin' && !editor && (
    <Button variant="quiet" className="btn sm" disabled={!data.connected} onClick={edit}>
      <PencilLine />
      登记料槽
    </Button>
  )
  return (
    <Collapsible
      className={'panel mat-slots' + (compact ? ' mat-slots-compact' : '')}
      open={!compact || expanded}
      onOpenChange={setExpanded}
    >
      {compact ? (
        <div className="mat-compact-row">
          <CollapsibleTrigger
            className="mat-summary"
            aria-label={
              'AMS 3H 设备离线，' + numbers.length + ' 槽未知，' + (expanded ? '收起' : '展开') + '料槽'
            }
          >
            <StatusDot status="offline" label="设备离线" showLabel={false} size="sm" />
            <strong>设备离线</strong> · {numbers.length} 槽未知
            <span>
              {expanded ? '收起' : '展开'}
              <ChevronDown aria-hidden />
            </span>
          </CollapsibleTrigger>
          {register}
        </div>
      ) : (
        <div className="mat-between">
          <div>
            <h2>
              {direct ? 'AMS 3H' : device.model + ' · 料槽'}{' '}
              <span className="muted">/ {slotLabel(numbers.length)}</span>
            </h2>
            <p className="muted">
              {direct && (
                <StatusDot
                  status={printer?.connected ? 'online' : 'offline'}
                  label={printer?.connected ? '已连接' : '设备离线'}
                  showLabel={false}
                  size="sm"
                />
              )}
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
          {register}
        </div>
      )}
      <CollapsiblePanel>
        {!editor ? (
          <div className="mat-rail" style={{ '--mat-slots': numbers.length }}>
            {numbers.map((n) => {
              const reported = Object.hasOwn(live, n)
              const m = find(materials, reported ? live[n] : manual[n])
              const other = find(materials, manual[n])
              const conflict = reported && manual[n] && live[n] !== manual[n]
              const estimate =
                reported && m && Number.isFinite(estimates.get(n)) ? '设备约 ' + grams(estimates.get(n)) : ''
              const title = m
                ? itemLabel(m)
                : reported
                  ? '设备未匹配到库存'
                  : manual[n]
                    ? '手动记录已失效'
                    : '无记录'
              return (
                <Button
                  variant="quiet"
                  className="mat-slot"
                  key={n}
                  disabled={!m?.available || m.grams <= 0 || m.rolls <= 0}
                  aria-pressed={!!m && selected.some((item) => item.id === m.id)}
                  title={title}
                  onClick={() => select(m.id)}
                  aria-label={[
                    n + ' 号',
                    title,
                    reported ? '设备上报' : m ? '手动登记' : '',
                    estimate,
                    conflict && '手动登记为' + (other?.color ?? '已失效'),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                >
                  <span className="mat-slot-n">{slotLabel(n)}</span>
                  <span className={'mat-wire' + (m ? ' has-color' : '')} style={{ '--wire': m?.hex }} />
                  <strong>{m ? colorName(m) : reported ? '未匹配' : manual[n] ? '待更新' : '未知'}</strong>
                  <small>{m?.material || diameters[n - 1] + ' mm'}</small>
                  <span className="mat-source">
                    {estimate || (reported ? '设备上报' : m ? '手动登记' : '—')}
                  </span>
                  {conflict && <small>登记为{other?.color ?? '已失效'}</small>}
                </Button>
              )
            })}
          </div>
        ) : (
          <div className="mat-editor">
            <div className="mat-fields">
              {numbers.map((n) => (
                <label className="field" key={n}>
                  槽位 {slotLabel(n)} · {diameters[n - 1]} mm
                  <Choice
                    label={'槽位 ' + slotLabel(n)}
                    value={editor.slots[n] || ''}
                    items={[
                      { value: '', label: '未登记' },
                      ...(editor.slots[n] &&
                      !materials.some(
                        (m) => m.id === editor.slots[n] && m.available && m.diameter === diameters[n - 1],
                      )
                        ? [
                            {
                              value: editor.slots[n],
                              label: '库存已变，请重选',
                              disabled: true,
                            },
                          ]
                        : []),
                      ...materials
                        .filter((m) => m.available && m.diameter === diameters[n - 1])
                        .map((m) => ({
                          value: m.id,
                          label:
                            itemLabel(m) +
                            ' · ' +
                            (stockOf(m).verifiedG
                              ? '已验收 ' + grams(stockOf(m).verifiedG)
                              : '待验收 ' + grams(m.grams)),
                        })),
                    ]}
                    onChange={(value) =>
                      setEditor({
                        ...editor,
                        slots: { ...editor.slots, [n]: value },
                      })
                    }
                  />
                </label>
              ))}
            </div>
            {error && <p role="alert">{error}</p>}
            <div className="mat-save">
              <Button variant="quiet" className="btn sm" disabled={saving} onClick={() => setEditor(null)}>
                取消
              </Button>
              <Button variant="primary" className="btn sm primary" disabled={saving} onClick={save}>
                {saving ? '保存中…' : '保存登记'}
              </Button>
            </div>
          </div>
        )}
        {slotHints.length > 0 && <p role="status">手动登记提醒 · {slotHints.join(' ')}</p>}
      </CollapsiblePanel>
      <p className="mat-foot muted">
        {direct
          ? compact
            ? 'AMS 3H · 8 号为 2.85 mm TPU 直入位。'
            : '8 号为 2.85 mm TPU 直入位。'
          : device.note}
        {direct && (!compact || expanded) && ' 2、4 号无软料直通口。'}
        {(!compact || expanded) && ' 手动登记只记录备料。'}
        {printer?.connected && liveSlots.some((s) => s.reportedG != null) && ' 设备估重不改账。'}
      </p>
    </Collapsible>
  )
}

function ToolList({ tools, connected }) {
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
    <Collapsible className="mat-tools panel">
      <CollapsibleTrigger>
        <Wrench />
        设备与工具{' '}
        <span className="muted">{connected ? '已登记 ' + tools.length + ' 款' : '清单待同步'}</span>
        <ChevronDown />
      </CollapsibleTrigger>
      <CollapsiblePanel keepMounted>
        {!connected ? (
          <EmptyState
            bare
            icon={<Wrench />}
            title="暂时读不到工具清单"
            text="恢复连接后再核对已有工具和补充建议。"
          />
        ) : (
          <FilterTable
            rows={[
              ...tools.map((t, i) => ({
                id: t.id ?? i,
                task: t.name,
                date: t.count + ' 件',
                status: t.verified ? 'done' : 'progress',
                owner: t.category || '已登记',
              })),
              ...missing.map(([name, why]) => ({
                id: 'tip-' + name,
                task: name,
                date: '—',
                status: 'todo',
                owner: why,
              })),
            ]}
          />
        )}
      </CollapsiblePanel>
    </Collapsible>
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
        <Choice
          label={onApply ? '快捷填入材料' : '选择材料了解用途'}
          value={template?.id || ''}
          onChange={choose}
          items={[
            ...(onApply ? [{ value: '', label: '手动填写 · 保留现有内容' }] : []),
            ...filamentTiers.flatMap((t) =>
              filaments
                .filter((f) => f.tier === t)
                .map((f) => ({
                  value: f.id,
                  label: t + ' · ' + (f.brand || '通用') + ' · ' + f.material + ' · ' + f.diameter + ' mm',
                })),
            ),
          ]}
        />
      </label>
      <div className="mat-quick">
        {quick.map((f) => (
          <Button
            variant="quiet"
            type="button"
            key={f.id}
            onClick={() => choose(f.id)}
            aria-pressed={template?.id === f.id}
          >
            {f.material}
          </Button>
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
          {h3cOnly(device) && h3cPreset(template?.material, template?.diameter) && (
            <a
              href={hotendPath(h3cPreset(template.material, template.diameter))}
              rel="noopener noreferrer"
              target="_blank"
            >
              喷嘴与进料 <ArrowUpRight />
            </a>
          )}
          {template?.source?.startsWith('https://') && (
            <a href={template.source} rel="noreferrer" target="_blank">
              参考来源 <ArrowUpRight />
            </a>
          )}
          {template && (
            <Button
              variant="quiet"
              type="button"
              onClick={() => ask(template.material + ' 的用途有哪些？请说明线径、料路要求与打印注意事项。')}
            >
              <MessageCircle />
              问这种材料
            </Button>
          )}
          <Button variant="quiet" type="button" onClick={() => navigate('guide')}>
            使用指南 <ArrowUpRight />
          </Button>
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
    total < 1e8 &&
    !receiptError(item)
  if (!open)
    return (
      <div className="mat-quick">
        <Button variant="quiet" type="button" onClick={() => setOpen(true)}>
          同款补货
        </Button>
      </div>
    )
  return (
    <div className="mat-refill">
      <div className="mat-fields">
        <label className="field">
          补货卷数
          <Input type="number" min="1" step="1" value={rolls} onChange={(e) => setRolls(e.target.value)} />
        </label>
        <label className="field">
          单卷净重（g）
          <Input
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
          ? '补货后共 ' +
            count +
            ' 卷 · ' +
            grams(total) +
            '。新增的 ' +
            rolls +
            ' 卷待验收，原验收记录保留。'
          : receiptError(item) || '填写同款同规格耗材的卷数与单卷净重。'}
      </p>
      <div className="mat-save">
        <Button
          variant="quiet"
          type="button"
          className="btn sm"
          disabled={!valid}
          onClick={() => {
            onApply(addPendingStock(item, count, total))
            setOpen(false)
            setWeight('')
            setRolls('1')
          }}
        >
          填入合计
        </Button>
        <Button variant="quiet" type="button" className="btn sm" onClick={() => setOpen(false)}>
          收起
        </Button>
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
    setDraft({
      kind,
      item: item ?? { ...blank, active: true, verified: false },
    })
  }
  async function submit(e) {
    e.preventDefault()
    if (busy || refilling || !e.currentTarget.reportValidity()) return
    const issue = draft.kind === 'material' && receiptError(draft.item)
    if (issue) return setError(issue)
    setBusy(true)
    setError('')
    try {
      const updated = await api('/api/admin/inventory', {
        method: 'POST',
        body: draft,
      })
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
  function updateField(key, value) {
    const item = { ...draft.item, [key]: value }
    if (['brand', 'material', 'color', 'hex', 'diameter', 'name'].includes(key))
      return setDraft({ ...draft, item: setReceipt(item, 'pending') })
    if (['rolls', 'grams', 'verifiedRolls', 'verifiedG'].includes(key)) {
      delete item.maxVerifiedRollG
      if (!item.rolls && !item.grams) return setDraft({ ...draft, item: setReceipt(item, 'pending') })
    }
    setDraft({ ...draft, item })
  }
  function field(key) {
    return {
      value: draft.item[key] ?? '',
      onChange: (e) => {
        const value = e.target.value
        const numeric = [
          'diameter',
          'grams',
          'rolls',
          'count',
          'verifiedRolls',
          'verifiedG',
          'maxVerifiedRollG',
        ].includes(key)
        if (key === 'maxVerifiedRollG' && value === '') return updateField(key, undefined)
        updateField(key, numeric && value !== '' ? Number(value) : value)
      },
    }
  }
  function applyTemplate(f) {
    setDraft({
      ...draft,
      item: setReceipt(
        {
          ...draft.item,
          material: f.material,
          diameter: f.diameter,
          brand: f.brand || draft.item.brand,
        },
        'pending',
      ),
    })
  }
  if (!catalog)
    return (
      <div className="mat-manage-start">
        <Button variant="quiet" className="btn sm" onClick={load} disabled={busy}>
          <PencilLine />
          {busy ? '读取中…' : '管理库存'}
        </Button>
      </div>
    )
  const tool = draft?.kind === 'tool'
  const mode = draft && receiptMode(draft.item)
  const split = mode === 'partial'
  const verifiedRolls = draft && stockOf(draft.item).verifiedRolls
  return (
    <Dialog
      open
      disablePointerDismissal={Boolean(draft) || busy}
      onOpenChange={(open) => {
        if (!open && !busy) {
          if (draft) {
            setDraft(null)
            setRefilling(false)
          } else setCatalog(null)
        }
      }}
    >
      <DialogPopup
        className="bui-theme mat-manage"
        showCloseButton={!draft}
        closeProps={{ 'aria-label': '关闭库存管理', disabled: busy }}
      >
        <DialogTitle>
          {draft ? (draft.item.id ? '编辑' : '新增') + (tool ? '工具' : '耗材') : '管理库存'}
        </DialogTitle>
        <DialogPanel key={draft?.kind || 'catalog'}>
          {!draft ? (
            <>
              <div className="mat-save">
                <Button variant="primary" className="btn sm primary" onClick={() => edit('material')}>
                  新增耗材
                </Button>
                <Button variant="quiet" className="btn sm" onClick={() => edit('tool')}>
                  新增工具
                </Button>
                <Button variant="quiet" className="btn sm" onClick={load} disabled={busy}>
                  刷新清单
                </Button>
              </div>
              <p className="muted">已启用且有余量的条目对所有登录成员可见。同款补货请直接更新原记录。</p>
              <div className="mat-manage-list">
                {[
                  ['material', catalog.materials],
                  ['tool', catalog.tools],
                ].map(([kind, items]) =>
                  items.map((i) => (
                    <Button
                      variant="quiet"
                      key={i.id}
                      type="button"
                      disabled={busy}
                      onClick={() => edit(kind, i)}
                    >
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
                    </Button>
                  )),
                )}
              </div>
            </>
          ) : (
            <Form onSubmit={submit}>
              {!tool && (
                <FilamentGuide
                  device={data.catalog?.active ?? h3c}
                  item={draft.item}
                  onApply={applyTemplate}
                />
              )}
              {!tool && draft.item.id && (
                <Refill
                  item={draft.item}
                  open={refilling}
                  setOpen={setRefilling}
                  onApply={(item) => setDraft({ ...draft, item })}
                />
              )}
              <div className="mat-fields">
                {tool ? (
                  <>
                    <label className="field">
                      工具名称
                      <Input required maxLength={64} placeholder="如 水口钳" {...field('name')} />
                    </label>
                    <label className="field">
                      类别
                      <Input required maxLength={64} placeholder="如 后处理" {...field('category')} />
                    </label>
                    <label className="field">
                      数量
                      <Input required type="number" min="0" max="100000" {...field('count')} />
                    </label>
                  </>
                ) : (
                  <>
                    <label className="field">
                      品牌
                      <Input required maxLength={64} placeholder="如 拓竹" {...field('brand')} />
                    </label>
                    <label className="field">
                      材料系列
                      <Input required maxLength={64} placeholder="如 PLA Basic" {...field('material')} />
                    </label>
                    <label className="field">
                      颜色名称
                      <Input required maxLength={64} placeholder="如 灰" {...field('color')} />
                    </label>
                    <label className="field">
                      示意色值
                      <Input type="color" {...field('hex')} />
                    </label>
                    <label className="field">
                      线径（mm）
                      <Choice
                        label="线径（mm）"
                        items={[1.75, 2.85].map((value) => ({
                          value,
                          label: String(value),
                        }))}
                        value={draft.item.diameter}
                        onChange={(value) => updateField('diameter', value)}
                      />
                    </label>
                    <label className="field">
                      包装
                      <Choice
                        label="包装"
                        items={['带盘', '补充装', '待核盘', '混合包装'].map((value) => ({
                          value,
                          label: value,
                        }))}
                        value={draft.item.pack}
                        onChange={(value) =>
                          setDraft({
                            ...draft,
                            item: { ...draft.item, pack: value },
                          })
                        }
                      />
                    </label>
                    <label className="field">
                      在库卷数
                      <Input type="number" required min="0" max="100000" {...field('rolls')} />
                    </label>
                    <label className="field">
                      合计余量（g）
                      <Input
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
                  <Choice
                    label="核对状态"
                    items={[
                      { label: '待核对', value: 'pending' },
                      ...(!tool && (split || draft.item.rolls > 1)
                        ? [{ label: '部分验收', value: 'partial' }]
                        : []),
                      { label: '已核对', value: 'all' },
                    ]}
                    value={mode}
                    onChange={(next) => {
                      if (next !== mode) setDraft({ ...draft, item: setReceipt(draft.item, next) })
                    }}
                  />
                </label>
                <label className="field">
                  共享状态
                  <Choice
                    label="共享状态"
                    items={[
                      { label: '启用', value: true },
                      { label: '停用', value: false },
                    ]}
                    value={draft.item.active}
                    onChange={(value) =>
                      setDraft({
                        ...draft,
                        item: { ...draft.item, active: value },
                      })
                    }
                  />
                </label>
                {split && (
                  <>
                    <label className="field">
                      已验收卷数
                      <Input
                        type="number"
                        required
                        min="1"
                        max={Math.max(1, draft.item.rolls - 1)}
                        {...field('verifiedRolls')}
                      />
                    </label>
                    <label className="field">
                      已验收余量（g）
                      <Input
                        type="number"
                        required
                        min="0.01"
                        max={draft.item.grams}
                        step="0.01"
                        {...field('verifiedG')}
                      />
                    </label>
                  </>
                )}
                {!tool && verifiedRolls > 1 && (
                  <label className="field">
                    已验收最大单卷余量（g）
                    <Input
                      type="number"
                      min="0.01"
                      step="0.01"
                      max={draft.item.grams}
                      placeholder="未知留空"
                      {...field('maxVerifiedRollG')}
                    />
                  </label>
                )}
              </div>
              <p className="muted">
                {tool
                  ? '数量为零或停用后仅管理员可见。'
                  : split
                    ? '已验收卷计入总量。其余卷待验收，单卷余量按实物填写。'
                    : '用尽请将卷数与余量同时清零。停用、变更款式或卷数不足时将一并撤销该款手动槽位登记。'}
              </p>
              {error && <p role="alert">{error}</p>}
              <div className="mat-save">
                <Button
                  variant="quiet"
                  type="button"
                  className="btn sm"
                  disabled={busy}
                  onClick={() => setDraft(null)}
                >
                  取消
                </Button>
                <FormButton type="submit" disabled={busy || refilling} className="btn sm primary">
                  {busy ? '保存中…' : '保存库存'}
                </FormButton>
              </div>
            </Form>
          )}
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  )
}

// IDs are the inventory labels in both the popover and its removable summary.
const groups = [
  { id: 'verification', label: '验收状态', options: ['有已验收卷', '含待验收卷'] },
  {
    id: 'pack',
    label: '包装',
    options: ['带盘', '补充装', '混合包装', '待核盘'],
  },
  { id: 'diameter', label: '线径', options: ['1.75 mm', '2.85 mm'] },
].map((g) => ({
  ...g,
  options: g.options.map((label) => ({ id: label, label })),
}))

function emptyResult({ connected, materials, manualSlots, printer }, source, selected, candidates, minimum) {
  if (!connected) return ['库存连接已中断', '请联系机主核对账本连接。原登记保持不变。']
  if (!materials?.length) return ['尚无在库耗材', '有余量的料卷会显示在这里。可以先了解材料特性。']
  if (minimum === null) return ['请检查单卷克数', '输入克数或清空此条件。']
  if (minimum > 0 && candidates.length)
    return ['未找到能单卷提供 ' + grams(minimum) + ' 的耗材', rollLimitReason(candidates, minimum)]
  if (source === '手动登记' && !manualSlots?.length) return ['没有手动登记的槽位', '请机主现场核对后登记。']
  if (source === '已选' && !selected.length) return ['还没选择颜色', '点选在库料卷即可比较多种配色。']
  if (source === '实机上盘' && !printer?.connected)
    return ['设备离线，无法确认上盘', '手动登记与库存不能证明已经装载。也可以先按库存预排。']
  if (source === '实机上盘' && !materials.some((m) => m.loaded?.length))
    return ['设备尚未匹配到库存', '未匹配不代表空槽。请机主核对料位和颜色。']
  return ['没有匹配的耗材', '试试其他颜色，或重置筛选条件。']
}

export default function Materials(props) {
  const { data, navigate, initial, setInitial, notify, refresh } = props
  const { materials = [], tools = [], connected, updatedAt } = data
  const [query, setQuery] = useState(() =>
    typeof initial?.materialQuery === 'string' ? initial.materialQuery : '',
  )
  const [focusedId, setFocusedId] = useState(initial?.materialId)
  const [minimumText, setMinimumText] = useState('')
  const minimum = parseRollMinimum(minimumText)
  const [colorFilter, setColorFilter] = useState([])
  const colors = stockSwatches(materials)
  useEffect(() => {
    if (!connected) return
    setColorFilter((current) => {
      const valid = current.filter((color) => materials.some((m) => swatchId(m) === color))
      return valid.length === current.length ? current : valid
    })
  }, [connected, materials])
  const [type, setType] = useState(() => initial?.materialSeries || '')
  useEffect(() => {
    if (typeof initial?.materialQuery !== 'string') return
    setQuery(initial.materialQuery)
    setFocusedId(initial.materialId)
    setMinimumText('')
    setType(initial.materialSeries || '')
    setSource('全库存')
    setColorFilter([])
    setFacets(initial.materialDiameter ? { diameter: [initial.materialDiameter + ' mm'] } : {})
    setInitial((previous) => ({
      ...previous,
      materialQuery: undefined,
      materialId: undefined,
      materialSeries: undefined,
      materialDiameter: undefined,
    }))
  }, [
    initial?.materialId,
    initial?.materialQuery,
    initial?.materialSeries,
    initial?.materialDiameter,
    setInitial,
  ])
  const [selection, setSelection] = useState([])
  const tray = useRef(null)
  const grid = useRef(null)
  useEffect(() => {
    if (tray.current) tray.current.scrollLeft = tray.current.scrollWidth
  }, [selection.at(-1)])
  const [source, setSource] = useState('全库存')
  const [facets, setFacets] = useState(() =>
    initial?.materialDiameter ? { diameter: [initial.materialDiameter + ' mm'] } : {},
  )
  const filterButton = useRef(null)
  const [advanced, setAdvanced] = useState(false)
  const reset = () => {
    setQuery('')
    setMinimumText('')
    setFocusedId(undefined)
    setType('')
    setSource('全库存')
    setColorFilter([])
    setFacets({})
  }
  const count = Object.values(facets).flat().length
  const live = data.printer?.connected ? slotMap(data.liveSlots || []) : {}
  const manuals = data.manualSlots || []
  const manualIds = new Set(manuals.map((s) => s.materialId))
  const [busy, setBusy] = useState(false)
  const device = data.catalog?.active ?? h3c
  const selected = selection
    .map((id) => find(materials, id))
    .filter((m) => m?.available && m.grams > 0 && m.rolls > 0)
  useEffect(() => {
    if (connected && selected.length < selection.length) {
      setSelection(selected.map((m) => m.id))
      notify('部分已选耗材不可用，请核对配色。', 'error')
    }
  }, [connected, selected.length, selection.length, notify])
  const types = [...new Map(materials.map((m) => [normalized(m.material), m.material])).values()]
  const activeType = types.find((t) => normalized(t) === normalized(type)) || type
  const chips = groups.flatMap((g) =>
    (facets[g.id] || []).map((label) => ({
      label,
      remove: () =>
        setFacets((prev) => ({
          ...prev,
          [g.id]: prev[g.id].filter((v) => v !== label),
        })),
    })),
  )
  if (focusedId) chips.unshift({ label: '指定款', remove: () => setFocusedId(undefined) })
  if (minimum > 0) chips.push({ label: '已验收单卷 ≥ ' + grams(minimum), remove: () => setMinimumText('') })
  if (type) chips.unshift({ label: type, remove: () => setType('') })
  if (source !== '全库存') chips.unshift({ label: source, remove: () => setSource('全库存') })
  const clearFilters = () => {
    reset()
    filterButton.current?.focus({ preventScroll: true })
  }
  const candidates = materials.filter(
    (m) =>
      (!focusedId || m.id === focusedId) &&
      (!colorFilter.length || colorFilter.includes(swatchId(m))) &&
      (!activeType || normalized(activeType) === normalized(m.material)) &&
      (source !== '实机上盘' || (data.printer?.connected && m.loaded.length)) &&
      (source !== '手动登记' || manualIds.has(m.id)) &&
      (source !== '已选' || selected.some((x) => x.id === m.id)) &&
      matchesFacets(m, facets) &&
      matchesStock(m, query),
  )
  const shown = candidates.filter((m) => matchesRoll(m, minimum))
  const totals = stockTotals(shown)
  const [emptyTitle, emptyHint] = shown.length ? [] : emptyResult(data, source, selected, candidates, minimum)
  const focusResult = () => grid.current?.querySelector('button:not(:disabled)')?.focus()
  function select(id) {
    const ids = selected.map((m) => m.id)
    if (ids.includes(id)) {
      if (ids.length === 1 && source === '已选') setSource('全库存')
      return setSelection(ids.filter((v) => v !== id))
    }
    const m = find(materials, id)
    if (!m?.available || m.grams <= 0 || m.rolls <= 0) return notify('耗材已不可用，请刷新库存', 'error')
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
      chatDraft: { text, materialIds: items.map((m) => m.id) },
    }))
    navigate('chat')
  }
  const askPalette = (question) => ask(selected.map(itemLabel).join('、') + '，' + question, selected)
  function submit() {
    setInitial({
      ...initial,
      draft: { ...initial?.draft, durationMin: '' },
      settings: {
        ...initial?.settings,
        materialIds: selected.map((m) => m.id),
      },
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
    <div className="mat-page bui-theme">
      <div className="page-heading">
        <div>
          <h1>耗材与工具</h1>
          <p className="muted">
            {connected
              ? materials.length +
                ' 款 · ' +
                colors.length +
                ' 色 · ' +
                materials.reduce((n, m) => n + m.rolls, 0) +
                ' 卷' +
                (updatedAt ? ' · 账本更新于 ' + stamp(updatedAt) : '')
              : '共享库存暂未连接'}
          </p>
        </div>
        <div className="mat-header-actions">
          {props.user?.role === 'admin' && data.inventoryMode === 'local' && <InventoryManager {...props} />}
          <ActionIcon
            title="刷新库存"
            aria-label="刷新库存"
            size={{ size: 18, blockSize: 40 }}
            disabled={busy}
            aria-busy={busy}
            onClick={reload}
            icon={RefreshCw}
            spin={busy}
          />
        </div>
      </div>
      <Slots key={device.id} {...props} select={select} selected={selected} />
      <div className="mat-controls">
        <div className="mat-between mat-sources">
          <Segmented
            label="按装载状态筛选"
            className="mat-source-switch"
            size="large"
            value={source}
            options={['全库存', '实机上盘', '手动登记', '已选']}
            onChange={(next) => {
              if (next === '已选') reset()
              setSource(next)
            }}
          />
        </div>
        <InputGroup className="mat-minimum">
          <InputGroupAddon>已验收单卷 ≥</InputGroupAddon>
          <InputGroupInput
            inputMode="decimal"
            name="minRollG"
            autoComplete="off"
            aria-label="已验收单卷至少多少克"
            aria-invalid={minimum === null || undefined}
            aria-describedby={minimum === null ? 'mat-minimum-error' : undefined}
            placeholder="不限"
            value={minimumText}
            onChange={(e) => setMinimumText(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return
              if (e.key === 'Enter' && minimum !== null) focusResult()
              if (e.key === 'Escape') setMinimumText('')
            }}
          />
          <InputGroupAddon align="inline-end">g</InputGroupAddon>
        </InputGroup>
        {minimum === null && (
          <p className="mat-min-error" id="mat-minimum-error" role="alert">
            请输入大于 0 的克数，最多两位小数。如 350 或 0.75。
          </p>
        )}
        <div className="mat-filter" data-single={types.length <= 1}>
          {types.length > 1 && (
            <div className="mat-type-picker">
              <Choice
                label="按耗材系列筛选"
                value={activeType}
                onChange={setType}
                items={[
                  { value: '', label: '全部系列 · ' + types.length },
                  ...[...new Set([...types, ...(activeType ? [activeType] : [])])].map((t) => ({
                    value: t,
                    label: t,
                  })),
                ]}
              />
            </div>
          )}
          <ToggleGroup
            className="mat-types"
            aria-label="按耗材系列筛选"
            value={[activeType ? 'type:' + activeType : 'all']}
            onValueChange={([key]) => setType(key?.startsWith('type:') ? key.slice(5) : '')}
          >
            <ToggleGroupItem value="all">全部</ToggleGroupItem>
            {types.map((t) => (
              <ToggleGroupItem value={'type:' + t} key={t}>
                {t}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <div className="mat-search-wrap">
            <SearchField
              labels={{
                ariaLabel: '搜索耗材',
                placeholder: '颜色、系列或线径…',
              }}
              query={query}
              setQuery={(v) => {
                setFocusedId(undefined)
                setQuery(v)
              }}
              onSearch={focusResult}
              className="mat-search"
            />
            <Popover open={advanced} onOpenChange={setAdvanced}>
              <PopoverTrigger ref={filterButton} className="btn sm mat-more">
                <SlidersHorizontal />
                筛选{count ? ' · ' + count : ''}
              </PopoverTrigger>
              <PopoverPopup align="end" aria-label="耗材筛选" className="mat-facets-popup">
                <FilterMenu groups={groups} title="耗材筛选" value={facets} onChange={setFacets} />
                <div className="mat-filter-footer">
                  <FormButton variant="ghost" onClick={reset}>
                    重置全部
                  </FormButton>
                  <PopoverClose className="btn sm primary">查看 {shown.length} 款</PopoverClose>
                </div>
              </PopoverPopup>
            </Popover>
            <Button
              variant="quiet"
              className="btn sm mat-ask"
              aria-label="对话选材"
              title="对话选材"
              onClick={() => ask('现在有哪些颜色可以打印？哪些已经上盘？')}
            >
              <MessageCircle />
              <span>对话选材</span>
            </Button>
          </div>
        </div>
      </div>
      {(colors.length > 1 || colorFilter.length > 0) && (
        <ColorSwatches colors={colors} value={colorFilter} onChange={setColorFilter} />
      )}
      {(chips.length > 0 || query.trim() || minimum === null) && (
        <div className="mat-quick mat-chips" role="group" aria-label="当前筛选条件">
          {chips.map(({ label, remove }, i) => (
            <Badge
              key={label + i}
              size="lg"
              variant="secondary"
              render={<button type="button" />}
              aria-label={'移除筛选 ' + label}
              onClick={() => {
                remove()
                filterButton.current?.focus({ preventScroll: true })
              }}
            >
              {label}
              <X />
            </Badge>
          ))}
          <Button variant="quiet" size="xs" onClick={clearFilters}>
            清除筛选
          </Button>
        </div>
      )}
      {connected && shown.length > 0 && (
        <p className="muted mat-note" aria-live="polite" aria-atomic="true">
          <ValuePill>
            {shown.length} 款 · 账面 {grams(totals.grams)}
          </ValuePill>
          <span>已验收 {grams(totals.verifiedG)}</span>
          {totals.pendingG > 0 && <span>待验收 {grams(totals.pendingG)}</span>}
          <span>
            {minimum > 0
              ? source === '实机上盘'
                ? '按账面单卷筛选，最大一卷未必已上盘。'
                : '按已验收单卷筛选，合计仍含同款其他卷。'
              : '未扣排队用料。'}
          </span>
        </p>
      )}
      <div className="mat-grid" ref={grid}>
        {shown.map((m) => {
          const picked = selected.some((v) => v.id === m.id)
          const { verifiedG, pendingG, maxVerifiedRollG } = stockOf(m)
          const loaded = data.printer?.connected ? m.loaded : []
          const manual = manuals
            .filter((s) => s.materialId === m.id && (source === '手动登记' || live[s.slot] !== m.id))
            .map((s) => s.slot)
          const conflict = manual.some((n) => live[n] && live[n] !== m.id)
          const unmatched = manual.some((n) => live[n] === null)
          return (
            <FilamentViewer key={m.id} item={m}>
              <Button
                variant="quiet"
                type="button"
                className="mat-card"
                data-ineligible={!m.available || undefined}
                aria-pressed={picked}
                onClick={() => select(m.id)}
                disabled={!m.available || m.grams <= 0 || m.rolls <= 0}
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
                  <span className="mat-amount">
                    {pendingG > 0 && '账面 '}
                    {grams(m.grams)}
                  </span>
                </div>
                <span className="mat-sub">
                  {m.brand} · {m.diameter} mm · {m.rolls} 卷
                </span>
                <span className="mat-sub">
                  {m.pack} ·{' '}
                  {verifiedG > 0 ? (pendingG > 0 ? '已验收 ' + grams(verifiedG) : '已验收') : '待验收'}
                </span>
                <span className="mat-status">
                  {verifiedG > 0 && pendingG > 0 && <span>待验收 {grams(pendingG)}</span>}
                  {verifiedG > 0 && m.rolls > 1 && (
                    <span>
                      {maxVerifiedRollG === null
                        ? '单卷余量待核'
                        : '已验收单卷最多 ' + grams(maxVerifiedRollG)}
                    </span>
                  )}
                  {!m.available ? (
                    <span className="mat-unavailable">
                      {device.support === 'display'
                        ? '设备仅展示'
                        : h3cOnly(device) && h3cDiameterWarning(m)
                          ? '牌号与线径不符'
                          : '线径不适配'}
                    </span>
                  ) : (
                    <>
                      {!verifiedG && <span>仅供预排</span>}
                      {loaded.length > 0 && <span>实机 {loaded.join(' / ')} 号</span>}
                      {manual.length > 0 && (
                        <span>
                          登记 {manual.join(' / ')} 号
                          {conflict ? ' · 与设备不符' : unmatched ? ' · 设备未匹配' : ''}
                        </span>
                      )}
                      {!!verifiedG && m.rolls === 1 && !loaded.length && !manual.length && (
                        <span>{m.pack === '带盘' ? '在库' : '需确认装盘'}</span>
                      )}
                    </>
                  )}
                </span>
              </Button>
            </FilamentViewer>
          )
        })}
      </div>
      {!shown.length && (
        <Empty
          aria-label="库存结果"
          role="status"
          variant="dashed"
          actionProps={{ className: 'mat-empty-actions' }}
          icon={PackageOpen}
          title={emptyTitle}
          description={emptyHint}
          action={
            <>
              {' '}
              {!connected && (
                <Button size="sm" onClick={reload} disabled={busy}>
                  {busy ? '读取中…' : '重新连接'}
                </Button>
              )}
              {connected && materials.length === 0 && (
                <Button
                  size="sm"
                  onClick={() => {
                    setInitial((prev) => ({ ...prev, guideTopic: 'filament' }))
                    navigate('guide')
                  }}
                >
                  浏览材料指南
                </Button>
              )}
              {connected && (minimumText || focusedId) && (
                <Button
                  size="sm"
                  onClick={() => (minimumText ? setMinimumText('') : setFocusedId(undefined))}
                >
                  {minimumText ? '清空克数' : '查看同色款'}
                </Button>
              )}
              {connected && materials.length > 0 && (
                <Button variant="quiet" className="btn sm" onClick={clearFilters}>
                  查看全部库存
                </Button>
              )}
              <Button variant="quiet" className="btn sm" onClick={() => ask('PLA、PETG 和 TPU 该怎么选？')}>
                <MessageCircle />
                问选材建议
              </Button>
            </>
          }
        />
      )}
      <Collapsible className="mat-tools panel">
        <CollapsibleTrigger>
          <BookOpen />
          常用材料参考 <span className="muted">{filaments.length} 款 · 非库存</span>
          <ChevronDown />
        </CollapsibleTrigger>
        <CollapsiblePanel keepMounted>
          <FilamentGuide device={device} navigate={navigate} ask={ask} />
        </CollapsiblePanel>
      </Collapsible>
      <ToolList tools={tools} connected={connected} />
      {selected.length > 0 && (
        <div className="mat-tray" role="region" aria-label="当前配色">
          <span role="status" className="sr-only">
            已选 {selected.length} 款，含待验收卷 {selected.filter((m) => stockOf(m).pendingG > 0).length} 款
          </span>
          <div className="mat-palette" aria-hidden="true">
            {selected.map((m) => (
              <i key={m.id} style={{ background: m.hex }} />
            ))}
          </div>
          <div className="mat-picked" ref={tray}>
            {selected.map((m) => (
              <Button
                variant="quiet"
                key={m.id}
                title={'移除 ' + itemLabel(m)}
                aria-label={'移除 ' + itemLabel(m)}
                onClick={(event) => {
                  const next =
                    event.currentTarget.nextElementSibling ||
                    event.currentTarget.previousElementSibling ||
                    filterButton.current
                  select(m.id)
                  next?.focus({ preventScroll: true })
                }}
              >
                <EntityChip
                  monogram=""
                  color={m.hex}
                  name={m.material + ' · ' + m.color}
                  className="mat-entity"
                />
                <X size={12} />
              </Button>
            ))}
          </div>
          <div className="mat-actions">
            <Button
              variant="quiet"
              className="btn sm"
              onClick={() => {
                setSelection([])
                filterButton.current?.focus({ preventScroll: true })
                if (source === '已选') setSource('全库存')
              }}
            >
              清空
            </Button>
            <SelectionActions
              onAction={askPalette}
              actions={[
                selected.length > 1
                  ? {
                      id: '问搭配',
                      action: '请对比这些材料的用途和搭配注意事项。',
                    }
                  : {
                      id: '问用途',
                      action: '请介绍这款材料的用途、进料要求和打印注意事项。',
                    },
              ]}
            />
            <Button variant="primary" className="btn primary" onClick={submit}>
              使用 {selected.length} 款<ArrowUpRight />
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
