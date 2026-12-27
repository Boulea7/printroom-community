import { nozzleIssue, nozzleInquiry, nozzleAnswer } from './hotends.mjs'
import { filaments } from '../src/filaments.mjs'
import { decimal, normalizeHardness } from '../src/search-terms.mjs'
import { localModels } from '../src/workshop/catalog.mjs'
import { makerModels } from '../src/workshop/makerworld.mjs'
import { searchModels } from '../src/workshop/search.mjs'

// Interpret an utterance on a copy. The original question remains in the thread and provider input.
function terminology(text) {
  return normalizeHardness(
    text.replace(/(?<=[零〇一二两三四五六七八九十百千点])\s+(?=[零〇一二两三四五六七八九十百千点])/g, ''),
  )
    .replace(/\bH\s*(?:三|3)\s*C\b/gi, 'H3C')
    .replace(/\bA\s*M\s*S\s*(?:三|3)\s*H\b/gi, 'AMS 3H')
    .replace(/(?:拓猪|拓筑|拓住|托竹)(?=\s*(?:H3C|打印机|AMS|耗材|Maker))/gi, '拓竹')
    .replace(/\bMaker\s*Wor(?:l)?d\b/gi, 'MakerWorld')
    .replace(/\b(?:P\s*L\s*A|P\s*E\s*T\s*G|T\s*P\s*U|A\s*B\s*S|A\s*S\s*A)(?![a-z])/gi, (name) =>
      name.replace(/\s/g, '').toUpperCase(),
    )
    .replace(/TPU\s*(\d{2,3})\s*([AD])\b/gi, (_, n, scale) => 'TPU ' + n + scale.toUpperCase())
    .replace(/((?:介绍|了解|看看)(?:一下|下)?\s*(?:拓竹\s*)?H3C)(?=\s*[?。!]*$)/i, '$1 机型')
    .replace(/(?:耗材|线材|料丝)(?:的)?直径|料径/g, '线径')
    .replace(/喷口|喷咀/g, '喷嘴')
}

const numeral = /(百分之\s*)?([0-9零〇一二两三四五六七八九十百千]+(?:[点.][0-9〇零一二三四五六七八九]+)?)/g
const numberCue =
  /(?:不对|说错了|口误)[\s,。;!、.]*(?:(?:改成|改为|改到|换成|应该是|我是说|我说的是|是|用)\s*)?/
const correcting = new RegExp(numberCue.source + '$')
const beforeNumber =
  /(?:层高|喷嘴(?:直径)?|线径|填充(?:率|密度)?|壁厚|孔径|直径|壁数|厚度?|长度?|宽度?|深度?|高度?|乘以?|[×*])\s*(?:再|也)?(?:不要|调整为|改为|改成|改到|改|设为|调到|调成|换成|应该是|用|为|是|从|到)?\s*$/i
const afterNumber =
  /^\s*(?:毫米|mm\b|%|乘以?|[×*]|份|件|(?:到|至|或|还是)\s*[零〇一二两三四五六七八九十百千\d]|道墙|层墙|圈墙|度角|个(?:标签|盒子|收纳盒|脚垫|圆垫))/i

// Recognize a read-only single-roll check before dispatching requests to a provider.
// Keep these quantities separate from model dimensions, copy counts and print settings.
export function rollQuestion(text) {
  const weighed = /(?:\d|[零〇一二两三四五六七八九十百千半])\s*(?:kg\b|g\b|公斤|千克|克)/i.test(text)
  const inventory = /库存|余量|现货|已验收|剩余|料卷|耗材|在库/.test(text)
  const roll = /(?:单|一整|一|1|每|这|哪)卷/.test(text)
  // “一盘” can equally mean a build plate, e.g. "这一盘还要多少时间".
  const spool = /(?:单|一|1|每|这|哪)[盘轴]/.test(text) && (weighed || /余量|料盘|线轴|几克/.test(text))
  const sufficiency = /够|至少|能否满足|能满足|还差|能覆盖|以上/.test(text)
  if (!roll && !spool && !(inventory && sufficiency && weighed)) return
  if (!weighed && /几件|几份|多少(?:件|个|份|小时|分钟|时间)|价格|多少钱|几小时|多久|切片|排队/.test(text))
    return
  if (!weighed && !sufficiency && !/多少|剩|几克|最多|余量|多重|查|哪些|能打/.test(text)) return
  const clarify = '请给出一个确定的单卷用量，例如 350 克，包含支撑和损耗。可用克或公斤，最小精度为 0.01 克。'
  const number =
    /(?<![.\d零〇一二两三四五六七八九十百千点])([0-9零〇一二两三四五六七八九十百千]+?(?:[.点][\d〇零一二三四五六七八九]+)?|半)\s*(kg\b|g\b|公斤|千克|克)/gi
  const normalized = text.replace(/\b(\d{1,3}),(\d{3})(?=\s*(?:kg\b|g\b|公斤|千克|克))/gi, '$1$2')
  const values = [...normalized.matchAll(number)]
  if (!values.length)
    return !sufficiency && /多少|最多|余量|几克|多重|剩/.test(text) && !/\d\s*(?:斤|磅|毫克|盎司)/.test(text)
      ? {}
      : { clarify }
  const last = values.at(-1)
  const prefix = normalized.slice(0, last.index)
  const tail = normalized.slice(last.index + last[0].length)
  if (values.length > 1 && !correcting.test(prefix)) return { clarify }
  // Do not turn a split numeral such as "9 8 4 克" into a four-gram request.
  if (/\d\s+$/.test(prefix) || /(?:或|到|至|~|–|—|-)\s*\d+\s*$/.test(tail)) return { clarify }
  if (
    /(?:负|[−\-~–—至到或]|还是|或者|[0-9][,，])\s*$/.test(prefix) ||
    numberCue.test(tail) ||
    /^\s*(?:至|到|或|还是|[~–—-])\s*[\d一二两三四五六七八九十百千]/.test(tail)
  )
    return { clarify }
  const [, raw, unit] = last
  const weight = raw === '半' ? '0.5' : decimal(raw)
  const kg = /^(?:kg|千克|公斤)$/i.test(unit)
  if (!weight || (weight.split('.')[1]?.length ?? 0) > (kg ? 5 : 2)) return { clarify }
  const hundredths = Math.round(Number(weight) * (kg ? 100000 : 100))
  if (!Number.isSafeInteger(hundredths) || hundredths <= 0 || hundredths > 9999999999) return { clarify }
  return { grams: hundredths / 100 }
}

function quantities(input) {
  // Dictation may transcribe 乘 as 成. Require a complete three-axis model size.
  if (/盒|标签|挂牌|吊牌/.test(input))
    input = input.replace(
      /([\d零〇一二两三四五六七八九十百千点.]+)\s*成\s*([\d零〇一二两三四五六七八九十百千点.]+)\s*成\s*(?=[\d零〇一二两三四五六七八九十百千])/g,
      '$1×$2×',
    )
  let clarify
  const text = input.replace(numeral, (all, percentage, raw, pos) => {
    if (!percentage && /^[\d.]+$/.test(raw)) return all
    const before = input.slice(0, pos)
    const after = input.slice(pos + all.length)
    // “零件”, “一样” and “一点” are ordinary words, not requested numeric settings.
    if (raw === '零' && after.startsWith('件')) return all
    const repair =
      correcting.test(before) || /不要[^,。;!]{1,15}[\s,。;!]+(?:用|要|改成|换成)\s*$/.test(before)
    const count =
      /^\s*个/.test(after) &&
      (repair ||
        /(?:打印?|做|再加|减少|改成|改为|改到|设为|数量|份数|一?共|或|还是|到|至)\s*(?:[-−负]\s*)?$/.test(
          before,
        ))
    if (!count && raw === '一' && /^\p{Script=Han}/u.test(after) && !afterNumber.test(after)) return all
    // These are relative changes. The existing parameter engine needs the original wording.
    if (raw === '一' && /(?:再加|多打|再打|少打|减少)$/.test(before) && after.startsWith('份')) return all
    if (!percentage && !count && !beforeNumber.test(before) && !afterNumber.test(after) && !repair) return all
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
        /(喷嘴(?:直径)?|层高|填充(?:率|密度)?|壁数|线径|壁厚|孔径|直径|长|宽|深|高)\s*(?:选用|使用|用|选|为|是|调整为|设置为|换成|调成)\s*(?=\d)/g,
        '$1 ',
      ),
    clarify,
  }
}

// Keep the supported solids and axis order in sync with parseShape.
export function requestedShape(text) {
  if (!/(?:做|生成|创建|新建|建模|制作|画|设计|create|make)/i.test(text)) return
  if (tagName.test(text)) return 'tag'
  if (boxName.test(text)) return 'box'
  if (padName.test(text)) return 'pad'
}

const tagName = /标签|挂牌|标牌|吊牌|\btag\b/i
const boxName = /收纳盒|盒子|开口盒|\bbox\b/i
const padName = /脚垫|圆垫|防滑垫|\bpad\b/i

const namedMeasurement =
  /(?:×|[宽深高厚]度?|直径|孔径|线径|喷嘴|口径)(?:改成|改到|改为|调到|设为|为|是|用|:)?$/

// Normalize "90 毫米宽 50 毫米深" before applying spoken corrections. In
// "宽90毫米深50毫米", the same 深 belongs to the following measurement.
function boxAxes(text) {
  let lastEnd = 0
  return text
    .replace(
      /(\d+(?:\.\d+)?)\s*(?:毫米|mm)\s*([宽深高])(?=$|[\s,。;!、.\d]|的|收纳盒|盒子|开口盒|壁厚|层高)/gi,
      (match, n, axis, offset) => {
        const before = text.slice(lastEnd, offset).replace(/\s+/g, '')
        if (namedMeasurement.test(before)) return match
        lastEnd = offset + match.length
        return axis + n + '毫米'
      },
    )
    .replace(
      /((?<!层)[宽深高]\s*\d+(?:\.\d+)?\s*(?:mm|毫米))\s*的?\s*(开口收纳盒|收纳盒|盒子|开口盒)(?=[\s,。;!、.]*(?:不对|说错了|口误))/gi,
      '$2$1',
    )
}

// A measurement next to the object can describe any of its three axes.
// Do not interpret the last member of a tuple or a print setting as a size.
export function boxSizeQuestion(text) {
  if (!boxName.test(text)) return
  const compact = text.replace(/\s+/g, '')
  for (const m of compact.matchAll(/(\d+(?:\.\d+)?)(?:mm|毫米)/gi)) {
    const before = compact.slice(0, m.index)
    const after = compact.slice(m.index + m[0].length)
    if (namedMeasurement.test(before) || /^的?(?:喷嘴|线径|层高|壁厚|孔径|口径)/.test(after)) continue
    const leading = /^[\p{L}+-]{0,14}(?:收纳盒|盒子|开口盒|box\b)/iu.test(after)
    const trailing =
      /(?:收纳盒|盒子|开口盒|\bbox)[,、]?(?:的?外?尺寸)?(?:改成|改为|改到|设为|是|为|用|:)?$/i.test(before) &&
      /^(?:$|[,。;!、?]|壁厚|层高|喷嘴|填充)/.test(after)
    if (leading || trailing)
      return {
        mm: Number(m[1]),
        question: m[1] + ' mm 指收纳盒的宽、深还是高？请注明方向，或按宽 × 深 × 高给出外尺寸（毫米）。',
      }
  }
}

// The open-box template uses one gauge for its walls and floor. A separate
// bottom measurement must never be mistaken for the outside height.
function boxGauge(input) {
  const floor = /底(?:部|板|面)?厚度?/
  let text = input
    .replace(
      /(?:壁厚度?\s*(?:和|与|、)\s*底(?:部|板|面)?厚度?|底(?:部|板|面)?厚度?\s*(?:和|与|、)\s*壁厚度?)\s*(?:都|均|同)?\s*(?:是|为)?\s*(?=\d)/g,
      '壁厚',
    )
    .replace(
      /壁厚度?\s*\d+(?:\.\d+)?\s*(?:毫米|mm)?\s*,?\s*(?:改成|改为|调到|换成)\s*(?=\d+(?:\.\d+)?\s*(?:毫米|mm))/gi,
      '壁厚',
    )
    .replace(/壁厚度?\s*(?:改成|改为|改到|设为|调到)?\s*(?=\d)/g, '壁厚')
  // Tuple repairs need the verb to disambiguate an edit from a conflict.
  if (!text.includes('×'))
    text = text.replace(
      /(?<!层|壁|内|底|孔|槽)([宽深高])度?\s*(?:改成|改为|改到|设为|调到|:)\s*(?=\d)/g,
      '$1',
    )
  if (!floor.test(text)) return { text }
  const wall = text.match(/壁厚(\d+(?:\.\d+)?)/)
  if (wall)
    text = text
      .replace(/底(?:部|板|面)?厚度?\s*(?:与|和|跟)\s*壁厚度?\s*(?:一致|相同|一样)/g, '')
      .replace(
        /底(?:部|板|面)?厚度?\s*(?:是|为)?\s*(\d+(?:\.\d+)?)\s*(?:毫米|mm)?(?=\s*(?:$|[,。;!、]))/gi,
        (field, n) => (Number(n) === Number(wall[1]) ? '' : field),
      )
  if (floor.test(text))
    return { text: input, clarify: '开口盒的底厚和壁厚需要相同。请给一个共用的厚度，并另说盒子的外部高度。' }
  return { text }
}

const sizeGroup = /\d+(?:\.\d+)?(?:×\d+(?:\.\d+)?)+/g
const sizeIssue = '读到了相互冲突的尺寸，请只给一组目标值，用毫米注明各方向尺寸。'
const distanceUnit =
  /(?:\d|单位\s*(?:改成|改为|设为|为|用的是|是|用|按)?)\s*(?:厘米|公分|英寸|cm\b|inch(?:es)?\b|米|m\b)/i
const sizeTail =
  /^\s*(?:mm|毫米)?\s*(?:的?\s*(收纳盒|开口盒|盒子|标签|挂牌|标牌|吊牌|圆垫|脚垫|防滑垫))?[\s,。;!、…]*(?:单位\s*(?:为|是)?\s*(?:mm|毫米)[\s,。;!、…]*)?/i
const changeSize =
  /^(?:外?尺寸\s*)?(?:(?:不对|说错了|口误)[\s,。;!、…]*(?:外?尺寸\s*)?(?:改成|改为|改到|换成|换为|调成|应该是|我说的是|我是说|是|用)?|(?:再|也)?(?:改成|改为|换成|换为|调成|改到|调到|设为|改))\s*/
const sizeAxis = /^(?:只|再|也)?\s*(?:把|将)?\s*(宽度?|深度?|高度?|厚度?|直径)\s*/
const endOfSize =
  /^\s*(?:mm|毫米)?\s*(?:$|[,。;!、…]|\.(?!\d)|的|壁厚|孔径|层高|喷嘴|填充|支撑|打印?|不对|口误|说错了|宽|深|高|单位|收纳盒|盒子|标签|脚垫|圆垫)/i
const sizeAlternative =
  /^\s*(?:mm|毫米)?\s*[,、]?\s*(?:或者?|还是|到|至|~|–|—|-)\s*[\d零〇一二两三四五六七八九十百]/i
const changeAt = (s) => s.match(changeSize)?.[0] || ''

// Consume only adjacent corrections. A new tuple must specify every axis. One
// number may update a named axis, but never defaults to the last (height) field.
function repairSize(text) {
  const kind = requestedShape(text)
  if (!kind) return { text }
  if (kind === 'box') {
    const gauge = boxGauge(text)
    if (gauge.clarify) return gauge
    text = gauge.text
  }
  if (!text.includes('×')) return { text }
  if ([boxName, padName, tagName].filter((re) => re.test(text)).length > 1)
    return { text, clarify: '请一次只做一种模型，并说明它的目标尺寸。' }
  const first = text.matchAll(sizeGroup).next().value
  if (!first) return { text }
  const invalid = { text, clarify: sizeIssue }
  if (/内(?:部|腔|空|壁)?尺寸|内腔|内径/.test(text))
    return { text, clarify: '请把内尺寸换成目标外尺寸，再标明壁厚。' }
  const axes = kind === 'pad' ? ['直径', '高'] : ['宽', '深', '高']
  const original = first[0].split('×')
  if (original.length !== axes.length) return { text }
  let values = original.slice()
  const initial = first.index + first[0].length
  let end = initial
  let noun = ''
  while (end < text.length) {
    const suffix = text.slice(end)
    if (sizeAlternative.test(suffix)) return invalid
    const tail = suffix.match(sizeTail)
    const next = suffix.slice(tail[0].length)
    const cue = changeAt(next)
    const subject = next.slice(cue.length)
    const field = subject.match(sizeAxis)
    const afterField = subject.slice(field?.[0].length || 0)
    const verb = field ? changeAt(afterField) : ''
    if (!cue && !verb) break
    const rest = afterField.slice(verb.length)
    const target = rest.match(/^\d+(?:\.\d+)?(?:×\d+(?:\.\d+)?)*/)
    if (!target) {
      if (field || /^(?:[-−负]\s*)?[\d零〇一二两三四五六七八九十百]/.test(rest)) return invalid
      break
    }
    const remaining = rest.slice(target[0].length)
    if (!field && !target[0].includes('×') && /^\s*(?:份|件|个)/.test(remaining)) break
    if (!endOfSize.test(remaining) || sizeAlternative.test(remaining)) return invalid
    if (field) {
      const axis = field[1].replace(/度$/, '')
      if (axis === '厚' && kind === 'box')
        return { text, clarify: '要改盒子的壁厚还是总高度？请分别用毫米说明。' }
      const index = axes.indexOf(axis === '厚' ? '高' : axis)
      if (index < 0 || target[0].includes('×')) return invalid
      values[index] = target[0]
    } else {
      values = target[0].split('×')
      if (values.length !== axes.length) return invalid
    }
    if (values.some((v) => !(Number(v) > 0))) return invalid
    if (tail[1]) noun = tail[1]
    end = text.length - remaining.length
  }
  if (end === initial) return { text }
  let remainder = text.slice(end)
  // “高改成四十，宽深不变” confirms the other axes. Leave a global
  // “尺寸不变” or a cancellation intact for the normal intent checks.
  const keep = remainder.match(
    /^\s*(?:mm|毫米)?[\s,。;!、]+([宽深高])(?:和|与|、)?([宽深高])(?:都|保持)?不变(?=$|[\s,。;!、])/i,
  )
  if (keep) {
    if (
      keep[1] === keep[2] ||
      keep.slice(1).some((axis) => {
        const i = axes.indexOf(axis)
        return i < 0 || Number(values[i]) !== Number(original[i])
      })
    )
      return invalid
    remainder = remainder.slice(keep[0].length)
  }
  return { text: text.slice(0, first.index) + (noun ? noun + ',' : '') + values.join('×') + remainder }
}

function corrections(text) {
  if (requestedShape(text) === 'box') text = boxAxes(text)
  // “做一个盒子” describes a design. Only count 个 in a print request.
  text = text
    .replace(/做\s*(?:一|1)\s*个/g, '做个')
    .replace(
      /((?:打印?|做|改成|改为|改到|设为|数量|份数)\s*(?:一?共|改成|改为|改到|设为)?\s*[-−负]?\s*\d+(?:\.\d+)?)\s*个/g,
      '$1份',
    )
  // Only a named pair establishes the intended order. Width alone keeps its existing meaning.
  if (/做|生成|创建|建模|设计|制作/.test(text) && /标签|挂牌|吊牌|盒/.test(text))
    text = text.replace(
      /(?<!内|周|边|孔|槽)长度?\s*(\d+(?:\.\d+)?)\s*(?:mm|毫米)?\s*[,、]?\s*宽度?\s*(\d+(?:\.\d+)?)/gi,
      '宽$1,深$2',
    )
  text = text
    .replace(
      /(层高|喷嘴(?:直径)?|填充(?:率|密度)?)\s*从\s*\d+(?:\.\d+)?\s*(?:mm|毫米|%)?\s*(?:改成|改为|调到|换成)\s*(?=\d)/gi,
      '$1 ',
    )
    .replace(
      /(?:不要|别|不用|不是)\s*(?:打印?)?\s*\d+\s*[份件][,。;!\s]+(?:改成|改为|要|只打|只要|打印?)\s*(?=\d+\s*[份件])/g,
      '打印',
    )
    .replace(/(再加|多打|再打|少打|减少)\s*1\s*[份件个]/g, '$1一份')
    .replace(
      /(层高|壁厚|喷嘴|孔径|直径|填充(?:率|密度)?|[宽深高厚]度?)\s*不要\s*(\d+(?:\.\d+)?\s*(?:mm|毫米|%)?)[,。;!\s]*(?:用|要|改成|换成)\s*(?=\d)/gi,
      '$1$2,不对,',
    )

  // Apply a chain of repairs left to right, replacing only the adjacent parameter.
  let result = ''
  let start = 0
  for (const cue of text.matchAll(new RegExp(numberCue.source, 'g'))) {
    const left = result + text.slice(start, cue.index)
    const previous = left.match(
      /(?:(层高|壁厚|喷嘴(?:直径)?|孔径|直径|填充(?:率|密度)?|[宽深高厚]度?)\s*(改成|改为|调到|改到|设为|用)?\s*\d+(?:\.\d+)?\s*(?:mm|毫米|%)?|(?<![\d.])\d+\s*[份件])[\s,。;!、.]*$/i,
    )
    if (!previous) continue
    const [, field, verb = ''] = previous
    const right = text.slice(cue.index + cue[0].length)
    const label = field || right.match(/^打印?/)?.[0]
    const repeated = label && right.startsWith(label) ? label.length : 0
    const next = right
      .slice(repeated)
      .match(
        /^\s*(\d+(?:\.\d+)?)(?:\s*(mm|毫米|%|[份件个]))?(?=\s*(?:$|[,。;!、]|\.(?!\d)|打印?|层高|填充|喷嘴|壁厚|宽|深|高|不对|口误|说错了))/i,
      )
    if (!next) continue
    const [, value, unit = ''] = next
    if (field) {
      const allowed = field.startsWith('填充') ? /^%$/ : /^(mm|毫米)$/i
      if (unit && !allowed.test(unit)) continue
      result = left.slice(0, previous.index) + field + verb + ' ' + value + unit
    } else {
      if (value.includes('.') || (unit && !/[份件个]/.test(unit))) continue
      result = left.slice(0, previous.index) + value + '份'
    }
    start = cue.index + cue[0].length + repeated + next[0].length
  }
  return result + text.slice(start)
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
  String.raw`(?:(?:不要|不需要|(?<!分|特|区|类|识)别|不用|不再)\s*再?\s*(?:使用|用|选|改成|改为|换成|改用)?|取消|去掉|不选|不使用|不是|排除|除了?)` +
    String.raw`\s*(?:那个|这个|那种|这种)?\s*${shades}(?:以外|之外)?`,
  'g',
)
const pause = String.raw`[\s,。.!;:、…]*`
const correction = '(?:不对|说错了|口误)'
const rejected = new RegExp(shades + pause + '(?:都)?(?:不要|不用|不选|不对)了?(?=$|[,。.!;]|换|改)', 'g')
// Leave the change verb and target in place for series retention and later corrections.
const changeColor = '(?:再?(?:改成|改为|换成|改用|换为|换用|换))'
const rephrase = `${correction}${pause}(?:${changeColor}|我是说|我说的是|应该是|是|要|用)?`
const replaced = new RegExp(String.raw`${shades}${pause}(?=(?:${rephrase}|${changeColor})\s*${shade})`, 'g')

const colorQuestion = new RegExp(
  String.raw`(?:要不要|用不用|选不选)\s*(?:用|选)?\s*${shade}|${shade}\s*还是\s*(?:用|选)?\s*${shade}`,
)

function colors(input) {
  if (colorQuestion.test(input)) return { text: input, exclude: [], question: true }
  const exclude = new Set()
  function drop(_, names) {
    for (const name of colorNames(names)) exclude.add(name)
    return ' '
  }
  const text = input.replace(negative, drop).replace(replaced, drop).replace(rejected, drop)
  return { text, exclude: [...exclude] }
}

// Resolve changes as a single material + color, including a color before the grade.
// Prefer the longest known spelling (e.g. TPU 95A HF before TPU 95A).
const gradePattern = String.raw`\d{2,3}\s*[AD](?:\s*HF)?`
const seriesPattern = filaments
  .map(({ material }) => material.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replaceAll(' ', '\\s*'))
  .sort((a, b) => b.length - a.length)
  .join('|')
const seriesName = String.raw`(?:TPU\s*${gradePattern}|${seriesPattern})(?![a-z0-9])`
const rejectGrade = String.raw`(?:不要|不用|别|不再|不是|排除)\s*(?:用|选|使用)?`
const changeMaterial = new RegExp(
  String.raw`(?<negative>${rejectGrade})?\s*(?:(?<before>${shade})的?\s*)?(?<from>${seriesName})\s*(?<after>${shade})?` +
    String.raw`${pause}(?<cue>${rephrase}|${changeColor}|用|要)\s*(?:(?<first>${shade})的?\s*)?` +
    String.raw`(?<to>${seriesName}|${gradePattern}\b)\s*(?<last>${shade})?`,
  'gi',
)
const unresolvedGrade = new RegExp(String.raw`${rejectGrade}\s*TPU\s*\d{2,3}\s*[AD]\b`, 'i')

function correctedMaterial(match, ...args) {
  const { negative, before, after, from, cue, first, to, last } = args.at(-1)
  if (!negative && /^(用|要)$/.test(cue)) return match
  if ((first && last && first !== last) || (before && after && before !== after)) return match
  if (/^\d/.test(to) && !/^TPU/i.test(from)) return match
  const material = /^\d/.test(to) ? 'TPU ' + to : to
  if (negative && from.toUpperCase() === material.toUpperCase()) return match
  const tint = first || last || before || after
  return material + (tint ? ' ' + tint : '') + ' '
}

function filamentCorrections(text) {
  let before
  do {
    before = text
    text = text
      .replace(changeMaterial, correctedMaterial)
      .replace(
        /线径\s*\d+(?:\.\d+)?\s*(?:mm|毫米)?\s*[,。;]?\s*(?:不对|说错了|口误)\s*[,。;]?\s*(?:改成|改为|换成|应该是|是)?\s*(?:线径\s*)?(?=\d)/gi,
        '线径 ',
      )
  } while (text !== before)
  return text
}

// Keep wall thickness, part dimensions and nozzle sizes out of filament matching.
export function filamentRequest(text) {
  const soft = /TPU|软料|柔性/i.test(text)
  const grades = new Set(
    soft ? [...text.matchAll(/(?<![\d.])(\d{2,3})\s*([ad])\b/gi)].map((m) => m[1] + m[2].toUpperCase()) : [],
  )
  const sizes = new Set()
  for (const m of text.matchAll(
    /线径\s*(?:用|选择?|改为|改成|换成|为|是|:)?\s*(\d+(?:\.\d+)?)|(?<![.\d])(\d+(?:\.\d+)?)\s*(?:mm|毫米)?\s*(?:的)?线径/gi,
  ))
    sizes.add(Number(m[1] ?? m[2]))
  if (soft)
    for (const m of text.matchAll(
      /(?:^|[,。;、]|TPU(?:\s*\d{2,3}[ad])?|软料|用|选|换成|改成|或|还是)\s*((?:1\.75|2\.85)0*)(?!\d)\s*(?:mm|毫米)?\s*(?=的?\s*(?:TPU|软料|线材|耗材|版本)|选哪|用哪|[,。;、?!]|$)/gi,
    ))
      sizes.add(Number(m[1]))
  if (grades.size > 1 || sizes.size > 1) {
    if (/对比|区别|比较|怎么选|有什么不同|有哪些/.test(text)) return { compare: true }
    return { issue: '有多个线径或硬度。请只指定这次要用的一种，改口时可以说「不对，改成 75A」。' }
  }
  const [grade] = grades,
    [diameter] = sizes
  if (diameter != null && (!diameter || /线径\s*\d+(?:\.\d+)?\s*(?:厘米|cm|英寸)/i.test(text)))
    return { issue: '请按卷标用毫米填写线径。' }
  return { grade, diameter }
}

// Read commands before dropping colors. “支撑不要红色” rejects a color, while
// “白色不要支撑” turns supports off. A bare noun never turns them on.
const supportOff =
  '(?:(?:不要|不用|(?<!分)别|不想要?|不需要|无需|不必|不再|不)再?(?:使用|用|添加|加|开启|打开|开|生成)?|无|免|关闭|关掉|关|取消|去掉)'
const supportOn = '(?:要|需要|使用|用|添加|加|开启|打开|开|生成)'
const toggle = `(${supportOff}|${supportOn})`
const supportCommand = new RegExp(
  `(?:${toggle}(?:树状|普通)?支撑|支撑${pause}${toggle}|${correction}${pause}${toggle})` +
    '(?:了|吧)?(?=$|[,。.!;、]|再|并|然后|换|改|层高|填充|喷嘴|打印)',
  'g',
)
const off = new RegExp('^' + supportOff + '$')
const revision = new RegExp(`^${pause}(?:${correction}|改为|改成)${pause}$`)
function supportChoice(text) {
  if (!text.includes('支撑')) return
  const words = text.replace(/\s/g, '')
  if (/要不要|需不需要|是不是|该不该|是否|能否|用不用|加不加|怎么|如何|吗|[?？]/.test(words)) return
  if (/(?:不要|不用|别|不必)(?:关闭|取消|去掉|关掉)支撑/.test(words)) return
  let choice
  let end
  for (const match of words.matchAll(supportCommand)) {
    // An abbreviated correction (“不对，不要”) needs a preceding support command.
    if (match[3] && (choice == null || !/^[,。.!;、…]*$/.test(words.slice(end, match.index)))) continue
    const next = !off.test(match[1] || match[2] || match[3])
    if (choice != null && choice !== next && !match[3] && !revision.test(words.slice(end, match.index)))
      return null
    choice = next
    end = match.index + match[0].length
  }
  return choice
}

// “只要参数，不用创建模型” declines geometry, not the independent settings request.
// Keep the original words for measurements, colors and the provider. Only a bare
// modeling clause may be ignored by the cancellation check, never a quantity or object.
const onlySettings =
  /(?:只|仅)(?:是|仅)?(?:想要|希望|需要|要|需|想)?(?:让你|你|帮我|给我)?(?:说|看看?|给出|给我|给|讨论|提供|建议|推荐|调整|改动?|设置)?(?:一下|下|我)?(?:这|那|这次的|一套|一些)?(?:(?:打印|切片)的?)?(?:参数|设置|切片建议|打印建议)|(?:参数(?:建议)?|切片设置|打印设置)(?:就好|就行|即可)/
const declineModel =
  /(?:先别|别|暂不|不要|不用|不必|不需要|无需|不想|勿|不)再?(?:帮我|给我)?(?:建模|(?:做|创建|生成|新建|制作|设计|修改|编辑|改动|调整)(?:(?:或|和|也不要)(?:创建|修改|生成|编辑))?(?:任何|新|原|这个|该)?(?:模型文件|模型|文件|STL|3MF))了?(?=$|[,。;!、.]|只|仅|就)/gi

function settingsIntent(text) {
  const compact = text.replace(/\s+/g, '')
  const remainder = compact.replace(declineModel, ' ')
  const declined =
    /(?:不要|不必|不用|不想|不|别)(?:只|仅)|(?:不要|不用|不需要|不想要|别)(?:给我?|推荐|提供|做|出)?(?:打印|切片)?参数/.test(
      compact,
    )
  const requested =
    onlySettings.test(compact) ||
    (remainder !== compact &&
      /(?:推荐|给出|给我|提供|建议)(?:一下|下)?(?:打印|切片)?(?:参数|设置)|(?:做|来|出|整理|给)(?:一下|下)?(?:打印|切片)?参数建议/.test(
        compact,
      ))
  const settingsOnly = !declined && requested
  return { settingsOnly, directives: settingsOnly ? remainder : compact }
}

function conflict(text, { settingsOnly, directives, lookup }) {
  // Never fall back to the old value when a numeric repair could not be resolved.
  if (
    /(?:\d|一)\s*(?:毫米|mm|%|份|件)?[\s,。;!、.]*(?:不对|说错了|口误)/i.test(text) ||
    /×.*(?:不对|说错了|口误)[\s,。;!、.]*(?:最后是|改成|改为|是)?\s*[-−负]?\d/.test(text)
  )
    return '未能确定更正的是哪个数值。请重新说明参数、目标值和单位。'
  if (
    /(?:层高|喷嘴(?:直径)?|壁厚|孔径|直径)\s*(?:改成|改为|调到|用)?\s*\d+(?:\.\d+)?\s*(?:厘米|公分|英寸|cm\b|inches|米|m\b)/i.test(
      text,
    )
  )
    return '请用毫米说明参数值。'
  if (
    /(?:别|不要|不用|取消|不需要|不是|不想|不)\s*(?:再|帮我|给我)?\s*(?:打印?|做|加|再加|多打|少打|减少|改成)?\s*(?:\d+|一)\s*[份件个]/.test(
      text,
    ) ||
    /(?:\d+|一)\s*[份件]\s*(?:不要|不用|不打)(?=$|[,。;!了])/.test(text) ||
    /(?:打印?|做)\s*[\d一二两三四五六七八九十百]+\s*(?:分(?!钟)|套)/.test(text) ||
    /\d+\s*[份件个]?\s*(?:或|还是|到|至)\s*\d+\s*[份件个]/.test(text)
  )
    return '请明确最终要打印几份。'
  if (
    /(?:\d+|一)\s*[份件]/.test(text) &&
    /[?？]|能否|是否|能不能|可不可以|比如|例如|假如|如果|吗$|什么材|什么料/.test(text)
  )
    return '不会按示例或提问设置份数。请直接说明要打印几份。'
  if (
    /(?:层高|填充|喷嘴|壁厚|直径|孔径|[宽深高厚]度?)\s*(?:不要|不用|别)\s*\d|(?:不要|不用|别)\s*(?:层高|填充|喷嘴|壁厚|直径|孔径)\s*\d/.test(
      text,
    )
  )
    return '请直接说明要使用的参数值。'
  if (/(?:参数(?:建议)?|切片设置|打印设置)(?:也|都)?(?:不要了|不用了|不需要了|取消|先算了)/.test(directives))
    return '已取消参数建议，未生成或修改模型。'
  if (
    (settingsOnly &&
      /(?:^|[,。;!])\s*(?:停止|取消|算了|先不做了|不要了)(?:吧|了)?\s*(?:$|[,。;!])/.test(directives)) ||
    /(?:先别|别|暂不|不要|取消|不用|停止|不需要|无需|不必|不想|勿)\s*再?(?:帮我|给我)?\s*(?:做|创建|生成|新建|建模|制作|设计)/.test(
      directives,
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
    !lookup &&
    /(?:层高|填充|喷嘴|壁厚|直径|孔径)\s*\d+(?:\.\d+)?\s*(?:mm|毫米|%)?\s*(?:至|到|或者|或|还是|–|~|—|-)\s*[\d零〇一二两三四五六七八九十百]/i.test(
      text,
    )
  )
    return '同一参数出现了多个数值，请为这次打印选定一个目标值。'
  if (
    /[-−负]\s*\d+\s*(?:份|件|道墙|层墙|圈墙)/.test(text) ||
    /(?:\d[.~-]|[0-9]\s*(?:至|到|或者|或|–|~|—|-)\s*)\d+\s*(?:份|件|道墙|层墙|圈墙)/.test(text) ||
    /(?:再加|多打|再打|少打|减少)\s*\d+\s*[份件个]/.test(text) ||
    new Set([...text.matchAll(/(\d+)\s*(?:份|件)/g)].map((m) => m[1])).size > 1
  )
    return '请用整数说明最终要打印几份、几道墙。'
  if (/(?:宽|深|高|厚|孔径|直径|填充)(?:一点|一些)/.test(text))
    return '请给出目标尺寸或填充率。仅凭“一点”无法确定要改多少。'
  const targets = new Map()
  const creating = requestedShape(text)
  const issue = sizeIssue
  if (creating) {
    if (distanceUnit.test(text)) return '请用毫米说明模型尺寸。'
    if (/(?:内?[长宽深高]度?|[孔槽]径|壁厚)\s*(?:为|是)?\s*[-−负]|(?:内[长宽深高]|长度?)\s*\d/.test(text))
      return '请用毫米说明目标外尺寸，按宽、深、高的顺序写出一组正数。'
    if (
      /\d\s*(?:至|到|或者|或|还是|–|~|—|-)\s*[\d零〇一二两三四五六七八九十百]|(?:^|[^\d])-\d|×\s*(?!\s*\d)|(?:乘以?)\s*(?:几|多少|[?,。]|$)/.test(
        text,
      )
    )
      return issue
    const groups = [...text.matchAll(sizeGroup)]
    if (groups.length > 1) return issue
    if (groups.length) {
      if (/(?:不是|别用|不要用)\s*\d+\s*[,。;!]\s*(?:还是|是|改成|换成)\s*\d/.test(text)) return issue
      if (
        /壁厚\s*\d+(?:\.\d+)?\s*(?:毫米|mm)?\s*,\s*(?:或者?|还是|到|至)\s*[\d零〇一二两三四五六七八九十百]/i.test(
          text,
        )
      )
        return issue
      const tail = text.slice(groups[0].index + groups[0][0].length)
      if (/^\s*(?:%|[份件个]|[kg]g?\b|克|千克)/i.test(tail)) return issue
      if (
        /(?<!层|壁|孔|槽|线|支撑)(?:[宽深高厚]度?|直径)\s*(?:再|也|还)?\s*(?:改|调|换|设为|加|减|增|负)/.test(
          tail,
        )
      )
        return issue
    }
    const axes = creating === 'pad' ? ['直径', '高'] : ['宽', '深', '高']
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

// A measurement question is still actionable when the speaker also says
// "do not generate". Accept only a complete inspection request. Unknown words,
// new measurements, printing advice and other intents follow the normal path.
export function attachmentQuestion(message) {
  const text = message
    .normalize('NFKC')
    .replace(/\s+/g, '')
    .replace(/([长宽深])[,、](?=[宽深高])/g, '$1')
  const quantity = /长宽高?|宽深高?|三围|尺寸|多[长宽高深大]|三角面数|面数|多少(?:个)?(?:三角)?面/g
  if (!text.match(quantity)) return false
  const remainder = text
    .replace(
      /(?:不要|不用|无需|先别|别|不必|不需要|不想|不|勿)(?:再|去)?(?:帮我|给我)?(?:新建|创建|生成|建模|修改|改动|更改|改写|改|制作|做|设计|联网|上传|外传)(?:或(?:修改|生成|创建|更改))?(?:任何)?(?:新的?)?(?:模型|附件|文件|几何|草稿|STL|3MF)?/gi,
      '',
    )
    .replace(quantity, '')
    .replace(
      /只需要|只要|只想|只是|仅需|只|仅|先|请问|请|让我|帮我|替我|给我|告诉我|麻烦|本地|直接|就好|就行|即可/g,
      '',
    )
    .replace(
      /检查|看下|查下|查看|查询|核实|核对|确认|量一下|读一下|读取|报一下|报出|告诉|显示|说一下|看看|看|查|一下/g,
      '',
    )
    .replace(
      /按当前草稿缩放后|缩放后|现在|当前|选中|我|这个|这份|这次|刚才|本次|原始|原件|原稿|文件|附件|模型|STL|OBJ|3MF|实际|外形|外部|外框|外|原/gi,
      '',
    )
    .replace(
      /也|并且|并|和|与|及|还有|分别|各|的|有|是|为|多少|个|毫米|mm|呢|吗|吧|呀|啊|了|[,、。;!?.:]/gi,
      '',
    )
  return remainder === ''
}

export function readSpoken(message, printer, selected = []) {
  // A quoted example is not a command. Keep standalone quoted measurements in the request.
  const commands = message.replace(/https?:\/\/[^\s，。！？]+|「[^」]*」|“[^”]*”|"[^"]*"/gi, (literal) => {
    const value = literal.slice(1, -1)
    if (colorValue.test(value) || subjects.has(value)) return value
    if (/^[\d０-９.零〇一二两三四五六七八九十百千半点]+\s*(?:kg|g|克|千克|公斤)$/i.test(value)) return value
    return /^[\d０-９.零〇一二三四五六七八九十百两点乘以×x*毫米m%份件\s]+$/i.test(value) ? value : ' '
  })
  // “一份切片参数” quantifies the advice. “打印一份，只给参数” quantifies the job.
  const input = commands
    .normalize('NFKC')
    .replace(
      /(?<![0-9.零〇一二两三四五六七八九十百千点])[一1]\s*(?:组|套|份|个)\s*(?=(?:(?:打\s*印|切\s*片)\s*的?\s*)?(?:参\s*数|设\s*置))/g,
      '',
    )
  const parsed = quantities(terminology(input))
  const size = repairSize(corrections(parsed.text))
  // 缩到 75% sets the final size. 缩小 75% removes 75%. Do not turn
  // an infill change or a statement about shrinkage into a model edit.
  const fixed = filamentCorrections(size.text).replace(
    /(^|[,。;!]|等比例?|整体|模型|附件|原件|零件|盒子|它|请|帮我)\s*缩\s*(?:到|至|成|为)\s*(一半|(?=\d+(?:\.\d+)?\s*(?:%|倍|x)))/gi,
    (_, subject, half) => subject + '缩放到' + (half ? '50%' : ''),
  )
  const intent = settingsIntent(fixed)
  const supports = supportChoice(fixed)
  const { text, exclude, question } = colors(fixed)
  const opposite = colorNames(text).some((name) => exclude.includes(name))
  const filament = filamentRequest(text)
  const nozzleQuestion = !intent.settingsOnly && nozzleInquiry(intent.directives.replace(declineModel, ' '))
  const nozzleReply = nozzleQuestion ? nozzleAnswer(text, filament, printer, selected) : undefined
  const conflictMessage =
    parsed.clarify ||
    size.clarify ||
    nozzleIssue(text, printer) ||
    (unresolvedGrade.test(text) && '已排除这款 TPU。请直接说明要使用的材料、硬度和颜色。') ||
    (filament.issue &&
      !(
        nozzleReply &&
        /线径/.test(text) &&
        /(?:75|85|90)\s*A/i.test(text) &&
        (text.match(/\d{2,3}\s*[AD]\b/gi) || []).length === 1 &&
        /(?:1\.75\s*(?:mm|毫米)?\s*(?:还是|或)\s*2\.85|2\.85\s*(?:mm|毫米)?\s*(?:还是|或)\s*1\.75)/i.test(
          text,
        )
      ) &&
      filament.issue) ||
    conflict(
      fixed,
      nozzleReply
        ? { ...intent, lookup: true, directives: intent.directives.replace(declineModel, ' ') }
        : intent,
    ) ||
    (question && '请确认这次要用的颜色。') ||
    (supports === null && '支撑设置有冲突。请确认要开启还是关闭支撑。') ||
    (opposite ? '同一个颜色既被选中又被排除。请只说这次想用的颜色。' : undefined)
  const box =
    !conflictMessage && !intent.settingsOnly && requestedShape(fixed) === 'box'
      ? boxSizeQuestion(fixed)
      : undefined
  const clarify = conflictMessage || box?.question
  const browse = /找|搜|查一下|查下|挑|选个|推荐|浏览|看看|有没有|哪些|下载|导入/.test(text)
  return {
    text,
    exclude,
    supports,
    filament,
    settingsOnly: intent.settingsOnly,
    nozzleQuestion,
    nozzleReply,
    boxAxisMm: box?.mm,
    clarify,
    workshop: browse && !clarify ? workshopGuide(text) : undefined,
  }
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
