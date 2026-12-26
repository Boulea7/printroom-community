import { draftModel, transferPreferences } from './task-preferences.mjs'

// A model handoff is not a copy of an order. Only an identical model can reuse
// dimensions, copy count, notes, or a slicer result. Never carry navigation intent.
export function replaceModel(initial, model) {
  const previous = initial?.draft
  const same = !!model?.id && initial?.model?.id === model.id
  const ids = initial?.settings?.materialIds
  return {
    model: draftModel(model) ?? null,
    settings: same ? initial.settings : { materialIds: Array.isArray(ids) ? [...ids] : [] },
    draft: {
      ...(same ? previous : { durationMin: '' }),
      ...transferPreferences(initial),
    },
  }
}

// Match the server's trim rules and preserve the order of colour slots. Only the
// digest and a random retry key may leave memory, never filenames, notes or user IDs.
function canonicalOrder(account, printer, body) {
  if (!account) throw new Error('请刷新页面后确认登录账号，再提交任务。')
  const request = {
    ...body,
    title: body.title.trim(),
    settings: { ...body.settings, notes: body.settings.notes?.trim() },
  }
  return JSON.stringify([account, printer, request], (_, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((key) => [key, v[key]]),
        )
      : v,
  )
}

async function pendingSlot(canonical) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical))
  return (
    'printroom:enqueue:' + Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, '0')).join('')
  )
}

// A tab-scoped retry survives lazy page remounts and reloads. Blocked storage
// still leaves a module-scoped fallback. A confirmed order must always release
// its key so a deliberate second submission can create another job.
export function createEnqueue(storage = () => window.sessionStorage) {
  const pending = new Map()
  const requests = new Map()
  async function send(api, printer, body, canonical) {
    const slot = await pendingSlot(canonical)
    let previous = pending.get(slot)
    try {
      previous ??= storage().getItem(slot)
    } catch {
      /* Memory only. */
    }
    const recovered = /^[0-9a-f-]{36}$/i.test(previous || '')
    const id = recovered ? previous : crypto.randomUUID()
    pending.set(slot, id)
    try {
      storage().setItem(slot, id)
    } catch {
      /* Memory only. */
    }
    function clear() {
      pending.delete(slot)
      try {
        storage().removeItem(slot)
      } catch {
        /* Memory only. */
      }
    }
    try {
      const response = await api('/api/jobs', {
        method: 'POST',
        body,
        headers: { 'Idempotency-Key': id, 'X-Printroom-Printer': printer },
      })
      if (typeof response?.job?.id !== 'string' || !response.job.id) throw new Error('未收到任务编号。')
      clear()
      return { job: response.job, recovered }
    } catch (error) {
      if (error.status >= 400 && error.status < 500 && ![408, 425, 429].includes(error.status)) {
        clear()
        throw error
      }
      throw new Error('提交结果待确认。请先查看队列，按原参数重试可避免重复排队。' + error.message, {
        cause: error,
      })
    }
  }

  return async function enqueue(api, account, printer, body) {
    // Join a second click even if its first request is still waiting for Web Crypto.
    // The in-flight body is dropped as soon as the request settles.
    const canonical = canonicalOrder(account, printer, body)
    if (!requests.has(canonical)) {
      const request = send(api, printer, body, canonical).finally(() => requests.delete(canonical))
      requests.set(canonical, request)
    }
    return requests.get(canonical)
  }
}

export const enqueue = createEnqueue()
