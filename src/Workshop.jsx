import LocalFilePreview from './ui/LocalFilePreview'
import { formatFileSize as fileSize } from './model-size.mjs'
import Steps from '@lobehub/ui/es/Steps/index'
import { Collapsible, CollapsibleTrigger, CollapsiblePanel } from './upstream/coss/ui/collapsible'
import { Download, FileText, ChevronDown } from 'lucide-react'
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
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
  House,
  Gamepad2,
  Spool,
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
  Flower2,
  Fish,
  ShoppingBag,
  Footprints,
  LampDesk,
  Watch,
  Bone,
  FileUp,
  Globe,
  Heart,
  History,
  Link2,
  MessageCircle,
  SlidersHorizontal,
  Check,
  Ruler,
  Printer,
  ScanLine,
  Smartphone,
} from 'lucide-react'
import { Dialog, DialogPopup, DialogTitle, DialogDescription } from './upstream/coss/ui/dialog'
import { Checkbox } from './upstream/coss/ui/checkbox'
import { Input } from './upstream/coss/ui/input'
import { Select, SelectItem, SelectTrigger, SelectPopup, SelectValue } from './upstream/coss/ui/select'
import { useCopyToClipboard } from './upstream/coss/hooks/use-copy-to-clipboard'
import {
  fitsVolume,
  makerKeyword,
  readMakerPaste,
  relatedModels,
  searchModels,
  workshopCollection,
  workshopRoute,
} from './workshop/search.mjs'
import { showcaseChecklist } from './workshop/showcase.mjs'
import { localModels } from './workshop/catalog.mjs'
import { FileSourceDetails } from './workshop/SourceDetails'
import { importWorkshop, validateFile } from './workshop/import.mjs'
import {
  makerModels,
  makerSearch,
  parseMakerLink,
  loadWorkshop,
  editWorkshop,
  workshopStorageChanged,
  pendingMaker,
  setPendingMaker,
  sourceRecord,
  remembersWorkshop,
} from './workshop/makerworld.mjs'
import './Workshop.css'

const OpenCatalog = lazy(() => import('./workshop/OpenCatalog'))
const LocalPreview = lazy(() => import('./workshop/LocalPreview'))
const external = { target: '_blank', rel: 'noopener noreferrer', referrerPolicy: 'no-referrer' }
const sections = [
  { key: 'all', label: '全部' },
  {
    key: 'local',
    label: (
      <span>
        站内<span className="ws-tab-extra">模型</span>
      </span>
    ),
  },
  { key: 'maker', label: 'MakerWorld' },
  {
    key: 'open',
    label: (
      <span>
        <span className="ws-tab-extra">开放</span>馆藏
      </span>
    ),
  },
  {
    key: 'stars',
    label: (
      <>
        <Heart size={16} aria-hidden />
        <span className="ws-tab-label">收藏</span>
      </>
    ),
  },
  {
    key: 'recent',
    label: (
      <>
        <History size={16} aria-hidden />
        <span className="ws-tab-label">最近</span>
      </>
    ),
  },
]
const regions = { cn: '中国站', global: '国际站' }
const categoryIcons = {
  'H3C 展示': Printer,
  耗材: Spool,
  校准: ScanLine,
  理线: Cable,
  收纳: PackageOpen,
  工具: PencilRuler,
  支架: FoldHorizontal,
  家居: House,
  玩具: Gamepad2,
  桌面: Rows3,
  数码: HardDrive,
}
const modelIcons = {
  3210394: Flower2,
  3197858: Fish,
  3201189: ShoppingBag,
  3196794: Footprints,
  3187707: LampDesk,
  3177416: Watch,
  3197779: Bone,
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
      'www.reddit.com': 'Reddit',
      'bambulab.cn': '拓竹',
      'blog.adafruit.com': 'Adafruit',
      '3dgo.app': '3DGO',
      'cults3d.com': 'Cults3D',
    }[host] || host
  )
}
const measure = (item) => item.dimensions.map((n) => Number(n.toFixed(1))).join(' × ') + ' mm'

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
  const shared = readMakerPaste(link)
  const parsed = shared && parseMakerLink(shared.url, title)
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
              type="text"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              maxLength={2048}
              value={link}
              onPaste={(event) => {
                const shared = readMakerPaste(event.clipboardData.getData('text/plain'))
                if (shared) {
                  event.preventDefault()
                  setLink(shared.url)
                  setError('')
                }
              }}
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
              placeholder="例如，折叠手机架…"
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

function SourceNote({ item, file }) {
  const [note, setNote] = useState('')
  function save() {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(
      new Blob(['\uFEFF', sourceRecord(item, file, note)], { type: 'text/plain;charset=utf-8' }),
    )
    a.download = item.id + '.txt'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 30000)
  }
  return (
    <Collapsible className="ws-note">
      <CollapsibleTrigger className="ws-disclosure">
        <FileText size={15} /> 留存原作与许可信息（可选） <ChevronDown size={14} />
      </CollapsibleTrigger>
      <CollapsiblePanel>
        <div className="ws-note-fields">
          <Input
            aria-label="许可备注"
            maxLength={300}
            placeholder="原作页注明的作者与许可条件"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <div className="ws-line">
            <Button size="small" icon={Download} onClick={save}>
              下载来源记录
            </Button>
            <small>仅保存到本机，备注不随模型上传。</small>
          </div>
        </div>
      </CollapsiblePanel>
    </Collapsible>
  )
}

function ShowcaseCheck({ item, materials }) {
  const kit = showcaseChecklist(item, materials)
  if (!kit) return null
  return (
    <details className="ws-kit">
      <summary>
        <PackageOpen size={16} aria-hidden />
        H3C 备料清单
        <ChevronDown size={15} aria-hidden />
      </summary>
      {kit.rows.length > 0 && (
        <ul>
          {kit.rows.map(({ label, status }) => (
            <li key={label}>
              <span>{label}</span>
              <span>{status}</span>
            </li>
          ))}
        </ul>
      )}
      <p>{kit.check}</p>
      <small>
        {kit.rows.length
          ? '只比对共享库存中列出的系列。请另核色号、单卷余量和上盘情况。'
          : '电机与五金请按原作另行核对。'}
        导入几何文件不会带入原配色和分盘。
      </small>
    </details>
  )
}

function ModelDetail({ item, close, heart, forget, props, open, returning, markPending }) {
  const [selection, setSelection] = useState(0)
  const drop = useRef(null)
  const [preview, setPreview] = useState(false)
  const [file, setFile] = useState(null)
  const [localFile, setLocalFile] = useState(null)
  const previewTrigger = useRef(null)
  const [allowed, setAllowed] = useState(false)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [dragging, setDragging] = useState(false)
  const pending = useRef(null)
  const input = useRef(null)
  const linked = !!item.url
  const volume = props.data.catalog?.active?.volume
  const exceeds = !linked && volume && !fitsVolume(item, volume)
  const paired = item.relatedIds?.map((id) => localModels.find((m) => m.id === id)).filter(Boolean)
  const related = paired?.length ? paired : relatedModels(item, localModels, 2)
  const { copyToClipboard, isCopied } = useCopyToClipboard()
  const reference = item.slicingReference
  const canShare = !linked || makerModels.some((model) => model.id === item.id)
  const copyLink = canShare && navigator.clipboard?.writeText && (
    <ActionIcon
      className="ws-copy"
      icon={isCopied ? Check : Link2}
      title={isCopied ? '已复制' : '复制工坊链接'}
      aria-label={isCopied ? '已复制工坊链接' : '复制工坊链接'}
      onClick={() =>
        copyToClipboard(location.origin + location.pathname + '#workshop?id=' + encodeURIComponent(item.id))
      }
    />
  )
  useEffect(() => () => pending.current?.abort(), [])
  function chooseFiles(files) {
    if (!files?.length || pending.current || localFile) return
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
      setSelection((n) => n + 1)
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
      if (linked && (returning || !controller.signal.aborted)) markPending(null, item.id)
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
        initialFocus={linked && returning ? drop : undefined}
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
            <DialogDescription>
              {item.originalTitle && <>原作《{item.originalTitle}》 · </>}
              {item.author && linked ? '@' + item.author + ' · ' : ''}
              {item.description}
            </DialogDescription>
            {linked ? (
              <>
                <ShowcaseCheck item={item} materials={props.data.materials} />
                <Steps
                  className="ws-steps"
                  orientation="vertical"
                  aria-label="从 MakerWorld 导入"
                  items={[
                    {
                      title: '在原站下载模型',
                      description: (
                        <>
                          <p>请核对作者许可、适用机型和配置，下载后回到本页。</p>
                          <div className="ws-line">
                            <Button
                              variant={returning || file ? 'secondary' : 'primary'}
                              href={item.url}
                              {...external}
                              icon={ExternalLink}
                              iconPosition="end"
                              onClick={() => {
                                markPending(item)
                              }}
                            >
                              打开原作
                            </Button>
                            {item.source && (
                              <a {...external} href={item.source}>
                                {item.category === 'H3C 展示' ? '拓竹案例' : '链接出处'}
                              </a>
                            )}
                            {heart}
                            {copyLink}
                          </div>
                        </>
                      ),
                    },
                    {
                      title: '导入已下载的模型',
                      description: (
                        <>
                          <p>STL、OBJ 或纯几何 3MF，最大 80 MiB。切片指令和 G-code 无法导入。</p>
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
                            ref={drop}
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
                                {file.name.split('.').pop().toUpperCase()} · {fileSize(file.size)}
                              </small>
                              <Button
                                size="small"
                                variant="secondary"
                                disabled={!!busy}
                                onClick={(event) => {
                                  previewTrigger.current = event.currentTarget
                                  setLocalFile(file)
                                }}
                              >
                                本机预览
                              </Button>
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
                          {file && localFile === file && (
                            <LocalFilePreview
                              file={file}
                              trigger={previewTrigger}
                              volume={volume}
                              onClose={() => setLocalFile(null)}
                            />
                          )}
                          {file && <FileSourceDetails file={file} />}
                          {file && <SourceNote key={selection} item={item} file={file} />}
                        </>
                      ),
                    },
                  ]}
                />
                {file && (
                  <label className="ws-consent">
                    <Checkbox disabled={!!busy} checked={allowed} onCheckedChange={setAllowed} />
                    我已核对原作和文件，有权上传至本站并按所选方式使用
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
                  {reference && (
                    <div>
                      <dt>原站估算</dt>
                      <dd>
                        约 {reference.minutes} 分钟 · {reference.grams} g
                      </dd>
                    </div>
                  )}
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
                {reference && <small>原站按 0.4 mm 喷嘴、0.2 mm 层高估算。用时和用料以本机切片为准。</small>}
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
                <small>
                  {linked ? '导入会上传完整原件，机主可查看。' : '继续会将模型加入个人模型库。'}
                  确认提交后才会排队。
                </small>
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
                  {!linked && copyLink}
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
            {!file && !busy && related.length > 0 && (
              <div className="ws-related">
                <small>{linked ? '相近的站内模型' : paired?.length ? '配套模型' : '其他同类模型'}</small>
                <div className="ws-line">
                  {related.map((model) => (
                    <Button
                      key={model.id}
                      variant="secondary"
                      size="small"
                      title={measure(model)}
                      aria-label={model.title + ' ' + measure(model)}
                      onClick={() => open(model)}
                    >
                      <img src={model.image} alt="" width="28" height="24" />
                      {model.title}
                    </Button>
                  ))}
                </div>
              </div>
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

// Per-workspace view state expires with the mounted account. Never store a member's
// search, selected file, license notes or consent in a URL or persistent profile.
const views = new WeakMap()
function subscribeRoute(update) {
  window.addEventListener('hashchange', update)
  return () => window.removeEventListener('hashchange', update)
}

export default function Workshop(props) {
  const hash = useSyncExternalStore(subscribeRoute, () => location.hash)
  return (
    <WorkshopSession
      key={props.user.historyId + ':' + hash}
      {...props}
      route={workshopRoute(hash)}
      direct={hash.startsWith('#workshop?')}
    />
  )
}

function WorkshopSession(props) {
  const { user, initial, setInitial, notify, route } = props
  const [remember, setRemember] = useState(() => remembersWorkshop(user.historyId))
  const [library, setLibrary] = useState(() => loadWorkshop(user.historyId))
  const [pendingId, setPendingId] = useState(() => pendingMaker(user.historyId, library.recent))
  const [restore] = useState(() => (props.direct || initial?.workshopModelId ? null : views.get(setInitial)))
  const [index, setIndex] = useState(restore?.index ?? 0)
  const [section, setSection] = useState(restore?.section ?? route.section)
  const [query, setQuery] = useState(restore?.query ?? route.query)
  const [filter, setFilter] = useState(restore?.filter ?? '')
  const [region, setRegion] = useState(restore?.region ?? '')
  const [limits, setLimits] = useState(restore?.limits ?? {})
  const tabs = useRef(restore?.tabs ?? {})
  const snapshot = useRef()
  useLayoutEffect(() => {
    snapshot.current = { query, filter, region, limits, section, index }
  })
  useLayoutEffect(() => {
    const frame = restore?.y && requestAnimationFrame(() => window.scrollTo(0, restore.y))
    return () => {
      if (frame) cancelAnimationFrame(frame)
      views.set(setInitial, { ...snapshot.current, tabs: tabs.current, y: window.scrollY })
    }
  }, [restore, setInitial])
  const [filterOpen, setFilterOpen] = useState(false)
  const [preview, setDetail] = useState(() =>
    [...localModels, ...makerModels].find((model) => model.id === route.id),
  )
  const catalog = props.data.catalog
  const device = catalog?.models?.find((entry) => entry.id === limits.deviceId)
  const [add, setAdd] = useState(false)
  const [persisted, setPersisted] = useState(true)
  const [forget, setForget] = useState(false)
  const { all, maker, stars, recent } = workshopCollection(localModels, makerModels, library)
  // A public ID in the address can resolve to a personal title only after
  // validation against the public catalog. Never pass the title in a URL.
  const detail = preview && (all.get(preview.id) || (!preview.savedLink && preview))
  useEffect(() => {
    const sync = (event) => {
      if (event.type === 'storage' && !workshopStorageChanged(user.historyId, event.key)) return
      const active = remembersWorkshop(user.historyId)
      if (!active && !remember) return
      const next = loadWorkshop(user.historyId)
      setLibrary(next)
      setRemember(active)
      setPersisted(true)
      setPendingId(pendingMaker(user.historyId, next.recent))
      if (preview?.savedLink && !next.links.some((m) => m.id === preview.id)) setForget(false)
    }
    window.addEventListener('storage', sync)
    window.addEventListener('pageshow', sync)
    window.addEventListener('focus', sync)
    return () => {
      window.removeEventListener('storage', sync)
      window.removeEventListener('pageshow', sync)
      window.removeEventListener('focus', sync)
    }
  }, [user.historyId, remember, preview])
  const returning = library.recent.includes(pendingId) && all.get(pendingId)
  function markPending(item, completedId) {
    if (completedId && completedId !== pendingId) return
    if (item && !all.has(item.id)) return // Unsaved pasted URLs stay private.
    if (item) store({ type: 'visit', id: item.id })
    setPendingMaker(user.historyId, item)
    setPendingId(item?.id ?? null)
  }
  const base = { all: [...localModels, ...maker], open: [], local: localModels, maker, stars, recent }[
    section
  ]
  const categories = [
    '',
    ...new Set(base.flatMap((item) => (item.savedLink ? ['我的链接', item.category] : [item.category]))),
  ]
  const category = categories.includes(filter) ? filter : ''
  const parsed = readMakerPaste(query)
  const pastedAddress = /https?:\/\//i.test(query)
  const selected = searchModels(base, { ...limits, query, category, region, volume: device?.volume })
  async function store(action) {
    const next = await editWorkshop(user.historyId, { library, remember, persisted }, action)
    setLibrary(next.library)
    setRemember(next.remember)
    setPersisted(next.persisted)
    if (next.error) {
      notify(next.error, 'error')
      return
    }
    return next.library
  }
  function retain(enabled) {
    store({ type: 'retain', enabled })
  }
  async function toggle(id) {
    const enabled = !library.favorites.includes(id)
    const next = await store({ type: 'star', id, enabled })
    if (next && enabled) notify('已加入收藏')
  }
  function open(item) {
    setDetail(item)
    if (all.has(item.id)) store({ type: 'visit', id: item.id })
  }
  useEffect(() => {
    if (route.id && preview?.id === route.id) store({ type: 'visit', id: route.id })
  }, [route.id])
  useEffect(() => {
    const id = initial?.workshopModelId
    if (!id) return
    const model = localModels.find((m) => m.id === id)
    if (model) open(model)
    setInitial((prev) => ({ ...prev, workshopModelId: undefined }))
  }, [initial?.workshopModelId])
  function changeTab(key) {
    if (section === key) return
    tabs.current[section] = { query, filter, region, limits }
    const next = tabs.current[key]
    setSection(key)
    setFilter(next?.filter ?? '')
    setRegion(next?.region ?? '')
    setLimits(next?.limits ?? {})
    setQuery(
      next?.query ??
        (!personal && !['stars', 'recent', 'open'].includes(key) && !pastedAddress && section !== 'open'
          ? query
          : ''),
    )
  }
  function reset(key, keepQuery = false) {
    setSection(key)
    setFilter('')
    setRegion('')
    setLimits({})
    if (!keepQuery) setQuery('')
  }
  async function save(item) {
    const next = await store({ type: 'save', id: item.id, item })
    if (!next) return
    setAdd(false)
    reset('maker')
    setDetail(workshopCollection(localModels, makerModels, next).all.get(item.id))
  }
  async function remove() {
    const id = detail.id
    if (!(await store({ type: 'remove', id }))) return
    markPending(null, id)
    setDetail(null)
    setForget(false)
    notify('已移除链接')
  }
  const online = section === 'maker'
  const overview = section === 'all'
  const archive = section === 'open'
  const personal = section === 'stars' || section === 'recent'
  const labels = [
    device?.model,
    limits.maxEdge && '最长边 ≤ ' + limits.maxEdge + ' mm',
    limits.material,
    limits.order === 'smallest' && '尺寸从小到大',
  ].filter(Boolean)
  const featured =
    (overview || section === 'local') &&
    !category &&
    !query.trim() &&
    !labels.length &&
    localModels.length > 1
  const list = featured ? selected.filter((item) => item !== localModels[index]) : selected
  const references = overview ? list.filter((item) => item.url) : []
  const primary = overview ? list.filter((item) => !item.url) : list
  const heart = (item) => <HeartButton item={item} library={library} toggle={toggle} />
  const categoryOptions = categories.map((key) => ({ value: key, label: key || '全部用途' }))
  const previewLink = parsed && (all.get(parsed.id) || parsed)
  const isSaved = (id) => library.links.some((x) => x.id === id)
  const externalWord = makerKeyword(query, library.links, category)
  const showExternal = !pastedAddress && (online || (query.trim() && (overview || section === 'local')))
  const grid = (items) =>
    items.length ? <Cards {...{ items, open, heart }} materials={props.data.materials} /> : null
  return (
    <div className="ws">
      <header className="ws-top">
        <h1>创意工坊</h1>
        <SearchBar
          className="ws-search"
          aria-label="搜索工坊"
          placeholder={
            archive ? '用中文或英文搜索馆藏…' : personal ? '搜索名称、类别或编号…' : '搜索模型或粘贴链接…'
          }
          value={query}
          spellCheck={false}
          autoComplete="off"
          maxLength={2048}
          onInputChange={setQuery}
          onPaste={(event) => {
            const shared = readMakerPaste(event.clipboardData.getData('text/plain'))
            if (shared) {
              event.preventDefault()
              reset('maker')
              setQuery(shared.url)
            }
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && !event.nativeEvent.isComposing) setQuery('')
          }}
          onPressEnter={(event) => {
            if (!event.nativeEvent.isComposing && !archive && previewLink) open(previewLink)
          }}
        />
        <Button icon={CirclePlus} onClick={() => setAdd(true)}>
          添加链接
        </Button>
      </header>
      <Tabs className="ws-tabs" variant="point" items={sections} activeKey={section} onChange={changeTab} />
      {returning && (online || overview) && (
        <div className="ws-line ws-handoff">
          <button type="button" className="ws-resume" onClick={() => open(returning)}>
            {returning.title} <span>{site(returning)}</span>
          </button>
          <Button variant="secondary" size="small" icon={FileUp} onClick={() => open(returning)}>
            继续导入
          </Button>
          <ActionIcon icon={X} title="忽略此提醒" aria-label="忽略此提醒" onClick={() => markPending(null)} />
        </div>
      )}
      {!persisted && <div role="status">暂时无法保存，收藏和记录仅在本页可用。</div>}
      {archive ? (
        <Suspense fallback={<small role="status">正在载入馆藏…</small>}>
          <OpenCatalog {...props} query={query} setQuery={setQuery} />
        </Suspense>
      ) : (
        <>
          {previewLink && (
            <Block className="ws-sites" variant="filled">
              <div>
                <strong>
                  <Link2 size={17} />
                  {previewLink.title}
                </strong>
                <small>{site(previewLink)}</small>
              </div>
              <div className="ws-line">
                <Button variant="primary" onClick={() => open(previewLink)}>
                  查看与导入
                </Button>
                {!isSaved(previewLink.id) && <Button onClick={() => setAdd(true)}>保存链接</Button>}
              </div>
            </Block>
          )}
          {pastedAddress && !parsed && (
            <div className="ws-line" role="status">
              请粘贴一条完整的 MakerWorld 模型详情链接。短链接请先在原站展开。
              <Button onClick={() => setQuery('')}>清除链接</Button>
            </div>
          )}
          {online && showExternal && <MakerSearch keyword={externalWord} filtered={!!query.trim()} />}
          {featured && <Featured open={open} index={index} setIndex={setIndex} />}
          {(personal || online) && (
            <div className="ws-line">
              <label className="ws-consent">
                <Checkbox checked={remember} onCheckedChange={retain} />
                在此设备保留收藏、链接和最近记录 30 天
              </label>
              <small>{remember ? '从最后一次更新起算' : '默认仅在当前标签页保留'}</small>
              {section === 'recent' && base.length > 0 && (
                <Button
                  size="small"
                  variant="ghost"
                  onClick={async () => {
                    if (await store({ type: 'clear' })) markPending(null)
                  }}
                >
                  清空记录
                </Button>
              )}
            </div>
          )}
          {!!base.length && !pastedAddress && (
            <div className="ws-controls">
              <div className="ws-filters" role="group" aria-label="按用途筛选">
                {categories.map((key) => (
                  <Button
                    key={key}
                    size="small"
                    shape="round"
                    aria-pressed={category === key}
                    variant={category === key ? 'primary' : 'ghost'}
                    onClick={() => setFilter(key)}
                  >
                    {key || '全部用途'}
                  </Button>
                ))}
              </div>
              <Select items={categoryOptions} value={category} onValueChange={setFilter}>
                <SelectTrigger className="ws-category" aria-label="按用途筛选">
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup alignItemWithTrigger={false}>
                  {categoryOptions.map(({ value, label }) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
              {online ? (
                <div className="ws-region" role="group" aria-label="筛选 MakerWorld 作品">
                  <Button
                    size="small"
                    variant={limits.withProfile ? 'primary' : 'ghost'}
                    aria-pressed={!!limits.withProfile}
                    onClick={() => setLimits({ ...limits, withProfile: !limits.withProfile })}
                  >
                    附配置链接
                  </Button>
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
              ) : (
                <Button
                  icon={SlidersHorizontal}
                  onClick={() => setFilterOpen(true)}
                  variant={labels.length ? 'primary' : 'outline'}
                  aria-haspopup="dialog"
                >
                  尺寸筛选{labels.length ? ' · ' + labels.length : ''}
                </Button>
              )}
            </div>
          )}
          {online && limits.withProfile && !pastedAddress && (
            <div className="ws-line ws-profile-note">
              <small>共 {selected.length} 件附打印配置链接，请到原站核对机型和材料。</small>
              <Button size="small" variant="text" icon={X} onClick={() => setLimits({})}>
                清除配置筛选
              </Button>
            </div>
          )}
          {labels.length > 0 && (
            <div className="ws-line">
              <small>
                {labels.join(' · ')}
                {(device || limits.maxEdge || limits.material) && ' · 不含规格未知的作品'}
              </small>
              <Button size="small" variant="text" icon={X} onClick={() => setLimits({})}>
                清除条件
              </Button>
            </div>
          )}
          <span className="sr-only" role="status">
            {selected.length} 件作品
          </span>
          {primary.length > 0 && !pastedAddress && (
            <>
              {overview && (
                <Heading
                  title="站内模型"
                  count={primary.length + Number(featured)}
                  note="可直接预览和设置打印"
                />
              )}
              {grid(primary)}
            </>
          )}
          {references.length > 0 && !pastedAddress && (
            <>
              <Heading title="MakerWorld" count={references.length} note="到原站下载后导入">
                <Button
                  variant="ghost"
                  size="small"
                  icon={ChevronRight}
                  iconPosition="end"
                  onClick={() => reset('maker', true)}
                >
                  按站点浏览
                </Button>
              </Heading>
              {grid(references)}
            </>
          )}
          {previewLink && !parsed.profileId && selected.some((m) => m.profileId) && (
            <>
              <Heading title="已收录的打印配置" count={selected.filter((m) => m.profileId).length} />
              {grid(selected.filter((m) => m.profileId))}
            </>
          )}
          {!selected.length && !pastedAddress && (
            <div className="ws-empty">
              {section === 'recent' ? <History /> : section === 'stars' ? <Heart /> : <Box />}
              <strong>
                {base.length ? '没有匹配的作品' : section === 'recent' ? '还没有浏览记录' : '还没有收藏'}
              </strong>
              <div className="ws-line">
                <Button onClick={() => reset(base.length ? section : 'all')}>
                  {base.length ? '清除筛选' : '浏览站内模型'}
                </Button>
                {query.trim() && !overview && (
                  <Button variant="secondary" onClick={() => reset('all', true)}>
                    在全部作品中查找
                  </Button>
                )}
              </div>
            </div>
          )}
          {!online && showExternal && <MakerSearch keyword={externalWord} filtered={!!query.trim()} />}
        </>
      )}
      {filterOpen && (
        <SizeFilter
          {...{ catalog, limits }}
          close={() => setFilterOpen(false)}
          apply={(next) => {
            setLimits(next)
            setFilterOpen(false)
          }}
        />
      )}
      {add && (
        <SaveLink remember={remember} preset={parsed?.url || ''} save={save} close={() => setAdd(false)} />
      )}
      {detail && (
        <ModelDetail
          key={detail.id}
          returning={pendingId === detail.id}
          markPending={markPending}
          item={detail}
          close={() => {
            setDetail(null)
            setForget(false)
          }}
          heart={
            all.has(detail.id) ? (
              heart(detail)
            ) : (
              <Button icon={Link2} onClick={() => save(detail)}>
                保存链接
              </Button>
            )
          }
          forget={isSaved(detail.id) ? () => setForget(true) : null}
          props={props}
          open={open}
        />
      )}
      {forget && detail && isSaved(detail.id) && (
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

function Heading({ title, count, note, children }) {
  return (
    <div className="ws-heading">
      <h2>
        {title}
        <span>{count}</span>
      </h2>
      {note && <small>{note}</small>}
      {children}
    </div>
  )
}

function MakerSearch({ keyword, filtered }) {
  return (
    <Block className="ws-sites" variant="filled">
      <div>
        <strong>
          <Globe size={17} />
          {keyword ? '到 MakerWorld 继续搜索' : filtered ? '在 MakerWorld 浏览更多作品' : 'MakerWorld 精选'}
        </strong>
        <small>
          {keyword
            ? '本站只搜已收录作品。下方按钮会把搜索词带到原站。'
            : filtered
              ? '本次搜索只在站内进行。下方按钮不带搜索词。'
              : '本站只展示精选作品。到原站下载后，可在这里导入。'}
        </small>
      </div>
      <div className="ws-line">
        {Object.entries(regions).map(([id, label]) => (
          <Button
            key={id}
            href={makerSearch(keyword, id)}
            {...external}
            icon={ArrowUpRight}
            iconPosition="end"
          >
            {label}搜索
          </Button>
        ))}
      </div>
    </Block>
  )
}

function ReferenceMeta({ item, materials }) {
  const kit = showcaseChecklist(item, materials)
  const pending = kit?.rows.filter((row) => !['有已验收余量', '五色有余量'].includes(row.status)).length
  return (
    <span className="ws-reference-meta">
      {item.profileId && <span>配置 #{item.profileId}</span>}
      {kit && (
        <span>
          H3C · {!kit.rows.length ? '核对配件' : pending ? pending + ' 项备料待核' : '核对单卷余量'}
        </span>
      )}
      <span className="ws-open">
        查看与导入 <ChevronRight size={14} aria-hidden />
      </span>
    </span>
  )
}

function Cards({ items, open, heart, materials }) {
  const compact = items.some((item) => item.url)
  return (
    <Grid className={compact ? 'ws-grid ws-market' : 'ws-grid'} gap={18} rows={4}>
      {items.map((item) => {
        const Icon = (item.source && (modelIcons[item.modelId] || categoryIcons[item.category])) || Link2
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
                item.url ? (
                  <ReferenceMeta item={item} materials={materials} />
                ) : compact ? (
                  <span className="ws-open">
                    查看模型 <ChevronRight size={14} />
                  </span>
                ) : (
                  <span className="ws-spec">
                    <span>{item.material}</span>
                    <span>{measure(item)}</span>
                  </span>
                )
              }
              onClick={() => open(item)}
            />
            {heart(item)}
          </article>
        )
      })}
    </Grid>
  )
}

function SizeFilter({ catalog, limits, apply, close }) {
  const [next, setNext] = useState(limits)
  const available = (catalog?.models || []).map(({ id, model, volume }) => ({
    value: id,
    label: model + ' · ' + volume.join('×') + ' mm' + (id === catalog.activeId ? '（接单）' : ''),
  }))
  const materials = [...new Set(localModels.map((item) => item.material))]
  const update = (key, value) => setNext((prev) => ({ ...prev, [key]: value }))
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close()
      }}
    >
      <DialogPopup className="ws-popup ws-link">
        <DialogTitle>尺寸与材料</DialogTitle>
        <DialogDescription>
          按模型原有方向逐轴比较，未计支撑和避让区。筛选不会更改接单机型，未知规格不计入相应条件。
        </DialogDescription>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            apply({ ...next, maxEdge: next.maxEdge ? Number(next.maxEdge) : null })
          }}
        >
          {!!available.length && (
            <div className="ws-device">
              <span>成型空间</span>
              <Select
                items={[{ value: '', label: '不限机型' }, ...available]}
                value={next.deviceId || ''}
                onValueChange={(value) => update('deviceId', value)}
              >
                <SelectTrigger aria-label="成型空间">
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup alignItemWithTrigger={false} className="ws-devices">
                  <SelectItem value="">不限机型</SelectItem>
                  {available.map(({ value, label }) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            </div>
          )}
          <label>
            最长边上限（mm）
            <Input
              type="number"
              inputMode="decimal"
              min="0.1"
              step="any"
              max="10000"
              value={next.maxEdge ?? ''}
              onChange={(event) => update('maxEdge', event.target.value)}
              placeholder="不限，例如 100…"
            />
          </label>
          <div className="ws-line">
            {[50, 100, 150, 200].map((mm) => (
              <Button
                key={mm}
                size="small"
                aria-pressed={Number(next.maxEdge) === mm}
                variant={Number(next.maxEdge) === mm ? 'primary' : 'secondary'}
                onClick={() => update('maxEdge', Number(next.maxEdge) === mm ? '' : mm)}
              >
                {mm} mm
              </Button>
            ))}
          </div>
          <fieldset className="ws-device">
            <legend>建议耗材</legend>
            <div className="ws-line">
              {['', ...materials].map((item) => (
                <Button
                  key={item}
                  size="small"
                  aria-pressed={(next.material || '') === item}
                  variant={(next.material || '') === item ? 'primary' : 'secondary'}
                  onClick={() => update('material', item)}
                >
                  {item || '不限'}
                </Button>
              ))}
            </div>
          </fieldset>
          <label className="ws-order">
            <Checkbox
              checked={next.order === 'smallest'}
              onCheckedChange={(on) => update('order', on ? 'smallest' : 'relevance')}
            />
            按最长边从小到大排列
          </label>
          <div className="ws-line">
            <Button onClick={() => setNext({})}>重置</Button>
            <Button htmlType="submit" variant="primary" icon={Ruler}>
              应用筛选
            </Button>
          </div>
        </form>
      </DialogPopup>
    </Dialog>
  )
}
