import { matchesModel, parseMakerLink } from './makerworld.mjs'

const normalize = (value) => value.normalize('NFKC').toLowerCase().replace(/\s+/g, '')

// Accept a share caption around a single full link. Never follow a short URL,
// combine links, or reinterpret a path rejected by parseMakerLink.
export function readMakerPaste(input) {
  if (typeof input !== 'string' || input.length > 2048 || /[\p{Bidi_Control}]/u.test(input)) return null
  const urls = input.match(/https?:\/\//gi)
  if (urls?.length !== 1) return null
  const match = /(?:^|[\s：:（(【「“<])((?:https?):\/\/[^\s，。！？、；）)】」”>]+)/iu.exec(input)
  return match ? parseMakerLink(match[1]) : null
}

// Fragment links may select catalog entries, but never upload, bookmark,
// initiate network requests, or attach a file. Ignore unknown parameters.
export function workshopRoute(hash) {
  const initial = { section: 'all', query: '', id: '' }
  if (!hash?.startsWith('#workshop?') || hash.length > 8192) return initial
  const params = new URLSearchParams(hash.slice('#workshop?'.length))
  const source = params.get('source')
  const id = params.get('id') || ''
  const query = params.get('q') || ''
  const validId = /^[a-zA-Z0-9_-]{1,96}$/.test(id) && params.getAll('id').length === 1
  return {
    section: source === 'makerworld' ? 'maker' : ['local', 'open'].includes(source) ? source : 'all',
    query:
      query.length <= 2048 && params.getAll('q').length === 1 && !/[\p{Cc}\p{Bidi_Control}]/u.test(query)
        ? query.trim()
        : '',
    id: validId ? id : '',
  }
}

function hasDimensions(values) {
  return Array.isArray(values) && values.length === 3 && values.every((d) => Number.isFinite(d) && d > 0)
}

export function fitsVolume(item, volume) {
  return (
    hasDimensions(item.dimensions) &&
    hasDimensions(volume) &&
    item.dimensions.every((d, axis) => d <= volume[axis])
  )
}

function longest(item) {
  return hasDimensions(item.dimensions) ? Math.max(...item.dimensions) : Infinity
}

function rank(item, word) {
  const title = normalize(item.title)
  if (word === title || word === item.id || word === item.modelId || word === item.profileId) return 4
  if (title.startsWith(word)) return 3
  if (title.includes(word)) return 2
  if (normalize(item.category || '') === word || normalize(item.keywords || '').includes(word)) return 1
  return 0
}

export function searchModels(
  items,
  {
    query = '',
    category = '',
    region = '',
    maxEdge = null,
    volume = null,
    material = '',
    order = 'relevance',
  } = {},
) {
  const keyword = query.trim()
  const pasted = readMakerPaste(keyword)
  if (!pasted && /https?:\/\//i.test(keyword)) return []
  const word = normalize(keyword)
  const result = items.filter((item) => {
    if (category && category !== item.category) return false
    if (region && region !== item.region) return false
    if (material && normalize(item.material || '') !== normalize(material)) return false
    if (maxEdge != null && !(longest(item) <= maxEdge)) return false
    if (volume && !fitsVolume(item, volume)) return false
    if (pasted)
      return (
        pasted.id === item.id ||
        (!pasted.profileId && pasted.modelId === item.modelId && pasted.region === item.region)
      )
    return !word || word === item.id || matchesModel(item, keyword)
  })
  if (order === 'smallest') result.sort((a, b) => longest(a) - longest(b))
  else if (word && !pasted) result.sort((a, b) => rank(b, word) - rank(a, word))
  return result
}

// Use title terms for suggestions. Category alone is too broad to promise a
// local equivalent (e.g. a hanging hook and a flower pot are both household).
export function relatedModels(item, candidates, limit = 3) {
  const words = (item.title.match(/[\p{Script=Han}]{2,}|[a-z]{3,}/giu) ?? []).flatMap((part) =>
    /[a-z]/i.test(part) ? [part] : Array.from({ length: part.length - 1 }, (_, i) => part.slice(i, i + 2)),
  )
  return candidates
    .filter((m) => m.id !== item.id)
    .map((m) => {
      const terms = normalize(m.title + ' ' + (m.keywords || ''))
      const score = words.reduce((n, word) => n + Number(terms.includes(normalize(word))), 0)
      return { m, score: score * 2 + Number(!item.url && m.category === item.category) }
    })
    .filter(({ score }) => score)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ m }) => m)
}

// Keep only a published catalog selection across an OAuth redirect. Never
// persist free text, member bookmarks, external URLs or a conversation key.
export async function publishedSelection(hash) {
  const { section, id } = workshopRoute(hash)
  if (id) {
    const list = id.startsWith('mw-')
      ? (await import('./makerworld.mjs')).makerModels
      : (await import('./catalog.mjs')).localModels
    if (list.some((item) => item.id === id)) return 'id=' + id
  }
  if (section === 'maker') return 'source=makerworld'
  return ['local', 'open'].includes(section) ? 'source=' + section : ''
}
