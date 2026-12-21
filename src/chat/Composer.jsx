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
  FileBox,
  Mic,
  Paperclip,
  Plus,
  Search,
  Slash,
  Square,
  X,
} from 'lucide-react'
import { ChatComposer } from '../upstream/beautiful/Chat'
import { Button } from '../upstream/coss/ui/button'
import { Input } from '../upstream/coss/ui/input'
import { Spinner } from '../upstream/coss/ui/spinner'
import { TooltipIconButton } from '../ui/ChatParts'
import './Composer.css'

const MAX_LENGTH = 2000
const accept = '.stl,.obj,.3mf'

// The assistant-ui trigger registry manages focus, keyboard
// navigation, listbox aria attributes, trigger replacement and IME composition.
function matchSlash(text, char, cursor) {
  return cursor === text.length && /^\/[^/\s]*$/.test(text)
    ? { query: text.slice(1), offset: 0, endOffset: cursor }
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
  const match = /(?:^|\s)@([^@\s]*)$/.exec(text)
  return match && cursor === text.length
    ? { offset: cursor - match[1].length - 1, endOffset: cursor, query: match[1] }
    : null
}
function ModelMentions({ chat }) {
  const aui = useAui()
  const adapter = useMemo(
    () => ({
      categories: () => [],
      categoryItems: () => [],
      search: (query) =>
        chat.models
          .filter((m) => m.name.toLowerCase().includes(query.toLowerCase()))
          .slice(0, 12)
          .map((m) => ({ type: 'model', id: m.id, label: m.name, description: m.format.toUpperCase() })),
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
          if (model) chat.attach(model)
          chat.setText(aui.composer.getState().text)
          chat.composer.current?.focus()
        }}
      />
      <C.TriggerPopoverItems aria-label="可引用的模型">
        {(items) =>
          items.length ? (
            items.map((item, index) => (
              <C.TriggerPopoverItem key={item.id} item={item} index={index} className="pc2-item pc2-mention">
                <FileBox />
                <span>{item.label}</span>
                <small>{item.description}</small>
              </C.TriggerPopoverItem>
            ))
          ) : (
            <p>没有匹配的模型，点击加号上传。</p>
          )
        }
      </C.TriggerPopoverItems>
    </C.TriggerPopover>
  )
}

function AttachMenu({ chat, disabled }) {
  const upload = useRef(null)
  const [query, setQuery] = useState('')
  const [library, setLibrary] = useState(false)
  const models = chat.models.filter((item) =>
    (item.name + ' ' + item.format).toLowerCase().includes(query.trim().toLowerCase()),
  )
  function choose(model) {
    chat.attach(model)
    setLibrary(false)
    requestAnimationFrame(() => chat.composer.current?.focus())
  }
  return (
    <>
      <Input
        unstyled
        nativeInput
        className="pc2-file-picker"
        type="file"
        ref={upload}
        accept={accept}
        aria-label="选择模型文件"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) chat.stage(file)
        }}
      />
      <Menu.Root>
        <Menu.Trigger
          type="button"
          render={<TooltipIconButton tooltip="添加文件或工具" />}
          className="pc2-btn pc2-plus"
          disabled={disabled}
        >
          {chat.busy === 'upload' ? <Spinner /> : <Plus />}
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner className="pc2-layer" side="top" align="start" sideOffset={10} collisionPadding={12}>
            <Menu.Popup className="pc2-menu" finalFocus={false}>
              <Menu.Item className="pc2-item" onClick={() => upload.current?.click()}>
                <Paperclip />
                上传模型<small>STL · OBJ · 3MF</small>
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
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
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
                    <FileBox />
                    <span>{item.name}</span>
                    {item.id === chat.model?.id ? <Check /> : <small>{item.format?.toUpperCase()}</small>}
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

function Model({ chat }) {
  const { unresolved, model, file, pending, inlineModel, attach, apply } = chat
  if (pending) return null
  const selected = file || model
  if (!selected && !unresolved) return null
  const isSTL = /\.stl$/i.test(selected?.name || '')
  return (
    <div className={'pc2-file' + (inlineModel ? ' pc2-follow' : '')}>
      <Box />
      <div>
        <strong title={selected?.name}>
          {unresolved ? '找不到原模型，请重新选择' : inlineModel ? '沿用此模型' : selected.name}
        </strong>
        {!unresolved && !inlineModel && (
          <small>
            {file
              ? '发送时上传 · ' + (file.size / 1048576).toFixed(2) + ' MB'
              : model.dimensions?.length
                ? model.dimensions.join(' × ') + ' mm'
                : model.format?.toUpperCase()}
            {!isSTL ? ' · 调整后输出 STL，不保留颜色或装配' : ''}
          </small>
        )}
      </div>
      {!unresolved && model && !file && !inlineModel && (
        <Button variant="ghost" className="pc2-setting" onClick={() => apply({ model })}>
          去设置
          <ChevronRight />
        </Button>
      )}
      <TooltipIconButton className="pc2-btn" tooltip="移除附件" onClick={() => attach(null)}>
        <X />
      </TooltipIconButton>
    </div>
  )
}

// Use the upstream Web Speech adapter. Dictation is always opt-in, text only,
// never submitted automatically, and never triggered by entering a thread.
function Voice({ chat, onListening, listening, disabled }) {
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
      onListening(false)
      if (status.reason === 'error') chat.setError('无法使用语音输入。请检查麦克风权限和浏览器语音服务。')
      else if (status.reason === 'stopped') chat.setNotice('听写已结束，请核对文字后发送。')
    }, 200)
    return () => clearInterval(timer)
  }, [listening, chat.setError, chat.setNotice, onListening])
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
        if (isFinal) final += transcript
        update(isFinal ? final : final + transcript)
      })
      active.onSpeechEnd(({ transcript }) => update(transcript))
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
function RuntimeInput({ value: _, onKeyDown: __, ...props }) {
  return (
    <C.Input
      {...props}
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
function RuntimeSend({ onClick: _, style: __, children: ___, fileOnly, running, ...props }) {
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

export default function Composer({ chat }) {
  const aui = useAui()
  const { file, model, providers, provider, busy, unresolved, composer, text, setText } = chat
  const [listening, setListening] = useState(false)
  const fileOnly = Boolean(file && !text.trim())
  const disabled = !!busy || listening || !!unresolved || !providers.includes(provider) || (!text.trim() && !file)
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
      if (files.length !== 1) chat.setError('请一次粘贴一个模型。')
      else chat.stage(files[0])
    },
    onChange(e) {
      setText(e.target.value)
      chat.setNotice('')
    },
    maxLength: MAX_LENGTH,
  }
  const actions = (
    <>
      <AttachMenu chat={chat} disabled={!!busy || listening} />
      {chat.inlineModel && <Model chat={chat} />}
      {listening ? (
        <span role="status" className="pc2-recording">
          正在听写
        </span>
      ) : text.length > 1800 ? (
        <small className="pc2-length">
          {text.length}/{MAX_LENGTH}
        </small>
      ) : null}
      <Voice
        chat={chat}
        onListening={setListening}
        listening={listening}
        disabled={!!busy || text.length >= MAX_LENGTH}
      />
    </>
  )
  return (
    <section className="pc2" aria-label="消息输入">
      <C.Root
        compact
        className="pc2-form"
        onSubmit={(e) => {
          if (disabled || fileOnly) e.preventDefault()
          if (!disabled && fileOnly) chat.send(e)
        }}
      >
        <C.TriggerPopoverRoot>
          <QuickCommands chat={chat} />
          <ModelMentions chat={chat} />
          <ChatComposer
            className="pc2-composer"
            value={text}
            onChange={setText}
            onSubmit={chat.send}
            onStop={chat.stop}
            disabled={disabled}
            busy={!!busy}
            placeholder={listening ? '正在听写…' : model || file ? '想怎样调整这个模型？' : '有问题，尽管问'}
            attachment={chat.inlineModel ? null : <Model chat={chat} />}
            actions={actions}
            inputRef={composer}
            inputProps={inputProps}
            Input={RuntimeInput}
            Send={RuntimeSend}
            sendProps={{ fileOnly, running: !!busy, disabled: !busy && disabled }}
          />
        </C.TriggerPopoverRoot>
      </C.Root>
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
