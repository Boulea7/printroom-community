import test from 'node:test'
import assert from 'node:assert/strict'
import { libraryMatches, stockSummary, workspaceMatches } from '../src/room-search.mjs'
import { draftModel, transferPreferences, chatHandoff, submissionMemory } from '../src/task-preferences.mjs'
import { searchText, materialTerms, materialMatch } from '../src/search-terms.mjs'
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
