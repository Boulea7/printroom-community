// Adapted from Beautiful UI Search (MIT, see LICENSE.beautiful-ui).
import { useState, useRef, useEffect } from 'react'
import { Search, Box, X, Download, MessagesSquare, Printer, Trash2, Upload, RefreshCw } from 'lucide-react'
import ModelViewer from '../ModelViewer'
import { Button } from './coss'
import { SegmentedControl } from './SegmentedControl'
import './ModelLibrary.css'

const bytes = (n) =>
  n < 1024 ? n + ' B' : n < 1024 ** 2 ? (n / 1024).toFixed(1) + ' KiB' : (n / 1024 ** 2).toFixed(1) + ' MiB'
const time = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' })

function SearchList({ items, selected, onSelect, query, setQuery }) {
  const results = query.trim()
    ? items.filter((item) =>
        [item.name, item.id, item.format].some((v) => v.toLowerCase().includes(query.trim().toLowerCase())),
      )
    : items
  return (
    <section className="ml-library" aria-label="我的文件">
      <div className="ml-search">
        <Search aria-hidden="true" />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="搜索文件名、格式、编号"
          aria-label="搜索文件名、格式、编号"
        />
        {query && (
          <button type="button" aria-label="清空搜索" onClick={() => setQuery('')}>
            <X />
          </button>
        )}
      </div>
      {!results.length ? (
        <div className="ml-empty" role="status">
          <Search />
          <b>没有符合条件的模型</b>
          <span>调整搜索词或筛选条件</span>
        </div>
      ) : (
        <div className="ml-list">
          {results.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelect(item.id)}
              aria-pressed={selected === item.id}
            >
              <span className="ml-icon">{item.format.toUpperCase()}</span>
              <span>
                <b>{item.name}</b>
                <small>
                  {bytes(item.size)} · {item.referenced ? '任务已引用' : '未引用'} · #{item.id.slice(0, 8)}
                </small>
              </span>
            </button>
          ))}
        </div>
      )}
    </section>
  )
}

function DeletePrompt({ model, onClose, onRemove, pending, error }) {
  const box = useRef()
  useEffect(() => {
    const el = box.current
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      className="ml-prompt"
      ref={box}
      aria-labelledby="ml-delete-title"
      onCancel={(e) => {
        e.preventDefault()
        if (!pending) onClose()
      }}
    >
      <h2 id="ml-delete-title">删除这个模型？</h2>
      <p>
        <b>{model.name}</b> · #{model.id.slice(0, 8)} · {bytes(model.size)}
      </p>
      <p>原文件将从模型库移除，关联对话中的链接也会失效。此操作无法撤销，建议先下载留存。</p>
      {error && <p role="alert">{error}</p>}
      <div className="ml-actions">
        <Button className="btn" disabled={pending} onClick={onClose}>
          取消
        </Button>
        <Button className="btn danger" loading={pending} disabled={!!error} onClick={() => onRemove(model)}>
          确认删除
        </Button>
      </div>
    </dialog>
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
  const visible = models.filter(
    (m) => filter === '全部' || (filter === '未引用' ? !m.referenced : m.referenced),
  )
  const model = visible.find((m) => m.id === id)
  const hasResults = visible.length > 0
  const onSelect = (next) => {
    select(next)
    if (window.matchMedia('(max-width: 760px)').matches)
      requestAnimationFrame(() => preview.current?.scrollIntoView({ block: 'start' }))
  }
  const ask = (m) => {
    setInitial({ model: m, chatDraft: { text: '这个模型适合什么材料？需要哪些打印参数？' } })
    navigate('chat')
  }

  async function upload(file) {
    if (!file || busy) return
    if (file.size > 80 * 1024 * 1024) return notify('单个模型不能超过 80 MiB', 'error')
    const body = new FormData()
    body.append('file', file)
    setBusy('upload')
    try {
      const { model: m } = await api('/api/models', { method: 'POST', body })
      setQuery('')
      setFilter('全部')
      await refresh()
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
  return (
    <section className="ml-page">
      <div className="ml-intro">
        <div>
          <h1>我的模型</h1>
          <p>原件仅供你与机主查看。支持 STL、OBJ 和纯几何 3MF，每份最多 80 MiB。</p>
        </div>
        <div className="ml-actions">
          <input
            type="file"
            ref={input}
            hidden
            accept=".stl,.obj,.3mf"
            onChange={(event) => {
              upload(event.target.files?.[0])
              event.target.value = ''
            }}
          />
          <Button
            className="icon-btn"
            aria-label="刷新模型库"
            disabled={!!busy}
            onClick={() => refresh().catch(() => {})}
          >
            <RefreshCw />
          </Button>
          <Button
            className="btn primary"
            disabled={!!busy}
            loading={busy === 'upload'}
            onClick={() => input.current.click()}
          >
            <Upload />
            导入模型
          </Button>
        </div>
      </div>
      <div className="ml-tools">
        <SegmentedControl
          label="按任务引用筛选"
          options={['全部', '未引用', '已引用']}
          value={filter}
          onChange={(v) => {
            setFilter(v)
            select(null)
          }}
        />
        {usage && (
          <div className="ml-usage">
            <span>
              {usage.entries} / {usage.maxEntries} 份
            </span>
            <progress aria-label="模型库容量" max={usage.maxBytes} value={usage.bytes} />
            <span>
              {bytes(usage.bytes)} / {bytes(usage.maxBytes)}
            </span>
          </div>
        )}
      </div>
      {models.length === 0 && usage ? (
        <div className="ml-empty ml-new">
          <Box />
          <h2>还没有模型</h2>
          <p>导入一个文件，或在对话中描述你想做的物件。</p>
          <Button
            className="btn"
            onClick={() => {
              setInitial({ chatDraft: { text: '做一个 40×18×2 mm 的标签，孔径 4 mm' } })
              navigate('chat')
            }}
          >
            <MessagesSquare />
            从对话开始
          </Button>
        </div>
      ) : (
        <div className="ml-content">
          <SearchList
            items={visible}
            query={query}
            setQuery={(q) => {
              setQuery(q)
              select(null)
            }}
            selected={id}
            onSelect={onSelect}
          />
          <div ref={preview} className="ml-preview">
            {model ? (
              <>
                <div className="ml-viewer">
                  <ModelViewer key={model.id} model={model} volume={data.catalog?.active?.volume} />
                </div>
                <div className="ml-title">
                  <h2>{model.name}</h2>
                  <small>
                    #{model.id.slice(0, 8)} · {time.format(new Date(model.createdAt))}
                  </small>
                </div>
                <div className="ml-specs">
                  <span>
                    外形尺寸<b>{model.dimensions.join(' × ')} mm</b>
                  </span>
                  <span>
                    三角面<b>{model.triangles.toLocaleString('zh-CN')}</b>
                  </span>
                  <span>
                    文件大小<b>{bytes(model.size)}</b>
                  </span>
                </div>
                <div className="ml-actions">
                  <Button
                    className="btn primary"
                    onClick={() => {
                      setInitial({ model })
                      navigate('submit')
                    }}
                  >
                    <Printer />
                    设置打印
                  </Button>
                  <Button className="btn" onClick={() => ask(model)}>
                    <MessagesSquare />
                    带入对话
                  </Button>
                  <a className="btn" href={'/api/models/' + model.id + '/download'} download={model.name}>
                    <Download />
                    下载
                  </a>
                  {!model.referenced && (
                    <Button
                      className="btn danger"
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
                {model.referenced && <p>已有任务引用，保留原件便于核对与重打。</p>}
              </>
            ) : (
              <div className="ml-empty">
                <Box />
                <h2>{!usage ? '正在读取模型库' : hasResults ? '选择模型以预览' : '当前分类为空'}</h2>
                <p>点击文件后加载三维预览，原始尺寸按毫米显示。</p>
              </div>
            )}
          </div>
        </div>
      )}
      {asking && (
        <DeletePrompt
          model={asking}
          onClose={() => setAsking(null)}
          onRemove={remove}
          pending={busy === 'delete'}
          error={error}
        />
      )}
    </section>
  )
}
