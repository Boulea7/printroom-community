import LocalFilePreview from './LocalFilePreview'
import { formatFileSize as bytes } from '../model-size.mjs'
// SearchList and RecordsTable (Tag, sort controller) adapted from Beautiful UI.
// See src/upstream/beautiful/raw/components/primitives and LICENSE.beautiful-ui.
// ChatGPT Library interaction reference: select a file, preview, then start a new chat.
// Arc UI FileDropzone handles picking and drag feedback. Keep raw selections intact
// until our API has deduplicated the bytes, including same-name, same-size files.
import {
  memo,
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import {
  ArrowUp,
  Eye,
  ChevronLeft,
  LayoutGrid,
  Shapes,
  List,
  LockKeyhole,
  ChevronRight,
  Download,
  MessagesSquare,
  Printer,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import EntityCard from '@lobehub/ui/es/EntityCard/index'
import { localModels } from '../workshop/catalog.mjs'
import { replaceModel } from '../submit-draft.mjs'
import { Empty, EmptyHeader, EmptyDescription } from '../upstream/coss/ui/empty'
import { EmptyState } from '../upstream/affect/empty-state'
import { FileDropzone } from '../upstream/arc/file-dropzone'
import { SegmentedControl } from './SegmentedControl'
import { ValuePill } from '../upstream/beautiful/raw/components/atoms/ValuePill'
import GlideMenu from '../upstream/beautiful/raw/components/primitives/GlideMenu'
import LoadingState from '../upstream/beautiful/raw/components/primitives/LoadingState'
import {
  AlertDialog,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from '../upstream/coss/ui/alert-dialog'
import { Button } from '../upstream/coss/ui/button'
import { Input } from '../upstream/coss/ui/input'
import ActionIcon from '@lobehub/ui/es/ActionIcon/ActionIcon'
import LobeButton from '@lobehub/ui/es/Button/Button'
import FileTypeIcon from '@lobehub/ui/es/FileTypeIcon/FileTypeIcon'
import Grid from '@lobehub/ui/es/Grid/Grid'
import Tag from '@lobehub/ui/es/Tag/Tag'
import PreviewHeader from '@lobehub/ui/es/mobile/ChatHeader/ChatHeader'
import { ScrollArea as LobeScrollArea } from '@lobehub/ui/es/ScrollArea/ScrollArea'
import { Kbd } from '../upstream/coss/ui/kbd'
import { Progress } from '../upstream/coss/ui/progress'
import { ToggleGroup, ToggleGroupItem } from '../upstream/coss/ui/toggle-group'
import ModelViewer from '../ModelViewer'
import { libraryMatches } from '../room-search.mjs'
import { ModelSourceDetails } from '../workshop/SourceDetails'
import './ModelLibrary.css'

const time = new Intl.DateTimeFormat('zh-CN', {
  dateStyle: 'medium',
  timeStyle: 'short',
})
const formats = '.stl,.obj,.3mf'
const maxBytes = 80 * 1024 * 1024
const names = new Intl.Collator('zh-CN', { numeric: true })
const colors = {
  stl: 'oklch(0.58 0.13 245)',
  obj: 'oklch(0.56 0.12 162)',
  '3mf': 'oklch(0.56 0.17 293)',
}
const columns = { name: '名称', size: '大小', createdAt: '导入时间' }
const filters = ['全部', '未引用', '已引用']

// Lobe UI src/hooks/useIsXs.ts · align the query with the workspace's single-column breakpoint.
const compactQuery = '(max-width: 980px)'
const canMatchMedia = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function'
const subscribe = (onChange) => {
  if (!canMatchMedia()) return () => {}
  const query = window.matchMedia(compactQuery)
  query.addEventListener?.('change', onChange)
  return () => query.removeEventListener?.('change', onChange)
}
const getSnapshot = () => canMatchMedia() && window.matchMedia(compactQuery).matches
const getServerSnapshot = () => false

// Use native page scrolling on small screens, preserving keyboard traversal across both layouts.
function ScrollArea({ children, viewportProps, compact }) {
  return compact ? (
    <div className="ml-list" role="group" {...viewportProps}>
      {children}
    </div>
  ) : (
    <LobeScrollArea
      disableContentFit
      scrollFade
      className="ml-list"
      viewportProps={{ ...viewportProps, className: 'ml-viewport' }}
      scrollbarProps={{ className: 'ml-scrollbar' }}
      thumbProps={{ className: 'ml-thumb' }}
    >
      {children}
    </LobeScrollArea>
  )
}

const SearchBar = memo(function SearchBar({ value, onInputChange, onSearch, onStep, inputReference }) {
  const [showTag, setShowTag] = useState(true)
  useEffect(() => {
    function handleShortcut(e) {
      if (
        e.key !== '/' ||
        e.isComposing ||
        e.repeat ||
        e.altKey ||
        e.metaKey ||
        e.ctrlKey ||
        e.defaultPrevented ||
        inputReference.current?.closest('[hidden]') ||
        e.target?.closest?.('input, textarea, select, [contenteditable], [role="textbox"]') ||
        document.querySelector('dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"]')
      )
        return
      e.preventDefault()
      inputReference.current?.focus()
    }
    document.addEventListener('keydown', handleShortcut)
    return () => document.removeEventListener('keydown', handleShortcut)
  }, [inputReference])
  const handlePressEnter = (e) => {
    if (e.nativeEvent.isComposing) return
    if (e.key === 'Enter') onSearch(value)
    if (e.key === 'Escape') {
      if (value) onInputChange('')
      else inputReference.current?.blur()
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      onStep(e.key === 'ArrowDown' ? 0 : -1)
    }
  }
  return (
    <div className="ml-search">
      <Search aria-hidden="true" className="size-4 text-ink-3" />
      <Input
        unstyled
        ref={inputReference}
        type="search"
        maxLength={120}
        className="min-w-0 flex-1"
        value={value}
        onChange={(event) => onInputChange(event.target.value)}
        placeholder="搜索文件名、尺寸、格式或编号"
        aria-label="搜索文件名、尺寸、格式或编号"
        aria-keyshortcuts="/"
        onBlur={() => setShowTag(true)}
        onFocus={() => setShowTag(false)}
        onKeyDown={handlePressEnter}
      />
      {showTag && !value && <Kbd aria-hidden="true">/</Kbd>}
      {value && (
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="清空搜索"
          onClick={() => {
            onInputChange('')
            inputReference.current?.focus()
          }}
        >
          <X />
        </Button>
      )}
    </div>
  )
})

// Lobe UI src/List/ListRow.tsx
const ListRow = memo(function ListRow({ item, active, grid, onSelect }) {
  const { id, name, size, format, referenced, dimensions } = item
  const leading = (
    <FileTypeIcon
      aria-hidden="true"
      className="ml-file"
      color={colors[format]}
      filetype={format}
      size={grid ? 52 : 40}
    />
  )
  const labelNode = (
    <span className="ml-label" title={name}>
      {name}
    </span>
  )
  const extraNode = !grid && (
    <span className="ml-extra" aria-hidden="true">
      <ChevronRight className="size-4" />
    </span>
  )
  const reference = referenced ? '已引用' : '未引用'
  const description = (
    <span className="ml-detail">
      {bytes(size)} · {reference} · <span className="whitespace-nowrap">#{id.slice(0, 8)}</span>
    </span>
  )
  const handleClick = () => onSelect(id)
  return (
    <li>
      <Button
        data-menu-row
        data-model-id={id}
        data-active={active || undefined}
        variant="ghost"
        className="ml-row"
        aria-pressed={active}
        aria-label={[
          name,
          dimensions.join(' 乘 ') + ' 毫米',
          bytes(size),
          reference,
          '预览模型，编号 ' + id.slice(0, 8),
        ].join('，')}
        onClick={handleClick}
      >
        <span className="ml-marker" aria-hidden="true">
          {leading}
        </span>
        <span className="ml-body">
          <span className="ml-head">
            {labelNode}
            <span className="ml-dims" data-wide={dimensions.join(' × ').length > 16 || undefined}>
              {dimensions.join(' × ')} mm
            </span>
          </span>
          {description}
        </span>
        {extraNode}
      </Button>
    </li>
  )
})

function searchModels(items, query, sort) {
  const rows = libraryMatches(items, query)
  return rows.sort((a, b) => {
    const value =
      sort.key === 'name'
        ? names.compare(a.name, b.name)
        : sort.key === 'createdAt'
          ? a.createdAt.localeCompare(b.createdAt)
          : a.size - b.size
    return value * sort.dir
  })
}

function SearchList({ items, selected, onSelect, query, setQuery, filter, setFilter, compact }) {
  const input = useRef(null)
  const viewport = useRef(null)
  const [layout, setLayout] = useState('list')
  const [sort, setSort] = useState({ key: 'createdAt', dir: -1 })
  const toggleSort = (key) =>
    setSort((current) =>
      current.key === key ? { key, dir: -current.dir } : { key, dir: key === 'name' ? 1 : -1 },
    )
  const results = useMemo(() => searchModels(items, query, sort), [items, query, sort])
  const rows = results.map((item) => (
    <ListRow
      key={item.id}
      item={item}
      active={selected === item.id}
      grid={layout === 'grid'}
      onSelect={onSelect}
    />
  ))
  const buttons = () => Array.from(viewport.current?.querySelectorAll('[data-menu-row]') ?? [])
  function step(event) {
    const { key, target } = event
    if (key === 'Escape') {
      input.current?.focus()
      return
    }
    if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(key)) return
    const nodes = buttons()
    const index = nodes.indexOf(target)
    if (index < 0) return
    const columns =
      layout === 'grid'
        ? getComputedStyle(target.closest('.ml-grid')).gridTemplateColumns.split(' ').length
        : 1
    const next = {
      Home: 0,
      End: nodes.length - 1,
      ArrowUp: index - columns,
      ArrowDown: index + columns,
      ArrowLeft: index - 1,
      ArrowRight: index + 1,
    }[key]
    event.preventDefault()
    if (next < 0) input.current?.focus()
    else nodes[Math.min(next, nodes.length - 1)]?.focus()
  }
  useLayoutEffect(() => {
    const node = viewport.current
    if (!node || compact) return
    const active = node.querySelector('[data-active]')
    if (!active) {
      node.scrollTop = 0
      return
    }
    const bounds = node.getBoundingClientRect(),
      item = active.getBoundingClientRect()
    if (item.top < bounds.top || item.bottom > bounds.bottom) node.scrollTop += item.top - bounds.top - 8
  }, [layout, sort, query, filter, selected, compact])
  return (
    <section className="ml-library" aria-label="我的文件">
      <SearchBar
        inputReference={input}
        value={query}
        onInputChange={setQuery}
        onSearch={() => {
          if (results.length) onSelect(results[0].id)
        }}
        onStep={(index) => buttons().at(index)?.focus()}
      />
      <div className="ml-filter">
        <SegmentedControl
          label="按任务引用筛选"
          options={filters}
          value={filter}
          onChange={setFilter}
          className="w-full"
        />
        <ToggleGroup
          value={[layout]}
          onValueChange={([next]) => {
            if (next) setLayout(next)
          }}
          aria-label="文件视图"
        >
          <ToggleGroupItem value="list" aria-label="列表视图" title="列表视图">
            <List />
          </ToggleGroupItem>
          <ToggleGroupItem value="grid" aria-label="网格视图" title="网格视图">
            <LayoutGrid />
          </ToggleGroupItem>
        </ToggleGroup>
      </div>
      <div className="ml-sort" role="group" aria-label="排序">
        {Object.entries(columns).map(([key, label]) => (
          <Button
            key={key}
            variant="ghost"
            size="xs"
            aria-pressed={key === sort.key}
            aria-label={
              key === sort.key
                ? label + (sort.dir === 1 ? '，当前升序' : '，当前降序')
                : '按' + label + '排序'
            }
            onClick={() => toggleSort(key)}
          >
            {label}
            {key === sort.key && (
              <ArrowUp
                className="size-3 transition-transform"
                style={{
                  transform: sort.dir === -1 ? 'rotate(180deg)' : undefined,
                }}
              />
            )}
          </Button>
        ))}
        <span className="ml-count" role="status">
          {results.length} 份
        </span>
      </div>
      {!results.length ? (
        <EmptyState
          bare
          role="status"
          icon={<Search />}
          title="没有符合条件的模型"
          text="调整搜索词或筛选条件"
          action={
            <Button
              variant="outline"
              onClick={() => {
                setQuery('')
                setFilter('全部')
              }}
            >
              重置筛选
            </Button>
          }
        />
      ) : (
        <ScrollArea
          compact={compact}
          viewportProps={{
            ref: viewport,
            onKeyDown: step,
            'aria-label': '模型文件列表',
          }}
        >
          {layout === 'grid' ? (
            <Grid as="ul" gap={8} rows={2} maxItemWidth={136} className="ml-grid">
              {rows}
            </Grid>
          ) : compact ? (
            <ul className="ml-rows">{rows}</ul>
          ) : (
            <GlideMenu className="flex flex-col gap-px" highlightClassName="inset-x-0 rounded-xl bg-hover">
              <ul>{rows}</ul>
            </GlideMenu>
          )}
        </ScrollArea>
      )}
    </section>
  )
}

function Usage({ usage }) {
  return (
    <div className="ml-usage">
      <span>
        {usage.entries} / {usage.maxEntries} 份
      </span>
      <Progress className="min-w-8 flex-1" aria-label="模型库容量" max={usage.maxBytes} value={usage.bytes} />
      <span>
        {bytes(usage.bytes)} / {bytes(usage.maxBytes)}
      </span>
    </div>
  )
}

function DeletePrompt({ model, onClose, onRemove, pending, error }) {
  return (
    <AlertDialog
      open={!!model}
      onOpenChange={(open) => {
        if (!open && !pending) onClose()
      }}
    >
      <AlertDialogPopup className="overflow-y-auto">
        <AlertDialogHeader>
          <AlertDialogTitle>删除这个模型？</AlertDialogTitle>
          <AlertDialogDescription className="break-all">
            {model && (
              <>
                <strong>{model.name}</strong> · #{model.id.slice(0, 8)} · {model.dimensions.join(' × ')} mm ·{' '}
                {bytes(model.size)}
                <br />
              </>
            )}
            原件和对话中的文件链接将失效。此操作无法撤销，请先下载留存。
          </AlertDialogDescription>
          {error && (
            <p role="alert" className="text-destructive-foreground">
              {error}
            </p>
          )}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <Button variant="outline" disabled={pending} onClick={onClose}>
            取消
          </Button>
          <Button
            variant="destructive"
            loading={pending}
            disabled={!!error || !model}
            onClick={() => onRemove(model)}
          >
            确认删除
          </Button>
        </AlertDialogFooter>
      </AlertDialogPopup>
    </AlertDialog>
  )
}

// Arc FileDropzone arms a document-level paste listener on hover or focus.
// Register before its passive effect, after the target editor has handled paste.
// Only explicit focus uploads immediately. Hover alone requires confirmation.
function handleModelPaste(event, zone, hovered, blocked, upload, confirm) {
  if (!zone || !event.clipboardData?.files?.length) return
  const active = document.activeElement
  const focused = zone.contains(active)
  if (!focused && !hovered) return
  event.stopImmediatePropagation()
  const editor =
    'input:not([type=file]), textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="searchbox"]'
  if (
    blocked ||
    event.defaultPrevented ||
    active?.closest?.(editor) ||
    event.target?.closest?.(editor) ||
    document.querySelector('dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"]')
  )
    return
  const files = Array.from(event.clipboardData.files)
  event.preventDefault()
  if (focused) upload(files)
  else confirm(files)
}

function PastePrompt({ files, onCancel, onConfirm }) {
  return (
    <AlertDialog
      open={!!files}
      onOpenChange={(open) => {
        if (!open) onCancel()
      }}
    >
      <AlertDialogPopup className="overflow-y-auto">
        <AlertDialogHeader>
          <AlertDialogTitle>导入剪贴板中的 {files?.length} 个文件？</AlertDialogTitle>
          <AlertDialogDescription>尚未上传。确认后，只有你和管理员能查看原件。</AlertDialogDescription>
          <ul className="max-h-48 overflow-auto text-sm">
            {files?.map((file, index) => (
              <li className="break-all" key={index}>
                {file.name} · {bytes(file.size)}
              </li>
            ))}
          </ul>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <Button variant="outline" onClick={onCancel}>
            取消
          </Button>
          <Button disabled={!files} onClick={onConfirm}>
            确认导入
          </Button>
        </AlertDialogFooter>
      </AlertDialogPopup>
    </AlertDialog>
  )
}

function queueFile(file) {
  const problem = !/\.(stl|obj|3mf)$/i.test(file.name)
    ? '仅支持 STL、OBJ 或纯几何 3MF'
    : !file.size
      ? '文件为空'
      : file.size > maxBytes
        ? '超过 80 MiB，请先简化模型'
        : ''
  return {
    key: crypto.randomUUID(),
    name: file.name,
    file: problem ? null : file,
    problem,
    status: problem ? 'failed' : 'waiting',
  }
}

// One file per request. A failed parse must not discard later entries.
async function importFiles(api, tasks, existing, signal, report) {
  const known = new Set(existing.map((m) => m.id))
  const imported = []
  for (const task of tasks) {
    if (signal.aborted) break
    if (!task.file) continue
    report(task.key, { status: 'sending' })
    const body = new FormData()
    body.append('file', task.file)
    try {
      const { model } = await api('/api/models', {
        method: 'POST',
        body,
        signal,
      })
      if (signal.aborted) break
      report(task.key, {
        status: known.has(model.id) ? 'duplicate' : 'done',
        modelId: model.id,
        dimensions: model.dimensions,
        file: null,
      })
      known.add(model.id)
      imported.push(model.id)
    } catch (error) {
      if (signal.aborted) break
      report(task.key, {
        status: 'failed',
        problem: error.message || '上传未完成',
      })
      if (error.status === 401) break
    }
  }
  return imported
}

const labels = {
  waiting: '等待导入',
  sending: '正在导入',
  done: '已导入',
  duplicate: '已在库中',
  failed: '未导入',
}
function ImportReport({ entries, busy, retry, dismiss, preview }) {
  if (!entries.length) return null
  const active = busy === 'upload'
  const failed = entries.filter((e) => e.status === 'failed')
  const completed = entries.filter((e) => e.status === 'done' || e.status === 'duplicate').length
  const finished = failed.length + completed
  return (
    <section className="ml-report" aria-label="导入记录">
      <div className="ml-summary">
        <span role="status">
          {active ? '正在导入' : '导入记录'} · {completed} / {entries.length} 已入库
          {failed.length ? ' · ' + failed.length + ' 未导入' : ''}
        </span>
        {!active && (
          <Button
            variant="ghost"
            size="icon"
            aria-label="清除导入记录"
            title="清除导入记录"
            onClick={dismiss}
          >
            <X />
          </Button>
        )}
      </div>
      {active && (
        <>
          <Progress value={finished} max={entries.length} aria-label="导入进度" />
          <p className="ml-detail">请留在此页，离开将中断后续导入。</p>
        </>
      )}
      <ul>
        {entries.map((e) => (
          <li key={e.key}>
            <div className="min-w-0">
              <p className="truncate" title={e.name}>
                {e.name}
              </p>
              {e.modelId && (
                <p className="ml-detail">
                  #{e.modelId.slice(0, 8)}
                  {e.dimensions && ' · ' + e.dimensions.join(' × ') + ' mm'}
                </p>
              )}
              {e.problem && <p className="ml-error">{e.problem}</p>}
            </div>
            <ValuePill tone={e.status === 'failed' ? 'red' : e.status === 'done' ? 'green' : 'neutral'}>
              {labels[e.status]}
            </ValuePill>
            {e.status === 'failed' && e.file && (
              <Button
                size="sm"
                variant="outline"
                disabled={!!busy}
                aria-label={'重试 ' + e.name}
                onClick={() => retry(e)}
              >
                重试
              </Button>
            )}
            {e.modelId && !active && (
              <Button
                size="sm"
                variant="ghost"
                aria-label={'预览 ' + e.name + '，编号 ' + e.modelId.slice(0, 8)}
                onClick={() => preview(e.modelId)}
              >
                预览
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

export default function ModelLibrary({ data, notify, api, refresh, navigate, initial, setInitial }) {
  const compact = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
  const [id, select] = useState(null)
  const returnPosition = useRef(null)
  const restoreFocus = useRef(null)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('全部')
  const [entries, setEntries] = useState([])
  const [dragging, setDragging] = useState(false)
  const [pickerKey, setPickerKey] = useState(0)
  const [pasted, setPasted] = useState(null)
  const localInput = useRef(null)
  const previewTrigger = useRef(null)
  const [localFile, setLocalFile] = useState(null)
  const dropTarget = useRef(null)
  const hoveredZone = useRef(null)
  const flight = useRef(null)
  const library = useRef(null)
  useEffect(() => () => flight.current?.abort(), [])
  const [busy, setBusy] = useState('')
  const [asking, setAsking] = useState(null)
  const [error, setError] = useState('')
  const input = useRef(),
    preview = useRef()
  const { models = [], modelUsage: usage } = data
  const visible = useMemo(
    () => models.filter((m) => filter === '全部' || (filter === '未引用' ? !m.referenced : m.referenced)),
    [models, filter],
  )
  const model = visible.find((m) => m.id === id)
  const onSelect = useCallback((next) => {
    if (getSnapshot()) returnPosition.current = window.scrollY
    select(next)
  }, [])
  function closePreview() {
    restoreFocus.current = id
    select(null)
  }
  useLayoutEffect(() => {
    if (compact && model) {
      preview.current?.querySelector('.ml-preview-header button')?.focus({ preventScroll: true })
      window.scrollTo({ top: 0, behavior: 'instant' })
    } else if (!model && restoreFocus.current) {
      const index = restoreFocus.current
      restoreFocus.current = null
      const target = Array.from(library.current?.querySelectorAll('[data-menu-row]') ?? []).find(
        (node) => node.dataset.modelId === index,
      )
      if (compact && returnPosition.current != null)
        window.scrollTo({ top: returnPosition.current, behavior: 'instant' })
      target?.focus({ preventScroll: true })
      if (target && compact) {
        const { top, bottom } = target.getBoundingClientRect()
        if (top < 58 || bottom > window.innerHeight)
          target.scrollIntoView({ block: 'center', behavior: 'instant' })
      }
      returnPosition.current = null
    }
  }, [compact, model?.id])
  function workshop(workshopModelId) {
    const { settings, draft } = replaceModel(initial, null)
    setInitial({
      ...initial,
      workshopModelId,
      workshopDraft: initial?.libraryDraft ? { settings, draft } : undefined,
    })
    navigate('workshop')
  }
  function ask(m) {
    setInitial({
      ...replaceModel(initial, m),
      chatDraft: {
        provider: 'default',
        text: m ? '这个模型适合什么材料？需要哪些打印参数？' : '做一个 40×18×2 mm 的标签，孔径 4 mm',
      },
    })
    navigate('chat')
  }

  function showModel(modelId, scroll = true) {
    setQuery('')
    setFilter('全部')
    if (scroll) onSelect(modelId)
    else select(getSnapshot() ? null : modelId)
  }

  // The shell may still be fetching the library when a palette result opens.
  // Do not substitute the first hit (or a different file with the same name).
  const requestedId = initial?.libraryModelId
  useEffect(() => {
    if (!requestedId || (!usage && !models.length)) return
    if (models.some((item) => item.id === requestedId)) {
      setQuery('')
      setFilter('全部')
      onSelect(requestedId)
    } else {
      select(null)
      notify('找不到该模型，可能已移除。请刷新模型库。', 'error')
    }
    setInitial((prev) =>
      prev.libraryModelId === requestedId ? { ...prev, libraryModelId: undefined } : prev,
    )
  }, [requestedId, models, usage, setInitial, notify, onSelect])

  async function upload(files, retry) {
    if (!files?.length) return
    if (busy || asking || flight.current) return notify('请等当前操作完成后再添加文件。', 'error')
    const tasks = retry ? [{ ...retry, problem: '', status: 'waiting' }] : Array.from(files, queueFile)
    const run = new AbortController()
    flight.current = run
    setBusy('upload')
    setPickerKey((v) => v + 1)
    setEntries((old) =>
      retry
        ? old.map((e) => (e.key === retry.key ? tasks[0] : e))
        : [...tasks, ...old.filter((e) => e.status === 'failed')],
    )
    const report = (key, patch) =>
      setEntries((old) => old.map((e) => (e.key === key ? { ...e, ...patch } : e)))
    try {
      const ids = await importFiles(api, tasks, models, run.signal, report)
      if (run.signal.aborted || !ids.length) return
      try {
        await refresh()
      } catch {
        if (!run.signal.aborted) notify('文件已入库，列表同步失败。请刷新。', 'error')
        return
      }
      if (run.signal.aborted) return
      showModel(ids[0], tasks.length === 1)
      if (tasks.length === 1) {
        const duplicate = models.some((m) => m.id === ids[0])
        notify(duplicate ? '文件已在库中，未重复占用容量' : '已加入模型库')
        if (!retry) setEntries((old) => old.filter((e) => e.status === 'failed'))
      }
    } finally {
      flight.current = null
      if (!run.signal.aborted) setBusy('')
    }
  }
  async function remove(m) {
    if (busy) return
    setBusy('delete')
    try {
      const result = await api('/api/models/' + m.id, {
        method: 'DELETE',
        body: { confirmId: m.id },
      })
      select(null)
      setInitial((prev) =>
        prev?.model?.id === m.id ? { ...replaceModel(prev, null), libraryDraft: prev.libraryDraft } : prev,
      )
      setEntries((old) => old.filter((e) => e.modelId !== m.id))
      setAsking(null)
      notify(result.cleanupPending ? '已移出模型库，原文件待服务器清理' : '已删除模型')
    } catch (e) {
      setError(e.message)
    } finally {
      await refresh().catch(() => {})
      setBusy('')
    }
  }
  const onPaste = useEffectEvent((event) => {
    const zone = dropTarget.current
    handleModelPaste(
      event,
      zone,
      hoveredZone.current === zone,
      !!(asking || busy || pasted || localFile),
      upload,
      setPasted,
    )
  })
  useLayoutEffect(() => {
    const handler = (event) => onPaste(event)
    document.addEventListener('paste', handler)
    return () => document.removeEventListener('paste', handler)
  }, [])
  const dropzone =
    busy === 'upload' ? (
      <LoadingState label="正在检查模型" variant="Orbit" />
    ) : (
      <div className="ml-file-entry">
        <div
          className="ml-drop arc-theme"
          ref={dropTarget}
          onPointerEnter={(event) => {
            hoveredZone.current = event.currentTarget
          }}
          onPointerLeave={() => {
            hoveredZone.current = null
          }}
          inert={!!busy}
          onChangeCapture={(event) => {
            if (event.target.type !== 'file') return
            event.stopPropagation()
            upload(event.target.files)
            event.target.value = ''
          }}
        >
          <FileDropzone
            key={pickerKey}
            accept={formats}
            multiple
            maxFiles={usage?.maxEntries || 200}
            label="拖入模型或点击选择"
            description="直接上传到个人模型库，支持多选"
            note="STL、OBJ、纯几何 3MF · 每份最多 80 MiB"
            dropLabel="松开以导入"
          />
        </div>
        <Input
          type="file"
          aria-label="选择本机预览文件"
          nativeInput
          ref={localInput}
          className="hidden"
          accept={formats}
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (file && !busy) setLocalFile(file)
          }}
        />
        <Button
          ref={previewTrigger}
          variant="ghost"
          disabled={!!busy}
          onClick={() => localInput.current?.click()}
        >
          <Eye aria-hidden="true" /> 本机预览
        </Button>
      </div>
    )
  return (
    <section
      className="ml-page bui-theme"
      data-preview={compact && model ? '' : undefined}
      data-dragging={dragging || undefined}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return
        event.preventDefault()
        event.dataTransfer.dropEffect = busy ? 'none' : 'copy'
        setDragging(!busy)
      }}
      onDragLeave={(event) => {
        if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget))
          setDragging(false)
      }}
      onDropCapture={(event) => {
        event.preventDefault()
        event.stopPropagation()
        setDragging(false)
        if (!pasted && !asking && !localFile) upload(event.dataTransfer.files)
      }}
    >
      <header className="ml-intro" hidden={compact && !!model}>
        <div>
          <h1>模型库</h1>
          <p className="ml-private">
            <LockKeyhole size={14} />
            仅你和机主可查看原件。加入队列后，文件仍然保密。
          </p>
        </div>
        <div className="ml-actions">
          <Input
            type="file"
            nativeInput
            multiple
            ref={input}
            className="hidden"
            accept={formats}
            onChange={(event) => {
              upload(event.target.files)
              event.target.value = ''
            }}
          />
          <ActionIcon
            icon={RefreshCw}
            title="刷新模型库"
            aria-label="刷新模型库"
            disabled={!!busy}
            loading={busy === 'refresh'}
            onClick={async () => {
              setBusy('refresh')
              await refresh().catch(() => {})
              setBusy('')
            }}
          />
          {!!models.length && (
            <LobeButton
              variant="outline"
              icon={Shapes}
              className="ml-workshop"
              aria-label="创意工坊"
              title="创意工坊"
              disabled={!!busy}
              onClick={() => workshop()}
            >
              <span>创意工坊</span>
            </LobeButton>
          )}{' '}
          <LobeButton
            variant="primary"
            icon={Upload}
            disabled={!!busy}
            loading={busy === 'upload'}
            onClick={() => input.current.click()}
          >
            导入模型
          </LobeButton>
        </div>
      </header>
      {initial?.libraryDraft && !(compact && model) && (
        <div className="ml-resume">
          <Button variant="outline" size="sm" disabled={!!busy} onClick={() => navigate('submit')}>
            <ChevronLeft /> 返回打印草稿
          </Button>
          <span>更换文件只保留选材、可见范围和交付方式。</span>
        </div>
      )}
      <ImportReport
        entries={entries}
        busy={busy}
        retry={(e) => upload([e.file], e)}
        dismiss={() => setEntries([])}
        preview={(modelId) => {
          if (models.some((m) => m.id === modelId)) showModel(modelId)
          else notify('列表未找到此文件，请刷新。', 'error')
        }}
      />
      {!usage && !models.length ? (
        <div className="ml-center">
          <LoadingState label="正在读取模型库" />
        </div>
      ) : !models.length ? (
        <Empty className="ml-center ml-onboard">
          <EmptyHeader>
            <h2>{busy === 'upload' ? '正在导入模型' : '添加第一个模型'}</h2>
            <EmptyDescription>先预览尺寸和外形，再决定是否打印。</EmptyDescription>
          </EmptyHeader>
          {dropzone}
          <div className="ml-examples">
            <div className="ml-examples-heading">
              <h3>从工坊选一个试试</h3>
              <LobeButton size="small" variant="ghost" disabled={!!busy} onClick={() => workshop()}>
                创意工坊 <ChevronRight size={14} />
              </LobeButton>
            </div>
            <div className="ml-gallery" inert={!!busy}>
              {localModels.slice(0, 3).map((item) => (
                <EntityCard
                  key={item.id}
                  layout="vertical"
                  image={item.image}
                  imageAlt=""
                  title={item.title}
                  className="ml-sample"
                  classNames={{
                    image: 'ml-sample-image',
                    body: 'ml-sample-body',
                    title: 'ml-sample-title',
                  }}
                  onClick={() => workshop(item.id)}
                />
              ))}
            </div>
          </div>
          <LobeButton icon={MessagesSquare} disabled={!!busy} onClick={() => ask()}>
            从对话开始
          </LobeButton>
          <Usage usage={usage} />
        </Empty>
      ) : (
        <div className="ml-content">
          <div ref={library} className="min-w-0" hidden={compact && !!model}>
            <SearchList
              compact={compact}
              items={visible}
              filter={filter}
              setFilter={(v) => {
                setFilter(v)
                select(null)
              }}
              query={query}
              setQuery={(q) => {
                setQuery(q)
                select(null)
              }}
              selected={id}
              onSelect={onSelect}
            />
            {usage && <Usage usage={usage} />}
          </div>
          <div
            ref={preview}
            className="ml-preview"
            onKeyDown={(e) => {
              if (e.key === 'Escape' && !e.defaultPrevented && model && !asking && !pasted && !localFile) {
                e.preventDefault()
                closePreview()
              }
            }}
          >
            {model ? (
              <>
                {compact ? (
                  <PreviewHeader
                    safeArea={false}
                    className="ml-preview-header"
                    styles={{
                      left: { flex: '0 0 44px' },
                      right: { flex: '0 0 44px' },
                      center: { minWidth: 0 },
                    }}
                    left={<ActionIcon aria-label="返回文件列表" icon={ChevronLeft} onClick={closePreview} />}
                    center={
                      <h2 className="truncate" title={model.name}>
                        {model.name}
                      </h2>
                    }
                    right={
                      <ActionIcon
                        icon={Upload}
                        disabled={!!busy}
                        aria-label="导入模型"
                        onClick={() => input.current?.click()}
                      />
                    }
                  />
                ) : (
                  <div className="ml-preview-tools">
                    <p className="ml-import-note">可拖入多个文件 · 每份最多 80 MiB</p>
                    <Button className="ml-back" variant="ghost" size="sm" onClick={closePreview}>
                      <X />
                      关闭预览
                    </Button>
                  </div>
                )}
                <div className="ml-viewer">
                  <ModelViewer key={model.id} model={model} volume={data.catalog?.active?.volume} />
                </div>
                <div className="ml-title">
                  {!compact && <h2>{model.name}</h2>}
                  <Tag size="small" className="records-tag" style={{ '--tag-base': colors[model.format] }}>
                    {model.format.toUpperCase()}
                  </Tag>
                  {compact && (
                    <span className="ml-detail">
                      #{model.id.slice(0, 8)} · {time.format(new Date(model.createdAt))}
                    </span>
                  )}
                  <ValuePill tone={model.referenced ? 'green' : 'neutral'}>
                    {model.referenced ? '已引用' : '未引用'}
                  </ValuePill>
                </div>
                {!compact && (
                  <p className="ml-detail">
                    #{model.id.slice(0, 8)} · {time.format(new Date(model.createdAt))}
                  </p>
                )}
                <dl className="ml-specs">
                  <div>
                    <dt>外形尺寸</dt>
                    <dd>{model.dimensions.join(' × ')} mm</dd>
                  </div>
                  <div>
                    <dt>三角面</dt>
                    <dd>{model.triangles.toLocaleString('zh-CN')}</dd>
                  </div>
                  <div>
                    <dt>文件大小</dt>
                    <dd>{bytes(model.size)}</dd>
                  </div>
                </dl>
                <ModelSourceDetails key={model.id} source={model.source} />
                <div className="ml-actions">
                  <LobeButton
                    size="large"
                    variant="primary"
                    icon={Printer}
                    disabled={busy === 'upload'}
                    onClick={() => {
                      setInitial(replaceModel(initial, model))
                      navigate('submit')
                    }}
                  >
                    设置打印
                  </LobeButton>
                  <LobeButton
                    size="large"
                    icon={MessagesSquare}
                    disabled={busy === 'upload'}
                    onClick={() => ask(model)}
                  >
                    带入新对话
                  </LobeButton>
                  <LobeButton
                    size="large"
                    icon={Download}
                    href={'/api/models/' + encodeURIComponent(model.id) + '/download'}
                    download={model.name}
                  >
                    下载
                  </LobeButton>
                  {!model.referenced && (
                    <Button
                      size="lg"
                      variant="ghost"
                      className="ml-auto text-destructive-foreground"
                      disabled={!!busy}
                      onClick={() => {
                        setError('')
                        setAsking(model)
                      }}
                    >
                      <Trash2 />
                      删除
                    </Button>
                  )}
                </div>
                <p className="ml-note">
                  {compact && '原件仅你和机主可见。'}
                  {model.referenced && '任务已引用，原件需保留。'}
                  {initial?.model && initial.model.id !== model.id
                    ? '换成这个模型会重置打印参数、名称和备注，保留选材、可见范围和交付方式。'
                    : '设置打印后仍需确认提交。'}
                </p>
              </>
            ) : (
              <div className="ml-idle">
                <div className="ml-idle-head">
                  <h2>选择模型以预览</h2>
                  <p>选中文件即可查看尺寸、设置打印或带入新对话。</p>
                </div>
                {compact ? (
                  <details className="ml-mobile-drop">
                    <summary>导入或本机预览</summary>
                    {dropzone}
                  </details>
                ) : (
                  dropzone
                )}
                {(!compact || new Set(models.map((m) => m.format)).size > 1) && (
                  <Grid as="ul" gap={8} rows={3} maxItemWidth={84} className="ml-grid ml-formats">
                    {Object.keys(colors).map((format) => {
                      const count = models.filter((item) => item.format === format).length
                      const active = query === 'type:' + format
                      return (
                        <li key={format}>
                          <Button
                            variant="ghost"
                            className="ml-format"
                            aria-label={'筛选 ' + format.toUpperCase() + '，' + count + ' 份'}
                            aria-pressed={active}
                            disabled={!count}
                            onClick={() => {
                              setFilter('全部')
                              setQuery(active ? '' : 'type:' + format)
                              if (compact)
                                library.current?.scrollIntoView({
                                  block: 'start',
                                })
                            }}
                          >
                            <FileTypeIcon
                              aria-hidden="true"
                              className="ml-file"
                              color={colors[format]}
                              filetype={format}
                              size={34}
                            />
                            <span>
                              {format.toUpperCase()}
                              <small>{count} 份</small>
                            </span>
                          </Button>
                        </li>
                      )
                    })}
                  </Grid>
                )}
              </div>
            )}
          </div>
        </div>
      )}
      {localFile && (
        <LocalFilePreview
          file={localFile}
          trigger={previewTrigger}
          volume={data.catalog?.active?.volume}
          onClose={() => setLocalFile(null)}
          onUpload={() => {
            setLocalFile(null)
            upload([localFile])
          }}
        />
      )}
      <PastePrompt
        files={pasted}
        onCancel={() => setPasted(null)}
        onConfirm={() => {
          setPasted(null)
          upload(pasted)
        }}
      />
      <DeletePrompt
        model={asking}
        onClose={() => setAsking(null)}
        onRemove={remove}
        pending={busy === 'delete'}
        error={error}
      />
    </section>
  )
}
