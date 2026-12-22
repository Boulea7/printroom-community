import test from 'node:test'
import assert from 'node:assert/strict'
import {
  loadWorkshop,
  remembersWorkshop,
  setWorkshopRetention,
  makerModels,
  makerSearch,
  matchesModel,
  parseMakerLink,
  saveWorkshop,
} from '../src/workshop/makerworld.mjs'

const model = 'https://makerworld.com.cn/zh/models/434473'
const user = 'a'.repeat(32)

test('精选链接保留原站和出处，站点与配置共同确定身份', () => {
  assert.equal(makerModels.length, 14)
  assert.equal(makerModels.filter((m) => m.region === 'cn').length, 6)
  assert.equal(new Set(makerModels.map((m) => m.id)).size, makerModels.length)
  for (const entry of makerModels) {
    const parsed = parseMakerLink(entry.url)
    assert.equal(entry.id, parsed.id)
    assert.equal(entry.url, parsed.url)
    assert.equal(new URL(entry.source).protocol, 'https:')
  }
  assert.ok(makerModels.some((m) => m.url === model + '#profileId-349851'))
})

test('链接去掉跟踪参数，保留配置编号，国区与国际站编号互不转换', () => {
  const item = parseMakerLink(model + '?from=search#profileId-349851', '  便携手机架  ')
  assert.equal(item.title, '便携手机架')
  assert.equal(item.url, model + '#profileId-349851')
  assert.equal(item.id, 'mw-cn-434473-349851')
  assert.equal(parseMakerLink(model + '-name/?profileId=349851').id, item.id)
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
