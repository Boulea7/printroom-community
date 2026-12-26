// Original titles remain visible. These Chinese search hints are navigation aids,
// not a translation of Smithsonian metadata or a taxonomic identification.
const themes = [
  ['航天', /^Chandra X-ray Observatory/i, '钱德拉 X 射线望远镜', '卫星 天文台 太空 太空望远镜 钱德拉望远镜'],
  ['天文', /^Crab Nebula/i, '蟹状星云'],
  ['航天', /^Hatch, Crew, Apollo 11/i, '阿波罗 11 号舱门', '飞船 太空 舱盖 阿波罗舱门 阿波罗十一号'],
  ['历史', /^Carnegie Mansion/i, '卡内基宅邸', '建筑 房屋'],
  ['海洋', /^Potamon/i, '蟹钳鞋饰', '螃蟹'],
  ['天文', /^Supernova 1987A$/i, '超新星 1987A'],
  ['天文', /^Tycho/i, '第谷超新星遗迹'],
  ['天文', /^(U Scorpii|V745 SCO|DG Tau|IC 443)/i, ''],
  ['动物', /^Globicephala/i, '领航鲸骨骼', '鲸鱼'],
  ['动物', /^White-tailed Deer/i, '白尾鹿骨骼'],
  ['动物', /^Geochelone/i, '陆龟', '乌龟'],
  ['海洋', /^Linckia/i, '海星'],
  ['海洋', /^Phyllopteryx/i, '海龙'],
  ['海洋', /^Carcharhinus/i, '鲨鱼'],
  ['海洋', /^Lopholithodes/i, '螃蟹'],
  ['海洋', /^Mantis shrimp/i, '螳螂虾', '皮皮虾'],
  ['海洋', /^Panulirus/i, '龙虾'],
  ['海洋', /^Cypraecassis/i, '海螺', '贝壳'],
  ['海洋', /^Diodon/i, '刺鲀', '鱼'],
  ['海洋', /^Lactophrys/i, '箱鲀', '鱼'],
  ['史前', /^Mammuthus/i, '猛犸象', '化石'],
  ['史前', /^Archaeopteryx/i, '始祖鸟', '化石'],
  ['史前', /^Eubrontes/i, '恐龙足迹', '脚印 化石'],
  ['史前', /^(Climactichnites|Stegomastodon|Genus indet)/i, '', '化石'],
  ['动物', /^Elephas/i, '亚洲象', '大象'],
  ['植物', /^Phalaenopsis/i, '蝴蝶兰', '兰花'],
  ['植物', /^(Vanda|Encyclia|Phragmipedium)/i, '兰花'],
  ['历史', /^Girl Skating/i, '滑冰少女', '雕塑'],
  ['历史', /^Portable desk/i, '杰斐逊便携书桌', '独立宣言'],
  [
    '珊瑚',
    /^(Seriatopora|Meandrina|Astraea|Diploastrea|Merulina|Madrepora|Sideropora|Favia|Tubipora|Pocillopora|Leptoseris|Diploria|Manopora|Acropora|Herpetolithus|Pseudodiploria|Echinopora|Pavonia|Porites|Gemmipora|Distichopora|Goniastrea|Corallium|Stylaster|Heliopora|Crypthelia|Leiopathes|Psammocora|Millepora|Goniopora|Scolymia|Montipora)\b/i,
    '',
    '海洋 coral',
  ],
]

export function describe(item) {
  const [category, , label, words = ''] = themes.find(([, test]) => test.test(item.title)) || ['其他']
  // The upstream index includes deer forelimb records whose filenames say
  // whale or jaw. Preserve both labels and ask the user to compare the mesh.
  const mismatch =
    /^White-tailed Deer: Forelimb/i.test(item.title) && /whale|mandible|skull|jaw/i.test(item.filename)
  const name = mismatch ? '骨骼标本 · 待核对' : label || item.title
  const variant = [
    [/: CAD Model$/i, 'CAD'],
    [/_skull_/i, '头骨'],
    [/_(?:mandible|jaw)_/i, '下颌'],
    [/_forelimb_/i, '前肢'],
    [/-modeled-cut\.zip$/i, '分件'],
    [/-modeled-uncut\.zip$/i, '整件'],
    [/-original\.zip$/i, '原版'],
  ].find(([pattern]) => pattern.test(item.title) || pattern.test(item.filename))?.[1]
  const detail = variant && !mismatch ? name + ' · ' + variant : name
  const search = [category, words, detail, item.title, item.filename, item.object, item.id]
    .join(' ')
    .normalize('NFKC')
    .toLowerCase()
  return {
    ...item,
    name: detail,
    mismatch,
    category,
    search: search + ' ' + search.replace(/\s+/gu, ''),
    source: 'https://3d.si.edu/object/3d/' + item.object,
    kind: 'smithsonian',
  }
}

export function findItems(items, query, category) {
  const terms = query.normalize('NFKC').trim().toLowerCase().split(/\s+/u)
  return items.filter(
    (item) => (!category || category === item.category) && terms.every((word) => item.search.includes(word)),
  )
}

export async function loadMesh(item, part, signal) {
  const response = await fetch('/api/open-catalog/file', {
    method: 'POST',
    body: JSON.stringify({ id: item.id, part: part?.id }),
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    mode: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(160000)]),
  })
  const mime = response.headers.get('content-type')?.split(';')[0]
  if (mime === 'application/json') {
    const { error, parts } = await response.json()
    if (response.ok && parts?.length > 1) return { parts }
    throw Error(error || '加载失败，请重新获取目录。')
  }
  const dimensions = response.headers.get('x-printroom-dimensions')?.split(',').map(Number)
  if (
    !response.ok ||
    mime !== 'model/stl' ||
    dimensions?.length !== 3 ||
    !dimensions.every((n) => Number.isFinite(n) && n > 0)
  )
    throw Error('未收到有效尺寸，请重新加载模型。')
  const bytes = await response.arrayBuffer()
  signal.throwIfAborted()
  const triangles = bytes.byteLength >= 134 && new DataView(bytes).getUint32(80, true)
  if (!triangles || bytes.byteLength !== 84 + 50 * triangles || bytes.byteLength > 80 * 1048576)
    throw Error('预览数据不完整，请重试。')
  const suffix = part
    ? part.name
        .split('/')
        .pop()
        .replace(/\.stl$/i, '')
    : item.id.slice(0, 8)
  const name = [item.name.slice(0, 32), suffix.slice(-32)].join(' - ') + '.stl'
  return {
    file: new File([bytes], name, { type: 'model/stl' }),
    model: {
      id: 'museum:' + item.id + ':' + (part?.id || ''),
      dimensions,
      triangles,
      name,
      readWorkshopBytes: () => bytes,
    },
  }
}
