import { useEffect, useRef, useState } from 'react'
import { Box, Focus, LoaderCircle, Triangle, ZoomIn, ZoomOut } from 'lucide-react'
import './preview-model.css'

export default function ModelViewer({ model, color = '#FF5428' }) {
  const host = useRef(null),
    controls = useRef(null)
  const [phase, setPhase] = useState('loading')
  const [wire, setWire] = useState(false)
  const [retry, setRetry] = useState(0)
  const id = model?.id
  const tint = useRef(color)
  useEffect(() => {
    tint.current = color
    controls.current?.paint(color)
  }, [color])
  useEffect(() => {
    if (!id) return
    setPhase('loading')
    setWire(false)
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
    start().catch(() => {
      if (!controller.signal.aborted) setPhase('error')
    })
    return () => {
      controller.abort()
      dispose()
      controls.current = null
    }
  }, [id, retry])
  return (
    <div className="pv-frame">
      <div ref={host} className="pv-host" aria-label="模型预览，拖动旋转，滚轮或双指缩放" />
      {phase === 'ready' ? (
        <>
          <span className="pv-help">拖动旋转 · 缩放查看</span>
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
            <button
              type="button"
              title="重置视角"
              aria-label="重置视角"
              onClick={() => controls.current?.reset()}
            >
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
