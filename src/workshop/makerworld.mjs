// Handle links locally. Never fetch, embed or proxy a visitor's URL.
// Validate the supplied authority and path before any URL normalization so
// explicit ports, credentials and traversal cannot disappear while parsing.
const modelLink =
  /^https:\/\/(?:www\.)?(makerworld\.com(?:\.cn)?)\/((?:[a-z]{2}(?:-[a-z]{2})?\/)?models\/([1-9]\d{0,17})(?:-([^/?#]+))?)\/?(\?[^#]*)?(?:#(.*))?$/i

function cleanTitle(title, modelId) {
  const text = typeof title === 'string' ? title.replace(/[\p{Cc}\p{Bidi_Control}]/gu, ' ').trim() : ''
  if (
    /(?:https?:\/\/|otpauth:|bearer\s+|password|api[_ -]?key|token|secret|cookie|authorization|密码|验证码|邀请码|密钥|sk-[\w-]{16})/i.test(
      text,
    )
  )
    return 'MakerWorld #' + modelId
  return text ? Array.from(text).slice(0, 80).join('') : 'MakerWorld #' + modelId
}

export function parseMakerLink(input, title) {
  if (typeof input !== 'string' || input.length > 2048 || /[\p{Cc}\\]/u.test(input)) return null
  const match = modelLink.exec(input.trim())
  if (!match) return null
  const [, host, path, modelId, slug, query, hash] = match
  if (slug) {
    try {
      const decoded = decodeURIComponent(slug)
      if (!/^[\p{L}\p{M}\p{N}_.~-]+$/u.test(decoded)) return null
    } catch {
      return null
    }
  }
  const region = host.toLowerCase().endsWith('.cn') ? 'cn' : 'global'
  const profiles = new URLSearchParams(query).getAll('profileId')
  if (hash?.startsWith('profileId-')) profiles.push(hash.slice('profileId-'.length))
  if (profiles.some((value) => !/^[1-9]\d{0,17}$/.test(value)) || new Set(profiles).size > 1) return null
  const profileId = profiles[0] ?? null
  const url = new URL('https://' + host + '/' + path)
  if (profileId) url.hash = 'profileId-' + profileId
  if (url.href.length > 2048) return null
  return {
    id: ['mw', region, modelId, profileId].filter(Boolean).join('-'),
    title: cleanTitle(title, modelId),
    url: url.href,
    region,
    modelId,
    profileId,
    category: '我的链接',
    description: '请在原站核对文件、打印配置和作者许可。',
  }
}

export function makerSearch(query, region = 'cn') {
  const base = region === 'global' ? 'https://makerworld.com/en' : 'https://makerworld.com.cn/zh'
  const keyword = typeof query === 'string' ? query.trim().slice(0, 256).toWellFormed() : ''
  return base + '/search/models?keyword=' + encodeURIComponent(keyword)
}

const normalized = (value) => value.normalize('NFKC').toLowerCase().replace(/\s+/g, '')
export function matchesModel(item, query = '') {
  const region = item.region === 'cn' ? '中国 国区' : item.region === 'global' ? '国际 海外' : ''
  const fields = [
    item.title,
    item.category,
    item.description,
    item.author,
    item.material,
    item.modelId,
    item.profileId,
    item.dimensions?.join('×'),
    item.url,
    region,
  ]
    .filter(Boolean)
    .map(normalized)
  return query
    .trim()
    .split(/\s+/)
    .every((word) => fields.some((field) => field.includes(normalized(word))))
}

// Editorial references only. The public reports below establish each original
// link, not current availability, machine compatibility or redistribution rights.
export const makerModels = [
  [
    'https://makerworld.com.cn/zh/models/1018417-ji-jie-feng-ge-shou-na-he-ke-dui-die',
    '叠放收纳盒',
    '收纳',
    '先试单层再配套',
    'https://sspai.com/post/105458',
  ],
  [
    'https://makerworld.com.cn/zh/models/1504594-buckets-ke-dui-die-shou-na-he-wu-xu-zhi-cheng',
    '小物分类筐',
    '收纳',
    '按抽屉内宽选尺寸',
    'https://sspai.com/post/105458',
  ],
  [
    'https://makerworld.com.cn/zh/models/631847-dai-hua-gai-de-da-qia-pian-he',
    '滑盖卡片盒',
    '收纳',
    '核卡片包边和滑动余量',
    'https://sspai.com/post/105458',
  ],
  [
    'https://makerworld.com.cn/zh/models/434473#profileId-349851',
    '便携手机架',
    '支架',
    '含手机壳厚度',
    'https://www.bilibili.com/video/BV1xxYxeoE12/',
  ],
  [
    'https://makerworld.com.cn/zh/models/2658129-zhe-die-shou-ji-zhi-jia-2#profileId-3072255',
    '双折手机架',
    '支架',
    '查转轴所需间隙',
    'https://3dgo.app/models/makerworld/1562669',
  ],
  [
    'https://makerworld.com.cn/zh/models/1665400-jian-yue-zhong-li-gua-gou#profileId-1828503',
    '重力挂钩',
    '家居',
    '仅作轻物试装，无承重承诺',
    'https://3dgo.app/models/makerworld/2593511',
  ],
  [
    'https://makerworld.com/en/models/1275532-filament-calibration-cube-20x20x20mm',
    '耗材测试方块',
    '校准',
    '比较表面和尺寸',
    'https://cults3d.com/en/3d-model/tool/filament-calibration-cube-20x20x20mm',
  ],
  [
    'https://makerworld.com/en/models/1714008-sd-card-usb-stick-holder',
    '存储卡与 U 盘座',
    '桌面',
    '先量接口外壳',
    'https://blog.adafruit.com/?p=657963',
    'MakerDennis',
  ],
  [
    'https://makerworld.com/en/models/1387016-stair-step-shelf',
    '桌面阶梯架',
    '桌面',
    '核对每层搁置深度',
    'https://blog.adafruit.com/?p=630868',
    'bzioo',
  ],
  [
    'https://makerworld.com/en/models/2368750-pegboard-pencil-holder',
    '洞洞板笔筒',
    '桌面',
    '先量孔距与板厚',
    'https://blog.adafruit.com/2026/02/19/pegboard-pencil-holder-3dthursday-3dprinting/',
    'user_3950642260',
  ],
  [
    'https://makerworld.com/en/models/692002',
    '多尺寸封袋夹',
    '家居',
    '核对夹口厚度',
    'https://blog.adafruit.com/2025/02/06/bag-clip-multiple-sizes-3dthursday-3dprinting/',
    'MatthewGhost',
  ],
  [
    'https://makerworld.com/en/models/809931-crunch-saver-clip-the-ultimate-food-clip',
    '零食袋封口夹',
    '家居',
    '仅夹外包装',
    'https://blog.adafruit.com/2026/10/29/crunch-saver-clip-3dthursday-3dprinting/',
    'Rob_the_giant',
  ],
  [
    'https://makerworld.com/en/models/1087279-small-smartphone-stand-print-in-place-design#profileId-1969996',
    '折叠手机座',
    '支架',
    '检查转轴间隙',
    'https://www.patreon.com/mgm86/posts/model-update-177914020',
    'mgm86',
  ],
  [
    'https://makerworld.com/en/models/1005415-soldering-cable-holder-print-in-place',
    '线材定位夹',
    '工具',
    '先核线径，远离热源',
    'https://blog.adafruit.com/?p=657581',
  ],
].map(([url, title, category, description, source, author]) => ({
  ...parseMakerLink(url, title),
  category,
  description,
  source,
  author,
}))

// Retain only explicit bookmarks and small IDs. Read back user-pasted links
// through the same parser, even if a browser extension altered saved storage.
const keyFor = (id) =>
  typeof id === 'string' && /^[a-f0-9]{32}$/.test(id) ? 'printroom:workshop:v1:' + id : null
const ids = (value, limit) =>
  Array.isArray(value)
    ? [...new Set(value.filter((id) => typeof id === 'string' && /^[\w-]{1,96}$/.test(id)))].slice(0, limit)
    : []
function bookmarks(state) {
  const unique = new Map()
  if (Array.isArray(state?.links)) {
    for (const entry of state.links) {
      const item = parseMakerLink(entry?.url, entry?.title)
      if (item && !unique.has(item.id)) unique.set(item.id, item)
      if (unique.size >= 100) break
    }
  }
  return {
    favorites: ids(state?.favorites, 128),
    recent: ids(state?.recent, 30),
    links: [...unique.values()],
  }
}

const lifetime = 30 * 24 * 60 * 60 * 1000
function deviceCopy(key, options) {
  if (!key) return null
  try {
    const local = options.local ?? globalThis.localStorage
    const raw = local?.getItem(key)
    if (!raw || raw.length > 300000) return null
    const data = JSON.parse(raw)
    const now = options.now ?? Date.now()
    if (
      data?.owner !== key ||
      data.remember !== true ||
      !Number.isSafeInteger(data.savedAt) ||
      data.savedAt > now ||
      ![data.links, data.favorites, data.recent].every(Array.isArray)
    )
      return null
    if (now - data.savedAt >= lifetime) {
      local.removeItem(key)
      return null
    }
    return data
  } catch {
    return null
  }
}

export function remembersWorkshop(historyId, options = {}) {
  return Boolean(deviceCopy(keyFor(historyId), options))
}

export function loadWorkshop(historyId, options = {}) {
  const key = keyFor(historyId)
  const device = deviceCopy(key, options)
  if (device) return bookmarks(device)
  try {
    const raw = key && (options.session ?? globalThis.sessionStorage)?.getItem(key)
    if (raw && raw.length <= 300000) {
      const data = JSON.parse(raw)
      if (data?.owner === key) return bookmarks(data)
    }
  } catch {
    // Corrupt data and blocked storage must not prevent browsing.
  }
  return bookmarks()
}

function write(key, state, remember, options) {
  const { favorites, recent, links } = bookmarks(state)
  const clean = { owner: key, favorites, recent, links: links.map(({ url, title }) => ({ url, title })) }
  if (remember) {
    const local = options.local ?? globalThis.localStorage
    local.setItem(key, JSON.stringify({ ...clean, remember: true, savedAt: options.now ?? Date.now() }))
  } else {
    const session = options.session ?? globalThis.sessionStorage
    if (favorites.length || recent.length || links.length) session.setItem(key, JSON.stringify(clean))
    else session.removeItem(key)
  }
}

// Ordinary activity must never opt in, including a stale tab after opt-out.
export function saveWorkshop(historyId, state, remember = false, options = {}) {
  const key = keyFor(historyId)
  if (!key || remembersWorkshop(historyId, options) !== remember) return false
  try {
    write(key, state, remember, options)
    return true
  } catch {
    return false
  }
}

export function setWorkshopRetention(historyId, state, enabled, options = {}) {
  const key = keyFor(historyId)
  if (!key || typeof enabled !== 'boolean') return false
  try {
    if (!enabled) {
      // Forget the persistent copy even if session storage is unavailable.
      const local = options.local ?? globalThis.localStorage
      local.removeItem(key)
    }
    write(key, state, enabled, options)
    if (enabled) {
      const session = options.session ?? globalThis.sessionStorage
      session?.removeItem(key)
    }
    return true
  } catch {
    return false
  }
}
