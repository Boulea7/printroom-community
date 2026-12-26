import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, Box, RotateCcw, RotateCw, Scan, ZoomIn, ZoomOut } from 'lucide-react'
import { Button } from './upstream/coss/ui/button'
import { Dialog, DialogTrigger, DialogPopup, DialogTitle, DialogDescription } from './upstream/coss/ui/dialog'
import { SegmentedControl } from './ui/SegmentedControl'
import Reel from './Reel'
import './FilamentViewer.css'

const hints = {
  带盘: '锁紧两片后，只拆靠线头的保护带，把线头穿进盘边圆孔，再抽出其余保护带。',
  补充装: '保留纸芯。若有保护带，装好并锁紧料盘前不要拆带，以免整卷散开。',
  分解图: '宽片的轴套更长。把宽片卡扣对准纸芯缺口，装入补充装，再合上窄片并旋紧。',
}
const actions = [
  ['ArrowLeft', '向左转', RotateCcw],
  ['ArrowRight', '向右转', RotateCw],
  ['-', '缩小', ZoomOut],
  ['+', '放大', ZoomIn],
  ['0', '复位', Scan],
]

function Showcase({ item }) {
  const [mode, setMode] = useState(item.pack === '补充装' ? '补充装' : '带盘')
  const [status, setStatus] = useState('loading')
  const [attempt, setAttempt] = useState(0)
  const mount = useRef(null)
  const current = useRef(null)
  const { hex, diameter } = item
  const ready = status === 'ready'
  useEffect(() => {
    let stopped = false
    const clear = () => {
      current.current?.dispose()
      current.current = null
    }
    const failed = () => {
      if (stopped) return
      clear()
      setMode((value) => (value === '分解图' ? '补充装' : value))
      setStatus('error')
    }
    setStatus('loading')
    import('./filament-geometry.mjs')
      .then(({ createViewer }) => {
        if (stopped) return
        current.current = createViewer(mount.current, { hex, diameter }, failed)
        setStatus('ready')
      })
      .catch(failed)
    return () => {
      stopped = true
      clear()
    }
  }, [hex, diameter, attempt])
  useEffect(() => {
    if (ready) current.current?.display(mode)
  }, [mode, ready])
  const choices = ready ? Object.keys(hints) : ['带盘', '补充装']
  return (
    <div className="fv-view">
      <div className="fv-bar">
        <SegmentedControl label="料盘结构" options={choices} value={mode} onChange={setMode} />
        {ready && <span>拖动旋转 · 滚轮或双指缩放</span>}
      </div>
      <div className="fv-stage" data-mode={mode}>
        {!ready && <Reel hex={hex} refill={mode === '补充装'} />}
        <div
          className="fv-canvas"
          ref={mount}
          role="group"
          aria-label={mode + (ready ? '示意，方向键旋转，加减键缩放，按 0 复位' : '静态示意图')}
          tabIndex={ready ? 0 : -1}
          onKeyDown={(e) => {
            if (!e.altKey && !e.metaKey && !e.ctrlKey && current.current?.act(e.key)) e.preventDefault()
          }}
        />
      </div>
      <div className="fv-actions" role="group" aria-label="调整视角">
        {ready ? (
          actions.map(([key, label, Icon]) => (
            <Button
              key={key}
              aria-label={label}
              title={label}
              size="icon-lg"
              variant="ghost"
              onClick={() => current.current?.act(key)}
            >
              <Icon aria-hidden />
            </Button>
          ))
        ) : status === 'error' ? (
          <>
            <span role="status">3D 不可用，已显示静态图</span>
            <Button variant="outline" className="fv-retry" size="sm" onClick={() => setAttempt((i) => i + 1)}>
              重试
            </Button>
          </>
        ) : (
          <span role="status">加载 3D…</span>
        )}
      </div>
      <div className="fv-guide">
        <div>
          <strong>拓竹可复用料盘</strong>
          <a
            href="https://wiki.bambulab.com/zh/general/swaping-new-filament-with-bambu-reusable-spool"
            target="_blank"
            rel="noopener noreferrer"
          >
            原厂图解
            <ArrowUpRight aria-hidden size={14} />
          </a>
        </div>
        <p aria-live="polite">{hints[mode]}</p>
      </div>
    </div>
  )
}

export default function FilamentViewer({ item, children }) {
  const label = item.material + ' · ' + item.color
  return (
    <div className="fv-item">
      {children}
      <Dialog>
        <DialogTrigger
          render={<Button className="fv-open" size="xs" variant="outline" />}
          aria-label={'查看料盘结构 · ' + label + ' · ' + item.diameter + ' mm'}
          title="查看料盘结构"
        >
          <Box aria-hidden />
          3D
        </DialogTrigger>
        <DialogPopup className="fv-popup" bottomStickOnMobile={false}>
          <div className="fv-heading">
            <DialogTitle>
              <i style={{ background: item.hex }} />
              {label}
            </DialogTitle>
            <DialogDescription>
              {item.diameter} mm · {item.pack} · 颜色和卷量仅作示意
            </DialogDescription>
          </div>
          <Showcase item={item} />
        </DialogPopup>
      </Dialog>
    </div>
  )
}
