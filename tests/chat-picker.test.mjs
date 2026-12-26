import assert from 'node:assert/strict'
import test from 'node:test'
import { localModels } from '../src/workshop/catalog.mjs'
import {
  catalogFile,
  attachmentTag,
  catalogItem,
  uploadAttachment,
  pickLibrary,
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
