import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  Box,
  Focus,
  Scan,
  LoaderCircle,
  Maximize2,
  Minimize2,
  RotateCcw,
  Triangle,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { SegmentedControl, SegmentedControlItem } from './upstream/coss/ui/segmented-control'
import { Button } from './upstream/coss/ui/button'
import { TooltipProvider, Tooltip, TooltipPopup, TooltipTrigger } from './upstream/coss/ui/tooltip'
import { Dialog, DialogPopup, DialogTitle, DialogDescription } from './upstream/coss/ui/dialog'
import { IconButton } from './upstream/affect/icon-button'
import { Select, SelectItem, SelectTrigger, SelectPopup } from './upstream/coss/ui/select'
import './preview-model.css'

// Lobe UI src/ActionIconGroup/ActionIconGroup.tsx · MIT © 2023 LobeHub, src/upstream/lobe/LICENSE.
function ActionIconGroup({ items, onActionClick }) {
  function navigate(event) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    const buttons = [...event.currentTarget.querySelectorAll('button:enabled')]
    if (!buttons.length) return
    const step = event.key === 'ArrowLeft' ? -1 : 1
    const offset = (buttons.indexOf(event.target) + step + buttons.length) % buttons.length
    buttons[event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : offset].focus()
    event.stopPropagation()
    event.preventDefault()
  }
  return (
    <TooltipProvider delay={300}>
      <div
        className="pv-actions"
        role="group"
        aria-label="预览工具"
        onKeyDown={navigate}
        data-variant="filled"
      >
        {items.map(({ icon: Icon, key, label, shortcut, ...itemRest }) => (
          <Tooltip key={key}>
            <TooltipTrigger
              render={
                <IconButton
                  size="sm"
                  label={label}
                  title=""
                  icon={<Icon size={17} aria-hidden />}
                  {...itemRest}
                  onClick={(event) => {
                    onActionClick({ domEvent: event, key: String(key), keyPath: [String(key)] })
                  }}
                />
              }
            />
            <TooltipPopup>
              {label} · {shortcut}
            </TooltipPopup>
          </Tooltip>
        ))}
      </div>
    </TooltipProvider>
  )
}

const views = ['立体', '正视', '侧视', '俯视']
function reasonFor(error) {
  if (error.name === 'TimeoutError') return '预览超时，请检查网络后重试。'
  if (error.message === '模型面数需要 WebGL2') return '超过 4 万面需要 WebGL 2。请启用硬件加速或换设备预览。'
  if (error.message === '预览未生成') return '请确认文件仍在模型库且可以读取，或重新上传。'
  if (error.name === 'TypeError') return '预览资源未能加载，请检查连接后重试。'
  return '请检查浏览器图形加速，或尝试简化模型再上传。'
}

function TintBar({ options, selected, onChange }) {
  const trigger = useRef(null)
  const trying = selected !== options[0]
  const base = options[0]
  const dot = (option) => <i aria-hidden="true" style={{ backgroundColor: option.hex }} />
  return (
    <div className="pv-tint-row">
      {options.length === 1 ? (
        <span className="pv-tint-one">
          {dot(base)}
          {base.label}
        </span>
      ) : (
        <>
          <Select items={options} value={selected.value} onValueChange={onChange}>
            <SelectTrigger
              ref={trigger}
              className="pv-tint-trigger"
              size="sm"
              aria-label={'模型试色，' + (trying ? '正在预览 ' : '') + selected.label}
              title={selected.label}
            >
              {dot(selected)}
              <span className="pv-tint-current">{selected.label}</span>
            </SelectTrigger>
            <SelectPopup alignItemWithTrigger={false} align="start" className="pv-tint-options">
              {options.map((option) => (
                <SelectItem key={option.value} value={option.value} label={option.label}>
                  <span className="pv-tint-option">
                    {dot(option)}
                    <span>
                      {option === base && trying ? '还原 · ' : ''}
                      {option.label}
                    </span>
                  </span>
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
          {trying ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="pv-tint-reset"
              aria-label="还原试色"
              onClick={() => {
                onChange(base.value)
                trigger.current?.focus({ preventScroll: true })
              }}
            >
              <RotateCcw size={14} aria-hidden />
              还原
            </Button>
          ) : null}
          <span className="pv-tint-note" role="status">
            {trying ? '仅试色' : '试色不改选料'}
          </span>
        </>
      )}
    </div>
  )
}

export default function ModelViewer({ model, color: initialColor, swatches, volume, scale = 100 }) {
  // A local renderer preference only. The parent owns the actual print settings.
  const [trial, setTrial] = useState(null)
  const base = swatches?.[0]
  const selected = swatches?.find((option) => option.value === trial) || base
  const color = selected?.hex || initialColor || '#FF5428'
  useLayoutEffect(() => {
    setTrial(null)
  }, [model?.id, base?.label, base?.hex])

  const host = useRef(null),
    controls = useRef(null)
  const [phase, setPhase] = useState('loading')
  const [frameNode, setFrameNode] = useState(null)
  const [view, setView] = useState('立体')
  const [plate, setPlate] = useState(false)
  const [reason, setReason] = useState('')
  const [wire, setWire] = useState(false)
  const [retry, setRetry] = useState(0)
  const [expanded, setExpanded] = useState(false)
  const [loadedId, setLoadedId] = useState(null)
  const [paused, setPaused] = useState(false)
  const id = model?.id
  const large = model?.triangles > 200000 && loadedId !== id
  const tint = useRef(color)
  const inline = useRef(null)
  const previewScale = scale > 0 ? scale : null
  const ready = phase === 'ready' && !paused && !large
  // Keep OrbitControls, camera and buffers alive across coss Dialog transitions.
  const attach = useCallback((element) => {
    if (!element) return
    if (!host.current) host.current = document.createElement('div')
    element.append(host.current)
    setFrameNode(element.closest('.pv-frame'))
  }, [])
  useLayoutEffect(() => {
    const frame = frameNode
    const scene = controls.current
    if (!frame || !ready || !scene) return
    const top = frame.querySelector('.pv-view')
    const actions = frame.querySelector('.pv-actions')
    const fit = () => {
      if (!frame.clientWidth || !frame.clientHeight) return
      const start = top ? top.offsetTop + top.offsetHeight : 0
      const end = actions ? frame.clientHeight - actions.offsetTop : 0
      scene.fit(start + 3, end + 3)
    }
    fit()
    const observer = new ResizeObserver(fit)
    for (const item of [frame, top, actions]) if (item) observer.observe(item)
    return () => observer.disconnect()
  }, [ready, expanded, volume, id, frameNode])
  useEffect(() => {
    if (phase === 'ready') controls.current?.plate(plate && previewScale ? volume : null, previewScale)
  }, [phase, plate, volume, previewScale, id])
  function orient(next = '立体') {
    controls.current?.reset(next)
    setView(next)
  }
  function toggleWire() {
    controls.current?.wire(!wire)
    setWire(!wire)
  }
  const actions = {
    wire: toggleWire,
    in: () => controls.current?.zoom(0.8),
    out: () => controls.current?.zoom(1.2),
    reset: () => orient(),
    expand: () => setExpanded((v) => !v),
  }
  function keyboard(event) {
    if (!ready || event.ctrlKey || event.altKey || event.metaKey || event.nativeEvent.isComposing) return
    const key = event.key.toLowerCase()
    const shortcuts = { '+': 'in', '=': 'in', '-': 'out', 0: 'reset', home: 'reset', w: 'wire', f: 'expand' }
    if (['1', '2', '3', '4'].includes(key)) orient(views[Number(key) - 1])
    else if (Object.hasOwn(shortcuts, key)) {
      if (!event.repeat || !['w', 'f'].includes(key)) actions[shortcuts[key]]()
    } else return
    event.preventDefault()
    event.stopPropagation()
  }
  useEffect(() => {
    tint.current = color
    controls.current?.paint(color)
  }, [color])
  useEffect(() => {
    setPaused(false)
    setExpanded(false)
  }, [id])
  useEffect(() => {
    if (!id || large || paused) return
    setPhase('loading')
    setWire(false)
    setView('立体')
    setPlate(false)
    setReason('')
    const controller = new AbortController()
    let dispose = () => {}
    async function start() {
      const { mount } = await import('./preview-scene.mjs')
      if (controller.signal.aborted) return
      const scene = await mount(host.current, model, controller.signal, () => {
        if (controller.signal.aborted) return
        setReason('图形上下文已中断。可关闭其他三维预览后重试。')
        setPhase('error')
      })
      if (controller.signal.aborted) {
        scene.dispose()
        return
      }
      dispose = scene.dispose
      controls.current = scene
      scene.paint(tint.current)
      setPhase('ready')
    }
    start().catch((err) => {
      if (controller.signal.aborted) return
      setReason(reasonFor(err))
      setPhase('error')
    })
    return () => {
      controller.abort()
      dispose()
      controls.current = null
    }
  }, [id, retry, large, paused])

  const picker = base && ready && <TintBar options={swatches} selected={selected} onChange={setTrial} />
  const details = (
    <span>
      {model?.dimensions?.map((n) => Number(n.toFixed(2))).join(' × ')}
      {model?.dimensions ? ' mm · ' : ''}
      {model?.triangles?.toLocaleString()} 面
    </span>
  )
  const frame = (
    <div className="pv-frame" role="group" aria-label="模型预览" onKeyDown={keyboard}>
      <div ref={attach} className="pv-host" onPointerDown={() => setView('')} aria-hidden="true" />
      {ready ? (
        <>
          {(volume || expanded) && (
            <div className="pv-view">
              <SegmentedControl className="pv-angles" role="group" size="sm" aria-label="模型视角">
                {views.map((angle, index) => (
                  <SegmentedControlItem
                    key={angle}
                    title={angle + ' · ' + (index + 1)}
                    aria-keyshortcuts={String(index + 1)}
                    data-pressed={view === angle ? '' : undefined}
                    aria-pressed={view === angle}
                    onClick={() => orient(angle)}
                  >
                    {angle}
                  </SegmentedControlItem>
                ))}
              </SegmentedControl>
              {volume && controls.current?.hasVolume && (
                <Button
                  variant="outline"
                  size="sm"
                  className="pv-plate"
                  disabled={!previewScale}
                  aria-pressed={plate && !!previewScale}
                  title="按当前缩放比例对照打印机的成型空间"
                  onClick={() => {
                    setPlate(!plate)
                    orient()
                  }}
                >
                  <Scan size={15} />
                  成型空间
                </Button>
              )}
            </div>
          )}
          <span className="pv-help">
            {plate && previewScale ? '单件比例 · ' + scale + '%' : '拖动旋转 · 双指或滚轮缩放'}
          </span>
          <ActionIconGroup
            onActionClick={({ key }) => actions[key]()}
            items={[
              {
                key: 'wire',
                label: '线框视图',
                shortcut: 'W',
                icon: Triangle,
                pressed: wire,
                'aria-keyshortcuts': 'W',
              },
              { key: 'out', label: '缩小', shortcut: '−', icon: ZoomOut, 'aria-keyshortcuts': '-' },
              { key: 'in', label: '放大', shortcut: '+', icon: ZoomIn, 'aria-keyshortcuts': '=' },
              { key: 'reset', label: '重置视角', shortcut: '0', icon: Focus, 'aria-keyshortcuts': '0' },
              {
                key: 'expand',
                label: expanded ? '退出全屏' : '全屏预览',
                shortcut: expanded ? 'Esc' : 'F',
                icon: expanded ? Minimize2 : Maximize2,
                'data-pv-expand': true,
                'aria-keyshortcuts': expanded ? 'Escape' : 'F',
              },
            ]}
          />
        </>
      ) : (
        <div className="pv-message" role="status">
          {large || paused ? (
            <>
              <strong>{large ? '大模型，按需加载预览' : '已停止加载预览'}</strong>
              {details}
              {large && (
                <span>
                  预览数据约 {((84 + 50 * model.triangles) / 1048576).toFixed(1)} MiB，渲染还需要额外内存。
                </span>
              )}
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setLoadedId(id)
                  setPaused(false)
                }}
              >
                加载三维预览
              </Button>
            </>
          ) : phase === 'loading' ? (
            <>
              <LoaderCircle className="pv-spin" />
              载入几何模型…
              <Button size="sm" variant="ghost" onClick={() => setPaused(true)}>
                停止加载
              </Button>
            </>
          ) : (
            <>
              <Box />
              <strong>暂时无法显示三维预览</strong>
              {reason && <span>{reason}</span>}
              {details}
              <Button size="sm" variant="outline" onClick={() => setRetry((n) => n + 1)}>
                重新加载
              </Button>
            </>
          )}
        </div>
      )}
    </div>
  )
  return (
    <Dialog open={expanded} onOpenChange={setExpanded}>
      <div ref={inline} className="pv-inline" data-tint={base ? '' : undefined}>
        {!expanded && frame}
        {!expanded && picker}
      </div>
      <DialogPopup
        className="pv-full"
        bottomStickOnMobile={false}
        initialFocus={() => host.current?.closest('.pv-frame')?.querySelector('button') || true}
        finalFocus={() => inline.current?.querySelector('[data-pv-expand]') || false}
      >
        <DialogTitle className="pv-title">{model?.name}</DialogTitle>
        <DialogDescription className="pv-meta">
          {details}
          <span>1–4 切换视角 · W 线框 · ± 缩放 · 0 重置 · Esc 退出</span>
        </DialogDescription>
        {expanded && frame}
        {expanded && picker}
      </DialogPopup>
    </Dialog>
  )
}
