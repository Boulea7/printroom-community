import test from 'node:test'
import assert from 'node:assert/strict'
import { libraryMatches, stockSummary, workspaceMatches } from '../src/room-search.mjs'
import { draftModel, transferPreferences, chatHandoff, submissionMemory } from '../src/task-preferences.mjs'
import { filaments } from '../src/filaments.mjs'
import { searchText, materialTerms, materialMatch, filterReferences } from '../src/search-terms.mjs'
import { h3cName, h3cPreset, h3cProfile, h3cSeries, hotendPath, hotendRoute } from '../src/h3c-materials.mjs'
import { guideTopics } from '../src/guides/topics.mjs'
import { h3c } from '../src/catalog.mjs'
import { matchesStock } from '../src/material-filter.mjs'
import { localModels } from '../src/workshop/catalog.mjs'
import { makerModels } from '../src/workshop/makerworld.mjs'
import { searchModels, workshopRoute } from '../src/workshop/search.mjs'

const models = [
  { id: 'a1800000', name: '零件.stl', format: 'stl', dimensions: [80, 60, 32] },
  { id: 'a2800000', name: '零件.stl', format: 'stl', dimensions: [68, 46, 22] },
]
const catalog = { searchModels, matchesStock, items: [...localModels, ...makerModels] }

test('global and library search disambiguate identical filenames by ID or spoken dimensions', () => {
  for (const q of [
    '零件 type:stl #a28',
    '68 × 46 × 22 mm',
    '６８毫米乘４６毫米乘２２毫米',
    '68乘以46乘以22',
  ]) {
    assert.deepEqual(libraryMatches(models, q), [models[1]])
    const [hit] = workspaceMatches(q, { models }, null)
    assert.equal(hit.route, 'models')
    assert.deepEqual(hit.state, { libraryModelId: 'a2800000' })
  }
  assert.equal(libraryMatches(models, '零件').length, 2)
  assert.deepEqual(libraryMatches(models, 'type:obj'), [])
})

test('empty searches and active task matches do not expose other users or history', () => {
  const jobs = [
    { own: false, position: 1, id: 'a0', title: '私人测试 1' },
    { own: true, position: 2, id: 'b1', title: '私人测试 2', settings: { notes: 'only in form' } },
    { own: true, position: null, id: 'c2', title: '私人测试 3' },
  ]
  assert.deepEqual(workspaceMatches(' ', { jobs, models }, catalog), [])
  const result = workspaceMatches('私人测试', { jobs }, catalog)
  assert.equal(result.length, 1)
  assert.equal(result[0].route, 'queue')
  assert.deepEqual(result[0].state, { jobId: 'b1' })
  assert.ok(!JSON.stringify(result).includes('only in form'))
  assert.deepEqual(result, workspaceMatches('#b1', { jobs }, null))
})

test('catalog results open only in-site detail pages with public IDs', () => {
  for (const item of [localModels[0], makerModels[0]]) {
    const query = item.url || item.title
    const hit = workspaceMatches(query, {}, catalog).find((h) => h.key === 'workshop:' + item.id)
    assert.ok(hit.route.startsWith('workshop?id='))
    assert.deepEqual(workshopRoute('#' + hit.route), { section: 'all', id: item.id, query: '' })
    assert.equal(hit.state, undefined)
    assert.equal(hit.route.includes(query), false)
  }
})

test('spoken non-PLA material lookup keeps the exact SKU and pending amount', () => {
  const base = {
    material: 'PLA Basic',
    color: '黑',
    id: 'b',
    diameter: 1.75,
    rolls: 1,
    grams: 1000,
    verified: false,
  }
  const flex = { ...base, material: 'TPU 75A', diameter: 2.85, id: 't', available: false }
  const result = workspaceMatches('非 P L A', { materials: [base, flex] }, catalog).filter(
    (hit) => hit.route === 'materials',
  )
  assert.equal(result.length, 1)
  assert.deepEqual(result[0].state, {
    materialId: 't',
    materialQuery: '黑',
    materialSeries: 'TPU 75A',
    materialDiameter: 2.85,
  })
  assert.equal(result[0].detail, '料槽不适配 · 待验收约 1 kg')
})

test('aggregate stock does not imply a single roll or immediate readiness', () => {
  assert.equal(
    stockSummary({ grams: 1200, verifiedG: 200, pendingG: 1000, verifiedRolls: 2, maxVerifiedRollG: 125 }),
    '已验收 200 g · 单卷最多 125 g · 待验收约 1 kg',
  )
  assert.equal(stockSummary({ grams: 400, verified: true, rolls: 2 }), '已验收 400 g · 单卷余量未知')
  assert.equal(stockSummary({ grams: 0, verified: true, rolls: 0 }), '无余量')
})

test('switching models preserves explicit privacy and shipping without old settings, notes or source', () => {
  assert.deepEqual(
    transferPreferences({ delivery: 'shipping', private: true, draft: { private: false, title: 'old' } }),
    { delivery: 'shipping', private: true },
  )
  assert.deepEqual(
    transferPreferences({
      settings: { scale: 450 },
      draft: { private: true, notes: 'old', delivery: 'shipping', durationMin: 160 },
    }),
    { delivery: 'shipping', private: true },
  )
  assert.deepEqual(transferPreferences(), { delivery: 'pickup', private: false })
  const original = { ...models[0], source: { kind: 'local', id: 'duo' } }
  assert.deepEqual(draftModel(original), models[0])
  assert.equal(original.source.id, 'duo')
})

test('only a visibly attached home draft may transfer settings into a chat', () => {
  const prior = {
    model: { ...models[1], source: { id: 'owner only' } },
    draft: { private: true, delivery: 'shipping', title: 'draft' },
    settings: { materialIds: ['a'], scale: 125 },
    jobId: 'unrelated',
  }
  const chatDraft = { text: '这个模型能打吗？', provider: 'local' }
  const carried = chatHandoff(prior, chatDraft, true)
  assert.deepEqual(carried.model, models[1])
  assert.deepEqual(carried.settings, prior.settings)
  assert.deepEqual(carried.draft, prior.draft)
  assert.ok(!('jobId' in carried))
  const file = { name: 'other.stl' }
  assert.deepEqual(chatHandoff(prior, chatDraft, false), { private: true, delivery: 'shipping', chatDraft })
  assert.deepEqual(chatHandoff(prior, { ...chatDraft, file }, true), {
    private: true,
    delivery: 'shipping',
    chatDraft: { ...chatDraft, file },
  })
})

test('search understands spoken model names, scales and filenames without rewriting a plain noun', () => {
  for (const [query, expected] of [
    ['零件', '零件'],
    ['X 零件', 'x 零件'],
    ['第一次提交', '第一次提交'],
    ['二三毫米', '二三毫米'],
    ['H 三 C', 'h3c'],
    ['拓猪哈三C', '拓竹h3c'],
    ['A M S 三 H', 'ams3h'],
    ['八号头', '8号'],
    ['喷咀零点四毫米', '喷嘴0.4mm'],
    ['TPU 七 十 五 A', 'tpu75a'],
    ['T P U 七 五 A', 'tpu75a'],
    ['TPU九五 A', 'tpu95a'],
    ['TPU 九十五 A', 'tpu95a'],
    ['P E T G', 'petg'],
    ['非 P L A', '非pla'],
    ['Maker Word', 'makerworld'],
  ])
    assert.equal(searchText(query), expected)
  for (const query of ['六十八乘四十六乘二十二', '六十八毫米 乘以 四十六毫米 乘以 二十二毫米']) {
    assert.deepEqual(libraryMatches(models, query), [models[1]])
  }
  const workshop = guideTopics(h3c).find((t) => t.id === 'workshop')
  assert.equal(workshop.action[1], 'workshop')
  assert.ok(workshop.intro.includes('MakerWorld'))
})

test('material queries respect spoken exclusions and exact filament paths even in a cross-reference', () => {
  const stock = [
    { material: 'PLA Basic', diameter: 1.75, color: '黑' },
    { material: 'TPU 75A', diameter: 2.85, color: '黑' },
    { material: 'TPU 95A', diameter: 1.75, color: '灰' },
  ]
  for (const [query, result] of [
    ['二 点 八 五 毫米', [stock[1]]],
    ['T P U 七 十 五 A', [stock[1]]],
    ['非 P L A 一點七五毫米', [stock[2]]],
    ['不要 t p u', [stock[0]]],
    ['2.85 mm T P U', [stock[1]]],
    ['T P U 线径二点八五', [stock[1]]],
    ['黑色 1.75mm', [stock[0]]],
    ['11.75 mm', []],
  ])
    assert.deepEqual(
      stock.filter((m) => matchesStock(m, query)),
      result,
      query,
    )
  assert.equal(materialMatch(stock[1], '禁用普通1.75mm料路', materialTerms('一 点 七 五 毫米')), false)
  assert.equal(materialMatch(stock[1], '禁用普通1.75mm料路', materialTerms('二点八五')), true)
})

test('spoken workshop references preserve the original URL checks and selected catalog profile', () => {
  const query = '找下 Maker Word 上的手机架'
  const hits = workspaceMatches(query, {}, catalog)
  assert.ok(hits.some((item) => item.route === 'workshop?id=mw-cn-434473-349851'))
  assert.ok(hits.every((item) => item.hint === 'MakerWorld'))
  const invalid = 'https://makerword.com.cn/zh/models/434473'
  assert.equal(searchText(invalid), invalid)
  assert.deepEqual(workspaceMatches(invalid, {}, catalog), [])
})

test('mounting an untouched form leaves no submission in memory, including on a custom printer', () => {
  for (const nozzle of [0.2, 0.4]) {
    const defaults = {
      nozzle,
      layerHeight: Math.min(nozzle * 0.8, 0.2),
      supports: false,
      materialIds: [],
      notes: '',
    }
    const settings = { ...defaults, materialIds: [] }
    const draft = { title: '', delivery: 'pickup', private: false, durationMin: '' }
    const remember = (changed, intent) =>
      submissionMemory(null, { ...settings, ...changed }, { ...draft, ...intent }, defaults)
    assert.deepEqual(remember(), {})
    for (const change of [
      { title: 'label' },
      { durationMin: 60 },
      { delivery: 'shipping' },
      { private: true },
    ]) {
      assert.deepEqual(remember({}, change).draft, { ...draft, ...change })
    }
    for (const change of [
      { materialIds: ['red'] },
      { supports: true },
      { notes: 'draft only' },
      { layerHeight: 0.12 },
    ]) {
      assert.deepEqual(remember(change).settings, { ...settings, ...change })
    }
    const model = { id: 'a', name: 'part.stl', source: { author: 'hidden' } }
    assert.deepEqual(submissionMemory(model, settings, draft, defaults).model, { id: 'a', name: 'part.stl' })
  }
})

test('H3C first-run checklist distinguishes the bottom foam from shipping restraints', () => {
  const operator = (device) => guideTopics(device).find((t) => t.id === 'operator')
  const { checks, links } = operator(h3c)
  const before = checks.findIndex((s) => s.includes('保留热床底部'))
  const after = checks.findIndex((s) => /首次校准完成后.*取出热床底部/.test(s))
  const sample = checks.findIndex((s) => s.includes('先打单色'))
  assert.ok(before >= 0 && after > before && sample > after)
  assert.ok(links.some(([, url]) => url.includes('BV1vN4V6hE4e/?t=372')))
  assert.ok(links.some(([, url]) => url.includes('BV1vP4V6wEiB')))
  const other = operator({ ...h3c, id: 'local', model: 'Local', support: 'generic' })
  assert.doesNotMatch([...other.checks, ...other.links.flat()].join(' '), /H3C|热床底部|bilibili/)
})

test('排除系列时支持具体硬度和子系列，参考描述不覆盖真实材料', () => {
  const stock = ['PLA Basic', 'TPU 75A', 'PLA Palette', 'TPU 95A HF'].map((material, i) => ({
    material,
    color: i === 2 ? '青' : '黑',
    diameter: i === 1 ? 2.85 : 1.75,
  }))
  const matches = (q) => stock.filter((row) => matchesStock(row, q)).map((r) => r.material)
  for (const q of ['不含 TPU', '非 T P U', '除了 TPU 以外', 'non-tpu']) {
    assert.deepEqual(matches(q), ['PLA Basic', 'PLA Palette'], q)
  }
  assert.deepEqual(matches('不含 PETG 的黑色'), ['PLA Basic', 'TPU 75A', 'TPU 95A HF'])
  assert.deepEqual(matches('不要 PLA Basic'), ['TPU 75A', 'PLA Palette', 'TPU 95A HF'])
  assert.deepEqual(matches('不要 TPU 七十五 A，黑色'), ['PLA Basic', 'TPU 95A HF'])
  assert.deepEqual(matches('黑色 非 T P U 九 五 A'), ['PLA Basic', 'TPU 75A'])
  assert.deepEqual(matches('排除 PLA，非 T P U 95A HF'), ['TPU 75A'])
  assert.deepEqual(matches('非 PLA 不要 TPU'), [])
  assert.deepEqual(matches('TPU 不要 TPU'), [])
  assert.deepEqual(matches('黑色TPU七十五A'), ['TPU 75A'])
  assert.equal(materialMatch(stock[0], '请勿混装tpu75a', materialTerms('TPU 75A')), false)
  assert.equal(materialMatch(stock[1], '与tpu95a不同', materialTerms('TPU 95A')), false)
})

const languageRows = [
  'PLA Basic',
  'PLA Basic',
  'PLA+',
  'PLA-CF',
  'TPU 75A',
  'TPU 95A HF',
  'PETG HF',
  'PETG CF',
].map((material, i) => ({
  id: 'F0' + (i + 1),
  orderId: 'D01',
  material,
  color: i === 0 ? '蓝' : '黑',
  diameter: i === 4 ? 2.85 : 1.75,
  code: 'AB01',
  hex: '#285175',
}))
const findStockIds = (q) => languageRows.filter((row) => matchesStock(row, q)).map((r) => r.id)

test('中文颜色和系列可连写，排除列表不能变成正选', () => {
  for (const q of ['蓝色 PLA Basic', '蓝色的Ｐ Ｌ Ａ Basic。', 'PLA-Basic蓝色'])
    assert.deepEqual(findStockIds(q), ['F01'], q)
  for (const q of ['黑色，不要 TPU', '黑色，不要用 T P U。', '黑色，别用ＴＰＵ！'])
    assert.deepEqual(findStockIds(q), ['F02', 'F03', 'F04', 'F07', 'F08'], q)
  for (const q of [
    '黑色，不要 TPU、PETG',
    '黑色排除 TPU 和 PETG',
    '黑色，除了TPU及PETG以外',
    '黑色，non-TPU and PETG',
    '黑色，不要 TPU 以及 PETG',
  ])
    assert.deepEqual(findStockIds(q), ['F02', 'F03', 'F04'], q)
  assert.deepEqual(findStockIds('排除 PLA，T P U 七五 A'), ['F05'])
  assert.deepEqual(findStockIds('黑色，不要 TPU 七十五 A、PETG 和 PLA Basic'), ['F03', 'F04', 'F06'])
})

test('带加号、连字符或空格的系列可单独选取和排除', () => {
  assert.deepEqual(findStockIds('ＰＬＡ＋黑色'), ['F03'])
  assert.deepEqual(findStockIds('黑色，排除 PLA+、TPU、PETG'), ['F02', 'F04'])
  for (const q of ['PLA CF', 'PLA-CF', 'PLA‑CF']) {
    assert.deepEqual(findStockIds(q), ['F04'], q)
    assert.deepEqual(findStockIds('黑色 PLA 不要 ' + q), ['F02', 'F03'], q)
  }
  assert.deepEqual(findStockIds('PETG 不要 PETG-CF'), ['F07'])
  assert.deepEqual(findStockIds('非 PLA+'), ['F01', 'F02', 'F04', 'F05', 'F06', 'F07', 'F08'])
  assert.deepEqual(findStockIds('PETG-HF'), ['F07'])
})

test('用结构化线径筛选，喷嘴、色号和日期不会命中线径', () => {
  for (const q of ['线径为２．８５毫米', 'TPU 七五 A 两点八五毫米', '线径:2.850mm'])
    assert.deepEqual(findStockIds(q), ['F05'], q)
  for (const q of ['0.4 喷嘴', '2026.12.85', '#285175 0.4mm', 'AB01 0.4', '1.75mm 2.85mm'])
    assert.deepEqual(findStockIds(q), [], q)
})

test('参考资料按实际系列与线径筛选，警示文字不当作适用规格', () => {
  const ids = (q) => filterReferences(filaments, q).map((f) => f.id)
  for (const q of ['PLA Basic', 'Pla-BASIC', 'Ｐ Ｌ Ａ　Ｂａｓｉｃ'])
    assert.deepEqual(ids(q), ['pla-basic'], q)
  for (const q of ['TPU 七五 A', '2.85 mm', '线径为二点八五毫米', 'T P U 75A'])
    assert.deepEqual(ids(q), ['tpu-75a'], q)
  assert.deepEqual(
    ids('1.75 mm'),
    filaments.filter((f) => f.diameter === 1.75).map((f) => f.id),
  )
  assert.deepEqual(ids('TPU 1.75 mm'), ['tpu-95a', 'tpu-95a-hf', 'tpu-for-ams'])
  assert.deepEqual(ids('TPU 95A HF'), ['tpu-95a-hf'])
  assert.deepEqual(ids('PLA CF'), ['pla-cf'])
  assert.deepEqual(ids('PETG HF'), ['petg-hf'])
  assert.deepEqual(ids('T P U 9 5 A'), ['tpu-95a', 'tpu-95a-hf'])
  assert.deepEqual(
    ids('非 PC'),
    filaments.filter((f) => f.family !== 'PC').map((f) => f.id),
  )
  assert.equal(ids('不要 PC、PA').length, filaments.length - 3)
  assert.deepEqual(ids('PA6 CF'), ['pa6-cf'])
  assert.deepEqual(ids('PA 不要 PA6-CF'), ['pa6-gf'])
  assert.equal(matchesStock({ color: '青', material: 'PLA Palette' }, '非 PA'), true)
  assert.deepEqual(
    ids('非 PLA'),
    filaments.filter((f) => f.family !== 'PLA').map((f) => f.id),
  )
  assert.deepEqual(
    ids('不要 PLA、TPU 和 PETG'),
    filaments.filter((f) => !['PLA', 'TPU', 'PETG'].includes(f.family)).map((f) => f.id),
  )
})

test('The hotend guide has stable, distinct, public links and stays scoped to the configured H3C', () => {
  const other = { ...h3c, id: 'manual', support: 'manual' }
  assert.ok(guideTopics(h3c).some((t) => t.id === 'hotends'))
  assert.ok(!guideTopics(other).some((t) => t.id === 'hotends'))
  assert.equal(h3cSeries.length, 46)
  assert.equal(new Set(h3cSeries.map(hotendPath)).size, h3cSeries.length)
  for (const name of h3cSeries) {
    assert.equal(h3cName(name), name)
    assert.deepEqual(hotendRoute(hotendPath(name)), { topic: 'hotends', material: name })
    assert.equal(h3cProfile(name, other), undefined)
  }
  for (const input of [undefined, null, '未收录的卷标', 'TPU 98A', 'PLA Silk+++']) {
    assert.equal(h3cName(input), undefined)
    assert.equal(hotendPath(input), '#guide?hotend=all')
  }
  for (const link of [
    '#guide?hotend=tpu-75a&name=private',
    '#guide?hotend=pla-silk#other',
    '#guide?hotend=PLA',
    '#guide?hotend=',
    'https://example.com/#guide?hotend=tpu-75a',
    null,
  ])
    assert.equal(hotendRoute(link), undefined)
  assert.equal(hotendPath('PLA Silk+'), '#guide?hotend=pla-silk-plus')
  assert.equal(hotendPath('TPU７５ａ'), '#guide?hotend=tpu-75a')
  assert.equal(h3cPreset('TPU 85A', 1.75), 'TPU 85A')
  assert.equal(h3cPreset('TPU-90A', 2.85), 'Generic TPU')
  assert.equal(h3cPreset('TPU-75A', 2.85), 'TPU 75A')
})

test('Feeding, HF hotends and the dedicated head use separate source columns', () => {
  const data = (name) => h3cProfile(name, h3c)
  const levels = (name) => data(name).feeds.map((x) => x.level)
  assert.deepEqual(levels('PLA Silk Dual Color'), [])
  assert.deepEqual(levels('TPU for AMS'), ['ok', 'ok', 'ok'])
  assert.deepEqual(levels('TPU 75A'), ['blocked', 'ok', 'caution'])
  assert.deepEqual(levels('PPA-CF'), ['blocked', 'caution', 'ok'])
  assert.deepEqual(levels('PLA Glow'), ['caution', 'caution', 'ok'])
  for (const name of h3cSeries) {
    const profile = data(name)
    assert.equal(profile.hotends.length, 3)
    assert.equal(profile.feeds.length, name === 'PLA Silk Dual Color' ? 0 : 3)
    assert.ok(profile.hotends.every((h) => h.choices.length === 4))
    const [standard, hf, direct] = profile.hotends.map((h) => h.choices.map((n) => n.level))
    assert.equal(hf[0], 'absent')
    assert.deepEqual(direct, ['absent', ...Array(3).fill(profile.diameter === 2.85 ? 'ok' : 'blocked')])
    if (profile.diameter === 2.85) assert.deepEqual(standard, ['blocked', 'blocked', 'blocked', 'blocked'])
    if (['TPU 90A', 'TPU 85A'].includes(name))
      assert.deepEqual(hf, ['absent', 'caution', 'caution', 'caution'])
  }
  assert.equal(data('ABS‑GF').hotends[1].choices[1].level, 'ok')
  assert.equal(data('PA6_GF').hotends[1].choices[1].level, 'caution')
})
