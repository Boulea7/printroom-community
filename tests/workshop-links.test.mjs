import { showcaseChecklist } from '../src/workshop/showcase.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  loadWorkshop,
  editWorkshop,
  workshopStorageChanged,
  remembersWorkshop,
  setWorkshopRetention,
  makerModels,
  makerSearch,
  matchesModel,
  parseMakerLink,
  saveWorkshop,
  pendingMaker,
  setPendingMaker,
  sourceRecord,
} from '../src/workshop/makerworld.mjs'

const model = 'https://makerworld.com.cn/zh/models/434473'
const user = 'a'.repeat(32)

test('精选链接保留原站和出处，站点与配置共同确定身份', () => {
  assert.equal(makerModels.length, 48)
  assert.equal(makerModels.filter((m) => m.region === 'cn').length, 31)
  assert.equal(makerModels.filter((m) => m.region === 'global').length, 17)
  assert.equal(new Set(makerModels.map((m) => m.id)).size, makerModels.length)
  for (const entry of makerModels) {
    const parsed = parseMakerLink(entry.url)
    assert.equal(entry.id, parsed.id)
    assert.equal(entry.url, parsed.url)
    assert.equal(new URL(entry.source).protocol, 'https:')
    assert.equal(entry.region, parsed.region)
    assert.equal(entry.profileId, parsed.profileId)
    assert.equal(entry.modelId, parsed.modelId)
    assert.ok(entry.keywords && entry.description)
    assert.equal(entry.file, undefined)
    assert.equal(entry.image, undefined)
    assert.equal(entry.dimensions, undefined)
    assert.equal(entry.material, undefined)
    assert.equal(entry.license, undefined)
  }
  assert.ok(makerModels.some((m) => m.url === model + '#profileId-349851'))
})

test('每件精选均可按名称和原编号找回，文档把原作、配置和出处放在同一行', () => {
  const guide = readFileSync(new URL('../docs/makerworld-sources.md', import.meta.url), 'utf8')
  const rows = guide.split('\n').filter((line) => line.startsWith('| ['))
  assert.equal(rows.length, makerModels.length)
  for (const item of makerModels) {
    for (const term of [item.title, item.modelId, item.profileId, item.author].filter(Boolean))
      assert.ok(matchesModel(item, term), item.title + ' · ' + term)
    const row = rows.find((line) => line.includes('[' + item.title + '](' + item.url + ')'))
    assert.ok(row?.includes('](' + item.source + ')'), item.title)
    assert.ok(row.includes('| ' + (item.profileId || '—') + ' |'))
  }
})

test('链接去掉跟踪参数，保留配置编号，国区与国际站编号互不转换', () => {
  const item = parseMakerLink(model + '?from=search#profileId-349851', '  便携手机架  ')
  assert.equal(item.title, '便携手机架')
  assert.equal(item.url, model + '#profileId-349851')
  assert.equal(item.id, 'mw-cn-434473-349851')
  assert.equal(parseMakerLink(model + '-name/?profileId=349851').id, item.id)
  assert.equal(parseMakerLink(model + '#profileId-349851?from=bili').url, item.url)
  assert.equal(parseMakerLink(model + '#section').url, model)
  assert.notEqual(parseMakerLink(model + '#profileId-2').id, item.id)
  const alt = parseMakerLink('https://www.makerworld.com/en/models/434473#profileId-349851')
  assert.equal(alt.id, 'mw-global-434473-349851')
  assert.equal(alt.url, 'https://makerworld.com/en/models/434473#profileId-349851')
  assert.equal(parseMakerLink(model + '-花盆').url, model + '-' + encodeURIComponent('花盆'))
  assert.equal(parseMakerLink(model + '-花盆').id, parseMakerLink(model).id)
})

test('链接仅接受明确的作品路径，不允许跳转、歧义来源或失真的配置', () => {
  for (const invalid of [
    null,
    {},
    'not a url',
    'http://makerworld.com/en/models/123',
    'https://makerworld.com.example.org/en/models/123',
    'https://@www.makerworld.com/en/models/123',
    'https://@makerworld.com/en/models/123',
    'https://makerworld.com:443/en/models/123',
    'https://makerworld.com:3030/en/models/123',
    'https://makerworld.com/en/models/0',
    'https://makerworld.com/en/search/models?keyword=123',
    'https://makerworld.com/../en/models/123',
    'https://makerworld.com/en/models/0123',
    'https://makerworld.com/en/models/123/redirect',
    model + '-a%2fb',
    model + '-bad%xx',
    model + '-a\\b',
    model + '\n',
    model + '#profileId-0',
    model + '#profileId-567evil',
    model + '#profileId-567?from=bili&profileId=2',
    model + '?profileId=2#profileId-567?from=bili',
    model + '?profileId=2#profileId-3',
    model + '?profileId=2&profileId=3',
    model + '-' + 'x'.repeat(2050),
  ])
    assert.equal(parseMakerLink(invalid), null)
})

test('站外搜索固定目标和关键词，站内跨标题、作者、配置与本地材料匹配', () => {
  const query = '架子 #2 & ?'
  assert.equal(
    makerSearch(query),
    'https://makerworld.com.cn/zh/search/models?keyword=' + encodeURIComponent(query),
  )
  assert.equal(
    makerSearch(query, 'global'),
    'https://makerworld.com/en/search/models?keyword=' + encodeURIComponent(query),
  )
  assert.ok(makerModels.some((item) => matchesModel(item, '国际 u盘 makerdennis')))
  assert.ok(makerModels.some((item) => matchesModel(item, '国区 349851 便携')))
  assert.ok(matchesModel({ title: '花盆', material: 'PLA', dimensions: [42, 52, 38] }, '花盆 pla 42×52'))
  assert.ok(!matchesModel({ title: '花盆' }, '衣架'))
  assert.doesNotThrow(() => makerSearch('\ud800'))
})

test('官方 H3C 展示单列，社区创作与展示不混淆，保留特殊耗材和配件提醒', () => {
  const examples = makerModels.filter((model) => model.category === 'H3C 展示')
  assert.equal(examples.length, 7)
  assert.ok(
    examples.every((model) => model.author && model.source === 'https://bambulab.cn/zh-cn/h3c/showcase'),
  )
  const note = (id) => examples.find((model) => model.modelId === id).description
  assert.match(note('3210394'), /PVA/)
  assert.match(note('3177416'), /机芯/)
  assert.match(note('3197858'), /电机/)
  assert.ok(makerModels.some((model) => model.region === 'global' && matchesModel(model, 'H3C 叠色')))
})

test('听写别名、地区、模型编号和配置编号可交叉搜索，不改写名称或外部搜索词', () => {
  const find = (term) => makerModels.filter((model) => matchesModel(model, term)).map((model) => model.id)
  assert.deepEqual(find('MakerWord 中国站 H 三 C 叠色'), ['mw-cn-3210394'])
  assert.deepEqual(find('H3C叠色相框'), ['mw-cn-3210394'])
  assert.deepEqual(find('校准方块'), ['mw-global-1275532'])
  assert.deepEqual(find('Mac mini M4机架'), ['mw-cn-745950-709073'])
  assert.deepEqual(find('Maker World 国区 #434473'), ['mw-cn-434473-349851'])
  assert.deepEqual(find('國區 手機支架'), find('中国站 phone stand'))
  assert.ok(find('国服手机支架').includes('mw-cn-434473-349851'))
  assert.ok(find('国际站 理線 cable clip').includes('mw-global-1944124'))
  assert.deepEqual(find('cn profileId-531351'), ['mw-cn-598525-531351'])
  assert.deepEqual(find('global #profileId-531351'), [])
  assert.deepEqual(find('双折手机架'), ['mw-cn-2658129-3072255'])
  assert.deepEqual(find('4３4４73'), ['mw-cn-434473-349851'])
  assert.deepEqual(find('#349851'), [])
  assert.deepEqual(find('profileId=434473'), [])
  assert.ok(matchesModel({ title: '斜倚手机架' }, '手机支架'))
  assert.ok(!matchesModel({ title: '斜倚手机架' }, 'MakerWord 手机支架'))
  assert.ok(matchesModel({ title: '样片', dimensions: [42, 52, 38] }, '42 x 52乘38'))
  assert.ok(!matchesModel({ title: '样片', dimensions: [42, 52, 38] }, '42 x 53'))
  const saved = parseMakerLink(model, 'H 三 C 色卡')
  assert.ok(matchesModel(saved, 'H3C 色卡'))
  assert.equal(saved.title, 'H 三 C 色卡')
  assert.equal(new URL(makerSearch('MakerWord H 三 C')).searchParams.get('keyword'), 'MakerWord H 三 C')
})

test('每个账号独立保存收藏和最近记录，只认原始网址和标题，不把任意对象带回 UI', () => {
  const data = new Map()
  const storage = {
    getItem: (key) => data.get(key),
    setItem: (key, value) => data.set(key, value),
    removeItem: (key) => data.delete(key),
  }
  const a = parseMakerLink(model + '#profileId-1', '配置一')
  const b = parseMakerLink(model + '#profileId-2', '配置二')
  const list = Array.from({ length: 200 }, (_, i) => 'item-' + i)
  const state = {
    favorites: [a.id, a.id, b.id, ...list],
    recent: ['', null, {}, 1, ...list],
    links: [
      { ...a, url: model + '?tracking=omit#profileId-1', source: 'omit' },
      a,
      b,
      { url: 'https://example.org' },
      ...list.map((_, i) => ({ url: model + '#profileId-' + (i + 3) })),
    ],
  }
  assert.ok(saveWorkshop(user, state, false, { local: memory(), session: storage }))
  assert.ok(!data.values().next().value.includes('omit'))
  const saved = loadWorkshop(user, { local: memory(), session: storage })
  assert.equal(saved.favorites.length, 128)
  assert.deepEqual(saved.favorites.slice(0, 2), [a.id, b.id])
  assert.deepEqual(saved.recent, list.slice(0, 30))
  assert.equal(saved.links.length, 100)
  assert.deepEqual(saved.links.slice(0, 2), [a, b])
  const empty = { favorites: [], recent: [], links: [] }
  assert.deepEqual(loadWorkshop('b'.repeat(32), { local: memory(), session: storage }), empty)
  assert.ok(!saveWorkshop('', state, false, { local: memory(), session: storage }))
  assert.ok(saveWorkshop(user, empty, false, { local: memory(), session: storage }))
  assert.equal(data.size, 0)
  for (const raw of ['bad', '[]', '{"links":[null]}', ' '.repeat(300001)]) {
    assert.deepEqual(loadWorkshop(user, { local: memory(), session: { getItem: () => raw } }), empty)
  }
  const fail = () => {
    throw new Error('blocked')
  }
  assert.deepEqual(loadWorkshop(user, { local: memory(), session: { getItem: fail } }), empty)
  assert.equal(saveWorkshop(user, state, false, { local: memory(), session: { setItem: fail } }), false)
})

function memory() {
  const entries = new Map()
  return {
    entries,
    getItem: (k) => entries.get(k),
    setItem: (k, v) => entries.set(k, v),
    removeItem: (k) => entries.delete(k),
  }
}

test('仅主动启用会保存到设备，停用移除本机副本，旧标签不能重新启用', () => {
  const options = { local: memory(), session: memory(), now: 100 }
  const state = { favorites: ['duo'], recent: ['duo'], links: [parseMakerLink(model, '手机架')] }
  assert.equal(saveWorkshop(user, state, true, options), false)
  assert.ok(saveWorkshop(user, state, false, options))
  assert.equal(options.local.entries.size, 0)
  assert.ok(setWorkshopRetention(user, state, true, options))
  assert.equal(options.session.entries.size, 0)
  assert.ok(remembersWorkshop(user, options))
  assert.deepEqual(loadWorkshop(user, { ...options, session: memory() }), state)
  assert.ok(!remembersWorkshop('b'.repeat(32), options))
  const [key, raw] = [...options.local.entries][0]
  const foreign = memory()
  foreign.setItem(key.replace(user, 'b'.repeat(32)), raw)
  assert.ok(!remembersWorkshop('b'.repeat(32), { local: foreign }))
  assert.equal(saveWorkshop(user, state, false, options), false)
  assert.ok(setWorkshopRetention(user, state, false, options))
  assert.equal(options.local.entries.size, 0)
  assert.deepEqual(loadWorkshop(user, options), state)
  assert.ok(!saveWorkshop(user, state, true, options))
  assert.equal(options.local.entries.size, 0)
})

test('30 天以最后一次保存为起点，读取不延期，过期自动清理', () => {
  const day = 86400000
  const options = { local: memory(), session: memory(), now: day }
  const state = { favorites: ['duo'], recent: [], links: [] }
  assert.ok(setWorkshopRetention(user, state, true, options))
  options.now = 2 * day
  assert.ok(saveWorkshop(user, state, true, options))
  options.now = 31 * day
  assert.deepEqual(loadWorkshop(user, options), state)
  options.now = 32 * day
  assert.equal(remembersWorkshop(user, options), false)
  assert.equal(options.local.entries.size, 0)
  assert.deepEqual(loadWorkshop(user, options).favorites, [])
  assert.ok(!saveWorkshop(user, state, true, options))
})

test('设备存储故障或篡改时保留可用标签页；只保存规定字段', () => {
  const fail = () => {
    throw Error('blocked')
  }
  const options = { local: memory(), session: memory(), now: 100 }
  const state = {
    favorites: ['duo'],
    recent: [],
    links: [{ url: model + '?tracking=omit', title: 'https://example.org/omit', file: 'omit' }],
    bytes: 'omit',
  }
  assert.ok(setWorkshopRetention(user, state, true, options))
  const [key, raw] = [...options.local.entries][0]
  assert.ok(!raw.includes('omit'))
  assert.ok(!setWorkshopRetention(user, state, false, { ...options, session: { setItem: fail } }))
  assert.equal(options.local.entries.size, 0)
  assert.ok(saveWorkshop(user, state, false, options))
  for (const source of [
    'bad',
    raw.replace('"remember":true', '"remember":false'),
    raw.replace('"savedAt":100', '"savedAt":200'),
  ]) {
    options.local.setItem(key, source)
    assert.ok(!remembersWorkshop(user, options))
    assert.deepEqual(loadWorkshop(user, options).favorites, ['duo'])
  }
  const blocked = { ...options, local: { getItem: fail, setItem: fail } }
  assert.ok(!setWorkshopRetention(user, state, true, blocked))
  assert.deepEqual(loadWorkshop(user, blocked).favorites, ['duo'])
})

test('从原站返回时仅保留所在标签、账号的最近作品编号，不保留本地文件或许可', () => {
  const options = { session: memory(), local: memory() }
  const item = parseMakerLink(model + '#profileId-1', '便携手机架')
  setPendingMaker(user, { ...item, file: 'example.stl', allowed: true }, options)
  assert.deepEqual([...options.session.entries.values()], [item.id])
  assert.equal(options.local.entries.size, 0)
  assert.equal(pendingMaker(user, [item.id], options), item.id)
  assert.equal(pendingMaker(user, [], options), null)
  assert.equal(pendingMaker(user, [item.id], { session: memory() }), null)
  assert.equal(pendingMaker('b'.repeat(32), [item.id], options), null)
  setPendingMaker(user, null, options)
  assert.equal(pendingMaker(user, [item.id], options), null)
  setPendingMaker(user, { ...item, id: 'mw-bad-id' }, options)
  assert.equal(options.session.entries.size, 0)
  const fail = () => {
    throw Error('blocked')
  }
  assert.doesNotThrow(() => setPendingMaker(user, item, { session: { setItem: fail } }))
  assert.equal(pendingMaker(user, [item.id], { session: { getItem: fail } }), null)
})

test('本地来源记录保留作品与配置，移除跟踪字段，不代替作者授权', () => {
  const item = parseMakerLink(model + '#profileId-1', '便携手机架')
  const record = sourceRecord(
    { ...item, url: model + '?from=tracking#profileId-1' },
    { name: 'abc\nxyz.obj' },
    '已联系原作者',
  )
  assert.ok(record.includes(item.url))
  assert.ok(record.includes('已联系原作者'))
  assert.ok(record.includes('授权以原作页为准'))
  assert.ok(!record.includes('tracking'))
  assert.ok(!record.includes('\nxyz'))
  assert.throws(() => sourceRecord({ ...item, url: 'https://example.org' }, { name: 'x.obj' }), /链接/)
})

test('H3C parts list only describes the linked showcase and shared stock, never a print approval', () => {
  const item = (id) => makerModels.find((m) => m.id === 'mw-cn-' + id)
  const status = (id, stock) => showcaseChecklist(item(id), stock).rows.map((row) => row.status)
  assert.equal(makerModels.filter((m) => showcaseChecklist(m, [])).length, 7)
  assert.equal(showcaseChecklist({ ...item(3210394), region: 'global' }, []), null)
  assert.equal(showcaseChecklist({ ...item(3210394), source: null }, []), null)
  assert.equal(showcaseChecklist({ ...item(3210394), id: 'mw-cn-3210394-1' }, []), null)
  assert.match(showcaseChecklist(item(3197858), []).check, /电机/)
  assert.match(showcaseChecklist(item(3177416), []).check, /0\.2.*0\.4.*机芯/)
  const soft = { material: 'TPU 75A', diameter: 2.85, grams: 1000, pendingG: 1000, verifiedG: 0 }
  assert.deepEqual(status(3201189, undefined), ['库存未读取', '库存未读取'])
  assert.deepEqual(status(3201189, [soft]), ['待验收', '未见同款'])
  assert.deepEqual(status(3201189, [{ ...soft, diameter: 1.75 }]), ['未见同款', '未见同款'])
  assert.deepEqual(
    status(3201189, [{ ...soft, material: 'TPU-90A', diameter: 1.75, verifiedG: 3, pendingG: 0 }]),
    ['未见同款', '有已验收余量'],
  )
  const stock = ['青', '品红', '黄', '半透明黑', '白'].map((color) => ({
    material: 'PLA Palette',
    diameter: 1.75,
    grams: 1000,
    verified: true,
    color,
  }))
  assert.deepEqual(status(3210394, stock), ['五色有余量', '未见同款', '未见同款'])
  assert.match(status(3210394, [...stock.slice(0, 4), stock[1]])[0], /未见余量 · 白/)
  stock[0].verified = false
  assert.equal(status(3210394, stock)[0], '1 色待验收')
  assert.equal(status(3210394, [...stock, { material: 'PVA', diameter: 1.75, grams: 0 }])[2], '未见余量')
  assert.equal(
    status(3210394, [
      ...stock,
      { material: 'PLA Basic', diameter: 1.75, color: '青', grams: 1, verified: true },
    ])[0],
    '1 色待验收',
  )
})

test('多页交错收藏、浏览和清空，按账号串行应用，重复收藏不反转', async () => {
  const [a, b] = makerModels
  const keys = []
  let queue = Promise.resolve()
  const locks = {
    request(key, run) {
      keys.push(key)
      return (queue = queue.then(run))
    },
  }
  const options = { local: memory(), session: memory(), now: 100, locks }
  const before = { library: { favorites: [], recent: ['old'], links: [] }, remember: true }
  assert.ok(setWorkshopRetention(user, before.library, true, options))
  const write = (type, id, enabled) => editWorkshop(user, before, { type, id, enabled }, options)
  await Promise.all([
    write('star', a.id, true),
    write('star', b.id, true),
    write('visit', a.id),
    write('visit', b.id),
  ])
  assert.equal(keys.length, 4)
  assert.equal(new Set(keys).size, 1)
  assert.equal(workshopStorageChanged(user, keys[0]), true)
  assert.equal(workshopStorageChanged('b'.repeat(32), keys[0]), false)
  assert.equal(workshopStorageChanged(user, null), true)
  assert.equal(workshopStorageChanged(user, 'other'), false)
  assert.deepEqual(loadWorkshop(user, options), {
    favorites: [b.id, a.id],
    recent: [b.id, a.id, 'old'],
    links: [],
  })
  await write('visit', a.id)
  assert.deepEqual(loadWorkshop(user, options).recent, [a.id, b.id, 'old'])
  await write('star', a.id, true)
  await write('clear')
  await write('star', b.id, false)
  assert.deepEqual(loadWorkshop(user, options), { favorites: [a.id], recent: [], links: [] })
})
test('保留精选别名，移除私链后旧页不会重新置顶', async () => {
  const a = makerModels[0],
    options = { local: memory(), session: memory(), now: 99 }
  const before = { library: { favorites: [a.id], links: [], recent: [] }, remember: true }
  assert.ok(setWorkshopRetention(user, before.library, true, options))
  const apply = (type, item) => editWorkshop(user, before, { type, id: item.id, item }, options)
  const alias = parseMakerLink(a.url, '书房样件')
  const b = parseMakerLink('https://makerworld.com.cn/zh/models/2222444#profileId-361223', '蓝样')
  await apply('save', alias)
  await apply('save', b)
  await apply('visit', a)
  const after = loadWorkshop(user, options)
  assert.deepEqual(after.recent, [a.id, b.id])
  assert.deepEqual(
    after.links.map((x) => x.title),
    ['蓝样', '书房样件'],
  )
  await apply('remove', alias)
  assert.deepEqual(loadWorkshop(user, options).links, [b])
  await apply('remove', b)
  assert.match((await apply('visit', b)).error, /移除/)
  assert.deepEqual(loadWorkshop(user, options), { favorites: [a.id], links: [], recent: [a.id] })
})
test('旧标签页不重启设备保留、不外带临时链接、不恢复过期记录', async () => {
  const local = memory(),
    a = { local, session: memory(), now: 100 },
    b = { ...a, session: memory() }
  const privateTab = {
    library: { favorites: [], links: [parseMakerLink(model, '只留本页')], recent: [] },
    remember: false,
  }
  const empty = { library: { favorites: [], links: [], recent: [] }, remember: false }
  const on = await editWorkshop(user, empty, { type: 'retain', enabled: true }, a)
  const visit = { type: 'visit', id: makerModels[2].id }
  assert.match((await editWorkshop(user, privateTab, visit, b)).error, /变化/)
  assert.equal(JSON.stringify([...local.entries]).includes('只留本页'), false)
  await editWorkshop(user, on, visit, a)
  const off = await editWorkshop(user, on, { type: 'retain', enabled: false }, b)
  assert.equal(off.remember, false)
  assert.deepEqual(off.library.recent, [visit.id])
  assert.match((await editWorkshop(user, on, visit, a)).error, /变化/)
  assert.equal(local.entries.size, 0)
  assert.equal(loadWorkshop(user, a).recent.length, 0)
  assert.deepEqual(loadWorkshop(user, b).recent, [visit.id])
  await editWorkshop(user, empty, { type: 'retain', enabled: true }, a)
  assert.match((await editWorkshop(user, on, visit, { ...b, now: 100 + 30 * 86400000 })).error, /变化/)
  assert.equal(local.entries.size, 0)
})
