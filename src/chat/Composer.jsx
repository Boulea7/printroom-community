/*! Printroom adapter for Beautiful UI ChatComposer (MIT, Shane Levine).
 * Originals & licenses in src/upstream/beautiful. Input, slash navigation,
 * submission and speech are the @assistant-ui/react runtime primitives.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ComposerPrimitive as C, useAui, WebSpeechDictationAdapter } from '@assistant-ui/react'
import { Menu } from '@base-ui/react/menu'
import { Popover } from '@base-ui/react/popover'
import {
  ArrowUp,
  Box,
  Check,
  ChevronRight,
  AtSign,
  ArrowBigUp,
  CornerDownLeft,
  Mic,
  Paperclip,
  Files,
  Search,
  Slash,
  Square,
  X,
} from 'lucide-react'
import { ChatComposer, LiveText } from '../upstream/beautiful/Chat'
import { Button } from '../upstream/coss/ui/button'
import { Input } from '../upstream/coss/ui/input'
import {
  AttachmentChip,
  ActionIconGroup,
  FileTypeIcon,
  UploadInput,
  AttachmentTrigger,
  UploadButton,
  parseToken,
  summary,
  useAttachmentPreview,
} from './AttachmentPromptBar'
import { TooltipIconButton } from '../ui/ChatParts'
import './Composer.css'

const MAX_LENGTH = 2000

// The assistant-ui trigger registry manages focus, keyboard
// navigation, listbox aria attributes, trigger replacement and IME composition.
function matchSlash(text, char, cursor) {
  const token = parseToken(text)
  return cursor === text.length && token?.kind === 'slash' && token.start === 0
    ? { query: token.query, offset: 0, endOffset: cursor }
    : null
}
function QuickCommands({ chat }) {
  const signature = JSON.stringify(chat.commands.map(([, label, prompt]) => [label, prompt]))
  const adapter = useMemo(() => {
    const items = JSON.parse(signature).map(([label, description], i) => ({
      type: 'prompt',
      label,
      description,
      id: String(i),
    }))
    return {
      categories: () => [],
      categoryItems: () => items,
      search: (q) =>
        items.filter((item) => (item.label + ' ' + item.description).toLowerCase().includes(q.toLowerCase())),
    }
  }, [signature])
  return (
    <C.TriggerPopover
      char="/"
      matcher={matchSlash}
      adapter={adapter}
      aria-label="快捷提示"
      className="pc2-menu pc2-commands"
    >
      <C.TriggerPopover.Action removeOnExecute onExecute={(item) => chat.pick(item.description)} />
      <C.TriggerPopoverItems aria-label="打印快捷提示">
        {(items) =>
          items.length ? (
            items.map((item, index) => {
              const Icon = chat.commands[Number(item.id)][0]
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
        chat.models
          .filter((m) => m.name.toLowerCase().includes(query.toLowerCase()))
          .slice(0, 12)
          .map((m) => ({ type: 'model', id: m.id, label: m.name, description: summary(m) })),
    }),
    [chat.models],
  )
  return (
    <C.TriggerPopover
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
                <span>{item.label}</span>
                <small>{item.description}</small>
              </C.TriggerPopoverItem>
            ))
          ) : (
            <p>没有匹配的模型，请先上传文件。</p>
          )
        }
      </C.TriggerPopoverItems>
    </C.TriggerPopover>
  )
}

function AttachMenu({ chat, disabled, chooseModel }) {
  const upload = useRef(null)
  const [query, setQuery] = useState('')
  const [library, setLibrary] = useState(false)
  const models = chat.models.filter((item) =>
    (item.name + ' ' + item.format).toLowerCase().includes(query.trim().toLowerCase()),
  )
  function choose(model) {
    chooseModel(model)
    setLibrary(false)
    requestAnimationFrame(() => chat.composer.current?.focus())
  }
  return (
    <>
      <UploadInput
        inputRef={upload}
        className="pc2-file-picker"
        disabled={disabled}
        aria-label="选择模型文件"
        onFiles={chat.stageFiles}
      />
      <div className="pc2-upload-split" role="group" aria-label="模型附件">
        <UploadButton disabled={disabled} onClick={() => upload.current?.click()} />
        <Menu.Root>
          <AttachmentTrigger disabled={disabled} uploading={chat.busy === 'upload'} />
          <Menu.Portal>
            <Menu.Positioner className="pc2-layer" side="top" align="start" sideOffset={10} collisionPadding={12}>
              <Menu.Popup className="pc2-menu" finalFocus={false}>
                <Menu.Item className="pc2-item" onClick={() => upload.current?.click()}>
                  <Paperclip />
                  从本机选择<small>STL · OBJ · 3MF</small>
                </Menu.Item>
                <Menu.Item
                  className="pc2-item"
                  onClick={() => {
                    setQuery('')
                    setLibrary(true)
                  }}
                >
                  <Box />
                  我的模型<small>@ · {chat.models.length}</small>
                  <ChevronRight />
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
      <ActionIconGroup
        disabled={disabled}
        variant="borderless"
        role="group"
        aria-label="对话工具"
        className="pc2-shortcuts"
        items={[
          {
            key: 'library',
            icon: AtSign,
            label: '引用模型（@）',
            active: library,
            onClick: () => {
              setQuery('')
              setLibrary(true)
            },
          },
          {
            key: 'commands',
            icon: Slash,
            label: '快捷提示（/）',
            disabled: !!chat.text,
            onClick: () => chat.pick('/'),
          },
        ]}
      />
      <Popover.Root open={library} onOpenChange={setLibrary}>
        <Popover.Trigger
          type="button"
          aria-label="我的模型"
          aria-hidden="true"
          tabIndex={-1}
          className="pc2-anchor"
        />
        <Popover.Portal>
          <Popover.Positioner side="top" align="start" className="pc2-layer" sideOffset={12} collisionPadding={12}>
            <Popover.Popup className="pc2-menu pc2-library">
              <Popover.Title>我的模型</Popover.Title>
              <label className="pc2-search">
                <Search />
                <Input
                  unstyled
                  type="search"
                  aria-label="搜索我的模型"
                  placeholder="按文件名或格式搜索"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </label>
              <div className="pc2-files">
                {models.map((item) => (
                  <Button
                    variant="ghost"
                    key={item.id}
                    className="pc2-item"
                    aria-pressed={chat.model?.id === item.id}
                    onClick={() => choose(item)}
                  >
                    <FileTypeIcon name={item.name} size={28} />
                    <span className="pc2-model-row">
                      <span>{item.name}</span>
                      <small>
                        {summary(item)} · #{item.id.slice(0, 8)}
                      </small>
                    </span>
                    {item.id === chat.model?.id && <Check />}
                  </Button>
                ))}
                {!models.length && <p>{query ? '没有匹配的文件' : '暂无模型。上传的模型会保存在这里。'}</p>}
              </div>
              <Popover.Close render={<TooltipIconButton tooltip="关闭模型列表" />} className="pc2-btn">
                <X />
              </Popover.Close>
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
    </>
  )
}

// Use the upstream Web Speech adapter. Dictation is always opt-in, text only,
// never submitted automatically, and never triggered by entering a thread.
function Voice({ chat, onListening, listening, disabled, setInterim }) {
  const session = useRef(null)
  const [ask, setAsk] = useState(false)
  useEffect(
    () => () => {
      session.current?.cancel()
      session.current = null
    },
    [],
  )
  useEffect(() => {
    if (!listening) return
    const timer = setInterval(() => {
      const status = session.current?.status
      if (status?.type !== 'ended') return
      session.current = null
      setInterim('')
      onListening(false)
      if (status.reason === 'error') chat.setError('无法使用语音输入。请检查麦克风权限和浏览器语音服务。')
      else if (status.reason === 'stopped') chat.setNotice('听写已结束，请核对文字后发送。')
    }, 200)
    return () => clearInterval(timer)
  }, [listening, chat.setError, chat.setNotice, onListening, setInterim])
  if (!globalThis.isSecureContext || !WebSpeechDictationAdapter.isSupported()) return null
  function dictate() {
    setAsk(false)
    if (session.current || disabled) return
    try {
      const adapter = new WebSpeechDictationAdapter({ language: 'zh-CN', continuous: true, interimResults: true })
      const active = adapter.listen()
      session.current = active
      const before = chat.text
      let final = ''
      const update = (phrase) => {
        if (active !== session.current) return
        const input = before + phrase
        chat.setText(input.slice(0, MAX_LENGTH))
        if (input.length >= MAX_LENGTH) void active.stop()
      }
      active.onSpeech(({ transcript, isFinal }) => {
        if (active !== session.current) return
        setInterim(isFinal ? '' : transcript)
        if (isFinal) {
          final += transcript
          update(final)
        }
      })
      active.onSpeechEnd(({ transcript }) => {
        if (active !== session.current) return
        setInterim('')
        update(transcript)
      })
      onListening(true)
      chat.setNotice('')
    } catch {
      chat.setError('语音识别未能启动，请检查浏览器权限。')
    }
  }
  if (listening)
    return (
      <TooltipIconButton
        className="pc2-btn pc2-mic-active"
        tooltip="结束听写"
        onClick={() => session.current?.stop()}
      >
        <Check />
      </TooltipIconButton>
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
        <Popover.Positioner className="pc2-layer" side="top" align="end" sideOffset={10} collisionPadding={12}>
          <Popover.Popup className="pc2-menu pc2-voice">
            <Popover.Title>中文听写</Popover.Title>
            <Popover.Description>
              浏览器可能将语音发送到其在线识别服务。转写内容会填入输入框，由你确认后发送。
            </Popover.Description>
            <div>
              <Popover.Close className="btn sm">取消</Popover.Close>
              <Button className="btn sm primary" onClick={dictate}>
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
function RuntimeInput({ value: _, onKeyDown: __, onCompositionStart, onCompositionEnd, ...props }) {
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
        if (isChineseInput.current && event.key === 'Enter') event.stopPropagation()
      }}
      addAttachmentOnPaste={false}
      cancelOnEscape={false}
      unstable_insertNewlineOnTouchEnter
      unstable_focusOnThreadSwitched={false}
      unstable_focusOnScrollToBottom={false}
      maxRows={8}
      minRows={1}
    />
  )
}
function RuntimeSend({ onClick: _, style: __, children: ___, fileOnly, running, cancelUpload, ...props }) {
  if (cancelUpload)
    return (
      <TooltipIconButton
        {...props}
        type="button"
        disabled={false}
        aria-label="取消上传"
        tooltip="取消上传"
        onClick={cancelUpload}
      >
        <Square fill="currentColor" />
      </TooltipIconButton>
    )
  if (running)
    return (
      <C.Cancel {...props} type="button" disabled={false} render={<TooltipIconButton tooltip="停止生成" />}>
        <Square fill="currentColor" />
      </C.Cancel>
    )
  if (fileOnly)
    return (
      <TooltipIconButton {...props} type="submit" tooltip="发送">
        <ArrowUp />
      </TooltipIconButton>
    )
  return (
    <C.Send {...props} type="button" render={<TooltipIconButton tooltip="发送" />}>
      <ArrowUp />
    </C.Send>
  )
}

// Lobe UI src/chat/ChatInputArea/components/ChatInputActionBar.tsx · MIT © 2023 LobeHub.
// Use the chat shell's mobile breakpoint and ChatComposer's dedicated send slot.
function ChatInputActionBar({ mobile, leftAddons, rightAddons }) {
  return (
    <div className="lobe-chat-input-action-bar" data-mobile={mobile || undefined}>
      <div className="lobe-chat-input-action-bar-left">{leftAddons}</div>
      <div className="lobe-chat-input-action-bar-right">{rightAddons}</div>
    </div>
  )
}

export default function Composer({ chat }) {
  const aui = useAui()
  const { file, model, providers, provider, busy, unresolved, composer, text, setText } = chat
  const [listening, setListening] = useState(false)
  const [interim, setInterim] = useState('')
  const { preview, dialog, chooseModel } = useAttachmentPreview(chat)
  // Lobe UI src/chat/ChatInputArea/ChatInputArea.tsx · MIT © 2023 LobeHub.
  // A separate topAddons row for the file keeps the left and right actions reachable.
  const topAddons = <AttachmentChip chat={chat} disabled={!!busy || listening} preview={preview} />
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
    disabled: !!busy || listening,
    'aria-label': '输入打印需求',
    onPaste(e) {
      const files = e.clipboardData.files
      if (!files?.length) return
      e.preventDefault()
      chat.stageFiles(Array.from(files))
    },
    onChange(e) {
      setText(e.target.value)
      chat.setNotice('')
    },
    maxLength: MAX_LENGTH,
  }
  const actions = (
    <ChatInputActionBar
      mobile={chat.mobile}
      leftAddons={<AttachMenu chat={chat} chooseModel={chooseModel} disabled={!!busy || listening} />}
      rightAddons={
        <>
          {!chat.mobile && !busy && !listening && (
            // Lobe UI src/chat/ChatInputArea/components/ChatSendButton.tsx · MIT © 2023 LobeHub.
            <span className="pc2-send-hint" aria-hidden="true">
              <CornerDownLeft />
              发送<span>/</span>
              <span>
                <ArrowBigUp />
                <CornerDownLeft />
              </span>
              换行
            </span>
          )}
          <Voice
            chat={chat}
            setInterim={setInterim}
            onListening={setListening}
            listening={listening}
            disabled={!!busy || text.length >= MAX_LENGTH}
          />
        </>
      }
    />
  )
  return (
    <section className="pc2" aria-label="消息输入">
      <C.Root
        className="pc2-form"
        onSubmit={(e) => {
          if (disabled || fileOnly) e.preventDefault()
          if (!disabled && fileOnly) chat.send(e)
        }}
      >
        <C.TriggerPopoverRoot>
          <QuickCommands chat={chat} />
          <ModelMentions chat={chat} chooseModel={chooseModel} />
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
                : fileOnly
                  ? '直接发送以检查尺寸，或描述调整需求'
                  : model || file
                    ? '想怎样调整这个模型？'
                    : chat.mobile
                      ? '描述需求，或上传模型…'
                      : '描述打印需求，输入 @ 引用模型，/ 查看快捷提示'
            }
            attachment={
              <>
                {topAddons}
                {text.length > 1800 && !listening && (
                  <small className="pc2-length">
                    {text.length}/{MAX_LENGTH}
                  </small>
                )}

                {listening && (
                  <span role="status" className="pc2-recording">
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
      {dialog}
      {chat.empty && !busy && (
        <div className="pc2-choices" aria-label="快捷提示">
          {chat.choices.map(([Icon, label, prompt]) => (
            <Button variant="ghost" key={label} onClick={() => chat.pick(prompt)} disabled={listening}>
              <Icon />
              {label}
            </Button>
          ))}
        </div>
      )}
    </section>
  )
}
