/*! Printroom data adapters. See src/upstream/{beautiful,coss,affect}/ for MIT component sources. */
import {
  forwardRef,
  lazy,
  memo,
  Suspense,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import {
  ArrowUpRight,
  ArrowRight,
  Box,
  ChevronDown,
  Download,
  FileBox,
  PanelRightOpen,
  Paperclip,
  Settings2,
  X,
} from 'lucide-react'
import { ContextCards, EntityChip } from '../upstream/beautiful/Chat'
import { AssistantAvatar } from '../chat/AssistantAvatar'
import { Spinner } from '../upstream/affect/spinner'
import { Button } from '../upstream/coss/ui/button'
import { Textarea } from '../upstream/coss/ui/textarea'
import ActionIcon from '@lobehub/ui/es/ActionIcon/ActionIcon'
import Block from '@lobehub/ui/es/Block/Block'
import LobeButton from '@lobehub/ui/es/Button/Button'
import EntityCard from '@lobehub/ui/es/EntityCard/EntityCard'
import LayoutToc from '@lobehub/ui/es/Layout/components/LayoutToc'
import Tag from '@lobehub/ui/es/Tag/Tag'
import ChatHeader from '@lobehub/ui/es/chat/ChatHeader/ChatHeader'
import ChatItem from '@lobehub/ui/es/chat/ChatItem/ChatItem'
import { ScrollArea } from '@lobehub/ui/es/ScrollArea/ScrollArea'
import { Checkbox } from '../upstream/coss/ui/checkbox'
import { Select, SelectItem, SelectTrigger, SelectValue, SelectPopup } from '../upstream/coss/ui/select'
import { Table, TableHeader, TableBody, TableHead, TableRow, TableCell } from '../upstream/coss/ui/table'
import {
  Popover,
  PopoverTrigger,
  PopoverPopup,
  PopoverTitle,
  PopoverClose,
} from '../upstream/coss/ui/popover'
import { Tooltip, TooltipProvider, TooltipTrigger, TooltipContent } from '../upstream/coss/ui/tooltip'
import { stockOf } from '../material-stock.mjs'
import './ChatParts.css'

// assistant-ui tooltip-icon-button.tsx (MIT, see LICENSE.assistant-ui).
export const TooltipIconButton = forwardRef(
  ({ children, tooltip, side = 'top', className, ...rest }, ref) => {
    return (
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger
            data-slot={rest['data-slot'] ?? 'button'}
            render={
              <Button
                aria-label={tooltip}
                variant="ghost"
                size="icon"
                {...rest}
                className={className}
                ref={ref}
              />
            }
          >
            {children}
            <span className="aui-sr-only sr-only">{tooltip}</span>
          </TooltipTrigger>
          <TooltipContent side={side}>{tooltip}</TooltipContent>
        </Tooltip>
      </TooltipProvider>
    )
  },
)

TooltipIconButton.displayName = 'TooltipIconButton'
const ModelViewer = lazy(() => import('../ModelViewer'))
export function Working({ label = '正在生成回复', indicator }) {
  return (
    <span className="bcp-working" role="status" aria-live="polite">
      {indicator ?? <Spinner size={16} />}
      {label}
    </span>
  )
}
export { AssistantAvatar }

// ThinkingState.tsx header only. Mount during an actual pending request,
// without the registry's synthetic stage sequence or example trace.
export function ThinkingState({ provider, label }) {
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    const start = performance.now()
    const timer = setInterval(() => setSeconds(Math.floor((performance.now() - start) / 1000)), 1000)
    return () => clearInterval(timer)
  }, [])
  return (
    <div className="bcp-thinking flex w-fit items-center gap-2 py-1">
      <AssistantAvatar provider={provider} size={34} state="thinking" />
      <span role="status" className="bcp-active text-[13px] font-medium">
        {label}
      </span>
      <span role="timer" aria-live="off" aria-label="已等待" className="bcp-seconds tabular-nums">
        {seconds} 秒
      </span>
    </div>
  )
}

function stockLabel(m) {
  if (!m.available) return '暂不可用'
  const { verifiedG, pendingG } = stockOf(m)
  if (!pendingG) return ''
  return verifiedG ? '已验收 ' + verifiedG + ' g，另有待验收卷' : '待验收'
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
  const state = printer?.connected
    ? printerStates[printer.state] || '状态待核'
    : import.meta.env?.VITE_PRINTROOM_PENDING?.trim() || '离线'
  const stock = materials.filter((m) => m.available)
  const loaded = printer?.connected ? materials.filter((m) => m.loaded?.length) : []
  const reported = new Map((printer?.connected ? data.liveSlots || [] : []).map((s) => [s.slot, s]))
  const chunks = [
    {
      title: name,
      chars: state,
      source: '设备配置',
      badge: '3D',
      tone: 'bg-zinc-500',
      body:
        [
          !printer?.connected && '设备离线，无法确认实机上料',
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
      source: '当前队列',
      badge: 'Q',
      tone: 'bg-blue-500',
      body:
        (Number.isFinite(data.waitMin)
          ? '前方工作量约 ' + Math.max(0, Math.ceil(data.waitMin)) + ' 分钟'
          : '工作量待估') + '，开打时间待机主确认。',
    },
    {
      title: '实机上料',
      chars: printer?.connected ? '设备反馈' : '未连接',
      source: '打印机反馈',
      badge: 'P',
      tone: 'bg-teal-600',
      body:
        printer?.connected && loaded.length
          ? loaded
              .flatMap((m) =>
                m.loaded.map((slot) => {
                  const grams = reported.get(slot)?.reportedG
                  return (
                    slot +
                    ' 号 ' +
                    m.material +
                    ' ' +
                    m.color +
                    (grams == null ? '' : '（设备约 ' + grams + ' g）')
                  )
                }),
              )
              .join('、')
          : '尚未匹配到实机材料，不能据此判断槽位为空。',
    },
  ]
  if (manualSlots.length)
    chunks.push({
      title: '手工登记',
      chars: '仅供参考',
      source: '机主记录',
      badge: 'M',
      tone: 'bg-amber-600',
      body: manualSlots
        .map((s) => {
          const m = materials.find((x) => x.id === s.materialId)
          const live = reported.get(s.slot)
          const conflict = live?.materialId && live.materialId !== s.materialId
          return (
            s.slot +
            ' 号 ' +
            (m ? m.material + ' ' + m.color : '待核') +
            (conflict ? '（与设备不符）' : live?.materialId === null ? '（设备未匹配）' : '')
          )
        })
        .join('、'),
    })
  chunks.push({
    title: '可选耗材',
    chars: data.connected ? stock.length + ' 款' : '库存未连接',
    source: '耗材清单',
    badge: 'F',
    tone: 'bg-purple-500',
    body: !data.connected ? (
      '请稍后重新查看库存。'
    ) : stock.length ? (
      <span className="flex flex-wrap gap-y-1.5">
        {stock.map((m) => (
          <EntityChip
            monogram=""
            className="bcp-pill"
            key={m.id}
            color={m.hex}
            name={[m.material + ' ' + m.color, stockLabel(m)].filter(Boolean).join(' · ')}
          />
        ))}
      </span>
    ) : (
      '暂无可选耗材'
    ),
  })
  if (tools.length)
    chunks.push({
      title: '设备与工具',
      chars: tools.length + ' 种',
      source: '配件清单',
      badge: 'T',
      tone: 'bg-zinc-500',
      body: tools.map((t) => t.name + (t.verified ? '' : '（待核）')).join('、'),
    })
  return (
    <Popover>
      <PopoverTrigger
        className="bcp-trigger"
        aria-label={
          name + ' · ' + state + (!printer?.connected && state !== '离线' ? '，离线' : '') + '，查看队列与库存'
        }
      >
        <span className="bcp-dot" data-online={!!printer?.connected} />
        {name} · {state}
        <ChevronDown size={14} />
      </PopoverTrigger>
      <PopoverPopup align="end" sideOffset={8} className="bcp-popup bui-theme">
        <div className="bcp-context-heading flex items-center justify-between px-1 pb-2">
          <PopoverTitle className="text-sm font-semibold">打印环境</PopoverTitle>
          <PopoverClose render={<TooltipIconButton tooltip="关闭打印环境" />}>
            <X size={17} />
          </PopoverClose>
        </div>
        <ContextCards chunks={chunks} labels={{ header: '数据来源', count: String(chunks.length) }} />
      </PopoverPopup>
    </Popover>
  )
}

/*! Beautiful UI ToolChips.tsx, MIT © 2026 Shane Levine (upstream/beautiful/LICENSE).
 * Adapt the expandable tool-call row to actual preview and parameter panels.
 * No staged calls, simulated diffs or additional tool results. */
function ToolChip({ icon: Icon, label, chip, open, onClick, className, ...props }) {
  return (
    <Button
      variant="ghost"
      size="sm"
      aria-expanded={open}
      onClick={onClick}
      className={
        'bcp-tool group/row flex min-w-0 items-center gap-2 rounded-control text-left transition-colors duration-100 hover:bg-hover-2 ' +
        className
      }
      {...props}
    >
      <span
        className="bcp-tool-icon relative flex size-4 shrink-0 items-center justify-center text-ink-3"
        aria-hidden="true"
      >
        <Icon className="transition-opacity duration-100 group-hover/row:opacity-0" />
        <ChevronDown className="absolute transition-[opacity,transform] duration-150 group-hover/row:opacity-100" />
      </span>
      <span className="min-w-0 truncate text-[12.5px] font-medium text-ink">{label}</span>
      {chip && (
        <small className="inline-flex min-w-0 cursor-pointer items-center truncate rounded-chip bg-field px-1.5 text-[11.5px] text-ink-2 shadow-hairline transition-colors duration-100 hover:bg-hover-2">
          {chip}
        </small>
      )}
    </Button>
  )
}

export function Attachment({
  model,
  onRemove,
  onApply,
  disabled,
  download = false,
  previewToggle,
  opened,
  comparison,
  onDock,
  docked,
}) {
  if (!model) return null
  const dims = model.dimensions?.map((v) => Number(Number(v).toFixed(2))).join(' × ')
  const info = [dims && dims + ' mm', model.triangles != null && model.triangles.toLocaleString() + ' 面']
    .filter(Boolean)
    .join(' · ')
  return (
    <div className="bcp-attach flex items-center gap-2" data-comparison={!!comparison}>
      {previewToggle ? (
        <ToolChip
          icon={Box}
          label={model.name}
          chip={comparison || info}
          open={opened}
          onClick={previewToggle}
          className="bcp-model"
          aria-label={opened ? '收起预览' : '预览模型'}
          aria-description={[model.name, comparison, info].filter(Boolean).join(' · ')}
          title={[model.name, info].filter(Boolean).join(' · ')}
        />
      ) : (
        <>
          <span className="bcp-file">
            <FileBox size={20} />
          </span>
          <div className="min-w-0 flex-1">
            <strong className="block truncate" title={model.name}>
              {model.name}
            </strong>
            <div className="bcp-muted text-xs tabular-nums">{info}</div>
          </div>
        </>
      )}
      {onDock && docked && (
        <Tag size="small" color="success" className="bcp-preview-label">
          右侧预览中
        </Tag>
      )}
      {onDock && model.id && (
        <ActionIcon
          icon={PanelRightOpen}
          aria-label={docked ? '返回内联预览' : '在右侧预览'}
          title={docked ? '返回内联预览' : '在右侧预览'}
          aria-pressed={docked}
          aria-description={model.name}
          className="bcp-dock-button"
          onClick={onDock}
        />
      )}
      {download && model.id && (
        <TooltipIconButton
          render={<a />}
          href={'/api/models/' + encodeURIComponent(model.id) + '/download'}
          download
          tooltip="下载模型"
        >
          <Download size={16} />
        </TooltipIconButton>
      )}
      {onApply && (
        <Button size="sm" onClick={onApply} disabled={disabled}>
          去设置
        </Button>
      )}
      {onRemove && (
        <TooltipIconButton onClick={onRemove} tooltip="移除附件" disabled={disabled}>
          <X size={16} />
        </TooltipIconButton>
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

// The 3D preview and hand-off keep the exact parameters selected on this draft.
function modelComparison(entry, inputLabel) {
  const { sourceModel, model, modelOperation } = entry
  if (!sourceModel?.id || !model?.id || sourceModel.id === model.id) return
  if (modelOperation && modelOperation !== 'edit') return
  const before = sourceModel.dimensions
  const after = model.dimensions
  if (
    ![before, after].every(
      (d) => Array.isArray(d) && d.length === 3 && d.every((n) => Number.isFinite(n) && n >= 0),
    )
  )
    return
  const fmt = (n) => Number(n.toFixed(2))
  const equalSides = (d) => d.every((n) => fmt(n) === fmt(d[0]))
  const size = (d) => d.map(fmt).join(' × ')
  // Limit the compact notation to cubes. Aspect changes, rotations and nonuniform scaling need all three axes.
  const pair =
    equalSides(before) && equalSides(after)
      ? '边长 ' + fmt(before[0]) + ' → ' + fmt(after[0]) + ' mm'
      : size(before) + ' → ' + size(after) + ' mm'
  return (inputLabel || '输入') + ' · ' + pair
}

export function DraftCard({
  onInspectParameters,
  onInspectEarlier,
  entry,
  materials = [],
  apply,
  preview,
  setPreview,
  busy,
  volume,
  inputLabel,
  dockId,
  dockModel,
}) {
  const { settings, warning, missingModel, missingSourceModel } = entry
  const model = entry.model || (!missingModel && entry.sourceModel)
  const [edits, setEdits] = useState({})
  const [details, setDetails] = useState(false)
  const tableId = useId()
  const table = useRef(null)
  const actions = useRef(null)
  const wasOpen = useRef(false)
  // Only reveal a card the reader toggled. Never jump to a newer reply or
  // scroll the whole page when revisiting earlier parameters.
  useLayoutEffect(() => {
    if (details === wasOpen.current) return
    wasOpen.current = details
    const footer = actions.current
    const pane = footer?.closest('.prc-scroll')
    if (!pane) return
    const { top, bottom } = pane.getBoundingClientRect()
    const first = (table.current || footer).getBoundingClientRect().top - top - 8
    const last = footer.getBoundingClientRect().bottom - bottom + 8
    // The heading wins if a tall table cannot fit in a single viewport.
    if (first < 0) pane.scrollTop += first
    else if (last > 0) pane.scrollTop += Math.min(first, last)
  }, [details])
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
            monogram=""
            className="bcp-pill"
            key={i}
            color={m.hex}
            name={[m.material + ' ' + m.color, stockLabel(m)].filter(Boolean).join(' · ')}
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
  const note =
    warning === '参数仅供切片预览，确认尺寸、材料和支撑后再提交。'
      ? '提交前请核对尺寸、材料和支撑。'
      : warning
  const opened = !!model && preview != null && entry.key === preview
  const submit = () =>
    apply({
      ...entry,
      settings: Object.fromEntries(included.map(({ key }) => [key, settings[key]])),
    })
  if (!model && !rows.length && !missing) return warning ? <p className="bcp-note">{warning}</p> : null
  const selectedKeys = new Set(included.map((row) => row.key))
  // The dock identifies a file. The hand-off belongs to this turn and its checked settings.
  const docked = !!dockId && model?.id === dockId
  const scale = selectedKeys.has('scale') ? settings.scale : 100
  const width = (model?.dimensions?.[0] * scale) / 100
  const widthLabel = Number.isFinite(width) && width > 0 ? '宽 ' + Number(width.toFixed(2)) + ' mm' : ''
  const confirmLabel = model ? ['确认打印参数', widthLabel].filter(Boolean).join(' · ') : '采纳参数'

  const highlights = [
    selectedKeys.has('materialIds') && selected[0]?.material,
    selectedKeys.has('layerHeight') && settings.layerHeight + ' mm',
    selectedKeys.has('infill') && '填充 ' + settings.infill + '%',
    selectedKeys.has('copies') && settings.copies + ' 份',
  ].filter(Boolean)
  const count = '已选 ' + included.length + ' 项'
  const summary = included.length === rows.length && highlights.length ? highlights.join(' · ') : count
  const compact =
    selectedKeys.has('layerHeight') && included.length === rows.length
      ? '层高 ' + settings.layerHeight + ' mm'
      : count
  return (
    <Block
      variant="outlined"
      gap={0}
      className="bcp-draft bcp-panel relative overflow-hidden bui-theme"
      data-previewed={docked || undefined}
    >
      {model && (
        <div className="bcp-heading">
          <Attachment
            model={model}
            comparison={modelComparison(entry, inputLabel)}
            docked={docked}
            onDock={dockModel ? (event) => dockModel(model.id, entry.key, event.currentTarget) : undefined}
            download
            opened={opened}
            previewToggle={() => {
              onInspectEarlier?.()
              setPreview(opened ? null : entry.key)
            }}
          />
        </div>
      )}
      {opened && (
        <div className="bcp-preview">
          <Suspense fallback={<Working label="正在加载预览" />}>
            <ModelViewer
              model={model}
              volume={volume}
              scale={scale}
              color={selectedKeys.has('materialIds') ? selected[0]?.hex : undefined}
            />
          </Suspense>
        </div>
      )}
      {details && !!rows.length && (
        <Table
          ref={table}
          id={tableId}
          aria-label="建议打印参数"
          className="w-full table-fixed border-collapse text-left"
        >
          <colgroup>
            <col className="w-[23%]" />
            <col className="w-[57%]" />
            <col className="w-[20%]" />
          </colgroup>
          <TableHeader>
            <TableRow>
              {['参数', '建议值', '带入'].map((h) => (
                <TableHead key={h} className="bcp-muted text-xs font-medium">
                  {h}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.key} data-omitted={row.unavailable || !!edits[row.key]}>
                <TableCell>{row.label}</TableCell>
                <TableCell className="tabular-nums">{row.value}</TableCell>
                <TableCell>
                  <label>
                    <Checkbox
                      aria-label={'带入' + row.label}
                      checked={!row.unavailable && !edits[row.key]}
                      disabled={busy || row.unavailable}
                      onCheckedChange={() => toggleEdit(row.key)}
                    />
                  </label>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {rows.some((row) => row.unavailable) && (
        <p className="bcp-note">库存已变化，本次不带入耗材选择。请在打印设置中重新选料。</p>
      )}
      {(missing || warning) && (
        <p className="bcp-note">{missing ? '原附件已不可用，请重新选择模型。' : note}</p>
      )}
      <div className="bcp-footer" ref={actions}>
        {!!rows.length && (
          <ToolChip
            icon={Settings2}
            className="bcp-summary"
            aria-controls={details ? tableId : undefined}
            label={details ? '收起参数' : '查看参数'}
            chip={
              <>
                <span className="bcp-full">{summary.length <= 33 ? summary : compact}</span>
                <span className="bcp-compact">{compact}</span>
              </>
            }
            title={summary}
            open={details}
            onClick={() => {
              // A tall table starts above the footer. Let its heading stay in view
              // even when expansion grows the very last reply.
              if (!details) onInspectParameters?.()
              else onInspectEarlier?.()
              setDetails(!details)
            }}
          />
        )}
        <LobeButton
          variant="primary"
          icon={ArrowRight}
          iconPosition="end"
          className="bcp-confirm"
          aria-label={confirmLabel}
          aria-description={model?.id ? [model.name, '#' + model.id.slice(0, 8)].join(' · ') : model?.name}
          size="middle"
          disabled={busy || missing || (!model && !included.length)}
          onClick={submit}
        >
          <span>
            {model ? '确认打印参数' : '采纳参数'}
            {widthLabel && <span className="bcp-confirm-size"> · {widthLabel}</span>}
          </span>
        </LobeButton>
      </div>
    </Block>
  )
}

function previewVersions(messages) {
  const versions = new Map()
  let number = 0
  for (const turn of messages) {
    if (turn.role !== 'assistant') continue
    const source = turn.sourceModel
    if (source?.id && !versions.has(source.id)) versions.set(source.id, { model: source, label: '输入文件' })
    const output = turn.model
    if (output?.id && !versions.has(output.id))
      versions.set(output.id, { model: output, label: '结果 ' + ++number })
    // Suggestions describe the output, never the input of a transform.
    const version = versions.get((output || (!turn.missingModel && source))?.id)
    if (version && turn.settings?.materialIds?.length) version.materialIds = turn.settings.materialIds
  }
  return [...versions.values()]
}

const fileSizeText = ({ dimensions }) =>
  Array.isArray(dimensions) && dimensions.length === 3 && dimensions.every(Number.isFinite)
    ? dimensions.map((n) => Number(n.toFixed(2))).join(' × ') + ' mm'
    : '尺寸待核对'

// Portaled popups can outlive their closing animation. Only live overlays own Escape.
function hasOpenOverlay() {
  const overlays = document.querySelectorAll(
    '[role="dialog"],[role="alertdialog"],[role="menu"],[role="listbox"],dialog[open]',
  )
  return Array.from(overlays).some((element) => {
    if (element.closest('[hidden],[inert],[aria-hidden="true"],[data-ending-style],[data-closed]'))
      return false
    return element.checkVisibility
      ? element.checkVisibility({ visibilityProperty: true })
      : element.getClientRects().length > 0 && getComputedStyle(element).visibility === 'visible'
  })
}

function usePanelFocus(onClose, pickerTrigger, topicId) {
  const title = useRef(null)
  useEffect(() => {
    title.current?.focus({ preventScroll: true })
  }, [topicId])
  useEffect(() => {
    const close = (event) => {
      if (
        event.key !== 'Escape' ||
        pickerTrigger?.current?.getAttribute('aria-expanded') === 'true' ||
        event.repeat ||
        event.defaultPrevented ||
        event.isComposing ||
        event.target?.closest?.('textarea, input, [contenteditable]') ||
        hasOpenOverlay()
      )
        return
      onClose()
    }
    // Inspect the open state before the Select consumes Escape and restores trigger focus.
    document.addEventListener('keydown', close, true)
    return () => document.removeEventListener('keydown', close, true)
  }, [onClose, pickerTrigger])
  return title
}

// Lobe UI src/Layout/Layout.tsx · MIT © 2023 LobeHub. Right slot uses the file, never a mutable print draft.
export function PreviewPanel({ id, messages, materials = [], volume, onChange, onClose, actions, paused }) {
  const list = useMemo(() => previewVersions(messages), [messages])
  const active = list.find((item) => item.model.id === id)
  const pickerTrigger = useRef(null)
  const options = useMemo(
    () =>
      list.map(({ model, label }) => ({
        value: model.id,
        label: label + ' · ' + fileSizeText(model) + ' · ' + model.name,
      })),
    [list],
  )
  const title = usePanelFocus(onClose, pickerTrigger)
  if (!active) return null
  const { model, materialIds = [] } = active
  const suggested = materialIds.map((id) => materials.find((m) => m.id === id))
  const first = suggested[0]
  const unavailable = suggested.some((m) => !m?.available)
  const color = unavailable ? undefined : first?.hex
  const previewLabel = unavailable
    ? '建议耗材暂不可用，显示默认示意色'
    : color
      ? [suggested.length > 1 ? '首色示意' : '建议色', first.material, first.color, stockLabel(first)]
          .filter(Boolean)
          .join(' · ')
      : '默认示意色'
  return (
    <LayoutToc className="bcp-side" role="complementary" aria-label="模型版本预览" tocWidth="100%">
      <div className="bcp-side-header">
        <h2 tabIndex={-1} ref={title}>
          模型预览
        </h2>
        <Select
          items={options}
          value={id}
          onValueChange={(value) => {
            if (value) onChange(value)
          }}
        >
          <SelectTrigger ref={pickerTrigger} aria-label="切换预览版本">
            <SelectValue />
          </SelectTrigger>
          <SelectPopup alignItemWithTrigger={false} className="bcp-versions">
            {options.map((option) => (
              <SelectItem key={option.value} value={option.value} label={option.label}>
                <bdi>{option.label}</bdi>
                <small>#{option.value.slice(0, 8)}</small>
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
        <TooltipIconButton
          render={<a />}
          href={'/api/models/' + encodeURIComponent(id) + '/download'}
          download
          tooltip="下载预览文件"
        >
          <Download size={17} />
        </TooltipIconButton>
        {actions}
      </div>
      <div className="bcp-side-view">
        {!paused && (
          <Suspense fallback={<Working label="正在加载预览" />}>
            <ModelViewer key={id} model={model} volume={volume} color={color} />
          </Suspense>
        )}
      </div>
      <footer aria-live="polite">
        <EntityCard
          className="bcp-metadata"
          layout="horizontal"
          width="100%"
          title={<bdi title={model.name}>{model.name}</bdi>}
          description={
            <span>
              {fileSizeText(model)}
              {Number.isSafeInteger(model.triangles)
                ? ' · ' + model.triangles.toLocaleString('zh-CN') + ' 面'
                : ''}{' '}
              · #{id.slice(0, 8)}
            </span>
          }
          meta={
            <span className="bcp-panel-meta">
              <span>
                {color && <i aria-hidden style={{ backgroundColor: color }} />}
                {previewLabel}
              </span>
              <span>按文件原尺寸预览，切换版本不改变附件或选料。</span>
            </span>
          }
        />
      </footer>
    </LayoutToc>
  )
}

// Lobe ChatItem's render slot intentionally bypasses Markdown and its media loaders.
// Render replies without mounting a second thread runtime or model viewer.
const TopicTurn = memo(function TopicTurn({ entry, sources }) {
  const user = entry.role === 'user'
  const model = entry.model || (!entry.missingModel && entry.sourceModel)
  const label =
    entry.provider === 'codex'
      ? { cli: '本机 Codex', api: 'Codex API' }[entry.codexMode] || 'Codex'
      : sources?.[entry.provider] || '打印助手'
  const text = typeof entry.content === 'string' ? entry.content : ''
  return (
    <ChatItem
      className="bcp-topic-turn"
      aria-label={user ? '我的问题' : '助手回复'}
      placement={user ? 'right' : 'left'}
      variant={user ? 'bubble' : 'docs'}
      showAvatar={!user}
      showTitle={!user}
      avatarProps={{ size: 28 }}
      avatar={
        user
          ? { title: '我' }
          : { title: label, avatar: <AssistantAvatar size={28} provider={entry.provider} /> }
      }
      renderMessage={() => (
        <>
          {text && (
            <div className="bcp-topic-text" dir="auto">
              {text}
            </div>
          )}
          {model ? (
            <div className="bcp-topic-file">
              <Box aria-hidden size={14} />
              <bdi>{model.name}</bdi>
              <span>{fileSizeText(model)}</span>
              {model.tag && <bdi>{model.tag}</bdi>}
            </div>
          ) : (
            (entry.missingModel || entry.missingSourceModel) && <span className="bcp-note">原附件不可用</span>
          )}
        </>
      )}
    />
  )
})

function TopicComposer({ editor }) {
  const picker = useRef(null)
  const disabled = !!editor.blocked || !editor.text.trim() || editor.text.length > 2000
  return (
    <div className="bcp-topic-compose">
      <div className="bcp-topic-box">
        {editor.attachment && (
          <div className="bcp-topic-actions">
            <Box size={15} aria-hidden />
            <div className="min-w-0 flex-1">
              <bdi className="block" title={editor.attachment}>
                {editor.attachment}
              </bdi>
              {editor.selected ? (
                <div className="bcp-topic-file">
                  <span>{editor.differs ? '将沿用原附件' : '下次使用'}</span>
                  <span>{fileSizeText(editor.selected)}</span>
                  {editor.selected.tag && <bdi>{editor.selected.tag}</bdi>}
                </div>
              ) : (
                Number.isFinite(editor.incomingBytes) && (
                  <div className="bcp-topic-file">
                    待上传 · {editor.incomingBytes.toLocaleString('zh-CN')} 字节
                  </div>
                )
              )}
            </div>
            {editor.canRemove && (
              <ActionIcon size="small" icon={X} aria-label="移除对照附件" onClick={editor.remove} />
            )}
          </div>
        )}
        <Textarea
          unstyled
          aria-label="追问对照话题"
          placeholder="继续追问这个话题"
          rows={2}
          maxLength={2000}
          value={editor.text}
          onChange={(event) => editor.setText(event.target.value)}
          onPaste={(event) => {
            if (event.clipboardData.files.length) {
              event.preventDefault()
              editor.stage(event.clipboardData.files)
            }
          }}
          onKeyDown={(event) => {
            if (
              event.key !== 'Enter' ||
              event.shiftKey ||
              event.nativeEvent.isComposing ||
              event.keyCode === 229
            )
              return
            event.preventDefault()
            if (!disabled && !event.repeat) editor.send()
          }}
        />
        <div className="bcp-topic-actions">
          <input
            hidden
            ref={picker}
            type="file"
            accept=".stl,.obj,.3mf"
            aria-label="选择对照模型文件"
            disabled={!editor.canAttach}
            onChange={(event) => {
              editor.stage(event.target.files)
              event.target.value = ''
            }}
          />
          <ActionIcon
            icon={Paperclip}
            disabled={!editor.canAttach}
            aria-label="添加对照附件"
            title="添加对照附件"
            onClick={() => picker.current?.click()}
          />
          <bdi>{editor.route}</bdi>
          <LobeButton variant="primary" shape="round" disabled={disabled} onClick={editor.send}>
            切换并发送
          </LobeButton>
        </div>
      </div>
      <p role="status">
        {editor.blocked ||
          (editor.online
            ? '文字和打印摘要将联网处理，模型文件不外发。'
            : '发送后在主栏回复，草稿随话题保留。')}
      </p>
    </div>
  )
}

export function TopicPanel({ row, close, open, sources, busy, editor }) {
  const title = usePanelFocus(close, null, row.id)
  const viewport = useRef(null)
  useEffect(() => {
    const pane = viewport.current
    if (pane) pane.scrollTop = pane.scrollHeight
  }, [row.id])
  const name = row.title || '未命名话题'
  const messages = row.messages.filter((turn) => turn.role === 'assistant' || turn.role === 'user')
  return (
    <LayoutToc className="bcp-side bcp-topic" role="complementary" aria-label="话题对照" tocWidth="100%">
      <ChatHeader
        className="bcp-topic-header"
        height={52}
        paddingInline={14}
        gap={8}
        gaps={{ left: 8, right: 4 }}
        styles={{ left: { paddingInline: 0, minWidth: 0 }, right: { overflow: 'visible' } }}
        left={
          <>
            <Tag size="small">对照</Tag>
            <h2 tabIndex={-1} ref={title} title={name}>
              <bdi>{name}</bdi>
            </h2>
          </>
        }
        right={
          <>
            <LobeButton
              variant="ghost"
              icon={ArrowUpRight}
              size="small"
              onClick={() => open()}
              disabled={busy}
              title={busy ? '请等待当前回复完成' : '打开该话题'}
            >
              打开该话题
            </LobeButton>
            <ActionIcon icon={X} aria-label="关闭话题对照" title="关闭话题对照" onClick={() => close()} />
          </>
        }
      />
      <ScrollArea
        key={row.id}
        disableContentFit
        className="bcp-topic-scroll"
        viewportProps={{
          role: 'region',
          'aria-label': '对照消息',
          ref: viewport,
          tabIndex: 0,
          className: 'bcp-topic-viewport',
        }}
        contentProps={{ className: 'bcp-topic-list' }}
      >
        {messages.length ? (
          messages.map((entry, index) => (
            <TopicTurn key={entry.key || index} entry={entry} sources={sources} />
          ))
        ) : (
          <p className="bcp-note">这个话题还没有消息。</p>
        )}
      </ScrollArea>
      <TopicComposer editor={editor} />
    </LayoutToc>
  )
}
