import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Vector3 } from 'three'
import { localModels } from '../src/workshop/catalog.mjs'

const read = (file) => readFileSync(new URL('../public' + file, import.meta.url))

test('工坊作品与文件一一对应，切片参考可追溯到原始系列', () => {
  const ids = new Set(localModels.map(({ id }) => id))
  assert.equal(ids.size, localModels.length)
  for (const item of localModels) {
    assert.match(item.id, /^[a-z0-9-]+$/)
    assert.equal(item.file, '/workshop/' + item.id + '.stl')
    assert.equal(item.image, '/workshop/' + item.id + '.webp')
    for (const other of item.relatedIds ?? []) {
      assert.notEqual(item.id, other)
      assert.ok(localModels.find((entry) => entry.id === other)?.relatedIds?.includes(item.id))
    }
    const cover = read(item.image)
    assert.equal(cover.toString('ascii', 0, 4), 'RIFF', item.id)
    assert.equal(cover.toString('ascii', 8, 12), 'WEBP', item.id)
    assert.equal(cover.readUInt32LE(4) + 8, cover.length)
    if (item.license === 'CC0-1.0') {
      assert.ok(item.author)
      assert.equal(new URL(item.source).protocol, 'https:')
    } else assert.equal(item.license, 'MIT')
    if (item.author === 'Grab3D') {
      assert.match(item.source, /^https:\/\/grab3d\.com\/3d-printing\/[a-z0-9-]+\/$/)
      assert.equal(item.license, 'CC0-1.0')
      const { minutes, grams } = item.slicingReference
      assert.ok(Number.isInteger(minutes) && minutes > 0)
      assert.ok(Number.isFinite(grams) && grams > 0)
    }
  }
})

// Binary STL repeats vertices. Weld exact coordinates before checking that each
// edge occurs twice, in opposite directions, even in a multi-part model.
function inspect(item) {
  const bytes = read(item.file)
  const count = bytes.readUInt32LE(80)
  assert.equal(count, item.triangles, item.id)
  assert.equal(bytes.length, 84 + 50 * count, item.id)
  const low = new Vector3(Infinity, Infinity, Infinity)
  const high = low.clone().negate()
  const indices = new Map()
  const edges = new Set()
  const cross = new Vector3()
  let volume = 0

  function vertex(offset) {
    const v = new Vector3(
      bytes.readFloatLE(offset),
      bytes.readFloatLE(offset + 4),
      bytes.readFloatLE(offset + 8),
    )
    low.min(v)
    high.max(v)
    const key = v.toArray().join(',')
    if (!indices.has(key)) indices.set(key, indices.size)
    return { v, id: indices.get(key) }
  }

  for (let i = 96; i < bytes.length; i += 50) {
    const a = vertex(i)
    const b = vertex(i + 12)
    const c = vertex(i + 24)
    volume += a.v.dot(cross.crossVectors(b.v, c.v)) / 6
    cross.crossVectors(b.v.sub(a.v), c.v.sub(a.v))
    assert.ok(cross.lengthSq() > 0, item.id + ' 存在零面积三角形')
    for (const [u, v] of [
      [a, b],
      [b, c],
      [c, a],
    ]) {
      const edge = u.id + ':' + v.id
      assert.ok(!edges.has(edge), item.id + ' 重复有向边')
      edges.add(edge)
    }
  }
  for (const edge of edges) {
    const [start, end] = edge.split(':')
    assert.ok(edges.has(end + ':' + start), item.id + ' 存在未闭合边')
  }
  assert.ok(volume > 0, item.id)
  assert.ok(Math.abs(low.z) < 0.001, item.id + ' 未落在底面')
  const dimensions = high
    .sub(low)
    .toArray()
    .map((mm) => Math.round(mm * 1000) / 1000)
  assert.deepEqual(dimensions, item.dimensions, item.id)
}

test('逐件检查工坊 STL 的包围盒、有向体积、闭合边和摆放高度', () => {
  for (const item of localModels) inspect(item)
})
