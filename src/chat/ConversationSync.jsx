import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Cloud, CloudAlert, CloudCheck, CloudDownload, RotateCw, Trash2 } from 'lucide-react'
import ListRow from '@lobehub/ui/es/List/ListRow'
import GlideMenu from '../upstream/beautiful/raw/components/primitives/GlideMenu'
import { Button, Switch } from '../ui/coss'
import { createConversationSync } from './sync.mjs'

const sessions = new WeakMap()
const time = new Intl.DateTimeFormat('zh-CN', {
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
})

function useSync({ store, user, api }) {
  if (!sessions.has(store)) sessions.set(store, createConversationSync(store, user.historyId, api))
  const sync = sessions.get(store)
  const status = useSyncExternalStore(sync.subscribe, sync.status, sync.status)
  return { sync, status }
}

export function useSyncChanges(chat) {
  const { sync } = useSync(chat)
  useEffect(() => {
    sync.changed(chat.temporary ? null : chat.current)
  }, [sync, chat.temporary, chat.current, chat.rows])
  useEffect(() => () => sync.stop(), [sync])
}

export function SyncStatus({ chat }) {
  const { status } = useSync(chat)
  if (chat.temporary || !status || status.localId !== chat.current) return null
  const Icon = status.error ? CloudAlert : status.controller ? Cloud : CloudCheck
  return (
    <div className="ph-status" role="status">
      <Button
        size="sm"
        variant="ghost"
        onClick={() => chat.setAction({ kind: 'sync' })}
        aria-label="管理跨设备同步"
        data-error={!!status.error}
      >
        <Icon />
        {status.error ? '同步已暂停，查看原因' : status.controller ? '正在同步…' : '自动同步已开启'}
      </Button>
    </div>
  )
}

export default function ConversationSync({ chat }) {
  const { sync, status } = useSync(chat)
  const [items, setItems] = useState(null)
  const [confirm, setConfirm] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const request = useRef()
  const { store, current, temporary } = chat
  const remote = store.remote(current)
  const match = items?.find((item) => item.id === remote?.id)
  const enabled = !!status && !status.error && status.localId === current
  const stale = remote && items && !enabled && match?.revision !== remote.revision
  const blocked = !!chat.busy || loading || !!status?.controller
  const describe = (item) =>
    time.format(item.updatedAt) + ' · ' + item.count + ' 条消息 · 第 ' + item.revision + ' 版'

  async function run(task) {
    request.current?.abort()
    const control = new AbortController()
    request.current = control
    setLoading(true)
    setError('')
    try {
      await task(control.signal)
    } catch (e) {
      if (!control.signal.aborted) setError(e.message || '未能读取账号副本，请重试。')
    } finally {
      if (!control.signal.aborted) setLoading(false)
    }
  }
  function refresh() {
    run(async (signal) => {
      const list = await sync.list(signal)
      if (!signal.aborted) setItems(list)
    })
  }
  useEffect(() => {
    if (!status?.controller) refresh()
    return () => request.current?.abort()
  }, [sync, status?.saved, status?.controller])
  function open(item) {
    if (blocked || temporary) return
    run(async (signal) => {
      const id = await sync.pull(item, signal)
      if (!id || signal.aborted) return
      chat.syncHistory()
      chat.choose(id)
      chat.notify('已取回本机。继续对话前可按需开启同步。')
    })
  }
  function remove(item) {
    run(async (signal) => {
      await sync.remove(item, signal)
      if (signal.aborted) return
      setItems((prev) => prev.filter((row) => row.id !== item.id))
      setConfirm(null)
      chat.notify('已删除账号副本。本机记录已保留。')
    })
  }
  return (
    <div className="ph-body ph-sync">
      {temporary || !current ? (
        <p className="ph-note">
          {temporary
            ? '临时对话不能同步。请先离开临时对话，再取回账号副本。'
            : '打开对话后可开启同步，也可在下方取回。'}
        </p>
      ) : (
        <div className="ph-option">
          <Cloud aria-hidden="true" />
          <div>
            <strong id="ph-sync-label">自动同步此对话</strong>
            <p className="ph-sync-name" title={chat.title}>
              {chat.title}
            </p>
            <p id="ph-sync-details">
              立即保存本条历史、版本、参数和模型编号。继续对话时自动更新，切换对话或离开本页即暂停。不含草稿或文件。
            </p>
          </div>
          <Switch
            aria-labelledby="ph-sync-label"
            aria-describedby="ph-sync-details"
            checked={enabled}
            disabled={!enabled && (blocked || !!stale || !!status?.conflict)}
            onCheckedChange={(on) => (on ? sync.publish(current) : sync.stop())}
          />
        </div>
      )}
      {status?.error || stale ? (
        <div className="ph-sync-error" role="alert">
          <p>
            {stale
              ? match
                ? '另一台设备已更新。取回新版会保留本机原件。'
                : '账号副本已删除或过期。本机原件已保留。'
              : status?.error}
          </p>
          {stale && match && !temporary && (
            <Button size="sm" disabled={blocked} onClick={() => open(match)}>
              取回账号版本
            </Button>
          )}
          {(stale || status?.conflict) && current && !temporary && (
            <Button
              size="sm"
              variant="outline"
              disabled={blocked}
              onClick={() => sync.publish(current, true)}
            >
              另存本机版本并同步
            </Button>
          )}
        </div>
      ) : (
        enabled && (
          <p role="status" className="ph-note">
            {status.controller ? '正在写入账号…' : '已同步至账号 · ' + time.format(status.saved.updatedAt)}
          </p>
        )
      )}
      <section className="ph-copies">
        <div className="ph-copy-title">
          <strong>账号副本{items && ' · ' + items.length + '/32'}</strong>
          <Button
            size="sm"
            variant="ghost"
            disabled={blocked}
            onClick={() => {
              setConfirm(null)
              refresh()
            }}
          >
            <RotateCw />
            刷新
          </Button>
        </div>
        <p className="ph-note">
          在另一台设备登录同一账号，点标题取回。本站以明文存储，最后更新 30
          天后过期。关闭同步或清空本机记录不会删除账号副本。
        </p>
        {!!error && (
          <p role="alert" className="ph-sync-error">
            {error}
          </p>
        )}
        {loading && (
          <p role="status" className="ph-note">
            正在处理…
          </p>
        )}
        {items?.length === 0 && !loading && <div className="ph-note ph-no-copies">还没有同步过对话</div>}
        {confirm ? (
          <div role="alert" className="ph-sync-delete">
            <strong>删除「{confirm.title}」的账号副本？</strong>
            <p>{describe(confirm)}</p>
            <p className="ph-note">其他设备将不能再取回。已取回的本机记录和打印任务不受影响。</p>
            <div className="ph-footer">
              <Button variant="outline" autoFocus onClick={() => setConfirm(null)}>
                取消
              </Button>
              <Button variant="destructive" disabled={blocked} onClick={() => remove(confirm)}>
                确认删除副本
              </Button>
            </div>
          </div>
        ) : (
          !!items?.length && (
            <GlideMenu rowSelector="li" className="ph-menu" highlightClassName="ph-highlight">
              <ul>
                {items.map((item) => (
                  <ListRow
                    key={item.id}
                    classNames={{
                      item: 'ph-copy',
                      actions: 'ph-copy-actions',
                      description: 'ph-copy-detail',
                    }}
                    glide
                    item={{
                      key: item.id,
                      label: (
                        <span title={item.title}>
                          <span className="sr-only">取回 </span>
                          {item.title}
                        </span>
                      ),
                      description: (
                        <span>
                          {remote?.id === item.id && <b>{stale ? '有更新' : '当前'} · </b>}
                          <time>{time.format(item.updatedAt)}</time>
                          <span className="ph-copy-info">
                            {item.count} 条消息 · 第 {item.revision} 版
                          </span>
                        </span>
                      ),
                      marker: <CloudDownload size={17} />,
                      disabled: blocked || temporary,
                      showAction: true,
                      actions: (
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label={'删除账号副本 ' + item.title + '，' + describe(item)}
                          disabled={blocked}
                          onClick={() => setConfirm(item)}
                        >
                          <Trash2 />
                        </Button>
                      ),
                    }}
                    onSelect={() => open(item)}
                  />
                ))}
              </ul>
            </GlideMenu>
          )
        )}
      </section>
    </div>
  )
}
