/*! Adapted from https://www.beautifului.dev/r/{chat-composer,context-cards,entity-chip,diff-table,approval-card}.json
 * MIT © 2026 Shane Levine · LICENSE.beautiful-ui
 * and https://www.affectui.com/r/{message-actions,thinking-loader}.json
 * MIT © 2026 Florian Höller (adfects) · LICENSE.affect
 */
import { lazy, Suspense, useEffect, useState } from 'react'
import { Popover } from '@base-ui/react/popover'
import {
  ArrowRight,
  Box,
  ChevronDown,
  Clock3,
  Download,
  FileBox,
  Layers,
  Pencil,
  Printer,
  Settings2,
  Wrench,
  X,
} from 'lucide-react'
import { Button } from './coss'
import './ChatParts.css'

const ModelViewer = lazy(() => import('../ModelViewer'))
const sources = { local: '本地规则', codex: 'Codex', claude: 'Claude' }
const RAYS = Array.from({ length: 8 }, (_, i) => i)

// affectUI ThinkingLoader: one real request, no automatic demo phases.
export function Working({ label = '正在生成回复' }) {
  return (
    <span className="bcp-working" role="status" aria-live="polite">
      <svg aria-hidden="true" viewBox="0 0 16 16" width="16" height="16">
        {RAYS.map((i) => (
          <line
            key={i}
            x1="8"
            y1="1.75"
            x2="8"
            y2="4.75"
            transform={`rotate(${i * 45} 8 8)`}
            style={{ animationDelay: `${(i - 8) * 100}ms` }}
          />
        ))}
      </svg>
      {label}
    </span>
  )
}

// affectUI MessageActions, using the copy and regeneration controls.
const Glyph = ({ d }) => (
  <svg
    viewBox="0 0 24 24"
    width="18"
    height="18"
    fill="none"
    stroke="currentColor"
    strokeLinecap="round"
    strokeLinejoin="round"
    strokeWidth="1.8"
    aria-hidden="true"
  >
    <path d={d} />
  </svg>
)
const icons = {
  copy: 'M9 9.5A1.5 1.5 0 0 1 10.5 8h8A1.5 1.5 0 0 1 20 9.5v9a1.5 1.5 0 0 1-1.5 1.5h-8A1.5 1.5 0 0 1 9 18.5zM15 8V5.5A1.5 1.5 0 0 0 13.5 4h-8A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H9',
  check: 'M5.5 12.5l4.2 4.2L18.5 7.8',
  redo: 'M19.5 12a7.5 7.5 0 1 1-2.2-5.3L19.5 9M19.5 4.5V9H15',
}
export function MessageActions({ text, onEdit, onRetry, disabled = false }) {
  const [status, setStatus] = useState('')
  const [copied, setCopied] = useState(0)
  useEffect(() => {
    if (!copied) return
    const t = window.setTimeout(() => {
      setCopied(0)
      setStatus('')
    }, 1600)
    return () => window.clearTimeout(t)
  }, [copied])
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setStatus('已复制')
      setCopied(Date.now())
    } catch {
      setCopied(0)
      setStatus('请选中文字复制')
    }
  }
  return (
    <div className="bcp-actions flex items-center gap-0.5">
      {onEdit && (
        <Button aria-label="编辑问题" title="编辑问题" disabled={disabled} onClick={onEdit}>
          <Pencil size={16} />
        </Button>
      )}
      <Button aria-label={onEdit ? '复制问题' : '复制回复'} title="复制" disabled={!text} onClick={copy}>
        <Glyph d={copied ? icons.check : icons.copy} />
      </Button>
      {onRetry && (
        <Button aria-label="重新生成" title="重新生成" disabled={disabled} onClick={onRetry}>
          <Glyph d={icons.redo} />
        </Button>
      )}
      <span role="status">{status}</span>
    </div>
  )
}

// Beautiful UI EntityChip with the actual registered filament as the swatch.
function EntityChip({ name, color }) {
  return (
    <span className="bcp-pill mx-0.5 inline-flex items-center gap-1 rounded-full py-px pl-[3px] pr-1.5 align-middle">
      <span className="size-4 shrink-0 rounded-full" style={{ backgroundColor: color }} />
      <span className="text-[12px] font-medium">{name}</span>
    </span>
  )
}

// Beautiful UI ContextCards with live, manually registered and inventory sources kept separate.
function ContextCards({ chunks }) {
  return (
    <div className="flex w-full flex-col gap-2">
      {chunks.map(({ title, chars, body, Icon }, i) => (
        <div key={title} className="bcp-panel overflow-hidden" style={{ animationDelay: i * 35 + 'ms' }}>
          <div className="bcp-bar flex items-center gap-2.5">
            <span className="flex min-w-0 items-center gap-1.5 text-[13px] font-medium">
              <Icon size={15} />
              {title}
            </span>
            <span className="bcp-muted ml-auto text-[12px] tabular-nums">{chars}</span>
          </div>
          <div className="bcp-muted px-3 py-2 text-[12.5px] leading-relaxed">{body}</div>
        </div>
      ))}
    </div>
  )
}

const printerStates = {
  idle: '空闲',
  printing: '打印中',
  paused: '已暂停',
  error: '异常',
  offline: '离线',
}
export function Context({ data }) {
  const { printer, materials = [], manualSlots = [], tools = [], jobs = [] } = data
  const device = data.catalog?.active
  const name = device?.model || printer?.model || '打印机'
  const active = jobs.filter((j) =>
    ['ready', 'queued', 'printing', 'paused', 'awaiting_clear'].includes(j.status),
  )
  const state = printer?.connected ? printerStates[printer.state] || '状态待核' : '离线'
  const stock = materials.filter((m) => m.available)
  const loaded = materials.filter((m) => m.loaded?.length)
  const chunks = [
    {
      title: name,
      chars: state,
      Icon: Printer,
      body:
        [
          device?.volume?.length && device.volume.join(' × ') + ' mm',
          device?.nozzles?.length && '喷嘴 ' + device.nozzles.join(' / ') + ' mm',
          device?.note,
        ]
          .filter(Boolean)
          .join(' · ') || '设备参数待核对',
    },
    {
      title: '队列',
      chars: active.length + ' 项未结束',
      Icon: Clock3,
      body:
        (Number.isFinite(data.waitMin)
          ? '前方工作量约 ' + Math.max(0, Math.ceil(data.waitMin)) + ' 分钟'
          : '工作量待估') + '，开打时间待机主确认。',
    },
    {
      title: '实机上料',
      chars: printer?.connected ? '设备反馈' : '未连接',
      Icon: Layers,
      body:
        printer?.connected && loaded.length
          ? loaded.map((m) => m.loaded.join('/') + ' 号 ' + m.material + ' ' + m.color).join('、')
          : '尚未匹配到实机材料，不能据此判断槽位为空。',
    },
  ]
  if (manualSlots.length)
    chunks.push({
      title: '手工登记',
      chars: '仅供参考',
      Icon: Layers,
      body: manualSlots
        .map((s) => {
          const m = materials.find((x) => x.id === s.materialId)
          return s.slot + ' 号 ' + (m ? m.material + ' ' + m.color : '待核')
        })
        .join('、'),
    })
  chunks.push({
    title: '可选耗材',
    chars: data.connected ? stock.length + ' 款' : '库存未连接',
    Icon: Box,
    body: !data.connected ? (
      '请稍后重新查看库存。'
    ) : stock.length ? (
      <div className="flex flex-wrap gap-y-1.5">
        {stock.map((m) => (
          <EntityChip
            key={m.id}
            color={m.hex}
            name={m.material + ' ' + m.color + (m.verified ? '' : ' · 待验收')}
          />
        ))}
      </div>
    ) : (
      '暂无可选耗材'
    ),
  })
  if (tools.length)
    chunks.push({
      title: '设备与工具',
      chars: tools.length + ' 种',
      Icon: Wrench,
      body: tools.map((t) => t.name + (t.verified ? '' : '（待核）')).join('、'),
    })
  return (
    <Popover.Root>
      <Popover.Trigger className="bcp-trigger" aria-label={name + ' · ' + state + '，查看队列与库存'}>
        <span className="bcp-dot" data-online={!!printer?.connected} />
        {name} · {state}
        <ChevronDown size={14} />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner align="end" sideOffset={8} collisionPadding={12} className="bcp-position">
          <Popover.Popup className="bcp-popup">
            <div className="flex items-center justify-between px-1 pb-2">
              <Popover.Title className="text-sm font-semibold">打印环境</Popover.Title>
              <Popover.Close className="icon-btn" aria-label="关闭打印环境">
                <X size={17} />
              </Popover.Close>
            </div>
            <ContextCards chunks={chunks} />
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}

export function Attachment({ model, onRemove, onApply, disabled, download = false }) {
  if (!model) return null
  const dims = model.dimensions?.map((v) => Number(Number(v).toFixed(2))).join(' × ')
  return (
    <div className="bcp-attach flex items-center gap-2">
      <span className="bcp-file">
        <FileBox size={20} />
      </span>
      <div className="min-w-0 flex-1">
        <strong className="block truncate" title={model.name}>
          {model.name}
        </strong>
        <div className="bcp-muted text-xs tabular-nums">
          {[dims && dims + ' mm', model.triangles != null && model.triangles.toLocaleString() + ' 面']
            .filter(Boolean)
            .join(' · ')}
        </div>
      </div>
      {download && model.id && (
        <a
          className="icon-btn"
          href={'/api/models/' + encodeURIComponent(model.id) + '/download'}
          download
          aria-label="下载模型"
          title="下载模型"
        >
          <Download size={16} />
        </a>
      )}
      {onApply && (
        <Button className="btn sm" onClick={onApply} disabled={disabled}>
          去设置
        </Button>
      )}
      {onRemove && (
        <Button
          className="icon-btn"
          onClick={onRemove}
          aria-label="移除附件"
          title="移除附件"
          disabled={disabled}
        >
          <X size={16} />
        </Button>
      )}
    </div>
  )
}

const fields = {
  layerHeight: ['层高', ' mm'],
  nozzle: ['喷嘴', ' mm'],
  infill: ['填充', '%'],
  walls: ['壁圈', ' 圈'],
  copies: ['份数', ' 份'],
  scale: ['缩放', '%'],
  supports: ['支撑', ''],
  notes: ['备注', ''],
}

// Beautiful UI ApprovalCard + DiffTable. No simulated approval, every selection is passed to the setup form.
function DraftCard({ entry, materials = [], apply, preview, setPreview, busy }) {
  const { model, settings, warning, missingModel, missingSourceModel } = entry
  const [edits, setEdits] = useState({})
  const [details, setDetails] = useState(false)
  const toggleEdit = (key) => setEdits((current) => ({ ...current, [key]: !current[key] }))
  const rows = []
  const selected = (settings?.materialIds || []).map((id) => materials.find((m) => m.id === id))
  if (selected.length)
    rows.push({
      key: 'materialIds',
      label: '耗材',
      value: selected.map((m, i) =>
        m ? (
          <EntityChip
            key={i}
            color={m.hex}
            name={
              m.material + ' ' + m.color + (!m.available ? ' · 暂不可用' : !m.verified ? ' · 待验收' : '')
            }
          />
        ) : (
          <span key={i}>材料已变更</span>
        ),
      ),
      unavailable: selected.some((m) => !m?.available),
    })
  for (const [key, [label, suffix]] of Object.entries(fields)) {
    const v = settings?.[key]
    if (v != null && v !== '')
      rows.push({
        key,
        label,
        value: typeof v === 'boolean' ? (v ? '开启' : '关闭') : String(v) + suffix,
      })
  }
  const included = rows.filter((row) => !edits[row.key] && !row.unavailable)
  const missing = missingModel || missingSourceModel
  const opened = !!model && preview != null && entry.key === preview
  const submit = () =>
    apply({
      ...entry,
      settings: Object.fromEntries(included.map(({ key }) => [key, settings[key]])),
    })
  if (!model && !rows.length && !missing) return warning ? <p className="bcp-note">{warning}</p> : null
  const selectedKeys = new Set(included.map((row) => row.key))
  const summary = [
    selectedKeys.has('materialIds') && selected[0]?.material,
    selectedKeys.has('layerHeight') && settings.layerHeight + ' mm',
    selectedKeys.has('infill') && '填充 ' + settings.infill + '%',
    selectedKeys.has('copies') && settings.copies + ' 份',
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <div className="bcp-draft bcp-panel relative overflow-hidden">
      {model && (
        <div className="bcp-heading">
          <Attachment model={model} download />
          <Button
            className="icon-btn"
            aria-label={opened ? '收起预览' : '预览模型'}
            title={opened ? '收起预览' : '预览模型'}
            onClick={() => setPreview(opened ? null : entry.key)}
            aria-expanded={opened}
          >
            {opened ? <ChevronDown /> : <Box />}
          </Button>
        </div>
      )}
      {opened && (
        <div className="bcp-preview">
          <Suspense fallback={<Working label="正在加载预览" />}>
            <ModelViewer
              model={model}
              color={selectedKeys.has('materialIds') ? selected[0]?.hex : undefined}
            />
          </Suspense>
        </div>
      )}
      {details && !!rows.length && (
        <table aria-label="建议打印参数" className="w-full table-fixed border-collapse text-left">
          <colgroup>
            <col className="w-[23%]" />
            <col className="w-[57%]" />
            <col className="w-[20%]" />
          </colgroup>
          <thead>
            <tr>
              {['参数', '建议值', '带入'].map((h) => (
                <th key={h} className="bcp-muted text-xs font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key} data-omitted={row.unavailable || !!edits[row.key]}>
                <td>{row.label}</td>
                <td className="tabular-nums">{row.value}</td>
                <td>
                  <label>
                    <input
                      type="checkbox"
                      aria-label={'带入' + row.label}
                      checked={!row.unavailable && !edits[row.key]}
                      disabled={busy || row.unavailable}
                      onChange={() => toggleEdit(row.key)}
                    />
                  </label>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {rows.some((row) => row.unavailable) && (
        <p className="bcp-note">库存已变化，本次不带入耗材选择。请在打印设置中重新选料。</p>
      )}
      {(missing || warning) && (
        <p className="bcp-note">{missing ? '原附件已不可用，请重新选择模型。' : warning}</p>
      )}
      <div className="bcp-footer">
        {!!rows.length && (
          <Button className="bcp-summary" aria-expanded={details} onClick={() => setDetails(!details)}>
            <Settings2 />
            <span>
              参数 {included.length}/{rows.length}
            </span>
            {summary && <small>{summary}</small>}
            <ChevronDown />
          </Button>
        )}
        <Button
          className="btn primary sm"
          disabled={busy || missing || (!model && !included.length)}
          onClick={submit}
        >
          {model ? '确认打印参数' : '采纳参数'}
          <ArrowRight size={16} />
        </Button>
      </div>
    </div>
  )
}

// Beautiful UI ChatComposer / Section, using real messages only.
export function Reply({ entry, materials, apply, preview, setPreview, busy, onRetry }) {
  return (
    <article className="bcp-reply flex w-full flex-col gap-1.5">
      <div className="bcp-author bcp-muted flex items-center gap-1.5 text-xs leading-[1.3]">
        <img src="/mark.svg" alt="" width={18} height={18} />
        <span className="font-medium">Printroom</span>
        <span>{sources[entry.provider] || entry.provider}</span>
        <MessageActions text={entry.content} onRetry={onRetry} disabled={busy} />
      </div>
      <p dir="auto" className="bcp-body">
        {entry.content}
      </p>
      <DraftCard {...{ entry, materials, apply, preview, setPreview, busy }} />
    </article>
  )
}
