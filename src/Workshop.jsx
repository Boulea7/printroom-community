import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import ActionIcon from '@lobehub/ui/es/ActionIcon/index'
import Block from '@lobehub/ui/es/Block/index'
import Button from '@lobehub/ui/es/Button/Button'
import EntityCard from '@lobehub/ui/es/EntityCard/index'
import Grid from '@lobehub/ui/es/Grid/index'
import SearchBar from '@lobehub/ui/es/SearchBar/index'
import Tabs from '@lobehub/ui/es/Tabs/index'
import {
  ArrowUpRight,
  Box,
  Cable,
  CreditCard,
  FoldHorizontal,
  Grip,
  HardDrive,
  Layers3,
  Magnet,
  PackageOpen,
  Paperclip,
  PencilRuler,
  Rows3,
  SmartphoneCharging,
  X,
  ChevronLeft,
  ChevronRight,
  CirclePlus,
  ExternalLink,
  FileUp,
  Globe,
  Heart,
  History,
  Link2,
  MessageCircle,
  Printer,
  ScanLine,
  Smartphone,
} from 'lucide-react'
import { Dialog, DialogPopup, DialogTitle, DialogDescription } from './upstream/coss/ui/dialog'
import { Checkbox } from './upstream/coss/ui/checkbox'
import { Input } from './upstream/coss/ui/input'
import { localModels } from './workshop/catalog.mjs'
import { importWorkshop, validateFile } from './workshop/import.mjs'
import {
  makerModels,
  makerSearch,
  parseMakerLink,
  matchesModel,
  loadWorkshop,
  saveWorkshop,
  remembersWorkshop,
  setWorkshopRetention,
} from './workshop/makerworld.mjs'
import './Workshop.css'

const LocalPreview = lazy(() => import('./workshop/LocalPreview'))
const external = { target: '_blank', rel: 'noopener noreferrer', referrerPolicy: 'no-referrer' }
const sections = [
  { key: 'local', label: '站内模型' },
  { key: 'maker', label: 'MakerWorld' },
  { key: 'stars', label: '收藏' },
  { key: 'recent', label: '最近' },
]
const regions = { cn: '中国站', global: '国际站' }
const modelIcons = {
  1018417: Layers3,
  1504594: PackageOpen,
  631847: CreditCard,
  434473: Smartphone,
  2658129: FoldHorizontal,
  1665400: Magnet,
  1275532: ScanLine,
  1714008: HardDrive,
  1387016: Rows3,
  2368750: PencilRuler,
  692002: Grip,
  809931: Paperclip,
  1087279: SmartphoneCharging,
  1005415: Cable,
}
function attribution(item) {
  if (item.author) return '@' + item.author
  if (!item.source) return '我的链接'
  const host = new URL(item.source).hostname
  return (
    {
      'sspai.com': '少数派',
      'www.bilibili.com': '哔哩哔哩',
      'blog.adafruit.com': 'Adafruit',
      '3dgo.app': '3DGO',
      'cults3d.com': 'Cults3D',
    }[host] || host
  )
}
const measure = (item) => item.dimensions.map((n) => Number(n.toFixed(1))).join(' × ') + ' mm'
const promote = (list, id, max) => [id, ...list.filter((key) => key !== id)].slice(0, max)

function HeartButton({ item, library, toggle }) {
  const saved = library.favorites.includes(item.id)
  const label = saved ? '取消收藏' : '收藏'
  return (
    <ActionIcon
      className="ws-heart"
      title={label}
      aria-label={label + ' ' + item.title}
      aria-pressed={saved}
      icon={<Heart size={17} fill={saved ? 'currentColor' : 'none'} />}
      onClick={() => toggle(item.id)}
    />
  )
}

function Featured({ open, index, setIndex }) {
  const item = localModels[index]
  return (
    <Block className="ws-hero" variant="filled">
      <button className="ws-shot" aria-label={'预览 ' + item.title} onClick={() => open(item)}>
        <img key={item.image} src={item.image} alt="" fetchPriority="high" />
      </button>
      <div className="ws-feature">
        <span className="ws-eyebrow">
          <Box size={15} />
          工坊精选
        </span>
        <h2>{item.title}</h2>
        <p>{item.description}</p>
        <Button variant="primary" icon={ArrowUpRight} iconPosition="end" onClick={() => open(item)}>
          查看模型
        </Button>
      </div>
      <div className="ws-pager">
        <ActionIcon
          icon={ChevronLeft}
          aria-label="上一件精选"
          onClick={() => setIndex((index + localModels.length - 1) % localModels.length)}
        />
        <span aria-live="polite">
          {index + 1} / {localModels.length}
        </span>
        <ActionIcon
          icon={ChevronRight}
          aria-label="下一件精选"
          onClick={() => setIndex((index + 1) % localModels.length)}
        />
      </div>
    </Block>
  )
}

function SaveLink({ save, close, preset, remember }) {
  const [link, setLink] = useState(preset)
  const [title, setTitle] = useState('')
  const [error, setError] = useState('')
  const parsed = parseMakerLink(link, title)
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close()
      }}
    >
      <DialogPopup className="ws-popup ws-link">
        <DialogTitle>添加 MakerWorld 链接</DialogTitle>
        <DialogDescription>
          输入中国站或国际站模型详情页网址。{remember ? '链接将保留在此设备上。' : '链接仅在当前标签页保留。'}
          不会自动下载文件。
        </DialogDescription>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            if (!parsed) {
              setError('请复制以 https:// 开头、包含 /models/ 和模型编号的 MakerWorld 网址。')
              return
            }
            save(parsed)
          }}
        >
          <label>
            模型链接
            <Input
              required
              autoFocus
              type="url"
              maxLength={2048}
              value={link}
              onChange={(e) => {
                setLink(e.target.value)
                setError('')
              }}
              placeholder="https://makerworld.com.cn/zh/models/…"
            />
          </label>
          {error ? (
            <p className="ws-error" role="alert">
              {error}
            </p>
          ) : parsed ? (
            <small>{site(parsed)}</small>
          ) : null}
          <label>
            名称（可选）
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="方便下次查找"
              maxLength={80}
            />
          </label>
          <Button htmlType="submit" variant="primary">
            保存并查看
          </Button>
        </form>
      </DialogPopup>
    </Dialog>
  )
}

function site(item) {
  return [regions[item.region], '#' + item.modelId, item.profileId ? '配置 #' + item.profileId : null]
    .filter(Boolean)
    .join(' · ')
}

function ModelDetail({ item, close, heart, forget, props }) {
  const [preview, setPreview] = useState(false)
  const [file, setFile] = useState(null)
  const [allowed, setAllowed] = useState(false)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [dragging, setDragging] = useState(false)
  const pending = useRef(null)
  const input = useRef(null)
  const linked = !!item.url
  const volume = props.data.catalog?.active?.volume
  const exceeds = !linked && volume && item.dimensions.some((v, i) => v > volume[i])
  useEffect(() => () => pending.current?.abort(), [])
  function chooseFiles(files) {
    if (!files?.length || pending.current) return
    if (files.length !== 1) {
      setFile(null)
      setAllowed(false)
      setError('一次只能选择一个模型文件。')
      return
    }
    const f = files[0]
    if (!f || pending.current) return
    setFile(null)
    setError('')
    setAllowed(false)
    try {
      validateFile(f)
      setFile(f)
    } catch (err) {
      setError(err.message)
    }
  }
  async function useModel(destination) {
    if (pending.current || (linked && (!file || !allowed))) return
    const controller = new AbortController()
    pending.current = controller
    setBusy(destination)
    setError('')
    try {
      await importWorkshop({ ...props, item, file, destination, signal: controller.signal })
    } catch (err) {
      if (!controller.signal.aborted) setError(err.message || '添加失败，请重试。')
    } finally {
      if (!controller.signal.aborted) {
        pending.current = null
        setBusy('')
      }
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close()
      }}
    >
      <DialogPopup
        className={'ws-popup ' + (linked ? 'ws-external' : 'ws-detail')}
        closeProps={{ disabled: !!busy }}
        onPaste={linked ? (e) => chooseFiles(e.clipboardData.files) : undefined}
        onDragOver={
          linked
            ? (e) => {
                e.preventDefault()
                if (e.dataTransfer.types.includes('Files') && !busy) setDragging(true)
              }
            : undefined
        }
        onDragLeave={
          linked
            ? (e) => {
                if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false)
              }
            : undefined
        }
        onDrop={
          linked
            ? (e) => {
                e.preventDefault()
                setDragging(false)
                chooseFiles(e.dataTransfer.files)
              }
            : undefined
        }
      >
        <div className="ws-inner">
          {!linked && (
            <div className="ws-media">
              {preview ? (
                <Suspense fallback={<img src={item.image} alt="正在载入预览" />}>
                  <LocalPreview item={item} volume={volume} />
                </Suspense>
              ) : (
                <>
                  <img src={item.image} alt={item.title} />
                  <Button icon={Box} onClick={() => setPreview(true)}>
                    查看 3D
                  </Button>
                </>
              )}
            </div>
          )}
          <div className="ws-info">
            <span className="ws-eyebrow">
              {linked ? 'MakerWorld · ' + site(item) : '站内模型 · ' + item.category}
            </span>
            <DialogTitle>{item.title}</DialogTitle>
            <DialogDescription>{item.description}</DialogDescription>
            {linked ? (
              <>
                <div className="ws-line">
                  <Button
                    variant="primary"
                    href={item.url}
                    {...external}
                    icon={ExternalLink}
                    iconPosition="end"
                  >
                    打开原作
                  </Button>
                  {item.source && (
                    <a {...external} href={item.source}>
                      链接出处
                    </a>
                  )}
                  {heart}
                </div>
                <hr />
                <strong>导入已下载的模型</strong>
                <small>
                  请先核对作者许可和配置。支持 STL、OBJ 或仅含几何的 3MF，最大 80 MiB。请勿上传切片或 G-code。
                </small>
                <input
                  type="file"
                  hidden
                  accept=".stl,.obj,.3mf"
                  ref={input}
                  onChange={(e) => {
                    chooseFiles(e.target.files)
                    e.target.value = ''
                  }}
                />
                <button
                  type="button"
                  disabled={!!busy}
                  className="ws-drop"
                  data-dragging={dragging}
                  onClick={() => input.current?.click()}
                >
                  <FileUp size={20} />
                  <span aria-live="polite">
                    {dragging ? '松开以选择文件' : file ? file.name : '选取、拖入或粘贴模型文件'}
                  </span>
                </button>
                {file && (
                  <div className="ws-line">
                    <small>
                      {file.name.split('.').pop().toUpperCase()} · {(file.size / 1024 / 1024).toFixed(2)} MiB
                    </small>
                    <Button
                      size="small"
                      variant="ghost"
                      icon={X}
                      disabled={!!busy}
                      onClick={() => {
                        setFile(null)
                        setAllowed(false)
                        setError('')
                      }}
                    >
                      移除文件
                    </Button>
                  </div>
                )}
                {file && (
                  <label className="ws-consent">
                    <Checkbox disabled={!!busy} checked={allowed} onCheckedChange={setAllowed} />
                    我有权将此文件上传至本站并按所选方式使用
                  </label>
                )}
              </>
            ) : (
              <>
                <dl>
                  <div>
                    <dt>外形尺寸</dt>
                    <dd>{measure(item)}</dd>
                  </div>
                  <div>
                    <dt>建议耗材</dt>
                    <dd>{item.material}</dd>
                  </div>
                  <div>
                    <dt>来源</dt>
                    <dd>
                      {item.source ? (
                        <a {...external} href={item.source}>
                          {item.author || '原作'} ↗
                        </a>
                      ) : (
                        item.author || 'Printroom'
                      )}{' '}
                      · {item.license}
                    </dd>
                  </div>
                </dl>
                {exceeds && (
                  <div className="ws-error">原尺寸超过当前成型空间，请在打印设置中调整方向或缩放。</div>
                )}
              </>
            )}
            {error && (
              <div className="ws-error" role="alert">
                {error}
              </div>
            )}
            {(!linked || file) && (
              <>
                <small>继续会将模型加入个人模型库，确认提交后才会排队。</small>
                <div className="ws-line">
                  <Button
                    variant="primary"
                    icon={Printer}
                    disabled={!!busy || (linked && !allowed)}
                    loading={busy === 'submit'}
                    onClick={() => useModel('submit')}
                  >
                    设置打印
                  </Button>
                  <Button
                    icon={MessageCircle}
                    disabled={!!busy || (linked && !allowed)}
                    loading={busy === 'chat'}
                    onClick={() => useModel('chat')}
                  >
                    带入对话
                  </Button>
                  {!linked && heart}
                </div>
                <Button
                  variant="ghost"
                  disabled={!!busy || (linked && !allowed)}
                  loading={busy === 'models'}
                  onClick={() => useModel('models')}
                >
                  仅加入模型库
                </Button>
              </>
            )}
            {busy && (
              <Button
                onClick={() => {
                  pending.current?.abort()
                  close()
                }}
              >
                停止并关闭
              </Button>
            )}
            {forget && (
              <Button disabled={!!busy} variant="ghost" onClick={forget}>
                移除已存链接
              </Button>
            )}
          </div>
        </div>
      </DialogPopup>
    </Dialog>
  )
}

export default function Workshop(props) {
  return <WorkshopSession key={props.user.historyId} {...props} />
}

function WorkshopSession(props) {
  const { user, initial, setInitial, notify } = props
  const [remember, setRemember] = useState(() => remembersWorkshop(user.historyId))
  const [library, setLibrary] = useState(() => loadWorkshop(user.historyId))
  const [index, setIndex] = useState(0)
  const [section, setSection] = useState('local')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('')
  const [region, setRegion] = useState('')
  const [detail, setDetail] = useState(null)
  const [add, setAdd] = useState(false)
  const [persisted, setPersisted] = useState(true)
  const [forget, setForget] = useState(false)
  const all = new Map([...makerModels, ...localModels].map((item) => [item.id, item]))
  for (const link of library.links) {
    const item = all.get(link.id)
    all.set(link.id, {
      ...(item || link),
      title: link.title === 'MakerWorld #' + link.modelId && item ? item.title : link.title,
      category: '我的链接',
    })
  }
  const byId = (ids) => ids.map((id) => all.get(id)).filter(Boolean)
  const maker = [...new Set([...library.links, ...makerModels].map((x) => x.id))]
  const base = {
    local: localModels,
    maker: byId(maker),
    stars: byId(library.favorites),
    recent: byId(library.recent),
  }[section]
  const parsed = parseMakerLink(query)
  const pastedAddress = /https?:\/\//i.test(query)
  const selected = base.filter(
    (item) =>
      (!region || region === item.region) &&
      (!filter || item.category === filter) &&
      (parsed ? parsed.id === item.id : matchesModel(item, query)),
  )
  function store(next) {
    setLibrary(next)
    const ok = saveWorkshop(user.historyId, next, remember)
    setPersisted(ok)
    if (!ok) setRemember(remembersWorkshop(user.historyId))
  }
  function retain(enabled) {
    const ok = setWorkshopRetention(user.historyId, library, enabled)
    setRemember(ok ? enabled : remembersWorkshop(user.historyId))
    if (!ok) notify('无法更改保留设置，请检查浏览器的存储权限。', 'error')
    else setPersisted(true)
  }
  function toggle(id) {
    if (!library.favorites.includes(id) && library.favorites.length >= 128) {
      notify('已收藏 128 件作品。请先取消部分收藏。', 'error')
      return
    }
    const favorites = library.favorites.includes(id)
      ? library.favorites.filter((x) => x !== id)
      : promote(library.favorites, id, 128)
    store({ ...library, favorites })
    if (!library.favorites.includes(id)) notify('已加入收藏')
  }
  function open(item, current = library) {
    setDetail(item)
    store({ ...current, recent: promote(current.recent, item.id, 30) })
  }
  useEffect(() => {
    const id = initial?.workshopModelId
    if (!id) return
    const model = localModels.find((m) => m.id === id)
    if (model) open(model)
    setInitial((prev) => ({ ...prev, workshopModelId: undefined }))
  }, [initial?.workshopModelId])
  function reset(key) {
    setSection(key)
    setFilter('')
    setRegion('')
    setQuery('')
  }
  function save(item) {
    if (library.links.length >= 100 && !library.links.some((x) => x.id === item.id)) {
      notify('已保存 100 条链接。请先移除不再需要的链接。', 'error')
      return
    }
    const links = [item, ...library.links.filter((x) => x.id !== item.id)]
    setAdd(false)
    reset('maker')
    const listed = all.get(item.id)
    const chosen = listed
      ? { ...listed, title: item.title === 'MakerWorld #' + item.modelId ? listed.title : item.title }
      : item
    open(chosen, { ...library, links })
  }
  function remove() {
    const id = detail.id
    const known = makerModels.some((m) => m.id === id)
    store({
      ...library,
      links: library.links.filter((x) => x.id !== id),
      ...(!known && {
        favorites: library.favorites.filter((x) => x !== id),
        recent: library.recent.filter((x) => x !== id),
      }),
    })
    setDetail(null)
    setForget(false)
    notify('已移除链接')
  }
  const online = section === 'maker'
  const featured = section === 'local' && !filter && !query.trim() && localModels.length > 1
  const list = featured ? selected.filter((item) => item !== localModels[index]) : selected
  const compact = list.some((item) => item.url)
  const heart = (item) => <HeartButton item={item} library={library} toggle={toggle} />
  const categories = [...new Set(base.map((m) => m.category))]
  return (
    <div className="ws">
      <header className="ws-top">
        <h1>创意工坊</h1>
        <SearchBar
          className="ws-search"
          aria-label="搜索工坊"
          placeholder={online ? '搜索精选或粘贴模型链接' : '搜索名称、分类或材料'}
          value={query}
          maxLength={2048}
          onInputChange={setQuery}
        />
        <Button icon={CirclePlus} onClick={() => setAdd(true)}>
          添加链接
        </Button>
      </header>
      <Tabs className="ws-tabs" variant="point" items={sections} activeKey={section} onChange={reset} />
      {!persisted && <div role="status">暂时无法保存，收藏和记录仅在本页可用。</div>}
      {parsed && (
        <Button variant="secondary" icon={Link2} onClick={() => setAdd(true)}>
          保存并查看 {site(parsed)}
        </Button>
      )}
      {online && (
        <Block className="ws-sites" variant="filled">
          <div>
            <strong>
              <Globe size={17} />
              MakerWorld 精选
            </strong>
            <small>站内查找已收录的作品。更多模型可到原站搜索，下载后回这里导入。</small>
          </div>
          <div className="ws-line">
            {Object.entries(regions).map(([id, label]) => (
              <Button
                key={id}
                href={makerSearch(pastedAddress ? '' : query, id)}
                {...external}
                icon={ArrowUpRight}
                iconPosition="end"
              >
                {label}搜索
              </Button>
            ))}
          </div>
        </Block>
      )}
      {featured && <Featured open={open} index={index} setIndex={setIndex} />}
      {section !== 'local' && (
        <div className="ws-line">
          <label className="ws-consent">
            <Checkbox checked={remember} onCheckedChange={retain} />
            在此设备保留收藏、链接和最近记录 30 天
          </label>
          <small>{remember ? '从最后一次更新起算' : '默认仅在当前标签页保留'}</small>
          {section === 'recent' && base.length > 0 && (
            <Button size="small" variant="ghost" onClick={() => store({ ...library, recent: [] })}>
              清空记录
            </Button>
          )}
        </div>
      )}
      {base.length > 0 && (
        <div className="ws-filters">
          {['', ...categories].map((key) => (
            <Button
              key={key}
              size="small"
              shape="round"
              aria-pressed={filter === key}
              variant={filter === key ? 'primary' : 'ghost'}
              onClick={() => {
                setFilter(key)
                if (!key) setRegion('')
              }}
            >
              {key || '全部'}
            </Button>
          ))}
          {online && (
            <div className="ws-region">
              {Object.entries(regions).map(([id, label]) => (
                <Button
                  key={id}
                  size="small"
                  variant={region === id ? 'secondary' : 'ghost'}
                  aria-pressed={region === id}
                  onClick={() => setRegion(region === id ? '' : id)}
                >
                  {label}
                </Button>
              ))}
            </div>
          )}
        </div>
      )}
      <span className="sr-only" role="status">
        {selected.length} 件作品
      </span>
      {list.length ? (
        <Grid className={compact ? 'ws-grid ws-market' : 'ws-grid'} gap={18} rows={4}>
          {list.map((item) => {
            const Icon = (item.source && modelIcons[item.modelId]) || Link2
            return (
              <article key={item.id} className={'ws-card ' + (item.url ? 'ws-ref' : '')}>
                <EntityCard
                  image={item.url ? <Icon size={22} strokeWidth={1.75} /> : item.image}
                  layout={compact ? 'horizontal' : 'vertical'}
                  subtitle={
                    item.url
                      ? regions[item.region] + ' · ' + attribution(item)
                      : compact
                        ? '站内模型 · ' + item.material
                        : undefined
                  }
                  description={item.url ? item.description : compact ? measure(item) : undefined}
                  imageAlt=""
                  title={item.title}
                  classNames={{ image: 'ws-cover', body: 'ws-body', title: 'ws-title' }}
                  className="ws-tile"
                  meta={
                    compact ? (
                      <span className="ws-open">
                        {item.url ? '查看与导入' : '查看模型'} <ChevronRight size={14} />
                      </span>
                    ) : (
                      item.material + ' · ' + measure(item)
                    )
                  }
                  onClick={() => open(item)}
                />
                {heart(item)}
              </article>
            )
          })}
        </Grid>
      ) : (
        <div className="ws-empty">
          {section === 'recent' ? <History /> : section === 'stars' ? <Heart /> : <Box />}
          <strong>
            {base.length ? '没有匹配的作品' : section === 'recent' ? '还没有浏览记录' : '还没有收藏'}
          </strong>
          <Button onClick={() => reset(base.length ? section : 'local')}>
            {base.length ? '清除筛选' : '浏览站内模型'}
          </Button>
        </div>
      )}
      {add && (
        <SaveLink remember={remember} preset={parsed ? query : ''} save={save} close={() => setAdd(false)} />
      )}
      {detail && (
        <ModelDetail
          item={detail}
          close={() => {
            setDetail(null)
            setForget(false)
          }}
          heart={heart(detail)}
          forget={library.links.some((x) => x.id === detail.id) ? () => setForget(true) : null}
          props={props}
        />
      )}
      {forget && (
        <Dialog open onOpenChange={setForget}>
          <DialogPopup className="ws-popup ws-link">
            <DialogTitle>移除此链接？</DialogTitle>
            <DialogDescription>移除保存的链接，已导入的模型仍保留在模型库里。</DialogDescription>
            <div className="ws-line">
              <Button onClick={() => setForget(false)}>取消</Button>
              <Button variant="destructive" onClick={remove}>
                确认移除
              </Button>
            </div>
          </DialogPopup>
        </Dialog>
      )}
    </div>
  )
}
