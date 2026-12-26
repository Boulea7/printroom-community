// The server owns the model list. Never broadcast names, IDs or file contents.
// Use a different channel from sign-in changes, which reset the entire workspace.
const notice = 'changed'
function isModelWrite(path, method, result) {
  if (method === 'DELETE') return /^\/api\/models\/[^/]+$/.test(path)
  return (
    method === 'POST' &&
    (path === '/api/models' ||
      path === '/api/workshop/import' ||
      (path === '/api/chat' && result?.model?.id) ||
      /^\/api\/models\/[^/]+\/source$/.test(path))
  )
}
export function watchModelLibrary(invalidate, Channel = globalThis.BroadcastChannel) {
  try {
    if (!Channel) return null
    const events = new Channel('printroom:model-library')
    events.onmessage = ({ data }) => {
      if (data === notice) invalidate()
    }
    return {
      saved(path, method, result) {
        if (!isModelWrite(path, method, result)) return
        try {
          events.postMessage(notice)
        } catch {
          // A closed tab must not turn a successful upload into a retry.
        }
      },
      close() {
        events.close()
      },
    }
  } catch {
    // In restricted browsers, refresh on return and leave manual refresh available.
    return null
  }
}

// Ignore a list read that started before another tab's save. One subsequent
// read can cover all changes delivered during that request.
export function createModelCache() {
  let version = 0
  let syncedAt = null
  let value = { models: [] }
  let ready = false
  const invalidate = () => {
    version++
    syncedAt = null
  }
  return {
    invalidate,
    get ready() {
      return ready
    },
    // Apply confirmed writes to the same list used by every picker. A pending
    // GET cannot undo this result. A later full read can supersede it, even
    // with an empty list. Never infer attachment identity from a filename.
    record(path, method, result) {
      if (!isModelWrite(path, method, result)) return null
      invalidate()
      const model = result?.model
      const removed = method === 'DELETE' ? result?.removed : null
      if (!model?.id && !removed) return null
      const rest = value.models.filter((m) => m.id !== (removed || model.id))
      value = { ...value, models: removed ? rest : [model, ...rest] }
      return value.models
    },
    begin(scope, poll) {
      const id = version
      const enabled = scope !== 'active'
      return {
        read: enabled && (!poll || syncedAt === null || Date.now() - syncedAt > 180000),
        accept(library) {
          if (enabled && library && version === id) {
            value = { models: library.models, usage: library.usage }
            ready = true
            syncedAt = Date.now()
          }
          return value
        },
        retry: () => enabled && version !== id,
      }
    },
  }
}
