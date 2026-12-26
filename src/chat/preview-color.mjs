// Only the renderer consumes these options. No trial value is a material ID.
import { stockOf } from '../material-stock.mjs'

export const neutralTint = '#a8b1be'
const paint = (hex) => typeof hex === 'string' && /^#[a-f0-9]{6}$/i.test(hex) && hex.toLowerCase()

function labelFor(item) {
  const { pendingG, verifiedG } = stockOf(item)
  const state = pendingG ? (verifiedG ? '部分待验收' : '待验收') : ''
  return [[item.material, item.color].filter(Boolean).join(' '), state].filter(Boolean).join(' · ')
}

export function previewSwatches(materials, materialIds = [], previewHex) {
  const choices = materials.filter((m) => m.available && paint(m.hex))
  const current = materialIds.map((id) => choices.find((m) => m.id === id))
  let hex = neutralTint
  let label = '只看外形'
  if (current.length) {
    if (current.every(Boolean)) {
      hex = paint(current[0].hex)
      label = (current.length > 1 ? '首色' : '建议') + ' · ' + labelFor(current[0])
    } else label = '建议耗材不可用'
  } else if (paint(previewHex)) {
    hex = paint(previewHex)
    const names = new Set(choices.filter((m) => paint(m.hex) === hex).map((m) => m.color))
    const color = names.size === 1 ? [...names][0] : ''
    const name = color?.length === 1 ? color + '色' : color
    label = (name || '意向色') + '示意 · 未选料'
  }
  return [
    { value: 'original', label, hex },
    ...choices.map((item) => ({ value: 'try:' + item.id, hex: paint(item.hex), label: labelFor(item) })),
  ]
}

// A preview describes an output, never the input of a transform. A file
// reused by several replies has one entry. Prefer the explicitly opened
// reply. A file chosen from the list starts with its latest suggestion.
export function previewVersions(messages, preferredKey) {
  const versions = new Map()
  let number = 0
  for (const turn of messages) {
    if (turn.role !== 'assistant') continue
    const source = turn.sourceModel
    if (source?.id && !versions.has(source.id)) versions.set(source.id, { model: source, label: '输入文件' })
    const output = !turn.missingModel && turn.model
    if (output?.id && !versions.has(output.id)) {
      versions.set(output.id, { model: output, label: '结果 ' + ++number })
    }
    const version = versions.get((output || (!turn.missingModel && source))?.id)
    const ids = turn.settings?.materialIds
    if (!version || (preferredKey != null && version.key === preferredKey)) continue
    if (!output && !Array.isArray(ids) && turn.key !== preferredKey && version.key != null) continue
    version.key = turn.key
    version.materialIds = ids?.length ? ids : undefined
    version.previewHex =
      output && !ids?.length && turn.provider === 'local' && turn.modelOperation && paint(turn.previewHex)
        ? turn.previewHex
        : undefined
  }
  return [...versions.values()]
}
