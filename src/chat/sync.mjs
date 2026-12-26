// The grant lives only in the open conversation. A persisted revision tells
// us which version to compare, never whether another request is permitted.
const base = '/api/conversations'
export function createConversationSync(store, historyId, api) {
  const listeners = new Set()
  let link = null
  let sent = ''
  function set(next) {
    link = next
    listeners.forEach((fn) => fn())
  }

  const request = (suffix, options) =>
    api(base + suffix, {
      ...options,
      headers: { 'x-printroom-history': historyId },
    })

  function stop() {
    link?.controller?.abort()
    sent = ''
    set(null)
  }

  async function publish(localId, asCopy = false) {
    if (!historyId || !localId || link?.controller) return
    const snapshot = store.snapshot(localId)
    if (!snapshot) return
    const remote = asCopy ? null : store.remote(localId)
    const controller = new AbortController()
    sent = JSON.stringify(snapshot)
    set({ localId, controller })
    try {
      const saved = await request(remote ? '/' + remote.id : '', {
        method: remote ? 'PUT' : 'POST',
        body: remote ? { revision: remote.revision, snapshot } : { snapshot },
        signal: controller.signal,
      })
      if (controller.signal.aborted) return
      if (!store.snapshot(localId)) return stop()
      if (!store.link(localId, saved)) throw Error('已写入账号，但无法记录本机版本。请刷新列表核对后再继续。')
      set({ localId, saved })
      // A user can complete another turn while the previous write is in flight.
      // Re-read the saved turn, never text or files in the active composer.
      return changed(localId)
    } catch (error) {
      if (controller.signal.aborted) return
      set({
        localId,
        conflict: !!remote && error.status === 409,
        error: error.message || '请刷新列表后重试。',
      })
    }
  }

  function changed(localId) {
    if (!link) return
    if (link.localId !== localId) return stop()
    if (!link.saved) return
    const snapshot = store.snapshot(localId)
    if (!snapshot) return stop()
    if (JSON.stringify(snapshot) !== sent) return publish(localId)
  }

  return {
    subscribe(fn) {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    status: () => link,
    publish,
    changed,
    stop,
    async list(signal) {
      const observed = link
      const { items } = await request('', { signal })
      if (signal?.aborted) return []
      if (link?.saved && link === observed) {
        const latest = items.find((item) => item.id === link.saved.id)
        if (latest?.revision !== link.saved.revision)
          set({
            localId: link.localId,
            conflict: true,
            error: latest
              ? '账号里有更新的版本。请取回对照，或将本机版本另存为新对话。'
              : '账号副本已删除或过期。本机对话已保留。',
          })
      }
      return items
    },
    async pull(item, signal) {
      const { snapshot, revision } = await request('/' + item.id, { signal })
      if (signal?.aborted) return null
      if (snapshot.id !== item.id || revision !== item.revision)
        throw Error('版本已变化。请刷新列表，确认后再取回。')
      const id = store.importConversation(snapshot, item)
      if (!id) throw Error(store.warning || '未能取回此对话。')
      return id
    },
    async remove(item, signal) {
      await request('/' + item.id, { method: 'DELETE', body: { revision: item.revision }, signal })
      if (!signal?.aborted && link && store.remote(link.localId)?.id === item.id) stop()
    },
  }
}
