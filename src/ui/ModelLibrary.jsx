// SearchList and RecordsTable (Tag, sort controller) adapted from Beautiful UI.
// See src/upstream/beautiful/raw/components/primitives and LICENSE.beautiful-ui.
import { useMemo, useRef, useState } from 'react'
import {
  ArrowUp,
  Box,
  Download,
  MessagesSquare,
  Printer,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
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
import { Progress } from '../upstream/coss/ui/progress'
import ModelViewer from '../ModelViewer'
import './ModelLibrary.css'

const bytes = (n) =>
  n < 1024 ? n + ' B' : n < 1024 ** 2 ? (n / 1024).toFixed(1) + ' KiB' : (n / 1024 ** 2).toFixed(1) + ' MiB'
const time = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' })
const formats = '.stl,.obj,.3mf'
const maxBytes = 80 * 1024 * 1024
const names = new Intl.Collator('zh-CN', { numeric: true })
const colors = { stl: 'oklch(0.58 0.13 245)', obj: 'oklch(0.56 0.12 162)', '3mf': 'oklch(0.56 0.17 293)' }
const columns = { name: '名称', size: '大小', createdAt: '导入时间' }
const filters = ['全部', '未引用', '已引用']

function Tag({ name }) {
  return (
    <span className="records-tag" style={{ '--tag-base': colors[name] ?? 'var(--ink-3)' }}>
      {name.toUpperCase()}
    </span>
  )
}

function SearchList({ items, selected, onSelect, query, setQuery, filter, setFilter }) {
  const input = useRef(null)
  const [sort, setSort] = useState({ key: 'createdAt', dir: -1 })
  const toggleSort = (key) =>
    setSort((current) =>
      current.key === key ? { key, dir: -current.dir } : { key, dir: key === 'name' ? 1 : -1 },
    )
  const results = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^#/, '')
    const rows = items.filter((item) =>
      [item.name, item.id, item.format].some((v) => v.toLowerCase().includes(q)),
    )
    return rows.sort((a, b) => {
      const value =
        sort.key === 'name'
          ? names.compare(a.name, b.name)
          : sort.key === 'createdAt'
            ? a.createdAt.localeCompare(b.createdAt)
            : a.size - b.size
      return value * sort.dir
    })
  }, [items, query, sort])
  return (
    <section className="ml-library" aria-label="我的文件">
      <div className="ml-search flex h-11 items-center gap-2 rounded-xl border border-line px-3 transition-colors duration-100 hover:bg-hover">
        <Search aria-hidden="true" className="size-4 text-ink-3" />
        <Input
          unstyled
          ref={input}
          type="search"
          className="min-w-0 flex-1"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="搜索文件名、格式、编号"
          aria-label="搜索文件名、格式、编号"
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return
            if (event.key === 'Enter' && results.length) onSelect(results[0].id)
            if (event.key === 'Escape') setQuery('')
          }}
        />
        {query && (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="清空搜索"
            onClick={() => {
              setQuery('')
              input.current?.focus()
            }}
          >
            <X />
          </Button>
        )}
      </div>
      <SegmentedControl
        label="按任务引用筛选"
        options={filters}
        value={filter}
        onChange={setFilter}
        className="my-3 w-full"
      />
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
                style={{ transform: sort.dir === -1 ? 'rotate(180deg)' : undefined }}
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
        <div className="ml-list">
          <GlideMenu className="flex flex-col gap-px" highlightClassName="inset-x-0 rounded-xl bg-hover">
            {results.map((item) => (
              <Button
                key={item.id}
                data-menu-row
                variant="ghost"
                className="ml-row"
                aria-pressed={selected === item.id}
                onClick={() => onSelect(item.id)}
              >
                <span className="min-w-0">
                  <span title={item.name} className="block truncate">
                    {item.name}
                  </span>
                  <span className="ml-detail">
                    {bytes(item.size)} · {item.referenced ? '任务已引用' : '未引用'} · #{item.id.slice(0, 8)}
                  </span>
                </span>
                <Tag name={item.format} />
              </Button>
            ))}
          </GlideMenu>
        </div>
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
                <strong>{model.name}</strong> · #{model.id.slice(0, 8)} · {bytes(model.size)}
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

export default function ModelLibrary({ data, notify, api, refresh, navigate, setInitial }) {
  const [id, select] = useState(null)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('全部')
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
  const onSelect = (next) => {
    select(next)
    if (window.matchMedia('(max-width: 980px)').matches)
      requestAnimationFrame(() => preview.current?.scrollIntoView({ block: 'start' }))
  }
  function ask(m) {
    setInitial({
      model: m,
      chatDraft: {
        text: m ? '这个模型适合什么材料？需要哪些打印参数？' : '做一个 40×18×2 mm 的标签，孔径 4 mm',
      },
    })
    navigate('chat')
  }

  async function upload(file) {
    if (!file || busy) return
    if (file.size > maxBytes) return notify('单个模型不能超过 80 MiB', 'error')
    const body = new FormData()
    body.append('file', file)
    setBusy('upload')
    try {
      const { model: m } = await api('/api/models', { method: 'POST', body })
      setQuery('')
      setFilter('全部')
      try {
        await refresh()
      } catch {
        notify('模型已导入，请刷新查看。', 'error')
        return
      }
      onSelect(m.id)
      notify(models.some((v) => v.id === m.id) ? '已选中相同的文件，未重复占用容量' : '已加入模型库')
    } catch (e) {
      notify(e.message, 'error')
    } finally {
      setBusy('')
    }
  }
  async function remove(m) {
    if (busy) return
    setBusy('delete')
    try {
      const result = await api('/api/models/' + m.id, { method: 'DELETE', body: { confirmId: m.id } })
      select(null)
      setAsking(null)
      notify(result.cleanupPending ? '已移出模型库，原文件待服务器清理' : '已删除模型')
    } catch (e) {
      setError(e.message)
    } finally {
      await refresh().catch(() => {})
      setBusy('')
    }
  }
  const dropzone =
    busy === 'upload' ? (
      <LoadingState label="正在上传并检查模型" variant="Orbit" />
    ) : (
      <div className="ml-drop arc-theme" inert={!!busy}>
        <FileDropzone
          accept={formats}
          maxFiles={1}
          maxSize={maxBytes}
          multiple={false}
          label="选择文件"
          description="点击或拖入一个模型"
          note="STL、OBJ、纯几何 3MF · 每份最多 80 MiB"
          dropLabel="松开以导入"
          onFilesChange={([file]) => {
            if (file && file.size <= maxBytes) upload(file)
          }}
        />
      </div>
    )
  return (
    <section className="ml-page bui-theme">
      <header className="ml-intro">
        <div>
          <h1>我的模型</h1>
          <p>原件仅供你与机主查看。支持 STL、OBJ 和纯几何 3MF，每份最多 80 MiB。</p>
        </div>
        <div className="ml-actions">
          <Input
            type="file"
            nativeInput
            ref={input}
            className="hidden"
            accept={formats}
            onChange={(event) => {
              upload(event.target.files?.[0])
              event.target.value = ''
            }}
          />
          <Button
            variant="ghost"
            size="icon-lg"
            aria-label="刷新模型库"
            disabled={!!busy}
            loading={busy === 'refresh'}
            onClick={async () => {
              setBusy('refresh')
              await refresh().catch(() => {})
              setBusy('')
            }}
          >
            <RefreshCw />
          </Button>
          <Button
            size="lg"
            disabled={!!busy}
            loading={busy === 'upload'}
            onClick={() => input.current.click()}
          >
            <Upload />
            导入模型
          </Button>
        </div>
      </header>
      {!usage && !models.length ? (
        <div className="ml-center">
          <LoadingState label="正在读取模型库" />
        </div>
      ) : !models.length ? (
        <div className="ml-center">
          <h2>还没有模型</h2>
          {dropzone}
          <Button variant="outline" size="lg" onClick={() => ask()}>
            <MessagesSquare />
            从对话开始
          </Button>
          <Usage usage={usage} />
        </div>
      ) : (
        <div className="ml-content">
          <div className="min-w-0">
            <SearchList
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
          <div ref={preview} className="ml-preview">
            {model ? (
              <>
                <div className="ml-viewer">
                  <ModelViewer key={model.id} model={model} volume={data.catalog?.active?.volume} />
                </div>
                <div className="ml-title">
                  <h2>{model.name}</h2>
                  <ValuePill tone={model.referenced ? 'green' : 'neutral'}>
                    {model.referenced ? '已引用' : '未引用'}
                  </ValuePill>
                </div>
                <p className="ml-detail">
                  #{model.id.slice(0, 8)} · {time.format(new Date(model.createdAt))}
                </p>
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
                <div className="ml-actions">
                  <Button
                    size="lg"
                    onClick={() => {
                      setInitial({ model })
                      navigate('submit')
                    }}
                  >
                    <Printer />
                    设置打印
                  </Button>
                  <Button size="lg" variant="outline" onClick={() => ask(model)}>
                    <MessagesSquare />
                    带入对话
                  </Button>
                  <Button
                    size="lg"
                    variant="outline"
                    render={<a href={'/api/models/' + model.id + '/download'} download={model.name} />}
                  >
                    <Download />
                    下载
                  </Button>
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
                {model.referenced && <p className="ml-note">已有任务引用，保留原件便于核对与重打。</p>}
              </>
            ) : (
              <div className="ml-idle">
                <EmptyState
                  bare
                  icon={<Box />}
                  title={visible.length ? '选择模型以预览' : '当前分类为空'}
                  text="点击文件加载三维预览，或直接导入新模型。"
                />
                {dropzone}
              </div>
            )}
          </div>
        </div>
      )}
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
