import { useMemo, useRef, useState } from 'react'
import {
  Archive,
  ArchiveRestore,
  ChevronRight,
  GitBranch,
  MessageCircle,
  Monitor,
  Pin,
  PinOff,
  ShieldCheck,
  Trash2,
} from 'lucide-react'
import { Button, Input, Switch, Dialog, DialogPopup, DialogTitle } from '../ui/coss'
import GlideMenu from '../upstream/beautiful/raw/components/primitives/GlideMenu'
import './History.css'

const labels = {
  search: '搜索对话',
  archive: '已归档的对话',
  privacy: '对话记录与隐私',
  manage: '管理对话',
  rename: '重命名对话',
  delete: '删除这条对话？',
  clear: '清空所有对话？',
}
const formatDate = new Intl.DateTimeFormat('zh-CN', { month: 'short', day: 'numeric' })

/*! Adapted from Beautiful UI SearchList · https://www.beautifului.dev/r/search.json
 * Copyright (c) 2026 Shane Levine. MIT license, reproduced in src/ui/LICENSE.beautiful-ui.
 * Keep the input / clear / empty / GlideMenu structure. Search real messages by stable
 * thread ID, support Chinese IME, and provide a keyboard path for every menu action.
 */
function SearchList({ chat, archive, close, update }) {
  const [query, setQuery] = useState('')
  const input = useRef(null)
  const items = useRef(null)
  const { store, rows, busy, setAction } = chat
  const results = useMemo(
    () => store.list(query).filter((item) => !archive || item.archived),
    [query, store, rows, archive],
  )
  const empty = results.length === 0
  const labels = {
    placeholder: archive ? '搜索归档…' : '搜索标题或对话内容…',
    ariaLabel: archive ? '搜索归档' : '搜索对话',
    emptyTitle: query.trim() ? '没有匹配的对话' : archive ? '暂无归档' : '还没有对话',
    emptyHint: query.trim()
      ? '换个关键词试试'
      : archive
        ? '归档的对话可以在这里恢复。'
        : '开始对话后，可以在这里找到记录。',
  }

  function open(row) {
    if (busy) return
    if (row.archived && !update(store.archive(row.id, false))) return
    close()
    chat.setDrawer(false)
    chat.choose(row.id)
  }
  function move(event) {
    if (event.nativeEvent.isComposing || event.keyCode === 229 || busy) return
    const fromInput = event.target === input.current
    if (event.key === 'Enter' && fromInput && results.length) {
      event.preventDefault()
      open(results[0])
      return
    }
    if (!['ArrowDown', 'ArrowUp'].includes(event.key) || empty) return
    const options = [...items.current.querySelectorAll('[data-thread-id]')]
    const index = options.indexOf(event.target.closest('[data-thread-id]'))
    const next = event.key === 'ArrowDown' ? index + 1 : fromInput ? options.length - 1 : index - 1
    event.preventDefault()
    ;(options[next] || input.current)?.focus()
  }
  return (
    <div className="ph-search" onKeyDown={move}>
      <div className="ph-field">
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <circle cx="11" cy="11" r="7" />
          <path d="M21 21l-4.3-4.3" />
        </svg>
        <input
          ref={input}
          autoFocus
          autoComplete="off"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={labels.placeholder}
          aria-label={labels.ariaLabel}
        />
        {query && (
          <button
            aria-label="清空搜索"
            type="button"
            onClick={() => {
              setQuery('')
              input.current?.focus()
            }}
            className="ph-clear"
          >
            <svg
              width="13"
              height="13"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        )}
      </div>
      <div className="ph-caption" role="status">
        {query ? '搜索结果' : archive ? '归档' : '最近对话'} · {results.length}
      </div>
      <div className="ph-scroll" ref={items}>
        {empty ? (
          <div className="ph-empty">
            <span>
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="M21 21l-4.3-4.3" />
              </svg>
            </span>
            <strong>{labels.emptyTitle}</strong>
            <span>{labels.emptyHint}</span>
          </div>
        ) : (
          <GlideMenu className="ph-menu" highlightClassName="ph-highlight">
            {results.map((item) => (
              <div data-menu-row key={item.id} className="ph-result">
                <button type="button" data-thread-id={item.id} disabled={!!busy} onClick={() => open(item)}>
                  {item.archived ? <ArchiveRestore /> : item.pinned ? <Pin /> : <MessageCircle />}
                  <span className="ph-match">
                    <span>{item.title}</span>
                    {item.snippet && <small>{item.snippet}</small>}
                  </span>
                  <small>{item.archived ? '恢复并打开' : formatDate.format(item.updatedAt)}</small>
                </button>
                {archive && (
                  <Button
                    className="icon-btn"
                    aria-label={'删除对话 ' + item.title}
                    disabled={!!busy}
                    onClick={() => setAction({ ...item, kind: 'delete' })}
                  >
                    <Trash2 />
                  </Button>
                )}
              </div>
            ))}
          </GlideMenu>
        )}
      </div>
    </div>
  )
}

function HistoryBody({ chat, close }) {
  const { action, store, current, busy, setAction, temporary, syncHistory, newChat } = chat
  const { kind, id } = action
  const items = store.list()
  const row = items.find((r) => r.id === id)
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
    const all = kind === 'clear'
    const saved = all ? store.clear() : store.remove(id)
    chat.discard(all ? null : id)
    if (all ? current : current === id) newChat()
    if (update(saved)) close()
  }
  function rename(e) {
    e.preventDefault()
    if (label.trim() && update(store.rename(id, label))) close()
  }
  const destructive = kind === 'clear' || kind === 'delete'
  const manage = kind === 'manage' || kind === 'rename'
  const buttons = (caption) => (
    <footer className="ph-footer">
      <Button type="button" className="btn" onClick={close}>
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
      <DialogTitle className="ph-title">{labels[kind] || '对话'}</DialogTitle>
      {(kind === 'search' || kind === 'archive') && (
        <SearchList {...{ chat, close, update }} archive={kind === 'archive'} />
      )}
      {kind === 'privacy' && (
        <div className="ph-body">
          <div className="ph-option">
            <Monitor />
            <div>
              <strong id="ph-persist-label">在此浏览器保留 30 天</strong>
              <p id="ph-persist-details">
                开启后，已有和后续对话的文字、参数与模型编号会保留在本机，退出登录后仍保留。请勿在公用设备开启。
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
            {store.persistent ? '关闭后，本机记录移到当前标签页。' : '默认仅当前标签页保留，退出时清除。'}最多
            32 条对话，每条保留最近 80 条消息。
          </p>
          <div className="ph-tools">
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
          <label className="ph-editor">
            对话标题
            <Input
              nativeInput
              autoFocus
              onFocus={(e) => e.currentTarget.select()}
              value={label}
              maxLength={80}
              onChange={(e) => setLabel(e.target.value)}
            />
          </label>
          {kind === 'manage' && (
            <div className="ph-tools">
              <Button
                type="button"
                className="ph-line"
                disabled={!!busy}
                onClick={() => {
                  if (update(store.pin(id, !row.pinned))) close()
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
                    close()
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
              : '将永久删除「' + (row?.title || action.title || '此对话') + '」。'}
            此操作无法撤销，已保存的模型和打印任务不会删除。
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
  if (!chat.action) return null
  const close = () => chat.setAction(null)
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close()
      }}
    >
      <DialogPopup
        className="ph-dialog"
        closeProps={{ 'aria-label': '关闭对话管理' }}
        bottomStickOnMobile={false}
      >
        <HistoryBody key={chat.action.kind + ':' + (chat.action.id || '')} {...{ chat, close }} />
      </DialogPopup>
    </Dialog>
  )
}
