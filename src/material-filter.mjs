import { materialTerms, materialMatch } from './search-terms.mjs'
import { stockOf } from './material-stock.mjs'

const colors = {
  黑: 'black',
  白: 'white',
  红: 'red',
  橙: 'orange',
  黄: 'yellow',
  绿: 'green',
  蓝: 'blue',
  灰: 'grey gray',
  银: 'silver',
  青: 'cyan',
  品红: 'magenta',
  半透黑: '半透明黑 黑色 black',
}

const compact = (value) => value.normalize('NFKC').toLowerCase().replace(/\s/g, '')

// Use only public labels. A private ledger's free-form aliases never enter the search index.
export function matchesStock(item, query, matchExtra) {
  const terms = materialTerms(query)
  if (!terms.length) return true
  const material = compact(item.material)
  const color = item.color.replace(/色$/, '')
  const aliases =
    material === 'plapalette'
      ? 'PLA调色盘 CMYKW 叠色 ' + ({ 青: '蓝色 blue', 品红: '粉色 pink' }[color] ?? '')
      : material === 'plabasic'
        ? '基础 基础色'
        : material.startsWith('tpu')
          ? '弹性 柔性 软料 软胶'
          : ''
  const haystack = compact(
    [
      item.brand,
      item.material,
      color + '色',
      colors[color],
      item.hex,
      item.diameter + ' mm',
      item.pack,
      aliases,
    ].join(' '),
  )
  return materialMatch(item, haystack, terms, matchExtra)
}

export function parseRollMinimum(input) {
  const value = input.normalize('NFKC').trim()
  if (!value) return 0
  return /^(?:\d{1,8}(?:\.\d{0,2})?|\.\d{1,2})$/.test(value) && Number(value) > 0 ? Number(value) : null
}

export function matchesRoll(item, minimum) {
  if (minimum === 0) return true
  if (!(minimum > 0) || !item.available) return false
  const { maxVerifiedRollG } = stockOf(item)
  return maxVerifiedRollG !== null && maxVerifiedRollG >= minimum
}

export function matchesFacets(item, facets) {
  const { verifiedG, pendingG } = stockOf(item)
  return (
    (!facets.verification?.length ||
      (facets.verification.includes('有已验收卷') && verifiedG > 0) ||
      (facets.verification.includes('含待验收卷') && pendingG > 0)) &&
    (!facets.pack?.length || facets.pack.includes(item.pack)) &&
    (!facets.diameter?.length || facets.diameter.includes(item.diameter + ' mm'))
  )
}

export function stockTotals(materials) {
  let verified = 0
  let pending = 0
  for (const material of materials) {
    const { verifiedG, pendingG } = stockOf(material)
    verified += Math.round(verifiedG * 100)
    pending += Math.round(pendingG * 100)
  }
  return { verifiedG: verified / 100, pendingG: pending / 100, grams: (verified + pending) / 100 }
}

// Explain the failing single-roll check without pooling weights across colours,
// assuming a refill has a spool, or promising that the largest roll is loaded.
export function rollLimitReason(candidates, minimum) {
  const rows = candidates.filter((m) => m.available).map(stockOf)
  if (!rows.length) return '这组耗材没有适配当前机型的料位。'
  if (rows.some((r) => r.verifiedG >= minimum && r.maxVerifiedRollG == null))
    return '有同款已验收总量足够，但缺少单卷余量。请机主逐卷核对。'
  const largest = rows.reduce((n, r) => Math.max(n, r.maxVerifiedRollG ?? 0), 0)
  const gap = largest
    ? '已知最大单卷 ' + largest + ' g，还差 ' + Math.round((minimum - largest) * 100) / 100 + ' g。'
    : ''
  if (rows.some((r) => r.verifiedG >= minimum)) return gap + '同款多卷合计可覆盖，请确认能否分盘或续料。'
  if (rows.some((r) => Math.round((r.verifiedG + r.pendingG) * 100) >= Math.round(minimum * 100)))
    return gap + '账面含待验收卷，请机主先核对单卷余量和装盘情况。'
  return gap + '每款的账面合计都不足，请调整用量或选择其他材料。'
}
