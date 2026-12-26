import { presets } from '../src/catalog.mjs'
import { h3cOnly, h3cSeries, h3cName, h3cPreset, h3cProfile, hotendPath } from '../src/h3c-materials.mjs'

const pattern = h3cSeries
  .map((s) => s.replace('+', '\\+').replace(/[- ]/g, '[-\\s]*'))
  .sort((a, b) => b.length - a.length)
  .join('|')
const known = new RegExp('(?<![a-z])(?:' + pattern + ')(?![a-z+]|[- ](?:CF|GF)\\b)', 'gi')
const machines = new Set(
  presets.flatMap(({ id, model }) => [id, model]).map((name) => name.toLowerCase().replace(/[- ]/g, '')),
)
const seriesClue = /PLA|ABS|PETG|ASA|\bPC\b|PA\d|PVA|树脂|TPU|软料|柔性|(?:^|[^\d])\d{2,3}\s*[ad]\b/i
const reinforcement = /碳纤|玻纤|玻璃纤维|(?:^|[^a-z])(?:CF|GF)\b/i
const feederQuestion = /AMS|料路|进料|开哪个口|直通口|直入口|送[丝料]|上料|走哪|穿哪|外挂|线径|几号位|几号槽/i
const slot8 =
  /(?:^|[^\d])(?:8|八)\s*号(?:位|槽|头|热端)?|2\.850*\s*(?:mm|毫米)?\s*(?:线径\s*)?(?:TPU\s*)?(?:的\s*)?(?:专用)?热端/i
const check = '请按卷标提供具体耗材系列和线径，再核对热端。'
const confirm = '本站无法确认实际装的是哪支喷嘴。请机主核对热端标识和切片预设。'
const separate = '不同材料的热端和进料限制可能不同。请逐个说明要核对的耗材系列和线径。'
const guide = (name) => '\n\n[查喷嘴与进料](' + hotendPath(name) + ')'
const label = (values) => (values.length ? values.join(' / ') + ' mm' : '')
const units = (head, level) => label(head.choices.filter((n) => n.level === level).map((n) => n.value))
function otherDevice(text, printer) {
  const id = printer?.id?.toLowerCase().replaceAll('-', '')
  return [
    ...text.matchAll(/(?<![A-Za-z0-9])(?:[HAPX]\s*\d\s*[LCDPSE]?(?:\s*(?:mini|pro|carbon))?)(?![a-z0-9])/gi),
  ].some(([s]) => {
    const key = s.toLowerCase().replace(/\s/g, '')
    return machines.has(key) && key !== id && !(id === 'x1c' && key === 'x1carbon')
  })
}
const twoSizes = (name) => name === 'TPU 85A' || name === 'TPU 90A'
const checkSize = '85A 和 90A 都有 1.75 mm、2.85 mm 两种线径。请先看卷标。'
const generic = '2.85 mm 版请核对 Generic TPU (2.85 mm) 预设和厂家参数。'
function directFeed(printer) {
  const profile = h3cProfile('TPU 75A', printer)
  const values = profile && printer.slotDiameters?.includes(2.85) && units(profile.hotends[2], 'ok')
  return values
    ? '本站 H3C 的 2.85 mm TPU 默认走 8 号直通口，使用专用热端。适配的喷嘴口径为 ' + values + '。'
    : '当前配置没有匹配的专用热端和料位，请联系机主。'
}

export function nozzleIssue(text, printer) {
  const match = text.match(
    /喷嘴(?:的)?(?:直径|口径)?\s*(?:选用|使用|用|选|改为|改成|改到|设为|换成|设置为|为|是|:)?\s*(1\.75|2\.85)0*(?!\d)|(?<![.\d])(1\.75|2\.85)0*\s*(?:mm|毫米)?\s*(?:的)?\s*喷嘴/i,
  )
  if (!match) return
  const value = match[1] || match[2]
  if (!printer || otherDevice(text, printer)) return value + ' mm 通常指耗材线径，请按对应机型核对喷嘴口径。'
  const notes = printer.slotDiameters?.includes(Number(value)) ? '是本机的耗材线径' : '通常指耗材线径'
  const prefix = value + ' mm ' + notes + '，请另看喷嘴口径。'
  if (h3cOnly(printer)) {
    const tpu75 = /(?<!\d)75\s*A\b/i.test(text)
    const series = text.match(known) || []
    if (new Set(series.map(h3cName)).size > 1) return prefix + separate
    if (value === '2.85' && twoSizes(h3cName(series[0])))
      return prefix + checkSize + generic + directFeed(printer) + guide('Generic TPU')
    if (
      value === '2.85' &&
      ((series.length && !tpu75 && !/Generic\s*TPU/i.test(text)) || /(?:95|90|85)\s*A/i.test(text))
    )
      return prefix + '请核对卷标。H3C 的 2.85 mm 直通口只适用于指定的柔性耗材。'
    if (value === '2.85' || tpu75) {
      const conflict = value === '1.75' ? '请核对 75A 卷标。' : ''
      return (
        prefix +
        conflict +
        directFeed(printer) +
        '请核对装机规格后再设置。' +
        guide(tpu75 ? 'TPU 75A' : 'Generic TPU')
      )
    }
    const material = h3cName(series[0])
    const data = h3cProfile(material, printer)
    if (data) return prefix + hotendAnswer(data, false) + guide(material)
    if (seriesClue.test(text)) return prefix + check
  }
  return (
    prefix +
    (printer.nozzles?.length ? '机型可选喷嘴为 ' + label(printer.nozzles) + '。' : '') +
    '请确认线径和喷嘴口径后再设置。'
  )
}

// A question is not a nozzle command. Keep order, stock and modeling intents on their own paths.
export function nozzleInquiry(text) {
  const q = text.replace(/\s+/g, '')
  const hardware = /喷嘴|喷头|热端|口径|(?:能用|能上|支持|兼容)0\.\d|(?:打印机|H3C)上?装的是0\.\d/i.test(q)
  const feed =
    feederQuestion.test(q.replace(/TPUforAMS/i, '')) &&
    (seriesClue.test(q) || /直通口|进料|外挂|线径|料路|75A|TPUforAMS/i.test(q))
  const line = /TPU|软料/i.test(q) && /(?:1\.75|2\.85)(?:mm|毫米)?的?线(?!条)/i.test(q)
  if (!hardware && !feed && !line) return false
  if (
    /层高|填充|厚度|壁厚|参数|设置为|改成|改为|换成|调到|生成|新建|建模|模型|做个|做一|打印个|打一个|打一份|缩放|减面|库存|单卷|余量|几份|几件|对比|区别|\d+[份件]|[×%]|搜[索一]|推荐.*(?:件|工坊)|开支撑|关支撑/.test(
      q,
    )
  )
    return false
  return /用啥|哪些|哪种|哪款|哪个|哪支|哪根|哪一|几号|多大|多粗|多少|什么|怎么|如何|行不行|行不|能用不|能走不|可以不|几毫米|是否|能否|能不能|可不可以|[吗呢嘛?]|兼容性|喷嘴规格|喷嘴列表|口径列表|1\.75还是2\.85/.test(
    q,
  )
}

function hotendAnswer(data, flow, requested) {
  const head = data.hotends[flow ? 1 : 0]
  const supported = units(head, 'ok')
  const discouraged = units(head, 'caution')
  const name = flow ? 'HF 高流量热端' : '标准热端'
  const blocked =
    requested && !head.choices.some((n) => n.value === requested && ['ok', 'caution'].includes(n.level))
  return (
    (blocked ? '该材料搭配' + name + '时不支持 ' + requested + ' mm 喷嘴。' : '') +
    'H3C 的 ' +
    data.material +
    ' 采用 1.75 mm 料路。' +
    (supported ? name + '可选 ' + supported + '。' : '') +
    (discouraged ? '原厂不推荐' + name + '的 ' + discouraged + '。' : '')
  )
}
function feedAnswer(data) {
  const statuses = { ok: '可用', blocked: '不支持', caution: '不推荐' }
  const list = data.feeds.map((f) => f.label + statuses[f.level]).join('，')
  return (list ? list + '。' : '') + data.notes.join('')
}

export function nozzleAnswer(input, filament, printer, selected = []) {
  if (!printer || filament.compare) return
  const text = input.replace(/[\p{Dash_Punctuation}\u2212_]/gu, '-')
  if (otherDevice(text, printer))
    return '问题中的机型与当前站点不同。请按目标机型的原厂兼容性表核对，不能沿用本站的料路和喷嘴。'
  const current = /装的|装着|安装了|装了|现在装|在用|当前用的|现在用的|实际|机上|机身上/.test(text)
  if (!h3cOnly(printer))
    return current
      ? confirm
      : printer.nozzles?.length
        ? '当前机型是 ' +
          printer.model +
          '，配置中的喷嘴口径为 ' +
          label(printer.nozzles) +
          '。请再按卷标和机型核对材料兼容性。'
        : undefined
  if (/排除|不要用|不使用|不用\s*TPU|非\s*TPU|除了|以外|之外/i.test(text)) return check
  const explicit = [...new Set([...text.matchAll(known)].map((m) => h3cName(m[0])))]
  let rest = text.replace(known, ' ')
  if (explicit[0]?.includes('TPU')) rest = rest.replace(/柔性(?:线材|材料|耗材)?|软料/g, ' ')
  if (explicit.length > 1 || (explicit.length && seriesClue.test(rest))) return separate
  const flow = /高流量|高流速|\bHF\b/i.test(rest)
  const slot = slot8.test(text)
  const whole = /整机|机型|所有喷嘴|全部喷嘴/.test(text)
  const fallback = !explicit.length && !seriesClue.test(text) && !slot && !filament.diameter && !whole
  if (fallback && selected.some((m) => !m)) return '有选中的耗材已经失效，请重新选材后核对喷嘴。'
  const chosen = fallback ? new Set(selected.map((m) => [m.material, m.diameter].join('/'))) : new Set()
  if (chosen.size > 1) return separate
  const linked = chosen.size === 1 ? selected[0] : undefined
  let material = explicit[0] || h3cName(linked?.material)
  const stated = text.match(
    /TPU\s*[- ]?\s*(?:85|90)\s*A\s*(?:用|的|,)?\s*((?:1\.75|2\.85)0*)(?!\d)\s*(?:mm|毫米)?\s*(?:的)?\s*(?=能|用|走|可以|线|[,。;、?!]|$)/i,
  )
  const diameter = filament.diameter || linked?.diameter || (stated ? Number(stated[1]) : undefined)
  if (reinforcement.test(rest) && !/(?:CF|GF)$/.test(material))
    return '请核对增强材料的完整牌号，例如 ABS-GF，不能按基础树脂选择喷嘴。'
  if (!material && /(?<!\d)75\s*A\b/i.test(text) && !/PLA|ABS|PETG|ASA|PA\d|\bPC\b/i.test(text))
    material = 'TPU 75A'
  const tpu = /TPU|柔性|软料/i.test(material || linked?.material || text)
  if (tpu && !material && filament.grade) material = 'TPU ' + filament.grade
  const dual = twoSizes(material)
  const preset = h3cPreset(material, diameter)
  const direct = slot || diameter === 2.85 || material === 'TPU 75A' || material === 'Generic TPU'
  const requested =
    Number(text.match(/(?:^|[^\d.])(0\.\d+)/)?.[1]) ||
    (/零点二(?![零〇一二两三四五六七八九])/.test(text) ? 0.2 : undefined)
  const intro =
    (current ? confirm + '\n\n' : '') +
    (dual && !diameter ? checkSize : '') +
    (dual && diameter === 2.85 ? generic : '')
  const note = current || !/喷嘴|热端|喷头|口径/.test(text) ? '' : '\n\n' + confirm
  if (dual && !diameter && /线径/.test(text) && !/喷嘴|喷头|口径|热端/.test(text))
    return intro + '1.75 mm 版走直通口，2.85 mm 版用专用热端。' + generic + guide(material)
  if (dual && !diameter && slot)
    return (
      intro + '8 号直通口仅用于适配的 2.85 mm 柔性耗材。1.75 mm 版不适用。' + generic + guide('Generic TPU')
    )
  if (
    direct &&
    (diameter === 1.75 ||
      (material && !['TPU 75A', 'Generic TPU'].includes(preset)) ||
      (filament.grade && filament.grade !== '75A' && !(dual && diameter === 2.85)) ||
      (!material && seriesClue.test(text) && !tpu))
  )
    return intro + '8 号直通口仅用于适配的 2.85 mm 柔性耗材。请先核对卷标、专用热端和料路。'
  if (diameter && ![1.75, 2.85].includes(diameter)) return intro + check
  const feed = feederQuestion.test(text.replace(/TPU\s*for\s*AMS/i, ''))
  const lineQuery = /线径/.test(text) && !/喷嘴|热端|口径|进料|AMS|直通口/i.test(text)
  if (direct) {
    const wrongFlow = flow || /标准热端|普通热端/.test(text)
    const data = h3cProfile(preset || 'Generic TPU', printer)
    const blocked =
      requested && !data.hotends[2].choices.some((n) => n.value === requested && n.level === 'ok')
    if (lineQuery)
      return (
        intro +
        (material === 'TPU 75A' ? '这款 TPU 75A 的线径是 2.85 mm。' : '') +
        directFeed(printer) +
        guide(data.material)
      )
    return (
      intro +
      (wrongFlow ? '标准热端和 HF 热端都不适用。' : '') +
      (blocked ? '这条 TPU 料路不支持 ' + requested + ' mm 喷嘴。' : '') +
      directFeed(printer) +
      (feed ? '\n\n自动进料口不支持这卷料。AMS 直通口可用，外挂料盘不推荐。' : '') +
      note +
      guide(data.material)
    )
  }
  const data = h3cProfile(material, printer)
  if (data && data.diameter === 1.75) {
    const hardware = /喷嘴|喷头|口径|热端/.test(text)
    const headline =
      feed && !hardware ? data.material + ' 的线径为 1.75 mm。' : hotendAnswer(data, flow, requested)
    const wear = /材质|硬化|硬钢|不锈钢/.test(text)
      ? '口径兼容不能证明喷嘴材质合适，请对照耗材和热端的耐磨要求。'
      : ''
    return (
      intro +
      headline +
      wear +
      (dual && !diameter ? generic : '') +
      (feed ? '\n\n' + feedAnswer(data) : '') +
      note +
      guide(material)
    )
  }
  if (tpu && (material === 'TPU 95A' || /95A/i.test(linked?.material))) {
    return (
      intro +
      'TPU 95A 请先核对是否为 HF 版。本站对 1.75 mm 软质 TPU 95A 禁用 0.2 mm 喷嘴，走直通口，不用自动进料口。' +
      note
    )
  }
  if (tpu && !filament.grade && !linked && !diameter)
    return (
      intro +
      (requested === 0.2 ? '原厂列出的 H3C TPU 均不支持 0.2 mm 喷嘴。' : '') +
      '请先核对硬度和线径。2.85 mm TPU 需要专用热端，本站默认为 8 号位，1.75 mm TPU 另选对应料路。' +
      note
    )
  if (seriesClue.test(text) || linked || /线材|材料|耗材|硬度|孔径/.test(text)) return intro + check
  if (current) return confirm
  if (flow) return 'H3C 的 HF 高流量热端有 0.4 / 0.6 / 0.8 mm 三种口径。请再按具体系列核对材料兼容性。' + note
  if (!/喷嘴|喷头|热端|口径/.test(text)) return check
  return (
    'H3C 整机支持的喷嘴口径为 ' +
    label(printer.nozzles) +
    '。不同热端和材料有各自的限制。' +
    (printer.slotDiameters.includes(2.85) ? directFeed(printer) : '') +
    note +
    guide()
  )
}
