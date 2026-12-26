import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Archive,
  Cloud,
  Search,
  RotateCcw,
  Folder,
  Check,
  Ellipsis,
  SquarePen,
  ArrowLeft,
  ArchiveRestore,
  ChevronRight,
  GitBranch,
  MessageCircle,
  Monitor,
  Pin,
  PinOff,
  ShieldCheck,
  SlidersHorizontal,
  Box,
  Trash2,
} from 'lucide-react'
import SearchBar from '@lobehub/ui/es/SearchBar/SearchBar'
import EntityCard from '@lobehub/ui/es/EntityCard/EntityCard'
import { SegmentedControl } from '../ui/SegmentedControl'
import { Select, SelectItem, SelectTrigger, SelectValue, SelectPopup } from '../upstream/coss/ui/select'
import { threadCommands } from '../upstream/assistant/thread-shortcuts'
import { Hotkey } from './Sidebar'
import { Kbd } from '../upstream/affect/kbd'
import { Button, Checkbox, Input, Switch, Dialog, DialogPopup, DialogTitle } from '../ui/coss'
import GlideMenu from '../upstream/beautiful/raw/components/primitives/GlideMenu'
import ConversationSync, { useSyncChanges } from './ConversationSync'
import './History.css'
export { SyncStatus } from './ConversationSync'

const labels = {
  shortcuts: '键盘快捷键',
  search: '搜索对话',
  archive: '已归档的对话',
  privacy: '对话记录与隐私',
  sync: '跨设备同步',
  manage: '管理对话',
  rename: '重命名对话',
  delete: '删除这条对话？',
  clear: '清空所有对话？',
}
const formatDate = new Intl.DateTimeFormat('zh-CN', {
  month: 'short',
  day: 'numeric',
})

// The same command descriptors drive the assistant-ui keyboard dispatcher in Chat.jsx.
const commandLabels = {
  new: '新对话',
  previous: '上一条对话',
  next: '下一条对话',
  rename: '重命名当前对话',
  pin: '置顶或取消置顶',
  archive: '归档当前对话',
  sidebar: '切换侧栏',
  composer: '聚焦输入框',
}
function Shortcuts() {
  return (
    <div className="ph-body">
      <dl className="ph-shortcuts">
        {[
          ['搜索对话', ['mod', 'K']],
          ['新对话', ['mod', 'shift', 'O']],
          ['切换侧栏', ['mod', 'shift', 'S']],
        ].map(([name, keys]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>
              <Hotkey keys={keys} />
            </dd>
          </div>
        ))}
        {threadCommands
          .filter((c) => commandLabels[c.id])
          .map((c) => (
            <div key={c.id}>
              <dt>{commandLabels[c.id]}</dt>
              <dd>
                <Hotkey keys={c.shortcut} />
              </dd>
            </div>
          ))}
      </dl>
      <p className="ph-note">
        使用方向键切换对话前，请先离开输入框。搜索时可用 ↑ ↓ 选择，回车打开，Esc 清空或关闭。
      </p>
    </div>
  )
}

const fold = (value) => value.normalize('NFKC').toLowerCase()
function Match({ text, query }) {
  const term = fold(query.trim())
  if (!term) return text
  const normalized = text.normalize('NFKC')
  const target = normalized.toLowerCase()
  let offset = 0,
    hit = target.indexOf(term)
  if (hit < 0 || target.length !== normalized.length) return text
  const out = []
  while (hit >= 0) {
    out.push(normalized.slice(offset, hit), <mark key={hit}>{normalized.slice(hit, hit + term.length)}</mark>)
    offset = hit + term.length
    hit = target.indexOf(term, offset)
  }
  out.push(normalized.slice(offset))
  return out
}
const composing = (e) => e?.nativeEvent?.isComposing || e?.isComposing || e?.keyCode === 229

const sortChoices = [
  { label: '置顶和最近', value: 'recent' },
  { label: '最早更新', value: 'oldest' },
  { label: '按标题', value: 'title' },
]
const topicKinds = [
  { label: '全部类型', value: 'any' },
  { label: '含模型', value: 'model' },
  { label: '已置顶', value: 'pinned' },
]
const topicPeriods = [
  { label: '不限时间', value: 'any' },
  { label: '最近 24 小时', value: 'day' },
  { label: '最近 7 天', value: 'week' },
  { label: '最近 30 天', value: 'month' },
]

function FileHit({ item, query }) {
  return (
    <span className="ph-file">
      <bdi dir="ltr">
        <Match text={item.modelLabel} query={query} />
      </bdi>
      <bdi title={item.snippet}>
        <Match text={item.snippet} query={query} />
      </bdi>
    </span>
  )
}

// Lobe UI EntityCard (MIT). The real button is its sibling so keyboard search,
// range selection and the separate menu still use the standard result actions.
function TopicCard({ item, query, batch, checked, current, busy, open, manage, toggle }) {
  const date = formatDate.format(item.updatedAt)
  const flags = [item.pinned && '已置顶', item.hasModel && '含模型', item.archived && '已归档'].filter(
    Boolean,
  )
  const action = batch ? '选择' : item.archived ? '恢复并打开' : '打开'
  const description = item.snippet || item.preview
  return (
    <div className="ph-card" data-selected={batch ? checked : current}>
      <EntityCard
        className="ph-entity"
        classNames={{ body: 'ph-entity-body', title: 'ph-entity-title' }}
        subtitle={
          <span className="ph-entity-project">
            {item.pinned ? (
              <Pin size={13} />
            ) : item.hasModel ? (
              <Box size={14} />
            ) : (
              <MessageCircle size={14} />
            )}
            <Match text={item.project || '未分组'} query={query} />
          </span>
        }
        title={<Match text={item.title} query={query} />}
        description={
          item.modelLabel ? (
            <FileHit item={item} query={query} />
          ) : description && description !== item.title ? (
            <Match text={description} query={query} />
          ) : undefined
        }
        meta={
          <span className="ph-entity-meta">
            {date} · {item.count} 条消息{item.hasModel ? ' · 含模型' : ''}
            {item.archived ? ' · 已归档' : ''}
          </span>
        }
      />
      <button
        type="button"
        data-thread-id={item.id}
        disabled={!!busy}
        aria-label={[
          action + ' ' + item.title,
          item.modelLabel,
          item.project,
          date,
          item.count + ' 条消息',
          ...flags,
        ]
          .filter(Boolean)
          .join('，')}
        aria-pressed={batch ? checked : undefined}
        aria-current={!batch && current ? 'page' : undefined}
        onClick={(event) => open(item, event.shiftKey)}
      />
      {batch ? (
        <span className="ph-corner">
          <Checkbox
            aria-label={'选中 ' + item.title}
            checked={checked}
            disabled={!!busy}
            onCheckedChange={(_, details) => toggle(item.id, details?.event?.shiftKey)}
          />
        </span>
      ) : (
        <Button
          variant="ghost"
          size="icon"
          className="ph-corner"
          aria-label={'管理对话 ' + item.title}
          disabled={!!busy}
          onClick={manage}
        >
          <Ellipsis />
        </Button>
      )}
    </div>
  )
}
function projects(rows) {
  return [...new Set(rows.map((r) => r.project).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, 'zh-CN', { numeric: true }),
  )
}
function Filter({ label, value, onChange, options }) {
  return (
    <Select
      items={options}
      value={value}
      onValueChange={(v) => {
        if (v != null) onChange(v)
      }}
    >
      <SelectTrigger aria-label={label} size="sm">
        <SelectValue />
      </SelectTrigger>
      <SelectPopup alignItemWithTrigger={false} className="ph-choice">
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectPopup>
    </Select>
  )
}

function ProjectField({ items, project, setProject, composingTitle, busy, autoFocus = false }) {
  return (
    <div className="ph-editor">
      <label htmlFor="ph-project">项目</label>
      <Input
        id="ph-project"
        aria-label="项目"
        nativeInput
        autoFocus={autoFocus}
        value={project}
        placeholder="输入项目名，留空取消分组"
        maxLength={32}
        disabled={!!busy}
        autoComplete="off"
        onChange={(e) => setProject(e.target.value)}
        onCompositionStart={() => {
          composingTitle.current = true
        }}
        onCompositionEnd={() => {
          composingTitle.current = false
        }}
        onKeyDownCapture={(e) => {
          if (composing(e)) e.stopPropagation()
        }}
      />
      {!!projects(items).length && (
        <div className="ph-tags">
          {projects(items).map((name) => (
            <Button
              key={name}
              type="button"
              size="sm"
              variant={project === name ? 'default' : 'outline'}
              aria-pressed={project === name}
              onClick={() => setProject(name === project ? '' : name)}
            >
              <span>{name}</span>
            </Button>
          ))}
        </div>
      )}
    </div>
  )
}

// Lobe UI src/EditableText/ControlInput.tsx · MIT · reset a dirty title, submit via the parent form.
function ControlInput({ value, input, setInput, isChineseInput, busy }) {
  const ref = useRef(null)
  const handleReset = () => {
    setInput(value)
    ref.current?.focus()
  }
  const dirty = value !== input
  return (
    <div className="ph-editor">
      <label htmlFor="ph-thread-title">对话标题</label>
      <div className="ph-edit-field">
        <Input
          id="ph-thread-title"
          ref={ref}
          nativeInput
          autoFocus
          autoComplete="off"
          disabled={busy}
          onFocus={(event) => event.currentTarget.select()}
          value={input}
          maxLength={80}
          onChange={(event) => setInput(event.target.value)}
          onCompositionStart={() => {
            isChineseInput.current = true
          }}
          onCompositionEnd={() => {
            isChineseInput.current = false
          }}
          onKeyDownCapture={(event) => {
            if ((isChineseInput.current || composing(event)) && ['Enter', 'Escape'].includes(event.key)) {
              event.stopPropagation()
              return
            }
            if (event.key === 'Enter' && event.shiftKey) event.preventDefault()
          }}
        />
        {dirty && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="还原标题"
            title="还原标题"
            disabled={busy}
            onClick={handleReset}
          >
            <RotateCcw />
          </Button>
        )}
        <small>{input.length}/80</small>
      </div>
    </div>
  )
}

/*! Adapted from Beautiful UI SearchList · https://www.beautifului.dev/r/search.json
 * Copyright (c) 2026 Shane Levine. MIT license, reproduced in src/ui/LICENSE.beautiful-ui.
 * Keep the input / clear / empty / GlideMenu structure. Search real messages by stable
 * thread ID, support Chinese IME, and provide a keyboard path for every menu action.
 */
function SearchList({ chat, archive, close, update }) {
  const [query, setQuery] = useState(chat.action.query || '')
  const [batch, setBatch] = useState(false)
  const [selection, setSelection] = useState([])
  const [confirm, setConfirm] = useState(false)
  const [targetProject, setTargetProject] = useState('')
  const movingIme = useRef(false)
  const input = useRef(null)
  const items = useRef(null)
  const { store, rows, busy, setAction } = chat
  const [sort, setSort] = useState(chat.action.sort || 'recent')
  const [project, setProject] = useState(chat.action.project)
  const [layout, setLayout] = useState(chat.action.layout || '列表')
  const [kind, setKind] = useState(chat.action.topicKind || 'any')
  const [period, setPeriod] = useState(chat.action.period || 'any')
  const [refine, setRefine] = useState(!!chat.action.refine)
  const cards = layout === '卡片'
  const filtered = kind !== 'any' || period !== 'any'
  const countFilters = Number(kind !== 'any') + Number(period !== 'any')
  const projectChoices = useMemo(
    () => [
      { label: '全部项目', value: 'all' },
      { label: '未分组', value: 'p:' },
      ...projects([...store.list(), { project }]).map((name) => ({
        label: name,
        value: 'p:' + name,
      })),
    ],
    [store, rows, project],
  )
  const models = chat.data.modelLibraryReady === false ? undefined : chat.models
  const results = useMemo(
    () =>
      store
        .list(query, { project, sort, models, period, kind, previews: cards })
        .filter((item) => (archive ? item.archived : query.trim() || !item.archived)),
    [query, project, sort, store, rows, archive, models, period, kind, cards],
  )
  const selected = results.filter((row) => selection.includes(row.id))
  const allSelected = selected.length === results.length && selected.length > 0
  const anchor = useRef(null)
  function toggle(id, extend = false) {
    const origin = anchor.current
    const start = results.findIndex((row) => row.id === origin)
    const end = results.findIndex((row) => row.id === id)
    if (extend && start >= 0 && end >= 0) {
      const range = results.slice(Math.min(start, end), Math.max(start, end) + 1).map((row) => row.id)
      setSelection((prev) =>
        prev.includes(origin)
          ? [...new Set([...prev, ...range])]
          : prev.filter((value) => !range.includes(value)),
      )
    } else {
      anchor.current = id
      setSelection((prev) => (prev.includes(id) ? prev.filter((value) => value !== id) : [...prev, id]))
    }
  }
  function reset(value = '') {
    anchor.current = null
    setQuery(value)
    setSelection([])
    setConfirm(false)
    items.current?.scrollTo({ top: 0 })
  }
  function apply(operation) {
    if (
      busy ||
      !selected.length ||
      (operation === 'delete' && confirm !== 'delete') ||
      (operation === 'move' && confirm !== 'move')
    )
      return
    if (['pin', 'unpin', 'move'].includes(operation)) {
      const moving = operation === 'move'
      const target = selected
        .filter((row) => moving || (!row.archived && row.pinned !== (operation === 'pin')))
        .map((row) => row.id)
      if (!target.length || !update(store.organize(target, operation, targetProject))) return
      setConfirm(false)
      setBatch(false)
      setSelection([])
      const verb = moving
        ? targetProject.trim()
          ? '移入项目'
          : '移出项目'
        : operation === 'pin'
          ? '置顶'
          : '取消置顶'
      chat.notify('已' + verb + ' ' + target.length + ' 条对话')
      return
    }
    const changed = []
    let ok = true
    for (const item of selected) {
      if (operation === 'delete') {
        ok = store.remove(item.id)
        if (ok) chat.discard(item.id)
      } else {
        const archiving = operation === 'archive'
        if (item.archived === archiving) continue
        ok = store.archive(item.id, archiving)
      }
      if (!ok) break
      changed.push(item.id)
    }
    const saved = update(ok)
    setConfirm(false)
    setSelection([])
    setBatch(false)
    if (['archive', 'delete'].includes(operation) && changed.includes(chat.current)) chat.newChat()
    if (!saved) {
      chat.notify('已完成 ' + changed.length + ' 条，后续操作已停止。请核对浏览器存储状态。', 'error')
      return
    }
    chat.notify(
      '已' +
        { archive: '归档', restore: '恢复', delete: '删除' }[operation] +
        ' ' +
        changed.length +
        ' 条对话',
    )
  }
  const activeCount = selected.filter((r) => !r.archived).length
  const archivedCount = selected.length - activeCount
  const pinAction = selected.some((r) => !r.archived && !r.pinned) ? 'pin' : 'unpin'
  const returnTo = {
    kind: archive ? 'archive' : 'search',
    query,
    project,
    sort,
    period,
    layout,
    topicKind: kind,
    refine,
  }
  function manage(item) {
    setAction({ id: item.id, title: item.title, kind: 'manage', returnTo: { ...returnTo, focusId: item.id } })
  }
  const focusId = chat.action.focusId
  useEffect(() => {
    const restored =
      focusId &&
      Array.from(items.current?.querySelectorAll('[data-thread-id]') || []).find(
        (button) => button.dataset.threadId === focusId,
      )
    if (restored && !restored.disabled) restored.focus()
    else input.current?.focus()
  }, [archive, focusId])
  const empty = results.length === 0
  const labels = {
    placeholder: archive
      ? '搜索归档、尺寸或 #编号'
      : chat.mobile
        ? '搜对话、尺寸或 #编号'
        : '搜标题、内容、项目、文件名、尺寸或 #编号',
    ariaLabel: archive ? '搜索归档' : '搜索对话',
    emptyTitle:
      query.trim() || project !== undefined || filtered
        ? '没有匹配的对话'
        : archive
          ? '暂无归档'
          : '还没有对话',
    emptyHint: filtered
      ? '可以扩大时间范围或清除筛选。'
      : project !== undefined
        ? '试试全部项目'
        : query.trim()
          ? '试试模型编号或外尺寸，如 48×32×16。仅匹配当前模型库的文件。'
          : archive
            ? '归档的对话可以在这里恢复。'
            : '开始对话后，可以在这里找到记录。',
  }

  function open(row, extend) {
    if (busy) return
    if (batch) {
      toggle(row.id, extend)
      return
    }
    close()
    chat.setDrawer(false)
    chat.choose(row.id, row.hitKey)
  }
  function move(event) {
    if (event.target.closest('[data-slot=select-trigger],[role=listbox]')) return
    if (composing(event)) {
      if (event.key === 'Escape') event.stopPropagation()
      return
    }
    if (event.key === 'Escape' && (batch || query)) {
      event.preventDefault()
      event.stopPropagation()
      if (confirm) {
        setConfirm(false)
        requestAnimationFrame(() => input.current?.focus())
        return
      } else if (batch) {
        setBatch(false)
        setSelection([])
      } else reset()
      input.current?.focus()
      return
    }
    if (!confirm && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault()
      input.current?.focus()
      input.current?.select()
      return
    }
    if (busy || confirm) return
    const fromInput = event.target === input.current
    if (event.key === 'Backspace' && !fromInput && event.target.closest('[data-thread-id]')) {
      event.preventDefault()
      input.current?.focus()
      return
    }
    if (event.key === 'Enter' && fromInput && results.length) {
      event.preventDefault()
      open(results[0])
      return
    }
    if (empty) return
    if (batch && !fromInput && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') {
      event.preventDefault()
      anchor.current = null
      setSelection(results.map((row) => row.id))
      return
    }
    if (!fromInput && ['Home', 'End'].includes(event.key)) {
      event.preventDefault()
      const choices = items.current.querySelectorAll('[data-thread-id]')
      choices[event.key === 'Home' ? 0 : choices.length - 1]?.focus()
      return
    }
    if (
      cards &&
      !fromInput &&
      ['ArrowLeft', 'ArrowRight'].includes(event.key) &&
      event.target.matches('[data-thread-id]')
    ) {
      const options = [...items.current.querySelectorAll('[data-thread-id]')]
      const candidate = options[options.indexOf(event.target) + (event.key === 'ArrowRight' ? 1 : -1)]
      if (candidate) {
        event.preventDefault()
        candidate.focus()
      }
      return
    }
    if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return
    const options = [...items.current.querySelectorAll('[data-thread-id]')]
    const index = options.indexOf(event.target.closest('[data-thread-id]'))
    const step =
      cards &&
      !fromInput &&
      options.length > 1 &&
      options[0].parentElement.offsetTop === options[1].parentElement.offsetTop
        ? 2
        : 1
    const next = event.key === 'ArrowDown' ? index + step : fromInput ? options.length - 1 : index - step
    event.preventDefault()
    ;(options[next] || input.current)?.focus()
  }
  return (
    <div className="ph-search" data-cards={cards} onKeyDownCapture={move}>
      <div className="ph-field">
        <SearchBar
          ref={input}
          value={query}
          onInputChange={reset}
          disabled={!!confirm}
          maxLength={160}
          spellCheck={false}
          autoComplete="off"
          placeholder={labels.placeholder}
          aria-label={labels.ariaLabel}
          size="large"
          variant="filled"
        />
      </div>
      {!batch && (
        <div className="ph-filters">
          <Filter
            label="筛选项目"
            options={projectChoices}
            value={project === undefined ? 'all' : 'p:' + project}
            onChange={(v) => {
              setProject(v === 'all' ? undefined : v.slice(2))
              reset(query)
            }}
          />
          <Filter
            label="对话排序"
            options={sortChoices}
            value={sort}
            onChange={(v) => {
              setSort(v)
              reset(query)
            }}
          />
          <Button
            variant={filtered ? 'outline' : 'ghost'}
            size="icon"
            className="ph-narrow"
            aria-expanded={refine}
            aria-label={filtered ? '筛选对话，已选 ' + countFilters + ' 项' : '筛选对话'}
            onClick={() => setRefine((v) => !v)}
          >
            <SlidersHorizontal />
            {filtered && <span aria-hidden>{countFilters}</span>}
          </Button>
          <SegmentedControl
            options={['列表', '卡片']}
            value={layout}
            onChange={(v) => {
              setLayout(v)
              reset(query)
            }}
            label="对话视图"
          />
        </div>
      )}
      {refine && !batch && (
        <div className="ph-filters ph-refine">
          <Filter
            label="内容类型"
            options={topicKinds}
            value={kind}
            onChange={(v) => {
              setKind(v)
              reset(query)
            }}
          />
          <Filter
            label="更新时间"
            options={topicPeriods}
            value={period}
            onChange={(v) => {
              setPeriod(v)
              reset(query)
            }}
          />
          <Button
            variant="ghost"
            size="sm"
            disabled={!filtered}
            onClick={() => {
              setKind('any')
              setPeriod('any')
              reset(query)
            }}
          >
            清除筛选
          </Button>
        </div>
      )}
      <div className="ph-caption">
        <span role="status">
          {batch
            ? '已选 ' + selected.length + ' / ' + results.length
            : (query.trim() ? '搜索结果' : archive ? '归档' : '最近对话') + ' · ' + results.length}
        </span>
        {!confirm && (
          <>
            {batch ? (
              <Button
                variant="ghost"
                size="sm"
                disabled={empty}
                onClick={() => {
                  anchor.current = null
                  setSelection(allSelected ? [] : results.map((r) => r.id))
                }}
              >
                {allSelected ? '取消全选' : '全选结果'}
              </Button>
            ) : (
              <Button
                variant="ghost"
                size="sm"
                onClick={() =>
                  setAction({
                    ...returnTo,
                    kind: archive ? 'search' : 'archive',
                  })
                }
              >
                {archive ? (query.trim() ? '全部对话' : '最近对话') : '仅归档'}
              </Button>
            )}
            {(!empty || batch) && (
              <Button
                variant="ghost"
                size="sm"
                disabled={!!busy}
                onClick={() => {
                  anchor.current = null
                  setSelection([])
                  setBatch(!batch)
                }}
              >
                {batch && <Check />}
                {batch ? '完成' : '批量管理'}
              </Button>
            )}
          </>
        )}
      </div>
      {confirm === 'move' ? (
        <form
          className="ph-body"
          onSubmit={(e) => {
            e.preventDefault()
            if (!movingIme.current) apply('move')
          }}
        >
          <strong>调整 {selected.length} 条对话的项目</strong>
          <ProjectField
            items={store.list()}
            project={targetProject}
            setProject={setTargetProject}
            composingTitle={movingIme}
            busy={!!busy}
            autoFocus
          />
          <footer className="ph-footer">
            <Button type="button" variant="outline" onClick={() => setConfirm(false)}>
              取消
            </Button>
            <Button
              type="submit"
              disabled={
                !!busy ||
                !selected.length ||
                (!targetProject.trim() && !selected.some((item) => item.project))
              }
            >
              {targetProject.trim() ? '移入项目' : '移出项目'}
            </Button>
          </footer>
        </form>
      ) : confirm ? (
        <div className="ph-body" role="alert">
          <strong>删除本机已选的 {selected.length} 条对话？</strong>
          <p>此操作无法撤销。账号副本、模型和打印任务都会保留。</p>
          <ul className="ph-selected">
            {selected.map((r) => (
              <li key={r.id}>{r.title}</li>
            ))}
          </ul>
          <footer className="ph-footer">
            <Button autoFocus variant="outline" onClick={() => setConfirm(false)}>
              取消
            </Button>
            <Button
              variant="destructive"
              disabled={!!busy || !selected.length}
              onClick={() => apply('delete')}
            >
              确认删除
            </Button>
          </footer>
        </div>
      ) : (
        <>
          {!archive && !batch && !query.trim() && project === undefined && !filtered && (
            <Button
              variant="ghost"
              className="ph-new"
              disabled={!!busy}
              onClick={() => {
                close()
                chat.setDrawer(false)
                chat.newChat()
              }}
            >
              <SquarePen />
              新对话
            </Button>
          )}
          <div className="ph-scroll" ref={items}>
            {empty ? (
              <div className="ph-empty">
                <span>
                  <Search size={18} aria-hidden />
                </span>
                <strong>{labels.emptyTitle}</strong>
                <span>{labels.emptyHint}</span>
              </div>
            ) : cards ? (
              <div className="ph-grid">
                {results.map((item) => (
                  <TopicCard
                    key={item.id}
                    {...{ item, query, batch, busy, open, toggle }}
                    manage={() => manage(item)}
                    current={chat.current === item.id}
                    checked={selection.includes(item.id)}
                  />
                ))}
              </div>
            ) : (
              <GlideMenu className="ph-menu" highlightClassName="ph-highlight">
                {results.map((item) => (
                  <div
                    data-menu-row
                    key={item.id}
                    className="ph-result"
                    data-selected={batch ? selection.includes(item.id) : chat.current === item.id}
                  >
                    {batch && (
                      <Checkbox
                        aria-label={'选择 ' + item.title}
                        checked={selection.includes(item.id)}
                        disabled={!!busy}
                        onCheckedChange={(_, details) => toggle(item.id, details?.event?.shiftKey)}
                      />
                    )}
                    <button
                      type="button"
                      aria-pressed={batch ? selection.includes(item.id) : undefined}
                      aria-current={!batch && chat.current === item.id ? 'page' : undefined}
                      data-thread-id={item.id}
                      disabled={!!busy}
                      onClick={(event) => open(item, event.shiftKey)}
                    >
                      {item.archived ? <ArchiveRestore /> : item.pinned ? <Pin /> : <MessageCircle />}
                      <span className="ph-match">
                        <span>
                          <Match text={item.title} query={query} />
                        </span>
                        {item.project && (
                          <small className="ph-group">
                            <Folder size={12} aria-hidden /> <Match text={item.project} query={query} />
                          </small>
                        )}
                        {item.modelLabel ? (
                          <FileHit item={item} query={query} />
                        ) : item.snippet ? (
                          <small>
                            <Match text={item.snippet} query={query} />
                          </small>
                        ) : null}
                      </span>
                      <small>
                        {item.archived
                          ? batch
                            ? '已归档'
                            : '恢复并打开'
                          : formatDate.format(item.updatedAt)}
                      </small>
                    </button>
                    {!batch && (
                      <Button
                        className="icon-btn"
                        variant="ghost"
                        size="icon"
                        aria-label={'管理对话 ' + item.title}
                        disabled={!!busy}
                        onClick={() => manage(item)}
                      >
                        <Ellipsis />
                      </Button>
                    )}
                  </div>
                ))}
              </GlideMenu>
            )}
          </div>
          {batch ? (
            <footer className="ph-footer ph-batch">
              {!chat.mobile && !selected.length && <small>按住 Shift 点选可连续选择</small>}
              {!!activeCount && (
                <Button variant="outline" disabled={!!busy} onClick={() => apply(pinAction)}>
                  {pinAction === 'pin' ? '置顶' : '取消置顶'}
                </Button>
              )}
              {!!activeCount && (
                <Button variant="outline" disabled={!!busy} onClick={() => apply('archive')}>
                  归档 {activeCount} 条
                </Button>
              )}
              {!!archivedCount && (
                <Button variant="outline" disabled={!!busy} onClick={() => apply('restore')}>
                  恢复 {archivedCount} 条
                </Button>
              )}
              {!!selected.length && (
                <Button
                  variant="outline"
                  disabled={!!busy}
                  onClick={() => {
                    setTargetProject('')
                    movingIme.current = false
                    setConfirm('move')
                  }}
                >
                  调整项目
                </Button>
              )}
              <Button
                variant="destructive-outline"
                disabled={!!busy || !selected.length}
                onClick={() => setConfirm('delete')}
              >
                删除所选
              </Button>
            </footer>
          ) : (
            !chat.mobile && (
              <p className="ph-keys">
                <Hotkey keys="up+down" /> 选择 <Hotkey keys="enter" /> 打开 <Kbd keys="esc" /> 返回
              </p>
            )
          )}
        </>
      )}
    </div>
  )
}

function HistoryBody({ chat, close }) {
  const { action, store, current, busy, setAction, temporary, syncHistory, newChat } = chat
  const { kind, id } = action
  const items = useMemo(() => store.list(), [store, chat.rows])
  const back = () => (action.returnTo ? setAction(action.returnTo) : close())
  const row = items.find((r) => r.id === id)
  const composingTitle = useRef(false)
  const [project, setProject] = useState(row?.project || '')
  const [label, setLabel] = useState(row?.title || '')
  const [error, setError] = useState('')
  function update(ok) {
    syncHistory()
    if (!ok) {
      setError(store.warning || '未能更新这条对话，请刷新后重试。')
      return false
    }
    setError('')
    return true
  }
  function remove() {
    if (busy) return
    const all = kind === 'clear'
    const saved = all ? store.clear() : store.remove(id)
    if (!update(saved)) return
    chat.discard(all ? null : id)
    if (all ? current : current === id) newChat()
    else back()
  }
  function rename(e) {
    e.preventDefault()
    if (!composingTitle.current && !busy && label.trim() && update(store.rename(id, label, project))) back()
  }
  const destructive = kind === 'clear' || kind === 'delete'
  const manage = kind === 'manage' || kind === 'rename'
  const buttons = (caption) => (
    <footer className="ph-footer">
      <Button type="button" className="btn" onClick={back}>
        取消
      </Button>
      {destructive ? (
        <Button className="btn danger" disabled={!!busy || (kind === 'delete' && !row)} onClick={remove}>
          {caption}
        </Button>
      ) : (
        <Button className="btn primary" type="submit" disabled={!!busy || !label.trim() || !row}>
          {caption}
        </Button>
      )}
    </footer>
  )
  return (
    <>
      <DialogTitle className="ph-title">
        {action.returnTo && (
          <Button
            variant="ghost"
            size="icon"
            aria-label={kind === 'sync' ? '返回对话记录与隐私' : '返回搜索结果'}
            onClick={back}
          >
            <ArrowLeft />
          </Button>
        )}
        {labels[kind] || '对话'}
      </DialogTitle>
      {kind === 'shortcuts' && <Shortcuts />}
      {(kind === 'search' || kind === 'archive') && (
        <SearchList {...{ chat, close, update }} archive={kind === 'archive'} />
      )}
      {kind === 'sync' && <ConversationSync chat={chat} />}
      {kind === 'privacy' && (
        <div className="ph-body">
          <div className="ph-option">
            <Monitor />
            <div>
              <strong id="ph-persist-label">在此浏览器保留 30 天</strong>
              <p id="ph-persist-details">
                开启后，已有和后续对话的文字、项目、版本、参数与模型编号会保留在本机，退出登录后仍保留。请勿在公用设备开启。
              </p>
            </div>
            <Switch
              aria-labelledby="ph-persist-label"
              aria-describedby="ph-persist-details"
              checked={store.persistent}
              disabled={!!busy || !chat.user?.historyId}
              onCheckedChange={(on) => update(store.setPersistent(on))}
            />
          </div>
          <p className="ph-note">
            {store.persistent ? '关闭后，本机记录移到当前标签页。' : '默认仅当前标签页保留，退出时清除。'}
            最多 32 条对话，每条保留最近 80 条消息和最多 8 个历史版本。空间不足时会优先移除旧版本。
          </p>
          <div className="ph-tools">
            <Button
              className="ph-line"
              disabled={!chat.user?.historyId}
              onClick={() => setAction({ kind: 'sync', returnTo: action })}
            >
              <Cloud />
              跨设备同步 <small>按对话选择</small>
              <ChevronRight />
            </Button>
            <Button
              className="ph-line"
              disabled={!!busy || temporary}
              onClick={() => {
                close()
                newChat(true)
              }}
            >
              <ShieldCheck />
              {temporary ? '已在临时对话中' : '新建临时对话'}
              <ChevronRight />
            </Button>
            <Button className="ph-line" onClick={() => setAction({ kind: 'archive' })}>
              <Archive />
              归档管理 <small>{items.filter((r) => r.archived).length}</small>
              <ChevronRight />
            </Button>
            <Button
              className="ph-line ph-red"
              disabled={!!busy || !items.length}
              onClick={() => setAction({ kind: 'clear' })}
            >
              <Trash2 />
              清空对话记录
              <ChevronRight />
            </Button>
          </div>
          <p className="ph-note">
            临时对话不进入历史。已上传或生成的模型和已提交的任务独立保存。使用外部模型时请勿发送敏感信息。
          </p>
        </div>
      )}
      {manage && row && (
        <form onSubmit={rename} className="ph-body">
          <ControlInput
            value={row.title}
            input={label}
            setInput={setLabel}
            isChineseInput={composingTitle}
            busy={!!busy}
          />
          <ProjectField {...{ items, project, setProject, composingTitle, busy }} />
          {kind === 'manage' && (
            <div className="ph-tools">
              <Button
                type="button"
                className="ph-line"
                disabled={!!busy}
                onClick={() => {
                  if (update(store.pin(id, !row.pinned))) back()
                }}
              >
                {row.pinned ? <PinOff /> : <Pin />}
                {row.pinned ? '取消置顶' : '置顶'}
              </Button>
              <Button
                type="button"
                className="ph-line"
                disabled={!!busy}
                onClick={() => {
                  close()
                  chat.fork(undefined, id)
                }}
              >
                <GitBranch />
                创建分支
              </Button>
              <Button
                type="button"
                className="ph-line"
                disabled={!!busy}
                onClick={() => {
                  if (update(store.archive(id, !row.archived))) {
                    if (current === id && !row.archived) newChat()
                    else back()
                  }
                }}
              >
                {row.archived ? <ArchiveRestore /> : <Archive />}
                {row.archived ? '取消归档' : '归档'}
              </Button>
              <Button
                type="button"
                className="ph-line ph-red"
                disabled={!!busy}
                onClick={() => setAction({ ...action, kind: 'delete' })}
              >
                <Trash2 />
                删除对话
              </Button>
            </div>
          )}
          {buttons('保存')}
        </form>
      )}
      {manage && !row && <div className="ph-body">该对话已不存在。</div>}
      {destructive && (
        <div className="ph-body">
          <p>
            {kind === 'clear'
              ? store.persistent
                ? '将清除本浏览器内你的全部对话，包括归档。'
                : '将清除当前标签页内你的全部对话，包括归档。'
              : '将从本机删除「' + (row?.title || action.title || '此对话') + '」。'}
            此操作无法撤销。账号副本、模型和打印任务都会保留。
          </p>
          {buttons(kind === 'clear' ? '全部清空' : '删除')}
        </div>
      )}
      {error && (
        <p role="alert" className="ph-error">
          {error}
        </p>
      )}
    </>
  )
}

export default function History({ chat }) {
  useSyncChanges(chat)
  if (!chat.action) return null
  const close = () => chat.setAction(null)
  return (
    <Dialog
      open
      onOpenChange={(open, details) => {
        if (open) return
        if (details.reason === 'escape-key') {
          if (composing(details.event) || details.event?.defaultPrevented) return details.cancel()
          if (chat.action.returnTo) {
            details.cancel()
            chat.setAction(chat.action.returnTo)
            return
          }
        }
        close()
      }}
    >
      <DialogPopup
        className="ph-dialog"
        finalFocus={chat.action.returnFocus}
        closeProps={{ 'aria-label': '关闭对话管理' }}
        bottomStickOnMobile={false}
      >
        <HistoryBody key={chat.action.kind + ':' + (chat.action.id || '')} {...{ chat, close }} />
      </DialogPopup>
    </Dialog>
  )
}
