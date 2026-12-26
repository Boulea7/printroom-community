// Lobe UI and CopilotKit licenses: src/upstream/lobe/LICENSE
/*! Beautiful UI · MIT © 2026 Shane Levine. Source adaptations below, see
 * src/upstream/beautiful/{LICENSE,manifest.json,raw/components/primitives}. */
import { Accordion as BaseUIAccordion } from '@base-ui/react/accordion'
import LobeButton from '@lobehub/ui/es/Button/Button'
import Grid from '@lobehub/ui/es/Grid/Grid'
import Reel from './Reel'
import { stockOf } from './material-stock.mjs'
import { stockSummary } from './room-search.mjs'
import { replaceModel } from './submit-draft.mjs'
import { validateFile } from './workshop/import.mjs'
import { Flexbox } from '@lobehub/ui/es/Flex/index'
import EntityCard from '@lobehub/ui/es/EntityCard/EntityCard'
import FollowUp from '@lobehub/ui/es/FollowUp/FollowUp'
import GuideCard from '@lobehub/ui/es/GuideCard/GuideCard'
import { localModels } from './workshop/catalog.mjs'
import PrintMark from './ui/PrintMark'
import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  Box,
  Check,
  ChevronDown,
  Clock3,
  CloudOff,
  FolderOpen,
  Layers3,
  LockKeyhole,
  Tag,
  Upload,
} from 'lucide-react'
import { SegmentedControl } from './upstream/affect/segmented-control'
import { StatusDot } from './upstream/arc/status-dot'
import { AnimatedCounter } from './upstream/arc/animated-counter'
import { Button } from './upstream/coss/ui/button'
import { Group } from './upstream/coss/ui/group'
import { Menu, MenuTrigger, MenuPopup, MenuItem } from './upstream/coss/ui/menu'
import { Badge } from './upstream/coss/ui/badge'
import { Card } from './upstream/coss/ui/card'
import { Progress } from './upstream/coss/ui/progress'
import { Tooltip, TooltipProvider, TooltipTrigger, TooltipPopup } from './upstream/coss/ui/tooltip'
import { Empty, EmptyMedia, EmptyDescription } from './upstream/coss/ui/empty'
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
  queued: '待审核',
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

// Lobe UI Grid + Button. Open one specific local model or the full catalogue.
function WorkshopStrip({ navigate, setInitial }) {
  return (
    <section className="ph-discover" aria-label="工坊精选">
      <div className="ph-rowhead">
        <h2>工坊精选</h2>
        <Button size="sm" variant="ghost" onClick={() => navigate('workshop')}>
          全部模型 <ArrowUpRight />
        </Button>
      </div>
      <Grid rows={2} maxItemWidth={100} gap={12} className="ph-models">
        {localModels.slice(0, 4).map(({ id, image, title, dimensions }) => (
          <LobeButton
            key={id}
            variant="ghost"
            className="ph-sample"
            aria-label={'预览工坊模型 · ' + title}
            title={title + ' · ' + dimensions.map(Math.round).join(' × ') + ' mm'}
            onClick={() => {
              setInitial((prev) => ({ ...prev, workshopModelId: id }))
              navigate('workshop')
            }}
          >
            <img src={image} alt="" width={144} height={108} />
            <span>{title}</span>
          </LobeButton>
        ))}
      </Grid>
    </section>
  )
}

function Actions({ openChat, navigate, api, initial, setInitial }) {
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState('')
  const uploadControl = useRef(null)
  const modelPicker = useRef(null)
  useEffect(() => () => uploadControl.current?.abort(), [])
  async function uploadModel(modelFile) {
    if (!modelFile || uploadControl.current) return
    setUploadError('')
    const request = new AbortController()
    uploadControl.current = request
    setUploading(true)
    try {
      const body = new FormData()
      body.append('file', validateFile(modelFile))
      const { model } = await api('/api/models', {
        method: 'POST',
        body,
        signal: request.signal,
      })
      if (request.signal.aborted) return
      if (!model?.id) throw Error('未收到模型编号，请先到模型库核对。')
      setInitial(replaceModel(initial, model))
      navigate('submit')
    } catch (error) {
      if (!request.signal.aborted) setUploadError(error.message || '上传未完成，请重试。')
    } finally {
      uploadControl.current = null
      if (!request.signal.aborted) setUploading(false)
    }
  }
  return (
    <div className="ph-actions">
      <input
        type="file"
        hidden
        ref={modelPicker}
        accept=".stl,.obj,.3mf"
        aria-label="选择要打印的模型"
        onChange={(event) => {
          const next = event.target.files?.[0]
          event.target.value = ''
          uploadModel(next)
        }}
      />
      <Flexbox horizontal wrap="wrap" align="center" className="ph-home-actions" gap={8}>
        <Group className="ph-import" aria-label="添加模型">
          <Button
            disabled={uploading}
            onClick={() => modelPicker.current?.click()}
            title="上传模型并设置参数，确认后才排队"
          >
            <Upload size={17} /> {uploading ? '上传中' : '上传模型'}
          </Button>
          <Menu>
            <MenuTrigger
              render={
                <Button
                  size="icon-xl"
                  disabled={uploading}
                  aria-label="我的模型与打印设置"
                  title="我的模型与打印设置"
                />
              }
            >
              <ChevronDown />
            </MenuTrigger>
            <MenuPopup align="start">
              <MenuItem onClick={() => navigate('models')}>
                <FolderOpen />
                我的模型
              </MenuItem>
              <MenuItem onClick={() => navigate('submit')}>
                <ArrowRight />
                {initial?.model || initial?.settings?.materialIds?.length ? '继续配置任务' : '手动设置参数'}
              </MenuItem>
            </MenuPopup>
          </Menu>
        </Group>
        <LobeButton shape="round" variant="outline" disabled={uploading} onClick={() => openChat()}>
          <PrintMark size={20} /> 与助手设计
        </LobeButton>
        <LobeButton shape="round" variant="ghost" disabled={uploading} onClick={() => navigate('workshop')}>
          创意工坊 <ArrowRight size={16} />
        </LobeButton>
      </Flexbox>
      {uploadError && (
        <p className="mt-2 text-center text-sm text-destructive-foreground" role="alert">
          {uploadError}
        </p>
      )}
    </div>
  )
}

function Device({ children, profile, printer, materials, active, waitMin, turnaroundMin, navigate }) {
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
  if (profile.support === 'display') note = '当前机型仅供展示，暂不接受任务。'
  else if (blocked) note = '上一件等待取件，清台后才能开始下一单。'
  else if (offline) note = pendingNote || '先提交模型，机主确认后开打。'
  else if (state === 'paused') note = '打印已暂停，恢复后重新估算等待时间。'
  else if (state === 'error') note = '设备需要机主处理，开打时间待确认。'
  else if (printing)
    note =
      '本次打印' +
      (Number.isFinite(printer.remainingMin)
        ? '预计还需 ' + formatTime(printer.remainingMin)
        : '剩余时间待更新')
  // Mirror the manual print surcharge in server/jobs.mjs queue().
  const external = printing && !['printing', 'paused', 'awaiting_clear'].includes(active[0]?.status)
  const unknown =
    waitingForDevice ||
    state === 'paused' ||
    state === 'error' ||
    active[0]?.status === 'paused' ||
    (external && !Number.isFinite(printer.remainingMin))

  const clearance = (active.length + Number(external)) * turnaroundMin
  const split =
    !unknown &&
    (active.length || printing) &&
    Number.isFinite(clearance) &&
    clearance > 0 &&
    Number.isFinite(waitMin) &&
    waitMin >= clearance
  const signal =
    {
      printing: 'online',
      idle: 'online',
      offline: 'offline',
      paused: 'away',
      error: 'degraded',
    }[state] || 'offline'
  return (
    <section className="ph-device" aria-label="设备概况">
      <div className="ph-machine">
        <div className="ph-state">
          <span>{brand}</span>
          <StatusDot
            status={signal}
            label={status}
            pulse={state === 'printing'}
            shape={offline ? 'dot' : undefined}
            color={offline ? '#ed742e' : undefined}
            announce
          />
        </div>
        <h1>
          <span className="sr-only">{brand} </span>
          {model}
          <span aria-hidden="true" className="ph-period">
            .
          </span>
        </h1>
        <div className="ph-spec">
          {isH3C && <span>AMS 3H</span>}
          {hasVolume && (
            <span aria-label={'成型空间 ' + volume.join(' × ') + ' mm'}>{volume.join(' × ')} mm</span>
          )}
        </div>
        <p>{note}</p>
        {progress !== null && (
          <div className="flex items-center gap-2">
            <Progress value={progress} aria-label="设备打印进度" />
            <span>{Math.round(progress)}%</span>
          </div>
        )}
      </div>
      <div className="ph-model">
        <Printer3D printer={printer} materials={materials} profile={profile} />
        {isH3C && <span className="ph-illustration">{offline ? '配色示意' : '装料以设备上报为准'}</span>}
      </div>
      {children}
      <div className="ph-queue">
        <dl className="ph-figures">
          <div>
            <dt>队列任务</dt>
            <dd>
              <AnimatedCounter value={active.length} locale="zh-CN" /> 项
            </dd>
          </div>
          <div>
            <dt>
              {split
                ? '队列工作量'
                : waitingForDevice
                  ? '预计开打'
                  : active.length || printing
                    ? '队列剩余估时（含清台）'
                    : '新任务预计等待'}
            </dt>
            <dd>{unknown ? '待确认' : formatTime(waitMin)}</dd>
          </div>
        </dl>
        <Button size="sm" variant="ghost" aria-label="进入打印队列" onClick={() => navigate('queue')}>
          查看队列 <ArrowUpRight />
        </Button>
        {split ? (
          <p className="ph-split">
            打印 {formatTime(waitMin - clearance)} · 清台 {formatTime(clearance)}
          </p>
        ) : null}
      </div>
    </section>
  )
}

const ideas = [
  {
    key: 'tag',
    icon: Tag,
    short: '带孔小标签',
    body: '先做一块 40 × 18 mm 的小标签，试试文字与颜色。',
    prompt: '做一个 40 × 18 × 2 mm 的标签，孔径 4 mm。',
  },
  {
    key: 'box',
    icon: Box,
    short: '桌面收纳盒',
    body: '从一个小收纳盒开始，先确认尺寸和壁厚。',
    prompt: '做一个 60 × 40 × 25 mm 的开口收纳盒，壁厚 2 mm。',
  },
  {
    key: 'palette',
    icon: Layers3,
    short: '选颜色',
    body: '查一下手头有哪些颜色，选两种适合搭配的材料。',
    prompt: '目前在库与机上的材料分别有哪些？我想打印双色小标签。',
  },
]

// Beautiful UI RecommendationCard selector and draft action, now inline.
function RecommendationCard({ openChat }) {
  const [selected, setSelected] = useState(0)
  const [show, setShow] = useState(true)
  const active = ideas[selected]
  if (!show)
    return (
      <div className="ph-empty-row">
        <span>队列为空</span>
        <Button size="sm" variant="ghost" onClick={() => setShow(true)}>
          查看打印灵感
          <ChevronDown />
        </Button>
      </div>
    )
  return (
    <GuideCard
      className="ph-guide"
      classNames={{ content: 'ph-guide-content' }}
      closeIconProps={{ 'aria-label': '收起打印灵感' }}
      title={
        <Flexbox horizontal align="center" gap={8}>
          <active.icon size={18} />
          队列为空
        </Flexbox>
      }
      desc={
        <>
          <p aria-live="polite">{active.body}</p>
          <div className="ph-guide-actions">
            <FollowUp
              classNames={{ items: 'ph-followup-items' }}
              items={ideas.map((idea) => ({
                key: idea.key,
                label: (
                  <span data-current={active.key === idea.key || undefined}>
                    {idea.short}
                    {active.key === idea.key && <span className="sr-only">，已选择</span>}
                  </span>
                ),
                message: idea.prompt,
              }))}
              onFollowUp={(_, __, index) => setSelected(index)}
            />
            <Button variant="ghost" size="sm" onClick={() => openChat({ text: active.prompt })}>
              在对话中试试 <ArrowRight />
            </Button>
          </div>
        </>
      }
      onClose={() => setShow(false)}
    />
  )
}

// Lobe UI src/Accordion/Accordion.tsx
// Lobe UI src/Accordion/atoms.tsx
// Base UI handles keyboard navigation, panel relationships and focus.
function Accordion({ items, multiple = true, keepMounted = false }) {
  return (
    <BaseUIAccordion.Root multiple={multiple} className="ph-accordion">
      {items.map((item) => (
        <BaseUIAccordion.Item key={item.key} value={item.key} disabled={item.disabled}>
          <BaseUIAccordion.Header className="ph-accordion-head">
            <BaseUIAccordion.Trigger className="ph-accordion-trigger">
              {item.title}
              <ChevronDown size={16} className="ph-indicator" />
            </BaseUIAccordion.Trigger>
            {item.action && <span className="ph-accordion-action">{item.action}</span>}
          </BaseUIAccordion.Header>
          <BaseUIAccordion.Panel className="ph-panel" keepMounted={keepMounted}>
            <div className="ph-panel-content">{item.children}</div>
          </BaseUIAccordion.Panel>
        </BaseUIAccordion.Item>
      ))}
    </BaseUIAccordion.Root>
  )
}

// Beautiful UI TaskRows list, each job is an independently expandable item.
function TaskRows({ rows, inspect }) {
  const items = rows.map((row) => ({
    key: row.key,
    title: (
      <>
        <span className="ph-position">{row.step}</span>
        <span className="ph-job">
          <span className="ph-job-title">
            {row.private && <LockKeyhole size={14} aria-label="私密任务" />}
            <span className="truncate" title={row.label}>
              {row.label}
            </span>
            {row.own && <Badge variant="outline">我的</Badge>}
          </span>
          <span className="ph-job-time">{row.amount}</span>
        </span>
        <Badge variant={row.status === 'printing' ? 'success' : 'secondary'}>{jobLabels[row.status]}</Badge>
      </>
    ),
    action: (
      <Button
        variant="ghost"
        size="icon"
        aria-label={'查看任务 ' + row.label}
        onClick={() => inspect(row.key)}
      >
        <ArrowUpRight />
      </Button>
    ),
    children: (
      <dl>
        {row.details.map((d) => (
          <div key={d.label}>
            <dt>{d.label}</dt>
            <dd>{d.meta}</dd>
          </div>
        ))}
      </dl>
    ),
  }))
  return (
    <Card className="ph-jobs">
      <Accordion items={items} keepMounted />
    </Card>
  )
}

function Jobs({ active, open, go, openChat, turnaroundMin }) {
  const rows = active.slice(0, 3).map((j) => ({
    key: j.id,
    step: j.position,
    label: j.title,
    status: j.status,
    private: j.private,
    own: j.own,
    amount:
      j.status === 'awaiting_clear'
        ? '等待取件'
        : j.status === 'paused'
          ? '待恢复'
          : j.status === 'printing'
            ? '剩 ' + formatTime(j.remainingMin)
            : (j.estimated ? '粗估 ' : '') + formatTime(j.durationMin),
    details: [
      { label: j.estimated ? '尺寸粗估' : '预计用时', meta: formatTime(j.durationMin) },
      ...(turnaroundMin > 0 ? [{ label: '清台预留', meta: formatTime(turnaroundMin) }] : []),
      ...(['printing', 'paused'].includes(j.status)
        ? [{ label: '剩余用时', meta: formatTime(j.remainingMin) }]
        : j.status === 'awaiting_clear'
          ? [{ label: '下一步', meta: '取件并清台' }]
          : [
              {
                label: '前方工作量',
                meta: j.waitMin === 0 ? '队首 · 前方无任务' : formatTime(j.waitMin),
              },
            ]),
    ],
  }))
  return (
    <section>
      <div className="ph-rowhead">
        <h2>打印队列</h2>
        <Button variant="ghost" size="sm" onClick={go}>
          全部任务
          <ArrowUpRight />
        </Button>
      </div>
      {rows.length ? <TaskRows rows={rows} inspect={open} /> : <RecommendationCard openChat={openChat} />}
    </section>
  )
}

const shelfModes = [
  { value: 'stock', label: '库存' },
  { value: 'live', label: '机上' },
  { value: 'manual', label: '手动登记' },
]

// InsightCards.tsx → AllocationCard. Keep the selected segment, segmented
// bar, legend and detail area. Keep a fixed target per color and report
// mass in the preview, so wrapping the final row never suggests more stock.
function AllocationCard({ segments, select, bySlot }) {
  const [selected, setSelected] = useState()
  // Aggregate in the same order as the stock list. Report slot order verbatim.
  const groups = new Map()
  for (const item of segments) {
    const key = bySlot ? '' : item.material
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(item)
  }
  const active = segments.find((s) => s.name === selected && s.id) ?? segments.find((s) => s.id)
  return (
    <>
      {(segments.length > 1 || bySlot) && (
        <TooltipProvider delay={180}>
          <div className="ph-palette" role="group" aria-label="选择耗材颜色">
            {Array.from(groups, ([key, colors]) => (
              <div key={key} className="ph-color-group" role="group" aria-label={key || '料槽'}>
                {key && <span className="ph-family">{key}</span>}
                <div className="ph-segments">
                  {colors.map((s) => (
                    <Tooltip key={s.name}>
                      <TooltipTrigger
                        render={<Button variant="ghost" size="icon" disabled={!s.id} />}
                        disabled={!s.id}
                        aria-pressed={active === s}
                        aria-label={[s.label, s.notice, s.brand, s.code].filter(Boolean).join(' · ')}
                        onClick={() => setSelected(s.name)}
                        className="relative h-full overflow-hidden rounded-full transition-[opacity,transform,box-shadow] duration-300 active:scale-[0.98]"
                        style={{
                          '--swatch': s.hex,
                          transitionTimingFunction: 'cubic-bezier(0.16,1,0.3,1)',
                        }}
                      >
                        <span className="ph-swatch">
                          {active === s &&
                            (s.hasVerified && s.available ? (
                              <Check className="relative rounded-full bg-white p-0.5 text-black" />
                            ) : (
                              <Clock3 className="relative rounded-full bg-white text-black" />
                            ))}
                        </span>
                        {bySlot && <span className="ph-slot-no">{s.slot}</span>}
                      </TooltipTrigger>
                      <TooltipPopup sideOffset={8}>
                        <strong className="block font-medium">
                          {[s.brand, s.label, s.code].filter(Boolean).join(' · ')}
                        </strong>
                        {s.id && (
                          <span>{[s.amount, s.diameter + ' mm', s.notice].filter(Boolean).join(' · ')}</span>
                        )}
                      </TooltipPopup>
                    </Tooltip>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </TooltipProvider>
      )}
      {active ? (
        <EntityCard
          layout="horizontal"
          className="ph-entity"
          classNames={{
            body: 'ph-entity-body',
            image: 'ph-entity-image',
            actions: 'ph-entity-actions',
            title: 'ph-entity-title',
          }}
          image={<Reel key={active.id} hex={active.hex} refill={active.pack === '补充装'} />}
          badge={active.notice ? { label: active.notice, color: 'warning' } : null}
          title={[active.label, active.code].filter(Boolean).join(' · ')}
          subtitle={[active.brand, active.rolls + ' 卷', active.diameter + ' mm', active.pack]
            .filter(Boolean)
            .join(' · ')}
          description={<span aria-live="polite">{active.amount}</span>}
          actions={
            active.available && active.grams > 0
              ? [
                  {
                    key: active.id,
                    label: (
                      <>
                        {active.hasVerified ? '用此材料' : '预选材料'}
                        <ArrowRight />
                      </>
                    ),
                  },
                ]
              : []
          }
          onAction={(action) => select(action.key)}
        />
      ) : (
        <p className="mt-2 text-sm text-ink-2">料槽尚未匹配库存。</p>
      )}
    </>
  )
}

function Shelf({ data, select, go, admin }) {
  const [mode, change] = useState('stock')
  const { materials = [], manualSlots = [], liveSlots = [], connected, printer } = data
  const bySlot = mode !== 'stock'
  const slots = mode === 'live' ? (printer?.connected ? liveSlots : []) : manualSlots
  const stock = materials.filter((m) => m.available && m.grams > 0)
  const colors = bySlot
    ? slots.map((s) => ({
        ...s,
        ...materials.find((m) => m.id === s.materialId),
      }))
    : stock
  const segments = colors.map((m) => {
    const { verifiedG, pendingG } = stockOf(m)
    const slotMass = Number.isFinite(m.reportedG) ? '设备上报约 ' + m.reportedG + ' g' : '槽内余量未知'
    return {
      ...m,
      name: m.slot ?? m.id,
      amount: !m.id ? '' : mode === 'live' ? slotMass + ' · 库存' + stockSummary(m) : stockSummary(m),
      hasVerified: verifiedG > 0,
      notice: !m.id
        ? ''
        : !m.available || !m.grams
          ? '暂不可选'
          : pendingG
            ? verifiedG
              ? '部分验收'
              : '待验收'
            : '',
      label: (m.slot ? '槽 ' + m.slot + ' · ' : '') + (m.id ? fullName(m) : '未匹配库存'),
    }
  })

  const rolls = stock.reduce((total, m) => total + m.rolls, 0)
  const checked = stock.reduce((sum, m) => sum + stockOf(m).verifiedRolls, 0)
  const empty = !connected
    ? '库存未连接，暂时无法确认可用材料。'
    : mode === 'live'
      ? printer?.connected
        ? '设备尚未上报料槽。'
        : '设备未连接，实际装载未知。'
      : mode === 'manual'
        ? '机主暂未登记料槽。'
        : admin
          ? '尚无可用耗材，登记后即可供成员选择。'
          : '暂无可用耗材，仍可上传模型，等机主补料后再排队。'
  return (
    <section className="ph-shelf" aria-label="可选耗材">
      <div className="ph-rowhead">
        <h2>可选耗材</h2>
        <Button variant="ghost" size="sm" onClick={go}>
          材料与工具
          <ArrowUpRight />
        </Button>
      </div>
      <SegmentedControl
        fullWidth
        size="md"
        aria-label="耗材来源"
        options={shelfModes}
        value={mode}
        onChange={change}
      />
      {connected && !!stock.length && mode === 'stock' && (
        <p className="ph-quantity">
          <strong>
            {stock.length} 款 · {rolls} 卷
          </strong>
          <span>
            {checked === 0
              ? '全部待验收'
              : checked === rolls
                ? '全部已验收'
                : '已验收 ' + checked + ' 卷 · 待验收 ' + (rolls - checked) + ' 卷'}
          </span>
          <span>
            {!printer?.connected
              ? '机上未知'
              : liveSlots.length
                ? '机上 ' + liveSlots.length + ' 槽已上报'
                : '料槽未上报'}
          </span>
        </p>
      )}
      {bySlot && !!segments.length && (
        <p className="ph-quantity">
          {mode === 'live' ? '按设备上报显示，槽内和库存余量分开计算。' : '机主手动登记，请核对实际装载。'}
        </p>
      )}
      {segments.length ? (
        <AllocationCard key={mode} segments={segments} select={select} bySlot={bySlot} />
      ) : (
        <Empty className="gap-2 px-0 py-4 md:py-4">
          <EmptyMedia>{mode === 'live' ? <CloudOff /> : <Layers3 />}</EmptyMedia>
          <EmptyDescription>{empty}</EmptyDescription>
          {admin && (
            <Button variant="outline" size="sm" onClick={go}>
              {bySlot ? '核对料槽' : '管理库存'}
              <ArrowRight />
            </Button>
          )}
        </Empty>
      )}
    </section>
  )
}

export default function Home({ data, navigate, initial, setInitial, api, user }) {
  const { printer = {}, materials = [], jobs = [], waitMin } = data
  const profile = deviceProfile(data.catalog, printer)
  const active = jobs.filter((j) => j.position != null && Object.hasOwn(jobLabels, j.status))
  function openChat({ text = '' } = {}) {
    setInitial((prev) => ({ ...prev, chatDraft: { text, provider: 'default', fresh: true } }))
    navigate('chat')
  }
  function open(id) {
    setInitial({ ...initial, jobId: id })
    navigate('queue')
  }
  function select(id) {
    setInitial({
      ...initial,
      draft: { ...initial?.draft, durationMin: '' },
      settings: { ...initial?.settings, materialIds: [id] },
    })
    navigate('submit')
  }
  return (
    <div className="ph bui-theme">
      <Device
        {...{ profile, printer, materials, active, waitMin, navigate }}
        turnaroundMin={data.turnaroundMin}
      >
        <Actions {...{ openChat, initial, navigate, api, setInitial }} />
      </Device>
      <div className="ph-summary">
        <Shelf {...{ data, select }} admin={user?.role === 'admin'} go={() => navigate('materials')} />
        <WorkshopStrip {...{ navigate, setInitial }} />
      </div>
      <Jobs {...{ active, open, openChat }} turnaroundMin={data.turnaroundMin} go={() => navigate('queue')} />
    </div>
  )
}
