import { searchText } from './search-terms.mjs'
import { stockOf } from './material-stock.mjs'

const normalize = (value) => value.normalize('NFKC').trim().toLowerCase()

// Match the same file in the command palette and the full library. A dimension
// search uses the original geometry, never the scale from a print draft.
export function libraryMatches(items, query) {
  const terms = searchText(query)
    .replace(/(\d)\s*(?:mm|毫米)?\s*(?:[x×*]|乘以?)\s*(?=\d)/g, '$1x')
    .replace(/(\d)\s*(?:mm|毫米)(?=\s|$)/g, '$1')
    .split(/\s+/)
    .filter(Boolean)
  return items.filter((item) => {
    const name = searchText(item.name)
    const axes = item.dimensions.join('x')
    return terms.every((term) =>
      term.startsWith('#')
        ? item.id.startsWith(term.slice(1))
        : term.startsWith('type:')
          ? item.format === term.slice(5)
          : name.includes(term) ||
            item.id.includes(term) ||
            item.format === term ||
            axes === term ||
            item.dimensions.some((axis) => String(axis) === term),
    )
  })
}

const mass = (g) => (g >= 1000 && g % 10 === 0 ? g / 1000 + ' kg' : g + ' g')

export function stockSummary(item) {
  const { verifiedG, pendingG, maxVerifiedRollG, verifiedRolls } = stockOf(item)
  const summary = []
  if (verifiedG > 0) {
    summary.push('已验收 ' + mass(verifiedG))
    if (verifiedRolls > 1 || maxVerifiedRollG == null)
      summary.push(maxVerifiedRollG == null ? '单卷余量未知' : '单卷最多 ' + mass(maxVerifiedRollG))
  }
  if (pendingG > 0) summary.push('待验收约 ' + mass(pendingG))
  return summary.join(' · ') || '无余量'
}

// Only catalog IDs are public. Private selections travel in React state, so
// typing a name, a task number or a URL cannot put those values in history.
export function workspaceMatches(query, { models = [], jobs = [], materials = [] }, catalog) {
  const term = normalize(query)
  if (!term) return []
  const result = []
  for (const file of libraryMatches(models, term).slice(0, 5)) {
    result.push({
      key: 'model:' + file.id,
      route: 'models',
      label: file.name,
      hint: '我的模型',
      detail: file.dimensions.join(' × ') + ' mm · #' + file.id.slice(0, 8),
      state: { libraryModelId: file.id },
    })
  }
  const own = jobs.filter(
    (job) =>
      job.own &&
      job.position != null &&
      (normalize(job.title).includes(term) || job.id.includes(term.replace(/^#(?=.)/, ''))),
  )
  for (const job of own.slice(0, 4)) {
    result.push({
      key: 'job:' + job.id,
      route: 'queue',
      label: job.title,
      hint: '我的排队',
      detail: '第 ' + job.position + ' 位 · #' + job.id.slice(0, 8),
      state: { jobId: job.id },
    })
  }
  if (!catalog) return result
  for (const m of materials.filter((m) => catalog.matchesStock(m, query)).slice(0, 5)) {
    result.push({
      key: 'material:' + m.id,
      route: 'materials',
      label: [m.material, m.color, m.code, m.diameter + ' mm'].filter(Boolean).join(' · '),
      hint: '耗材库',
      hex: m.hex,
      detail: (m.available === false ? '料槽不适配 · ' : '') + stockSummary(m),
      state: {
        materialId: m.id,
        materialSeries: m.material,
        materialQuery: m.color,
        materialDiameter: m.diameter,
      },
    })
  }
  const topic = /https?:\/\//i.test(query)
    ? query
    : searchText(query)
        .replace(/^(?:请|帮我|我想)?(?:找|搜|查)(?:一下|下|找|索)?\s*(?=makerworld)/, '')
        .replace(/^makerworld\s*(?:上|里)?的\s*/, 'makerworld ')
  for (const item of catalog.searchModels(catalog.items, { query: topic }).slice(0, 8)) {
    result.push({
      key: 'workshop:' + item.id,
      route: 'workshop?id=' + encodeURIComponent(item.id),
      label: item.title,
      hint: item.url ? 'MakerWorld' : '创意工坊',
      image: item.image,
      detail: item.url
        ? (item.region === 'cn' ? '中国站' : '国际站') + ' · #' + item.modelId
        : item.category + ' · ' + item.dimensions.join(' × ') + ' mm',
    })
  }
  return result
}
