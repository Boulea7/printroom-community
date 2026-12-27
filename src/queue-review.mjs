import { materialWarning } from './preview-settings.mjs'

export function formatQueueTime(minutes) {
  if (!Number.isFinite(minutes) || minutes < 0) return '待估算'
  const n = Math.ceil(minutes)
  return n < 60 ? n + ' 分钟' : Math.floor(n / 60) + ' 小时' + (n % 60 ? ' ' + (n % 60) + ' 分钟' : '')
}

// Re-evaluate after the previous row has collapsed. An accordion may have moved
// its trigger behind the sticky header or put every step below the fold.
export function revealJobReview(card) {
  const trigger = card?.querySelector('button.pq-job[aria-expanded="true"]')
  const intro = card?.querySelector('.pq-details > :first-child')
  if (!trigger || !intro) return
  const { documentElement: root, defaultView } = card.ownerDocument
  const inset = parseFloat(defaultView.getComputedStyle(root).scrollPaddingTop) || 0
  if (
    trigger.getBoundingClientRect().top >= inset &&
    intro.getBoundingClientRect().bottom <= root.clientHeight
  )
    return
  trigger.scrollIntoView({ block: 'start', inline: 'nearest' })
}

// Sending any duration to approve/start marks the value as planned on the server.
export function durationChange(action, minutes) {
  if (!['approve', 'start'].includes(action) || !String(minutes ?? '').trim()) return {}
  const value = Number(minutes)
  return Number.isInteger(value) && value >= 1 && value <= 43200 ? { durationMin: value } : {}
}

// A Studio receipt has only a total, never a per-colour allocation or reservation.
export function checkMaterials(ids, materials, grams) {
  const selected = [...new Set(ids || [])].map((id) => materials?.get(id))
  if (!selected.length) return null
  const multiple = selected.length > 1
  const pending = []
  const missing = []
  let total = 0
  for (const item of selected) {
    const name = item ? item.material + ' · ' + item.color : '未找到的耗材'
    if (!item || item.available === false || !Number.isFinite(item.grams) || item.grams <= 0) {
      missing.push(name)
      continue
    }
    if (!item.verified) pending.push(name)
    total += item.grams
  }
  const known = !missing.length
  const required = Number.isFinite(grams) && grams > 0
  const deficit = known && required ? Math.max(0, Math.round((grams - total) * 1000) / 1000) : null
  return { multiple, pending, missing, total: known ? Math.round(total * 1000) / 1000 : null, deficit }
}

// Only the original submitter can reuse a job, including when an admin can view its details.
// The delivery preference lives in the page draft, never in the prompt or saved conversation.
export function taskContext(model, job, materials, device) {
  if (!job.own || !model?.id || model.id !== job.modelId) return null
  const isPrivate = job.private === true
  const draft = { private: isPrivate, delivery: job.delivery === 'shipping' ? 'shipping' : 'pickup' }
  const context = { model, private: isPrivate, draft }
  const original = job.settings
  if (
    !original ||
    device?.support === 'display' ||
    (job.printerId && device?.id && job.printerId !== device.id)
  )
    return context
  // Never forward the order title, notes or previous slicing time. The server's
  // edit response replaces the scale if it has already transformed the geometry.
  const settings = {}
  for (const key of ['nozzle', 'layerHeight', 'infill', 'walls', 'copies', 'scale'])
    if (Number.isFinite(original[key])) settings[key] = original[key]
  if (typeof original.supports === 'boolean') settings.supports = original.supports
  if (device?.nozzles && !device.nozzles.includes(settings.nozzle)) {
    delete settings.nozzle
    delete settings.layerHeight
  }
  const ids = original.materialIds
  if (Array.isArray(ids) && ids.length && materials) {
    const selected = ids.map((id) => materials.get(id))
    // Colour positions are meaningful. Re-select the entire palette if any slot is stale.
    if (!selected.some((m) => m?.rolls === 0) && !materialWarning(selected, settings, device))
      settings.materialIds = [...ids]
  }
  if (Object.keys(settings).length) context.settings = settings
  return context
}
