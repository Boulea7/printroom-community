/*! Printroom chat controls. Beautiful UI GlideMenu, ToolLogo (https://www.beautifului.dev/r/tool-logo.json),
 * ContextCards (via ChatParts)
 * (Shane Levine, 2026), coss Toolbar, Menu & Dialog (coss.com and Origin UI, 2025),
 * Arc UI copy-button · lib/use-copy-feedback.ts (Elia Kuratli, 2026),
 * affectUI Badge (Florian Höller, 2026).
 * See ../ui/LICENSE.{beautiful-ui,coss,arc,affect}. All MIT.
 * https://uiarc.dev/r/copy-button.json · useCopyFeedback imported directly.
 * The clipboard fallback selects the visible, editable local preview.
 */
import { useCopyFeedback } from '../upstream/arc/use-copy-feedback'
import { useEffect, useRef, useState } from 'react'
import {
  Archive,
  ArrowDownToLine,
  ArrowLeft,
  ArrowUpRight,
  Blocks,
  Cloud,
  Terminal,
  Pencil,
  Pin,
  PinOff,
  Check,
  ChevronDown,
  CircleDashed,
  Copy,
  Download,
  Ellipsis,
  GitBranch,
  Info,
  Menu as MenuIcon,
  RefreshCw,
  Share,
  ShieldCheck,
  Trash2,
  FileText,
  FileJson,
  ImageDown,
  Printer,
} from 'lucide-react'
import { Badge } from '../upstream/affect/badge'
import { ToolLogo } from '../upstream/beautiful/raw/components/atoms/ToolLogo'
import { createPortal } from 'react-dom'
import Flex from '@lobehub/ui/es/Flex/FlexBasic'
import Text from '@lobehub/ui/es/Text/Text'
import ChatHeader from '@lobehub/ui/es/chat/ChatHeader/ChatHeader'
import ChatHeaderTitle from '@lobehub/ui/es/chat/ChatHeader/ChatHeaderTitle'
import ActionIcon from '@lobehub/ui/es/ActionIcon/ActionIcon'
import Segmented from '@lobehub/ui/es/Segmented/Segmented'
import PrintMark from '../ui/PrintMark'
import GlideMenu from '../upstream/beautiful/raw/components/primitives/GlideMenu'
import { useMediaQuery } from '../upstream/coss/hooks/use-media-query'
import { Toolbar as ToolbarRoot, ToolbarButton } from '../upstream/coss/ui/toolbar'
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuTrigger,
  MenuRadioGroup,
  MenuRadioItem,
} from '../upstream/coss/ui/menu'
import { Dialog, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from '../upstream/coss/ui/dialog'
import { Tooltip, TooltipTrigger, TooltipContent } from '../upstream/coss/ui/tooltip'
import { Button } from '../upstream/coss/ui/button'
import { Textarea } from '../upstream/coss/ui/textarea'
import { Context } from '../ui/ChatParts'
import './Toolbar.css'

// Pick only message text, then mask common sensitive patterns before manual review.
function previewTurns(messages) {
  return messages.flatMap(({ role, content }) => {
    if (!['assistant', 'user'].includes(role) || typeof content !== 'string' || !content.trim()) return []
    const text = content
      .replace(
        /-----BEGIN [^-\n]*PRIVATE KEY-----[\s\S]*?(?:-----END [^-\n]*PRIVATE KEY-----|$)/gi,
        '[已隐藏密钥]',
      )
      .replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '')
      .split(/\r?\n/)
      .map((line) => {
        if (
          /(?:Bearer\s+|\b(?:gho|github_pat|AIza)[\w-]{20,}|\b(?:sk-|gh[pousr]_)[\w-]{12,}|otpauth:|PRIVATE KEY|(?:password|api[_ -]?key|token|secret|cookie|authorization|邮箱地址|收件地址|身份证|密码|验证码|邀请码|密钥)\s*["']?\s*[:：=是为\s])/i.test(
            line,
          )
        )
          return '[已隐藏可能敏感的内容]'
        return line
          .replace(
            /(?:[a-z][\w+.-]{0,24}:\/\/|\/api\/|\/Users\/|\/home\/|[a-z]:\\|data:[a-z]+\/)[^\s]+/gi,
            '[已隐藏地址]',
          )
          .replace(/[\w.+%-]{1,128}@[\w.-]{1,253}\.[a-z]{2,}/gi, '[已隐藏邮箱]')
          .replace(/(?<!\d)(?:\+?86[ -]?)?1[3-9]\d[ -]?\d{4}[ -]?\d{4}(?!\d)/g, '[已隐藏手机]')
          .replace(/(?<!\d)(?:\d{1,3}\.){3}\d{1,3}(?::\d{1,5})?(?!\d)/g, '[已隐藏地址]')
      })
      .join('\n')
    return [{ role, content: text.trim() }]
  })
}
function previewText(turns) {
  return turns.map(({ role, content }) => (role === 'user' ? '我' : '助手') + '\n' + content).join('\n\n')
}
// Keep headings readable without letting captured Markdown images, HTML or
// reference links trigger requests when the downloaded file is opened.
function markdownText(value) {
  const lines = value.replace(/\r\n?/g, '\n').split('\n')
  return (
    '# Printroom · 打印对话\n\n' +
    lines
      .map((line, i) => {
        if ((i === 0 || lines[i - 1] === '') && ['我', '助手'].includes(line)) return '## ' + line + '\n'
        return (
          line
            .replace(/([\\`*_{}\[\]()#+.!|~=-])/g, '\\$1')
            .replaceAll('&', '&amp;')
            .replaceAll('<', '&lt;')
            .replaceAll('>', '&gt;') + '  '
        )
      })
      .join('\n') +
    '\n'
  )
}
function download(address, format) {
  const link = document.createElement('a')
  link.href = address
  link.download = 'printroom-' + new Date().toISOString().slice(0, 10) + '.' + format
  link.click()
  setTimeout(() => URL.revokeObjectURL(address), 30000)
}

// Only this isolated, text-only card is rasterized. No application DOM,
// thumbnails, remote fonts, generated Markdown or conversation metadata.
const imageLimit = 16000
function ExportCard({ value, turns, node }) {
  return createPortal(
    <div aria-hidden="true" className="ctb-offstage">
      <div ref={node} className="ctb-poster" data-theme="light">
        <Flex gap={26} style={{ padding: 38, boxSizing: 'border-box', width: '100%' }}>
          <Flex horizontal align="center" justify="space-between">
            <Text fontSize={24} strong>
              Printroom
            </Text>
            <Text fontSize={15} type="secondary">
              打印对话
            </Text>
          </Flex>
          {value === previewText(turns) ? (
            turns.map(({ role, content }, i) => (
              <Flex key={i} gap={6} className="ctb-post-turn" data-role={role}>
                <Text strong fontSize={15}>
                  {role === 'user' ? '我' : '助手'}
                </Text>
                <Text className="ctb-post-text" fontSize={19} lineHeight={1.7}>
                  {content}
                </Text>
              </Flex>
            ))
          ) : (
            <Text className="ctb-post-text" fontSize={19} lineHeight={1.7}>
              {value}
            </Text>
          )}
        </Flex>
      </div>
    </div>,
    document.body,
  )
}

function SharePreview({ messages, temporary }) {
  const [sources] = useState(() => {
    const reply = messages.findLast(
      (m) => m.role === 'assistant' && typeof m.content === 'string' && m.content.trim(),
    )
    return {
      完整对话: previewTurns(messages),
      ...(reply ? { 最近回复: previewTurns([reply]) } : {}),
    }
  })
  const [drafts, setDrafts] = useState(() =>
    Object.fromEntries(Object.entries(sources).map(([scope, turns]) => [scope, previewText(turns)])),
  )
  const [scope, setScope] = useState('完整对话')
  const value = drafts[scope]
  const area = useRef(null)
  const poster = useRef(null)
  const [capturing, setCapturing] = useState(false)
  const [imageStatus, setImageStatus] = useState('')
  useEffect(() => {
    if (!capturing) return
    let cancelled = false
    const tooLong = '内容过长，无法完整生成长图。请缩短文字或改用 PDF。'
    async function capture() {
      if (value.length > imageLimit) return tooLong
      const card = poster.current
      const { snapdom } = await import('@zumer/snapdom')
      if (cancelled || !card?.isConnected) return
      const width = card.offsetWidth,
        height = card.offsetHeight
      if (
        !width ||
        !height ||
        card.scrollWidth > width ||
        card.scrollHeight > height ||
        width > 720 ||
        height > 7600 ||
        width * height > 5200000
      )
        return tooLong
      const blob = await snapdom.toBlob(card, {
        type: 'png',
        embedFonts: false,
        cache: 'disabled',
        backgroundColor: '#fff',
        scale: 1,
        dpr: height <= 3800 ? 2 : 1,
      })
      if (cancelled || !card.isConnected) return
      if (!blob?.size || blob.type !== 'image/png') throw Error('image')
      download(URL.createObjectURL(blob), 'png')
      return '长图已生成。'
    }
    capture()
      .catch(() => '未能生成长图，请重试或下载文本。')
      .then((status) => {
        if (!cancelled) {
          setCapturing(false)
          setImageStatus(status)
        }
      })
    return () => {
      cancelled = true
    }
  }, [capturing, value])

  const { copy, state, reset } = useCopyFeedback()
  function save(format) {
    const md = format === 'md'
    // Edited text cannot be split into trusted roles. Preserve exactly the reviewed text instead.
    const json = format === 'json'
    const payload = value === previewText(sources[scope]) ? { turns: sources[scope] } : { text: value }
    const address = URL.createObjectURL(
      new Blob(
        [json ? JSON.stringify({ version: 1, ...payload }, null, 2) : md ? markdownText(value) : value],
        {
          type: json
            ? 'application/json;charset=utf-8'
            : md
              ? 'text/markdown;charset=utf-8'
              : 'text/plain;charset=utf-8',
        },
      ),
    )
    download(address, format)
  }
  return (
    <>
      <DialogHeader>
        <DialogTitle>分享对话文字</DialogTitle>
      </DialogHeader>
      <DialogPanel className="ctb-sheet">
        <p>
          已尝试隐藏敏感信息，请再检查。只导出当前版本，不附模型或其他分支。编辑后 JSON
          将保存为文本字段。打印时可关闭浏览器页眉页脚。
        </p>
        {temporary && <p>临时对话的副本仍可留在剪贴板、下载目录或打印记录中。</p>}
        {Object.keys(drafts).length > 1 && (
          <div className="ctb-range bui-theme" role="group" aria-label="分享范围">
            <Segmented
              block
              disabled={capturing}
              options={Object.keys(drafts)}
              value={scope}
              onChange={(next) => {
                reset()
                setImageStatus('')
                setScope(next)
              }}
            />
          </div>
        )}
        <Textarea
          aria-label="分享前编辑对话"
          ref={area}
          value={value}
          className="ctb-preview"
          spellCheck={false}
          readOnly={capturing}
          onChange={(e) => {
            reset()
            setImageStatus('')
            setDrafts({ ...drafts, [scope]: e.target.value })
          }}
        />
        {capturing && value.length <= imageLimit && (
          <ExportCard value={value} turns={sources[scope]} node={poster} />
        )}
        <div className="ctb-actions">
          <Button
            variant="outline"
            aria-label="下载文本文件"
            disabled={!value.trim() || capturing}
            onClick={() => save('txt')}
          >
            <FileText />
            TXT
          </Button>
          <Button
            variant="outline"
            aria-label="下载 Markdown 文件"
            disabled={!value.trim() || capturing}
            onClick={() => save('md')}
          >
            <Download />
            Markdown
          </Button>
          <Button
            variant="outline"
            aria-label="下载 JSON 文件"
            disabled={!value.trim() || capturing}
            onClick={() => save('json')}
          >
            <FileJson />
            JSON
          </Button>
          <Button
            variant="outline"
            aria-label="下载 PNG 长图"
            disabled={!value.trim() || capturing}
            onClick={() => {
              reset()
              setImageStatus('')
              setCapturing(true)
            }}
          >
            <ImageDown />
            {capturing ? '生成中…' : 'PNG 长图'}
          </Button>
          <Button
            variant="outline"
            aria-label="打印预览或另存为 PDF"
            disabled={!value.trim() || capturing}
            onClick={() => window.print()}
          >
            <Printer />
            打印 / PDF
          </Button>
          <Button
            disabled={!value.trim() || capturing}
            onClick={async () => {
              setImageStatus('')
              if (!(await copy(value))) {
                area.current?.focus()
                area.current?.select()
              }
            }}
          >
            {state === 'copied' ? (
              <>
                <Check />
                已复制
              </>
            ) : (
              <>
                <Copy />
                复制文字
              </>
            )}
          </Button>
        </div>
        {createPortal(
          <article className="ctb-print">
            <h1>Printroom · 打印对话</h1>
            <div>{value}</div>
          </article>,
          document.body,
        )}
        <span role="status">
          {capturing
            ? '正在生成长图…'
            : imageStatus
              ? imageStatus
              : state === 'error'
                ? '未能写入剪贴板，请手动复制选中文字。'
                : state === 'copied'
                  ? '已复制到剪贴板。'
                  : ''}
        </span>
      </DialogPanel>
    </>
  )
}

function assistantDetail(id, codexMode) {
  if (id === 'local') return '规则查询、建模和调参，文字留在工作台'
  if (id === 'codex')
    return codexMode === 'cli'
      ? '本机 CLI 调用官方 Codex，文字和摘要联网处理'
      : codexMode === 'api'
        ? '通过 OpenAI API 处理'
        : '通过机主启用的 Codex 处理'
  if (id === 'claude') return '通过 Anthropic API 处理'
  return '使用站点已配置的助手'
}
function ProviderSymbol({ id, codexMode }) {
  const Icon = id === 'local' ? Blocks : id === 'codex' && codexMode === 'cli' ? Terminal : Cloud
  return <Icon size={18} aria-hidden />
}
function Information({ chat }) {
  const { provider, sources, codexMode } = chat
  const providers = chat.providerError ? [] : chat.providers
  return (
    <>
      <DialogHeader>
        <DialogTitle>关于打印助手</DialogTitle>
      </DialogHeader>
      <DialogPanel className="ctb-sheet">
        {providers.map((id) => (
          <div className="ctb-fact" key={id}>
            <strong className="ctb-source">
              <ProviderSymbol id={id} codexMode={codexMode} />
              {sources[id]}
              {id === provider && ' · 使用中'}
            </strong>
            <p>{assistantDetail(id, codexMode)}</p>
          </div>
        ))}
        {!providers.length && <p>尚未取得可用助手列表，请重试连接。</p>}
        <p>
          外部助手会收到问题、同渠道的近期对话、相关模型尺寸与打印环境信息。模型文件不会随文字发送到外部助手。
        </p>
        <p>临时对话不写入本机对话历史。已上传的文件仍在模型库，外部助手的数据处理规则不变。</p>
        <p>草稿需要你确认参数并提交，聊天不会直接开打。</p>
        <a
          className="ctb-github"
          target="_blank"
          rel="noopener noreferrer"
          referrerPolicy="no-referrer"
          href="https://github.com/bambulab/BambuStudio/releases/latest"
        >
          <ToolLogo tool="github" size={17} /> Bambu Studio 正式版 · GitHub <ArrowUpRight size={15} />
        </a>
        <div className="ctb-fact">
          <strong>快捷键</strong>
          <div>
            切换助手 <kbd>⌘ / Ctrl ⇧ M</kbd>
          </div>
          <div>
            分享预览 <kbd>⌘ / Ctrl ⇧ L</kbd>
          </div>
          <div>
            切换临时对话 <kbd>Alt ⇧ T</kbd>
          </div>
        </div>
      </DialogPanel>
    </>
  )
}
function Sheet({ dialog, dismiss, chat }) {
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) dismiss()
      }}
    >
      <DialogPopup className="ctb-popup" closeProps={{ 'aria-label': '关闭' }}>
        {dialog === 'share' ? <SharePreview {...chat} /> : <Information chat={chat} />}
      </DialogPopup>
    </Dialog>
  )
}
function Tool({ label, children, ...props }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <ToolbarButton aria-label={label} className="ctb-icon" {...props}>
            {children}
          </ToolbarButton>
        }
      />
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  )
}
function Rows({ children }) {
  return (
    <GlideMenu
      className="ctb-glide"
      highlightClassName="ctb-highlight"
      rowSelector="[data-slot=menu-item]:not([data-disabled]),[data-slot=menu-radio-item]:not([data-disabled])"
    >
      {children}
    </GlideMenu>
  )
}
export function AssistantMenu({ chat }) {
  const [open, setOpen] = useState(false)
  const [detail, setDetail] = useState(false)
  const info = () => {
    setOpen(false)
    setDetail(true)
  }

  const { provider, providers, sources, setProvider, providerError, retryProvider, busy, codexMode } = chat
  const { refreshingProviders, providerStatus } = chat
  const selected = !providerError && providers.includes(provider) ? provider : ''
  const label = providerError
    ? '连接失败'
    : selected
      ? sources[selected]
      : providers.length
        ? '选择助手'
        : '连接中'
  const active = providerError ? [] : providers
  return (
    <>
      <Menu open={open} onOpenChange={setOpen}>
        <MenuTrigger
          render={
            <button
              type="button"
              className="ctb-provider"
              aria-label={'选择助手 · ' + label}
              aria-keyshortcuts="Meta+Shift+M Control+Shift+M"
            />
          }
        >
          {selected && <ProviderSymbol id={selected} codexMode={codexMode} />}
          <span>{label}</span>
          <ChevronDown size={16} />
        </MenuTrigger>
        <MenuPopup align="end" side="top" className="bui-theme ctb-menu ctb-assistants" sideOffset={6}>
          <Rows>
            <div className="ctb-heading" role="status">
              {refreshingProviders
                ? '正在刷新助手列表…'
                : providerError
                  ? '暂时无法读取助手'
                  : busy
                    ? '当前请求完成后可以切换'
                    : active.length
                      ? providerStatus || '选择助手'
                      : '正在获取助手…'}
            </div>
            <MenuRadioGroup
              value={selected}
              aria-label="可用助手"
              onValueChange={(id) => {
                if (!busy && active.includes(id)) {
                  setProvider(id)
                  setOpen(false)
                }
              }}
            >
              {active.map((id) => (
                <MenuRadioItem key={id} value={id} disabled={!!busy} label={sources[id]}>
                  <span className="ctb-option">
                    <ProviderSymbol id={id} codexMode={codexMode} />
                    <span className="ctb-description">
                      <strong>{sources[id]}</strong>
                      <small>{assistantDetail(id, codexMode)}</small>
                    </span>
                  </span>
                </MenuRadioItem>
              ))}
            </MenuRadioGroup>
            <hr />
            <MenuItem
              closeOnClick={false}
              onClick={retryProvider}
              disabled={!!busy || refreshingProviders || (!active.length && !providerError)}
              aria-busy={!!refreshingProviders}
            >
              <RefreshCw aria-hidden="true" />
              刷新助手列表
            </MenuItem>
            <MenuItem onClick={info}>
              <Info />
              关于打印助手
            </MenuItem>
          </Rows>
        </MenuPopup>
      </Menu>
      {detail && <Sheet dialog="info" dismiss={() => setDetail(false)} chat={chat} />}
    </>
  )
}

function Topic({ chat }) {
  const { title, messages, locate, temporary } = chat
  const questions = messages.filter((m) => m.role === 'user')
  const label = temporary ? '临时对话' : title || '新对话'
  const heading = <ChatHeaderTitle title={<bdi title={label}>{label}</bdi>} />
  if (!questions.length) return heading
  return (
    <Menu>
      <MenuTrigger className="ctb-topic" aria-label={'对话目录 · ' + label}>
        {heading}
        <ChevronDown aria-hidden size={14} />
      </MenuTrigger>
      <MenuPopup align="start" className="bui-theme ctb-menu ctb-outline" sideOffset={6}>
        <div className="ctb-heading">对话目录 · {questions.length} 个问题</div>
        {questions.map((q, i) => (
          <MenuItem key={q.key} onClick={() => locate(q.key)}>
            <span className="ctb-index">{i + 1}</span>
            <bdi>{q.content || '模型附件'}</bdi>
          </MenuItem>
        ))}
      </MenuPopup>
    </Menu>
  )
}

// Lobe UI ChatHeader slots and title. Keep Base UI roving focus on right-side controls.
function Header({ mobile, logo, nav, actions }) {
  return (
    <ChatHeader
      className="ctb-bar"
      data-slot="toolbar"
      paddingInline={mobile ? 6 : 16}
      gaps={{ left: mobile ? 4 : 8, right: 4 }}
      gap={mobile ? 4 : 12}
      styles={{
        left: { paddingInline: 0, minWidth: 0 },
        right: { overflow: 'visible' },
      }}
      left={
        <>
          {nav}
          {logo}
        </>
      }
      right={
        <ToolbarRoot className="ctb-tools" aria-label="对话工具">
          {actions}
        </ToolbarRoot>
      }
    />
  )
}

export default function Toolbar({ chat }) {
  const {
    mobile,
    drawer,
    setDrawer,
    temporary,
    newChat,
    busy,
    empty,
    current,
    setAction,
    context,
    navigate,
    title,
    action,
    data,
    fork,
    messages,
  } = chat
  const compact = useMediaQuery('(max-width: 430px)')
  const pendingLabel = import.meta.env?.VITE_PRINTROOM_PENDING?.trim()
  const pinned = chat.rows?.find((r) => r.id === current)?.pinned
  const [dialog, show] = useState('')
  const [more, setMore] = useState(false)
  const canShare = !!messages.length && !busy
  function openSheet(type) {
    setMore(false)
    show(type)
  }
  useEffect(() => {
    function shortcuts(event) {
      if (
        event.defaultPrevented ||
        event.repeat ||
        event.isComposing ||
        (event.altKey && event.code !== 'KeyT') ||
        !event.shiftKey ||
        !(event.metaKey || event.ctrlKey || event.altKey) ||
        dialog ||
        drawer ||
        action ||
        more ||
        document.querySelector('[role="dialog"],dialog[open]')
      )
        return
      const selector = document.querySelector('.ctb-provider')
      if (event.code === 'KeyM' && selector && !document.querySelector('[role=menu]:not(.ctb-assistants)')) {
        event.preventDefault()
        selector.focus({ preventScroll: true })
        selector.click()
        return
      }
      if (document.querySelector('[role=menu]')) return
      if (event.code === 'KeyT' && event.altKey && !event.metaKey && !event.ctrlKey && !busy) {
        event.preventDefault()
        newChat(!temporary)
      } else if (event.code === 'KeyL' && canShare) {
        event.preventDefault()
        show('share')
      }
    }
    window.addEventListener('keydown', shortcuts)
    return () => window.removeEventListener('keydown', shortcuts)
  }, [dialog, drawer, action, more, canShare, newChat, busy, temporary])
  const tempLabel = temporary ? '退出临时对话' : '新建临时对话'
  const goBack = () => navigate('submit')
  const locked = !!busy
  return (
    <>
      <Header
        mobile={mobile}
        logo={
          <>
            {!empty && !compact && <PrintMark size={28} />}
            <Topic chat={chat} />
            {temporary && !compact && <Badge className="ctb-indicator">不保存</Badge>}
          </>
        }
        nav={
          <>
            {mobile && (
              <ActionIcon
                className="ctb-icon"
                title="展开对话侧栏"
                aria-label="展开对话侧栏"
                onClick={() => setDrawer(true)}
                icon={MenuIcon}
              />
            )}
            {context?.fromSubmit && !mobile && (
              <ActionIcon
                className="ctb-icon"
                title="返回打印参数"
                aria-label="返回打印参数"
                onClick={goBack}
                disabled={locked}
                icon={ArrowLeft}
              />
            )}
          </>
        }
        actions={
          <>
            {' '}
            <div className="ctb-context">
              <Context data={data} />
              {compact && (
                <span aria-hidden="true" className="ctb-connection">
                  {data.printer?.connected
                    ? '在线'
                    : pendingLabel && pendingLabel.length <= 3
                      ? pendingLabel
                      : '离线'}
                </span>
              )}
            </div>
            {empty || temporary ? (
              <Tool
                label={tempLabel}
                aria-pressed={!!temporary}
                aria-keyshortcuts="Alt+Shift+T"
                disabled={locked}
                onClick={() => newChat(!temporary)}
              >
                <CircleDashed />
              </Tool>
            ) : null}
            {!empty && (
              <Tool label="跳到最新" data-jump="" disabled={!chat.canJump} onClick={chat.latest}>
                <ArrowDownToLine />
              </Tool>
            )}
            {!empty && !compact && !(mobile && temporary) && (
              <Tool
                label="分享对话文字"
                aria-keyshortcuts="Meta+Shift+L Control+Shift+L"
                disabled={!canShare}
                onClick={() => openSheet('share')}
              >
                <Share />
                <span className="ctb-share-label">分享</span>
              </Tool>
            )}
            <Menu open={more} onOpenChange={setMore}>
              <MenuTrigger render={<ToolbarButton className="ctb-icon" aria-label="更多对话操作" />}>
                <Ellipsis />
              </MenuTrigger>
              <MenuPopup align="end" className="bui-theme ctb-menu" sideOffset={6}>
                <Rows>
                  {current && !temporary && (
                    <>
                      <MenuItem
                        disabled={locked}
                        onClick={() => setAction({ kind: 'rename', id: current, title })}
                      >
                        <Pencil />
                        重命名对话
                      </MenuItem>
                      <MenuItem
                        disabled={locked}
                        onClick={() => {
                          const saved = chat.store.pin(current, !pinned)
                          chat.syncHistory()
                          if (!saved) chat.notify('请检查当前浏览器的历史保存设置。', 'error')
                        }}
                      >
                        {pinned ? <PinOff /> : <Pin />}
                        {pinned ? '取消置顶' : '置顶对话'}
                      </MenuItem>
                      <hr />
                    </>
                  )}
                  {context?.fromSubmit && mobile && (
                    <MenuItem onClick={goBack} disabled={locked}>
                      <ArrowLeft />
                      返回打印参数
                    </MenuItem>
                  )}
                  <MenuItem disabled={locked} onClick={() => newChat(!temporary)}>
                    <CircleDashed />
                    {tempLabel}
                  </MenuItem>
                  {!empty && (
                    <>
                      {!temporary && current && (
                        <MenuItem disabled={locked} onClick={() => fork()}>
                          <GitBranch />
                          创建对话分支
                        </MenuItem>
                      )}
                      <MenuItem disabled={!canShare} onClick={() => openSheet('share')}>
                        <Share />
                        复制或导出文字
                      </MenuItem>
                    </>
                  )}
                  <hr />
                  <MenuItem onClick={() => openSheet('info')}>
                    <Info />
                    关于打印助手
                  </MenuItem>
                  <MenuItem onClick={() => setAction({ kind: 'privacy' })}>
                    <ShieldCheck />
                    对话与隐私
                  </MenuItem>
                  {current && !temporary && (
                    <>
                      <hr />
                      <MenuItem
                        disabled={locked}
                        onClick={() => {
                          const saved = chat.store.archive(current, true)
                          chat.syncHistory()
                          if (saved) newChat()
                          else chat.notify('请检查当前浏览器的历史保存设置。', 'error')
                        }}
                      >
                        <Archive />
                        归档对话
                      </MenuItem>
                      <MenuItem
                        variant="destructive"
                        disabled={locked}
                        onClick={() => setAction({ kind: 'delete', id: current, title })}
                      >
                        <Trash2 />
                        删除对话
                      </MenuItem>
                    </>
                  )}
                </Rows>
              </MenuPopup>
            </Menu>
          </>
        }
      />
      {dialog && <Sheet key={dialog} dialog={dialog} dismiss={() => show('')} chat={chat} />}
    </>
  )
}
