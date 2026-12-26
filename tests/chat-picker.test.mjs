import assert from 'node:assert/strict'
import test from 'node:test'
import { localModels } from '../src/workshop/catalog.mjs'
import { makerModels, saveWorkshop, setWorkshopRetention } from '../src/workshop/makerworld.mjs'
import {
  catalogFile,
  attachmentTag,
  catalogItem,
  uploadAttachment,
  pickLibrary,
  pickWorkshop,
  workshopItemTab,
  workshopSources,
  splitWorkshopQuery,
  workshopTarget,
  workshopTab,
} from '../src/chat/picker.mjs'
import { readMakerPaste, workshopRoute } from '../src/workshop/search.mjs'

const old = { id: '1122aabb', name: '收纳盒.stl', dimensions: [80, 60, 32], format: 'stl' }
const changed = { id: '3344ccdd', name: '收纳盒.stl', dimensions: [68, 46, 22], format: 'stl' }
const precise = { id: 'aabb33dd', name: 'lean.3mf', dimensions: [78, 90.734, 55], format: '3mf' }
const models = [old, changed, precise]

test('chat attachment search distinguishes revisions and supports the library syntax', () => {
  assert.deepEqual(pickLibrary(models, '收纳盒'), [old, changed])
  assert.deepEqual(pickLibrary(models, '收纳盒 80 × 60 × 32 mm'), [old])
  assert.deepEqual(pickLibrary(models, '６８毫米乘４６乘２２毫米'), [changed])
  assert.deepEqual(pickLibrary(models, '收纳盒 68*46'), [changed])
  assert.deepEqual(pickLibrary(models, '8x46'), [])
  assert.deepEqual(pickLibrary([{ ...old, dimensions: null }], '8x46'), [])
  assert.deepEqual(pickLibrary(models, 'lean 90.734 type:3MF'), [precise])
  assert.deepEqual(pickLibrary(models, '#3344 STl'), [changed])
  assert.deepEqual(pickLibrary(models, '＃３３４４'), [changed])
  assert.deepEqual(pickLibrary(models, '＃'), [])
  assert.deepEqual(pickLibrary(models, '六十八乘以四十六乘以二十二毫米'), [changed])
  assert.deepEqual(pickLibrary(models, '22'), [changed])
  assert.deepEqual(pickLibrary(models, '80x60x320'), [])
  assert.deepEqual(pickLibrary(models, '32×60×80'), [])
})

test('only explicit search terms or a clean MakerWorld link go in the workshop route', () => {
  const url = 'https://makerworld.com.cn/zh/models/1234567'
  const shared = '看看这个 ' + url + '?utm_campaign=spring&profileId=321'
  assert.equal(workshopTarget(shared), 'workshop')
  const route = workshopRoute('#' + workshopTarget(shared, readMakerPaste(shared)))
  assert.equal(route.query, url + '#profileId-321')
  assert.equal(route.section, 'maker')
  assert.equal(workshopRoute('#' + workshopTarget(' 手机支架 ')).query, '手机支架')
  for (const query of [
    'https://example.com/abc',
    'test@example.org',
    '项目秘密.STL',
    'q=123&key=private',
    'a'.repeat(121),
  ])
    assert.equal(workshopTarget(query), 'workshop')
})

test('a MakerWord dictation slip can filter curated links without mangling model numbers', () => {
  assert.deepEqual(splitWorkshopQuery('MakerWord 654321'), { makerOnly: true, query: '654321' })
  assert.deepEqual(splitWorkshopQuery('Maker World手机架'), { makerOnly: true, query: '手机架' })
  assert.deepEqual(splitWorkshopQuery('创意 Maker Word 654321'), { makerOnly: true, query: '创意 654321' })
  assert.deepEqual(splitWorkshopQuery('makerworld'), { makerOnly: true, query: '' })
  assert.deepEqual(splitWorkshopQuery('mw  收纳  盒'), { makerOnly: true, query: '收纳 盒' })
  assert.deepEqual(splitWorkshopQuery('mwpart.stl'), { makerOnly: false, query: 'mwpart.stl' })
})

test('only the staged catalog file imports by ID; a namesake uploads as a normal file', async () => {
  const item = localModels[0]
  const original = catalogFile(item, 'mesh')
  const namesake = new File(['other'], original.name)
  assert.equal(catalogItem(original), item)
  assert.equal(catalogItem(namesake), undefined)
  const source = { kind: 'local', id: item.id }
  const api = async (route, { body }) => {
    if (route === '/api/workshop/import') {
      assert.deepEqual(body, { id: item.id })
      return { model: { ...old, source } }
    }
    assert.equal(route, '/api/models')
    assert.equal(body.get('file'), namesake)
    return { model: { ...changed, source } }
  }
  assert.deepEqual(await uploadAttachment(api, original), old)
  assert.deepEqual(await uploadAttachment(api, namesake), changed)
  const warnings = []
  const conflict = async () => ({ model: { ...old, source: { kind: 'local', id: localModels[1].id } } })
  assert.deepEqual(await uploadAttachment(conflict, original, undefined, (msg) => warnings.push(msg)), old)
  assert.match(warnings[0], /原有来源/)
  await assert.rejects(uploadAttachment(api, new File(['gcode'], 'part.gcode.3mf')), /切片/)
  await assert.rejects(uploadAttachment(api, original, AbortSignal.abort()), { name: 'AbortError' })
})

test('workshop route retains explicit MakerWorld-only filter', () => {
  assert.equal(workshopTarget('', null, true), 'workshop?source=makerworld')
  assert.equal(workshopTarget('PLA', null, true), 'workshop?source=makerworld&q=PLA')
})

test('composer keeps same-name attachments identifiable when size, name and short ID collide', () => {
  const files = ['abc12345aa1', 'abc12345aa2', 'def12345qq'].map((id) => ({ ...old, id }))
  assert.equal(attachmentTag(files[0], files), '#abc12345aa1')
  assert.equal(attachmentTag(files[2], files), '#def12345')
  assert.equal(attachmentTag(precise, models), '')
  assert.equal(attachmentTag({ name: old.name }, files), '')
})

test('workshop tabs retain the original chat and omit page parameters, file names and share captions', () => {
  function follow(input) {
    const { href, target, rel } = workshopTab(input)
    assert.equal(target, '_blank')
    assert.equal(rel, 'noopener noreferrer')
    const dest = new URL(href, 'https://print.example/?original=private#chat')
    assert.equal(dest.origin + dest.pathname + dest.search, 'https://print.example/')
    assert.ok(dest.hash.startsWith('#workshop'))
    return dest.hash
  }
  for (const url of [
    'https://makerworld.com.cn/zh/models/1234567',
    'https://makerworld.com/en/models/1234567',
  ]) {
    const query = '试打 8 厘米 机密.stl ' + url + '-private?profileId=321&utm_source=private 备注'
    const maker = readMakerPaste(query)
    assert.ok(maker)
    const hash = follow({ maker, query })
    assert.equal(hash, '#workshop?source=makerworld&q=' + encodeURIComponent(url + '#profileId-321'))
    assert.equal(workshopRoute(hash).query, url + '#profileId-321')
  }
  assert.equal(follow(), '#workshop')
  assert.equal(follow({ itemId: 'mw-cn-3210394', query: '私有草稿' }), '#workshop?id=mw-cn-3210394')
  assert.equal(follow({ query: '机密.stl' }), '#workshop')
  assert.equal(workshopRoute(follow({ query: '花瓶', makerOnly: true })).query, '花瓶')
})

function fakeStorage() {
  const data = new Map()
  return {
    setItem: (key, value) => data.set(key, value),
    getItem: (key) => data.get(key) ?? null,
    removeItem: (key) => data.delete(key),
  }
}

const who = 'a'.repeat(32)
const link = {
  url: 'https://makerworld.com.cn/zh/models/999999999-private?profileId=456',
  title: '家用支架甲',
}
const pinned = makerModels.find((item) => item.profileId)
const personal = {
  links: [link, { url: pinned.url, title: '家用摆件乙' }],
  favorites: [localModels[1].id, 'deleted', pinned.id],
  recent: [readMakerPaste(link.url).id, localModels[0].id, 'missing'],
}

test('Workshop picker respects account, tab, device opt-in and expiry without writing history', () => {
  const storage = { session: fakeStorage(), local: fakeStorage(), now: 1000 }
  const otherTab = { ...storage, session: fakeStorage() }
  assert.equal(saveWorkshop(who, personal, false, storage), true)
  const src = workshopSources(who, storage)
  assert.deepEqual(
    src.我的链接.map((x) => x.title),
    ['家用支架甲', '家用摆件乙'],
  )
  assert.deepEqual(
    src.收藏.map((x) => x.id),
    [localModels[1].id, pinned.id],
  )
  assert.deepEqual(
    src.最近.map((x) => x.id),
    [readMakerPaste(link.url).id, localModels[0].id],
  )
  assert.equal(src.全部.length, localModels.length + makerModels.length + 1)
  assert.equal(src.全部[0], localModels[0])
  assert.deepEqual(workshopSources(who, otherTab).我的链接, [])
  assert.deepEqual(workshopSources(null, storage).收藏, [])
  assert.equal(setWorkshopRetention(who, personal, true, storage), true)
  assert.deepEqual(workshopSources('b'.repeat(32), storage).最近, [])
  assert.deepEqual(workshopSources(who, otherTab).我的链接, src.我的链接)
  assert.deepEqual(workshopSources(who, { ...storage, now: storage.now + 30 * 86400000 }).我的链接, [])
  assert.deepEqual(workshopSources(who, otherTab).最近, [])
})

test('Saved titles are searchable in place, with only published IDs or numeric model/profile links in new tabs', () => {
  const storage = { session: fakeStorage(), local: fakeStorage() }
  assert.ok(saveWorkshop(who, personal, false, storage))
  const src = workshopSources(who, storage)
  const { results, tab } = pickWorkshop(src, '全部', '家用支架甲')
  assert.equal(results.length, 1)
  assert.equal(tab.href, '/#workshop')
  const linked = workshopItemTab(results[0])
  assert.equal(
    workshopRoute(linked.href.slice(1)).query,
    'https://makerworld.com.cn/zh/models/999999999#profileId-456',
  )
  assert.equal(linked.rel, 'noopener noreferrer')
  assert.equal(pickWorkshop(src, '我的链接', 'MakerWord 999999999').results[0], results[0])
  assert.deepEqual(pickWorkshop(src, '收藏', '家用支架甲').results, [])
  assert.equal(pickWorkshop(src, '最近', '有配置').results[0], results[0])
  const saved = pickWorkshop(src, '收藏', '家用摆件乙').results[0]
  assert.equal(saved.id, pinned.id)
  assert.equal(workshopItemTab(saved).href, '/#workshop?id=' + pinned.id)
  assert.equal(pickWorkshop(src, '我的链接', pinned.title).results[0], saved)
  assert.deepEqual(pickWorkshop(src, '最近', 'MakerWorld').results, [results[0]])
  assert.equal(pickWorkshop(src, '全部', '尚未保存的私人词').tab.href, '/#workshop')
  assert.equal(pickWorkshop(src, '收藏', '花瓶').tab.href, '/#workshop')
  assert.equal(workshopRoute(pickWorkshop(src, '全部', '花瓶').tab.href.slice(1)).query, '花瓶')
  assert.equal(workshopItemTab({ id: 'private', url: 'https://example.com' }).href, '/#workshop')
  assert.equal(workshopItemTab({ ...results[0], id: 'wrong' }).href, '/#workshop')
})

test('A private title matching a public keyword still stays in the picker', () => {
  const storage = { session: fakeStorage(), local: fakeStorage() }
  assert.ok(saveWorkshop(who, { links: [{ ...link, title: '花瓶' }] }, false, storage))
  const src = workshopSources(who, storage)
  const { results, tab } = pickWorkshop(src, '全部', '花瓶')
  assert.ok(results.some((item) => item.savedLink))
  assert.ok(results.some((item) => !item.savedLink))
  assert.equal(tab.href, '/#workshop')
  assert.equal(pickWorkshop(src, '全部', 'MakerWord 花瓶').tab.href, '/#workshop?source=makerworld')
})

test('recognize mixed dictated measurements only at term boundaries', () => {
  for (const q of [
    '六十八x四十六x二十二毫米',
    '六十八 Ｘ 46 乘 二十二',
    '收纳盒 68✖️46✖️22 type:stl',
    '68 毫米 x 四十六毫米 ✖ 二十二 mm',
    '六 十 八 ✖️ 四 十 六 X 二 十 二 毫米',
  ]) {
    assert.deepEqual(pickLibrary(models, q), [changed], q)
  }
  assert.deepEqual(pickLibrary(models, '七十八X九十点七三四x55毫米'), [precise])
  assert.deepEqual(pickLibrary(models, '四十六毫米'), [changed])
  assert.deepEqual(pickLibrary(models, '六十八x四十六x二百二十毫米'), [])
  for (const name of [
    '六十八x四十六.stl',
    '68✖️46.stl',
    'PLA · box.stl',
    '喷口乘以二.stl',
    '收纳盒48×32.stl',
  ]) {
    const entry = { ...old, name }
    assert.deepEqual(pickLibrary([entry], name), [entry], name)
  }
})
