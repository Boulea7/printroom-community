import LocalFilePreview from '../ui/LocalFilePreview'
/*! Adapted from Beautiful UI PromptBar.tsx, MIT © 2026 Shane Levine.
 * See ../upstream/beautiful/{LICENSE,raw/components/primitives/PromptBar.tsx}.
 * Use its token parser, icon, plus control and attachment chip. Real files
 * replace demo sources. assistant-ui handles navigation, coss handles focus.
 */
import { lazy, Suspense, useState, useCallback, useMemo, useRef, useLayoutEffect } from 'react'
import { ArrowUpRight, Check, ChevronRight, Eye, Plus, RefreshCw, Store, X } from 'lucide-react'
import { Menu } from '@base-ui/react/menu'
import LobeButton from '@lobehub/ui/es/Button/Button'
import ActionIcon from '@lobehub/ui/es/ActionIcon/ActionIcon'
import TooltipGroup from '@lobehub/ui/es/Tooltip/TooltipGroup'
import LobeFileTypeIcon from '@lobehub/ui/es/FileTypeIcon/FileTypeIcon'
import {
  Command,
  CommandDialog,
  CommandDialogPopup,
  CommandEmpty,
  CommandFooter,
  CommandInput,
  CommandItem,
  CommandList,
  CommandPanel,
} from '../upstream/coss/ui/command'
import { SegmentedControl } from '../ui/SegmentedControl'
import { workshopBytes } from '../workshop/import.mjs'
import {
  catalogFile,
  catalogItem,
  attachmentTag,
  pickLibrary,
  pickWorkshop,
  workshopItemTab,
  workshopSources,
} from './picker.mjs'
import { formatFileSize } from '../model-size.mjs'
import { previewSwatches, previewVersions } from './preview-color.mjs'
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

export function AttachmentTrigger({ disabled, uploading }) {
  return (
    <Menu.Trigger
      type="button"
      render={<TooltipIconButton tooltip="添加文件或工具" />}
      className="pc2-btn pc2-plus flex shrink-0 items-center justify-center rounded-full transition-colors duration-150 active:scale-[0.94]"
      disabled={disabled}
    >
      {uploading ? <Spinner /> : <Plus aria-hidden="true" />}
    </Menu.Trigger>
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

function emptyWorkshop(section, query, pasted) {
  if (pasted) return '此处未找到该链接，可在工坊核对来源。'
  if (section === '全部') return '没有匹配的模型。可到工坊继续搜索。'
  if (query) return '这里没有匹配的作品，试试「全部」。'
  if (section === '我的链接') return '还没有保存链接。可在工坊保存 MakerWorld 作品。'
  if (section === '收藏') return '还没有收藏。可在工坊点击作品旁的爱心。'
  return '暂无最近浏览的作品。'
}

// coss Command owns keyboard navigation, focus trapping, and the active item.
// Keep library searches private, even when users switch to the public catalogue.
export function ModelPicker({ chat, mode, close, chooseModel, open }) {
  const workshop = mode === 'workshop'
  const [query, setQuery] = useState('')
  const [reading, setReading] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  async function reloadLibrary() {
    if (refreshing) return
    setRefreshing(true)
    setError('')
    try {
      await chat.refresh()
    } catch {
      setError('模型库未更新，请稍后重试。')
    } finally {
      setRefreshing(false)
    }
  }
  const [error, setError] = useState('')
  const request = useRef(null)
  useLayoutEffect(() => () => request.current?.abort(), [])
  const [section, setSection] = useState('全部')
  const [revision, refresh] = useState(0)
  const historyId = chat.user?.historyId
  useLayoutEffect(() => {
    if (!workshop) return
    const update = () => refresh((value) => value + 1)
    window.addEventListener('storage', update)
    window.addEventListener('focus', update)
    return () => {
      window.removeEventListener('storage', update)
      window.removeEventListener('focus', update)
    }
  }, [workshop])
  const sources = useMemo(
    () => (workshop ? workshopSources(historyId) : null),
    [workshop, historyId, revision],
  )
  const { results, pasted, tab } = useMemo(
    () => (sources ? pickWorkshop(sources, section, query) : { results: pickLibrary(chat.models, query) }),
    [sources, section, query, chat.models],
  )
  const label = workshop ? '搜索创意工坊' : '搜索我的模型'
  function dismiss() {
    request.current?.abort()
    close()
  }
  async function select(item) {
    if (request.current || chat.busy) return
    if (!workshop) {
      close()
      chooseModel(item)
      return
    }
    const controller = new AbortController()
    request.current = controller
    setReading(item.id)
    setError('')
    try {
      const bytes = await workshopBytes(item, controller.signal)
      controller.signal.throwIfAborted()
      // Mirror a local drop. Do not upload, invoke an assistant, or replace
      // the user's current attachment without going through the normal picker.
      chat.stageFiles([catalogFile(item, bytes)])
      close()
    } catch (e) {
      if (!controller.signal.aborted) setError(e.message || '模型未能读取，请重试。')
    } finally {
      request.current = null
      if (!controller.signal.aborted) setReading('')
    }
  }
  return (
    <CommandDialog open onOpenChange={(value) => !value && dismiss()}>
      <CommandDialogPopup aria-label={label} className="pc2-picker" finalFocus={chat.composer}>
        <Command
          items={sources ? sources[section] : chat.models}
          filteredItems={results}
          value={query}
          onValueChange={setQuery}
          itemToStringValue={(item) => (workshop ? item.title : item.name)}
        >
          <div className="pc2-query">
            <CommandInput
              aria-label={label}
              maxLength={workshop ? 2048 : 120}
              autoComplete="off"
              spellCheck={false}
              readOnly={!!reading}
              placeholder={workshop ? '搜索作品、链接或配置号…' : '搜索文件名、尺寸、格式或编号…'}
              showClear={!reading}
              clearProps={{ 'aria-label': '清除搜索' }}
            />
            <Button variant="ghost" size="icon" aria-label="关闭模型列表" onClick={dismiss}>
              <X />
            </Button>
          </div>
          {sources && (
            <SegmentedControl
              className="pc2-sources"
              label="工坊来源"
              options={Object.keys(sources)}
              value={section}
              disabled={!!reading}
              onChange={setSection}
            />
          )}
          <CommandPanel data-slot="command-panel">
            <CommandEmpty>
              {workshop
                ? emptyWorkshop(section, query, pasted)
                : query
                  ? '没有匹配的文件，请试试尺寸或编号。'
                  : '暂无模型，请先上传或从创意工坊选择。'}
            </CommandEmpty>
            <CommandList>
              {(item) => {
                const external = workshop && item.url
                const current = !workshop && item.id === chat.model?.id
                return (
                  <CommandItem
                    key={item.id}
                    value={item}
                    disabled={!!reading}
                    render={external && !reading ? <a {...workshopItemTab(item)} tabIndex={-1} /> : undefined}
                    onClick={external ? undefined : () => select(item)}
                  >
                    {external ? (
                      <Store aria-hidden size={18} />
                    ) : workshop ? (
                      <img src={item.image} alt="" width={48} height={40} loading="lazy" />
                    ) : (
                      <FileTypeIcon name={item.name} size={30} />
                    )}
                    <span className="pc2-model-row">
                      <span>{workshop ? item.title : item.name}</span>
                      <small>
                        {external ? (
                          <>
                            <span className="pc2-site">MakerWorld · </span>
                            {item.region === 'cn' ? '中国站' : '国际站'}
                            <span className="pc2-site-fact">{' · #' + item.modelId}</span>
                            {item.profileId && (
                              <span className="pc2-site-fact">{' · 配置 #' + item.profileId}</span>
                            )}
                            {item.savedLink && section !== '我的链接' && (
                              <span className="pc2-site-fact"> · 已保存</span>
                            )}
                          </>
                        ) : workshop ? (
                          item.dimensions.join(' × ') + ' mm · ' + item.material
                        ) : (
                          summary(item) + ' · #' + item.id.slice(0, 8)
                        )}
                      </small>
                    </span>
                    {reading === item.id ? (
                      <Spinner />
                    ) : external ? (
                      <span>
                        <span className="pc2-outbound">新标签页查看</span>
                        <ArrowUpRight size={14} aria-hidden />
                      </span>
                    ) : current ? (
                      <Check aria-label="当前附件" />
                    ) : (
                      <span>{workshop ? '添加附件' : '选用'}</span>
                    )}
                  </CommandItem>
                )
              }}
            </CommandList>
          </CommandPanel>
          {error && <p role="alert">{error}</p>}
          <CommandFooter>
            <span role="status">
              {refreshing
                ? '刷新中…'
                : reading
                  ? '正在读取模型…'
                  : results.length + (workshop ? ' 件作品' : ' 个模型')}
            </span>
            {!workshop && (
              <ActionIcon
                title="刷新模型库"
                aria-label="刷新模型库"
                icon={RefreshCw}
                size="small"
                loading={refreshing}
                disabled={refreshing}
                onClick={reloadLibrary}
              />
            )}
            <Button
              variant="ghost"
              size="sm"
              disabled={!!reading}
              onClick={() => open(workshop ? 'library' : 'workshop')}
            >
              {workshop ? '我的模型' : '搜索创意工坊'}
            </Button>
            {workshop && (
              <LobeButton
                className="pc2-workshop-link"
                variant="ghost"
                size="small"
                disabled={!!reading}
                {...tab}
              >
                <span>
                  <span className="pc2-site">新标签页</span>
                  {pasted ? '核对链接' : !tab.href.includes('q=') ? '打开工坊' : '搜索工坊'}
                </span>
                <ArrowUpRight size={14} aria-hidden />
              </LobeButton>
            )}
          </CommandFooter>
        </Command>
      </CommandDialogPopup>
    </CommandDialog>
  )
}

export function AttachmentChip({ chat, disabled, preview, reopen }) {
  const { unresolved, model, file, pending, inlineModel, attach, apply } = chat
  const selected = file || model
  if (pending || (!selected && !unresolved)) return null
  const uploading = chat.busy === 'upload'
  const name = unresolved ? '找不到原模型' : selected.name
  const { kind, before } = file ? { kind: '原件' } : attachmentHistory(chat.messages, model?.id)
  const catalog = catalogItem(file)
  const dimensions = dimensionsOf(catalog || selected)
  const sizeLabel = dimensions ? ' · ' + dimensions.join(' × ') + ' mm' : ''
  const tag = attachmentTag(selected, chat.models)
  const description = (inlineModel ? '沿用的' : '') + kind + ' ' + name + sizeLabel + (tag ? ' · ' + tag : '')
  const previewLabel = file ? '本机预览' : '预览'
  const geometry = geometryLabel(dimensions, before)
  const caption = catalog
    ? uploading
      ? '正在入库'
      : '工坊 · 发送时入库'
    : file
      ? uploading
        ? '正在上传'
        : '发送时上传'
      : (inlineModel ? '沿用' : '') + kind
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
        <>
          <span role="status" className="pc2-missing">
            {name}
            <small>#{String(unresolved).slice(0, 8)}</small>
          </span>
          <Button variant="ghost" className="pc2-setting pc2-go" onClick={reopen} disabled={disabled}>
            重选模型
          </Button>
        </>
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
            <span className="pc2-follow-name">
              {tag && tag + ' · '}
              {name}
            </span>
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
          title={'为「' + model.name + '」设置打印'}
          aria-label={'设置打印 · ' + model.name}
          onClick={() => apply({ model })}
          disabled={disabled}
        >
          设置打印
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
          <X aria-hidden />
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
  function chooseModel({ source: _, ...item }) {
    if (chat.uploadBlocking) return chat.openUploads()
    if (chat.file) setReplacement(item)
    else chat.attach(item)
  }
  const [localFile, setLocalFile] = useState(null)
  const previewTrigger = useRef(null)
  function preview(event) {
    if (chat.busy) return
    previewTrigger.current = event.currentTarget
    chat.setPreview(null)
    if (chat.file) setLocalFile(chat.file)
    else if (chat.model) setTarget(chat.model)
  }
  async function uploadPreview() {
    if (chat.busy || chat.file !== localFile) return
    setLocalFile(null)
    const item = await chat.previewFile()
    if (!item) return
    chat.setPreview(null)
    setTarget(item)
  }
  const canReplace = replacement && chat.models.some((m) => m.id === replacement.id)
  const active = target && target.id === chat.model?.id && !chat.file
  const version = active && previewVersions(chat.messages).find((item) => item.model.id === target.id)
  return {
    preview,
    chooseModel,
    dialog:
      replacement && chat.file ? (
        <AlertDialog open onOpenChange={(open) => !open && setReplacement(null)}>
          <AlertDialogPopup>
            <AlertDialogHeader>
              <AlertDialogTitle>换用模型库中的文件？</AlertDialogTitle>
              <AlertDialogDescription style={{ overflowWrap: 'anywhere' }}>
                {canReplace ? (
                  <>
                    选择
                    <bdi className="pc2-filename">
                      「{replacement.name} · #{replacement.id.slice(0, 8)}」
                    </bdi>
                    后，<bdi className="pc2-filename">「{chat.file.name}」</bdi>将从草稿移除，不会上传。
                  </>
                ) : (
                  <>
                    目标模型已移除。草稿中仍保留<bdi className="pc2-filename">「{chat.file.name}」</bdi>。
                  </>
                )}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <Button variant="outline" onClick={() => setReplacement(null)}>
                保留原文件
              </Button>
              <Button
                disabled={!canReplace}
                onClick={() => {
                  if (!canReplace) return
                  chat.attach(replacement)
                  setReplacement(null)
                }}
              >
                换用模型
              </Button>
            </AlertDialogFooter>
          </AlertDialogPopup>
        </AlertDialog>
      ) : localFile && localFile === chat.file ? (
        <LocalFilePreview
          file={localFile}
          trigger={previewTrigger}
          volume={chat.data?.catalog?.active?.volume}
          onClose={() => setLocalFile(null)}
          onUpload={uploadPreview}
        />
      ) : (
        active && (
          <Dialog open onOpenChange={(open) => !open && setTarget(null)}>
            <DialogPopup className="pc2-preview" finalFocus={previewTrigger} bottomStickOnMobile={false}>
              <DialogHeader>
                <DialogTitle>{target.name}</DialogTitle>
                <DialogDescription>
                  {[attachmentTag(target, chat.models), summary(target)].filter(Boolean).join(' · ')}
                  {target.triangles ? ' · ' + target.triangles.toLocaleString() + ' 面' : ''}
                </DialogDescription>
              </DialogHeader>
              <div className="pc2-viewer">
                <Suspense fallback={<Spinner />}>
                  <ModelViewer
                    model={target}
                    volume={chat.data?.catalog?.active?.volume}
                    swatches={previewSwatches(
                      chat.data?.materials || [],
                      version?.materialIds,
                      version?.previewHex,
                    )}
                  />
                </Suspense>
              </div>
            </DialogPopup>
          </Dialog>
        )
      ),
  }
}

// One extension palette for the attachment, the batch list and the transcript.
const FORMAT_COLORS = new Map([
  ['stl', '#3f6bd7'],
  ['obj', '#12836c'],
  ['3mf', '#8052c4'],
])
export function FileTypeIcon({ name = '', size = 32, className = '' }) {
  const filetype = name.includes('.') ? name.split('.').pop().toLowerCase() : ''
  return (
    <LobeFileTypeIcon
      className={'pr-attachment-file-type-icon ' + className}
      filetype={FORMAT_COLORS.has(filetype) ? filetype : 'file'}
      color={FORMAT_COLORS.get(filetype) || '#737786'}
      size={size}
      aria-hidden
    />
  )
}

// As in the source actions, each control needs a separate screen-reader label.
export function ActionIconGroup({ variant, items = [], disabled, size = 'small', className = '' }) {
  return (
    <TooltipGroup>
      <div className={'pr-attachment-action-icon-group ' + className}>
        {items.map(({ key, label, ...item }) => (
          <ActionIcon
            key={key}
            title={label}
            aria-label={label}
            size={size}
            variant={variant}
            {...item}
            disabled={disabled || item.loading || item.disabled}
          />
        ))}
      </div>
    </TooltipGroup>
  )
}

// Lobe UI src/Upload/Upload.tsx and src/Upload/helpers.ts · MIT © 2023 LobeHub.
// Keep every selection for per-file error reporting in Uploads, including rejected files.
export const modelAccept = '.stl,.obj,.3mf'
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
