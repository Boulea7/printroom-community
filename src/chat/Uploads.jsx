import { lazy, Suspense, useRef, useState } from 'react'
import { Eye, LoaderCircle, Plus, RefreshCw, X, TriangleAlert } from 'lucide-react'
import { Button } from '../upstream/coss/ui/button'
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from '../upstream/coss/ui/dialog'
import { Progress } from '../upstream/coss/ui/progress'
import { Radio, RadioGroup } from '../upstream/coss/ui/radio-group'
import { FileTypeIcon, ActionIconGroup, UploadInput, matchesAccept, modelAccept } from './AttachmentPromptBar'
import './Uploads.css'
const ModelViewer = lazy(() => import('../ModelViewer'))

export function validateFile(file) {
  if (!matchesAccept(file, modelAccept)) return '请选择 STL、OBJ 或 3MF'
  if (file.size > 80 * 1024 * 1024) return '超过 80 MiB 上限'
  if (!file.size) return '空文件无法上传'
  return ''
}

export async function uploadModel(api, file, signal) {
  const problem = validateFile(file)
  if (problem) throw new Error(problem)
  const body = new FormData()
  body.append('file', file)
  const result = await api('/api/models', { method: 'POST', body, signal })
  if (!result?.model?.id) throw new Error('没有收到模型编号，请检查模型库。')
  return result.model
}

export function useUploads({
  api,
  refresh,
  request,
  model,
  file,
  setFile,
  setBusy,
  setError,
  setNotice,
  attach,
  storeModel,
  addModel,
  notify,
}) {
  const [items, setItems] = useState([])
  const [visible, show] = useState(false)
  const [running, setRunning] = useState(false)
  const counter = useRef(0)
  function restore(next = []) {
    setItems(next)
    show(false)
  }
  function stageFiles(list) {
    if (request.current) return notify('请等待当前操作完成，再添加模型。', 'error')
    const incoming = Array.from(list || [])
    if (!incoming.length) return setError('未能读取文件，请直接选择模型。')
    if (!file && !model && !items.length && incoming.length === 1 && !validateFile(incoming[0])) {
      attach(null)
      setFile(incoming[0])
      setNotice('')
      return
    }
    if (file) {
      incoming.unshift(file)
      setFile(null)
    }
    const added = incoming.map((value) => {
      const error = validateFile(value)
      return {
        id: String(++counter.current),
        name: value.name,
        size: value.size,
        modified: value.lastModified,
        file: error ? null : value,
        status: error ? 'invalid' : 'queued',
        error,
      }
    })
    setItems((old) => [...old, ...added])
    setError('')
    setNotice('')
    show(true)
  }
  async function previewFile() {
    if (!file || request.current || items.length) return null
    const controller = new AbortController()
    request.current = controller
    setError('')
    setBusy('upload')
    try {
      const value = await uploadModel(api, file, controller.signal)
      if (controller.signal.aborted) return null
      storeModel(value)
      return value
    } catch (err) {
      setError(
        controller.signal.aborted ? '已取消上传。可检查模型库，或重试。' : err.message || '上传失败，请重试。',
      )
      return null
    } finally {
      if (controller.signal.aborted) Promise.resolve(refresh()).catch(() => {})
      request.current = null
      setBusy('')
    }
  }
  async function run(id) {
    if (request.current) return
    const pending = items.filter((item) => item.file && (id == null || item.id === id))
    if (!pending.length) return
    const controller = new AbortController()
    request.current = controller
    setRunning(true)
    setBusy('upload')
    const update = (item, patch) =>
      setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, ...patch } : i)))
    try {
      for (const item of pending) {
        if (controller.signal.aborted) break
        update(item, { status: 'uploading', error: '' })
        try {
          const value = await uploadModel(api, item.file, controller.signal)
          addModel(value)
          // Drop successful file handles. The server deduplicates matching geometry files per user.
          update(item, { status: 'ready', model: value, file: null })
        } catch (error) {
          const aborted = controller.signal.aborted
          update(item, {
            status: aborted ? 'cancelled' : 'failed',
            error: aborted ? '已中断，可重试或检查模型库' : error.message || '请重试',
          })
        }
      }
    } finally {
      request.current = null
      setBusy('')
      setRunning(false)
      Promise.resolve(refresh()).catch(() => notify('模型列表刷新失败，请稍后重试。', 'error'))
    }
  }
  function finish(value) {
    if (request.current) return
    if (value) attach(value)
    restore()
    setNotice(
      value
        ? '已选用 ' + value.name + '。' + (items.length > 1 ? '其他已上传模型可在模型库中找到。' : '')
        : '已关闭列表，已入库的模型仍可使用。',
    )
  }
  function remove(id) {
    if (request.current) return
    const remaining = items.filter((i) => i.id !== id)
    setItems(remaining)
    if (!remaining.length) show(false)
  }
  return {
    items,
    visible,
    select: (id) => setItems((old) => old.map((item) => ({ ...item, selected: item.id === id }))),
    show,
    restore,
    running,
    run,
    finish,
    remove,
    previewFile,
    stageFiles,
    cancel: () => request.current?.abort(),
  }
}

const labels = {
  queued: '待上传',
  uploading: '上传中',
  ready: '已入库',
  invalid: '无法上传',
  failed: '上传失败',
  cancelled: '已暂停',
}
const modifiedAt = new Intl.DateTimeFormat('zh-CN', {
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
})
function geometryOf(model) {
  const values = model?.dimensions
  return values?.length === 3 && values.every((n) => Number.isFinite(n) && n >= 0)
    ? values.join(' × ') + ' mm'
    : ''
}

function FileRow({ item, batch, duplicate, reused, togglePreview, opened }) {
  const { id, name, status, size, model, error, selected } = item
  const ready = status === 'ready'
  const label = duplicate ? name + ' · 文件 ' + id : name
  const geometry = geometryOf(model)
  const Row = ready ? 'label' : 'div'
  const actions = []
  if (error && item.file)
    actions.push({
      key: 'retry',
      icon: RefreshCw,
      label: '重试上传',
      'aria-label': '重试 ' + label,
      disabled: batch.running,
      onClick: () => batch.run(id),
    })
  actions.push({
    key: 'remove',
    icon: X,
    label: '从列表移除',
    'aria-label': '从列表移除 ' + label,
    disabled: batch.running,
    onClick: () => batch.remove(id),
  })
  return (
    <div className="upl-row" data-state={status} data-selected={selected || undefined}>
      <Row className="upl-choice">
        {ready && (
          <Radio
            value={id}
            disabled={batch.running}
            aria-label={'选择 ' + label + (geometry ? ' · ' + geometry : '')}
          />
        )}
        <FileTypeIcon name={name} size={36} />
        <span className="upl-meta">
          <strong title={label}>
            {duplicate && <span className="upl-duplicate">#{id}</span>}
            {name}
          </strong>
          {geometry && <span className="upl-geometry">{geometry}</span>}
          <small className="upl-status">
            <span>
              {status === 'uploading' ? (
                <LoaderCircle className="upl-spin" aria-hidden="true" />
              ) : error ? (
                <TriangleAlert aria-hidden="true" />
              ) : null}
              {selected ? '已选中' : reused ? '复用 #' + reused : labels[status]}
            </span>
            {size < 1024
              ? size + ' B'
              : size < 1048576
                ? Math.ceil(size / 1024) + ' KiB'
                : (size / 1048576).toFixed(2) + ' MiB'}
          </small>
          {duplicate && !ready && item.modified > 0 && Number.isFinite(new Date(item.modified).getTime()) && (
            <small>修改于 {modifiedAt.format(item.modified)}</small>
          )}
          {error && <small className="upl-error">{error}</small>}
          {model && model.name !== name && <small>库中名称 {model.name}</small>}
          {duplicate && model && (
            <small>{reused ? '与 #' + reused + ' 相同' : '编号 ' + model.id.slice(0, 8)}</small>
          )}
        </span>
      </Row>
      <div className="upl-tools">
        {ready && (
          <Button
            variant="ghost"
            className="upl-inspect"
            aria-expanded={opened}
            aria-label={'预览 ' + label}
            onClick={togglePreview}
          >
            <Eye />
            预览
          </Button>
        )}
        <ActionIconGroup
          items={actions}
          size="middle"
          variant="borderless"
          role="group"
          aria-label={label + ' 的操作'}
        />
      </div>
    </div>
  )
}

export function Uploads({ batch, previous, clearPreview }) {
  const [previewId, setPreviewId] = useState(null)
  const preview = batch.items.find((i) => i.id === previewId)?.model
  const counts = new Map()
  // Equal names/sizes never imply equal content. Only link server-confirmed IDs.
  const firstByModel = new Map()
  for (const item of batch.items) {
    counts.set(item.name, (counts.get(item.name) || 0) + 1)
    if (item.model?.id && !firstByModel.has(item.model.id)) firstByModel.set(item.model.id, item.id)
  }
  const sameName = [...counts.values()].some((n) => n > 1)
  const selected = batch.items.find((i) => i.selected)?.id
  const select = batch.select
  const [confirm, setConfirm] = useState(null)
  const input = useRef(null)
  const { items, running } = batch
  const saved = items.filter((i) => i.model)
  const picked = saved.find((i) => i.id === selected)?.model
  const pending = items.filter((i) => i.file)
  const failed = items.filter((i) => i.error)
  const current = items.find((i) => i.status === 'uploading')
  function finish(value) {
    if (items.length > saved.length) setConfirm({ value })
    else batch.finish(value)
  }
  return (
    <Dialog
      open={batch.visible}
      onOpenChange={(open) => {
        if (running) return
        if (!open && confirm) {
          setConfirm(null)
          return
        }
        batch.show(open)
      }}
    >
      <DialogPopup className="upl-panel" showCloseButton={!running}>
        <DialogHeader>
          <DialogTitle>{confirm ? '移除尚未入库的文件？' : '添加到模型库'}</DialogTitle>
          <DialogDescription>
            {confirm
              ? '将从本次列表移除 ' + (items.length - saved.length) + ' 个未入库文件。已入库的模型不会删除。'
              : sameName
                ? '有同名文件，已按添加顺序编号。入库后请核对尺寸或预览，选一个用于本次对话。'
                : '模型将逐个上传到个人模型库。选一个用于本次对话，不会自动加入打印队列。'}
          </DialogDescription>
        </DialogHeader>
        {confirm ? (
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirm(null)}>
              返回列表
            </Button>
            <Button onClick={() => batch.finish(confirm.value)}>
              {confirm.value ? '移除并使用所选模型' : '确认移除'}
            </Button>
          </DialogFooter>
        ) : (
          <>
            <div className="upl-content">
              <div className="upl-total">
                <span role="status">
                  {current
                    ? '正在上传 ' + current.name
                    : '已入库 ' +
                      saved.length +
                      ' / ' +
                      items.length +
                      (failed.length ? ' · ' + failed.length + ' 个未完成' : '')}
                </span>
                <UploadInput
                  inputRef={input}
                  disabled={running}
                  className="upl-picker"
                  aria-label="继续选择文件"
                  onFiles={batch.stageFiles}
                />
                <Button size="sm" variant="ghost" disabled={running} onClick={() => input.current.click()}>
                  <Plus />
                  继续添加
                </Button>
              </div>
              <Progress aria-label="已入库模型数" value={saved.length} max={Math.max(1, items.length)} />
              <RadioGroup
                className="upl-list"
                aria-label="本次对话的模型"
                value={picked ? selected : null}
                onValueChange={select}
              >
                {items.map((item) => (
                  <FileRow
                    key={item.id}
                    item={item}
                    batch={batch}
                    duplicate={counts.get(item.name) > 1}
                    reused={
                      item.model && firstByModel.get(item.model.id) !== item.id
                        ? firstByModel.get(item.model.id)
                        : null
                    }
                    opened={previewId === item.id}
                    togglePreview={() => {
                      clearPreview()
                      setPreviewId(previewId === item.id ? null : item.id)
                    }}
                  />
                ))}
              </RadioGroup>
              {preview && (
                <Dialog open onOpenChange={(open) => !open && setPreviewId(null)}>
                  <DialogPopup className="upl-preview" bottomStickOnMobile={false}>
                    <DialogHeader>
                      <DialogTitle>
                        预览 #{previewId} · {preview.name}
                      </DialogTitle>
                      <DialogDescription>
                        {[
                          geometryOf(preview),
                          preview.triangles && preview.triangles.toLocaleString() + ' 面',
                          '编号 ' + preview.id.slice(0, 8),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </DialogDescription>
                    </DialogHeader>
                    <div className="upl-viewer">
                      <Suspense fallback={<span role="status">载入模型…</span>}>
                        <ModelViewer model={preview} />
                      </Suspense>
                    </div>
                    <DialogFooter>
                      <Button variant="outline" onClick={() => setPreviewId(null)}>
                        返回列表
                      </Button>
                      <Button
                        disabled={running || selected === previewId}
                        onClick={() => {
                          select(previewId)
                          setPreviewId(null)
                        }}
                      >
                        {selected === previewId ? '已选中' : '选择'} #{previewId}
                      </Button>
                    </DialogFooter>
                  </DialogPopup>
                </Dialog>
              )}
              <p className="upl-hint">
                {running
                  ? '取消后会保留已入库模型，剩余文件可稍后继续。'
                  : previous
                    ? '选用后将替换当前模型「' + previous.name + '」。'
                    : '每个文件最多 80 MiB。关闭窗口后可在当前对话中继续。'}
              </p>
            </div>
            <DialogFooter className="upl-actions">
              {running ? (
                <Button variant="outline" onClick={batch.cancel}>
                  取消上传
                </Button>
              ) : (
                <>
                  <Button variant="ghost" onClick={() => finish(null)}>
                    {saved.length === items.length ? '仅入库' : '清空列表'}
                  </Button>
                  {!!pending.length && (
                    <Button variant={saved.length ? 'outline' : 'default'} onClick={() => batch.run()}>
                      {pending.every((i) => i.status === 'failed')
                        ? '重试上传'
                        : saved.length || failed.length
                          ? '上传剩余'
                          : '上传'}{' '}
                      {pending.length} 个
                    </Button>
                  )}
                  {!!saved.length && (
                    <Button disabled={!picked} onClick={() => finish(picked)}>
                      使用所选模型{picked && sameName ? ' #' + selected : ''}
                    </Button>
                  )}
                </>
              )}
            </DialogFooter>
          </>
        )}
      </DialogPopup>
    </Dialog>
  )
}
