/*! Printroom adapter for Beautiful UI ChatComposer (MIT, Shane Levine).
 * Originals & licenses in src/upstream/beautiful. Input, slash navigation,
 * submission and speech are the @assistant-ui/react runtime primitives.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ComposerPrimitive as C, useAui, WebSpeechDictationAdapter } from '@assistant-ui/react'
import ChatInputAreaInner from '@lobehub/ui/es/chat/ChatInputArea/components/ChatInputAreaInner'
import ChatInputActionBar from '@lobehub/ui/es/chat/ChatInputArea/components/ChatInputActionBar'
import LobeButton from '@lobehub/ui/es/Button/Button'
import { AssistantMenu } from './Toolbar'
import { Menu } from '@base-ui/react/menu'
import { Popover } from '@base-ui/react/popover'
import {
  ArrowUpRight,
  Store,
  Box,
  Check,
  ChevronRight,
  Sparkles,
  ChevronDown,
  Mic,
  Paperclip,
  Files,
  Slash,
  X,
} from 'lucide-react'
import { ChatComposer, LiveText } from '../upstream/beautiful/Chat'
import { Button } from '../upstream/coss/ui/button'
import { pickLibrary, workshopTab } from './picker.mjs'
import { readMakerPaste } from '../workshop/search.mjs'
import {
  AttachmentChip,
  ModelPicker,
  FileTypeIcon,
  UploadInput,
  AttachmentTrigger,
  parseToken,
  summary,
  useAttachmentPreview,
} from './AttachmentPromptBar'
import { TooltipIconButton } from '../ui/ChatParts'
import { captureDictation, maxLength as MAX_LENGTH } from './dictation.mjs'
import './Composer.css'

// The assistant-ui trigger registry manages focus, keyboard
// navigation, listbox aria attributes, trigger replacement and IME composition.
function matchSlash(text, char, cursor) {
  const token = parseToken(text)
  return cursor === text.length && token?.kind === 'slash' && token.start === 0
    ? { query: token.query, offset: 0, endOffset: cursor }
    : null
}
// Keep assistant-ui's listbox inside the visible chat pane, including when
// the on-screen keyboard changes the viewport without resizing the page.
function positionCommands(menu) {
  if (!menu) return
  const form = menu.closest('.pc2-form')
  const pane = menu.closest('.prc-main')
  if (!form || !pane) return
  const viewport = window.visualViewport
  const update = () => {
    const bounds = pane.getBoundingClientRect()
    const anchor = form.getBoundingClientRect()
    const top = viewport?.offsetTop ?? 0
    const bottom = top + (viewport?.height ?? window.innerHeight)
    // Leave 9px each for the anchor gap and the edge of the pane.
    const above = anchor.top - Math.max(top, bounds.top) - 18
    const below = Math.min(bottom, bounds.bottom) - anchor.bottom - 18
    const welcome = !!form.closest('[data-welcome]')
    // Flip only if the preferred side cannot show even two options.
    const down = welcome ? below >= 124 || below >= above : above < 124 && below > above
    menu.dataset.side = down ? 'bottom' : 'top'
    menu.style.setProperty('--pc2-room', Math.max(0, Math.floor(down ? below : above)) + 'px')
  }
  update()
  const observer = new ResizeObserver(update)
  observer.observe(form)
  observer.observe(pane)
  pane.addEventListener('scroll', update)
  viewport?.addEventListener('resize', update)
  viewport?.addEventListener('scroll', update)
  return () => {
    observer.disconnect()
    pane.removeEventListener('scroll', update)
    viewport?.removeEventListener('resize', update)
    viewport?.removeEventListener('scroll', update)
  }
}

function QuickCommands({ chat, open }) {
  const aui = useAui()
  const signature = JSON.stringify(chat.commands.map(([, label, prompt]) => [label, prompt]))
  const adapter = useMemo(() => {
    const items = JSON.parse(signature).map(([label, description], i) => ({
      type: 'prompt',
      label,
      description,
      id: String(i),
    }))
    items.push({
      type: 'workshop',
      id: 'workshop',
      label: '搜索创意工坊',
      description: '站内模型、MakerWorld 精选',
    })
    return {
      categories: () => [],
      categoryItems: () => items,
      search: (q) =>
        items.filter(
          (item) =>
            (item.label + ' ' + item.description).toLowerCase().includes(q.toLowerCase()) ||
            (item.id === 'workshop' && /^(mw|makerword)$/i.test(q)),
        ),
    }
  }, [signature])
  return (
    <C.TriggerPopover
      ref={positionCommands}
      char="/"
      matcher={matchSlash}
      adapter={adapter}
      aria-label="快捷提示"
      className="pc2-menu pc2-commands"
    >
      <C.TriggerPopover.Action
        removeOnExecute
        onExecute={(item) => {
          if (item.id === 'workshop') {
            chat.setText(aui.composer.getState().text)
            open('workshop')
          } else chat.pick(item.description)
        }}
      />
      <C.TriggerPopoverItems aria-label="打印快捷提示">
        {(items) =>
          items.length ? (
            items.map((item, index) => {
              const Icon = item.id === 'workshop' ? Store : chat.commands[Number(item.id)][0]
              return (
                <C.TriggerPopoverItem key={item.id} item={item} index={index} className="pc2-item">
                  <Icon />
                  <span>{item.label}</span>
                  <small>{item.description}</small>
                </C.TriggerPopoverItem>
              )
            })
          ) : (
            <p>没有匹配的指令，按 Esc 退出。</p>
          )
        }
      </C.TriggerPopoverItems>
    </C.TriggerPopover>
  )
}

// Restrict file lookups to a trailing @query, to avoid treating an e-mail
// address, a pasted link or a literal mention inside a draft as a model.
function matchModel(text, char, cursor) {
  const token = parseToken(text)
  return token?.kind === 'at' && cursor === text.length
    ? { offset: token.start, endOffset: cursor, query: token.query }
    : null
}
function ModelMentions({ chat, chooseModel }) {
  const aui = useAui()
  const adapter = useMemo(
    () => ({
      categories: () => [],
      categoryItems: () => [],
      search: (query) =>
        pickLibrary(chat.models, query)
          .slice(0, 12)
          .map((m) => ({
            type: 'model',
            id: m.id,
            label: m.name,
            description: summary(m) + ' · #' + m.id.slice(0, 8),
          })),
    }),
    [chat.models],
  )
  return (
    <C.TriggerPopover
      ref={positionCommands}
      char="@"
      matcher={matchModel}
      adapter={adapter}
      aria-label="引用模型"
      className="pc2-menu pc2-commands"
    >
      <C.TriggerPopover.Action
        removeOnExecute
        onExecute={(item) => {
          const model = chat.models.find((m) => m.id === item.id)
          if (model) chooseModel(model)
          chat.setText(aui.composer.getState().text)
          chat.composer.current?.focus()
        }}
      />
      <C.TriggerPopoverItems aria-label="可引用的模型">
        {(items) =>
          items.length ? (
            items.map((item, index) => (
              <C.TriggerPopoverItem key={item.id} item={item} index={index} className="pc2-item pc2-mention">
                <FileTypeIcon name={item.label} size={24} />
                <span title={item.label}>{item.label}</span>
                <small title={item.description}>{item.description}</small>
              </C.TriggerPopoverItem>
            ))
          ) : (
            <p>找不到模型。可按名称、尺寸或编号搜索。</p>
          )
        }
      </C.TriggerPopoverItems>
    </C.TriggerPopover>
  )
}

function AttachMenu({ chat, disabled, open }) {
  const upload = useRef(null)
  return (
    <>
      <UploadInput
        inputRef={upload}
        className="pc2-file-picker"
        disabled={disabled}
        aria-label="选择模型文件"
        onFiles={chat.stageFiles}
      />
      <Menu.Root>
        <Menu.Trigger
          disabled={disabled}
          aria-label="打印助手快捷提示"
          render={<LobeButton variant="ghost" className="pc2-mode" icon={Sparkles} />}
        >
          <span>快捷提示</span>
          <ChevronDown size={14} />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner
            className="pc2-layer"
            side="top"
            align="start"
            sideOffset={10}
            collisionPadding={12}
          >
            <Menu.Popup className="pc2-menu" finalFocus={false}>
              {chat.commands.map(([Icon, label, prompt]) => (
                <Menu.Item className="pc2-item" key={label} onClick={() => chat.append(prompt)}>
                  <Icon />
                  {label}
                </Menu.Item>
              ))}
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
      <div className="pc2-upload-split" role="group" aria-label="模型附件">
        <Menu.Root>
          <AttachmentTrigger disabled={disabled} uploading={chat.busy === 'upload'} />
          <Menu.Portal>
            <Menu.Positioner
              className="pc2-layer"
              side="top"
              align="start"
              sideOffset={10}
              collisionPadding={12}
            >
              <Menu.Popup className="pc2-menu" finalFocus={false}>
                <Menu.Item className="pc2-item" onClick={() => upload.current?.click()}>
                  <Paperclip />
                  上传文件<small>STL · OBJ · 3MF</small>
                </Menu.Item>
                <Menu.Item className="pc2-item" onClick={() => open('library')}>
                  <Box />
                  我的模型<small>@ · {chat.models.length}</small>
                  <ChevronRight />
                </Menu.Item>
                <Menu.Item className="pc2-item" onClick={() => open('workshop')}>
                  <Store />
                  搜索创意工坊<small>含 MakerWorld</small>
                </Menu.Item>
                {chat.uploadCount > 0 && (
                  <Menu.Item className="pc2-item" onClick={chat.openUploads}>
                    <Files />
                    继续处理上传<small>{chat.uploadCount} 个文件</small>
                  </Menu.Item>
                )}
                <Menu.Separator className="pc2-rule" />
                <Menu.Item
                  className="pc2-item"
                  onClick={() => {
                    chat.pick('/')
                    requestAnimationFrame(() => chat.composer.current?.focus())
                  }}
                  disabled={!!chat.text}
                >
                  <Slash />
                  快捷提示<small> / </small>
                </Menu.Item>
                <p>可多选、拖放或粘贴，每个文件最多 80 MiB。每次对话只使用一个模型。</p>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      </div>
      <LobeButton
        className="pc2-upload"
        variant="ghost"
        icon={Paperclip}
        htmlType="button"
        aria-label="上传模型文件"
        disabled={disabled}
        onClick={() => upload.current?.click()}
      >
        <span className="pc2-upload-label">上传模型</span>
      </LobeButton>
      <LobeButton
        variant="ghost"
        className="pc2-find"
        aria-label="搜索创意工坊"
        icon={Store}
        disabled={disabled}
        onClick={() => open('workshop')}
      >
        找模型
      </LobeButton>
    </>
  )
}

// Use the upstream Web Speech adapter. Dictation is always opt-in, text only,
// never submitted automatically, and never triggered by entering a thread.
function Voice({ chat, onListening, listening, disabled, setInterim }) {
  const session = useRef(null)
  const [ask, setAsk] = useState(false)
  const draft = useRef(chat.text)
  useLayoutEffect(() => {
    draft.current = chat.text
  }, [chat.text])
  useLayoutEffect(
    () => () => {
      session.current?.cancel()
      session.current = null
    },
    [],
  )
  function clear() {
    session.current = null
    setInterim('')
    onListening(false)
    if (!document.hidden) requestAnimationFrame(() => chat.composer.current?.focus({ preventScroll: true }))
  }
  function discard() {
    if (!session.current) return
    session.current.cancel()
    clear()
  }
  useEffect(() => {
    if (!listening) return
    function escape(e) {
      if (
        e.defaultPrevented ||
        e.isComposing ||
        e.key !== 'Escape' ||
        document.querySelector('[role="dialog"],[role="alertdialog"],[role="menu"]')
      )
        return
      e.preventDefault()
      discard()
    }
    function hide() {
      if (document.hidden) discard()
    }
    window.addEventListener('keydown', escape)
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('pagehide', discard)
    return () => {
      window.removeEventListener('keydown', escape)
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('pagehide', discard)
    }
  })
  if (chat.voice.blocked || !globalThis.isSecureContext || !WebSpeechDictationAdapter.isSupported())
    return null
  function dictate(question = false) {
    setAsk(false)
    if (session.current || disabled || document.hidden) return
    chat.voice.stop()
    try {
      const adapter = new WebSpeechDictationAdapter({
        language: 'zh-CN',
        continuous: !question,
        interimResults: true,
      })
      session.current = captureDictation(
        adapter.listen(),
        () => draft.current,
        setInterim,
        ({ text, error, notice }) => {
          if (text !== draft.current) {
            chat.setText(text)
            if (question && !error) chat.voice.arm()
          }
          if (error) chat.setError(error)
          chat.setNotice(notice)
          clear()
        },
      )
      chat.setError('')
      onListening(true)
      chat.setNotice('')
    } catch {
      chat.setError('语音识别未能启动，请检查浏览器权限。')
    }
  }
  if (listening)
    return (
      <>
        <TooltipIconButton
          className="pc2-btn pc2-mic"
          tooltip="取消听写"
          aria-keyshortcuts="Escape"
          onClick={discard}
        >
          <X />
        </TooltipIconButton>
        <TooltipIconButton
          className="pc2-btn pc2-mic-active"
          tooltip="结束听写"
          onClick={() => session.current?.stop()}
        >
          <Check />
        </TooltipIconButton>
      </>
    )
  return (
    <Popover.Root open={ask} onOpenChange={setAsk}>
      <Popover.Trigger
        type="button"
        className="pc2-btn pc2-mic"
        disabled={disabled}
        render={<TooltipIconButton tooltip="语音输入" />}
      >
        <Mic />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner
          className="pc2-layer"
          side="top"
          align="end"
          sideOffset={10}
          collisionPadding={12}
        >
          <Popover.Popup className="pc2-menu pc2-voice">
            <Popover.Title>中文语音输入</Popover.Title>
            <Popover.Description>
              浏览器可能将语音发送到在线识别服务。每次最多 60 秒，转写后可以修改，需手动发送。
              {chat.voice.adapters?.speech && '语音问答只听一句，发送后用本机中文语音朗读本次回复。'}
            </Popover.Description>
            <div>
              <Popover.Close className="btn sm">取消</Popover.Close>
              {chat.voice.adapters?.speech && (
                <Button type="button" variant="outline" className="btn sm" onClick={() => dictate(true)}>
                  语音问答
                </Button>
              )}
              <Button type="button" className="btn sm primary" onClick={() => dictate()}>
                开始听写
              </Button>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}

// The Beautiful UI layout owns the action slots. assistant-ui owns submission,
// cancellation, autosizing and keyboard behavior, including composition guards.
// Lobe UI src/chat/ChatInputArea/components/ChatInputAreaInner.tsx · MIT © 2023 LobeHub.
// Preserve the IME guard even on keyboards missing KeyboardEvent.isComposing.
// assistant-ui still owns Enter, Shift+Enter and touch submission policy.
function RuntimeInput({
  value: _,
  onKeyDown: __,
  className,
  onCompositionStart,
  onCompositionEnd,
  ...props
}) {
  const isChineseInput = useRef(false)
  return (
    <C.Input
      {...props}
      onCompositionStart={(event) => {
        isChineseInput.current = true
        onCompositionStart?.(event)
      }}
      onCompositionEnd={(event) => {
        isChineseInput.current = false
        onCompositionEnd?.(event)
      }}
      onKeyDownCapture={(event) => {
        // A held Enter key can outlive the previous run. Never turn its
        // auto-repeat into a second submission when the reply finishes.
        if (event.key === 'Enter' && event.repeat && !event.shiftKey) {
          event.preventDefault()
          event.stopPropagation()
          return
        }
        if (
          event.key === 'Enter' &&
          (isChineseInput.current || event.nativeEvent.isComposing || event.keyCode === 229)
        )
          event.stopPropagation()
      }}
      addAttachmentOnPaste={false}
      cancelOnEscape={false}
      unstable_insertNewlineOnTouchEnter
      unstable_focusOnThreadSwitched={false}
      unstable_focusOnScrollToBottom={false}
      // ChatInputAreaInner's loading flag only skips its own Enter handler.
      // assistant-ui owns the single submission path, including / and @.
      render={<ChatInputAreaInner className="pc2-textarea" autoSize={{ minRows: 1, maxRows: 8 }} loading />}
    />
  )
}
/*! @lobehub/editor v7.4.1 src/react/SendButton/{SendButton,components/{SendIcon,StopIcon}}.tsx
 * https://github.com/lobehub/lobe-editor/tree/e6f7a0e96e503caa1c6bafb926ccb0a18b82db2e/src/react/SendButton
 * MIT © 2025 LobeHub, see Composer.Editor.LICENSE. Use the upstream round control
 * without a split menu. assistant-ui handles cancellation and text submission. */
function SendIcon() {
  return (
    <svg
      className="pc2-send-icon"
      fill="currentColor"
      fillRule="evenodd"
      height="1em"
      viewBox="0 0 14 14"
      width="1em"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden
    >
      <path d="M.743 3.773c-.818-.555-.422-1.834.567-1.828l11.496.074a1 1 0 01.837 1.538l-6.189 9.689c-.532.833-1.822.47-1.842-.518L5.525 8.51a1 1 0 01.522-.9l1.263-.686a.808.808 0 00-.772-1.42l-1.263.686a1 1 0 01-1.039-.051L.743 3.773z" />
    </svg>
  )
}
function StopIcon() {
  return (
    <span className="pc2-stop-icon" aria-hidden>
      <svg fill="none" viewBox="0 0 1024 1024" xmlns="http://www.w3.org/2000/svg">
        <circle cx="512" cy="512" r="426" stroke="currentColor" opacity=".28" strokeWidth="72" />
        <rect fill="currentColor" height="252" rx="24" ry="24" width="252" x="386" y="386" />
      </svg>
      <svg fill="none" viewBox="0 0 1024 1024" xmlns="http://www.w3.org/2000/svg">
        <path
          d="M938.667 512C938.667 276.359 747.64 85.333 512 85.333"
          stroke="currentColor"
          strokeLinecap="round"
          strokeWidth="73"
        />
      </svg>
    </span>
  )
}
function RuntimeSend({ fileOnly, running, cancelUpload, disabled }) {
  const label = cancelUpload ? '取消上传' : running ? '停止生成' : '发送'
  const control = (
    <LobeButton
      data-slot="composer-send"
      aria-label={label}
      aria-keyshortcuts={running && !cancelUpload ? 'Escape' : undefined}
      title={running && !cancelUpload ? '停止生成 (Esc)' : label}
      shape="circle"
      variant="primary"
      htmlType={fileOnly && !running ? 'submit' : 'button'}
      disabled={disabled}
      icon={running ? <StopIcon /> : <SendIcon />}
      onClick={cancelUpload}
    />
  )
  if (cancelUpload || (fileOnly && !running)) return control
  return running ? <C.Cancel render={control} /> : <C.Send disabled={disabled} render={control} />
}

// Only page-local text can be restored. The existing file and this thread stay active.
function HeldQuestions({ chat }) {
  const { heldText: entries, swapText, composer, model, file } = chat
  const first = entries[0]
  const label = first.failed ? '取回原问题' : '换回草稿'
  const attachment = model || file
  return (
    <div className="pc2-held">
      <span role="status">{attachment ? '仅切换文字，附件不变' : '草稿仅留在本页'}</span>
      {entries.length === 1 ? (
        <Button type="button" variant="outline" size="sm" onClick={() => swapText()}>
          {label}
        </Button>
      ) : (
        <Menu.Root>
          <Menu.Trigger render={<Button type="button" variant="outline" size="sm" />}>
            取回草稿（{entries.length}）<ChevronDown size={14} />
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner
              className="pc2-layer"
              side="top"
              align="end"
              sideOffset={8}
              collisionPadding={12}
            >
              <Menu.Popup className="pc2-menu pc2-held-menu" finalFocus={composer}>
                <p>选一条放回输入框，当前文字也会保留。</p>
                {entries.map((entry, index) => (
                  <Menu.Item key={index} className="pc2-item" onClick={() => swapText(index)}>
                    <span>{entry.text}</span>
                    <small>{entry.failed ? '原问题' : '草稿'}</small>
                  </Menu.Item>
                ))}
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      )}
    </div>
  )
}

export default function Composer({ chat }) {
  const aui = useAui()
  const { file, model, providers, provider, busy, unresolved, composer, text, setText } = chat
  const [picker, setPicker] = useState(null)
  const makerLink = readMakerPaste(text)
  const writingAhead = busy === 'send'
  const { listening, setListening, mode } = chat.voice
  const [interim, setInterim] = useState('')
  const transcript = useRef(null)
  useLayoutEffect(() => {
    if (transcript.current) transcript.current.scrollTop = transcript.current.scrollHeight
  }, [interim])
  const { preview, dialog, chooseModel } = useAttachmentPreview(chat)
  // Lobe UI src/chat/ChatInputArea/ChatInputArea.tsx · MIT © 2023 LobeHub.
  // A separate topAddons row for the file keeps the left and right actions reachable.
  const topAddons = (
    <AttachmentChip
      chat={chat}
      reopen={() => setPicker('library')}
      disabled={!!busy || listening}
      preview={preview}
    />
  )
  const fileOnly = Boolean((file || (model && !chat.inlineModel)) && !text.trim())
  const disabled =
    !!busy ||
    listening ||
    !!unresolved ||
    !!chat.uploadBlocking ||
    !providers.includes(provider) ||
    (!text.trim() && !fileOnly)
  useLayoutEffect(() => {
    if (aui.composer.getState().text !== text) aui.composer.setText(text)
  }, [aui, text])
  const inputProps = {
    disabled: (!!busy && !writingAhead) || listening,
    submitMode: writingAhead ? 'none' : 'enter',
    'aria-label': '输入打印需求',
    onPaste(e) {
      const files = e.clipboardData.files
      if (!files?.length) return
      e.preventDefault()
      if (!busy) chat.stageFiles(Array.from(files))
    },
    onChange(e) {
      setText(e.target.value)
      chat.setNotice('')
    },
    maxLength: MAX_LENGTH,
  }
  const actions = (
    <ChatInputActionBar
      className="pc2-action-bar"
      padding={0}
      leftAddons={<AttachMenu chat={chat} open={setPicker} disabled={!!busy || listening} />}
      rightAddons={
        <>
          <Voice
            chat={chat}
            setInterim={setInterim}
            onListening={setListening}
            listening={listening}
            disabled={!!busy || text.length >= MAX_LENGTH}
          />
          {!listening && <AssistantMenu chat={chat} />}
        </>
      }
    />
  )
  return (
    <section data-welcome={chat.empty || undefined} className="pc2" aria-label="消息输入">
      {mode && (
        <div className="pc2-reply-audio">
          <span role="status">{mode === 'ready' ? '仅朗读本次回复' : '正在本机朗读'}</span>
          <Button type="button" size="sm" variant="ghost" onClick={chat.voice.stop}>
            {mode === 'ready' ? '取消朗读' : '停止朗读'}
          </Button>
        </div>
      )}
      {writingAhead ? (
        <p role="status" className="pc2-next">
          可先写下一问，回复后再手动发送
        </p>
      ) : chat.heldText.length && !busy && !listening ? (
        <HeldQuestions chat={chat} />
      ) : null}
      <C.Root
        className="pc2-form"
        onSubmit={(e) => {
          if (disabled || fileOnly) e.preventDefault()
          if (!disabled && fileOnly) chat.send(e)
        }}
      >
        <C.TriggerPopoverRoot>
          {!busy && <QuickCommands chat={chat} open={setPicker} />}
          {!busy && <ModelMentions chat={chat} chooseModel={chooseModel} />}
          <ChatComposer
            className="pc2-composer"
            value={text}
            onChange={setText}
            onSubmit={chat.send}
            onStop={chat.stop}
            disabled={disabled}
            busy={!!busy}
            placeholder={
              listening
                ? ''
                : writingAhead
                  ? '写下一问…'
                  : fileOnly
                    ? '点附件预览尺寸，或描述调整需求'
                    : model || file
                      ? '想怎样调整这个模型？'
                      : chat.mobile
                        ? '描述想法，或添加模型文件…'
                        : '描述想法，或用 @ 引用模型、/ 选择快捷提示'
            }
            attachment={
              <>
                {topAddons}
                {makerLink && !listening && !busy && (
                  <LobeButton
                    variant="ghost"
                    className="pc2-maker"
                    icon={Store}
                    {...workshopTab({ maker: makerLink })}
                  >
                    <span>
                      MakerWorld · {makerLink.region === 'cn' ? '中国站' : '国际站'} #{makerLink.modelId}
                    </span>
                    <span>
                      新标签页查看工坊 <ArrowUpRight size={14} aria-hidden />
                    </span>
                  </LobeButton>
                )}
                {text.length > 1800 && !listening && (
                  <small className="pc2-length">
                    {text.length}/{MAX_LENGTH}
                  </small>
                )}

                {listening && (
                  <span role="status" ref={transcript} className="pc2-recording">
                    {interim ? <LiveText text={interim} streaming /> : '正在听写'}
                  </span>
                )}
              </>
            }
            actions={actions}
            inputRef={composer}
            inputProps={inputProps}
            Input={RuntimeInput}
            Send={RuntimeSend}
            sendProps={{
              fileOnly,
              cancelUpload: busy === 'upload' ? chat.stop : undefined,
              running: !!busy,
              disabled: !busy && disabled,
            }}
          />
        </C.TriggerPopoverRoot>
      </C.Root>
      {picker && (
        <ModelPicker
          key={picker}
          chat={chat}
          mode={picker}
          open={setPicker}
          close={() => setPicker(null)}
          chooseModel={chooseModel}
        />
      )}
      {dialog}
    </section>
  )
}
