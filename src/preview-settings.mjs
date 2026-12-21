// Keep this module standalone. CLI and MCP bundles import it directly.

export function estimate(model, settings) {
  // Approximate by bounding box only. The slicer result, when provided, supersedes this.
  const volume = model.dimensions?.reduce((n, x) => n * x, 1)
  if (!volume || !Number.isFinite(volume)) return 60 * settings.copies
  const fraction = 0.12 + (0.35 * settings.infill) / 100 + (settings.supports ? 0.06 : 0)
  const throughput = 6 * Math.sqrt(settings.layerHeight / 0.2) * (settings.nozzle / 0.4)
  const min = (volume * (settings.scale / 100) ** 3 * settings.copies * fraction) / (60 * throughput)
  return Math.min(43200, Math.ceil(10 + min + (settings.materialIds.length - 1) * 5))
}

export function formatTime(n) {
  if (!Number.isFinite(n) || n < 0) return '待估算'
  const m = Math.ceil(n)
  return [
    m >= 1440 ? Math.floor(m / 1440) + ' 天' : '',
    m % 1440 >= 60 ? Math.floor((m % 1440) / 60) + ' 小时' : '',
    m % 60 || !m ? (m % 60) + ' 分' : '',
  ]
    .filter(Boolean)
    .join(' ')
}
export const defaults = {
  materialIds: [],
  layerHeight: 0.2,
  nozzle: 0.4,
  infill: 15,
  walls: 2,
  supports: false,
  copies: 1,
  scale: 100,
  notes: '',
}
export function settingsFrom(input = {}, active) {
  const nozzle = !active || active.nozzles.includes(defaults.nozzle) ? defaults.nozzle : active.nozzles[0]
  const value = {
    ...defaults,
    nozzle,
    layerHeight: Math.min(defaults.layerHeight, Number((nozzle * 0.8).toFixed(2))),
  }
  for (const key of Object.keys(defaults)) {
    if (key === 'materialIds' && Array.isArray(input[key]))
      value[key] = [...new Set(input[key].filter((v) => typeof v === 'string'))]
    else if (typeof input[key] === typeof defaults[key] && key !== 'materialIds') value[key] = input[key]
  }
  return value
}
export function materialWarning(selected, settings, active) {
  if (selected.some((m) => !m?.available || !(m.grams > 0))) return '有材料已不可用，请重新选择。'
  const slots = active?.slotDiameters
  for (const m of selected) {
    if (!slots) continue
    const limit = slots.filter((d) => d === m.diameter).length
    if (!limit) return active.model + ' 没有匹配 ' + m.diameter + ' mm 线材的料位。'
    if (selected.filter((item) => item.diameter === m.diameter).length > limit)
      return active.model + ' 最多可同时使用 ' + limit + ' 种 ' + m.diameter + ' mm 线材。'
    if (active.id === 'h3c' && active.support === 'h3c' && m.diameter === 2.85) {
      if (settings.nozzle === 0.2) return '软料专用路径不支持 0.2 mm 喷嘴。'
      if (!/\bTPU\b/i.test(m.material)) return 'H3C 的 2.85 mm 直入口仅用于适配的 TPU 软料。'
    }
  }
  if (settings.layerHeight > settings.nozzle * 0.8 + 1e-6) return '层高不得超过喷嘴直径的 80%。'
  return ''
}

// Comparing sorted extents is equivalent to checking all six axis permutations.
// Angled placement and multiple copies still need a slicer check.
export function maxScale(model, active) {
  if (!model?.dimensions?.length || !active?.volume) return Infinity
  const sorted = (values) => [...values].sort((a, b) => a - b)
  const bounds = sorted(active.volume)
  return Math.min(
    ...sorted(model.dimensions).map((size, i) => (size > 0 ? (100 * bounds[i]) / size : Infinity)),
  )
}
export function fitWarning(model, settings, active) {
  if (active && !active.nozzles.includes(settings.nozzle))
    return active.model + ' 未配置 ' + settings.nozzle + ' mm 喷嘴，请重新选择。'
  const max = maxScale(model, active)
  if (settings.scale > max + 1e-7)
    return (
      '单件沿各轴转向后仍超出 ' +
      active.volume.join(' × ') +
      ' mm。' +
      (max < 1 ? '请先拆件或修改模型。' : '请缩至 ' + Math.floor(max * 100) / 100 + '% 以内，或先拆件。')
    )
  return ''
}
