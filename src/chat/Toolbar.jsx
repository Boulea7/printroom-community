/*! Printroom chat controls. Beautiful UI GlideMenu, ContextCards via ChatParts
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
  ArrowLeft,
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
  Upload,
} from 'lucide-react'
import { Badge } from '../upstream/affect/badge'
import GlideMenu from '../upstream/beautiful/raw/components/primitives/GlideMenu'
import { Toolbar as ToolbarRoot, ToolbarButton } from '../upstream/coss/ui/toolbar'
import { Menu, MenuItem, MenuPopup, MenuTrigger } from '../upstream/coss/ui/menu'
import { Dialog, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from '../upstream/coss/ui/dialog'
import { Tooltip, TooltipTrigger, TooltipContent } from '../upstream/coss/ui/tooltip'
import { Button } from '../upstream/coss/ui/button'
import { Textarea } from '../upstream/coss/ui/textarea'
import { Context } from '../ui/ChatParts'
import './Toolbar.css'

// Pick only message text, then mask common sensitive patterns before manual review.
function previewText(messages) {
  return messages
    .flatMap(({ role, content }) => {
      if (!['assistant', 'user'].includes(role) || typeof content !== 'string' || !content.trim()) return []
      const text = content
        .split(/\r?\n/)
        .map((line) => {
          if (
            /(?:Bearer\s+|\b(?:sk-|gh[pousr]_)[\w-]{12,}|otpauth:|PRIVATE KEY|(?:password|api[_ -]?key|token|secret|cookie|authorization|密码|验证码|邀请码|密钥)\s*["']?\s*[:：=是为\s])/i.test(
              line,
            )
          )
            return '[已隐藏可能敏感的内容]'
          return line
            .replace(
              /(?:[a-z][\w+.-]*:\/\/|\/api\/|\/Users\/|\/home\/|[a-z]:\\|data:[a-z]+\/)[^\s]+/gi,
              '[已隐藏地址]',
            )
            .replace(/[\w.+%-]+@[\w.-]+\.[a-z]{2,}/gi, '[已隐藏邮箱]')
        })
        .join('\n')
      return [(role === 'user' ? '我' : '助手') + '\n' + text.trim()]
    })
    .join('\n\n')
}
function SharePreview({ messages, temporary }) {
  const [value, setValue] = useState(() => previewText(messages))
  const area = useRef(null)
  const { copy, state, reset } = useCopyFeedback()
  function save() {
    const address = URL.createObjectURL(new Blob([value], { type: 'text/plain;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = address
    link.download = 'printroom-' + new Date().toISOString().slice(0, 10) + '.txt'
    link.click()
    setTimeout(() => URL.revokeObjectURL(address), 30000)
  }
  return (
    <>
      <DialogHeader>
        <DialogTitle>分享对话文字</DialogTitle>
      </DialogHeader>
      <DialogPanel className="ctb-sheet">
        <p>只处理下方文字，不上传附件或生成分享链接。已尝试隐藏地址和敏感内容，请检查后再复制或下载。</p>
        {temporary && <p>临时对话的副本会保留在你的剪贴板或下载目录中。</p>}
        <Textarea
          aria-label="分享前编辑对话"
          ref={area}
          value={value}
          className="ctb-preview"
          spellCheck={false}
          onChange={(e) => {
            reset()
            setValue(e.target.value)
          }}
        />
        <div className="ctb-actions">
          <Button variant="outline" disabled={!value.trim()} onClick={save}>
            <Download />
            下载文本
          </Button>
          <Button
            disabled={!value.trim()}
            onClick={async () => {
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
        <span role="status">
          {state === 'error'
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
  if (id === 'local') return '按本地规则查询、建模和调整参数'
  if (id === 'codex') return codexMode === 'cli' ? '通过机主配置的 Codex CLI 处理' : '通过 OpenAI API 处理'
  if (id === 'claude') return '通过 Anthropic API 处理'
  return '使用站点已配置的助手'
}
function Information({ chat }) {
  const { provider, providers, sources, codexMode } = chat
  return (
    <>
      <DialogHeader>
        <DialogTitle>关于打印助手</DialogTitle>
      </DialogHeader>
      <DialogPanel className="ctb-sheet">
        {providers.map((id) => (
          <div className="ctb-fact" key={id}>
            <strong>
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
        <div className="ctb-fact">
          <strong>快捷键</strong>
          <div>
            切换助手 <kbd>⌘ / Ctrl ⇧ M</kbd>
          </div>
          <div>
            分享预览 <kbd>⌘ / Ctrl ⇧ L</kbd>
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
      rowSelector="[data-slot=menu-item]:not([data-disabled])"
    >
      {children}
    </GlideMenu>
  )
}
function AssistantMenu({ chat, open, setOpen, info }) {
  const { provider, providers, sources, setProvider, providerError, retryProvider, busy, codexMode } = chat
  const label = sources[provider] || (providerError ? '连接失败' : providers.length ? '选择助手' : '连接中')
  return (
    <Menu open={open} onOpenChange={setOpen}>
      <MenuTrigger
        render={
          <ToolbarButton
            className="ctb-provider"
            aria-label={'选择助手 · ' + label}
            aria-keyshortcuts="Meta+Shift+M Control+Shift+M"
          />
        }
      >
        <span>{label}</span>
        <ChevronDown size={16} />
      </MenuTrigger>
      <MenuPopup align="start" className="bui-theme ctb-menu ctb-assistants" sideOffset={6}>
        <Rows>
          <div className="ctb-heading">选择助手</div>
          {providers.map((id) => (
            <MenuItem key={id} disabled={!!busy} onClick={() => setProvider(id)}>
              <span className="ctb-description">
                <strong>{sources[id]}</strong>
                <small>{assistantDetail(id, codexMode)}</small>
              </span>
              {id === provider && <Check aria-label="当前助手" />}
            </MenuItem>
          ))}
          {(providerError || !providers.length) && (
            <MenuItem onClick={retryProvider} disabled={!!busy}>
              <RefreshCw />
              重新连接助手
            </MenuItem>
          )}
          <hr />
          <MenuItem onClick={info}>
            <Info />
            关于打印助手
          </MenuItem>
        </Rows>
      </MenuPopup>
    </Menu>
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
  const [dialog, show] = useState('')
  const [picker, setPicker] = useState(false)
  const [more, setMore] = useState(false)
  const canShare = !!messages.length && !busy
  function openSheet(type) {
    setPicker(false)
    setMore(false)
    show(type)
  }
  useEffect(() => {
    function shortcuts(event) {
      if (
        event.defaultPrevented ||
        event.repeat ||
        event.isComposing ||
        event.altKey ||
        !event.shiftKey ||
        !(event.metaKey || event.ctrlKey) ||
        dialog ||
        drawer ||
        action ||
        more ||
        document.querySelector('[role="dialog"],dialog[open]')
      )
        return
      if (event.code === 'KeyM') {
        event.preventDefault()
        setPicker((v) => !v)
      } else if (event.code === 'KeyL' && canShare) {
        event.preventDefault()
        setPicker(false)
        show('share')
      }
    }
    window.addEventListener('keydown', shortcuts)
    return () => window.removeEventListener('keydown', shortcuts)
  }, [dialog, drawer, action, more, canShare])
  const tempLabel = temporary ? '退出临时对话' : '新建临时对话'
  const goBack = () => navigate('submit')
  const locked = !!busy
  return (
    <>
      <ToolbarRoot aria-label="对话工具" className="ctb-bar">
        {mobile && (
          <Tool label="展开对话侧栏" onClick={() => setDrawer(true)}>
            <MenuIcon />
          </Tool>
        )}
        {context?.fromSubmit && !mobile && (
          <Tool label="返回打印参数" onClick={goBack} disabled={locked}>
            <ArrowLeft />
          </Tool>
        )}
        <AssistantMenu chat={chat} open={picker} setOpen={setPicker} info={() => openSheet('info')} />
        {temporary && <Badge className="ctb-indicator">临时</Badge>}
        <div className="ctb-gap" />
        <div className="ctb-context">
          <Context data={data} />
        </div>
        {empty || temporary ? (
          <Tool
            label={tempLabel}
            aria-pressed={!!temporary}
            disabled={locked}
            onClick={() => newChat(!temporary)}
          >
            <CircleDashed />
          </Tool>
        ) : null}
        {!empty && (
          <Tool
            label="分享对话文字"
            aria-keyshortcuts="Meta+Shift+L Control+Shift+L"
            disabled={!canShare}
            onClick={() => openSheet('share')}
          >
            <Upload />
            <span className="ctb-share-label">分享</span>
          </Tool>
        )}
        <Menu open={more} onOpenChange={setMore}>
          <MenuTrigger render={<ToolbarButton className="ctb-icon" aria-label="更多对话操作" />}>
            <Ellipsis />
          </MenuTrigger>
          <MenuPopup align="end" className="bui-theme ctb-menu" sideOffset={6}>
            <Rows>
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
      </ToolbarRoot>
      {dialog && <Sheet key={dialog} dialog={dialog} dismiss={() => show('')} chat={chat} />}
    </>
  )
}
