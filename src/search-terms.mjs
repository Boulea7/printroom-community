// Never guess whether "二三份" means two, three or twenty-three.
export function decimal(raw) {
  const digits = raw.replace(/[零〇一二两三四五六七八九点]/g, (token) =>
    token === '点' ? '.' : token === '两' ? 2 : token === '〇' ? 0 : '零一二三四五六七八九'.indexOf(token),
  )
  const [whole, fraction] = digits.split('.')
  if (/^\d+$/.test(whole)) {
    if (whole.length > 1 && !/^\d/.test(raw)) return
    return digits
  }
  const parts = whole.match(/^(?:([1-9])千)?(?:0?([1-9])百)?(?:0?([1-9]?)十)?(?:0?([1-9]))?$/)
  if (!parts || /(?:千|百)[1-9]$/.test(whole)) return
  const [, thousands = 0, hundreds = 0, tens = 0, units = 0] = parts
  const value = thousands * 1000 + hundreds * 100 + (tens === '' ? 1 : tens) * 10 + Number(units)
  return String(value) + (fraction ? '.' + fraction : '')
}

// A hardness has an explicit suffix. Do not make this shortcut available to
// counts such as “二三份”, where the same two digits remain ambiguous.
export function normalizeHardness(text) {
  return text
    .replace(/(?<![\d.])([1-9])\s+(\d)\s*([ad])\b/gi, '$1$2$3')
    .replace(
      /(?<![\d.零〇一二三四五六七八九十百])([一二三四五六七八九])(?:十([一二三四五六七八九])?|([零〇一二三四五六七八九]))\s*([ad])\b/gi,
      (_, tens, ones, digit, unit) => decimal(tens) + decimal(ones ?? digit ?? '零') + unit,
    )
}

// Search only. Leave ordinary phrases like “零件” and “第一次提交” intact.
// Keep URLs byte-for-byte for the workshop's strict link parser.
export function searchText(query) {
  if (/https?:\/\//i.test(query)) return query
  return normalizeHardness(
    query
      .normalize('NFKC')
      .toLowerCase()
      .trim()
      .replace(/(?<=[零〇一二两三四五六七八九十百千点])\s+(?=[零〇一二两三四五六七八九十百千点])/g, ''),
  )
    .replace(/[h哈]\s*[3三]\s*c/g, 'h3c')
    .replace(/a\s*m\s*s\s*[3三]\s*h/g, 'ams3h')
    .replace(/p\s*l\s*a|p\s*e\s*t\s*g|t\s*p\s*u|a\s*b\s*s|a\s*s\s*a/g, (s) => s.replace(/\s/g, ''))
    .replace(/(非|排除|不含|不要|除了|non-?)\s+(?=pla|petg|tpu|abs|asa)/g, '$1')
    .replace(/maker\s*worl?d\b/g, 'makerworld')
    .replace(/(?:拓猪|拓筑|拓住|托竹)(?=\s*(?:h3c|打印机|ams|耗材|makerworld))/g, '拓竹')
    .replace(
      /[0-9零〇一二两三四五六七八九十百千]+(?:[点點.][0-9〇零一二三四五六七八九]+)?/g,
      (raw, pos, text) => {
        if (/^[\d.]+$/.test(raw)) return raw
        const before = text.slice(0, pos)
        const after = text.slice(pos + raw.length)
        if (raw === '零' && after.startsWith('件')) return raw
        if (
          !/[点點.]/.test(raw) &&
          !/(?:乘以?|[×*]|\d\s*x|[haxp]|线径|喷嘴|层高|直径)\s*$/.test(before) &&
          !/^\s*(?:毫米|mm|号[头位槽]|乘以?|[×*]|x(?=\s*\d)|[ad]\b)/.test(after)
        )
          return raw
        return decimal(raw.replace('點', '点')) ?? raw
      },
    )
    .replace(/\btpu\s*(75|95)\s*a\b/g, 'tpu$1a')
    .replace(/(\d)\s*毫米/g, '$1mm')
    .replace(/喷口|喷咀/g, '喷嘴')
    .replace(/料径/g, '线径')
    .replace(/虚打/g, '空打')
    .replace(/(\d)\s*号(?:位|槽|头)/g, '$1号')
}

// A comma starts a new request, but "不要 TPU、PETG 和 PLA+" excludes all three.
const series =
  /(?:pla(?:\s*\+|[\s-]*(?:cf|basic|palette|matte|glow|silk\+?|tough\+?|wood|translucent))?|petg(?:[\s-]*(?:cf|hf|translucent))?|tpu(?:[\s-]*(?:\d{2,3}\s*[ad](?:\s*hf)?|for\s*ams))?|abs|asa|pc|pa(?:6[\s-]*(?:cf|gf))?)(?![a-z0-9])/
const conjunction = /\s*(?:、|和|以及|及|与|或|\/|\band\b)\s*/i
const exclusion = new RegExp(
  String.raw`(?:非|不含|排除|不要|不用|不使用|不包括|不是|(?<![区分])别|除了?|非属|non[- ]?)(?:\s*(?:使用|用|选))?\s*(${series.source}(?:${conjunction.source}${series.source})*)(?:\s*(?:以外|之外))?(?:\s*的)?`,
  'gi',
)
const seriesKey = (value) => value.replace(/[\s‐‑–—-]/g, '')
const familyTerm = /^(?:tpu|pla|petg|abs|asa|pc|pa)$/
const seriesInQuery = new RegExp('(?<![a-z0-9])' + series.source, 'g')
const specificSeries = new RegExp('^' + series.source + '$')
export function replaceStockExclusions(text, replace) {
  return text
    .replace(/(pla|petg|tpu)\s*[‐‑–—]/gi, '$1-')
    .replace(exclusion, (_, list) => replace(list.split(conjunction).map(seriesKey)))
}

function stockExclusions(text) {
  return replaceStockExclusions(text, (names) => ' -' + names.join(' -') + ' ')
    .replace(/色\s*的/g, '色 ')
    .replace(/[。!?;]+$/g, '')
    .replace(/pla\s*\+(?=\s|$|[\u4e00-\u9fff])/g, 'pla+ ')
    .replace(seriesInQuery, seriesKey)
}

// Diameter in a warning is not evidence that a spool matches that diameter.
export function materialTerms(query) {
  return stockExclusions(searchText(query))
    .replace(/(?<![.\d#])(?:线径\s*(?:是|为|:)?\s*)?((?:1\.75|2\.85)0*)(?!\d)\s*(?:mm)?/g, ' $1 ')
    .replace(/([a-z\d])(?=[\u4e00-\u9fff])|([\u4e00-\u9fff])(?=[a-z\d])/g, '$& ')
    .split(/[，,、\s]+/)
    .filter(Boolean)
}
export function materialMatch(item, haystack, terms, matchExtra) {
  const material = item.material.normalize('NFKC').toLowerCase().replace(/\s/g, '')
  const isFamily = (term) => (item.family ? item.family.toLowerCase() === term : material.startsWith(term))
  return terms.every((term) => {
    if (term.startsWith('-') && specificSeries.test(term.slice(1))) {
      const name = term.slice(1)
      if (familyTerm.test(name)) return !isFamily(name)
      return !seriesKey(material).includes(seriesKey(name))
    }
    if (familyTerm.test(term)) return isFamily(term)
    if (/^(?:tpu)?\d{2,3}[ad]$/.test(term)) {
      const grade = material.match(/(?:^|[^0-9])([0-9]{2,3}[ad])(?:hf|$|[^a-z])/)
      return grade?.[1] === term.replace(/^tpu/, '') && (!term.startsWith('tpu') || material.includes('tpu'))
    }
    if (/^(?:1\.75|2\.85)0*$/.test(term)) return Number(term) === item.diameter
    if (specificSeries.test(term)) return seriesKey(material).includes(seriesKey(term))
    // Identifiers and package labels must not override a structured match.
    return haystack.includes(term) || Boolean(matchExtra?.(term))
  })
}

export function filterReferences(filaments, query = '') {
  const terms = materialTerms(query)
  if (!terms.length) return filaments
  return filaments.filter((f) => {
    const index = [
      f.id,
      f.brand || '通用',
      f.material,
      f.family,
      f.tier,
      f.use,
      f.advice,
      f.keywords,
      f.compatibility,
      f.risk,
      f.diameter,
    ]
      .join(' ')
      .normalize('NFKC')
      .toLowerCase()
      .replace(/\s/g, '')
    return materialMatch(f, index, terms)
  })
}
