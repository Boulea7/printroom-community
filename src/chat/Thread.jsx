/*! Adapted from https://github.com/assistant-ui/assistant-ui/tree/051af3400680fbbdf0aa84365359320d0f903ac3/packages/ui/src
 * components/react/assistant-ui/elements/{thread.aui,markdown-text,tooltip-icon-button}.tsx
 * hooks/use-copy-to-clipboard.ts
 * Local changes: Chinese labels, no remote image fetches, coss primitives,
 * Beautiful UI UserBubble and Printroom's draft, retry and branch handlers.
 *
MIT License

Copyright (c) 2026 AgentbaseAI Inc.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
import { createContext, forwardRef, memo, useContext, useEffect, useRef, useState } from 'react'
import { ThreadPrimitive, MessagePrimitive, ActionBarPrimitive, AuiIf, useAuiState } from '@assistant-ui/react'
import {
  MarkdownTextPrimitive,
  memoizeMarkdownComponents,
  useIsMarkdownCodeBlock,
} from '@assistant-ui/react-markdown'
import remarkGfm from 'remark-gfm'
import {
  CheckIcon,
  CopyIcon,
  Sparkles,
  FileBox,
  GitBranch,
  Pencil,
  RefreshCwIcon,
  Volume2,
  Square,
} from 'lucide-react'
import { UserBubble } from '../upstream/beautiful/Chat'
import { AgentFace, AVATAR_CSS } from '../upstream/beautiful/raw/components/primitives/AgentAvatar'
import { Card } from '../upstream/coss/ui/card'
import { cn } from '../upstream/coss/lib/utils'
import { DraftCard, Working, TooltipIconButton as SharedTooltipIconButton } from '../ui/ChatParts'
import './Thread.css'

const ChatContext = createContext(null)
const TooltipIconButton = forwardRef(({ className, ...rest }, ref) => (
  <SharedTooltipIconButton
    ref={ref}
    side="bottom"
    {...rest}
    className={cn('aui-button-icon size-6 p-1 active:scale-90', className)}
  />
))
TooltipIconButton.displayName = 'TooltipIconButton'
const useCopyToClipboard = ({ copiedDuration = 3000 } = {}) => {
  const { notify } = useContext(ChatContext)
  const [isCopied, setIsCopied] = useState(false)
  const copiedTimerRef = useRef(undefined)
  const scopeGenerationRef = useRef(0)

  useEffect(
    () => () => {
      scopeGenerationRef.current += 1
      if (copiedTimerRef.current === undefined) return

      clearTimeout(copiedTimerRef.current)
      copiedTimerRef.current = undefined
      setIsCopied(false)
    },
    [],
  )

  const copyToClipboard = (value) => {
    if (!value || typeof navigator === 'undefined' || !navigator.clipboard) {
      return notify('请选中代码手动复制', 'error')
    }

    const scopeGeneration = scopeGenerationRef.current
    navigator.clipboard.writeText(value).then(
      () => {
        if (scopeGeneration !== scopeGenerationRef.current) return

        if (copiedTimerRef.current !== undefined) {
          clearTimeout(copiedTimerRef.current)
        }
        setIsCopied(true)
        copiedTimerRef.current = setTimeout(() => {
          copiedTimerRef.current = undefined
          setIsCopied(false)
        }, copiedDuration)
      },
      () => notify('无法访问剪贴板，请手动复制', 'error'),
    )
  }

  return { isCopied, copyToClipboard }
}

const MarkdownText = memo(function MarkdownText() {
  return (
    <MarkdownTextPrimitive
      remarkPlugins={[remarkGfm]}
      className="aui-md"
      components={defaultComponents}
      skipHtml
      defer
    />
  )
})
const CodeHeader = ({ language, code }) => {
  const { isCopied, copyToClipboard } = useCopyToClipboard()
  const onCopy = () => {
    if (!code || isCopied) return
    copyToClipboard(code)
  }

  return (
    <div className="aui-code-header-root border-border/50 bg-muted/50 mt-3 flex items-center justify-between rounded-t-xl border border-b-0 px-3.5 py-1.5 text-xs">
      <span className="aui-code-header-language text-muted-foreground font-medium lowercase">
        {language || '代码'}
      </span>
      <TooltipIconButton tooltip={isCopied ? '已复制代码' : '复制代码'} onClick={onCopy}>
        {!isCopied && (
          <CopyIcon className="animate-in zoom-in-75 fade-in duration-150 motion-reduce:animate-none" />
        )}
        {isCopied && (
          <CheckIcon className="animate-in zoom-in-50 fade-in duration-200 ease-out motion-reduce:animate-none" />
        )}
      </TooltipIconButton>
    </div>
  )
}

const defaultComponents = memoizeMarkdownComponents({
  h1: ({ className, ...props }) => (
    <h1
      className={cn('aui-md-h1 mt-5 mb-2 scroll-m-20 text-xl font-semibold first:mt-0 last:mb-0', className)}
      {...props}
    />
  ),
  h2: ({ className, ...props }) => (
    <h2
      className={cn('aui-md-h2 mt-5 mb-2 scroll-m-20 text-lg font-semibold first:mt-0 last:mb-0', className)}
      {...props}
    />
  ),
  h3: ({ className, ...props }) => (
    <h3
      className={cn('aui-md-h3 mt-4 mb-1.5 scroll-m-20 text-base font-semibold first:mt-0 last:mb-0', className)}
      {...props}
    />
  ),
  h4: ({ className, ...props }) => (
    <h4
      className={cn('aui-md-h4 mt-3.5 mb-1 scroll-m-20 text-base font-medium first:mt-0 last:mb-0', className)}
      {...props}
    />
  ),
  h5: ({ className, ...props }) => (
    <h5 className={cn('aui-md-h5 mt-3 mb-1 text-sm font-semibold first:mt-0 last:mb-0', className)} {...props} />
  ),
  h6: ({ className, ...props }) => (
    <h6 className={cn('aui-md-h6 mt-3 mb-1 text-sm font-medium first:mt-0 last:mb-0', className)} {...props} />
  ),
  p: ({ className, ...props }) => (
    <p className={cn('aui-md-p my-3 leading-relaxed first:mt-0 last:mb-0', className)} {...props} />
  ),
  a: ({ className, href, children }) =>
    /^https?:\/\//i.test(href || '') ? (
      <a
        className={cn('aui-md-a underline underline-offset-2', className)}
        href={href}
        target="_blank"
        rel="noopener noreferrer"
      >
        {children}
      </a>
    ) : (
      <span>{children}</span>
    ),
  blockquote: ({ className, ...props }) => (
    <blockquote
      className={cn(
        'aui-md-blockquote border-muted-foreground/30 text-muted-foreground my-3 border-s-2 ps-4',
        className,
      )}
      {...props}
    />
  ),
  ul: ({ className, ...props }) => (
    <ul
      className={cn('aui-md-ul marker:text-muted-foreground my-3 ms-5 list-disc [&>li]:mt-1', className)}
      {...props}
    />
  ),
  ol: ({ className, ...props }) => (
    <ol
      className={cn('aui-md-ol marker:text-muted-foreground my-3 ms-5 list-decimal [&>li]:mt-1', className)}
      {...props}
    />
  ),
  hr: ({ className, ...props }) => (
    <hr className={cn('aui-md-hr border-muted-foreground/20 my-3', className)} {...props} />
  ),
  table: ({ className, ...props }) => (
    <div className="aui-md-table-wrapper my-3 overflow-x-auto">
      <table className={cn('aui-md-table w-full border-separate border-spacing-0', className)} {...props} />
    </div>
  ),
  th: ({ className, ...props }) => (
    <th
      className={cn(
        'aui-md-th bg-muted px-3 py-1.5 text-start font-medium first:rounded-ss-lg last:rounded-se-lg [[align=center]]:text-center [[align=right]]:text-right',
        className,
      )}
      {...props}
    />
  ),
  td: ({ className, ...props }) => (
    <td
      className={cn(
        'aui-md-td border-muted-foreground/20 border-s border-b px-3 py-1.5 text-start last:border-e [[align=center]]:text-center [[align=right]]:text-right',
        className,
      )}
      {...props}
    />
  ),
  tr: ({ className, ...props }) => (
    <tr
      className={cn(
        'aui-md-tr m-0 border-b p-0 first:border-t [&:last-child>td:first-child]:rounded-es-lg [&:last-child>td:last-child]:rounded-ee-lg',
        className,
      )}
      {...props}
    />
  ),
  li: ({ className, ...props }) => <li className={cn('aui-md-li leading-relaxed', className)} {...props} />,
  strong: ({ className, ...props }) => (
    <strong className={cn('aui-md-strong font-semibold', className)} {...props} />
  ),
  sup: ({ className, ...props }) => (
    <sup className={cn('aui-md-sup [&>a]:text-xs [&>a]:no-underline', className)} {...props} />
  ),
  pre: ({ className, ...props }) => (
    <pre
      className={cn(
        'aui-md-pre border-border/50 bg-muted/30 overflow-x-auto rounded-t-none rounded-b-xl border border-t-0 p-3.5 text-[13px] leading-relaxed',
        className,
      )}
      {...props}
    />
  ),
  img: ({ alt }) => (alt ? <span>{alt}</span> : null),
  code: function Code({ className, ...props }) {
    const isCodeBlock = useIsMarkdownCodeBlock()
    return (
      <code
        className={cn(
          !isCodeBlock && 'aui-md-inline-code bg-muted rounded-md px-1.5 py-0.5 font-mono text-[0.85em]',
          className,
        )}
        {...props}
      />
    )
  },
  CodeHeader,
})

function MessageActions({ entry, index }) {
  const chat = useContext(ChatContext)
  const question = entry.role === 'user'
  const busy = Boolean(chat.busy)
  const speaking = useAuiState((s) => s.message.speech != null)
  const speakable = useAuiState((s) => s.thread.capabilities.speech)
  return (
    <ActionBarPrimitive.Root
      hideWhenRunning
      autohide="never"
      className="pt-actions"
      aria-label={question ? '问题操作' : '回复操作'}
    >
      <ActionBarPrimitive.Copy asChild>
        <TooltipIconButton tooltip={question ? '复制问题' : '复制回复'}>
          <AuiIf condition={(s) => s.message.isCopied}>
            <CheckIcon className="animate-in zoom-in-50 fade-in duration-200 ease-out motion-reduce:animate-none" />
          </AuiIf>
          <AuiIf condition={(s) => !s.message.isCopied}>
            <CopyIcon className="animate-in zoom-in-75 fade-in duration-150 motion-reduce:animate-none" />
          </AuiIf>
        </TooltipIconButton>
      </ActionBarPrimitive.Copy>
      {question ? (
        <TooltipIconButton tooltip="编辑问题" disabled={busy} onClick={() => chat.edit(entry)}>
          <Pencil />
        </TooltipIconButton>
      ) : (
        <>
          {chat.messages[index - 1]?.role === 'user' && (
            <TooltipIconButton tooltip="重新生成" disabled={busy} onClick={() => chat.retry(index)}>
              <RefreshCwIcon />
            </TooltipIconButton>
          )}
          {chat.speechReady &&
            speakable &&
            entry.content &&
            (speaking ? (
              <ActionBarPrimitive.StopSpeaking asChild>
                <TooltipIconButton tooltip="停止朗读">
                  <Square />
                </TooltipIconButton>
              </ActionBarPrimitive.StopSpeaking>
            ) : (
              <ActionBarPrimitive.Speak asChild>
                <TooltipIconButton tooltip="朗读回复">
                  <Volume2 />
                </TooltipIconButton>
              </ActionBarPrimitive.Speak>
            ))}
          {!chat.temporary && chat.current && (
            <TooltipIconButton tooltip="从这里创建分支" disabled={busy} onClick={() => chat.fork(index)}>
              <GitBranch />
            </TooltipIconButton>
          )}
        </>
      )}
    </ActionBarPrimitive.Root>
  )
}

function UserMessage({ entry, index, pending }) {
  return (
    <MessagePrimitive.Root asChild>
      <article className="pt-message pt-question bui-theme" data-role="user" aria-label="我的问题">
        <UserBubble>
          {(entry.model || entry.missingModel) && (
            <span className="pt-file">
              <FileBox aria-hidden="true" />
              {entry.model?.name || '原附件不可用'}
            </span>
          )}
          <div dir="auto">
            <MessagePrimitive.Parts />
          </div>
        </UserBubble>
        {!pending && <MessageActions entry={entry} index={index} />}
      </article>
    </MessagePrimitive.Root>
  )
}
/*! Adapted from Horizon AI Template Free (MIT © 2023 Horizon UI).
 * https://dribbble.com/shots/21798539-Introducing-Horizon-AI-Template-Create-outstanding-AI-SaaS-Apps
 * https://github.com/horizon-ui/chatgpt-ai-template/tree/6e3bdb1f8d29f2a804760eca086d01377c626ec9
 * src/components/MessageBox.tsx and app/page.tsx:337–356. See Thread.Horizon.LICENSE.
 * Chakra layout props move to Thread.css. Keep the assistant-ui Markdown parts
 * and let the content set the height instead of reserving 450px per message.
 */
const parts = { Text: MarkdownText }
function MessageBoxChat({ output }) {
  return (
    <Card className="pt-message-box" style={{ display: output ? 'flex' : 'none' }}>
      {output ? <MessagePrimitive.Parts components={parts} /> : null}
    </Card>
  )
}

function AssistantMessage({ entry, index }) {
  const { apply, preview, setPreview, busy, data, sources } = useContext(ChatContext)
  return (
    <MessagePrimitive.Root asChild>
      <article className="pt-message pt-answer bui-theme" data-role="assistant" aria-label="助手回复">
        <div className="pt-agent">
          <span className="pt-agent-mark" aria-hidden="true">
            <Sparkles size={20} />
          </span>
          <span className="pt-provider">{sources?.[entry.provider] || entry.provider || '打印助手'}</span>
        </div>
        <div className="pt-response">
          <MessageBoxChat output={entry.content} />
          <DraftCard
            volume={data.catalog?.active?.volume}
            entry={entry}
            materials={data.materials || []}
            apply={apply}
            preview={preview}
            setPreview={setPreview}
            busy={!!busy}
          />
          <MessageActions entry={entry} index={index} />
        </div>
      </article>
    </MessagePrimitive.Root>
  )
}
function ThreadMessage() {
  const chat = useContext(ChatContext)
  const index = useAuiState((s) => s.message.index)
  const id = useAuiState((s) => s.message.id)
  const role = useAuiState((s) => s.message.role)
  if (id === 'working') {
    if (!chat.pending) return null
    return (
      <MessagePrimitive.Root asChild>
        <article className="pt-message pt-working" data-role="assistant">
          <style>{AVATAR_CSS}</style>
          <Working
            indicator={
              <span aria-hidden="true">
                <AgentFace name={chat.provider || 'Printroom'} state="Working" size={26} />
              </span>
            }
            label={
              chat.busy === 'upload'
                ? '正在上传模型'
                : '等待 ' + (chat.sources?.[chat.provider] || chat.provider || '助手') + ' 响应'
            }
          />
        </article>
      </MessagePrimitive.Root>
    )
  }
  const entry = chat.messages[index] ?? (index === chat.messages.length ? chat.pending : null)
  if (!entry || entry.role !== role || id !== 'turn-' + entry.key) return null
  if (role === 'user') return <UserMessage entry={entry} index={index} pending={entry === chat.pending} />
  return <AssistantMessage key={(chat.current || 'new') + ':' + entry.key} entry={entry} index={index} />
}
export default function Thread({ chat }) {
  return (
    <ChatContext.Provider value={chat}>
      <ThreadPrimitive.Messages>{() => <ThreadMessage />}</ThreadPrimitive.Messages>
    </ChatContext.Provider>
  )
}
