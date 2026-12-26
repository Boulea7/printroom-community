import { searchText } from '../search-terms.mjs'

// Normalize only complete measurement terms. The same punctuation or Chinese
// digits inside a filename (or in a material name) must remain searchable.
const spokenDigits = '零〇一二两三四五六七八九十百千点點'
const axis = String.raw`[\d${spokenDigits}.]+(?: [${spokenDigits}]+)*`
const unit = String.raw`(?: ?(?:mm|毫米))`
const dimensionTerm = new RegExp(
  String.raw`(?<!\S)(?:(#[\w-]{8}) ?· ?)?(${axis}${unit}?(?: ?(?:[x*×]|✖\uFE0F?|乘以?) ?${axis}${unit}?){1,2})(?!\S)`,
  'gu',
)
const single = new RegExp(String.raw`(?<!\S)${axis}${unit}(?!\S)`, 'gu')

function measurements(query) {
  return query
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(dimensionTerm, (_, id, dimensions) => {
      const values = searchText(dimensions.replace(/x|✖\uFE0F?/gu, '×'))
        .replace(/ ?mm/g, '')
        .replace(/ ?(?:[×*]|乘以?) ?/g, 'x')
      return id ? id + ' ' + values : values
    })
    .replace(single, (value) => searchText(value).replace(/ ?mm$/, ''))
}

// Match the model library's search syntax, including size and short IDs.
// A dimension is a whole axis, never a substring of a longer measurement.
export function pickLibrary(models, query) {
  const terms = measurements(query).trim().split(/\s+/).filter(Boolean)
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
