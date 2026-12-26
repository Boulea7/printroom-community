import { hotendPath, h3cPreset } from './h3c-materials.mjs'
import { formatFileSize as size } from './model-size.mjs'
import ActionIcon from '@lobehub/ui/es/ActionIcon/ActionIcon'
import WorkshopButton from '@lobehub/ui/es/Button/Button'
import Descriptions from '@lobehub/ui/es/Descriptions/Descriptions'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  Box,
  Printer,
  ClipboardList,
  Palette,
  Ruler,
  Library,
  Check,
  ChevronDown,
  ChevronUp,
  Info,
  Scale,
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
import { enqueue } from './submit-draft.mjs'
import { Form } from './upstream/coss/ui/form'
import { Alert, AlertDescription } from './upstream/coss/ui/alert'
import { Collapsible, CollapsibleTrigger, CollapsiblePanel } from './upstream/coss/ui/collapsible'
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
  h3cDiameterWarning,
  materialWarning,
  materialAdvisories,
  fitWarning,
  maxScale,
} from './preview-settings.mjs'
import { h3c } from './catalog.mjs'
import { SearchField } from './guides/SearchField'
import { matchesStock } from './material-filter.mjs'
import { stockOf } from './material-stock.mjs'
import { draftModel, transferPreferences, submissionMemory } from './task-preferences.mjs'
import {
  mass,
  nozzleOptions,
  stockLine,
  stockCheck,
  packagingTips,
  slotLine,
  selectionKey,
  changedSetup,
  timeBasis,
  verifySelection,
} from './submission-check.mjs'
import './Submit.css'

const nfmt = (n) => Number(n.toFixed(2)).toLocaleString('zh-CN')
const basename = (model) =>
  (model?.name || '')
    .replace(/\.[^.]+$/, '')
    .slice(0, 120)
    .replace(/[\uD800-\uDBFF]$/, '')
const label = (m) => m.color + ' · ' + m.material
const shortId = (model) => '#' + model.id.slice(0, 8)
const modelDescription = (model) =>
  [model.name, model.dimensions && dimensionsText(model.dimensions), shortId(model)]
    .filter(Boolean)
    .join(' · ')
const dimension = (model, scale) => model?.dimensions?.map((n) => (n * scale) / 100)
const dimensionsText = (v) => v?.map(nfmt).join(' × ') + ' mm'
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
          核对打印任务
          <ArrowRight />
        </Button>
      </div>
      {hint && !warning && <p className="ps-caption">{hint}</p>}
    </footer>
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
                    ? {
                        layerHeight: Math.min(layer, Number((0.8 * settings.nozzle).toFixed(2))),
                      }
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
  const [layout, setLayout] = useState({
    segment: 0,
    values: { gap: 5, edge: 10 },
    type: directions[0],
  })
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
          {
            key: 'gap',
            label: '间距',
            value: 5,
            min: 1,
            max: 100,
            suffix: 'mm',
          },
          {
            key: 'edge',
            label: '留边',
            value: 10,
            min: 0,
            max: 100,
            suffix: 'mm',
          },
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
    return (
      '文件大小为 ' +
      size(file.size) +
      '（' +
      file.size.toLocaleString() +
      ' B），超过 80 MiB。请先减面或改用二进制 STL。'
    )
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
        label="选择模型文件，或拖到这里"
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
  openWorkshop,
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
  const entries = models.map((m) => ({ value: m.id, label: m.name + ' · ' + shortId(m) }))
  return (
    <div className="ps-file" id="ps-preview" tabIndex={-1}>
      <div className="ps-head ps-filetop">
        <h2>
          <Box />
          {replace ? '更换模型' : model ? '模型预览' : '添加模型'}
        </h2>
        {!model && (
          <WorkshopButton
            htmlType="button"
            className="ps-workshop"
            size="middle"
            icon={Grid2X2}
            variant="secondary"
            disabled={uploading}
            onClick={openWorkshop}
          >
            创意工坊
          </WorkshopButton>
        )}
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
          {replace && <p className="ps-caption">换成其他文件后，只保留选材、可见范围和交付方式。</p>}
          <div className="ps-head ps-file-help">
            <span className="ps-caption">
              <LockKeyhole size={14} /> 仅你和机主可下载原件
            </span>
            <Dialog>
              <DialogTrigger render={<Button variant="ghost" size="sm" />}>文件要求</DialogTrigger>
              <DialogPopup className="ps-dialog">
                <DialogHeader>
                  <DialogTitle>准备模型文件</DialogTitle>
                  <DialogDescription>请选择原始几何模型，请勿上传含设备指令的切片文件。</DialogDescription>
                </DialogHeader>
                <DialogPanel>
                  <Descriptions
                    column={1}
                    colon={false}
                    items={[
                      {
                        label: 'STL',
                        children: '请按毫米导出，上传后核对尺寸。',
                      },
                      { label: 'OBJ', children: '请移除外部材质库。' },
                      {
                        label: '3MF',
                        children: '请导出未加密的纯几何模型，解包后不超过 128 MiB。',
                      },
                    ]}
                  />
                </DialogPanel>
              </DialogPopup>
            </Dialog>
          </div>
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
                {shortId(model)} · {size(model.size)} · {model.triangles?.toLocaleString()} 面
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
              colon={false}
              className="ps-descriptions ps-size"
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
          {palette.length > 1 && (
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
                  <EntityChip name={label(m)} color={m.hex} monogram="" />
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
          <p className="ps-caption">
            {!swatch
              ? '橙色为示意色。'
              : palette.length > 1
                ? '预览显示单色，不代表分区上色。'
                : '预览色仅作参考。'}
            旋转只改变视角。
            {model?.format === '3mf' && '网页只取几何。请在切片软件中核对分色、多口径和逐层换料。'}
          </p>
        </>
      )}
      {fileError && (
        <p role="alert" className="ps-warn">
          <TriangleAlert />
          {fileError}
        </p>
      )}
      <div className="ps-library" data-empty={!models.length || undefined}>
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
                  <span className="ps-model-option" title={modelDescription(m)}>
                    <span>{m.name}</span>
                    <small>
                      {shortId(m)} · {m.dimensions ? dimensionsText(m.dimensions) : size(m.size)}
                    </small>
                  </span>
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        )}
        <Button variant={models.length ? 'ghost' : 'outline'} disabled={uploading} onClick={openLibrary}>
          <Library />
          模型库
        </Button>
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
function StockCheck({ selected, needs, setNeeds }) {
  const filled = selected.filter((m) => needs[m.id] > 0)
  return (
    <Collapsible className="ps-stock">
      <CollapsibleTrigger render={<Button variant="ghost" size="sm" type="button" />}>
        <Scale /> 核对单卷余量
        <span>{filled.length ? '已填 ' + filled.length + ' / ' + selected.length : '有切片用量时选填'}</span>
        <ChevronDown />
      </CollapsibleTrigger>
      <CollapsiblePanel>
        <div className="ps-stock-body">
          <p className="ps-caption">
            按颜色填写全部份数的切片用量，含支撑和擦料。仅本页核对，不扣料、不随任务发送。改参数后需重填。
          </p>
          {selected.map((m) => (
            <div key={m.id}>
              <InputNumber
                text={label(m)}
                unit="g"
                format={{ useGrouping: false, maximumFractionDigits: 2 }}
                step={0.01}
                min={0}
                max={99999999.99}
                optional
                value={needs[m.id] ?? ''}
                placeholder="切片总克数"
                onChange={(v) => setNeeds((prev) => ({ ...prev, [m.id]: v }))}
              />
              <p className="ps-caption" role="status">
                {stockCheck(m, needs[m.id]) || stockLine(m)}
              </p>
            </div>
          ))}
        </div>
      </CollapsiblePanel>
    </Collapsible>
  )
}

function MaterialTips({ tips }) {
  if (!tips.length) return null
  return (
    <Alert className="ps-guidance" role="status">
      <Info aria-hidden />
      <AlertDescription>
        {tips.map((tip) => (
          <p key={tip}>{tip}</p>
        ))}
      </AlertDescription>
    </Alert>
  )
}

function Materials({
  active,
  list,
  selected,
  ids,
  choose,
  manualSlots,
  connected,
  online,
  needs,
  setNeeds,
  tips,
  issue,
}) {
  const [expanded, setExpanded] = useState(false)
  const [query, setQuery] = useState('')
  const options = useRef(null)
  const conflict = (m) => active.id === 'h3c' && active.support === 'h3c' && h3cDiameterWarning(m)
  const diameterIssue = (m) =>
    conflict(m) ? '牌号与线径不符' : !active.slotDiameters.includes(m.diameter) ? '线径不匹配' : ''
  const unavailable = (m) => diameterIssue(m) || (!m.available || !m.grams ? '暂不可用' : '')
  const disabled = (m) => !ids.includes(m.id) && Boolean(unavailable(m))
  const toggle = (id) => choose(ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id])
  const ordered = online
    ? [...list].sort((a, b) => Boolean(b.loaded?.length) - Boolean(a.loaded?.length))
    : list
  const groups = new Map()
  for (const item of ordered) {
    if (!groups.has(item.material)) groups.set(item.material, [])
    groups.get(item.material).push(item)
  }
  const first = selected[0]
  const compact = list.length <= 3
  const showNames = compact || expanded
  const search = expanded && !compact
  const visible = search && query ? ordered.filter((m) => matchesStock(m, query)) : ordered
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
              <div className="ps-head">
                <span className="ps-caption">
                  {!expanded && online && list.some((m) => m.loaded?.length)
                    ? '可多选 · 绿点表示实机已上盘'
                    : expanded && online
                      ? '可多选 · 列表显示实机槽位'
                      : list.every((m) => !stockOf(m).verifiedG && stockOf(m).pendingG > 0)
                        ? '全部待验收 · 可先选色排队'
                        : '可多选 · 暂无实机上盘记录'}
                </span>
                <SegmentedControl role="group" aria-label="选料方式" className="ps-pick-mode">
                  {[false, true].map((byName) => (
                    <SegmentedControlItem
                      key={String(byName)}
                      type="button"
                      data-pressed={expanded === byName ? '' : undefined}
                      aria-pressed={expanded === byName}
                      aria-label={byName ? '按名称选择' : '按色块选择'}
                      onClick={() => setExpanded(byName)}
                    >
                      {byName ? '名称' : '色块'}
                    </SegmentedControlItem>
                  ))}
                </SegmentedControl>
              </div>
              {!expanded &&
                Array.from(groups, ([name, items]) => (
                  <div className="ps-chips" key={name}>
                    <span>
                      {name}
                      {items.every((m) => !stockOf(m).verifiedG) && (
                        <small className="ps-unverified">待验收</small>
                      )}
                    </span>
                    <div>
                      {items.map((m) => {
                        const title = [
                          m.brand,
                          label(m),
                          stockLine(m),
                          slotLine(m, manualSlots, online),
                          m.diameter + ' mm',
                          unavailable(m),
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
                              {online && !!m.loaded?.length && <em />}
                            </TooltipTrigger>
                            <TooltipPopup>{title}</TooltipPopup>
                          </Tooltip>
                        )
                      })}
                    </div>
                    {items.filter(diameterIssue).map((m) => (
                      <small key={m.id} className="ps-diameter">
                        {m.color} · {m.diameter} mm · {unavailable(m)}
                      </small>
                    ))}
                  </div>
                ))}
            </>
          )}
          {search && (
            <SearchField
              query={query}
              setQuery={setQuery}
              labels={{ placeholder: '搜索品牌、系列、颜色或线径', ariaLabel: '搜索可选材料' }}
              onSearch={() => options.current?.querySelector('button[aria-pressed]:not(:disabled)')?.focus()}
            />
          )}
          {(showNames || ids.length > 0) && (
            <div className="ps-options" ref={options}>
              {!visible.length && (
                <p role="status" className="ps-caption">
                  没有匹配的材料，请调整关键词。
                </p>
              )}
              {(showNames ? [...visible, ...selected.filter((x) => !x)] : selected).map((m, i) => {
                if (!m) {
                  const key = showNames ? ids.filter((id, j) => !selected[j])[i - visible.length] : ids[i]
                  return (
                    <Button
                      className="ps-remove-missing"
                      variant="ghost"
                      key={key}
                      type="button"
                      onClick={() => toggle(key)}
                    >
                      移除已失效材料
                      <X />
                    </Button>
                  )
                }
                const reason = unavailable(m)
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
                        {m.brand && m.brand + ' · '}
                        {m.diameter} mm · {slotLine(m, manualSlots, online)}
                      </small>
                      <small>
                        {stockLine(m)}
                        {reason && <span className="ps-diameter"> · {reason}</span>}
                      </small>
                    </span>
                    {ids.includes(m.id) ? (
                      showNames ? (
                        <Check />
                      ) : (
                        <X />
                      )
                    ) : reason ? (
                      <TriangleAlert className="ps-diameter" />
                    ) : (
                      <Plus />
                    )}
                  </Button>
                )
              })}
            </div>
          )}
          {issue && (
            <p className="ps-warn" role="alert">
              <TriangleAlert />
              {issue}
            </p>
          )}
          <MaterialTips tips={tips} />
          {first && ids.length > 1 && (
            <p className="ps-caption">请在备注中标明各颜色对应的部件，机主会在切片时核对槽位。</p>
          )}
          {first && !issue && <StockCheck selected={selected} needs={needs} setNeeds={setNeeds} />}
        </>
      )}
    </div>
  )
}

function Parameters({ active, isH3c, model, settings, selected, change }) {
  const { nozzle, layerHeight, infill, scale, copies, walls } = settings
  const dims = scale > 0 ? dimension(model, scale) : null
  const nozzles = nozzleOptions(selected, active).map(({ value, disabled, caution }) => ({
    value,
    disabled,
    label:
      value +
      ' mm' +
      (disabled ? ' · 不兼容' : caution ? ' · 不推荐' : isH3c && value === 0.4 ? ' · 标配' : ''),
  }))
  const direct = isH3c && selected.some((item) => item?.diameter === 2.85)
  const named = [...new Set(selected.map((m) => h3cPreset(m?.material, m?.diameter)))]
  const lookup = named.length === 1 && named[0]
  const incompatible = nozzles.some((option) => option.disabled && option.value === nozzle)
  const maxLayer = Math.min(0.48, +(0.8 * nozzle).toFixed(2))
  const [advanced, setAdvanced] = useState(false)
  const missing =
    [layerHeight, infill, walls].some((v) => !Number.isFinite(v)) ||
    incompatible ||
    !active.nozzles.includes(nozzle) ||
    layerHeight > maxLayer ||
    layerHeight < 0.04 ||
    infill < 0 ||
    infill > 100 ||
    walls < 1 ||
    walls > 20 ||
    !Number.isInteger(walls)
  return (
    <section>
      <div className="ps-head">
        <h2>
          <SlidersHorizontal />
          打印参数
        </h2>
        <div className="ps-tools">
          <QuickSetup settings={settings} change={change} />
          <ActionIcon
            aria-label="恢复默认"
            title="恢复默认参数"
            size={{ size: 16, blockSize: 36 }}
            icon={RotateCcw}
            onClick={() =>
              change(settingsFrom({ materialIds: settings.materialIds, notes: settings.notes }, active))
            }
          />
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
      <Collapsible open={advanced || missing} onOpenChange={setAdvanced}>
        <CollapsibleTrigger
          className="ps-advanced-toggle"
          render={<Button type="button" variant="ghost" size="sm" />}
        >
          <span>精细设置</span>
          <span className="ps-caption">
            {incompatible
              ? '喷嘴与选料不兼容'
              : missing
                ? '请核对参数'
                : nozzle + ' mm 喷嘴 · ' + infill + '% 填充 · ' + walls + ' 层墙'}
          </span>
          <ChevronDown />
        </CollapsibleTrigger>
        <CollapsiblePanel>
          <div className="ps-advanced">
            <div className="ps-grid">
              <Field>
                <FieldLabel>喷嘴直径</FieldLabel>
                <Select
                  items={nozzles}
                  value={active.nozzles.includes(nozzle) ? nozzle : null}
                  onValueChange={(n) =>
                    change({
                      nozzle: n,
                      layerHeight: Math.min(layerHeight || 0.2, Number((n * 0.8).toFixed(2))),
                    })
                  }
                >
                  <SelectTrigger aria-label="喷嘴直径">
                    <SelectValue placeholder="请重新选择" />
                  </SelectTrigger>
                  <SelectPopup>
                    {nozzles.map((n) => (
                      <SelectItem key={n.value} value={n.value} disabled={n.disabled}>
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
            </div>
            <p className="ps-caption">
              拖动数字上方的标签微调。
              {dims?.[2] > 0 && layerHeight > 0
                ? '当前朝向约 ' +
                  Math.ceil(dims[2] / layerHeight).toLocaleString() +
                  ' 层，未计首层和变层高。'
                : ''}
              {settings.supports ? ' 支撑位置由机主切片复核。' : ''}
            </p>
            {isH3c && (
              <a
                className="ps-hotend-link"
                href={hotendPath(lookup)}
                target="_blank"
                rel="noopener noreferrer"
              >
                {lookup ? '查 ' + lookup + ' 的喷嘴与进料' : '查 H3C 喷嘴与进料'}
                <ArrowUpRight size={14} aria-hidden />
              </a>
            )}
            {direct ? (
              <p className="ps-caption">2.85 mm 为耗材线径，需用 8 号专用热端。请机主核对实际喷嘴口径。</p>
            ) : isH3c && nozzle !== 0.4 ? (
              <p className="ps-caption">非标配口径，提交后需机主核对可用喷嘴。</p>
            ) : null}
          </div>
        </CollapsiblePanel>
      </Collapsible>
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
        <Descriptions className="ps-descriptions" colon={false} items={rows} />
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
  manualSlots,
  online,
  needs,
  tips,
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
            <div key={m.id}>
              <EntityChip name={label(m)} color={m.hex} monogram="" />
              <small>
                {m.brand && m.brand + ' · '}
                {m.diameter} mm · {slotLine(m, manualSlots, online)}
              </small>
              <small>{stockLine(m)}</small>
              {needs[m.id] > 0 && (
                <small>
                  试算 {mass(needs[m.id])} · {stockCheck(m, needs[m.id])}
                </small>
              )}
            </div>
          ))}
        </div>
      ),
    },
    ...(tips.length ? [{ label: '注意', children: <MaterialTips tips={tips} /> }] : []),
    {
      label: '精度',
      children: '喷嘴 ' + settings.nozzle + ' mm · 层高 ' + settings.layerHeight + ' mm',
    },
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
    {
      label: '可见范围',
      children: draft.private ? '私密，仅你和机主能看详情' : '成员可见任务名和打印参数',
    },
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
            meta={active.model + (model ? ' · ' + shortId(model) : '')}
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
                name: model ? shortId(model) + ' · ' + model.name : '',
                qty: settings.copies,
                note: (dims ? dimensionsText(dims) : '待核对') + ' · 缩放 ' + settings.scale + '%',
              },
            ]}
            rows={rows}
            totalLabel={timeBasis(model, duration, draft.durationMin)}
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

function Replacement({ current, candidate, keep, reset, cancel }) {
  return (
    <Dialog
      open={!!candidate}
      onOpenChange={(open) => {
        if (!open) cancel()
      }}
    >
      <DialogPopup className="ps-replacement">
        <DialogHeader>
          <DialogTitle>换成另一个模型？</DialogTitle>
          <DialogDescription>
            模型库中的原文件不变。保留可见范围和交付方式，清除旧备注、估时和用量试算。
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          {candidate && (
            <Descriptions
              className="ps-descriptions"
              colon={false}
              items={[
                { label: '当前', children: modelDescription(current) },
                { label: '换成', children: modelDescription(candidate) },
              ]}
            />
          )}
        </DialogPanel>
        <DialogFooter>
          <DialogClose render={<Button variant="ghost" />}>取消</DialogClose>
          <Button variant="outline" onClick={keep}>
            沿用选材和打印参数
          </Button>
          <Button onClick={reset}>用默认参数更换</Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  )
}

function MobileSummary({ model, settings }) {
  const dims = settings.scale > 0 && dimension(model, settings.scale)
  function jump(id) {
    const target = document.getElementById(id)
    target?.focus({ preventScroll: true })
    target?.scrollIntoView({ block: 'start' })
  }
  return (
    <nav className="ps-mobile" aria-label="打印草稿快捷操作">
      <Button variant="ghost" size="sm" onClick={() => jump('ps-preview')}>
        <ChevronUp /> 看模型
      </Button>
      <div>
        <strong>{model.name}</strong>
        <small>
          {dims ? dimensionsText(dims) : '尺寸待核对'}
          {settings.copies ? ' · ' + settings.copies + ' 件' : ''}
        </small>
      </div>
      <Button variant="outline" size="sm" onClick={() => jump('ps-task')}>
        任务信息
      </Button>
    </nav>
  )
}

export default function Submit({ data, user, api, refresh, navigate, notify, initial, setInitial }) {
  const active = data.catalog?.active || h3c
  const isH3c = active.id === 'h3c' && active.support === 'h3c'
  const [model, setModel] = useState(() => draftModel(initial?.model) || null)
  const [settings, setSettings] = useState(() => settingsFrom(initial?.settings, active))
  const [draft, setDraft] = useState(() => ({
    title: basename(initial?.model),
    durationMin: '',
    ...initial?.draft,
    ...transferPreferences(initial),
  }))
  const [original, setOriginal] = useState(null)
  const [replace, setReplace] = useState(false)
  const [candidate, setCandidate] = useState(null)
  const [needs, setNeeds] = useState({})
  const [fileError, setFileError] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const [reviewing, setReviewing] = useState(null)
  const [pending, setPending] = useState(null)
  const lock = useRef(false),
    alive = useRef(true)
  const materials = data.materials || []
  const selected = settings.materialIds.map((id) => materials.find((m) => m.id === id))
  const list = data.models || []
  const models =
    data.modelLibraryReady === false && model && !list.some((m) => m.id === model.id)
      ? [model, ...list]
      : list
  useEffect(() => {
    if (data.modelLibraryReady === false || busy) return
    const missing = (value) => value && !list.some((row) => row.id === value.id)
    if (missing(original)) setOriginal(null)
    if (missing(candidate)) {
      setCandidate(null)
      setFileError('待更换的文件已从模型库移除，请重新选择。')
    }
    if (missing(model)) {
      setModel(null)
      setReviewing(null)
      setNeeds({})
      setReplace(false)
      setDraft((current) => ({ ...current, durationMin: '' }))
      setFileError('模型已从模型库移除。打印参数和任务名称已保留，请重新选择文件。')
    }
  }, [data.modelLibraryReady, list, original, candidate, model, busy])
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
  const online = !!data.printer?.connected
  const manualSlots = data.manualSlots || []
  const selection = selectionKey(active, selected, manualSlots, online)
  const issue = materialWarning(selected, settings, active)
  const tips = [
    ...materialAdvisories(selected, settings, active, manualSlots, online),
    ...packagingTips(selected),
  ]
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
      : fitWarning(model, settings, active) || issue
  const device = data.printer?.connected ? data.printer.state : 'offline'
  const next = data.jobs?.find((job) => job.position === 1)
  const uncertain =
    device === 'error' ||
    device === 'paused' ||
    next?.status === 'paused' ||
    (device === 'printing' && !Number.isFinite(data.printer.remainingMin) && next?.status !== 'printing')
  const wait = uncertain ? null : data.waitMin
  // /api/jobs includes a turnaround for each preceding job. Offline work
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
    if (Object.keys(patch).some((key) => key !== 'notes' && patch[key] !== settings[key])) {
      setDraft((prev) => ({ ...prev, durationMin: '' }))
      setNeeds({})
    }
    setError('')
  }
  const edit = (patch) => {
    setDraft((prev) => ({ ...prev, ...patch }))
    setError('')
  }
  function applyModel(m, keep = false) {
    setCandidate(null)
    setOriginal(null)
    setNeeds({})
    setModel(draftModel(m))
    if (model) setSettings((current) => (keep ? { ...current, notes: '' } : settingsFrom({}, active)))
    setDraft((current) => ({
      ...current,
      title: !model && current.title.trim() ? current.title : basename(m),
      durationMin: '',
    }))
    setError('')
  }
  const choose = (m) => {
    setFileError('')
    setReplace(false)
    setError('')
    if (!m || model?.id === m.id) return
    if (
      model &&
      (changedSetup(settings, draft, active) ||
        Object.values(needs).some((v) => v > 0) ||
        draft.title !== basename(model))
    )
      setCandidate(m)
    else applyModel(m)
  }
  const handoff = useMemo(
    () => submissionMemory(model, settings, draft, settingsFrom({}, active)),
    [model, settings, draft, active],
  )
  const chat = () => {
    const text = model ? '请结合当前模型和选材检查尺寸、层高和支撑，给出打印建议。' : ''
    setInitial(
      handoff.draft
        ? { ...handoff, message: text, chatDraft: { text }, fromSubmit: true }
        : { chatDraft: { text: '', provider: 'default' } },
    )
    navigate('chat')
  }
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  useEffect(() => {
    setInitial(handoff)
  }, [handoff, setInitial])
  async function reduceMesh(faces) {
    if (lock.current || !model) return
    lock.current = true
    setBusy('reduce')
    setFileError('')
    try {
      const result = await api('/api/chat', {
        method: 'POST',
        body: {
          message: '减面到 ' + faces + ' 面',
          provider: 'local',
          modelId: model.id,
        },
      })
      if (!result.model) throw Error(result.reply || '未生成副本，原模型未修改。')
      if (alive.current) {
        setOriginal((prev) => prev || model)
        setModel(result.model)
        setNeeds({})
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
      const { model: m } = await api('/api/models', {
        method: 'POST',
        body,
        signal: controller.signal,
      })
      if (alive.current) {
        choose(m)
        if (!model || model.id === m.id)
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
    setReviewing(selection)
  }
  async function submit() {
    if (lock.current || hint || !data.connected || warning || selection !== reviewing) return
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
    let receipt
    try {
      await verifySelection(api, reviewing, settings.materialIds)
      if (!alive.current) return
      receipt = await enqueue(api, user.historyId, active.id, body)
    } catch (e) {
      lock.current = false
      if (!alive.current) return notify(e.message, 'error')
      setBusy('')
      setError(e.message)
      setReviewing(null)
      refresh().catch(() => {})
      return
    }
    const number = '#' + receipt.job.id.slice(0, 8)
    notify(
      receipt.recovered
        ? '已核对任务 ' + number + '，请查看当前状态。'
        : '任务 ' + number + ' 已加入队列，等待机主审核。',
    )
    if (!alive.current) {
      // A reply arriving after navigation can retire only the exact draft submitted.
      setInitial((prev) =>
        prev.draft === draft && prev.model === handoff.model && prev.settings === settings ? {} : prev,
      )
      return
    }
    setInitial({ jobId: receipt.job.id })
    navigate('queue')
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
                  setNeeds({})
                  setOriginal(null)
                  edit({ durationMin: '' })
                  setFileError('')
                }}
                openWorkshop={() => {
                  if (lock.current) return
                  setInitial({
                    settings,
                    draft,
                    workshopDraft: { settings, draft },
                  })
                  navigate('workshop')
                }}
                openLibrary={() => {
                  if (lock.current) return
                  setInitial({ ...handoff, libraryDraft: true })
                  navigate('models')
                }}
                chat={chat}
              />
            </div>
            <div className="ps-right" inert={!!busy}>
              {model && !replace && <MobileSummary model={model} settings={settings} />}
              <section>
                <Materials
                  active={active}
                  list={materials}
                  selected={selected}
                  ids={settings.materialIds}
                  choose={(materialIds) => change({ materialIds })}
                  manualSlots={manualSlots}
                  connected={data.connected}
                  online={online}
                  needs={needs}
                  setNeeds={setNeeds}
                  tips={tips}
                  issue={issue}
                />
              </section>
              <Parameters
                active={active}
                isH3c={isH3c}
                model={model}
                settings={settings}
                selected={selected}
                change={change}
              />
              <section id="ps-task" tabIndex={-1}>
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
                  {!draft.durationMin &&
                    (timeBasis(model, duration) === '占位估时'
                      ? '模型缺少有效三维尺寸，暂按每件 60 分钟占位，请核对厚度和切片结果。'
                      : duration >= 43200
                        ? '估时已达 30 天上限，请先切片核对或拆分任务。'
                        : timeBasis(model, duration) === '几何粗估'
                          ? '根据网格体积、表面积与打印参数估算。未模拟走线和换料，请以切片为准。'
                          : '按外形尺寸、份数与参数粗估，未模拟路径和换料，以切片为准。')}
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
                      {timeBasis(model, duration, draft.durationMin)}
                      {settings.copies ? ' · ' + settings.copies + ' 件' : ''}
                    </span>
                    <strong>{formatTime(duration)}</strong>
                  </div>
                }
              />
            </div>
          </fieldset>
        </Form>
        <Replacement
          current={model}
          candidate={candidate}
          keep={() => applyModel(candidate, true)}
          reset={() => applyModel(candidate)}
          cancel={() => setCandidate(null)}
        />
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
          manualSlots={manualSlots}
          online={online}
          needs={needs}
          tips={tips}
          working={busy === 'submit'}
          confirm={submit}
          warning={
            reviewing !== null && reviewing !== selection
              ? '设备、选材或槽位已变更，请返回核对后再加入队列。'
              : !data.connected
                ? '库存连接中断，请返回刷新。'
                : warning || hint
          }
        />
      </div>
    </TooltipProvider>
  )
}
