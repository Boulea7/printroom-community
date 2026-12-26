import test from 'node:test'
import assert from 'node:assert/strict'
import { fields, versionDiff } from '../src/chat/version-diff.mjs'

const pair = (settings, answer, question) => [
  { role: 'user', ...question },
  { role: 'assistant', settings, ...answer },
]
const model = (id, width) => ({ id, name: 'clip.stl', dimensions: [width, 30, 12] })

test('a comparison stays at the branch point even when the current path has later replies', () => {
  const shared = pair({ nozzle: 0.2 })
  const a = [...shared, ...pair({ copies: 1 }), ...pair({ copies: 8, walls: 5 })]
  const b = [...shared, ...pair({ copies: 3 })]
  assert.deepEqual(versionDiff(a, b, 2), [{ key: 'copies', label: '份数', before: '1 份', after: '3 份' }])
  for (const at of [-1, 0, 1, 2.5, 3, 4, undefined]) assert.deepEqual(versionDiff(a, b, at), [])
  assert.deepEqual(versionDiff(a, null, 2), [])
  assert.deepEqual(versionDiff(pair(), pair({}, { content: '只有文字变化' }), 0), [])
  assert.deepEqual(versionDiff(pair(), pair({}, { sourceModelId: 'b' }, { modelId: 'a' }), 0), [])
})

test('unset, disabled and zero are distinct; comparison never includes arbitrary draft properties', () => {
  const settings = {
    layerHeight: 0.16,
    nozzle: 0.4,
    infill: 0,
    walls: 3,
    copies: 2,
    scale: 110,
    supports: false,
    notes: '试印',
    delivery: 'private',
  }
  const rows = versionDiff(pair(settings), pair({ supports: true, infill: null }), 0)
  assert.deepEqual(
    rows.map((row) => row.key),
    Object.keys(fields),
  )
  assert.deepEqual(
    rows.map((row) => row.before),
    ['0.16 mm', '0.4 mm', '0%', '3 圈', '2 份', '110%', '关闭', '试印'],
  )
  assert.equal(rows.find((row) => row.key === 'supports').after, '开启')
  assert.equal(rows.filter((row) => row.after === '未指定').length, 7)
  assert.deepEqual(versionDiff(pair(), pair({ supports: false }), 0), [
    { key: 'supports', label: '支撑', before: '未指定', after: '关闭' },
  ])
})

test('same names and colliding IDs do not hide an edit or duplicate the original attachment', () => {
  const old = model('abcdefgh0', 20),
    a = model('abcdefgh1', 32),
    b = model('abcdefgh2', 48)
  const left = pair({ scale: 200 }, { sourceModel: old, model: a }, { model: old })
  const right = pair({ scale: 200 }, { sourceModel: old, model: b })
  assert.deepEqual(versionDiff(left, right, 0), [
    { key: 'result', label: '本轮结果', before: 'clip.stl · #abcdefgh1', after: 'clip.stl · #abcdefgh2' },
    { key: 'resultSize', label: '结果尺寸', before: '32 × 30 × 12 mm', after: '48 × 30 × 12 mm' },
  ])
  const rows = versionDiff(pair({}, { sourceModel: a }, { model: a }), pair({}, {}, { model: b }), 0)
  assert.deepEqual(
    rows.map((row) => row.key),
    ['source', 'sourceSize'],
  )
  assert.deepEqual(versionDiff(pair({}, { sourceModel: a }), pair({}, {}, { model: a }), 0), [])
})

test('archived references stay separate from the source when the output was removed', () => {
  const source = model('source', 40)
  const archived = pair(
    {},
    { sourceModel: source, modelId: 'gone', missingModel: true },
    { modelId: 'source' },
  )
  const plain = pair({}, { sourceModel: source }, { model: source })
  assert.deepEqual(versionDiff(archived, plain, 0), [
    { key: 'result', label: '本轮结果', before: '#gone · 不可用', after: '未指定' },
  ])
  assert.deepEqual(
    versionDiff(pair({}, { sourceModelId: 'source' }), pair({}, {}, { modelId: 'source' }), 0),
    [],
  )
  assert.deepEqual(
    versionDiff(pair({}, { model: { id: 'bad', dimensions: [NaN, 1, 2] } }), pair(), 0).map((r) => r.key),
    ['result'],
  )
})

test('palette order, removed materials and same-color variants remain distinguishable', () => {
  const stock = ['m_1234567', 'm_1234568'].map((id) => ({
    id,
    material: 'PLA',
    color: '白',
    available: true,
  }))
  const a = Object.freeze(['m_1234567', 'm_1234568', 'gone'])
  const b = ['m_1234568', 'm_1234567', 'gone']
  const rows = versionDiff(pair({ materialIds: a }), pair({ materialIds: b }), 0, stock)
  const one = { text: 'PLA 白 · #m_1234567', hex: null }
  const two = { text: 'PLA 白 · #m_1234568', hex: null }
  const gone = { text: '#gone · 不可用', hex: null }
  assert.deepEqual(rows, [
    { key: 'materialIds', label: '配色', before: [one, two, gone], after: [two, one, gone] },
  ])
  assert.deepEqual(versionDiff(pair({ materialIds: [] }), pair(), 0), [])
})

test('only ambiguous labels need tags and color chips accept a catalog RGB value', () => {
  const stock = [
    { id: 'white', material: 'PLA Basic', color: '白', hex: '#FfFEF9' },
    { id: 'blue', material: 'PLA Basic', color: '蓝', hex: 'marker', available: false },
  ]
  const offer = pair({ materialIds: ['white', 'blue'] })
  assert.deepEqual(versionDiff(offer, pair(), 0, stock), [
    {
      key: 'materialIds',
      label: '配色',
      before: [
        { text: 'PLA Basic 白', hex: '#FfFEF9' },
        { text: 'PLA Basic 蓝 · 不可用', hex: null },
      ],
      after: '未指定',
    },
  ])
  assert.deepEqual(versionDiff(offer, offer, 0, stock), [])
})
