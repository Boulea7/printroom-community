import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  Box,
  Printer,
  ClipboardList,
  Palette,
  Ruler,
  Library,
  Check,
  ChevronDown,
  Clock3,
  Download,
  FileBox,
  LockKeyhole,
  Globe,
  MapPin,
  MessageCircle,
  Package,
  Plus,
  RotateCcw,
  TriangleAlert,
  UploadCloud,
  X,
  Grid2X2,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react'
import { Button } from './upstream/coss/ui/button'
import { Form } from './upstream/coss/ui/form'
import { Field, FieldLabel, FieldDescription, FieldError } from './upstream/coss/ui/field'
import { Input } from './upstream/coss/ui/input'
import { Textarea } from './upstream/coss/ui/textarea'
import {
  NumberField,
  NumberFieldGroup,
  NumberFieldInput,
  NumberFieldIncrement,
  NumberFieldDecrement,
  NumberFieldScrubArea,
} from './upstream/coss/ui/number-field'
import { Slider } from './upstream/coss/ui/slider'
import { Switch } from './upstream/coss/ui/switch'
import { Tooltip, TooltipProvider, TooltipPopup, TooltipTrigger } from './upstream/coss/ui/tooltip'
import { Select, SelectItem, SelectTrigger, SelectValue, SelectPopup } from './upstream/coss/ui/select'
import { SegmentedControl, SegmentedControlItem } from './upstream/coss/ui/segmented-control'
import {
  Dialog,
  DialogTrigger,
  DialogClose,
  DialogPopup,
  DialogTitle,
  DialogDescription,
  DialogHeader,
  DialogPanel,
  DialogFooter,
} from './upstream/coss/ui/dialog'
import { FileDropzone } from './upstream/arc/file-dropzone'
import { StatusDot } from './upstream/arc/status-dot'
import { EntityChip } from './upstream/beautiful/raw/components/atoms/EntityChip'
import FineTuneCard from './upstream/beautiful/raw/components/primitives/FineTuneCard'
import ApprovalCard from './upstream/beautiful/ApprovalCard'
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
const basename = (model) =>
  (model?.name || '')
    .replace(/\.[^.]+$/, '')
    .slice(0, 120)
    .replace(/[\uD800-\uDBFF]$/, '')
const label = (m) => m.color + ' · ' + m.material
const size = (n) => (n >= 1048576 ? nfmt(n / 1048576) + ' MiB' : Math.ceil(n / 1024) + ' KiB')
const mass = (n) => (n >= 1000 ? nfmt(n / 1000) + ' kg' : nfmt(n) + ' g')
const dimension = (model, scale) => model?.dimensions?.map((n) => (n * scale) / 100)
const dimensionsText = (v) => v?.map(nfmt).join(' × ') + ' mm'

// Lobe UI src/FormKit/Field.tsx · MIT © 2023 LobeHub, src/upstream/lobe/LICENSE.
function FormField({ label, required, extra, desc, children }) {
  const note = extra ?? desc
  return (
    <Field className="ps-form-field">
      <FieldLabel>
        {label}
        {required && (
          <span aria-hidden className="ps-required">
            *
          </span>
        )}
      </FieldLabel>
      {children}
      {note != null && <FieldDescription className="ps-caption">{note}</FieldDescription>}
      {required && <FieldError match="valueMissing">请填写{label}</FieldError>}
    </Field>
  )
}

// Lobe UI src/FormKit/SubmitFooter.tsx · MIT © 2023 LobeHub, src/upstream/lobe/LICENSE.
function SubmitFooter({ busy, warning, error, hint, connected, summary }) {
  const submitting = busy === 'submit'
  return (
    <footer className="ps-checkout">
      {(error || warning) && (
        <div role="alert" className="ps-warn">
          <TriangleAlert />
          {error || warning}
        </div>
      )}
      <div className="ps-footer-actions">
        {summary}
        <Button
          type="submit"
          size="lg"
          loading={submitting}
          disabled={!!busy || !!hint || !connected || !!warning}
        >
          加入打印队列
          <ArrowRight />
        </Button>
      </div>
      {hint && !warning && <p className="ps-caption">{hint}</p>}
    </footer>
  )
}

// Lobe UI src/Descriptions/Descriptions.tsx · MIT © 2023 LobeHub, src/upstream/lobe/LICENSE.
function Descriptions({ items, column = 1, className = '', valueRender = (item) => item.children }) {
  const columnCount = Math.max(1, Math.floor(column))
  let cursor = 0
  const placements = items.map((item) => {
    const span = Math.min(Math.max(Math.floor(item.span ?? 1), 1), columnCount)
    if (cursor + span > columnCount) cursor = 0
    const start = cursor
    cursor = (cursor + span) % columnCount
    return { span, start }
  })
  return (
    <dl
      className={'ps-descriptions ' + className}
      style={{ gridTemplateColumns: 'repeat(' + columnCount + ', auto minmax(0, 1fr))' }}
    >
      {items.map((item, index) => {
        const { span, start } = placements[index]
        return (
          <div key={item.key ?? item.label}>
            <dt style={{ gridColumn: start * 2 + 1 }}>{item.label}</dt>
            <dd style={{ gridColumn: start * 2 + 2 + ' / span ' + (span * 2 - 1) }}>
              {valueRender(item, index)}
              {item.hint != null && <div className="ps-caption">{item.hint}</div>}
            </dd>
          </div>
        )
      })}
    </dl>
  )
}

function InputNumber({ text, unit, value, onChange, step = 1, placeholder, optional = false, ...props }) {
  const decimal = step === 'any' || step < 1
  return (
    <NumberField
      className="ps-number"
      required={!optional}
      value={value === '' ? null : value}
      onValueChange={(v) => onChange(v ?? '')}
      step={step}
      smallStep={decimal ? 0.01 : 1}
      largeStep={step === 0.01 ? 0.1 : 10}
      format={{ useGrouping: false, maximumFractionDigits: decimal ? 4 : 0 }}
      {...props}
    >
      <NumberFieldScrubArea label={text + (unit ? ' · ' + unit : '')} />
      <NumberFieldGroup>
        <NumberFieldDecrement aria-label={'减少' + text} />
        <NumberFieldInput
          inputMode={decimal ? 'decimal' : 'numeric'}
          aria-label={text}
          placeholder={placeholder}
        />
        <NumberFieldIncrement aria-label={'增加' + text} />
      </NumberFieldGroup>
    </NumberField>
  )
}
function Toggle({ checked, onChange, children }) {
  return (
    <label className="ps-head ps-toggle">
      <span>{children}</span>
      <Switch aria-label={children} checked={checked} onCheckedChange={onChange} />
    </label>
  )
}

function Simplify({ model, onReduce, working }) {
  const count = model.triangles
  const [target, setTarget] = useState(Math.max(4, Math.floor(count / 2)))
  if (!count || count <= 4) return null
  if (count > 200000)
    return (
      <span className="ps-caption" title="超过 20 万面，需先在建模软件中简化。">
        超过 20 万面
      </span>
    )
  const valid = Number.isInteger(target) && target >= 4 && target < count
  return (
    <Dialog>
      <DialogTrigger render={<Button size="sm" variant="outline" disabled={working} />}>
        <SlidersHorizontal />
        {working ? '正在减面…' : '调整面数'}
      </DialogTrigger>
      <DialogPopup className="ps-dialog">
        <DialogHeader>
          <DialogTitle>生成减面副本</DialogTitle>
          <DialogDescription>
            原稿有 {count.toLocaleString()} 个三角面。Blender 会另存 STL，请复核副本的薄壁和孔位。
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="ps-stack">
            <InputNumber text="目标三角面数" value={target} min={4} max={count - 1} onChange={setTarget} />
            {count > 5 && (
              <Slider
                min={4}
                max={count - 1}
                value={valid ? target : 4}
                getAriaLabel={() => '调整目标面数'}
                onValueChange={setTarget}
              />
            )}
            <span className="ps-caption">
              {valid
                ? '预计减少 ' + nfmt(100 - (target / count) * 100) + '%，实际面数可能略有差异。'
                : '请输入 4 至 ' + (count - 1) + ' 的整数。'}
            </span>
          </div>
        </DialogPanel>
        <DialogFooter>
          <DialogClose render={<Button variant="ghost" />}>取消</DialogClose>
          <DialogClose
            render={<Button disabled={!valid || working} />}
            onClick={() => valid && onReduce(target)}
          >
            生成副本
          </DialogClose>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  )
}

function QuickSetup({ settings, change }) {
  const layers = settings.nozzle === 0.2 ? [0.08, 0.12, 0.16] : [0.12, 0.2, 0.28]
  const [open, setOpen] = useState(false)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm" variant="outline" />}>
        <Sparkles />
        帮我选参数
      </DialogTrigger>
      <DialogPopup className="ps-dialog">
        <DialogHeader>
          <DialogTitle>选择打印偏好</DialogTitle>
          <DialogDescription>只调整草稿中的层高、墙层数和填充率。层高会按喷嘴口径限制。</DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="bui-theme ps-guided">
            <ApprovalCard
              questions={[
                {
                  q: '更看重哪个方面？',
                  type: 'radio',
                  options: ['细节优先', '日常均衡', '快速打样'].map(
                    (name, index) => name + ' · 层高 ' + layers[index].toFixed(2) + ' mm',
                  ),
                },
                {
                  q: '零件的主要用途是什么？',
                  type: 'radio',
                  options: [
                    '外观样件 · 2 层墙，10% 填充',
                    '日常收纳 · 3 层墙，15% 填充',
                    '功能原型 · 4 层墙，25% 填充',
                  ],
                },
              ]}
              labels={{
                skip: '跳过',
                continue: '下一步',
                send: '应用到草稿',
                sentMessage: '已应用',
                customPlaceholder: '',
              }}
              onSubmitted={(answers) => {
                const layer = layers[answers[0]?.[0]]
                const structure = [
                  { walls: 2, infill: 10 },
                  { walls: 3, infill: 15 },
                  { walls: 4, infill: 25 },
                ][answers[1]?.[0]]
                change({
                  ...structure,
                  ...(layer
                    ? { layerHeight: Math.min(layer, Number((0.8 * settings.nozzle).toFixed(2))) }
                    : {}),
                })
                setOpen(false)
              }}
            />
          </div>
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  )
}
const layouts = ['横排', '纵排', '网格']
const directions = ['保持朝向', '旋转 90°']
function BatchEstimate({ dims, volume, copies }) {
  const [layout, setLayout] = useState({ segment: 0, values: { gap: 5, edge: 10 }, type: directions[0] })
  const {
    segment,
    values: { gap, edge },
    type,
  } = layout
  const [x, y, z] = dims
  const slots = (span, width) => Math.max(0, Math.floor((span - edge * 2 + gap) / (width + gap)))
  const across = slots(volume[0], type === directions[0] ? x : y)
  const down = slots(volume[1], type === directions[0] ? y : x)
  const perPlate =
    z > volume[2]
      ? 0
      : (segment === 1 ? Math.min(1, across) : across) * (segment === 0 ? Math.min(1, down) : down)
  return (
    <div className="ps-batch bui-theme">
      <FineTuneCard
        fields={[
          { key: 'gap', label: '间距', value: 5, min: 1, max: 100, suffix: 'mm' },
          { key: 'edge', label: '留边', value: 10, min: 0, max: 100, suffix: 'mm' },
        ]}
        options={directions}
        labels={{
          title: '排版试算',
          layout: '横排、纵排或网格',
          type: '平面朝向',
          placeholder: directions[0],
          adjust: '拖动微调',
          edited: '已调整',
        }}
        // The upstream scrub callback can run inside a functional state update.
        onChange={(state) => queueMicrotask(() => setLayout(state))}
      />
      <p aria-live="polite">
        {layouts[segment]} ·{' '}
        {perPlate
          ? '每盘最多 ' +
            perPlate +
            ' 件，' +
            copies +
            ' 件至少需要 ' +
            Math.ceil(copies / perPlate) +
            ' 盘。'
          : '当前留边或朝向放不下单件。'}
      </p>
      <p className="ps-caption">按包围盒估算，未扣除禁区、裙边与冲刷塔。仅供规划，实际排版由切片决定。</p>
    </div>
  )
}

// Lobe UI src/Upload/helpers.ts · MIT © 2023 LobeHub, src/upstream/lobe/LICENSE.
const modelAccept = '.stl,.obj,.3mf'
function matchesAccept(file, accept) {
  const patterns = accept
    ?.split(',')
    .map((pattern) => pattern.trim().toLowerCase())
    .filter(Boolean)
  if (!patterns?.length) return true
  const fileName = file.name.toLowerCase()
  const fileType = (file.type || '').toLowerCase()
  return patterns.some((pattern) => {
    if (pattern.startsWith('.')) return fileName.endsWith(pattern)
    if (pattern.endsWith('/*')) return fileType.startsWith(pattern.slice(0, -1))
    return fileType === pattern
  })
}

// Lobe UI src/Upload/Upload.tsx · MIT © 2023 LobeHub, src/upstream/lobe/LICENSE.
function PreviewDropzone({ disabled, onFiles, children }) {
  const [isDragOver, setIsDragOver] = useState(false)
  const handleDragEnter = (event) => {
    if (!event.dataTransfer.types.includes('Files')) return
    event.preventDefault()
    if (!disabled) setIsDragOver(true)
  }
  const handleDragLeave = (event) => {
    if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return
    setIsDragOver(false)
  }
  const handleDrop = (event) => {
    setIsDragOver(false)
    if (!event.dataTransfer.types.includes('Files') || disabled) return
    event.preventDefault()
    const files = event.dataTransfer.files ? [...event.dataTransfer.files] : []
    // Validate the complete drop before applying any single-file limit.
    onFiles(files)
  }
  return (
    <div
      className="ps-stage"
      data-drag-over={isDragOver}
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) e.preventDefault()
      }}
      onDrop={handleDrop}
    >
      {children}
      {isDragOver && (
        <div className="ps-drop-overlay" role="status">
          <UploadCloud size={28} />
          <strong>松开以更换模型</strong>
          <span>每次 1 个文件，原稿保留在模型库</span>
        </div>
      )}
    </div>
  )
}

const maxFileSize = 80 * 1024 * 1024
function fileIssue(files) {
  if (!files?.length) return '没有读到文件，请从设备中选择一个模型。'
  if (files.length !== 1) return '收到 ' + files.length + ' 个文件，一次只能上传一个模型。本次未上传。'
  const file = files[0]
  if (!matchesAccept(file, modelAccept)) return '不支持此格式，请选择 STL、OBJ 或纯几何 3MF。'
  if (!file.size) return '文件为空，请重新导出模型。'
  if (file.size > maxFileSize)
    return '文件大小为 ' + size(file.size) + '，超过 80 MiB。请先减面或改用二进制 STL。'
  return ''
}
function UploadStatus({ pending }) {
  const [elapsed, setElapsed] = useState(0)
  useEffect(() => {
    const start = Date.now()
    const timer = setInterval(() => setElapsed(Math.floor((Date.now() - start) / 1000)), 1000)
    return () => clearInterval(timer)
  }, [])
  return (
    <div className="ps-loading">
      <span role="status">
        <StatusDot status="busy" pulse tone="info" shape="dot" label="正在上传并检查几何结构" showLabel />
      </span>
      <strong>{pending.name}</strong>
      <span className="ps-caption">
        {size(pending.size)} · 已等待 {elapsed} 秒
      </span>
      {elapsed >= 10 && <span className="ps-caption">大文件检查可能需要更久，请保持页面打开。</span>}
      <Button variant="outline" size="sm" onClick={() => pending.controller.abort()}>
        停止上传
      </Button>
    </div>
  )
}
function ModelInput({ upload }) {
  const wrap = useRef(null)
  const [key, reset] = useState(0)
  // Arc's single-file mode accepts the first valid item before reporting overflow.
  // Reject the entire batch before Arc filters it, including a mixed-format paste.
  useEffect(() => {
    function paste(event) {
      const node = wrap.current
      const files = event.clipboardData?.files
      if (
        !node ||
        !files?.length ||
        files.length === 1 ||
        (!node.matches(':hover') && !node.contains(document.activeElement))
      )
        return
      if (event.target?.closest?.('input,textarea,[contenteditable=true]')) return
      event.preventDefault()
      event.stopImmediatePropagation()
      upload(files)
    }
    document.addEventListener('paste', paste, true)
    return () => document.removeEventListener('paste', paste, true)
  }, [upload])
  return (
    <div
      className="ps-input"
      ref={wrap}
      onChangeCapture={(event) => {
        const input = event.target
        if (input.type !== 'file' || !input.files.length || !fileIssue(input.files)) return
        event.stopPropagation()
        upload(input.files)
        input.value = ''
      }}
      onDropCapture={(event) => {
        const files = event.dataTransfer.files
        if (!fileIssue(files)) return
        event.preventDefault()
        event.stopPropagation()
        reset((n) => n + 1)
        upload(files)
      }}
    >
      <FileDropzone
        key={key}
        accept={modelAccept}
        multiple={false}
        maxFiles={1}
        maxSize={maxFileSize}
        label="选择文件，或拖到这里"
        description="STL、OBJ 或纯几何 3MF"
        note="每次 1 个文件 · 最多 80 MiB / 200 万面"
        dropLabel="松开即可上传"
        onFilesChange={(files) => {
          if (files.length) {
            reset((n) => n + 1)
            upload(files)
          }
        }}
      />
    </div>
  )
}

function FileArea({
  active,
  model,
  models,
  uploading,
  pending,
  choose,
  upload,
  selected,
  scale,
  chat,
  fileError,
  change,
  onReduce,
  working,
  original,
  restore,
  openLibrary,
  replace,
  setReplace,
}) {
  const [previewId, setPreviewId] = useState('')
  const palette = selected.filter(Boolean)
  const swatch = palette.find((m) => m.id === previewId) || palette[0]
  const limit = Math.floor(maxScale(model, active) * 100) / 100
  const dims = scale > 0 ? dimension(model, scale) : null
  const oversize = dims?.some((d, i) => d > active.volume[i])
  const tooLarge = scale > maxScale(model, active) + 1e-7
  const entries = models.map((m) => ({ value: m.id, label: m.name }))
  return (
    <div className="ps-file">
      <div className="ps-head ps-filetop">
        <h2>
          <Box />
          {replace ? '更换模型' : model ? '模型预览' : '添加模型'}
        </h2>
        {model && (
          <Button size="sm" variant="ghost" disabled={uploading} onClick={() => setReplace((v) => !v)}>
            {replace ? (
              <>
                <X />
                取消更换
              </>
            ) : (
              <>
                <UploadCloud />
                更换文件
              </>
            )}
          </Button>
        )}
      </div>
      {!model || replace || uploading ? (
        <div className="ps-uploader" aria-busy={uploading}>
          {uploading ? <UploadStatus pending={pending} /> : <ModelInput upload={upload} />}
          <p className="ps-caption">只有你和机主可下载模型。请勿上传含设备指令的切片文件。</p>
          <p className="ps-caption">OBJ 请移除外部材质库，3MF 需未加密，解包后不超过 128 MiB。</p>
        </div>
      ) : (
        <>
          <PreviewDropzone disabled={working || uploading} onFiles={upload}>
            <ModelViewer model={model} color={swatch?.hex} volume={active.volume} scale={scale} />
          </PreviewDropzone>
          <div className="ps-info">
            <span className="ps-file-icon">
              <FileBox size={20} />
            </span>
            <div>
              <strong title={model.name}>{model.name}</strong>
              <span className="ps-caption">
                {size(model.size)} · {model.triangles?.toLocaleString()} 面
              </span>
            </div>
            <Button
              size="icon"
              variant="ghost"
              render={
                <a
                  href={'/api/models/' + encodeURIComponent(model.id) + '/download'}
                  download={model.name}
                  aria-label="下载原始模型"
                  title="下载原始模型"
                />
              }
            >
              <Download />
            </Button>
            <Simplify key={model.id} model={model} onReduce={onReduce} working={working} />
          </div>
          {dims && (
            <Descriptions
              className="ps-size"
              column={2}
              items={[
                {
                  key: 'size',
                  label: (
                    <>
                      <Ruler size={15} />
                      单件尺寸
                    </>
                  ),
                  children: dimensionsText(dims),
                },
                { label: '缩放', children: scale + '%' },
              ]}
            />
          )}
          {swatch && (
            <div className="ps-swatches" role="group" aria-label="预览选色">
              <span className="ps-caption">预览色</span>
              {palette.map((m) => (
                <Button
                  key={m.id}
                  size="sm"
                  variant="ghost"
                  aria-label={'预览 ' + label(m)}
                  aria-pressed={m.id === swatch.id}
                  onClick={() => setPreviewId(m.id)}
                >
                  <EntityChip name={m.color} color={m.hex} monogram="" />
                </Button>
              ))}
            </div>
          )}
          {oversize && !tooLarge && (
            <p className="ps-warn">
              <TriangleAlert />
              当前朝向超出成型空间，请在切片时转向摆放。
            </p>
          )}
          {tooLarge && limit >= 1 && (
            <Button variant="outline" onClick={() => change({ scale: limit })}>
              缩至单件上限 {limit}%
            </Button>
          )}
          {original && (
            <div className="ps-head">
              <span className="ps-caption">已从 {original.triangles.toLocaleString()} 面生成副本</span>
              <Button size="sm" variant="ghost" onClick={restore}>
                切回原稿
              </Button>
            </div>
          )}
          <p className="ps-caption">{!swatch && '未选材料，橙色为示意色。'}旋转只改变视角。</p>
        </>
      )}
      {fileError && (
        <p role="alert" className="ps-warn">
          <TriangleAlert />
          {fileError}
        </p>
      )}
      <div className="ps-library">
        {models.length > 0 && (
          <Select
            items={entries}
            value={model?.id || null}
            onValueChange={(id) => choose(models.find((m) => m.id === id) || null)}
            disabled={uploading}
          >
            <SelectTrigger aria-label="从我的模型中选择">
              <SelectValue placeholder="选择已上传的模型" />
            </SelectTrigger>
            <SelectPopup alignItemWithTrigger={false}>
              {models.map((m) => (
                <SelectItem key={m.id} value={m.id}>
                  <span className="ps-model-option">
                    {m.name} · {size(m.size)} · {m.id.slice(0, 6)}
                  </span>
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        )}
        {(models.length > 0 || fileError) && (
          <Dialog>
            <DialogTrigger render={<Button variant="ghost" disabled={uploading} />}>
              <Library />
              模型库
            </DialogTrigger>
            <DialogPopup className="ps-dialog overflow-y-auto overscroll-contain">
              <DialogHeader>
                <DialogTitle>前往模型库？</DialogTitle>
                <DialogDescription>当前的打印草稿会重置，已上传的文件仍保存在模型库。</DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <DialogClose render={<Button variant="ghost" />}>继续编辑</DialogClose>
                <Button onClick={openLibrary}>前往模型库</Button>
              </DialogFooter>
            </DialogPopup>
          </Dialog>
        )}
        <Button
          className="ps-chat"
          aria-label={model ? '带着模型和参数去对话' : '描述想打印的东西'}
          size="lg"
          variant="outline"
          disabled={uploading || replace}
          onClick={chat}
        >
          <MessageCircle />
          <span className={model ? 'ps-chat-long' : ''}>
            {model ? '带着模型和参数去对话' : '描述想打印的东西'}
          </span>
          {model && <span className="ps-chat-short">去对话</span>}
          <ArrowRight />
        </Button>
      </div>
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
  const compact = list.length <= 3
  const showNames = compact || expanded
  return (
    <div className="ps-materials">
      <div className="ps-head">
        <h2>
          <Palette />
          材料与配色
        </h2>
        <span className="ps-slot-count">
          已选 {ids.length} / {active.slotDiameters.length}
        </span>
      </div>
      {!connected ? (
        <p className="ps-warn">库存未连接，暂时不能排队。</p>
      ) : !list.length ? (
        <div className="ps-head">
          <div className="ps-empty">
            <span>暂时没有可用材料。</span>
            <a href="#materials">
              查看耗材库 <ArrowRight size={14} />
            </a>
          </div>
          {!!ids.length && (
            <Button variant="outline" size="sm" onClick={() => choose([])}>
              移除已失效材料
            </Button>
          )}
        </div>
      ) : (
        <>
          {!compact && (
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
                          <Tooltip key={m.id}>
                            <TooltipTrigger
                              render={
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  aria-label={title}
                                  aria-pressed={ids.includes(m.id)}
                                  disabled={disabled(m)}
                                  onClick={() => toggle(m.id)}
                                />
                              }
                            >
                              <i className="ps-dot" style={{ backgroundColor: m.hex }} />
                              {ids.includes(m.id) && <b>{ids.indexOf(m.id) + 1}</b>}
                              {!!m.loaded?.length && <em />}
                            </TooltipTrigger>
                            <TooltipPopup>{title}</TooltipPopup>
                          </Tooltip>
                        )
                      })}
                  </div>
                </div>
              ))}
              <div className="ps-head">
                <span className="ps-caption">
                  {list.some((m) => m.loaded?.length)
                    ? '可多选 · 绿点表示实机已上盘'
                    : '可多选 · 暂无实机上盘记录'}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => setExpanded((v) => !v)}
                >
                  {expanded ? '收起明细' : '按名称选择'}
                  <ChevronDown />
                </Button>
              </div>
            </>
          )}
          {(showNames || ids.length > 0) && (
            <div className="ps-options">
              {(showNames ? [...ordered, ...selected.filter((x) => !x)] : selected).map((m, i) => {
                if (!m) {
                  const key = showNames ? ids.filter((id, j) => !selected[j])[i - ordered.length] : ids[i]
                  return (
                    <Button variant="ghost" key={key} type="button" onClick={() => toggle(key)}>
                      移除已失效材料
                      <X />
                    </Button>
                  )
                }
                const manual = manualSlots.filter((s) => s.materialId === m.id).map((s) => s.slot)
                return (
                  <Button
                    variant="ghost"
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
                        {!m.available || !m.grams ? ' · 暂不可用' : ''}
                      </small>
                    </span>
                    <span>{mass(m.grams)}</span>
                    {ids.includes(m.id) ? showNames ? <Check /> : <X /> : <Plus />}
                  </Button>
                )
              })}
            </div>
          )}
          {first && ids.length > 1 && (
            <p className="ps-caption">可在模型下方切换预览色。请在备注中标明各颜色对应的部件。</p>
          )}
        </>
      )}
    </div>
  )
}

function Parameters({ active, isH3c, model, settings, change }) {
  const { nozzle, layerHeight, infill, scale, copies, walls } = settings
  const dims = scale > 0 ? dimension(model, scale) : null
  const nozzles = active.nozzles.map((n) => ({
    value: n,
    label: n + ' mm' + (isH3c && n === 0.4 ? ' · 标配' : ''),
  }))
  const maxLayer = Math.min(0.48, +(0.8 * nozzle).toFixed(2))
  return (
    <section>
      <div className="ps-head">
        <h2>
          <SlidersHorizontal />
          打印参数
        </h2>
        <div className="ps-tools">
          <QuickSetup settings={settings} change={change} />
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="恢复默认"
                  onClick={() =>
                    change(settingsFrom({ materialIds: settings.materialIds, notes: settings.notes }, active))
                  }
                />
              }
            >
              <RotateCcw />
            </TooltipTrigger>
            <TooltipPopup>恢复默认参数</TooltipPopup>
          </Tooltip>
        </div>
      </div>
      <div className="ps-presets">
        <span className="ps-caption">常用层高 · mm</span>
        <SegmentedControl role="group" aria-label="常用层高" className="ps-heights">
          {[0.08, 0.12, 0.16, 0.2, 0.28]
            .filter((n) => n <= maxLayer)
            .map((n) => (
              <SegmentedControlItem
                key={n}
                data-pressed={layerHeight === n ? '' : undefined}
                aria-pressed={layerHeight === n}
                aria-label={'层高 ' + n + ' mm'}
                onClick={() => change({ layerHeight: n })}
              >
                {n.toFixed(2)}
              </SegmentedControlItem>
            ))}
        </SegmentedControl>
      </div>
      <div className="ps-grid">
        <Field>
          <FieldLabel>喷嘴直径</FieldLabel>
          <Select
            items={nozzles}
            value={active.nozzles.includes(nozzle) ? nozzle : null}
            onValueChange={(n) =>
              change({ nozzle: n, layerHeight: Math.min(layerHeight || 0.2, Number((n * 0.8).toFixed(2))) })
            }
          >
            <SelectTrigger aria-label="喷嘴直径">
              <SelectValue placeholder="请重新选择" />
            </SelectTrigger>
            <SelectPopup>
              {nozzles.map((n) => (
                <SelectItem key={n.value} value={n.value}>
                  {n.label}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        </Field>
        <InputNumber
          text="层高"
          unit="mm"
          value={layerHeight}
          min={0.04}
          max={maxLayer}
          step={0.01}
          onChange={(layerHeight) => change({ layerHeight })}
        />
        <InputNumber
          text="填充"
          unit="%"
          min={0}
          max={100}
          step="any"
          value={infill}
          onChange={(infill) => change({ infill })}
        />
        <InputNumber
          text="墙层数"
          unit="层"
          min={1}
          max={20}
          value={walls}
          onChange={(walls) => change({ walls })}
        />
        <InputNumber
          text="缩放比例"
          unit="%"
          min={1}
          max={1000}
          step="any"
          value={scale}
          onChange={(scale) => change({ scale })}
        />
        <InputNumber
          text="打印数量"
          unit="件"
          min={1}
          max={100}
          value={copies}
          onChange={(copies) => change({ copies })}
        />
      </div>
      <Toggle checked={settings.supports} onChange={(supports) => change({ supports })}>
        添加支撑
      </Toggle>
      <p className="ps-caption">
        拖动数字上方的标签微调。
        {dims?.[2] > 0 && layerHeight > 0
          ? '当前朝向约 ' + Math.ceil(dims[2] / layerHeight).toLocaleString() + ' 层，未计首层和变层高。'
          : ''}
        {settings.supports ? ' 支撑位置由机主切片复核。' : ''}
      </p>
      {isH3c && nozzle !== 0.4 && <p className="ps-caption">非标配口径，提交后需机主核对可用喷嘴。</p>}
      {copies > 1 && dims?.every((n) => n > 0) && (
        <Dialog>
          <DialogTrigger render={<Button variant="outline" />}>
            <Grid2X2 />
            试算 {copies} 件要几盘
          </DialogTrigger>
          <DialogPopup className="ps-dialog">
            <DialogHeader>
              <DialogTitle>多件排版</DialogTitle>
              <DialogDescription>
                单件 {dimensionsText(dims)}，共 {copies} 件。
              </DialogDescription>
            </DialogHeader>
            <DialogPanel>
              <BatchEstimate dims={dims} volume={active.volume} copies={copies} />
            </DialogPanel>
          </DialogPopup>
        </Dialog>
      )}
    </section>
  )
}

// Lobe UI src/ReceiptCard/ReceiptCard.tsx · MIT © 2023 LobeHub, CopilotKit credits in src/upstream/lobe/LICENSE.
function ReceiptCard({ merchant, meta, status, items, rows, totalLabel, total, footer }) {
  return (
    <div className="ps-receipt">
      <div className="ps-receipt-head">
        <div className="ps-receipt-main">
          <span className="ps-receipt-icon">
            <Printer size={19} />
          </span>
          <div>
            <strong>{merchant}</strong>
            <p className="ps-caption">{meta}</p>
          </div>
        </div>
        {status}
      </div>
      <div className="ps-receipt-items">
        {items.map((item) => (
          <div key={item.name} className="ps-receipt-main">
            <span className="ps-receipt-qty">×{item.qty}</span>
            <div>
              {item.name}
              {item.note && <p className="ps-caption">{item.note}</p>}
            </div>
          </div>
        ))}
        <Descriptions items={rows} />
      </div>
      <div className="ps-receipt-total">
        <span>{totalLabel}</span>
        <strong>{total}</strong>
      </div>
      <div className="ps-receipt-footer">
        <Clock3 size={15} />
        {footer}
      </div>
    </div>
  )
}

function Review({
  open,
  onClose,
  active,
  model,
  selected,
  draft,
  settings,
  duration,
  queueLabel,
  warning,
  working,
  confirm,
}) {
  const dims = dimension(model, settings.scale)
  const rows = [
    {
      label: '材料',
      children: (
        <div className="ps-review-colors bui-theme">
          {selected.filter(Boolean).map((m) => (
            <EntityChip key={m.id} name={label(m)} color={m.hex} monogram="" />
          ))}
        </div>
      ),
    },
    { label: '精度', children: '喷嘴 ' + settings.nozzle + ' mm · 层高 ' + settings.layerHeight + ' mm' },
    {
      label: '结构',
      children:
        '填充 ' +
        settings.infill +
        '% · ' +
        settings.walls +
        ' 层墙 · ' +
        (settings.supports ? '加支撑' : '无支撑'),
    },
    {
      label: '交付',
      children:
        draft.delivery === 'pickup'
          ? import.meta.env.VITE_PRINTROOM_PICKUP || '本地自取'
          : '希望寄送，另行确认地址',
    },
    { label: '可见范围', children: draft.private ? '私密，仅你和机主能看详情' : '成员可见任务名和打印参数' },
    ...(settings.notes?.trim() ? [{ label: '备注', children: settings.notes }] : []),
  ]
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !working) onClose()
      }}
    >
      <DialogPopup className="ps-review" showCloseButton={!working}>
        <DialogHeader>
          <DialogTitle>确认打印任务</DialogTitle>
          <DialogDescription>加入队列后仍需机主审核和切片，打印机不会立即启动。</DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <ReceiptCard
            merchant={draft.title.trim()}
            meta={active.model + ' · 打印草稿'}
            status={
              <span className="ps-visibility">
                {draft.private ? (
                  <>
                    <LockKeyhole size={14} />
                    私密
                  </>
                ) : (
                  <>
                    <Globe size={14} />
                    成员可见
                  </>
                )}
              </span>
            }
            items={[
              {
                name: model?.name,
                qty: settings.copies,
                note: (dims ? dimensionsText(dims) : '待核对') + ' · 缩放 ' + settings.scale + '%',
              },
            ]}
            rows={rows}
            totalLabel={draft.durationMin ? '切片预估' : '尺寸粗估'}
            total={formatTime(duration)}
            footer={queueLabel}
          />
        </DialogPanel>
        {warning && (
          <p role="alert" className="ps-warn">
            <TriangleAlert />
            {warning}
          </p>
        )}
        <DialogFooter>
          <DialogClose disabled={working} render={<Button variant="ghost" />}>
            返回编辑
          </DialogClose>
          <Button disabled={!!warning} loading={working} onClick={confirm}>
            确认加入队列
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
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
  const [original, setOriginal] = useState(null)
  const [replace, setReplace] = useState(false)
  const [fileError, setFileError] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const [reviewing, setReviewing] = useState(null)
  const [pending, setPending] = useState(null)
  const lock = useRef(false),
    key = useRef({}),
    alive = useRef(true)
  const materials = data.materials || []
  const selected = settings.materialIds.map((id) => materials.find((m) => m.id === id))
  const list = data.models || []
  const models = model && !list.some((m) => m.id === model.id) ? [model, ...list] : list
  const invalidNumbers = [
    [settings.layerHeight, 0.04, 0.48, '层高'],
    [settings.infill, 0, 100, '填充率'],
    [settings.scale, 1, 1000, '缩放比例'],
    [settings.copies, 1, 100, '打印数量', true],
    [settings.walls, 1, 20, '墙层数', true],
    [draft.durationMin, 1, 43200, '切片预估时长', true],
  ].find(
    ([value, min, max, , integer]) =>
      value !== '' &&
      (!Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))),
  )
  const warning = invalidNumbers
    ? invalidNumbers[3] +
      '须在 ' +
      invalidNumbers[1] +
      ' 至 ' +
      invalidNumbers[2] +
      ' 之间' +
      (invalidNumbers[4] ? '，请填写整数。' : '。')
    : active.support === 'display'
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
  // /api/state includes a turnaround for each preceding job. Offline work
  // remains a workload, not a promise about when the printer can start.
  const queuedWork =
    Number.isFinite(data.waitMin) && data.waitMin > 0
      ? '前方工作量约 ' + formatTime(data.waitMin).replace(/ 分$/, ' 分钟') + '（含清台）'
      : data.waitMin === 0
        ? '前方暂无任务'
        : '前方工作量待估算'
  const queueLabel =
    device === 'offline'
      ? '设备离线 · ' + queuedWork + '，开打时间未定'
      : uncertain
        ? '设备状态待确认 · ' + queuedWork + '，开打时间未定'
        : wait === 0
          ? '前方暂无任务 · 开打待确认'
          : Number.isFinite(wait)
            ? '预计等待 ' + formatTime(wait) + '（含清台）'
            : '开打时间待确认'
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
    setOriginal(null)
    setModel(m)
    setReplace(false)
    edit({ title: basename(m), durationMin: '' })
  }
  const chat = () => {
    const text = model ? '请结合当前模型和选材检查尺寸、层高和支撑，给出打印建议。' : ''
    setInitial({ model, settings, draft, message: text, chatDraft: { text }, fromSubmit: true })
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
  async function reduceMesh(faces) {
    if (lock.current || !model) return
    lock.current = true
    setBusy('reduce')
    setFileError('')
    try {
      const result = await api('/api/chat', {
        method: 'POST',
        body: { message: '减面到 ' + faces + ' 面', provider: 'local', modelId: model.id },
      })
      if (!result.model) throw Error(result.reply || '未生成副本，原模型未修改。')
      if (alive.current) {
        setOriginal((prev) => prev || model)
        setModel(result.model)
        edit({ durationMin: '' })
      }
      await refresh().catch(() => {})
    } catch (e) {
      if (alive.current) setFileError(e.message)
    } finally {
      lock.current = false
      if (alive.current) setBusy('')
    }
  }
  async function upload(files) {
    if (lock.current) return setFileError('上一个操作还未完成，新文件没有上传。')
    const issue = fileIssue(files)
    if (issue) {
      if (model) setReplace(true)
      return setFileError(issue)
    }
    const file = files[0]
    const controller = new AbortController()
    setPending({ controller, name: file.name, size: file.size })
    if (model) setReplace(true)
    lock.current = true
    setBusy('upload')
    setFileError('')
    setError('')
    try {
      const body = new FormData()
      body.append('file', file)
      const { model: m } = await api('/api/models', { method: 'POST', body, signal: controller.signal })
      if (alive.current) {
        choose(m)
        notify(
          (list.some((item) => item.id === m.id) ? '已选择模型库中的同一文件' : '已上传模型') +
            ' · ' +
            m.name,
        )
      } else notify('模型上传成功，可到模型库查看。')
      refresh().catch(() => {
        if (alive.current) notify('上传成功，模型库未刷新，请稍后刷新。', 'error')
      })
    } catch (e) {
      if (alive.current)
        setFileError(
          controller.signal.aborted ? '已停止上传请求。文件可能已送达，请先查看模型库。' : e.message,
        )
      else notify('上传未能确认，请先查看模型库。', 'error')
    } finally {
      lock.current = false
      if (alive.current) {
        setPending(null)
        setBusy('')
      }
    }
  }
  function review(event) {
    event.preventDefault()
    if (lock.current || hint || !data.connected || warning) return
    setError('')
    setReviewing(active.id)
  }
  async function submit() {
    if (lock.current || hint || !data.connected || warning || active.id !== reviewing) return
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
      const fingerprint = JSON.stringify([active.id, body])
      if (key.current.fingerprint !== fingerprint) key.current = { fingerprint, id: crypto.randomUUID() }
      await api('/api/jobs', {
        method: 'POST',
        body,
        headers: { 'Idempotency-Key': key.current.id, 'X-Printroom-Printer': active.id },
      })
    } catch (e) {
      lock.current = false
      setBusy('')
      setError(e.message)
      setReviewing(null)
      return
    }
    notify('任务已加入队列，等待机主审核。')
    if (alive.current) {
      setInitial({})
      navigate('queue')
    }
    await refresh().catch(() => notify('排队成功，队列刷新失败，请稍后刷新。', 'error'))
  }

  const incomplete = [
    settings.layerHeight,
    settings.infill,
    settings.scale,
    settings.walls,
    settings.copies,
  ].some((n) => !Number.isFinite(n))
  const hint =
    busy === 'upload'
      ? '正在上传模型…'
      : replace
        ? '请完成或取消更换文件'
        : !model
          ? '先上传或选择一个模型'
          : !selected.length
            ? materials.length
              ? '请选择至少一种材料'
              : '等待可用材料'
            : incomplete
              ? '请补全打印参数'
              : !draft.title.trim()
                ? '请填写任务名称'
                : ''
  return (
    <TooltipProvider delay={250}>
      <div className="ps-page">
        <header className="ps-heading">
          <div>
            <h1>提交打印</h1>
            <p className="ps-machine">
              <Printer size={15} />
              {active.model}
              <span>成型空间 {dimensionsText(active.volume)}</span>
            </p>
          </div>
          <div className="ps-clock">
            <Clock3 size={15} />
            {queueLabel}
          </div>
        </header>
        <Form
          onSubmit={review}
          onDragOver={(event) => {
            if (event.dataTransfer.types.includes('Files')) event.preventDefault()
          }}
          onDrop={(event) => {
            if (event.defaultPrevented || !event.dataTransfer.types.includes('Files')) return
            event.preventDefault()
            if (lock.current) notify('上一个操作还未完成，新文件没有上传。', 'error')
            else notify('请将文件拖到模型区，本次未上传。', 'error')
          }}
        >
          <fieldset disabled={busy === 'submit' || busy === 'reduce'} className="ps-columns">
            <div className="ps-left">
              <FileArea
                active={active}
                replace={replace}
                setReplace={(update) => {
                  setFileError('')
                  setReplace(update)
                }}
                fileError={fileError}
                model={model}
                models={models}
                uploading={busy === 'upload'}
                pending={pending}
                choose={choose}
                upload={upload}
                scale={settings.scale}
                selected={selected}
                change={change}
                original={original}
                working={busy === 'reduce'}
                onReduce={reduceMesh}
                restore={() => {
                  setModel(original)
                  setOriginal(null)
                  edit({ durationMin: '' })
                  setFileError('')
                }}
                openLibrary={() => {
                  setInitial({})
                  navigate('models')
                }}
                chat={chat}
              />
            </div>
            <div className="ps-right" inert={busy === 'submit' || busy === 'reduce'}>
              <section>
                <Materials
                  active={active}
                  list={materials}
                  selected={selected}
                  ids={settings.materialIds}
                  choose={(materialIds) => change({ materialIds })}
                  manualSlots={data.manualSlots || []}
                  connected={data.connected}
                />
              </section>
              <Parameters active={active} isH3c={isH3c} model={model} settings={settings} change={change} />
              <section>
                <div className="ps-head">
                  <h2>
                    <ClipboardList />
                    任务信息
                  </h2>
                  <span className="ps-caption">
                    {draft.private ? (
                      <>
                        <LockKeyhole size={14} /> 私密
                      </>
                    ) : (
                      <>
                        <Globe size={14} /> 成员可见
                      </>
                    )}
                  </span>
                </div>
                <FormField label="任务名称" required>
                  <Input
                    required
                    maxLength={120}
                    placeholder="选择模型后自动填写"
                    value={draft.title}
                    onChange={(e) => edit({ title: e.target.value })}
                  />
                </FormField>
                <Toggle checked={draft.private} onChange={(v) => edit({ private: v })}>
                  私密打印
                </Toggle>
                <p className="ps-caption">
                  {draft.private
                    ? '其他成员只能看到排队占位与时间，机主仍可查看和处理。'
                    : '其他成员可查看任务名和参数。请勿填写住址或联系方式。'}
                </p>
                <SegmentedControl className="ps-collect" role="group" aria-label="交付方式">
                  {['pickup', 'shipping'].map((v) => (
                    <SegmentedControlItem
                      key={v}
                      data-pressed={draft.delivery === v ? '' : undefined}
                      aria-pressed={draft.delivery === v}
                      onClick={() => edit({ delivery: v })}
                    >
                      {v === 'pickup' ? (
                        <>
                          <MapPin />
                          {import.meta.env.VITE_PRINTROOM_PICKUP || '本地自取'}
                        </>
                      ) : (
                        <>
                          <Package />
                          希望寄送
                        </>
                      )}
                    </SegmentedControlItem>
                  ))}
                </SegmentedControl>
                {draft.delivery === 'shipping' && (
                  <p className="ps-caption">仅登记意向，收件地址和费用另与机主确认。</p>
                )}
                <FormField
                  label="打印备注"
                  extra={settings.notes?.length > 1700 ? settings.notes.length + ' / 2000' : undefined}
                >
                  <Textarea
                    value={settings.notes}
                    maxLength={2000}
                    rows={2}
                    placeholder="例如，主体灰色，顶面文字白色"
                    onChange={(e) => change({ notes: e.target.value })}
                  />
                </FormField>
                <InputNumber
                  text="切片预估时长（选填，含全部份数）"
                  placeholder="有切片结果时填写"
                  min={1}
                  max={43200}
                  unit="分钟"
                  optional
                  value={draft.durationMin}
                  onChange={(durationMin) => edit({ durationMin })}
                />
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
              </section>
              <SubmitFooter
                busy={busy}
                warning={warning}
                error={error}
                hint={hint}
                connected={data.connected}
                summary={
                  <div className="ps-summary">
                    <span className="ps-caption">
                      {draft.durationMin ? '切片预估' : '尺寸粗估'}
                      {settings.copies ? ' · ' + settings.copies + ' 件' : ''}
                    </span>
                    <strong>{formatTime(duration)}</strong>
                  </div>
                }
              />
            </div>
          </fieldset>
        </Form>
        <Review
          open={reviewing !== null}
          onClose={() => setReviewing(null)}
          active={active}
          model={model}
          selected={selected}
          draft={draft}
          settings={settings}
          duration={duration}
          queueLabel={queueLabel}
          working={busy === 'submit'}
          confirm={submit}
          warning={
            reviewing !== null && reviewing !== active.id
              ? '打印机已变更，请返回核对参数。'
              : !data.connected
                ? '库存连接中断，请返回刷新。'
                : warning || hint
          }
        />
      </div>
    </TooltipProvider>
  )
}
