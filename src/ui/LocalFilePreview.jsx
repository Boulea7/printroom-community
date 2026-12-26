import { lazy, Suspense, useEffect, useEffectEvent, useId, useState } from 'react'
import { Monitor, TriangleAlert } from 'lucide-react'
import { Button } from '../upstream/coss/ui/button'
import { Dialog, DialogDescription, DialogHeader, DialogPopup, DialogTitle } from '../upstream/coss/ui/dialog'
import { formatFileSize } from '../model-size.mjs'
import { fitNote, previewInBrowser } from '../local-preview.mjs'
import './LocalFilePreview.css'

const ModelViewer = lazy(() => import('../ModelViewer'))

export default function LocalFilePreview({
  file,
  volume,
  label,
  onClose,
  onUpload,
  onMeasure,
  trigger,
  uploadLabel = '上传到模型库',
}) {
  const id = useId()
  const measured = useEffectEvent((dimensions) => onMeasure?.(dimensions))
  const [view, setView] = useState(null)
  useEffect(
    () =>
      previewInBrowser(file, (result) => {
        const { dimensions, triangles, bytes, error } = result
        const model = bytes && {
          id: 'browser:' + id,
          name: file.name,
          dimensions,
          triangles,
          readWorkshopBytes: () => bytes,
        }
        setView({ file, model, dimensions, triangles, error })
        if (dimensions) measured(dimensions)
      }),
    [file, id],
  )
  const current = view?.file === file ? view : null
  const { dimensions, triangles, model, error } = current || {}
  const mayUpload = Boolean(onUpload && dimensions)
  const warning = dimensions && fitNote(dimensions, volume)
  const project = /\.3mf$/i.test(file.name)
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogPopup
        className="pf-preview"
        finalFocus={trigger}
        bottomStickOnMobile={false}
        onPaste={(e) => e.stopPropagation()}
        onDrop={(e) => {
          e.preventDefault()
          e.stopPropagation()
        }}
        onDragOver={(e) => {
          e.preventDefault()
          e.stopPropagation()
        }}
      >
        <DialogHeader>
          <DialogTitle>{label || file.name}</DialogTitle>
          <DialogDescription className="pf-byline">
            <Monitor size={15} aria-hidden="true" />
            本机预览，不上传文件
            <span>
              ·{' '}
              {file.size > 32 * 1024 * 1024
                ? file.size.toLocaleString('zh-CN') + ' B'
                : formatFileSize(file.size)}
            </span>
          </DialogDescription>
        </DialogHeader>
        <div className="pf-content" data-mesh={model ? '' : undefined}>
          {!current ? (
            <div role="status" className="pf-state">
              正在本机读取模型…
            </div>
          ) : error ? (
            <div role="alert" className="pf-state">
              <TriangleAlert size={23} />
              {error}
            </div>
          ) : (
            <>
              {model ? (
                <div className="pf-canvas">
                  <Suspense fallback={<span role="status">载入三维视图…</span>}>
                    <ModelViewer model={model} volume={volume} />
                  </Suspense>
                </div>
              ) : (
                <div className="pf-state">超过 24 万面，本机仅显示尺寸和面数。</div>
              )}
              <div className="pf-details">
                <div className="pf-measure" role="status">
                  <strong>{dimensions.join(' × ')} mm</strong>
                  <span>{triangles.toLocaleString('zh-CN')} 面</span>
                </div>
                {warning && (
                  <p className="pf-warning">
                    <TriangleAlert size={16} />
                    {warning}
                  </p>
                )}
                <p>
                  {project
                    ? '显示整个工程的几何外廓，可能包含多盘。请到切片软件核对分盘、颜色和配置。'
                    : '按毫米读取，尺寸顺序为 X、Y、Z。打印前请在切片软件里复核。'}
                </p>
                {mayUpload && <p>上传后，机主可以查看完整原件。</p>}
              </div>
            </>
          )}
        </div>
        <div className="pf-buttons">
          {mayUpload && (
            <Button variant="outline" onClick={onUpload}>
              {uploadLabel}
            </Button>
          )}
          <Button onClick={onClose}>{!current ? '停止预览' : '返回'}</Button>
        </div>
      </DialogPopup>
    </Dialog>
  )
}
