import LocalFilePreview from '../ui/LocalFilePreview'
import { formatFileSize } from '../model-size.mjs'
import { lazy, Suspense, useMemo, useRef, useState } from 'react'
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
import ActionIcon from '@lobehub/ui/es/ActionIcon/ActionIcon'
import { FileTypeIcon } from './AttachmentPromptBar'
import SearchBar from '@lobehub/ui/es/SearchBar/SearchBar'
import Upload from '@lobehub/ui/es/Upload/Upload'
import { validateFile as checkFile } from '../workshop/import.mjs'
import { uploadAttachment } from './picker.mjs'
import './Uploads.css'
const ModelViewer = lazy(() => import('../ModelViewer'))

export function validateFile(file) {
  try {
    checkFile(file)
    return ''
  } catch (error) {
    return error.message || '请选择 STL、OBJ 或 3MF'
  }
}

export const uploadModel = uploadAttachment

export function useUploads({
  api,
  volume,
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
  library,
  notify,
}) {
  const [staged, setItems] = useState([])
  const items = useMemo(
    () =>
      !library
        ? staged
        : staged.map((item) =>
            item.model && !library.has(item.model.id)
              ? {
                  ...item,
                  model: null,
                  selected: false,
                  status: 'removed',
                  error: '已从模型库移除，请重新添加源文件。',
                }
              : item,
          ),
    [staged, library],
  )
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
      const value = await uploadModel(api, file, controller.signal, notify)
      if (controller.signal.aborted) return null
      storeModel(value)
      return value
    } catch (err) {
      setError(
        controller.signal.aborted
          ? '已取消上传。可检查模型库，或重试。'
          : err.message || '上传失败，请重试。',
      )
      return null
    } finally {
      if (controller.signal.aborted) Promise.resolve(refresh()).catch(() => {})
      request.current = null
      setBusy('')
    }
  }
  async function run(id, pickOne = false) {
    if (request.current) return
    const pending = items.filter((item) => item.file && !item.model && (id == null || item.id === id))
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
          const value = await uploadModel(api, item.file, controller.signal, notify)
          controller.signal.throwIfAborted()
          // Drop successful file handles. The server deduplicates matching geometry files per user.
          const selected = pickOne && id === item.id && !items.some((i) => i.selected)
          update(item, { status: 'ready', model: value, file: null, selected })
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
    if (value && library && !library.has(value.id)) return notify('模型已移除，请重新选择文件。', 'error')
    if (value) attach(value)
    restore()
    setNotice(
      value
        ? '已选用 ' +
            value.name +
            '。' +
            (items.some((i) => i.model && i.model.id !== value.id) ? '其他已上传模型可在模型库中找到。' : '')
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
    volume,
    items,
    visible,
    measured: (id, file, dimensions) => {
      setItems((old) =>
        old.map((item) =>
          item.id === id && item.file === file && item.status === 'queued' ? { ...item, dimensions } : item,
        ),
      )
    },
    select: (id) => {
      if (request.current) return
      setItems((old) =>
        old.some((item) => item.id === id && item.model)
          ? old.map((item) => ({ ...item, selected: item.id === id }))
          : old,
      )
    },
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
  removed: '已移除',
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

function FileRow({ item, batch, duplicate, showModified, reused, togglePreview, opened }) {
  const { id, name, status, size, model, error, selected } = item
  const ready = status === 'ready'
  const label = duplicate ? name + ' · 文件 ' + id : name
  const geometry = geometryOf(model || item)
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
        <FileTypeIcon className="upl-format" name={name} size={36} />
        <span className="upl-meta">
          <strong title={label}>
            {duplicate && <span className="upl-duplicate">#{id}</span>}
            {name}
          </strong>
          {geometry && (
            <span className="upl-geometry">
              {!model && '本机 · '}
              {geometry}
            </span>
          )}
          <small className="upl-status">
            <span>
              {status === 'uploading' ? (
                <LoaderCircle className="upl-spin" aria-hidden="true" />
              ) : error ? (
                <TriangleAlert aria-hidden="true" />
              ) : null}
              {selected ? '已选中' : reused ? '复用 #' + reused : labels[status]}
            </span>
            {formatFileSize(size)}
          </small>
          {showModified &&
            !ready &&
            item.modified > 0 &&
            Number.isFinite(new Date(item.modified).getTime()) && (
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
        {(ready || status === 'queued') && (
          <Button
            variant="ghost"
            className="upl-inspect"
            aria-expanded={opened}
            aria-label={(ready ? '预览 ' : '本机预览 ') + label}
            disabled={!ready && batch.running}
            onClick={togglePreview}
          >
            <Eye />
            {ready ? '预览' : '本机预览'}
          </Button>
        )}
        <div className="upl-row-actions" role="group" aria-label={label + ' 的操作'}>
          {actions.map(({ key, label: title, ...props }) => (
            <ActionIcon key={key} title={title} size={{ size: 16, blockSize: 40 }} {...props} />
          ))}
        </div>
      </div>
    </div>
  )
}

export function Uploads({ batch, previous, clearPreview }) {
  const [previewId, setPreviewId] = useState(null)
  const previewTrigger = useRef(null)
  const previewItem = batch.items.find((i) => i.id === previewId)
  const preview = previewItem?.model
  const local = previewItem?.status === 'queued' && previewItem.file
  const [query, setQuery] = useState('')
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean)
  const counts = new Map()
  const modified = new Map()
  // Equal names/sizes never imply equal content. Only link server-confirmed IDs.
  const firstByModel = new Map()
  for (const item of batch.items) {
    counts.set(item.name, (counts.get(item.name) || 0) + 1)
    if (!modified.has(item.name)) modified.set(item.name, item.modified)
    else if (modified.get(item.name) !== item.modified) modified.set(item.name, null)
    if (item.model?.id && !firstByModel.has(item.model.id)) firstByModel.set(item.model.id, item.id)
  }
  const sameName = [...counts.values()].some((n) => n > 1)
  const selected = batch.items.find((i) => i.selected)?.id
  const select = batch.select
  const [confirm, setConfirm] = useState(null)
  const { items, running } = batch
  const canAdd = !running && !confirm && !preview && !local
  const [dragging, setDragging] = useState(false)
  function add(files) {
    if (!canAdd || !files?.length) return
    setQuery('')
    batch.stageFiles(files)
  }
  const saved = items.filter((i) => i.model)
  const shown = !terms.length
    ? items
    : items.filter((item) => {
        const text = [
          item.name,
          '#' + item.id,
          item.model?.name,
          item.model?.id,
          geometryOf(item.model || item),
          (item.model || item).dimensions?.join('x'),
          labels[item.status],
          item.error,
        ]
          .join(' ')
          .toLowerCase()
        return terms.every((term) =>
          /^#\d+$/.test(term) ? '#' + item.id === term : text.includes(term.replace(/[×*]/g, 'x')),
        )
      })
  // Filtering only changes visibility. Do not let a hidden selection replace the attachment.
  const picked = shown.find((i) => i.id === selected)?.model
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
        setDragging(false)
        batch.show(open)
      }}
    >
      <DialogPopup
        className="upl-panel"
        showCloseButton={!running}
        data-dropping={(dragging && canAdd) || undefined}
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes('Files')) return
          e.preventDefault()
          e.dataTransfer.dropEffect = canAdd ? 'copy' : 'none'
          setDragging(canAdd)
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false)
        }}
        onDrop={(e) => {
          if (!e.dataTransfer.types.includes('Files')) return
          e.preventDefault()
          setDragging(false)
          add(e.dataTransfer.files)
        }}
        onPaste={(e) => {
          if (!e.clipboardData.files?.length) return
          e.preventDefault()
          add(e.clipboardData.files)
        }}
      >
        <DialogHeader>
          <DialogTitle>{confirm ? '移除尚未入库的文件？' : '添加到模型库'}</DialogTitle>
          <DialogDescription>
            {confirm
              ? '将从本次列表移除 ' + (items.length - saved.length) + ' 个未入库文件。已入库的模型不会删除。'
              : saved.length === items.length
                ? '文件已入库。核对尺寸后选一件用于本次对话。'
                : sameName
                  ? '有同名文件，已按添加顺序编号。可先在本机预览，核对尺寸后再上传。'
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
                {/* Keep rejected files visible. Lobe Upload otherwise drops non-matching files silently. */}
                <Upload
                  multiple
                  disabled={running}
                  className="upl-picker"
                  aria-label="继续添加"
                  onFiles={add}
                >
                  <Plus size={16} aria-hidden="true" />
                  继续添加
                </Upload>
              </div>
              <Progress aria-label="已入库模型数" value={saved.length} max={Math.max(1, items.length)} />
              {(items.length > 3 || query) && (
                <SearchBar
                  aria-label="筛选本次添加的文件"
                  placeholder="搜索文件名、编号或尺寸"
                  value={query}
                  onInputChange={setQuery}
                  enableShortKey={false}
                  className="upl-search"
                />
              )}
              {terms.length > 0 && (
                <p className="upl-hint" role="status">
                  {shown.length ? '匹配 ' + shown.length + ' 个文件' : '没有匹配的文件'}
                  {pending.length > 0 ? '，批量上传包含未显示的待上传文件。' : ''}
                </p>
              )}
              <RadioGroup
                className="upl-list"
                aria-label="本次对话的模型"
                value={picked ? selected : null}
                onValueChange={select}
              >
                {shown.map((item) => (
                  <FileRow
                    key={item.id}
                    item={item}
                    batch={batch}
                    duplicate={counts.get(item.name) > 1}
                    showModified={modified.get(item.name) === null}
                    reused={
                      item.model && firstByModel.get(item.model.id) !== item.id
                        ? firstByModel.get(item.model.id)
                        : null
                    }
                    opened={previewId === item.id}
                    togglePreview={(event) => {
                      previewTrigger.current = event.currentTarget
                      clearPreview()
                      setPreviewId(previewId === item.id ? null : item.id)
                    }}
                  />
                ))}
              </RadioGroup>
              {local && (
                <LocalFilePreview
                  file={local}
                  trigger={previewTrigger}
                  uploadLabel={'仅上传 #' + previewId}
                  onMeasure={(dimensions) => batch.measured(previewId, local, dimensions)}
                  onUpload={() => {
                    setPreviewId(null)
                    batch.run(previewId, true)
                  }}
                  label={'#' + previewId + ' · ' + local.name}
                  volume={batch.volume}
                  onClose={() => setPreviewId(null)}
                />
              )}
              {preview && (
                <Dialog open onOpenChange={(open) => !open && setPreviewId(null)}>
                  <DialogPopup
                    className="upl-preview"
                    finalFocus={previewTrigger}
                    bottomStickOnMobile={false}
                  >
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
                        <ModelViewer model={preview} volume={batch.volume} />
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
                    : '可拖入或粘贴模型，每个文件最多 80 MiB。关闭后可继续。'}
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
                      {terms.length
                        ? '全部上传'
                        : pending.every((i) => i.status === 'failed')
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
