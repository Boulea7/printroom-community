// Keep this module standalone. CLI and MCP bundles import it directly.

const positive = (n) => Number.isFinite(n) && n > 0
const limit = 43200

export function usesGeometry(model) {
  const dims = model?.dimensions
  const g = model?.geometry
  if (!Array.isArray(dims) || dims.length !== 3 || !dims.every(positive) || !g) return false
  const { volumeMm3: volume, surfaceMm2: area, projectedZMm2: projection } = g
  if (!positive(volume) || !positive(area)) return false
  if (projection != null && (!positive(projection) || projection > area)) return false
  // Dimensions are rounded to 0.001 mm. Allow rounding, not a solid larger
  // than the box or less surface area than a sphere of the same volume.
  const box = dims.reduce((n, x) => n * (x + 0.001), 1)
  return positive(box) && volume <= box && area ** 3 >= 36 * Math.PI * volume ** 2
}

// Single plate, PLA-like timing. Coefficients and held-out tests: docs/estimates.md.
// These effective work rates are NOT extrusion settings or machine limits.
function meshSeconds({ geometry, dimensions }, settings) {
  const scale = settings.scale / 100
  const [width, depth, height] = dimensions.map((v) => v * scale)
  const { nozzle, layerHeight, infill, supports, copies, walls = 2 } = settings
  const volume = geometry.volumeMm3 * scale ** 3
  const area = geometry.surfaceMm2 * scale ** 2
  // Sum of absolute triangle projections, top and bottom included. With
  // volume and area alone, use a neutral split and no stacked-face bonus.
  const projected = geometry.projectedZMm2
  const horizontal = projected == null ? 0.5 : projected / geometry.surfaceMm2
  const sides = 1 - horizontal
  const skin = Math.min(1.15, Math.max(0.55, 2 * nozzle))
  const shell = Math.min(volume, area * (sides * walls * nozzle + horizontal * skin))
  const core = (volume - shell) * (infill / 100)

  // Perimeters and small nozzles need more time than long infill runs.
  const rate = 14 * (nozzle / 0.4) ** 0.9 * (layerHeight / 0.2) ** 0.75 * (nozzle <= 0.2 ? 0.4 : 1)
  const extrusion = (shell * (1 + 0.9 * sides) + core * 0.5) / Math.min(28, rate)
  const layers = height / layerHeight
  const open = Math.max(0, 1 - volume / (width * depth * height))
  const overlap = projected == null ? 1 : Math.min(2, (area * horizontal) / (2 * width * depth))
  const travel = 4.5 * layers * (open * overlap) ** 2
  const work = Math.max(extrusion, (shell + core) / 22) + 0.008 * area * horizontal + travel
  // Pay warm-up once. Copies share the minimum layer cooling time.
  return 480 + Math.max(4.5 * layers, work * copies * (supports ? 1.05 : 1))
}

export function estimate(model, settings) {
  const changes = Math.max(0, (settings.materialIds?.length ?? 0) - 1) * 5
  if (usesGeometry(model)) return Math.min(limit, Math.ceil(meshSeconds(model, settings) / 60 + changes))
  // Older models and meshes without a reliable solid retain the box estimate.
  const dims = model?.dimensions
  if (!Array.isArray(dims) || dims.length !== 3 || !dims.every(positive))
    return Math.min(limit, 60 * settings.copies)
  const volume = dims.reduce((n, x) => n * x, 1)
  if (!positive(volume)) return Math.min(limit, 60 * settings.copies)
  const fraction = 0.12 + (0.35 * settings.infill) / 100 + (settings.supports ? 0.06 : 0)
  const throughput = 6 * Math.sqrt(settings.layerHeight / 0.2) * (settings.nozzle / 0.4)
  const min = (volume * (settings.scale / 100) ** 3 * settings.copies * fraction) / (60 * throughput)
  return Math.min(limit, Math.ceil(10 + min + changes))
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
// H3C only. Match the specific series marked incompatible with a 0.2 mm
// nozzle. "Not recommended" combinations belong in materialAdvisories.
// https://wiki.bambulab.com/zh/h3c/manual/filament-compatibility-guide
const h3cOnly = (device) => device?.id === 'h3c' && device.support === 'h3c'
const tpu = /\bTPU(?=\b|\d)/i
const noFineNozzle =
  /^(?:PLA (?:MARBLE|SPARKLE|GLOW|WOOD)|(?:PLA|PETG|ASA|PA6|PAHT|PET|PPA|PPS)[- ]CF|(?:ABS|PA6)[- ]GF|(?:PLA|ASA) AERO|SUPPORT FOR (?:ABS|PA\/PET)|PVA|TPU ?(?:95A(?: HF)?|90A|85A|75A|FOR AMS))$/
export function materialSeries(name) {
  return String(name ?? '')
    .normalize('NFKC')
    .toUpperCase()
    .replace(/[\s_\p{Dash_Punctuation}\u2212]+/gu, ' ')
    .trim()
    .replace(/^GENERICTPU$/, 'GENERIC TPU')
    .replace(/^TPU ?FOR ?AMS$/, 'TPU FOR AMS')
    .replace(/^(PLA)(MARBLE|SPARKLE|GLOW|WOOD|GALAXY|SILK.*)$/, '$1 $2')
    .replace(/^(PLA|PETG)(TRANSLUCENT)$/, '$1 $2')
    .replace(/^(?:SUPPORT ?FOR ?)(PA ?\/ ?PET|ABS)$/, (_, name) => 'SUPPORT FOR ' + name.replaceAll(' ', ''))
    .replace(/^(PLA|ASA)(AERO)$/, '$1 $2')
    .replace(/^(TPU)(?=\d)/, '$1 ')
    .replace(/^(TPU \d{2,3}) ([AD])/, '$1$2')
    .replace(/^(TPU \d{2,3}[AD])HF$/, '$1 HF')
    .replace(/^(PLA|PETG|ASA|ABS|PA6|PAHT|PET|PPA|PPS) ?(CF|GF)$/, '$1-$2')
}
const series = (item) => materialSeries(item.material)

// Keep the inventory as entered. An incompatible label must not select a
// different feed path or silently borrow another material's slicer preset.
export function h3cDiameterWarning(item) {
  if (!item || item.diameter == null) return ''
  const name = series(item).replace(/^(?:BAMBU(?: LAB)?|拓竹) */u, '')
  const filament = /\bTPU(?=\b|\d)/.test(name)
  if (item.diameter === 2.85 && !filament) return 'H3C 的 2.85 mm 直入口仅用于适配的 TPU 软料。'
  if (!filament) return ''
  const expected = /^TPU ?75A\b/.test(name) ? 2.85 : /^TPU ?(?:95A\b|FOR ?AMS\b)/.test(name) ? 1.75 : null
  if (!expected || item.diameter === expected) return ''
  return (
    item.material +
    ' 登记为 ' +
    item.diameter +
    ' mm，本站 H3C 对应的线径为 ' +
    expected +
    ' mm。请先核对卷标与库存。'
  )
}

// The default preflight assumes a standard hotend, or the dedicated 2.85 mm
// hotend for direct feed. It does not infer an installed nozzle or an HF head.
export function h3cNozzleLevel(item, nozzle) {
  const name = series(item)
  if (nozzle === 0.2) {
    if (item.diameter === 2.85 || noFineNozzle.test(name)) return 'blocked'
    if (/^(?:PLA GALAXY|PLA TRANSLUCENT|PETG TRANSLUCENT)$/.test(name)) return 'caution'
  }
  if (nozzle >= 0.6 && /^(?:PLA SILK|(?:PLA|ASA) AERO)/.test(name)) return 'caution'
  return 'ok'
}

// Keep nozzle compatibility, feed paths and inter-material adhesion separate.
// https://wiki.bambulab.com/zh/h3c/manual/tpu-printing-guide
// https://us.store.bambulab.com/products/tpu-75a-2-85mm
// https://wiki.bambulab.com/zh/knowledge-sharing/tpu-printing-guide
function softTpu(m) {
  if (m?.diameter !== 1.75) return false
  const name = series(m)
  return /\bTPU[ -]?(?:[1-8]\d|9[0-5])A\b/.test(name) && !/\bFOR AMS\b/.test(name)
}

export function tpuSlotHint(m, slot, active, multicolor = true) {
  if (!h3cOnly(active) || !softTpu(m) || h3cDiameterWarning(m)) return ''
  if (slot === 2 || slot === 4) return slot + ' 号没有直通口，请为软质 TPU 换用直通口。'
  if (slot === 6 && multicolor) return '6 号直通口只建议单色打印，多色或多材料换头时 TPU 可能脱出。'
  return ''
}

export function materialAdvisories(selected, settings, active, manualSlots = [], online = true) {
  const items = selected.filter((m) => m && (!h3cOnly(active) || !h3cDiameterWarning(m)))
  const notices = []
  const soft75 = items.some((m) => m.diameter === 2.85 && /\bTPU[ -]?75A\b/.test(series(m)))
  if (soft75 && items.some((m) => /^(?:PLA|PETG)\b/.test(series(m)))) {
    notices.push(
      'TPU 75A 与 PLA、PETG 不宜直接粘成一体。永久连接建议分件装配，若用 PLA 作可拆支撑，请在切片时单独指定并试打。',
    )
  }
  if (!h3cOnly(active)) return notices
  if (items.some((m) => m.diameter === 2.85 && tpu.test(m.material))) {
    notices.push('2.85 mm 是线径。先烘干，用专用热端和 8 号直通口，从盘下方出线。勿插入普通自动进料口。')
  }
  const soft = items.filter(softTpu)
  if (soft.length) {
    notices.push(
      '1.75 mm 软质 TPU 先烘干，走直通口。2、4 号没有直通口，6 号只建议单色打印，多色换头时 TPU 可能脱出。',
    )
    const reported = new Set()
    const manual = new Set()
    for (const m of soft) {
      const risky = (slot) => tpuSlotHint(m, slot, active, items.length > 1)
      if (online) {
        for (const slot of m.loaded ?? []) if (risky(slot)) reported.add(slot)
      }
      for (const { slot, materialId } of manualSlots) {
        if (materialId === m.id && risky(slot)) manual.add(slot)
      }
    }
    for (const [source, slots] of [
      ['设备上报', reported],
      ['手动登记', manual],
    ]) {
      if (slots.size)
        notices.push(
          source + '的 TPU 槽位与所选打印方式不符，请机主核对 ' + [...slots].join('、') + ' 号走线。',
        )
    }
  }
  if (items.some((m) => /(?:[- ](?:CF|GF)$|^PLA GLOW$)/.test(series(m))))
    notices.push('增强或夜光耗材请核对耐磨喷嘴和进料阻力，优先考虑外挂料盘。')
  if (items.some((m) => /^(?:PC|PC FR)$/.test(series(m))))
    notices.push('PC 在 AMS 3H 进退料时容易断裂，请核对外挂进料方案。')
  if (settings.nozzle === 0.2 && items.some((m) => h3cNozzleLevel(m, settings.nozzle) === 'caution'))
    notices.push('该系列不推荐 0.2 mm 喷嘴，建议改用 0.4 mm 并重新切片。')
  if (settings.nozzle >= 0.6 && items.some((m) => h3cNozzleLevel(m, settings.nozzle) === 'caution'))
    notices.push('丝绸或发泡系列不推荐当前大口径喷嘴，建议核对 0.4 mm 方案。')
  if (items.length > 1 && items.some((m) => series(m) === 'PLA SILK DUAL COLOR'))
    notices.push('双拼丝绸料在换色时可能翻转串色，建议单色试打。')
  return notices
}

export function materialWarning(selected, settings, active) {
  if (h3cOnly(active)) {
    const mismatch = selected.map(h3cDiameterWarning).find(Boolean)
    if (mismatch) return mismatch
  }
  if (selected.some((m) => !m?.available || !(m.grams > 0))) return '有材料已不可用，请重新选择。'
  const slots = active?.slotDiameters
  for (const m of selected) {
    if (!slots) continue
    const limit = slots.filter((d) => d === m.diameter).length
    if (!limit) return active.model + ' 没有匹配 ' + m.diameter + ' mm 线材的料位。'
    if (selected.filter((item) => item.diameter === m.diameter).length > limit)
      return active.model + ' 最多可同时使用 ' + limit + ' 种 ' + m.diameter + ' mm 线材。'
    if (!h3cOnly(active)) continue
    if (m.diameter === 2.85) {
      if (settings.nozzle === 0.2) return '软料专用路径不支持 0.2 mm 喷嘴。'
    }
    if (h3cNozzleLevel(m, settings.nozzle) === 'blocked')
      return m.material + ' 不支持 H3C 的 0.2 mm 喷嘴，请调整喷嘴或选材。'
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
