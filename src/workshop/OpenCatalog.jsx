import { formatFileSize } from '../model-size.mjs'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import Block from '@lobehub/ui/es/Block/index'
import Button from '@lobehub/ui/es/Button/Button'
import EntityCard from '@lobehub/ui/es/EntityCard/index'
import Grid from '@lobehub/ui/es/Grid/index'
import {
  ArrowDownToLine,
  Archive,
  Bone,
  BookOpen,
  Box,
  ChevronRight,
  CloudDownload,
  ExternalLink,
  Fish,
  Flower2,
  Landmark,
  LibraryBig,
  MessageCircle,
  Orbit,
  Printer,
  RefreshCw,
  Satellite,
  Shell,
} from 'lucide-react'
import { Dialog, DialogPopup, DialogTitle, DialogDescription } from '../upstream/coss/ui/dialog'
import { Input } from '../upstream/coss/ui/input'
import { importWorkshop } from './import.mjs'
import { describe, findItems, loadMesh } from './open-catalog.mjs'
import './OpenCatalog.css'

const ModelViewer = lazy(() => import('../ModelViewer'))
const external = { target: '_blank', rel: 'noopener noreferrer', referrerPolicy: 'no-referrer' }
const icons = {
  航天: Satellite,
  天文: Orbit,
  历史: Landmark,
  海洋: Fish,
  史前: Bone,
  动物: Bone,
  植物: Flower2,
  珊瑚: Shell,
}
const sizeLabel = (size) => (size ? formatFileSize(size) : '大小未知')

function Parts({ parts, pending, load, query, setQuery }) {
  const matches = parts.filter((part) => part.name.toLowerCase().includes(query.trim().toLowerCase()))
  return (
    <>
      <label>
        选择零件（{matches.length} / {parts.length}）
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          type="search"
          placeholder="搜索零件名或文件夹…"
        />
      </label>
      <div className="museum-parts" role="group" aria-label="零件列表">
        {matches.map((part) => (
          <button key={part.id} type="button" disabled={pending} onClick={() => load(part)}>
            <strong>{part.name.split('/').at(-1)}</strong>
            <small>
              {sizeLabel(part.size)} {part.name.slice(0, part.name.lastIndexOf('/') + 1)}
            </small>
          </button>
        ))}
        {!matches.length && <small role="status">未找到零件，请试试原始英文名。</small>}
      </div>
    </>
  )
}

function MeshDetail({ item, close, props }) {
  const [parts, setParts] = useState(null)
  const [partQuery, setPartQuery] = useState('')
  const [chosen, setChosen] = useState(null)
  const [mesh, setMesh] = useState(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const request = useRef(null)
  useEffect(() => () => request.current?.abort(), [])
  const volume = props.data.catalog?.active?.volume
  const exceeds = mesh?.model && volume && mesh.model.dimensions.some((n, i) => n > volume[i])

  async function run(action, part) {
    if (request.current) return
    const controller = new AbortController()
    request.current = controller
    const { signal } = controller
    setBusy(action)
    setError('')
    try {
      if (action === 'load') {
        const next = await loadMesh(item, part, signal)
        signal.throwIfAborted()
        if (next.parts) setParts(next.parts)
        else {
          setChosen(part)
          setMesh(next)
        }
      } else {
        await importWorkshop({ ...props, item, file: mesh.file, destination: action, signal })
      }
    } catch (e) {
      if (!signal.aborted)
        setError(
          e instanceof TypeError || e.name === 'TimeoutError' ? '读取中断，请检查连接后重试。' : e.message,
        )
    } finally {
      request.current = null
      if (!signal.aborted) setBusy('')
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(value) => {
        if (!value && (!busy || busy === 'load')) close()
      }}
    >
      <DialogPopup
        className={'ws-popup museum-detail ' + (mesh ? 'ws-detail' : 'ws-link')}
        closeProps={{ disabled: !!busy && busy !== 'load' }}
      >
        <div className="ws-inner">
          {mesh && (
            <div className="ws-media">
              <Suspense fallback={<small>载入三维预览…</small>}>
                <ModelViewer model={mesh.model} volume={volume} color="#5185b8" />
              </Suspense>
            </div>
          )}
          <div className="ws-info">
            <span className="ws-eyebrow">
              <Landmark size={15} />
              Smithsonian 3D · CC0
            </span>
            <DialogTitle>{item.name}</DialogTitle>
            <DialogDescription>
              {item.name !== item.title && (
                <>
                  {item.title}
                  <br />
                </>
              )}
              <a href={item.source} {...external}>
                查看馆方详情与署名 <ExternalLink size={13} aria-hidden />
              </a>
            </DialogDescription>
            {item.mismatch && <p className="ws-error">馆方标题与文件名不一致，请核对原件和预览后再选用。</p>}
            {!mesh && (
              <>
                <small>
                  {item.filename} · {sizeLabel(item.size)}
                </small>
                {item.externalOnly ? (
                  <p>源文件超过 64 MiB，请到馆方获取后自行提取所需模型。</p>
                ) : parts ? (
                  <Parts
                    parts={parts}
                    query={partQuery}
                    setQuery={setPartQuery}
                    pending={!!busy}
                    load={(part) => run('load', part)}
                  />
                ) : (
                  <>
                    <small>从馆方获取文件，仅提取 STL 几何。预览不会存入个人模型库。</small>
                    {!busy && (
                      <Button variant="primary" icon={CloudDownload} onClick={() => run('load')}>
                        获取模型并预览
                      </Button>
                    )}
                  </>
                )}
                {busy === 'load' && (
                  <div className="ws-line">
                    <small role="status">正在获取并检查模型…</small>
                    <Button size="small" onClick={close}>
                      停止并关闭
                    </Button>
                  </div>
                )}
              </>
            )}
            {mesh && (
              <>
                {chosen && <small>{chosen.name}</small>}
                <dl>
                  <div>
                    <dt>外形尺寸</dt>
                    <dd>{mesh.model.dimensions.map((n) => Number(n.toFixed(2))).join(' × ')} mm</dd>
                  </div>
                  <div>
                    <dt>几何</dt>
                    <dd>
                      {mesh.model.triangles.toLocaleString()} 面 · {sizeLabel(mesh.file.size)}
                    </dd>
                  </div>
                </dl>
                {exceeds && <p className="ws-error">当前方向超出成型空间，请在打印设置里调整缩放。</p>}
                <small>按毫米读取，请核对比例与支撑。继续会保存模型和馆藏链接，确认提交后才会排队。</small>
                <div className="ws-line">
                  <Button
                    variant="primary"
                    icon={Printer}
                    disabled={!!busy}
                    loading={busy === 'submit'}
                    onClick={() => run('submit')}
                  >
                    设置打印
                  </Button>
                  <Button
                    icon={MessageCircle}
                    disabled={!!busy}
                    loading={busy === 'chat'}
                    onClick={() => run('chat')}
                  >
                    带入对话
                  </Button>
                </div>
                <div className="ws-line">
                  <Button
                    icon={LibraryBig}
                    size="small"
                    variant="ghost"
                    disabled={!!busy}
                    loading={busy === 'models'}
                    onClick={() => run('models')}
                  >
                    仅加入模型库
                  </Button>
                  <Button
                    size="small"
                    variant="ghost"
                    icon={ArrowDownToLine}
                    disabled={!!busy}
                    onClick={() => {
                      const url = URL.createObjectURL(mesh.file)
                      const link = document.createElement('a')
                      link.href = url
                      link.download = mesh.file.name
                      link.click()
                      setTimeout(() => URL.revokeObjectURL(url), 30000)
                    }}
                  >
                    下载 STL
                  </Button>
                </div>
                {busy && (
                  <Button size="small" onClick={close}>
                    停止等待并关闭
                  </Button>
                )}
                {parts && (
                  <Button
                    disabled={!!busy}
                    onClick={() => {
                      setMesh(null)
                      setError('')
                    }}
                  >
                    改选其他零件
                  </Button>
                )}
              </>
            )}
            {error && (
              <p role="alert" className="ws-error">
                {error}
              </p>
            )}
          </div>
        </div>
      </DialogPopup>
    </Dialog>
  )
}

export default function OpenCatalog(props) {
  const { query, setQuery, api } = props
  const [catalog, setCatalog] = useState(null)
  const [category, setCategory] = useState('')
  const [detail, setDetail] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [limit, setLimit] = useState(12)
  const request = useRef(null)
  useEffect(() => () => request.current?.abort(), [])
  useEffect(() => setLimit(12), [category, query])

  async function loadCatalog() {
    if (request.current) return
    const controller = new AbortController()
    request.current = controller
    const { signal } = controller
    setLoading(true)
    setError('')
    try {
      const { items, fetchedAt } = await api('/api/open-catalog', { method: 'POST', body: {}, signal })
      signal.throwIfAborted()
      const models = items.map(describe).sort((a, b) => (a.size ?? Infinity) - (b.size ?? Infinity))
      setCatalog({ models, fetchedAt })
      setCategory('')
    } catch (e) {
      if (!signal.aborted) setError(e.message)
    } finally {
      request.current = null
      if (!signal.aborted) setLoading(false)
    }
  }

  const items = findItems(catalog?.models || [], query, category)
  const categories = new Set(catalog?.models.map((m) => m.category))
  return (
    <>
      {!catalog ? (
        <Block className="ws-hero museum-hero" variant="filled">
          <img src="/workshop/chandra.webp" alt="钱德拉 X 射线望远镜的可打印模型" width="920" height="560" />
          <div className="ws-feature">
            <span className="ws-eyebrow">
              <Landmark size={15} />
              Smithsonian 3D · CC0
            </span>
            <h2>开放馆藏</h2>
            <p>
              从望远镜到珊瑚标本，直接预览并导入模型。点击后本站会向史密森学会请求公开目录，搜索词只留在浏览器。
            </p>
            <Button
              variant="primary"
              icon={CloudDownload}
              disabled={loading}
              loading={loading}
              onClick={loadCatalog}
            >
              {loading ? '获取中…' : '获取开放目录'}
            </Button>
          </div>
        </Block>
      ) : (
        <>
          <div className="ws-line museum-status">
            <strong>Smithsonian 3D · CC0</strong>
            <small role="status">
              {items.length} / {catalog.models.length} 个文件 ·{' '}
              {new Date(catalog.fetchedAt).toLocaleString('zh-CN', {
                month: 'numeric',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              })}{' '}
              获取
            </small>
            <Button
              size="small"
              variant="ghost"
              icon={RefreshCw}
              loading={loading}
              disabled={loading}
              onClick={loadCatalog}
            >
              重新获取
            </Button>
          </div>
          <div className="ws-filters">
            {['', ...categories].map((c) => (
              <Button
                key={c}
                size="small"
                shape="round"
                aria-pressed={category === c}
                variant={category === c ? 'primary' : 'ghost'}
                onClick={() => setCategory(c)}
              >
                {c || '全部'}
              </Button>
            ))}
          </div>
        </>
      )}
      {error && (
        <p className="ws-error" role="alert">
          {error}
        </p>
      )}
      {catalog &&
        (items.length ? (
          <Grid className="ws-grid ws-market museum-grid" gap={14} rows={3}>
            {items.slice(0, limit).map((item) => {
              const Icon = icons[item.category] || Box
              return (
                <article className="ws-card ws-ref" key={item.id}>
                  <EntityCard
                    layout="horizontal"
                    title={item.name}
                    subtitle={item.category + ' · ' + sizeLabel(item.size)}
                    description={item.name !== item.title && !item.mismatch ? item.title : item.filename}
                    image={<Icon size={22} aria-hidden />}
                    className="ws-tile"
                    classNames={{ image: 'ws-cover', body: 'ws-body', title: 'ws-title' }}
                    meta={
                      <span className="ws-open">
                        {item.externalOnly ? '仅馆方提供' : '查看与导入'} <ChevronRight size={14} />
                      </span>
                    }
                    onClick={() => setDetail(item)}
                  />
                </article>
              )
            })}
          </Grid>
        ) : (
          <div className="ws-empty">
            <Archive />
            <strong>馆藏中没有匹配的文件</strong>
            <Button
              onClick={() => {
                setCategory('')
                setQuery('')
              }}
            >
              清除筛选
            </Button>
          </div>
        ))}
      {items.length > limit && (
        <Button className="museum-more" onClick={() => setLimit(limit + 12)}>
          再显示 {Math.min(12, items.length - limit)} 件
        </Button>
      )}
      <small className="museum-credit">
        <a href="https://3d.si.edu/open-source-resources" {...external}>
          <BookOpen size={14} /> 馆方开放说明
        </a>
        {catalog ? (
          '目录缓存 1 小时。仅支持 64 MiB 以内的源文件。'
        ) : (
          <a
            href="https://3d.si.edu/object/3d/chandra-x-ray-observatory%3A571330ee-71f5-4f81-b09e-ebb1ff0236d0"
            {...external}
          >
            封面模型 · 钱德拉望远镜 <ExternalLink size={13} aria-hidden />
          </a>
        )}
      </small>
      {detail && <MeshDetail item={detail} props={props} close={() => setDetail(null)} />}
    </>
  )
}
