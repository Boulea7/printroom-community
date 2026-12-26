import { importWorkshop } from '../workshop/import.mjs'
import { localModels } from '../workshop/catalog.mjs'
import { makerModels, loadWorkshop } from '../workshop/makerworld.mjs'
import { readMakerPaste, searchModels, workshopCollection } from '../workshop/search.mjs'

// Keep the original file available for local preview and suspended drafts. Only an
// exact file selected here may use server-side import, never a matching filename.
const catalogItems = new WeakMap()
export function catalogFile(item, bytes) {
  const file = new File([bytes], item.title + '.stl', { type: 'model/stl' })
  catalogItems.set(file, item)
  return file
}
export function catalogItem(file) {
  return catalogItems.get(file)
}
export function uploadAttachment(api, file, signal, notify) {
  const item = catalogItem(file)
  return importWorkshop({
    api,
    signal,
    item,
    file: item ? null : file,
    destination: 'models',
    // The chat owns navigation and refreshes once after a whole batch.
    refresh: async () => {},
    navigate: () => {},
    notify(message, type) {
      if (type === 'error') notify?.(message, type)
    },
  })
}

// Match the model library's search syntax, including size and short IDs.
// A dimension is a whole axis, never a substring of a longer measurement.
export function pickLibrary(models, query) {
  const terms = query
    .normalize('NFKC')
    .toLowerCase()
    .replace(/(\d)\s*(?:mm|毫米)(?=\s|[x*×乘]|$)/g, '$1')
    .replace(/(\d)\s*[x*×乘]\s*(?=\d)/g, '$1x')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (!terms.length) return models
  return models.filter(({ name = '', id = '', format, dimensions: size }) => {
    const dimensions = Array.isArray(size) ? size : []
    const title = name.normalize('NFKC').toLowerCase()
    return terms.every((word) => {
      if (word.startsWith('#')) return id.toLowerCase().startsWith(word.slice(1))
      if (word.startsWith('type:')) return format?.toLowerCase() === word.slice(5)
      if (/^\d+(?:\.\d+)?(?:x\d+(?:\.\d+)?){1,2}$/.test(word)) {
        const axes = word.split('x')
        return axes.every((axis, i) => dimensions[i] === Number(axis))
      }
      return (
        title.includes(word) ||
        format?.toLowerCase() === word ||
        dimensions.some((d) => String(d) === word) ||
        (word.length >= 4 && id.toLowerCase().includes(word))
      )
    })
  })
}

// Never derive a navigation query from the conversation or a private filename.
// Only an explicit workshop query (or a canonicalized MakerWorld URL) may leave this picker.
export function workshopTarget(query, parsed, makerOnly = false) {
  if (parsed) return 'workshop?source=makerworld&q=' + encodeURIComponent(parsed.url)
  const base = makerOnly ? 'workshop?source=makerworld' : 'workshop'
  const word = query.trim().normalize('NFKC')
  if (!word || word.length > 120 || /[\p{Cc}\p{Bidi_Control}:/\\@?#=&]/u.test(word)) return base
  if (/\.(?:3mf|stl|obj|step|stp|gcode|bgcode)\b/i.test(word)) return base
  return base + (makerOnly ? '&q=' : '?q=') + encodeURIComponent(word.toWellFormed())
}

// A path before the fragment drops the current page's search params and lets
// Base UI keep the search open when an anchor is activated (including Enter).
export function workshopTab({ maker, itemId, query = '', makerOnly = false } = {}) {
  let route
  if (maker) {
    const base = maker.region === 'cn' ? 'https://makerworld.com.cn/zh' : 'https://makerworld.com/en'
    const profile = maker.profileId ? '#profileId-' + maker.profileId : ''
    // Only the region and numeric IDs from readMakerPaste survive. Discard
    // slugs too, as a share caption can run directly into a pasted URL.
    route = workshopTarget('', { url: base + '/models/' + maker.modelId + profile })
  } else if (itemId) route = 'workshop?id=' + encodeURIComponent(itemId)
  else route = workshopTarget(query, null, makerOnly)
  return { href: '/#' + route, target: '_blank', rel: 'noopener noreferrer' }
}

export function splitWorkshopQuery(query) {
  const terms = query.trim().replace(/\s+/g, ' ')
  const clean = terms.replace(/(?:^|\s)(?:maker ?worl?d|mw)(?=\s|$|\p{Script=Han})/giu, '')
  return { makerOnly: clean !== terms, query: clean.trim() }
}

const published = [...localModels, ...makerModels]
const publishedIds = new Set(published.map((item) => item.id))
const publicTerms = new Map()
for (const item of published) {
  for (const term of [item.title, item.category, item.material, ...(item.keywords || '').split(/\s+/)]) {
    if (term) publicTerms.set(term.toLowerCase(), term)
  }
}

export function workshopSources(historyId, options) {
  const { maker, stars, recent } = workshopCollection(
    localModels,
    makerModels,
    loadWorkshop(historyId, options),
  )
  return {
    全部: [...localModels, ...maker],
    我的链接: maker.filter((item) => item.savedLink),
    收藏: stars,
    最近: recent,
  }
}

// Derive the outbound keyword from the public catalogue itself. No free-form
// input, bookmark name or private search is copied to a new tab.
export function pickWorkshop(sources, section, query) {
  const { makerOnly, query: terms } = splitWorkshopQuery(query)
  const pasted = readMakerPaste(query)
  const items = sources[section]
  const results = searchModels(makerOnly ? items.filter((item) => item.url) : items, { query: terms })
  const publicWord =
    section === '全部' && !results.some((item) => item.savedLink) && publicTerms.get(terms.toLowerCase())
  const tab = workshopTab({
    maker: pasted,
    query: publicWord || '',
    makerOnly: section === '全部' && makerOnly,
  })
  return { results, pasted, tab }
}

export function workshopItemTab(item) {
  if (publishedIds.has(item.id)) return workshopTab({ itemId: item.id })
  const maker = readMakerPaste(item.url)
  return workshopTab({ maker: maker?.id === item.id ? maker : null })
}

// An edited STL often has the same filename (and even the same dimensions)
// as an earlier draft. Carry the shortest unambiguous ID into the composer.
export function attachmentTag(item, models = []) {
  if (!item?.id) return ''
  const peers = models.filter((m) => m.name === item.name && m.id && m.id !== item.id)
  if (!peers.length) return ''
  let length = 8
  while (length < item.id.length && peers.some((m) => m.id.startsWith(item.id.slice(0, length)))) length++
  return '#' + item.id.slice(0, length)
}
