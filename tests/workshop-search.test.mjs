import test from 'node:test'
import assert from 'node:assert/strict'
import { localModels } from '../src/workshop/catalog.mjs'
import { makerModels, parseMakerLink } from '../src/workshop/makerworld.mjs'
import {
  fitsVolume,
  readMakerPaste,
  relatedModels,
  searchModels,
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
