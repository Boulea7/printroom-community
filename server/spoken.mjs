import { decimal } from '../src/search-terms.mjs'
import { localModels } from '../src/workshop/catalog.mjs'
import { makerModels } from '../src/workshop/makerworld.mjs'
import { searchModels } from '../src/workshop/search.mjs'

// Interpret an utterance on a copy. The original question remains in the thread and provider input.
function terminology(text) {
  return text
    .replace(/(?<=[零〇一二两三四五六七八九十百千点])\s+(?=[零〇一二两三四五六七八九十百千点])/g, '')
    .replace(/\bH\s*(?:三|3)\s*C\b/gi, 'H3C')
    .replace(/\bA\s*M\s*S\s*(?:三|3)\s*H\b/gi, 'AMS 3H')
    .replace(/(?:拓猪|拓筑|拓住|托竹)(?=\s*(?:H3C|打印机|AMS|耗材|Maker))/gi, '拓竹')
    .replace(/\bMaker\s*Wor(?:l)?d\b/gi, 'MakerWorld')
    .replace(/\b(?:P\s*L\s*A|P\s*E\s*T\s*G|T\s*P\s*U|A\s*B\s*S|A\s*S\s*A)(?![a-z])/gi, (name) =>
      name.replace(/\s/g, '').toUpperCase(),
    )
    .replace(
      /TPU\s*(七十五|九十五|75|95)\s*A\b/gi,
      (_, grade) => 'TPU ' + ({ 七十五: '75', 九十五: '95' }[grade] ?? grade) + 'A',
    )
    .replace(/((?:介绍|了解|看看)(?:一下|下)?\s*(?:拓竹\s*)?H3C)(?=\s*[?。!]*$)/i, '$1 机型')
    .replace(/料径/g, '线径')
    .replace(/喷口|喷咀/g, '喷嘴')
}

const numeral = /(百分之\s*)?([0-9零〇一二两三四五六七八九十百千]+(?:[点.][0-9〇零一二三四五六七八九]+)?)/g
const beforeNumber =
  /(?:层高|喷嘴(?:直径)?|线径|填充(?:率|密度)?|壁厚|孔径|直径|壁数|厚度?|长度?|宽度?|深度?|高度?|乘以?|[×*]|(?:不对|说错了|口误)\s*,?)\s*(?:调整为|改为|改成|改到|设为|调到|调成|换成|应该是|用|为|是|从|到)?\s*$/i
const afterNumber =
  /^\s*(?:毫米|mm\b|%|乘以?|[×*]|份|件|(?:到|至|或|还是)\s*[零〇一二两三四五六七八九十百千\d]|道墙|层墙|圈墙|度角|个(?:标签|盒子|收纳盒|脚垫|圆垫))/i

function quantities(input) {
  let clarify
  const text = input.replace(numeral, (all, percentage, raw, pos) => {
    if (!percentage && /^[\d.]+$/.test(raw)) return all
    const before = input.slice(0, pos)
    const after = input.slice(pos + all.length)
    // “零件”, “一样” and “一点” are ordinary words, not requested numeric settings.
    if (raw === '零' && after.startsWith('件')) return all
    if (raw === '一' && /^\p{Script=Han}/u.test(after) && !afterNumber.test(after)) return all
    // These are relative changes. The existing parameter engine needs the original wording.
    if (raw === '一' && /(?:再加|多打|再打|少打|减少)$/.test(before) && after.startsWith('份')) return all
    if (!percentage && !beforeNumber.test(before) && !afterNumber.test(after)) return all
    const value = decimal(raw)
    if (value === undefined) {
      clarify = '“' + raw.slice(0, 12) + '”有多种读法。请用数字写出确定的值和单位。'
      return all
    }
    return value + (percentage ? '%' : '')
  })
  return {
    text: text
      .replace(/(\d)\s*(?:mm|毫米)?\s*(?:乘以?|×|[x*])\s*(?=\d)/gi, '$1×')
      .replace(
        /(喷嘴(?:直径)?|层高|填充(?:率|密度)?|线径|壁厚|孔径|直径|长|宽|深|高)\s*(?:为|是)\s*(?=\d)/g,
        '$1 ',
      ),
    clarify,
  }
}

function corrections(text) {
  // “做一个盒子。打印十二份。” describes one design and twelve copies.
  if (/\d+\s*(?:份|件)/.test(text)) text = text.replace(/做(?:一|1)个/g, '做个')
  // Only a named pair establishes the intended order. Width alone keeps its existing meaning.
  if (/做|生成|创建|建模|设计|制作/.test(text) && /标签|挂牌|吊牌|盒/.test(text))
    text = text.replace(
      /(?<!内|周|边|孔|槽)长度?\s*(\d+(?:\.\d+)?)\s*(?:mm|毫米)?\s*[,、]?\s*宽度?\s*(\d+(?:\.\d+)?)/gi,
      '宽$1,深$2',
    )
  return text
    .replace(
      /(层高|喷嘴(?:直径)?|填充(?:率|密度)?)\s*从\s*\d+(?:\.\d+)?\s*(?:mm|毫米|%)?\s*(?:改成|改为|调到|换成)\s*(?=\d)/gi,
      '$1 ',
    )
    .replace(/(再加|多打|再打|少打|减少)\s*1\s*份/g, '$1一份')
    .replace(
      /(层高|壁厚|喷嘴(?:直径)?|孔径|直径|填充(?:率|密度)?|宽度?|深度?|高度?)\s*\d+(?:\.\d+)?\s*(?:mm|毫米|%)?\s*,?\s*(?:不对|说错了|口误)\s*,?\s*(?:改成|改为|应该是|我是说|是|换成)?\s*(\d+(?:\.\d+)?)/gi,
      '$1 $2',
    )
    .replace(
      /\d+\s*(份|件)\s*,?\s*(?:不对|说错了|口误)\s*,?\s*(?:改成|改为|应该是|我是说|是|换成)?\s*(\d+)\s*(?:份|件)/g,
      '$2$1',
    )
}

// Use the same boundaries for excluded and selected shades. Product words
// such as 紫外线、蓝牙、金属 and 空白 must never become a colour choice.
const color =
  /半透明?黑|品红|透明|黑(?!板)|(?<!空|明|留|告|蛋)白|灰(?!尘)|银(?!行)|红(?!外)|黄(?!铜)|蓝(?!牙)|绿|橙|青(?!铜)|紫(?!外)|粉(?!末|尘)|金(?!属|额|钱|刚)|棕|咖啡(?!杯|机|壶|豆)|褐|米色|彩虹/g
export function colorNames(text) {
  return [...new Set((text.match(color) || []).map((name) => (name === '半透明黑' ? '半透黑' : name)))]
}
const shade = '(?:' + color.source + ')色?(?!属|牙|外线)'
const colorValue = new RegExp('^' + shade + '$')
const shades = '(' + shade + '(?:\\s*(?:、|和|与|或)\\s*' + shade + ')*)'
const negative = new RegExp(
  '(?:不要(?:用)?|取消|去掉|不选|不使用|不用|别用|不是|不需要|排除|除了?)\\s*' + shades + '(?:以外|之外)?',
  'g',
)
const rejected = new RegExp(shades + '\\s*(?:都)?(?:不要|不用|不选|不对)(?=$|[,。!;了]|换|改)', 'g')
const replaced = new RegExp(
  '(' + shade + ')\\s*(?:,\\s*不对\\s*,?\\s*)?(?=(?:改成|换成|改用|换为|换)\\s*' + shade + ')',
  'g',
)

function colors(input) {
  const exclude = new Set()
  function drop(_, names) {
    for (const name of colorNames(names)) exclude.add(name)
    return ' '
  }
  const text = input.replace(negative, drop).replace(rejected, drop).replace(replaced, drop)
  return { text, exclude: [...exclude] }
}

function nozzleIssue(text, printer) {
  const match = text.match(
    /喷嘴(?:直径)?\s*(?:改为|改成|改到|设为|换成)?\s*(1\.75|2\.85)(?!\d)|(1\.75|2\.85)\s*(?:mm|毫米)?\s*(?:的)?喷嘴/i,
  )
  if (!match) return
  const value = match[1] || match[2]
  const notes = printer?.slotDiameters?.includes(Number(value)) ? '是本机的耗材线径' : '通常指耗材线径'
  const options = printer?.nozzles?.length ? '本机可选喷嘴为 ' + printer.nozzles.join(' / ') + ' mm。' : ''
  const path = value === '2.85' && printer?.support === 'h3c' ? printer.guidance : ''
  return (
    value + ' mm ' + notes + '，不是喷嘴口径。' + options + (path || '') + '请确认线径和喷嘴口径后再设置。'
  )
}

function conflict(text) {
  if (
    /(?:先别|别|暂不|不要|取消|不用|停止|不需要)\s*(?:再|帮我|给我)?(?:做|创建|生成|建模|制作|设计)/.test(
      text,
    )
  )
    return '不会生成或修改模型。需要继续时，请重新说明想做的模型和尺寸。'
  if (
    /(?:层高|填充(?:率|密度)?|喷嘴(?:直径)?|壁厚|直径|孔径)\s*(?:改到|设为|调到|改成|改为)?\s*[-−负]/.test(
      text,
    )
  )
    return '打印参数不能为负数。请核对单位和目标值。'
  if (
    /(?:层高|填充|喷嘴|壁厚|直径|孔径)\s*\d+(?:\.\d+)?\s*(?:mm|毫米|%)?\s*(?:至|到|或者|或|还是|–|~|—|-)\s*[\d零〇一二两三四五六七八九十百]/i.test(
      text,
    )
  )
    return '同一参数出现了多个数值，请为这次打印选定一个目标值。'
  if (
    /[-−负]\s*\d+\s*(?:份|件|道墙|层墙|圈墙)/.test(text) ||
    /(?:\d[.~-]|[0-9]\s*(?:至|到|或者|或|–|~|—|-)\s*)\d+\s*(?:份|件|道墙|层墙|圈墙)/.test(text) ||
    /(?:再加|多打|再打|少打|减少)\s*\d+\s*(?:份|件)/.test(text) ||
    new Set([...text.matchAll(/(\d+)\s*(?:份|件)/g)].map((m) => m[1])).size > 1
  )
    return '请用整数说明最终要打印几份、几道墙。'
  if (/(?:宽|深|高|厚|孔径|直径|填充)(?:一点|一些)/.test(text))
    return '请给出目标尺寸或填充率。仅凭“一点”无法确定要改多少。'
  const targets = new Map()
  const creating = /做|生成|创建|建模|设计|制作/.test(text) && /标签|挂牌|吊牌|盒|圆垫|脚垫/.test(text)
  const issue = '读到了相互冲突的尺寸，请只给一组目标值，用毫米注明各方向尺寸。'
  if (creating) {
    if (/(?:内?[长宽深高]度?|[孔槽]径|壁厚)\s*(?:为|是)?\s*[-−负]|(?:内[长宽深高]|长度?)\s*\d/.test(text))
      return '请用毫米说明目标外尺寸，按宽、深、高的顺序写出一组正数。'
    if (
      /\d\s*(?:至|到|或者|或|还是|–|~|—|-)\s*[\d零〇一二两三四五六七八九十百]|(?:^|[^\d])-\d|×\s*(?!\s*\d)|(?:乘以?)\s*(?:几|多少|[?,。]|$)/.test(
        text,
      )
    )
      return issue
    const groups = [...text.matchAll(/\d+(?:\.\d+)?(?:×\d+(?:\.\d+)?)+/g)]
    if (groups.length > 1) return issue
    const axes = /圆垫|脚垫/.test(text) ? ['直径', '高'] : ['宽', '深', '高']
    const dims = groups[0]?.[0].split('×').map(Number) || []
    if (dims.length > axes.length || dims.includes(0)) return issue
    dims.forEach((n, i) => targets.set(axes[i], n))
  }
  for (const m of text.matchAll(
    /(喷嘴(?:直径)?|层高|填充(?:率|密度)?|壁厚|孔径|直径|(?<!内|腔|底|层|壁|孔|线|支撑)[宽深高厚]度?)\s*(?:改到|设为|调到|改成|改为)?\s*(\d+(?:\.\d+)?)/g,
  )) {
    const name = m[1]
      .replace(/^(高|宽|深|厚)度?$/, '$1')
      .replace(/^厚$/, '高')
      .replace(/^填充.+$/, '填充')
    if (!creating && !/^(?:喷嘴|层高|填充)/.test(name)) continue
    if (targets.has(name) && targets.get(name) !== +m[2]) {
      return creating ? issue : name + '有多个值，请只指定一个，或明确说“不对，改成…”再给出目标值。'
    }
    targets.set(name, +m[2])
  }
}

export function readSpoken(message, printer) {
  // A quoted example is not a command. Keep standalone quoted measurements in the request.
  const commands = message.replace(/https?:\/\/[^\s，。！？]+|「[^」]*」|“[^”]*”|"[^"]*"/gi, (literal) => {
    const value = literal.slice(1, -1)
    if (colorValue.test(value) || subjects.has(value)) return value
    return /^[\d０-９.零〇一二三四五六七八九十百两点乘以×x*毫米m%份件\s]+$/i.test(value) ? value : ' '
  })
  const parsed = quantities(terminology(commands.normalize('NFKC')))
  const fixed = corrections(parsed.text)
  const { text, exclude } = colors(fixed)
  const opposite = colorNames(text).some((name) => exclude.includes(name))
  const clarify =
    parsed.clarify ||
    nozzleIssue(text, printer) ||
    conflict(fixed) ||
    (opposite ? '同一个颜色既被选中又被排除。请只说这次想用的颜色。' : undefined)
  const browse = /找|搜|查一下|查下|挑|选个|推荐|浏览|看看|有没有|哪些|下载|导入/.test(text)
  return { text, exclude, clarify, workshop: browse && !clarify ? workshopGuide(text) : undefined }
}

// Only catalog titles and IDs may enter a link. No private query, filename or user URL is forwarded.
const subjects = new Set()
for (const { title, keywords, modelId } of [...localModels, ...makerModels]) {
  subjects.add(title)
  if (modelId) subjects.add(modelId)
  for (const word of (keywords || '').split(/\s+/)) {
    if (word.length >= 2 && !/^(?:模型|打印|材料|拓竹官方|H3C|MakerWorld)$/i.test(word)) subjects.add(word)
  }
  // “斜倚手机架” also matches “手机架”. Keep complete phrases ahead of short suffixes.
  for (const n of [2, 3, 4]) {
    const end = title.slice(-n)
    if (/^\p{Script=Han}+$/u.test(end)) subjects.add(end)
  }
}
const topics = [...subjects].sort((a, b) => b.length - a.length).concat('H3C')
function link(item) {
  const section = item.region ? 'makerworld' : 'local'
  return '[' + item.title + '](#workshop?source=' + section + '&id=' + item.id + ')'
}

export function workshopGuide(text) {
  if (!/MakerWorld|创意工坊/i.test(text)) return
  // Mentioning the origin of an existing file is not a request to browse.
  if (
    !/找|搜|挑选|查找/.test(text) &&
    /(?:下载|导入|选中|上传)(?:过|了|的|好)|这个模型|我的模型|层高|支撑|填充|缩放|旋转|减面|排队/.test(text)
  )
    return
  const topic = text.replace(/MakerWorld|创意工坊/gi, ' ').toLowerCase()
  const query = topics.find((word) => topic.includes(word.toLowerCase()))
  const help = '打开[创意工坊](#workshop)，在 MakerWorld 中搜索或粘贴模型链接。核实原作许可后再导入文件。'
  if (!query) return help
  const region = /中国站|国内站|国区|国服/.test(text) ? 'cn' : /国际站|海外站/.test(text) ? 'global' : ''
  const local = /(?:只要|仅限|只搜)\s*MakerWorld/i.test(text) ? [] : searchModels(localModels, { query })
  const maker = /(?:不要|不用|排除)\s*MakerWorld|(?:只要|只搜|仅限)\s*站内/i.test(text)
    ? []
    : searchModels(makerModels, { query, region })
  if (!local.length && !maker.length) return help
  return [
    local.length && '站内可以直接预览和选用 ' + link(local[0]) + '。',
    maker.length &&
      'MakerWorld 精选有 ' + maker.slice(0, 2).map(link).join('、') + '。请在原站核对许可，下载后再导入。',
    '想继续找，可以在[创意工坊](#workshop)里搜索。',
  ]
    .filter(Boolean)
    .join('\n\n')
}
