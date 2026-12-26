export const fields = {
  layerHeight: ['层高', ' mm'],
  nozzle: ['喷嘴', ' mm'],
  infill: ['填充', '%'],
  walls: ['壁圈', ' 圈'],
  copies: ['份数', ' 份'],
  scale: ['缩放', '%'],
  supports: ['支撑', ''],
  notes: ['备注', ''],
}

const unset = '未指定'
const validId = (id) => typeof id === 'string' && /^[\w-]{1,160}$/.test(id)

function file(model, savedId, missing) {
  const id = model?.id ?? savedId
  if (!validId(id)) return
  return { id, model: missing ? null : model }
}

function turn(messages, at) {
  if (!Array.isArray(messages)) return
  const q = messages[at],
    a = messages[at + 1]
  if (q?.role !== 'user' || a?.role !== 'assistant') return
  const input = file(q.model, q.modelId, q.missingModel)
  const source = file(a.sourceModel, a.sourceModelId, a.missingSourceModel)
  // The question and its reply usually describe one and the same attachment.
  if (source && input && source.id !== input.id) return
  return {
    source: input?.model ? input : (source ?? input),
    result: file(a.model, a.modelId, a.missingModel),
    settings: a.settings ?? {},
  }
}

function size(file) {
  const d = file?.model?.dimensions
  if (!Array.isArray(d) || d.length !== 3 || !d.every((n) => Number.isFinite(n) && n >= 0)) return unset
  return d.join(' × ') + ' mm'
}

function setting(key, value, unit) {
  if (key === 'supports') return typeof value === 'boolean' ? (value ? '开启' : '关闭') : unset
  if (key === 'notes') return typeof value === 'string' && value.trim() ? value : unset
  return Number.isFinite(value) ? String(value) + unit : unset
}

// Only this question and its direct reply are comparable. Each path may have
// different later turns, a different active attachment, or a missing model.
export function versionDiff(current, compared, at, materials = []) {
  if (!Number.isSafeInteger(at) || at < 0) return []
  const left = turn(current, at),
    right = turn(compared, at)
  if (!left || !right) return []
  const rows = []
  function add(key, label, before, after) {
    if (before !== after) rows.push({ key, label, before, after })
  }

  function palette({ settings: { materialIds } }) {
    return Array.isArray(materialIds) && materialIds.every(validId) ? materialIds : []
  }
  const ids = new Set(
    [left, right].flatMap((t) => [t.source?.id, t.result?.id, ...palette(t)]).filter(Boolean),
  )
  // Expand colliding IDs, even across an input and an identically named result.
  let length = 8
  while (new Set([...ids].map((id) => id.slice(0, length))).size < ids.size) length++
  const tag = (id) => '#' + id.slice(0, length)
  function name(f) {
    if (!f) return unset
    return [f.model?.name, tag(f.id), !f.model && '不可用'].filter(Boolean).join(' · ')
  }
  for (const [key, label, dimensions] of [
    ['source', '原附件', '原件尺寸'],
    ['result', '本轮结果', '结果尺寸'],
  ]) {
    add(key, label, name(left[key]), name(right[key]))
    add(key + 'Size', dimensions, size(left[key]), size(right[key]))
  }
  const a = palette(left),
    b = palette(right)
  if (a.length !== b.length || a.some((id, i) => id !== b[i])) {
    const all = new Map()
    for (const id of new Set([...a, ...b])) {
      const item = materials?.find((item) => item?.id === id)
      const name = [item?.material, item?.color].filter(Boolean).join(' ')
      all.set(id, { item, name })
    }
    function colors(ids) {
      if (!ids.length) return unset
      return ids.map((id) => {
        const { item, name } = all.get(id)
        const sameLabel = [...all.values()].some((peer) => peer.name === name && peer.item !== item)
        const text = [name, (!name || sameLabel) && tag(id), (!item || item.available === false) && '不可用']
          .filter(Boolean)
          .join(' · ')
        const hex = /^#[0-9a-f]{6}$/i.test(item?.hex) ? item.hex : null
        return { text, hex }
      })
    }
    rows.push({ key: 'materialIds', label: '配色', before: colors(a), after: colors(b) })
  }
  for (const [key, [label, unit]] of Object.entries(fields)) {
    add(key, label, setting(key, left.settings[key], unit), setting(key, right.settings[key], unit))
  }
  return rows
}
