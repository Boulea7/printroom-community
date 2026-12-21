import { useEffect, useRef, useState } from 'react'
import { Box, Focus, LoaderCircle, Triangle, ZoomIn, ZoomOut } from 'lucide-react'
import { SegmentedControl } from './ui/SegmentedControl'
import './preview-model.css'

export default function ModelViewer({ model, color = '#FF5428', volume, scale = 100 }) {
  const host = useRef(null),
    controls = useRef(null)
  const [phase, setPhase] = useState('loading')
  const [view, setView] = useState('')
  const [plate, setPlate] = useState(false)
  const [reason, setReason] = useState('')
  const [wire, setWire] = useState(false)
  const [retry, setRetry] = useState(0)
  const id = model?.id
  const tint = useRef(color)
  useEffect(() => {
    if (phase === 'ready') controls.current?.plate(plate ? volume : null, scale)
  }, [phase, plate, volume, scale])
  function orient(next = '立体') {
    controls.current?.reset(next)
    setView(next)
  }
  useEffect(() => {
    tint.current = color
    controls.current?.paint(color)
  }, [color])
  useEffect(() => {
    if (!id) return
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
      const scene = await mount(host.current, model, controller.signal, () => setPhase('error'))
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
      if (!controller.signal.aborted) {
        if (err.message === '模型面数需要 WebGL2') setReason('模型超过 4 万面，请使用支持 WebGL 2 的浏览器。')
        else if (err.name === 'TimeoutError') setReason('加载超时。请检查网络后重试。')
        else if (err.message === '预览未生成') setReason('请确认文件仍可读取，或重新上传。')
        setPhase('error')
      }
    })
    return () => {
      controller.abort()
      dispose()
      controls.current = null
    }
  }, [id, retry])
  return (
    <div className="pv-frame">
      <div
        ref={host}
        className="pv-host"
        onPointerDown={() => setView('')}
        aria-label="模型预览，拖动旋转，滚轮或双指缩放"
      />
      {phase === 'ready' ? (
        <>
          {volume && (
            <div className="pv-view">
              <SegmentedControl
                options={['立体', '正视', '侧视', '俯视']}
                value={view}
                onChange={orient}
                label="模型视角"
                className="pv-angles"
              />
              {controls.current?.hasVolume && (
                <button
                  type="button"
                  className="pv-plate"
                  aria-pressed={plate}
                  onClick={() => {
                    setPlate(!plate)
                    orient()
                  }}
                >
                  成型空间
                </button>
              )}
            </div>
          )}
          <span className="pv-help">{plate ? '单件比例 · ' + scale + '%' : '拖动旋转 · 缩放查看'}</span>
          <div className="pv-actions">
            <button
              type="button"
              aria-label="线框视图"
              aria-pressed={wire}
              title="线框视图"
              onClick={() => {
                controls.current?.wire(!wire)
                setWire(!wire)
              }}
            >
              <Triangle />
            </button>
            <button type="button" title="缩小" aria-label="缩小" onClick={() => controls.current?.zoom(1.2)}>
              <ZoomOut />
            </button>
            <button type="button" title="放大" aria-label="放大" onClick={() => controls.current?.zoom(0.8)}>
              <ZoomIn />
            </button>
            <button type="button" title="重置视角" aria-label="重置视角" onClick={() => orient()}>
              <Focus />
            </button>
          </div>
        </>
      ) : (
        <div className="pv-message" role="status">
          {phase === 'loading' ? (
            <>
              <LoaderCircle className="pv-spin" />
              载入几何模型…
            </>
          ) : (
            <>
              <Box />
              <strong>暂时无法显示三维预览</strong>
              {reason && <span>{reason}</span>}
              <span>
                {model?.dimensions?.map((n) => Number(n.toFixed(2))).join(' × ')}{' '}
                {model?.dimensions ? 'mm · ' : ''}
                {model?.triangles?.toLocaleString()} 面
              </span>
              <button type="button" className="btn sm" onClick={() => setRetry((n) => n + 1)}>
                重新加载
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
}
