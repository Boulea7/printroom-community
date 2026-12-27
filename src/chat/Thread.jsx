/*! Adapted from https://github.com/assistant-ui/assistant-ui/tree/051af3400680fbbdf0aa84365359320d0f903ac3/packages/ui/src
 * components/react/assistant-ui/elements/{thread.aui,markdown-text,tooltip-icon-button}.tsx
 * hooks/use-copy-to-clipboard.ts
 * Local changes: Chinese labels, no remote image fetches, coss primitives,
 * Lobe UI ChatItem and Printroom's draft, retry and branch handlers.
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
import {
  createContext,
  forwardRef,
  memo,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { createPortal } from 'react-dom'
import { ThreadPrimitive, MessagePrimitive, ActionBarPrimitive, useAuiState } from '@assistant-ui/react'
import {
  MarkdownTextPrimitive,
  memoizeMarkdownComponents,
  useIsMarkdownCodeBlock,
} from '@assistant-ui/react-markdown'
import remarkGfm from 'remark-gfm'
import {
  CheckIcon,
  CopyIcon,
  TextQuote,
  WrapText,
  Maximize2,
  FileBox,
  Download,
  Paperclip,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Clock3,
  Share,
  ThumbsUp,
  ThumbsDown,
  GitBranch,
  Ellipsis,
  Pencil,
  RefreshCwIcon,
  Volume2,
  Square,
} from 'lucide-react'
import ChatItem from '@lobehub/ui/es/chat/ChatItem/ChatItem'
import LoadingDots from '@lobehub/ui/es/chat/LoadingDots/LoadingDots'
import FollowUp from '@lobehub/ui/es/FollowUp/FollowUp'
import { boxAxisChoices } from './draft.mjs'
import ActionIcon from '@lobehub/ui/es/ActionIcon/ActionIcon'
import TooltipGroup from '@lobehub/ui/es/Tooltip/TooltipGroup'
import TextArea from '@lobehub/ui/es/Input/TextArea'
import LobeButton from '@lobehub/ui/es/Button/Button'
import { Button } from '../upstream/coss/ui/button'
import { Card } from '../upstream/coss/ui/card'
import { Menu, MenuTrigger, MenuItem, MenuPopup } from '../upstream/coss/ui/menu'
import { Collapsible, CollapsibleTrigger, CollapsiblePanel } from '../upstream/coss/ui/collapsible'
import { Popover, PopoverTrigger, PopoverPopup, PopoverTitle } from '../upstream/coss/ui/popover'
import { Tabs, TabsList, TabsPanel, TabsTab } from '../upstream/coss/ui/tabs'
import {
  Dialog,
  DialogClose,
  DialogTrigger,
  DialogPopup,
  DialogTitle,
  DialogHeader,
  DialogDescription,
  DialogFooter,
} from '../upstream/coss/ui/dialog'
import { cn } from '../upstream/coss/lib/utils'
import {
  DraftCard,
  ThinkingState,
  AssistantAvatar,
  TooltipIconButton as SharedTooltipIconButton,
} from '../ui/ChatParts'
import { FileTypeIcon } from './AttachmentPromptBar'
import { hotendRoute } from '../h3c-materials.mjs'
import { formatTime } from '../preview-settings.mjs'
import { modelEstimate, splitChatMessagePreview, workshopLink } from './reply.mjs'
import { LiveText, EntityChip } from '../upstream/beautiful/Chat'
import { Textarea } from '../upstream/coss/ui/textarea'
import ComparisonTable from '@lobehub/ui/es/ComparisonTable/ComparisonTable'
import { ValuePill } from '../upstream/beautiful/raw/components/atoms/ValuePill'
import { editorActions, openQuestionEditor, watchExpandedEditor } from './question-editor.mjs'
import { versionDiff } from './version-diff.mjs'
import './Thread.css'

const ChatContext = createContext(null)
const CopyFallback = createContext(null)
const ReplyPreprocess = createContext(undefined)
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
  const manualCopy = useContext(CopyFallback)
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

  const copyToClipboard = async (value) => {
    if (!value) return
    const scopeGeneration = ++scopeGenerationRef.current
    clearTimeout(copiedTimerRef.current)
    setIsCopied(false)
    try {
      await navigator.clipboard.writeText(value)
    } catch {
      if (scopeGeneration === scopeGenerationRef.current) manualCopy(value)
      return
    }
    if (scopeGeneration !== scopeGenerationRef.current) return
    setIsCopied(true)
    copiedTimerRef.current = setTimeout(() => {
      copiedTimerRef.current = undefined
      setIsCopied(false)
    }, copiedDuration)
  }

  return { isCopied, copyToClipboard }
}

// Lobe UI src/Markdown/Typography.tsx · MIT. Keep assistant-ui's safe Markdown renderer.
const markdownPlugins = [remarkGfm]
const Typography = memo(function Typography({ children, fontSize, lineHeight, marginMultiple }) {
  return (
    <article
      className="pt-markdown"
      style={{
        '--lobe-markdown-font-size': fontSize + 'px',
        '--lobe-markdown-line-height': lineHeight,
        '--lobe-markdown-margin-multiple': marginMultiple,
      }}
    >
      {children}
    </article>
  )
})
const MarkdownText = memo(function MarkdownText() {
  const preprocess = useContext(ReplyPreprocess)
  return (
    <Typography fontSize={16} lineHeight={1.7} marginMultiple={0.8}>
      <MarkdownTextPrimitive
        preprocess={preprocess}
        smooth={false}
        remarkPlugins={markdownPlugins}
        className="aui-md"
        components={defaultComponents}
        skipHtml
        defer
      />
    </Typography>
  )
})
/*! Beautiful UI CodeBlock.tsx, MIT © 2026 Shane Levine (upstream/beautiful/LICENSE).
 * Use the Code listing, file header, line gutter and highlighting without
 * demo defaults. Bound highlighting work for generated CAD data. */
const KEYWORDS = new Set([
  'import',
  'from',
  'export',
  'default',
  'async',
  'function',
  'const',
  'let',
  'var',
  'await',
  'return',
  'if',
  'else',
  'for',
  'while',
  'new',
  'throw',
  'try',
  'catch',
  'null',
  'true',
  'false',
  'undefined',
])
const TOKEN =
  /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`[^`]*`|\b\d+(?:\.\d+)?\b|\b(?:import|from|export|default|async|function|const|let|var|await|return|if|else|for|while|new|throw|try|catch|null|true|false|undefined)\b|(?<![\w$])[A-Za-z_$][\w$]*(?=\s*\())/g

function highlight(text) {
  const nodes = []
  let last = 0
  let k = 0
  for (const m of text.matchAll(TOKEN)) {
    const idx = m.index ?? 0
    const t = m[0]
    if (idx > last) nodes.push(<span key={k++}>{text.slice(last, idx)}</span>)
    let color
    let weight
    if (/^["'`]/.test(t) || /^\d/.test(t))
      color = 'var(--orange)' // string / number
    else if (KEYWORDS.has(t))
      color = 'var(--accent-ink)' // keyword / import / conditional
    else {
      color = 'var(--ink)'
      weight = 500
    } // function call
    nodes.push(
      <span key={k++} style={{ color, fontWeight: weight }}>
        {t}
      </span>,
    )
    last = idx + t.length
  }
  if (last < text.length) nodes.push(<span key={k++}>{text.slice(last)}</span>)
  return nodes
}

function FileIcon() {
  return (
    <svg
      aria-hidden
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="shrink-0 text-ink-3"
    >
      <path d="M17.25 6.75 22.5 12l-5.25 5.25m-10.5 0L1.5 12l5.25-5.25m7.5-3-4.5 16.5" />
    </svg>
  )
}

function CodeBlock({ language, code }) {
  const { isCopied, copyToClipboard } = useCopyToClipboard()
  const [wrap, setWrap] = useState(false)
  const lines = code.split('\n')
  const label = language || '代码'
  return (
    <div className="pt-code w-full overflow-hidden rounded-card bg-surface shadow-card">
      <div className="aui-code-header-root flex h-11 items-center gap-2 border-b border-line px-4 text-[12.5px]">
        <span className="inline-flex min-w-0 items-center gap-[7px]">
          <FileIcon />
          <span className="truncate font-mono leading-none text-ink">{label}</span>
        </span>
        <span className="ml-auto flex items-center">
          <TooltipIconButton tooltip="自动换行" aria-pressed={wrap} onClick={() => setWrap(!wrap)}>
            <WrapText />
          </TooltipIconButton>
          <TooltipIconButton
            tooltip={isCopied ? '已复制代码' : '复制代码'}
            onClick={() => copyToClipboard(code)}
            disabled={!code}
          >
            {isCopied ? <CheckIcon /> : <CopyIcon />}
          </TooltipIconButton>
        </span>
      </div>
      <div
        className="aui-md-pre py-3 font-mono text-[12.5px] leading-[1.65] text-ink-2"
        data-wrap={wrap}
        tabIndex={0}
        role="region"
        aria-label={label + '，代码内容'}
      >
        {lines.length > 1200 ? (
          <code>{code}</code>
        ) : (
          <div
            className="pt-listing relative"
            style={{
              '--gutter': Math.max(3, String(lines.length).length + 2) + 'ch',
            }}
          >
            {lines.map((line, i) => (
              <div key={i} className="grid items-start">
                <span className="select-none text-center text-[11px] text-ink-3" aria-hidden="true">
                  {i + 1}
                </span>
                <code className="pr-3 pl-1">
                  {line.length > 1200 || code.length > 30000 ? line : highlight(line)}
                </code>
              </div>
            ))}
          </div>
        )}
      </div>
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
      className={cn(
        'aui-md-h3 mt-4 mb-1.5 scroll-m-20 text-base font-semibold first:mt-0 last:mb-0',
        className,
      )}
      {...props}
    />
  ),
  h4: ({ className, ...props }) => (
    <h4
      className={cn(
        'aui-md-h4 mt-3.5 mb-1 scroll-m-20 text-base font-medium first:mt-0 last:mb-0',
        className,
      )}
      {...props}
    />
  ),
  h5: ({ className, ...props }) => (
    <h5
      className={cn('aui-md-h5 mt-3 mb-1 text-sm font-semibold first:mt-0 last:mb-0', className)}
      {...props}
    />
  ),
  h6: ({ className, ...props }) => (
    <h6
      className={cn('aui-md-h6 mt-3 mb-1 text-sm font-medium first:mt-0 last:mb-0', className)}
      {...props}
    />
  ),
  p: ({ className, ...props }) => (
    <p className={cn('aui-md-p my-3 leading-relaxed first:mt-0 last:mb-0', className)} {...props} />
  ),
  a: ({ className, href, children }) =>
    /^https?:\/\//i.test(href || '') || workshopLink(href) || hotendRoute(href) ? (
      <a
        className={cn('aui-md-a underline underline-offset-2', className)}
        href={workshopLink(href) || hotendRoute(href) ? '/' + href : href}
        target="_blank"
        rel="noopener noreferrer"
      >
        {children}
        {hotendRoute(href) && <span className="sr-only">（在新标签页打开指南）</span>}
        {workshopLink(href) && <span className="sr-only">（在新标签页打开工坊）</span>}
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
  SyntaxHighlighter: CodeBlock,
})

// One listener per thread. Quotes stay within a single visible message body.
function quoteText(text, provider, codexMode) {
  if (!text) return
  window.getSelection()?.removeAllRanges()
  window.dispatchEvent(
    new CustomEvent('printroom:quote', {
      detail: { text, provider, codexMode },
    }),
  )
}
function QuoteSelection() {
  const [quote, setQuote] = useState(null)
  useEffect(() => {
    let frame
    const dismiss = () => setQuote(null)
    const selectionChanged = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const selection = window.getSelection()
        if (!selection?.rangeCount || selection.isCollapsed) return dismiss()
        const range = selection.getRangeAt(0)
        const node = range.commonAncestorContainer
        const el = node.nodeType === 1 ? node : node.parentElement
        if (!el?.closest('.pt-answer .aui-md,.pt-question [data-slot="user-bubble"],.pt-excerpt'))
          return dismiss()
        const text = selection.toString().trim()
        if (!text) return dismiss()
        const rect = range.getBoundingClientRect()
        const left = Math.max(70, Math.min(window.innerWidth - 70, rect.left + rect.width / 2))
        const top = rect.top > 64 ? rect.top - 48 : Math.min(window.innerHeight - 50, rect.bottom + 8)
        const origin = el.closest('.pt-message')?.dataset
        setQuote({
          text,
          left,
          top,
          provider: origin?.provider || 'local',
          codexMode: origin?.codexMode,
        })
      })
    }
    const escape = (e) => {
      if (e.key === 'Escape') dismiss()
    }
    document.addEventListener('selectionchange', selectionChanged)
    document.addEventListener('keydown', escape)
    window.addEventListener('scroll', dismiss, true)
    window.addEventListener('resize', dismiss)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('selectionchange', selectionChanged)
      document.removeEventListener('keydown', escape)
      window.removeEventListener('scroll', dismiss, true)
      window.removeEventListener('resize', dismiss)
    }
  }, [])
  return (
    quote &&
    createPortal(
      <Button
        className="pt-quote"
        variant="outline"
        style={{ left: quote.left, top: quote.top }}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          quoteText(quote.text, quote.provider, quote.codexMode)
          setQuote(null)
        }}
      >
        <TextQuote />
        引用选文
      </Button>,
      document.body,
    )
  )
}

/*! Beautiful UI StreamingText.tsx, MIT © 2026 Shane Levine (upstream/beautiful/LICENSE).
 * SourceChip and expandable sources list, with local file icons in place of
 * domains and remote links. Use the reply's own bindings, never current drafts. */
function SourceChip({ source }) {
  if (!source) return null
  return (
    <span
      className="pt-source-chip ml-0 mr-1 inline-flex h-4.5 items-center gap-1 rounded-[5px] bg-inset px-[3px] align-middle text-[10.5px] text-ink-2 shadow-hairline"
      style={{ animation: 'pop-in 250ms cubic-bezier(0.23,1,0.32,1) both' }}
    >
      <FileBox aria-hidden="true" className="source-avatar size-3 rounded-[3px]" />
      <span>{source.role}</span>
    </span>
  )
}

function replySources(entry) {
  const input = entry.sourceModel
  const output = entry.model
  const a = input?.id || entry.sourceModelId
  const b = output?.id || entry.modelId
  if (a && a === b) return [{ id: a, model: output || input, role: '输入与结果' }]
  return [
    (input || a) && { id: a, model: input, role: '输入' },
    (output || b) && { id: b, model: output, role: '结果' },
  ].filter(Boolean)
}

const importedAt = new Intl.DateTimeFormat('zh-CN', {
  dateStyle: 'medium',
  timeStyle: 'short',
})
function sourceInfo({ model, id }, compare) {
  // The open model's dimensions and face count already appear above.
  // Show geometry here only to compare a distinct input against its result.
  return [
    id && '#' + id.slice(0, 8),
    Number.isSafeInteger(model?.size) && model.size.toLocaleString('zh-CN') + ' 字节',
    Number.isFinite(Date.parse(model?.createdAt)) && '入库 ' + importedAt.format(new Date(model.createdAt)),
    compare &&
      model?.dimensions?.length === 3 &&
      model.dimensions.every(Number.isFinite) &&
      model.dimensions.map((n) => Number(n.toFixed(2))).join(' × ') + ' mm',
    compare && Number.isSafeInteger(model?.triangles) && model.triangles.toLocaleString('zh-CN') + ' 面',
  ]
    .filter(Boolean)
    .join(' · ')
}

// Lobe UI src/ActionIconGroup/ActionIconGroup.tsx · MIT. Actions use only the files bound to this turn.
function SourceActions({ source }) {
  const chat = useContext(ChatContext)
  const model = source.model
  if (!model?.id) return null
  const selected = model.id === chat.selectedId && !chat.staged
  const attachLabel = selected ? '正在使用' : chat.staged ? '请先处理待上传文件' : '用于下一条消息'
  const downloadLabel = '下载' + source.role + '文件'
  // ActionIconGroup 6.32 shares one accessibility label across every item.
  // Its original TooltipGroup and ActionIcon primitives allow a distinct name per action.
  return (
    <TooltipGroup>
      <div role="group" aria-label={source.role + '文件操作'} className="pt-source-actions">
        <ActionIcon
          size="small"
          icon={selected ? CheckIcon : Paperclip}
          aria-label={attachLabel}
          title={attachLabel}
          active={selected}
          disabled={!!chat.busy || selected || chat.staged}
          onClick={() => chat.useSource(model)}
        />
        <ActionIcon
          size="small"
          icon={Download}
          aria-label={downloadLabel}
          title={downloadLabel}
          onClick={() => {
            const link = document.createElement('a')
            link.href = '/api/models/' + encodeURIComponent(model.id) + '/download'
            link.download = model.name || ''
            link.click()
          }}
        />
      </div>
    </TooltipGroup>
  )
}

function ReplySources({ entry }) {
  const [sourcesOpen, setSourcesOpen] = useState(false)
  const panel = useId()
  const sources = replySources(entry)
  if (!sources.length) return null
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-expanded={sourcesOpen}
        aria-controls={panel}
        aria-label={'关联文件 ' + sources.length + ' 个'}
        onClick={() => setSourcesOpen((current) => !current)}
        className="pt-sources-toggle ml-1.5 flex items-center gap-1.5 rounded-[6px] px-1 py-0.5 text-left transition-colors duration-150 hover:bg-hover"
      >
        <span className="flex -space-x-1" aria-hidden="true">
          {sources.map((source) => (
            <FileBox
              key={source.role}
              className="source-avatar size-3.5 rounded-full bg-surface shadow-[0_0_0_1.5px_var(--canvas)]"
            />
          ))}
        </span>
        <span className="text-[12px] text-ink-2">
          <span className="pt-related">关联</span>文件 {sources.length}
        </span>
      </Button>
      <div
        id={panel}
        aria-hidden={!sourcesOpen}
        inert={!sourcesOpen}
        className="pt-sources grid transition-[grid-template-rows,opacity] duration-300"
        style={{
          gridTemplateRows: sourcesOpen ? '1fr' : '0fr',
          opacity: sourcesOpen ? 1 : 0,
          transitionTimingFunction: 'cubic-bezier(0.23, 1, 0.32, 1)',
        }}
      >
        <div className="overflow-hidden">
          <ul className="mt-1.5 flex flex-col rounded-[10px] bg-inset p-1 shadow-hairline">
            {sources.map((source) => (
              <li
                key={source.role}
                className="flex items-start gap-2 rounded-[6px] px-1.5 py-1 text-[12px] text-ink-2 transition-colors duration-150 hover:bg-hover hover:text-ink"
              >
                <SourceChip source={source} />
                <div className="min-w-0 flex-1">
                  <bdi className="text-ink">{source.model?.name || '文件不可用'}</bdi>
                  <div className="tabular-nums">{sourceInfo(source, sources.length > 1)}</div>
                </div>
                {sourcesOpen && <SourceActions source={source} />}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </>
  )
}

// Beautiful UI DiffTable (MIT) with the same Lobe UI ComparisonTable as the attachment popover.
// Compare the fork point only. Later turns need not correspond to each other.
function VersionChanges({ current, other, materials, index, selected }) {
  const rows = versionDiff(current, other, 0, materials)
  if (!rows.length)
    return <p className="mb-4 text-sm text-muted-foreground">本轮没有可列出的模型或打印参数差异。</p>
  return (
    <div
      className="pt-version-changes"
      role="region"
      aria-label={`当前版本 ${index} 与预览版本 ${selected} 的参数变化`}
    >
      <div className="flex items-center gap-1.5">
        <span className="text-sm font-medium">本轮变化</span>
        <ValuePill tone="neutral">{rows.length} 项</ValuePill>
      </div>
      <ComparisonTable
        featureLabel="项目"
        options={[`当前 · ${index}`, `预览 · ${selected}`]}
        highlight={1}
        badgeRender={() => null}
        rows={rows.map(({ key, label, before, after }) => ({
          key,
          feature: label,
          values: [before, after].map((value, i) =>
            Array.isArray(value) ? (
              <span key={i} className="flex flex-wrap justify-center gap-1">
                {value.map(({ text, hex }, k) =>
                  hex ? (
                    <EntityChip key={k} monogram="" className="bcp-pill" color={hex} name={text} />
                  ) : (
                    <bdi key={k}>{text}</bdi>
                  ),
                )}
              </span>
            ) : (
              <bdi key={i}>{value}</bdi>
            ),
          ),
        }))}
      />
    </div>
  )
}

// Project the external store's branch state through the same Previous / Number / Next
// controls used in assistant-ui BranchPicker. Indices here are 1-based.
function VersionPreview({ version, disabled }) {
  const { index, count, paths } = version
  const chat = useContext(ChatContext)
  const [selection, setSelection] = useState(null)
  const selected = selection ?? index
  const path = paths[selected - 1]
  const { current, preview = [] } = selection === null ? {} : (version.inspect(path) ?? {})
  const list = useRef(null)
  useEffect(() => {
    if (selection !== null)
      list.current
        ?.querySelector('[aria-selected="true"]')
        ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [selection])
  return (
    <Dialog open={selection !== null} onOpenChange={(open) => setSelection(open ? index : null)}>
      <DialogTrigger
        className="pt-version-trigger"
        disabled={disabled}
        aria-label={`预览版本，当前第 ${index} 版，共 ${count} 版`}
        title="预览所有版本"
      >
        <span aria-live="polite" aria-atomic="true">
          {index} / {count}
        </span>
        <ChevronDown size={13} aria-hidden />
      </DialogTrigger>
      <DialogPopup
        className="max-w-2xl"
        initialFocus={() => list.current?.querySelector('[aria-selected="true"]')}
      >
        <DialogHeader className="p-5 pb-2">
          <DialogTitle className="text-base">版本预览</DialogTitle>
          <DialogDescription>
            选另一版对照本轮参数，配色名称取自当前库存。预览不会切换对话。
          </DialogDescription>
        </DialogHeader>
        <Tabs value={selected} onValueChange={setSelection} className="min-h-0 gap-0">
          <div className="shrink-0 overflow-x-auto px-5 py-2" ref={list}>
            <TabsList aria-label="选择预览版本" size="lg" activateOnFocus className="text-muted-foreground">
              {paths.map((item, i) => (
                <TabsTab value={i + 1} key={i}>
                  版本 {i + 1}
                  {!item && ' · 当前'}
                </TabsTab>
              ))}
            </TabsList>
          </div>
          {paths.map((item, i) => (
            <TabsPanel key={i} value={i + 1} className="pt-version-panel">
              {item && selected === i + 1 && (
                <VersionChanges
                  current={current}
                  other={preview}
                  materials={chat.data.materials}
                  index={index}
                  selected={selected}
                />
              )}
              {/* Plain text only. No live reply actions, model viewers or external Markdown resources. */}
              {selected === i + 1 &&
                preview.map((turn, n) => (
                  <div key={n} className="pt-version-turn" data-role={turn.role}>
                    {turn.role === 'assistant' && (
                      <div className="mb-1 text-xs text-muted-foreground">
                        {messageTitle(turn, chat.sources)}
                      </div>
                    )}
                    {(turn.model || turn.modelId) && (
                      <div className="flex items-center gap-1 text-xs">
                        <Paperclip size={13} className="shrink-0" aria-hidden />
                        <bdi>{turn.model?.name || '原模型不可用'}</bdi>
                      </div>
                    )}
                    <div dir="auto" className="whitespace-pre-wrap">
                      {turn.content}
                    </div>
                    {turn.warning && <div className="text-sm">{turn.warning}</div>}
                  </div>
                ))}
            </TabsPanel>
          ))}
        </Tabs>
        <div className="flex shrink-0 justify-end gap-2 border-t p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <DialogClose render={<Button variant="outline" />}>取消</DialogClose>
          <Button
            disabled={disabled || !path}
            onClick={() => {
              setSelection(null)
              version.apply(path)
            }}
          >
            {path ? `切换到版本 ${selected}` : '当前版本'}
          </Button>
        </div>
      </DialogPopup>
    </Dialog>
  )
}

function Versions({ version, busy }) {
  if (!version || version.count < 2) return null
  const { index, count, prev, next, disabled } = version
  return (
    <div role="group" aria-label="切换版本" className="pt-versions">
      <ActionIcon
        icon={ChevronLeft}
        aria-label="上一版本"
        title="上一版本"
        disabled={busy || disabled || index <= 1}
        onClick={prev}
      />
      <VersionPreview key={index} version={version} disabled={busy || disabled} />
      <ActionIcon
        icon={ChevronRight}
        aria-label="下一版本"
        title="下一版本"
        disabled={busy || disabled || index >= count}
        onClick={next}
      />
    </div>
  )
}

// A private review mark belongs only to the currently mounted answer.
function Feedback() {
  const [vote, setVote] = useState('')
  return (
    <div className="pt-feedback" role="group" aria-label="评价回复，仅标记当前页面">
      {[
        [ThumbsUp, '有帮助'],
        [ThumbsDown, '需改进'],
      ].map(([icon, label]) => (
        <ActionIcon
          key={label}
          icon={icon}
          aria-label={label}
          title={label + ' · 只在当前页面标记'}
          aria-pressed={vote === label}
          active={vote === label}
          size="small"
          onClick={() => setVote(vote === label ? '' : label)}
        />
      ))}
      <span role="status" className="sr-only">
        {vote && '已在当前页面标记为' + vote}
      </span>
    </div>
  )
}

function MessageActions({ entry, index, onEdit }) {
  const chat = useContext(ChatContext)
  const question = entry.role === 'user'
  const busy = Boolean(chat.busy)
  const version = chat.versionAt(index)
  const { isCopied: copied, copyToClipboard } = useCopyToClipboard()
  const speaking = useAuiState((s) => s.message.speech != null)
  const speakable = useAuiState((s) => s.thread.capabilities.speech)
  return (
    <ActionBarPrimitive.Root
      hideWhenRunning
      autohide="never"
      className="pt-actions"
      data-versions={version?.count > 1 || undefined}
      aria-label={question ? '问题操作' : '回复操作'}
    >
      <Versions version={version} busy={busy} />
      <TooltipIconButton
        tooltip={copied ? '已复制' : question ? '复制问题' : '复制回复'}
        onClick={() => copyToClipboard(entry.content)}
        data-copied={copied || undefined}
        disabled={!entry.content}
      >
        {copied ? (
          <CheckIcon className="animate-in zoom-in-50 fade-in duration-200 ease-out motion-reduce:animate-none" />
        ) : (
          <CopyIcon className="animate-in zoom-in-75 fade-in duration-150 motion-reduce:animate-none" />
        )}
      </TooltipIconButton>
      <span role="status" className="sr-only">
        {copied ? '已复制' : ''}
      </span>
      {question ? (
        <TooltipIconButton tooltip="编辑问题" disabled={busy} onClick={onEdit}>
          <Pencil />
        </TooltipIconButton>
      ) : (
        <>
          <Feedback />
          {chat.messages[index - 1]?.role === 'user' && (
            <TooltipIconButton tooltip="重新生成" disabled={busy} onClick={() => chat.retry(index)}>
              <RefreshCwIcon />
            </TooltipIconButton>
          )}
          {speaking && (
            <ActionBarPrimitive.StopSpeaking asChild>
              <TooltipIconButton tooltip="停止朗读">
                <Square />
              </TooltipIconButton>
            </ActionBarPrimitive.StopSpeaking>
          )}
          {/* Lobe UI src/ActionIconGroup/ActionIconGroup.tsx · MIT. Keep secondary actions behind one trigger. */}
          <Menu>
            <MenuTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon"
                  className="aui-button-icon"
                  aria-label="更多回复操作"
                  title="更多回复操作"
                />
              }
            >
              <Ellipsis />
            </MenuTrigger>
            <MenuPopup align="start" className="bui-theme ctb-menu pt-more">
              {entry.content && (
                <MenuItem disabled={busy} onClick={() => chat.shareReply(index)}>
                  <Share />
                  分享这条回复
                </MenuItem>
              )}
              {entry.content && (
                <MenuItem
                  disabled={busy}
                  onClick={() => quoteText(entry.content, entry.provider, entry.codexMode)}
                >
                  <TextQuote />
                  引用回复
                </MenuItem>
              )}
              {chat.speechReady && speakable && entry.content && !speaking && (
                <ActionBarPrimitive.Speak asChild>
                  <MenuItem>
                    <Volume2 />
                    朗读回复
                  </MenuItem>
                </ActionBarPrimitive.Speak>
              )}
              {!chat.temporary && chat.current && (
                <MenuItem disabled={busy} onClick={() => chat.fork(index)}>
                  <GitBranch />
                  从这里创建分支
                </MenuItem>
              )}
            </MenuPopup>
          </Menu>
          <ReplySources entry={entry} />
        </>
      )}
    </ActionBarPrimitive.Root>
  )
}

// Keep the optional fullscreen panel outside the initial thread download.
// A network failure must leave the inline text, attachment and actions intact.
function useQuestionModal() {
  const [Modal, setModal] = useState(null)
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    let live = true
    import('@lobehub/ui/es/Modal/Modal').then(
      ({ default: component }) => {
        if (live) setModal(() => component)
      },
      () => {
        if (live) setModal(false)
      },
    )
    return () => {
      live = false
    }
  }, [retry])
  return [
    Modal,
    () => {
      setModal(null)
      setRetry((n) => n + 1)
    },
  ]
}

// Adapted from Lobe UI src/chat/MessageInput/MessageInput.tsx (MIT).
// Use its TextArea branch on both surfaces; print prompts don't need the code editor.
function QuestionEditor({ entry, index, cancel, finish }) {
  const chat = useContext(ChatContext)
  const [value, setValue] = useState(entry.content)
  const input = useRef(null)
  const hint = useId()
  const wideHint = useId()
  const [expanded, setExpanded] = useState(false)
  const [discarding, setDiscarding] = useState(false)
  const [LobeModal, retryModal] = useQuestionModal()
  const expandLabel = LobeModal === false ? '放大窗口加载失败，点此重试' : '放大编辑问题'
  const large = useRef(null)
  const cursor = useRef(null)
  const expandedField = useCallback((field) => {
    large.current = field
    if (!field) return
    const dispose = watchExpandedEditor(field)
    return () => {
      large.current = null
      dispose()
    }
  }, [])
  const counter =
    value.length > 2000 ? '超出 ' + (value.length - 2000) + ' 字' : '保留原版本 · ' + value.length + ' / 2000'
  function bookmark(field) {
    if (field) cursor.current = [field.selectionStart, field.selectionEnd, field.selectionDirection]
  }
  function restore(field) {
    if (field && cursor.current) {
      field.setSelectionRange(...cursor.current)
      if (field.selectionStart === field.value.length) field.scrollTop = field.scrollHeight
    }
    return field
  }
  function collapse() {
    bookmark(large.current)
    setExpanded(false)
  }
  const { canTransfer, canRevise } = editorActions(chat, value, entry.content)
  function dismiss() {
    if (value === entry.content) cancel()
    else setDiscarding(true)
  }
  function confirm() {
    if (canRevise) chat.revise(index, value.trim())
  }
  useLayoutEffect(() => openQuestionEditor(input.current, chat.stopScroll), [])
  return (
    <div className="pt-edit">
      <TextArea
        ref={input}
        aria-label="编辑问题"
        aria-describedby={hint}
        autoSize={{ minRows: 2, maxRows: 10 }}
        variant="borderless"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing || e.keyCode === 229) return
          if (e.key === 'Escape') {
            e.preventDefault()
            e.stopPropagation()
            dismiss()
          }
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault()
            e.stopPropagation()
            confirm()
          }
        }}
      />
      <div className="pt-edit-footer">
        <div className="pt-edit-meta">
          <span id={hint} role="status">
            {chat.staged && value.length <= 2000 ? '先处理下方附件才能发送' : counter}
          </span>
          <ActionIcon
            size="small"
            icon={LobeModal === false ? RefreshCwIcon : Maximize2}
            aria-label={expandLabel}
            title={expandLabel}
            loading={LobeModal === null}
            onClick={() => {
              if (LobeModal === false) return retryModal()
              if (!LobeModal) return
              bookmark(input.current)
              setExpanded(true)
            }}
          />
        </div>
        <LobeButton
          variant="ghost"
          disabled={!canTransfer}
          onClick={() => {
            chat.edit({ ...entry, content: value.trim() }, finish)
          }}
        >
          转到输入框
        </LobeButton>
        <LobeButton variant="secondary" onClick={dismiss}>
          取消
        </LobeButton>
        <LobeButton
          variant="primary"
          aria-keyshortcuts="Control+Enter Meta+Enter"
          disabled={!canRevise}
          onClick={confirm}
        >
          确认修改
        </LobeButton>
      </div>
      <Dialog open={discarding} onOpenChange={setDiscarding}>
        <DialogPopup finalFocus={input}>
          <DialogHeader>
            <DialogTitle>放弃这次修改？</DialogTitle>
            <DialogDescription>原问题和下一问都会保留，刚才的改动将丢失。</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>继续编辑</DialogClose>
            <Button onClick={cancel}>放弃修改</Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
      {LobeModal && (
        <LobeModal
          className="pt-question-modal"
          title="编辑问题"
          allowFullscreen
          draggable={false}
          open={expanded}
          width={736}
          height="min(76dvh, 680px)"
          styles={{ body: { padding: '4px 16px', minHeight: 0 }, footer: { padding: '12px 16px' } }}
          initialFocus={() => restore(large.current)}
          onCancel={collapse}
          afterClose={() => restore(input.current)?.focus({ preventScroll: true })}
          footer={
            <div className="pt-modal-actions">
              <span id={wideHint}>{counter}</span>
              <LobeButton variant="primary" onClick={collapse}>
                保留修改并返回
              </LobeButton>
            </div>
          }
        >
          <TextArea
            ref={expandedField}
            aria-label="放大编辑区"
            aria-describedby={wideHint}
            value={value}
            variant="borderless"
            style={{ height: '100%', alignItems: 'stretch' }}
            styles={{ input: { fontSize: 16, lineHeight: 1.65, height: '100%', maxHeight: 'none' } }}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || e.keyCode === 229) e.stopPropagation()
            }}
          />
        </LobeModal>
      )}
    </div>
  )
}

// coss ui chat/chat-collapsible-message.tsx (MIT, src/ui/LICENSE.coss).
// Keep the original markdown and message runtime mounted only in the full panel.
// Start open to avoid hiding warnings or edits behind an automatic summary.
function ChatCollapsibleMessage({ text, children, side }) {
  const { stopScroll } = useContext(ChatContext)
  const [open, setOpen] = useState(true)
  const root = useRef(null)
  const align = () => {
    if (!root.current) return
    stopScroll()
    root.current.scrollIntoView({ block: 'start' })
  }
  const { preview, remainder } = useMemo(() => splitChatMessagePreview(text), [text])
  if (!remainder) return children
  const Icon = open ? ChevronUp : ChevronDown
  const name = side === 'outgoing' ? '问题' : '回复'
  return (
    <Collapsible
      ref={root}
      open={open}
      onOpenChange={(next) => {
        stopScroll()
        setOpen(next)
        requestAnimationFrame(align)
      }}
      className="flex min-w-0 flex-col"
    >
      <div className="grid min-w-0 grid-cols-1">
        {!open && (
          <div data-slot="chat-collapsible-preview" className="pt-excerpt col-start-1 row-start-1 self-start">
            {preview}…
          </div>
        )}
        <CollapsiblePanel
          onTransitionEnd={(event) => {
            if (event.target === event.currentTarget && event.propertyName === 'height' && open)
              requestAnimationFrame(align)
          }}
          className="col-start-1 row-start-1 min-w-0 motion-reduce:transition-none"
        >
          <div aria-hidden={!open || undefined} className={open ? undefined : 'invisible'}>
            {children}
          </div>
        </CollapsiblePanel>
      </div>
      <CollapsibleTrigger
        type="button"
        className="pt-expand flex w-fit items-center gap-1 text-start text-xs transition-colors"
      >
        {open ? '收起' + name : '展开完整' + name}
        <Icon aria-hidden className="size-3.5 shrink-0" />
      </CollapsibleTrigger>
    </Collapsible>
  )
}

function UserMessage({ entry, index, pending }) {
  const chat = useContext(ChatContext)
  const [editing, setEditing] = useState(false)
  const root = useRef(null)
  function cancel() {
    setEditing(false)
    requestAnimationFrame(() => root.current?.querySelector('[aria-label="编辑问题"]')?.focus())
  }
  function edit() {
    if (entry.missingModel || (entry.modelId && !entry.model)) return chat.edit(entry)
    setEditing(true)
  }
  return (
    <MessagePrimitive.Root asChild>
      <article
        ref={root}
        className="pt-message bui-theme pt-question"
        data-turn={entry.key}
        data-provider={entry.provider}
        data-codex-mode={entry.codexMode}
        data-role="user"
        aria-label="我的问题"
      >
        <ChatItem
          avatar={{ title: '我' }}
          showAvatar={false}
          placement="right"
          variant="bubble"
          message={entry.content}
          editing={editing}
          actionsWrapWidth={96}
          belowMessage={!pending && !editing && <MessageActions entry={entry} index={index} onEdit={edit} />}
          aboveMessage={
            (entry.model || entry.missingModel) && (
              <span className="pt-file">
                <FileTypeIcon name={entry.model?.name} size={30} />
                <span>
                  <bdi>{entry.model?.name || '原附件不可用'}</bdi>
                  {entry.model?.dimensions?.length === 3 && (
                    <small>{entry.model.dimensions.join(' × ')} mm</small>
                  )}
                </span>
              </span>
            )
          }
          renderMessage={() =>
            editing ? (
              <QuestionEditor entry={entry} index={index} cancel={cancel} finish={() => setEditing(false)} />
            ) : (
              <ChatCollapsibleMessage text={entry.content} side="outgoing">
                <div dir="auto" data-slot="user-bubble">
                  <MessagePrimitive.Parts />
                </div>
              </ChatCollapsibleMessage>
            )
          }
        />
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
function MessageBoxChat({ output, estimate }) {
  return (
    <Card className="pt-message-box" style={{ display: output ? 'flex' : 'none' }}>
      {output && (
        <ChatCollapsibleMessage text={estimate?.preprocess(output) ?? output} side="incoming">
          <ReplyPreprocess.Provider value={estimate?.preprocess}>
            <MessagePrimitive.Parts components={parts} />
          </ReplyPreprocess.Provider>
        </ChatCollapsibleMessage>
      )}
    </Card>
  )
}

function Estimate({ estimate }) {
  return (
    <Popover>
      <PopoverTrigger
        className="pt-time"
        aria-label={`查看打印估时依据，${estimate.copies} 份约 ${estimate.minutes} 分钟`}
      >
        <Clock3 size={13} aria-hidden />
        {estimate.copies > 1 && estimate.copies + ' 份 · '}打印约 {formatTime(estimate.minutes)}
        <ChevronDown size={13} aria-hidden />
      </PopoverTrigger>
      <PopoverPopup className="pt-receipt">
        <PopoverTitle>打印估时</PopoverTitle>
        <p>{estimate.receipt}</p>
      </PopoverPopup>
    </Popover>
  )
}

function Suggestions({ entry, index }) {
  const chat = useContext(ChatContext)
  if (
    chat.busy ||
    chat.staged ||
    index !== chat.messages.length - 1 ||
    entry.missingModel ||
    entry.missingSourceModel
  )
    return null
  const model = entry.model || entry.sourceModel
  if (entry.provider === 'local' && entry.boxAxisMm && !model && !chat.selectedId) {
    const question = chat.messages[index - 1]
    const choices = boxAxisChoices(question, entry.boxAxisMm)
    if (!choices.length) return null
    return (
      <div role="group" aria-label="补充收纳盒尺寸，选择后可以编辑再发送">
        <FollowUp
          classNames={{ items: 'pt-follow' }}
          items={choices}
          onFollowUp={(content) => chat.edit({ ...question, content })}
        />
      </div>
    )
  }
  if (!model || chat.selectedId !== model.id) return null
  const suggestions = [
    { label: '缩小试打', message: '打印比例再小一点，先打 1 份。' },
    { label: '选择配色', message: '现在有哪些可用颜色？哪些已经上盘？' },
    { label: '估算排期', message: '这个模型预计打印多久？目前排队要等多久？' },
  ]
  return (
    <div role="group" aria-label="继续提问，选项会填入输入框">
      <FollowUp classNames={{ items: 'pt-follow' }} items={suggestions} onFollowUp={chat.followUp} />
    </div>
  )
}

// Lobe UI src/chat/ChatItem/components/Title.tsx · MIT. Name each actual route, not the currently selected one.
function messageTitle(entry, sources) {
  const name =
    entry.provider === 'codex'
      ? entry.codexMode === 'cli'
        ? '本机 Codex'
        : entry.codexMode === 'api'
          ? 'Codex API'
          : 'Codex'
      : sources?.[entry.provider] || entry.provider || '打印助手'
  return name
}

// Only inspect earlier turns. The active composer and later edits cannot change a reply's origin.
function inputLabel(entry, messages, index) {
  const inputId = entry.sourceModel?.id || entry.sourceModelId
  if (!inputId) return null
  let usedAsInput = false
  let lastOutput
  for (let i = index - 1; i >= 0; i--) {
    const turn = messages[i]
    if (turn.role !== 'assistant') continue
    const out = turn.model?.id || turn.modelId
    const source = turn.sourceModel?.id || turn.sourceModelId
    if (out && out !== source) {
      lastOutput ??= out
      if (out === inputId) return lastOutput === inputId ? '上次结果' : '历史结果'
      if (source === inputId) usedAsInput = true
    }
  }
  return usedAsInput ? '原件' : '输入'
}

function AssistantMessage({ entry, index }) {
  const {
    apply,
    preview,
    setPreview,
    busy,
    data,
    sources,
    messages,
    dockKey,
    dockModel,
    syncDock,
    stopScroll,
  } = useContext(ChatContext)
  const estimate = useMemo(() => modelEstimate(entry), [entry])
  return (
    <MessagePrimitive.Root asChild>
      <article
        className="pt-message pt-answer bui-theme"
        data-turn={entry.key}
        data-provider={entry.provider}
        data-codex-mode={entry.codexMode}
        data-role="assistant"
        aria-label="助手回复"
      >
        <ChatItem
          variant="docs"
          showTitle
          titleAddon={estimate && <Estimate estimate={estimate} />}
          avatarProps={{ size: 34 }}
          avatar={{
            avatar: <AssistantAvatar provider={entry.provider} size={34} />,
            title: messageTitle(entry, sources),
          }}
          message={entry.content}
          renderMessage={() => (
            <div className="pt-response">
              {entry.localReason && <div className="pt-route">{entry.localReason}</div>}
              <MessageBoxChat output={entry.content} estimate={estimate} />
              <DraftCard
                onInspectParameters={stopScroll}
                onInspectEarlier={entry.key !== messages.at(-1)?.key ? stopScroll : undefined}
                inputLabel={inputLabel(entry, messages, index)}
                dockKey={dockKey}
                syncDock={syncDock}
                dockModel={dockModel}
                volume={data.catalog?.active?.volume}
                entry={entry}
                materials={data.materials || []}
                apply={apply}
                preview={preview}
                setPreview={setPreview}
                busy={!!busy}
              />
            </div>
          )}
          belowMessage={
            <>
              <MessageActions entry={entry} index={index} />
              <Suggestions entry={entry} index={index} />
            </>
          }
        />
      </article>
    </MessagePrimitive.Root>
  )
}
/*! Beautiful UI StreamText.tsx (MIT, upstream/beautiful/LICENSE).
 * Render real provider deltas, never the registry demo's simulated typing.
 * No markdown, links, attachments or actions before validation. */
function WorkingReply({ chat }) {
  const { pending, sources, busy, progressLabel } = chat
  const provider = pending.provider || chat.provider
  const text = useSyncExternalStore(pending.subscribe, pending.getText)
  const label =
    busy === 'upload'
      ? '正在上传模型'
      : progressLabel || '等待 ' + (sources?.[provider] || provider || '助手') + ' 响应'
  return (
    <MessagePrimitive.Root asChild>
      <article className="pt-message pt-working bui-theme" data-role="assistant" aria-label="助手回复中">
        <div className="pt-progress">
          <ThinkingState provider={provider} label={label} />
          {text ? <span className="pt-unchecked">待校验</span> : <LoadingDots size={4} gap={3} />}
        </div>
        {text && (
          <div className="pt-delta" dir="auto" aria-live="off">
            <LiveText text={text} streaming={label === '正在生成回复'} blurTail={0} />
          </div>
        )}
      </article>
    </MessagePrimitive.Root>
  )
}

function ThreadMessage() {
  const chat = useContext(ChatContext)
  const index = useAuiState((s) => s.message.index)
  const id = useAuiState((s) => s.message.id)
  const role = useAuiState((s) => s.message.role)
  if (id === 'working') return chat.pending ? <WorkingReply chat={chat} /> : null
  const entry = chat.messages[index] ?? (index === chat.messages.length ? chat.pending : null)
  if (!entry || entry.role !== role || id !== 'turn-' + entry.key) return null
  if (role === 'user')
    return (
      <UserMessage
        key={(chat.current || 'new') + ':' + entry.key + ':' + entry.content}
        entry={entry}
        index={index}
        pending={entry === chat.pending}
      />
    )
  return (
    <AssistantMessage
      key={(chat.current || 'new') + ':' + entry.key + ':' + (entry.model?.id || entry.content)}
      entry={entry}
      index={index}
    />
  )
}
export default function Thread({ chat }) {
  const [manualCopy, setManualCopy] = useState('')
  const copyField = useRef(null)
  return (
    <ChatContext.Provider value={chat}>
      <CopyFallback.Provider value={setManualCopy}>
        {!chat.busy && <QuoteSelection key={chat.current} />}
        <ThreadPrimitive.Messages>{() => <ThreadMessage />}</ThreadPrimitive.Messages>
      </CopyFallback.Provider>
      {manualCopy && (
        <Dialog open onOpenChange={(open) => !open && setManualCopy('')}>
          <DialogPopup initialFocus={copyField} className="overflow-y-auto">
            <DialogHeader>
              <DialogTitle>手动复制</DialogTitle>
              <DialogDescription>
                浏览器无法写入剪贴板。请长按选中文字并复制，或按 ⌘C / Ctrl+C。
              </DialogDescription>
              <Textarea
                ref={copyField}
                aria-label="待复制内容"
                className="pt-manual-copy"
                value={manualCopy}
                readOnly
                onFocus={(e) => e.currentTarget.select()}
              />
            </DialogHeader>
          </DialogPopup>
        </Dialog>
      )}
    </ChatContext.Provider>
  )
}
