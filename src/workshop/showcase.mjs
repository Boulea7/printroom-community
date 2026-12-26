import { stockOf } from '../material-stock.mjs'

// Public H3C showcase, not a 3MF bill of materials. A filename, matching brand
// or a related model in the other MakerWorld region never selects a checklist.
const flexible = { label: 'TPU 75A · 2.85 mm 线径', type: 'TPU 75A', diameter: 2.85 }
const dual = { label: 'TPU 90A', type: 'TPU 90A' }
const palette = ['青', '品红', '黄', '半透黑', '白']
const showcases = {
  3210394: {
    materials: [
      { label: 'PLA Palette · CMYKW', type: 'PLA Palette', diameter: 1.75, palette },
      { label: '木质 PLA', type: 'PLA Wood', diameter: 1.75 },
      { label: '水溶支撑 PVA', type: 'PVA', diameter: 1.75 },
    ],
    check: '原作使用九个打印头。核对 1.75 mm 打印头数量、色序和支撑分配。',
  },
  3197858: {
    materials: [],
    check: '逐项核对电机套件、轴孔和齿轮配合。先试打齿轮组，装上电机前手动试转。',
  },
  3201189: {
    materials: [flexible, dual],
    check: '软料按硬度分两路。确认 75A 专用打印头，并按原作复核包底用料和线径。',
  },
  3196794: {
    materials: [flexible],
    check: '中底另需原作指定的高回弹材料。先核鞋码，鞋面材料不能直接替代中底。',
  },
  3187707: {
    materials: [flexible],
    check: '核对 0.2 mm 喷嘴、75A 专用打印头和外层刚性材料，另查灯具配件清单。',
  },
  3177416: {
    materials: [flexible],
    check: '确认 0.2 与 0.4 mm 喷嘴、75A 专用打印头和表壳用碳纤增强料，再核对机芯尺寸。',
  },
  3197779: {
    materials: [flexible, dual],
    check: '按原作核对 PLA 骨架与两种 TPU 的分区，先检查关节间隙。',
  },
}

function normalize(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[\s-]+/g, '')
}

function summarize(need, stock) {
  if (!Array.isArray(stock)) return '库存未读取'
  const matching = stock.filter(
    (m) =>
      normalize(m.material) === normalize(need.type) &&
      (need.diameter == null || Number(m.diameter) === need.diameter),
  )
  if (!matching.length) return '未见同款'
  const ready = matching.filter((m) => stockOf(m).verifiedG > 0)
  const pending = matching.filter((m) => stockOf(m).pendingG > 0)
  if (need.palette) {
    const has = (list, color) =>
      list.some((m) => String(m.color).replace(/色$/, '').replace('半透明黑', '半透黑') === color)
    const missing = need.palette.filter((c) => !has(ready, c))
    if (!missing.length) return '五色有余量'
    const unknown = missing.filter((c) => !has(pending, c))
    const waiting = missing.length - unknown.length
    return [unknown.length ? '未见余量 · ' + unknown.join('、') : '', waiting ? waiting + ' 色待验收' : '']
      .filter(Boolean)
      .join('，')
  }
  return ready.length ? '有已验收余量' : pending.length ? '待验收' : '未见余量'
}

export function showcaseChecklist(item, stock) {
  if (
    item?.region !== 'cn' ||
    item.source !== 'https://bambulab.cn/zh-cn/h3c/showcase' ||
    item.id !== 'mw-cn-' + item.modelId ||
    !Object.hasOwn(showcases, item.modelId)
  )
    return null
  const { materials, check } = showcases[item.modelId]
  return { check, rows: materials.map((need) => ({ label: need.label, status: summarize(need, stock) })) }
}
