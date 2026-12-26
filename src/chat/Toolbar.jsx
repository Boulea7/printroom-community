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
  Link2,
  Unlink,
  Info,
  PanelLeft,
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
import AssistantAvatar from './AssistantAvatar'
import { topicOutline } from '../chat-history.mjs'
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
import { Checkbox } from '../upstream/coss/ui/checkbox'
import { Input } from '../upstream/coss/ui/input'
import {
  durations,
  previewText,
  memberShareText,
  shareLimit,
  shareOptions,
  sharingBlocked,
} from './share-text.mjs'
import { Textarea } from '../upstream/coss/ui/textarea'
import { Context } from '../ui/ChatParts'
import './Toolbar.css'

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

const shareApi = '/api/shared-conversations'
function requestShare({ api, user }, route, body, signal) {
  return api(shareApi + route, {
    signal,
    headers: { 'X-Printroom-History': user.historyId },
    ...(body && { method: 'POST', body }),
  })
}
const timeLabel = (ms) =>
  new Date(ms).toLocaleString('zh-CN', { hour12: false, dateStyle: 'short', timeStyle: 'short' })

function Revoke({ chat, id, onRemove }) {
  const [step, setStep] = useState('idle')
  const [error, setError] = useState('')
  const lock = useRef(false)
  async function revoke() {
    if (lock.current) return
    lock.current = true
    setStep('busy')
    setError('')
    try {
      await requestShare(chat, '/revoke', { id })
      onRemove(id)
    } catch (e) {
      if (e.status === 404) onRemove(id)
      else {
        setError(e.message)
        setStep('confirm')
      }
    } finally {
      lock.current = false
    }
  }
  if (step === 'idle')
    return (
      <Button variant="outline" onClick={() => setStep('confirm')}>
        <Unlink />
        撤销
      </Button>
    )
  return (
    <Flex gap={6}>
      <p>撤销后，原链接将无法打开。</p>
      <Flex horizontal gap={8}>
        <Button variant="outline" disabled={step === 'busy'} onClick={() => setStep('idle')}>
          取消
        </Button>
        <Button variant="destructive" loading={step === 'busy'} onClick={revoke}>
          确认撤销
        </Button>
      </Flex>
      {error && <span role="alert">{error}</span>}
    </Flex>
  )
}

function ManageShares({ chat }) {
  const [items, setItems] = useState(null)
  const [message, setMessage] = useState('')
  const [round, setRound] = useState(0)
  const { api, user } = chat
  useEffect(() => {
    const ctrl = new AbortController()
    setMessage('')
    setItems(null)
    requestShare({ api, user }, '', null, ctrl.signal)
      .then(({ items }) => {
        if (!ctrl.signal.aborted) setItems(items)
      })
      .catch((e) => {
        if (!ctrl.signal.aborted) setMessage(e.message)
      })
    return () => ctrl.abort()
  }, [api, user.historyId, round])
  function remove(id) {
    setMessage('链接已失效。')
    setItems((prev) => prev?.filter((row) => row.id !== id) ?? null)
  }
  return (
    <>
      <DialogHeader>
        <DialogTitle>管理分享链接</DialogTitle>
      </DialogHeader>
      <DialogPanel className="ctb-sheet">
        <p>只列出你创建的有效链接。撤销后无法再次打开，已复制的文字仍可能保留。</p>
        <div role="status">{message || (items ? (items.length ? '' : '暂无有效链接。') : '正在加载…')}</div>
        {items?.map((row) => (
          <div className="ctb-managed" key={row.id}>
            <Flex gap={4} style={{ minWidth: 0 }}>
              <bdi>{row.preview}</bdi>
              <p className="ctb-times">
                <span>{timeLabel(row.createdAt)} 创建</span>
                <span>{timeLabel(row.expiresAt)} 到期</span>
              </p>
            </Flex>
            <Revoke chat={chat} id={row.id} onRemove={remove} />
          </div>
        ))}
        <Button variant="outline" disabled={!items && !message} onClick={() => setRound((n) => n + 1)}>
          <RefreshCw />
          刷新列表
        </Button>
      </DialogPanel>
    </>
  )
}

function CreatedLink({ created, chat, done }) {
  const { copy, state } = useCopyFeedback()
  const field = useRef(null)
  const url = location.origin + '/#shared?key=' + created.key
  return (
    <Flex gap={10} className="ctb-created">
      <strong role="status">成员链接已创建 · {timeLabel(created.expiresAt)} 到期</strong>
      <p>请在关闭前复制。可在「更多对话操作 → 管理分享链接」撤销。删除原对话不会撤销链接。</p>
      <Input
        readOnly
        autoComplete="off"
        spellCheck={false}
        aria-label="成员链接"
        value={url}
        ref={field}
        onFocus={(event) => event.target.select()}
      />
      {state === 'error' && <span role="alert">请手动复制选中的链接。</span>}
      <Flex horizontal gap={8} justify="space-between" wrap="wrap">
        <Button
          onClick={async () => {
            if (!(await copy(url))) {
              field.current?.focus()
              field.current?.select()
            }
          }}
        >
          {state === 'copied' ? (
            <>
              <Check />
              已复制链接
            </>
          ) : (
            <>
              <Copy />
              复制链接
            </>
          )}
        </Button>
        <Revoke chat={chat} id={created.id} onRemove={done} />
      </Flex>
    </Flex>
  )
}

const duration = Object.fromEntries(
  durations.map((hours) => [hours <= 24 ? hours + ' 小时' : hours / 24 + ' 天', hours]),
)

function CreateLink({ chat, value, edit, back, busy, setBusy, onCreate, period, setPeriod }) {
  const [reviewed, setReviewed] = useState(false)
  const [error, setError] = useState('')
  const lock = useRef(false)
  const text = value.trim()
  const overLimit = text.length > shareLimit
  const redacted = overLimit ? text : memberShareText(text, chat.user.username)
  const eligible = !sharingBlocked(chat) && !overLimit && !!text && redacted === text && reviewed
  async function create() {
    if (!eligible || lock.current) return
    lock.current = true
    setBusy(true)
    setError('')
    try {
      const result = await requestShare(chat, '', { text, hours: duration[period], confirmed: true })
      onCreate(result)
    } catch (e) {
      setReviewed(false)
      setError(e.message + ' 如未收到结果，请先查看「管理分享链接」。')
    } finally {
      setBusy(false)
      lock.current = false
    }
  }
  return (
    <Flex gap={10} className="ctb-create">
      <p>仅保存上方文字，拿到链接的本站成员登录后均可查看。收件人可复制或转发。</p>
      <div className="ctb-range bui-theme" role="group" aria-label="分享链接有效期">
        <Segmented
          block
          options={Object.keys(duration)}
          value={period}
          disabled={busy}
          onChange={(v) => {
            setPeriod(v)
            setReviewed(false)
          }}
        />
      </div>
      {overLimit ? (
        <span role="alert">请将文字缩短至 {shareLimit.toLocaleString('zh-CN')} 字以内。</span>
      ) : redacted !== text ? (
        <Button variant="outline" onClick={() => edit(redacted)}>
          <ShieldCheck />
          隐藏可能敏感的内容并重新核对
        </Button>
      ) : (
        <label className="ctb-consent">
          <Checkbox checked={reviewed} disabled={busy || !text} onCheckedChange={setReviewed} />
          我已检查文字，确认不含个人信息或私密内容
        </label>
      )}
      {error && <span role="alert">{error}</span>}
      <Flex horizontal gap={8} justify="space-between" wrap="wrap">
        <Button variant="outline" disabled={busy} onClick={back}>
          返回导出
        </Button>
        <Button disabled={!eligible} loading={busy} onClick={create}>
          <Link2 />
          确认创建链接
        </Button>
      </Flex>
    </Flex>
  )
}

function SharePreview({ chat }) {
  const { messages, temporary, shareIndex } = chat
  const [sources] = useState(() => shareOptions(messages, shareIndex))
  const [linkMode, setLinkMode] = useState(false)
  const [period, setPeriod] = useState('24 小时')
  const [sending, setSending] = useState(false)
  const [created, setCreated] = useState(null)
  const [editVersion, setEditVersion] = useState(0)
  const blocked = sharingBlocked(chat)
  useEffect(() => {
    if (!created) return
    const timer = setTimeout(
      () => {
        setCreated(null)
        setLinkMode(false)
        setImageStatus('链接已过期。')
      },
      Math.max(0, created.expiresAt - Date.now()),
    )
    return () => clearTimeout(timer)
  }, [created])

  function edit(text) {
    reset()
    setImageStatus('')
    setDrafts((prev) => ({ ...prev, [scope]: text }))
    setEditVersion((n) => n + 1)
  }
  const [drafts, setDrafts] = useState(() =>
    Object.fromEntries(Object.entries(sources).map(([scope, turns]) => [scope, previewText(turns)])),
  )
  const [scope, setScope] = useState(() => Object.keys(sources)[0])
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
        <DialogTitle>{shareIndex != null ? '分享这条回复' : '分享对话文字'}</DialogTitle>
      </DialogHeader>
      <DialogPanel className="ctb-sheet">
        <p>
          {shareIndex != null ? '只包含选中的回复。' : '只包含当前版本的文字。'}
          不附模型和其他分支。已尝试脱敏，请再核对。
        </p>
        {temporary && <p>临时对话不能创建链接，导出的副本仍可能保留。</p>}
        {blocked && !temporary && <p>私密任务的对话不能创建分享链接。</p>}
        {!created && Object.keys(drafts).length > 1 && (
          <div className="ctb-range bui-theme" role="group" aria-label="分享范围">
            <Segmented
              block
              disabled={capturing || sending}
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
          autoComplete="off"
          className="ctb-preview"
          spellCheck={false}
          readOnly={capturing || sending || !!created}
          onChange={(e) => edit(e.target.value)}
        />
        {capturing && value.length <= imageLimit && (
          <ExportCard value={value} turns={sources[scope]} node={poster} />
        )}
        {created ? (
          <CreatedLink
            chat={chat}
            created={created}
            done={() => {
              setCreated(null)
              setLinkMode(false)
              setImageStatus('链接已失效。')
            }}
          />
        ) : linkMode && !blocked ? (
          <CreateLink
            chat={chat}
            key={scope + editVersion}
            period={period}
            setPeriod={setPeriod}
            value={value}
            edit={edit}
            busy={sending}
            setBusy={setSending}
            onCreate={setCreated}
            back={() => setLinkMode(false)}
          />
        ) : (
          <>
            {!blocked && (
              <Button
                size="lg"
                disabled={!value.trim() || capturing}
                onClick={() => {
                  reset()
                  setImageStatus('')
                  setLinkMode(true)
                }}
              >
                <Link2 />
                创建成员链接
              </Button>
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
                variant={blocked ? 'default' : 'outline'}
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
            <p>编辑后，JSON 只保存文字。打印时可关闭页眉页脚。</p>
          </>
        )}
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
function ProviderSymbol({ id }) {
  return (
    <span className="ctb-symbol" aria-hidden>
      <AssistantAvatar provider={id} size={20} />
    </span>
  )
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
              <ProviderSymbol id={id} />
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
        {dialog === 'share' ? (
          <SharePreview chat={chat} />
        ) : dialog === 'links' ? (
          <ManageShares chat={chat} />
        ) : (
          <Information chat={chat} />
        )}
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
          {selected && <ProviderSymbol id={selected} />}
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
                    <ProviderSymbol id={id} />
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

function Topic({ chat, compact }) {
  const { title, messages, locate, temporary } = chat
  const name = temporary ? '临时对话' : title || '新对话'
  const automatic = !temporary && chat.rows.find((row) => row.id === chat.current)?.autoModelTitle
  const { heading: label, questions } = topicOutline(messages, name, automatic)
  const showId =
    !temporary &&
    !chat.context.private &&
    !chat.context.draft?.private &&
    chat.data.modelLibraryReady !== false
  const sized = compact && label.match(/^(.+) · (\d+(?:\.\d+)?) × (\d+(?:\.\d+)?) × (\d+(?:\.\d+)?) mm$/)
  const heading = (
    <ChatHeaderTitle
      title={<bdi title={label}>{sized ? sized[1] : label}</bdi>}
      desc={
        sized ? (
          <span className="ctb-size" dir="ltr">
            {sized.slice(2).join('×')} mm
          </span>
        ) : undefined
      }
    />
  )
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
            <span className="ctb-question">
              <bdi>{q.text}</bdi>
              {q.draft && (
                <small>
                  {q.draft}
                  {showId && q.modelLabel && <span dir="ltr">{q.modelLabel}</span>}
                </small>
              )}
            </span>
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
            <Topic chat={chat} compact={compact} />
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
                aria-expanded={drawer}
                icon={PanelLeft}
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
                  {data.printer?.connected ? '在线' : '离线'}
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
                  <MenuItem onClick={() => openSheet('links')}>
                    <Link2 />
                    管理分享链接
                  </MenuItem>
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
      {dialog && (
        <Sheet key={dialog + (current ?? '')} dialog={dialog} dismiss={() => show('')} chat={chat} />
      )}
      {!dialog &&
        canShare &&
        Number.isInteger(chat.shareIndex) &&
        messages[chat.shareIndex]?.role === 'assistant' && (
          <Sheet
            key={'reply-' + current + '-' + chat.shareIndex}
            dialog="share"
            dismiss={() => chat.setShareIndex(null)}
            chat={chat}
          />
        )}
    </>
  )
}
