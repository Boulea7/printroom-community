import { matchesModel, parseMakerLink } from './makerworld.mjs'

const normalize = (value) => value.normalize('NFKC').toLowerCase().replace(/\s+/g, '')

// A saved title is private to that member. Never mutate a shared listing or
// replace the published URL, profile, attribution, or category with user input.
export function workshopCollection(localModels, makerModels, library = {}) {
  const all = new Map([...makerModels, ...localModels].map((item) => [item.id, item]))
  const saved = new Set()
  for (const entry of library.links ?? []) {
    const link = parseMakerLink(entry?.url, entry?.title)
    if (!link || saved.has(link.id)) continue
    saved.add(link.id)
    const item = all.get(link.id)
    const custom = item && link.title !== 'MakerWorld #' + link.modelId && link.title !== item.title
    all.set(link.id, {
      ...(item || link),
      ...(custom && { originalTitle: item.title, title: link.title }),
      savedLink: true,
    })
  }
  const byId = (ids = []) => ids.map((id) => all.get(id)).filter(Boolean)
  return {
    all,
    maker: byId([...new Set([...saved, ...makerModels.map((m) => m.id)])]),
    stars: byId(library.favorites),
    recent: byId(library.recent),
  }
}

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

const profilePhrase =
  /(?:(?:并不|不|没|未|无)(?:附带?|带有?|含有?|提供|有)?|附带?|带有?|含有?|有)\s*(?:打印\s*)?配置(?:号|链接)?的?/g

// A missing profile here only means the listing links to the model page.
function profileSearch(query) {
  let included = false
  let missing = false
  const terms = query
    .replace(profilePhrase, (phrase) => {
      if (/^(?:并不|不|没|未|无)/.test(phrase)) missing = true
      else included = true
      return ' '
    })
    .trim()
  return { terms, included, missing }
}

// A private title stays local even when filters currently hide its card.
// The site buttons remain usable with an empty keyword.
export function makerKeyword(query, links = [], category = '') {
  if (category === '我的链接' || /(?:https?:\/\/|我的链接)/i.test(query)) return ''
  const { terms } = profileSearch(query)
  const words = terms
    .split(/[\s，,、]+/)
    .filter(Boolean)
    .map(normalize)
  const compact = normalize(terms)
  if (
    !compact ||
    links.some(({ title }) => {
      const alias = normalize(title || '')
      if (!alias) return false
      return compact.includes(alias) || alias.includes(compact) || words.some((w) => alias.includes(w))
    })
  )
    return ''
  return terms
}

export function searchModels(
  items,
  {
    query = '',
    category = '',
    region = '',
    withProfile = false,
    maxEdge = null,
    volume = null,
    material = '',
    order = 'relevance',
  } = {},
) {
  const keyword = query.trim()
  const pasted = readMakerPaste(keyword)
  if (!pasted && /https?:\/\//i.test(keyword)) return []
  const { terms, included, missing } = pasted ? { terms: keyword } : profileSearch(keyword)
  const profileOnly = withProfile || included
  const word = normalize(terms)
  const result = items.filter((item) => {
    if (missing && (!item.url || item.profileId)) return false
    if (profileOnly && !item.profileId) return false
    if (category && category !== item.category && !(category === '我的链接' && item.savedLink)) return false
    if (region && region !== item.region) return false
    if (material && normalize(item.material || '') !== normalize(material)) return false
    if (maxEdge != null && !(longest(item) <= maxEdge)) return false
    if (volume && !fitsVolume(item, volume)) return false
    if (pasted)
      return (
        pasted.id === item.id ||
        (!pasted.profileId && pasted.modelId === item.modelId && pasted.region === item.region)
      )
    if (!word || word === item.id || matchesModel(item, terms)) return true
    if (!item.savedLink) return false
    const title = item.originalTitle ? item.originalTitle + ' ' + item.title : item.title
    return matchesModel({ ...item, title, keywords: (item.keywords || '') + ' 我的链接' }, terms)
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
