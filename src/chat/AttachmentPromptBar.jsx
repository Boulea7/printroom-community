/*! Adapted from Beautiful UI PromptBar.tsx, MIT © 2026 Shane Levine.
 * See ../upstream/beautiful/{LICENSE,raw/components/primitives/PromptBar.tsx}.
 * Use its token parser, icon, plus control and attachment chip. Real files
 * replace demo sources. assistant-ui handles navigation, coss handles focus.
 */
import { lazy, Suspense, useState, useCallback, useMemo } from 'react'
import { ChevronRight, Eye } from 'lucide-react'
import { Menu } from '@base-ui/react/menu'
import { formatFileSize } from '../upstream/arc/file-dropzone'
import { Button } from '../upstream/coss/ui/button'
import { Dialog, DialogHeader, DialogTitle, DialogDescription, DialogPopup } from '../upstream/coss/ui/dialog'
import {
  AlertDialog,
  AlertDialogPopup,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
} from '../upstream/coss/ui/alert-dialog'
import { Input } from '../upstream/coss/ui/input'
import { Spinner } from '../upstream/coss/ui/spinner'
import { TooltipIconButton } from '../ui/ChatParts'
import './AttachmentPromptBar.css'

const ModelViewer = lazy(() => import('../ModelViewer'))

// Include Chinese filenames and extensions. Do not match e-mail addresses or URLs.
export function parseToken(draft) {
  const match = /(^|\s)([@/])([^\s@/]*)$/.exec(draft)
  if (!match) return null
  return {
    kind: match[2] === '@' ? 'at' : 'slash',
    query: match[3].toLowerCase(),
    start: match.index + match[1].length,
  }
}

function Icon({ children, size = 15, strokeWidth = 1.8 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  )
}

export function AttachmentTrigger({ disabled, uploading }) {
  return (
    <Menu.Trigger
      type="button"
      render={<TooltipIconButton tooltip="添加文件或工具" />}
      className="pc2-btn pc2-plus flex shrink-0 items-center justify-center rounded-full transition-colors duration-150 active:scale-[0.94]"
      disabled={disabled}
    >
      {uploading ? (
        <Spinner />
      ) : (
        <Icon size={16} strokeWidth={2}>
          <path d="M6 9l6 6 6-6" />
        </Icon>
      )}
    </Menu.Trigger>
  )
}

export function UploadButton({ disabled, onClick }) {
  return (
    <Button
      type="button"
      variant="ghost"
      className="pc2-upload flex shrink-0 items-center gap-1 rounded-full font-medium transition-colors duration-150"
      onClick={onClick}
      disabled={disabled}
    >
      <Icon size={16}>
        <path d="m21.4 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48" />
      </Icon>
      上传文件
    </Button>
  )
}

function dimensionsOf(model) {
  const values = model?.dimensions
  return Array.isArray(values) && values.length === 3 && values.every((v) => Number.isFinite(v) && v >= 0)
    ? values
    : null
}

// A user message carries the attached input in model, whereas an assistant
// message uses model for a generated result. A follow-up with only a source
// leaves its provenance unchanged. Persisted turns may only have IDs.
function attachmentHistory(messages = [], id) {
  if (!id) return { kind: '模型' }
  let kind = '模型'
  for (let i = messages.length - 1; i >= 0; i--) {
    const turn = messages[i]
    if (turn.role !== 'assistant') continue
    const output = turn.model?.id || turn.modelId
    const input = turn.sourceModel?.id || turn.sourceModelId
    if (output === id && input !== id) return { kind: '结果', before: dimensionsOf(turn.sourceModel) }
    if (input === id) {
      if (output && output !== id) return { kind: '原件' }
      kind = '原件'
    }
  }
  return { kind }
}

// A geometry comparison is meaningful only if both models have measured bounds.
function geometryLabel(dimensions, before) {
  if (!dimensions) return ''
  if (before) {
    const axis = dimensions.findIndex((n, i) => n !== before[i])
    if (axis !== -1) return ['宽', '深', '高'][axis] + ' ' + before[axis] + ' → ' + dimensions[axis] + ' mm'
  }
  return dimensions.join(' × ') + ' mm'
}

export function summary(item) {
  if (!item) return ''
  const format = item.format || item.name.split('.').pop()
  return [
    format?.toUpperCase(),
    item.size && formatFileSize(item.size),
    dimensionsOf(item) && item.dimensions.join(' × ') + ' mm',
  ]
    .filter(Boolean)
    .join(' · ')
}

export function AttachmentChip({ chat, disabled, preview }) {
  const { unresolved, model, file, pending, inlineModel, attach, apply } = chat
  const selected = file || model
  if (pending || (!selected && !unresolved)) return null
  const uploading = chat.busy === 'upload'
  const name = unresolved ? '找不到原模型，请重新选择' : selected.name
  const { kind, before } = file ? { kind: '原件' } : attachmentHistory(chat.messages, model?.id)
  const dimensions = dimensionsOf(selected)
  const sizeLabel = dimensions ? ' · ' + dimensions.join(' × ') + ' mm' : ''
  const description = (inlineModel ? '沿用的' : '') + kind + ' ' + name + sizeLabel
  const previewLabel = file ? '入库预览' : '预览'
  const geometry = geometryLabel(dimensions, before)
  const caption = file ? (uploading ? '正在上传' : '发送时上传') : (inlineModel ? '沿用' : '') + kind
  const detail = geometry || (selected?.size ? formatFileSize(selected.size) : '')
  return (
    <div
      key={model?.id || name}
      className={
        'pc2-file flex items-center gap-1.5 bg-field py-1 pr-1 pl-1.5 text-ink-2 shadow-hairline rounded-chip' +
        (inlineModel ? ' pc2-follow' : '')
      }
    >
      {unresolved ? (
        <strong className="pc2-missing">{name}</strong>
      ) : (
        <Button
          variant="ghost"
          className={'pc2-file-preview ' + (inlineModel ? 'pc2-follow-preview' : 'pc2-setting')}
          disabled={disabled}
          aria-label={previewLabel + description}
          title={previewLabel + description}
          onClick={preview}
        >
          <FileTypeIcon name={name} size={34} />
          <span className="pc2-file-info">
            <span className="pc2-file-primary">
              <strong>{caption}</strong>
              {detail && <span className="pc2-follow-measure">{detail}</span>}
            </span>
            <span className="pc2-follow-name">{name}</span>
          </span>
          {!uploading && (
            <span className="pc2-follow-action">
              <Eye aria-hidden="true" />
              {previewLabel}
            </span>
          )}
        </Button>
      )}
      {!unresolved && !inlineModel && model && !file && (
        <Button
          variant="ghost"
          className="pc2-setting pc2-go"
          onClick={() => apply({ model })}
          disabled={disabled}
        >
          去设置
          <ChevronRight />
        </Button>
      )}
      {!uploading && (
        <TooltipIconButton
          className="pc2-btn flex items-center justify-center rounded-full transition-colors duration-100"
          tooltip="移除附件"
          disabled={disabled}
          onClick={() => attach(null)}
        >
          <Icon size={10} strokeWidth={2.5}>
            <path d="M18 6L6 18M6 6l12 12" />
          </Icon>
        </TooltipIconButton>
      )}
      {!inlineModel && !unresolved && !/\.stl$/i.test(name) && (
        <small className="pc2-conversion">修改后输出 STL，不保留颜色或装配。</small>
      )}
    </div>
  )
}

// Keep the dialog mounted above both chip positions. A successful preview upload
// can turn the pending file into an inline model before the await resolves.
export function useAttachmentPreview(chat) {
  const [target, setTarget] = useState(null)
  const [replacement, setReplacement] = useState(null)
  function chooseModel(item) {
    if (chat.uploadBlocking) return chat.openUploads()
    if (chat.file) setReplacement(item)
    else chat.attach(item)
  }
  async function preview() {
    if (chat.busy) return
    const item = chat.file ? await chat.previewFile() : chat.model
    if (!item) return
    chat.setPreview(null)
    setTarget(item)
  }
  const active = target && target.id === chat.model?.id && !chat.file
  return {
    preview,
    chooseModel,
    dialog:
      replacement && chat.file ? (
        <AlertDialog open onOpenChange={(open) => !open && setReplacement(null)}>
          <AlertDialogPopup>
            <AlertDialogHeader>
              <AlertDialogTitle>换用模型库中的文件？</AlertDialogTitle>
              <AlertDialogDescription className="break-all">
                每次只能使用一个模型。选择「{replacement.name}」后，「{chat.file.name}」将从草稿移除，不会上传。
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <Button variant="outline" onClick={() => setReplacement(null)}>
                保留原文件
              </Button>
              <Button
                onClick={() => {
                  chat.attach(replacement)
                  setReplacement(null)
                }}
              >
                换用模型
              </Button>
            </AlertDialogFooter>
          </AlertDialogPopup>
        </AlertDialog>
      ) : (
        active && (
          <Dialog open onOpenChange={(open) => !open && setTarget(null)}>
            <DialogPopup className="pc2-preview" bottomStickOnMobile={false}>
              <DialogHeader>
                <DialogTitle>{target.name}</DialogTitle>
                <DialogDescription>
                  {summary(target)}
                  {target.triangles ? ' · ' + target.triangles.toLocaleString() + ' 面' : ''}
                </DialogDescription>
              </DialogHeader>
              <div className="pc2-viewer">
                <Suspense fallback={<Spinner />}>
                  <ModelViewer model={target} volume={chat.data?.catalog?.active?.volume} />
                </Suspense>
              </div>
            </DialogPopup>
          </Dialog>
        )
      ),
  }
}

/*! Lobe UI src/FileTypeIcon/FileTypeIcon.tsx and src/FileTypeIcon/components/FileIcon.tsx
 * MIT © 2023 LobeHub, see src/upstream/lobe/LICENSE. File-only adapter, local palette. */
const FORMAT_COLORS = new Map([
  ['stl', '#3f6bd7'],
  ['obj', '#12836c'],
  ['3mf', '#8052c4'],
])
export function FileTypeIcon({ name = '', size = 32 }) {
  const filetype = name.includes('.') ? name.split('.').pop().toLowerCase() : ''
  const filetypeShort = filetype.length > 4 ? filetype.slice(0, 4) : filetype
  const fontSize = filetypeShort.length > 3 ? 24 / (4 + (filetypeShort.length - 3)) : 6
  const iconColor = FORMAT_COLORS.get(filetype) || '#737786'
  return (
    <svg
      className="lobe-file-type-icon"
      height={size}
      width={size}
      style={{ width: size, height: size }}
      viewBox="0 0 24 24"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <path d="M6 2a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8l-6-6H6z" fill={iconColor} />
      <path d="M14 2l6 6h-4a2 2 0 01-2-2V2z" fill="#fff" fillOpacity=".5" />
      {filetypeShort && (
        <text fill="#fff" fontSize={fontSize} fontWeight="bold" textAnchor="middle" x="50%" y="70%">
          {filetypeShort.toUpperCase()}
        </text>
      )}
      <path
        d="M6 2a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8l-6-6H6z"
        fill="transparent"
        stroke="currentColor"
        strokeOpacity=".08"
        strokeWidth={0.5}
      />
    </svg>
  )
}

// Lobe UI src/ActionIcon/ActionIcon.tsx · MIT © 2023 LobeHub, src/upstream/lobe/LICENSE.
// coss tooltip/button host keeps the tooltip and keyboard accessible name in sync.
const buttonVariant = { borderless: 'ghost', filled: 'secondary', outlined: 'outline' }
export function ActionIcon({
  active,
  className = '',
  disabled,
  icon: IconNode,
  loading,
  onClick,
  size = 'small',
  title,
  variant = 'borderless',
  ...rest
}) {
  const popupTriggerLabel = rest['aria-label'] ?? title
  return (
    <TooltipIconButton
      {...rest}
      tooltip={title}
      aria-label={popupTriggerLabel}
      disabled={disabled || loading}
      type="button"
      className={'lobe-action-icon ' + className}
      data-active={active || undefined}
      data-size={size}
      variant={buttonVariant[variant]}
      onClick={onClick}
    >
      {loading ? <Spinner /> : <IconNode aria-hidden="true" style={{ pointerEvents: 'none' }} />}
    </TooltipIconButton>
  )
}

// Lobe UI src/ActionIconGroup/ActionIconGroup.tsx · MIT © 2023 LobeHub, src/upstream/lobe/LICENSE.
export function ActionIconGroup({
  variant = 'filled',
  disabled,
  actionIconProps,
  items = [],
  horizontal = true,
  onActionClick,
  className = '',
  size = 'small',
  ...rest
}) {
  const tooltipPlacement = useMemo(
    () => actionIconProps?.side || (horizontal ? 'top' : 'right'),
    [actionIconProps, horizontal],
  )
  return (
    <div
      className={'lobe-action-icon-group inline-flex items-center ' + className}
      data-variant={variant}
      data-horizontal={horizontal}
      {...rest}
    >
      {items.map((item) => {
        const { icon, key, label, onClick, loading, ...itemRest } = item
        return (
          <ActionIcon
            icon={icon}
            key={key}
            loading={loading}
            size={size}
            title={label}
            side={tooltipPlacement}
            onClick={(event) => {
              onActionClick?.({ domEvent: event, key: String(key), keyPath: [String(key)] })
              onClick?.(event)
            }}
            {...actionIconProps}
            {...itemRest}
            disabled={disabled || loading || itemRest.disabled}
          />
        )
      })}
    </div>
  )
}

// Lobe UI src/Upload/Upload.tsx and src/Upload/helpers.ts · MIT © 2023 LobeHub.
// Keep every selection for per-file error reporting in Uploads, including rejected files.
export const modelAccept = '.stl,.obj,.3mf'
export const matchesAccept = (file, accept) => {
  const patterns = accept
    ?.split(',')
    .map((pattern) => pattern.trim().toLowerCase())
    .filter(Boolean)
  if (!patterns?.length) return true
  const fileName = file.name.toLowerCase()
  const fileType = (file.type || '').toLowerCase()
  return patterns.some((pattern) => {
    if (pattern.startsWith('.')) return fileName.endsWith(pattern)
    if (pattern.endsWith('/*')) return fileType.startsWith(pattern.slice(0, -1))
    return fileType === pattern
  })
}
export function UploadInput({ inputRef, disabled, onFiles, ...rest }) {
  const handleInputChange = useCallback(
    (event) => {
      const files = event.target.files ? [...event.target.files] : []
      event.target.value = ''
      if (files.length > 0) onFiles(files)
    },
    [onFiles],
  )
  return (
    <Input
      unstyled
      nativeInput
      accept={modelAccept}
      disabled={disabled}
      multiple
      ref={inputRef}
      type="file"
      hidden
      onChange={handleInputChange}
      {...rest}
    />
  )
}
