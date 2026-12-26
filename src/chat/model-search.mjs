import { searchText } from '../search-terms.mjs'

// Match the model library's search syntax, including size and short IDs.
// A dimension is a whole axis, never a substring of a longer measurement.
export function pickLibrary(models, query) {
  // Limit voice normalization to numeric measurements. Ordinary filenames
  // (including material names) must remain searchable as written.
  const spoken = /[零〇一二两三四五六七八九十百千点]\s*(?:毫米|mm|乘|[×*])/iu.test(query)
  const terms = (spoken ? searchText(query) : query)
    .normalize('NFKC')
    .toLowerCase()
    .replace(/(\d)\s*(?:mm|毫米)(?=\s|[x*×乘]|$)/g, '$1')
    .replace(/(\d)\s*(?:[x*×]|乘以?)\s*(?=\d)/g, '$1x')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (!terms.length) return models
  return models.filter(({ name = '', id = '', format, dimensions: size }) => {
    const dimensions = Array.isArray(size) ? size : []
    const title = name.normalize('NFKC').toLowerCase()
    return terms.every((word) => {
      if (word.startsWith('#')) return word.length > 1 && id.toLowerCase().startsWith(word.slice(1))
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
