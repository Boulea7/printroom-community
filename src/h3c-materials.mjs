import { h3cDiameterWarning, h3cNozzleLevel, materialSeries } from './preview-settings.mjs'

// Bambu Lab H3C, 2026-12-26. These names define the scope of the table.
// Keep nozzle restrictions in the shared submission rules, not the matcher.
// https://wiki.bambulab.com/zh/h3c/manual/filament-compatibility-guide
export const h3cSeries = [
  'PLA Basic',
  'PLA Matte',
  'PLA Pure',
  'PLA Lite',
  'PLA Tough+',
  'PETG Basic',
  'PETG Matte',
  'PETG HF',
  'ABS',
  'ASA',
  'PLA Silk+',
  'PLA Silk Dual Color',
  'PLA Silk',
  'PLA-CF',
  'PLA Marble',
  'PLA Metal',
  'PLA Sparkle',
  'PLA Galaxy',
  'PLA Glow',
  'PLA Wood',
  'PLA Translucent',
  'PETG Translucent',
  'PC',
  'PC FR',
  'PETG-CF',
  'ABS-GF',
  'ASA-CF',
  'PA6-CF',
  'PA6-GF',
  'PAHT-CF',
  'PET-CF',
  'PPA-CF',
  'PPS-CF',
  'PLA Aero',
  'ASA Aero',
  'TPU for AMS',
  'TPU 95A HF',
  'TPU 90A',
  'TPU 85A',
  'TPU 75A',
  'Generic TPU',
  'Support for PLA',
  'Support for PLA/PETG',
  'Support for ABS',
  'PVA',
  'Support for PA/PET',
]

export const h3cOnly = (device) => device?.id === 'h3c' && device.support === 'h3c'
const index = new Map(h3cSeries.map((name) => [materialSeries(name).replace(/\s/g, ''), name]))
export function h3cName(name) {
  return index.get(materialSeries(name).replace(/\s/g, ''))
}
// The two grade-named rows describe 1.75 mm. The TPU guide also covers
// 2.85 mm in both grades, with the Generic TPU (2.85 mm) row instead.
export function h3cPreset(name, diameter) {
  const material = h3cName(name)
  if (h3cDiameterWarning({ material: name, diameter })) return
  if (material === 'Generic TPU' && diameter !== 2.85) return
  if (diameter === 2.85 && ['TPU 85A', 'TPU 90A'].includes(material)) return 'Generic TPU'
  return material
}
const slug = (name) =>
  name
    .toLowerCase()
    .replace(/\+/g, '-plus')
    .replace(/[^a-z0-9]+/g, '-')
const routes = new Map(h3cSeries.map((name) => [slug(name), name]))
export function hotendPath(material) {
  const name = h3cName(material)
  return name ? '#guide?hotend=' + slug(name) : '#guide?hotend=all'
}
export function hotendRoute(hash) {
  if (typeof hash !== 'string' || !hash.startsWith('#guide?hotend=')) return
  const id = hash.slice('#guide?hotend='.length)
  if (id === 'all') return { topic: 'hotends' }
  const material = routes.get(id)
  if (material) return { topic: 'hotends', material }
}

const sizes = [0.2, 0.4, 0.6, 0.8]
function levelFor(item, head, value) {
  if (value === 0.2 && head !== 'standard') return 'absent'
  if ((head === 'direct') !== (item.diameter === 2.85)) return 'blocked'
  if (
    head === 'hf' &&
    (['TPU 85A', 'TPU 90A'].includes(item.material) ||
      (value === 0.4 && /(?:-CF|PA6-GF)$/.test(item.material)))
  )
    return 'caution'
  return h3cNozzleLevel(item, value)
}

// Feed and hotend compatibility are separate tables. The source does not
// provide a feeder row for PLA Silk Dual Color. Do not substitute PLA Silk.
function feedLevels(name) {
  if (name === 'PLA Silk Dual Color') return []
  if (name === 'TPU for AMS') return ['ok', 'ok', 'ok']
  if (name.includes('TPU')) return ['blocked', 'ok', 'caution']
  if (name === 'PPA-CF') return ['blocked', 'caution', 'ok']
  if (['PLA Glow', 'PET-CF', 'PPS-CF'].includes(name)) return ['caution', 'caution', 'ok']
  return ['ok', 'caution', 'ok']
}

function advice(name, diameter) {
  if (diameter === 2.85)
    return [
      '2.85 mm 是线径。本站默认走 8 号直通口，使用专用热端，从盘下方出线。不要插进自动进料口。',
      ...(name === 'Generic TPU'
        ? ['TPU 85A、90A 也有 2.85 mm 版本。打印前请核对卷标、厂家参数和切片预设。']
        : []),
    ]
  if (name === 'TPU for AMS') return ['卷标须明确写有 TPU for AMS。其他软质 TPU 的进料要求不同。']
  if (name.startsWith('TPU')) return ['先烘干，再走直通口。2、4 号没有直通口，6 号只建议单色打印。']
  if (name === 'PLA Silk Dual Color') return ['原厂进料表未单列双拼丝绸料。换色可能翻转串色，建议单色试打。']
  if (name.startsWith('PC')) return ['原厂表列自动进料可用，正文提醒 PC 被齿轮咬合后易断。优先用外挂料盘。']
  if (/-(CF|GF)$/.test(name) || name === 'PLA Glow')
    return ['原厂建议优先用外挂料盘，减少进料阻力和脆断风险。请核对耐磨喷嘴。']
  if (name === 'PVA') return ['打印前充分烘干。多色打印不建议经直通口进料。']
  return ['多色打印不建议经直通口进料。请核对卷标与切片预设。']
}
const heads = [
  ['standard', '标准'],
  ['hf', 'HF 高流量'],
  ['direct', '2.85 专用'],
]
const paths = [
  ['auto', 'AMS 自动进料'],
  ['direct', 'AMS 直通口'],
  ['external', '外挂料盘'],
]
export function h3cProfile(input, device) {
  const material = h3cName(input)
  if (!material || !h3cOnly(device)) return
  const diameter = ['TPU 75A', 'Generic TPU'].includes(material) ? 2.85 : 1.75
  const hotends = heads.map(([key, label]) => ({
    key,
    label,
    choices: sizes.map((value) => ({ value, level: levelFor({ material, diameter }, key, value) })),
  }))
  const feeds = feedLevels(material).map((level, i) => ({ key: paths[i][0], label: paths[i][1], level }))
  return { material, diameter, hotends, feeds, notes: advice(material, diameter) }
}
