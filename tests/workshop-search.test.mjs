import test from 'node:test'
import assert from 'node:assert/strict'
import { localModels } from '../src/workshop/catalog.mjs'
import { makerModels, parseMakerLink } from '../src/workshop/makerworld.mjs'
import {
  fitsVolume,
  makerKeyword,
  readMakerPaste,
  relatedModels,
  searchModels,
  workshopCollection,
  workshopRoute,
} from '../src/workshop/search.mjs'

const model = 'https://makerworld.com.cn/zh/models/434473'
const profile = model + '#profileId-349851'
const items = [...localModels, ...makerModels]
const ids = (models) => models.map((item) => item.id)

test('工坊入口解析一次，未知来源和不合法的模型编号不会自动打开', () => {
  const home = { section: 'all', query: '', id: '' }
  assert.deepEqual(workshopRoute('#workshop'), home)
  assert.deepEqual(workshopRoute('#workshop?q=手机架'), { ...home, query: '手机架' })
  assert.deepEqual(workshopRoute('#workshop?source=makerworld&q=' + encodeURIComponent(profile)), {
    ...home,
    section: 'maker',
    query: profile,
  })
  assert.deepEqual(workshopRoute('#workshop?id=mw-cn-434473-349851'), { ...home, id: 'mw-cn-434473-349851' })
  assert.deepEqual(workshopRoute('#workshop?source=open&q=moon'), { ...home, section: 'open', query: 'moon' })
  assert.deepEqual(workshopRoute('#workshop?source=local&id=lean'), { ...home, section: 'local', id: 'lean' })
  for (const hash of [
    '#workshop?source=unknown&id=https://example.com',
    '#workshop?id=lean&id=duo',
    '#workshop?q=a&q=b',
    '#workshop?q=ab%0Ac',
    '#workshop?q=' + 'x'.repeat(2049),
    '#workshop?id=%252F',
    '#other?q=abc',
  ])
    assert.deepEqual(workshopRoute(hash), home)
})

test('只提取一个分享链接，保留地区、打印配置和原始编号，丢弃追踪参数', () => {
  for (const text of [
    profile,
    '看看这个：' + profile + '，试一试。',
    '来自 MakerWorld\n' + model + '?from=share&profileId=349851\n手机架',
    '「' + profile + '」',
  ])
    assert.deepEqual(readMakerPaste(text), parseMakerLink(profile))
  for (const text of [
    model + ' ' + profile,
    profile + '\nhttps://example.org',
    'http://makerworld.com/en/models/42',
    'https://makerworld.com.cn/s/abc',
    'https://example.org/' + model,
    'https://makerworld.com.cn/other/../models/123',
    profile + '-oops',
    model + '?profileId=2#profileId-3',
    model + '\u202E',
    model + '\\foo',
    model + '?x=' + 'q'.repeat(2048),
  ])
    assert.equal(readMakerPaste(text), null, text)
})

test('聚合结果先列标题命中；精准链接以地区和配置区分，普通链接可见同站多配置', () => {
  const list = [
    parseMakerLink(profile, 'A'),
    parseMakerLink(model + '?profileId=2', 'B'),
    parseMakerLink('https://makerworld.com/en/models/434473', 'C'),
  ]
  assert.deepEqual(searchModels(list, { query: model }), list.slice(0, 2))
  assert.deepEqual(searchModels(list, { query: profile }), list.slice(0, 1))
  assert.deepEqual(searchModels(list, { query: profile + ' ' + model }), [])
  const results = searchModels(items, { query: '手机架' })
  assert.ok(ids(results).includes('lean'))
  assert.ok(ids(results).includes('mw-cn-434473-349851'))
  const full = [
    { title: '桌面收纳盒', category: '收纳' },
    { title: '收纳盒', category: '收纳' },
  ]
  assert.equal(searchModels(full, { query: '收纳盒' })[0], full[1])
  assert.equal(searchModels(items, { query: 'duo' })[0].id, 'duo')
  assert.equal(
    searchModels(items, { query: '手机架', region: 'cn' }).every((item) => item.region === 'cn'),
    true,
  )
})

test('未知外形不作适配，按原始 XYZ 精确比较，最长边排序不修改原始目录', () => {
  const big = { id: 'big', title: '长盒', dimensions: [100.04, 20, 40], material: 'PLA', category: '收纳' }
  const small = { id: 'small', title: '小盒', dimensions: [80, 60, 40], material: 'PETG', category: '收纳' }
  const unknown = parseMakerLink(profile)
  const all = Object.freeze([unknown, big, small])
  assert.ok(fitsVolume(small, [80, 60, 40]))
  assert.ok(!fitsVolume(big, [100, 40, 40]))
  assert.ok(!fitsVolume(big, [40, 120, 40]))
  assert.ok(!fitsVolume(small, [200, 100]))
  assert.ok(!fitsVolume(unknown, [400, 400, 400]))
  assert.deepEqual(searchModels(all, { order: 'smallest' }), [small, big, unknown])
  assert.deepEqual(searchModels(all, { category: '收纳', material: 'pla' }), [big])
  assert.deepEqual(searchModels(all, { maxEdge: 100 }), [small])
  assert.deepEqual(searchModels(all, { volume: [101, 50, 100] }), [big])
  assert.deepEqual(searchModels(all, { volume: [101, 50, 100], maxEdge: 100 }), [])
  assert.deepEqual(searchModels(all), [unknown, big, small])
})

test('相关推荐只展示实际存在的其他模型，原站作品不能仅凭类别冒充同款', () => {
  const phone = makerModels.find((m) => m.id === 'mw-cn-434473-349851')
  const related = relatedModels(phone, localModels)
  assert.ok(ids(related).includes('lean'))
  assert.ok(related.every((m) => m.id !== phone.id && !m.url))
  assert.ok(!relatedModels(localModels[0], localModels).includes(localModels[0]))
  assert.deepEqual(relatedModels({ title: '气球', url: model, category: '家居' }, [localModels[0]]), [])
})

test('Google return keeps the public catalog selection but never the search text or personal IDs', async () => {
  const { publishedSelection } = await import('../src/workshop/search.mjs')
  const { makerModels } = await import('../src/workshop/makerworld.mjs')
  assert.equal(await publishedSelection('#workshop?id=duo&q=unpublished'), 'id=duo')
  const id = makerModels[0].id
  assert.equal(await publishedSelection('#workshop?id=' + id), 'id=' + id)
  assert.equal(await publishedSelection('#workshop?source=open&q=other'), 'source=open')
  assert.equal(await publishedSelection('#shared?key=member-url'), '')
  assert.equal(await publishedSelection('#workshop?id=unlisted'), '')
  assert.equal(
    await publishedSelection('#workshop?source=makerworld&id=mw-cn-999991112222'),
    'source=makerworld',
  )
})

test('改名后保留精选来源、原标题、H3C 展示和我的链接，移除后只剩公开条目', () => {
  const listing = makerModels.find((item) => item.id === 'mw-cn-3210394')
  const title = '客厅墙上的花'
  const saved = { url: listing.url, title }
  const favorites = ['missing', listing.id, localModels[0].id]
  const recent = [localModels[0].id, listing.id]
  const {
    all,
    maker,
    stars,
    recent: visited,
  } = workshopCollection(localModels, makerModels, { links: [saved, saved], favorites, recent })
  assert.equal(maker.length, makerModels.length)
  assert.deepEqual(ids(stars), favorites.slice(1))
  assert.deepEqual(ids(visited), recent)
  const first = all.get(listing.id)
  assert.deepEqual(first, { ...listing, title, originalTitle: listing.title, savedLink: true })
  assert.deepEqual(searchModels(maker, { category: '我的链接' }), [first])
  assert.deepEqual(searchModels(maker, { query: '我的链接 ' + listing.title }), [first])
  for (const query of [title, listing.title, 'Zoe ' + title]) {
    assert.deepEqual(searchModels(maker, { category: 'H3C 展示', query }), [first])
  }
  assert.equal(
    searchModels(maker, { category: 'H3C 展示' }).length,
    makerModels.filter((m) => m.category === 'H3C 展示').length,
  )
  const clean = workshopCollection(localModels, makerModels, { favorites, recent })
  assert.equal(clean.all.get(listing.id), listing)
  assert.equal(clean.stars[0].title, '叠色花瓣相框')
  assert.deepEqual(searchModels(clean.maker, { query: title }), [])
  assert.deepEqual(searchModels(clean.maker, { category: '我的链接' }), [])
  assert.equal(listing.savedLink, undefined)
})

test('私人链接按网址解析，地区、作品和配置号必须同时吻合，不能覆盖目录字段', () => {
  const listing = makerModels.find((item) => item.id === 'mw-cn-434473-349851')
  const links = [
    { url: profile, source: 'not the source', category: '伪造分类' },
    { url: model, title: '无配置号' },
    { url: model + '?profileId=9999991', title: '另一个版本' },
    { url: 'https://makerworld.com/en/models/434473#profileId-349851', title: '国际作品' },
    { url: 'text', id: listing.id },
  ]
  const { maker } = workshopCollection(localModels, makerModels, { links })
  const saved = searchModels(maker, { category: '我的链接' })
  assert.deepEqual(ids(saved), [
    listing.id,
    'mw-cn-434473',
    'mw-cn-434473-9999991',
    'mw-global-434473-349851',
  ])
  assert.deepEqual(saved[0], { ...listing, savedLink: true })
  assert.deepEqual(searchModels(saved, { query: model, withProfile: true }), [saved[0], saved[2]])
  assert.deepEqual(searchModels(saved, { region: 'global', withProfile: true }), [saved[3]])
  assert.deepEqual(searchModels(saved, { query: profile }), [saved[0]])
})

test('附配置筛选只按实际配置号，支持站点和关键词组合，清除后保留所有作品', () => {
  const configured = makerModels.filter((item) => item.profileId)
  assert.ok(configured.length > 0 && configured.length < makerModels.length)
  for (const query of ['有配置', '带配置', '含有打印配置号', '附配置链接']) {
    assert.deepEqual(searchModels(items, { query }), configured)
  }
  assert.deepEqual(searchModels(items, { withProfile: true }), configured)
  const cn = searchModels(items, { region: 'cn', withProfile: true, query: '手机架' })
  assert.ok(ids(cn).includes('mw-cn-434473-349851'))
  assert.deepEqual(searchModels(items, { query: '有配置的手机架', region: 'cn' }), cn)
  assert.deepEqual(searchModels(items, { query: '手机架 带配置', region: 'cn' }), cn)
  assert.deepEqual(searchModels(items, { query: '带配置', category: 'H3C 展示' }), [])
  assert.deepEqual(searchModels(items, { withProfile: false }), items)
})

test('站外链接不带我的链接筛选、私人别名、链接、配置筛选词，保留站外检索', () => {
  const links = [{ url: profile, title: '书房花瓣 小样Ａ' }]
  for (const word of [
    '书房花瓣小样Ａ',
    '书房',
    '书房 花瓣',
    ' 小样a ',
    'H3C 书房花瓣小样Ａ',
    'H3C书房花瓣小样A',
    '书房花瓣小样Ａ 有配置',
    '有配置',
    '我的链接',
    profile,
  ]) {
    assert.equal(makerKeyword(word, links), '', word)
  }
  assert.equal(makerKeyword('铰链', links, '我的链接'), '')
  assert.equal(makerKeyword('有配置的手机架', links), '手机架')
  assert.equal(makerKeyword('凿子架', links), '凿子架')
})

test('未附配置号只检索未指向具体配置的外站链接，排除本地模型和正反冲突的条件', () => {
  const unlinked = makerModels.filter((item) => !item.profileId)
  assert.ok(unlinked.length)
  for (const query of [
    '无配置',
    '没有配置',
    '未附打印配置链接',
    '不带配置号',
    '不含有配置',
    '没带配置',
    '不带 打印 配置',
  ]) {
    assert.deepEqual(searchModels(items, { query }), unlinked, query)
    assert.deepEqual(searchModels(items, { query, withProfile: true }), [])
  }
  assert.deepEqual(searchModels(items, { query: '有配置 无配置' }), [])
  assert.deepEqual(searchModels(items, { query: 'H3C 没有配置' }), searchModels(unlinked, { query: 'H3C' }))
})
