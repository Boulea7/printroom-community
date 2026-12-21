/*! Printroom data adapters. See src/upstream/{beautiful,coss,affect}/ for MIT component sources. */
import { forwardRef, lazy, Suspense, useEffect, useState } from 'react'
import { ArrowRight, Box, ChevronDown, Download, FileBox, Settings2, X } from 'lucide-react'
import { ContextCards, EntityChip } from '../upstream/beautiful/Chat'
import { AssistantAvatar } from '../chat/AssistantAvatar'
import { Spinner } from '../upstream/affect/spinner'
import { Button } from '../upstream/coss/ui/button'
import { Card } from '../upstream/coss/ui/card'
import { Checkbox } from '../upstream/coss/ui/checkbox'
import { Table, TableHeader, TableBody, TableHead, TableRow, TableCell } from '../upstream/coss/ui/table'
import {
  Popover,
  PopoverTrigger,
  PopoverPopup,
  PopoverTitle,
  PopoverClose,
} from '../upstream/coss/ui/popover'
import { Tooltip, TooltipProvider, TooltipTrigger, TooltipContent } from '../upstream/coss/ui/tooltip'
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
  const loaded = materials.filter((m) => m.loaded?.length)
  const chunks = [
    {
      title: name,
      chars: state,
      source: '设备配置',
      badge: '3D',
      tone: 'bg-zinc-500',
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
          ? loaded.map((m) => m.loaded.join('/') + ' 号 ' + m.material + ' ' + m.color).join('、')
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
          return s.slot + ' 号 ' + (m ? m.material + ' ' + m.color : '待核')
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
            name={m.material + ' ' + m.color + (m.verified ? '' : ' · 待验收')}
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
      <PopoverTrigger className="bcp-trigger" aria-label={name + ' · ' + state + '，查看队列与库存'}>
        <span className="bcp-dot" data-online={!!printer?.connected} />
        {name} · {state}
        <ChevronDown size={14} />
      </PopoverTrigger>
      <PopoverPopup align="end" sideOffset={8} className="bcp-popup bui-theme">
        <div className="flex items-center justify-between px-1 pb-2">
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

export function Attachment({ model, onRemove, onApply, disabled, download = false, previewToggle, opened }) {
  if (!model) return null
  const dims = model.dimensions?.map((v) => Number(Number(v).toFixed(2))).join(' × ')
  const info = [dims && dims + ' mm', model.triangles != null && model.triangles.toLocaleString() + ' 面']
    .filter(Boolean)
    .join(' · ')
  return (
    <div className="bcp-attach flex items-center gap-2">
      {previewToggle ? (
        <ToolChip
          icon={Box}
          label={model.name}
          chip={info}
          open={opened}
          onClick={previewToggle}
          className="bcp-model"
          aria-label={opened ? '收起预览' : '预览模型'}
          aria-description={[model.name, info].filter(Boolean).join(' · ')}
          title={model.name}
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
export function DraftCard({ entry, materials = [], apply, preview, setPreview, busy, volume }) {
  const { settings, warning, missingModel, missingSourceModel } = entry
  const model = entry.model || (!missingModel && entry.sourceModel)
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
            monogram=""
            className="bcp-pill"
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
    <Card className="bcp-draft bcp-panel relative overflow-hidden bui-theme">
      {model && (
        <div className="bcp-heading">
          <Attachment
            model={model}
            download
            opened={opened}
            previewToggle={() => setPreview(opened ? null : entry.key)}
          />
        </div>
      )}
      {opened && (
        <div className="bcp-preview">
          <Suspense fallback={<Working label="正在加载预览" />}>
            <ModelViewer
              model={model}
              volume={volume}
              scale={selectedKeys.has('scale') ? settings.scale : 100}
              color={selectedKeys.has('materialIds') ? selected[0]?.hex : undefined}
            />
          </Suspense>
        </div>
      )}
      {details && !!rows.length && (
        <Table aria-label="建议打印参数" className="w-full table-fixed border-collapse text-left">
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
        <p className="bcp-note">{missing ? '原附件已不可用，请重新选择模型。' : warning}</p>
      )}
      <div className="bcp-footer">
        {!!rows.length && (
          <ToolChip
            icon={Settings2}
            className="bcp-summary"
            label={'参数 ' + included.length + '/' + rows.length}
            chip={summary}
            open={details}
            onClick={() => setDetails(!details)}
          />
        )}
        <Button
          className="bcp-confirm"
          size="sm"
          disabled={busy || missing || (!model && !included.length)}
          onClick={submit}
        >
          {model ? '确认打印参数' : '采纳参数'}
          <ArrowRight size={16} />
        </Button>
      </div>
    </Card>
  )
}
