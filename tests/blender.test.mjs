import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile, readFile, unlink, rmdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { transform } from '../server/blender.mjs'

function inspect(buffer) {
  const count = buffer.readUInt32LE(80)
  assert.equal(buffer.length, 84 + 50 * count)
  const low = [Infinity, Infinity, Infinity],
    high = low.map((v) => -v)
  const edges = new Map()
  let volume = 0
  for (let j = 0; j < count; j++) {
    const points = [0, 1, 2].map((v) =>
      [0, 1, 2].map((i) => {
        const value = buffer.readFloatLE(84 + j * 50 + 12 + v * 12 + i * 4)
        assert.ok(Number.isFinite(value))
        low[i] = Math.min(low[i], value)
        high[i] = Math.max(high[i], value)
        return value
      }),
    )
    const [a, b, c] = points
    for (let k = 0; k < 3; k++) {
      const h = (k + 1) % 3,
        t = (k + 2) % 3
      volume += (a[k] * (b[h] * c[t] - b[t] * c[h])) / 6
      const key = points[k] + '|' + points[h]
      assert.ok(!edges.has(key), 'oriented edges must be unique')
      edges.set(key, points[h] + '|' + points[k])
    }
  }
  for (const back of edges.values()) assert.ok(edges.has(back), 'no open edges')
  assert.ok(volume > 0)
  assert.ok(Math.abs(low[2]) < 1e-4)
  return { count, volume, size: high.map((x, i) => Math.round((x - low[i]) * 1000) / 1000) }
}

test('参数校验先于建模', async () => {
  for (const spec of [
    { kind: 'box', width: 8, wall: 4 },
    { kind: 'tag', depth: 8, hole: 6 },
    { kind: 'pad', height: NaN },
    { kind: 'box', message: '其他字段' },
    { kind: 'other' },
    { kind: 'edit', rotate: [1, 0] },
    { kind: 'edit', faces: 0 },
  ]) {
    await assert.rejects(transform(null, spec), { statusCode: 400 })
  }
})

test('外尺寸和缩放互斥，目标需为正且在范围内', async () => {
  for (const args of [
    { scale: 1, height: 3 },
    { width: 0 },
    { depth: 320.01 },
    { height: NaN },
    { depth: '15' },
    { width: 331 },
    { height: 326 },
    { faces: 12.5 },
  ])
    await assert.rejects(transform('model.stl', { kind: 'edit', ...args }), { statusCode: 400 })
})

const installed =
  spawnSync(process.env.PRINTROOM_BLENDER || 'blender', ['-b', '--version'], { timeout: 10000 }).status === 0
test('无头 Blender 生成封闭几何，缩放、旋转、减面和尺寸检查', { skip: !installed }, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'printroom-mesh-test-'))
  const src = join(dir, 'model.stl')
  t.after(async () => {
    await unlink(src).catch(() => {})
    await rmdir(dir)
  })
  const tag = inspect((await transform(null, { kind: 'tag' })).buffer)
  assert.deepEqual(tag.size, [40, 18, 2])
  assert.ok(Math.abs(tag.volume - (40 * 18 - Math.PI * 4) * 2) < 0.1)
  const box = inspect((await transform(null, { kind: 'box' })).buffer)
  assert.deepEqual(box.size, [80, 60, 32])
  assert.ok(Math.abs(box.volume - (80 * 60 * 32 - 76 * 56 * 30)) < 0.001)
  const { buffer } = await transform(null, { kind: 'pad' })
  assert.deepEqual(inspect(buffer).size, [24, 24, 3])
  await writeFile(src, buffer)
  const edit = inspect((await transform(src, { kind: 'edit', scale: 2, rotate: [90, 0, 0] })).buffer)
  assert.deepEqual(edit.size, [48, 6, 48])
  const reduced = inspect((await transform(src, { kind: 'edit', faces: 100 })).buffer)
  assert.ok(reduced.count <= 102 && reduced.count >= 98)
  await assert.rejects(transform(src, { kind: 'edit', scale: 20 }), /成型空间/)
  const fit = async (sizes) => inspect((await transform(src, { kind: 'edit', ...sizes })).buffer)
  assert.deepEqual((await fit({ width: 48 })).size, [48, 48, 6])
  assert.deepEqual((await fit({ depth: 6, rotate: [90, 0, 0] })).size, [48, 6, 48])
  assert.deepEqual((await fit({ width: 15, height: 5 })).size, [15, 24, 5])
  const oval = await fit({ width: 50, depth: 20, height: 2, faces: 100 })
  assert.deepEqual(oval.size, [50, 20, 2])
  assert.ok(Math.abs(oval.count - 100) <= 2)
  await assert.rejects(fit({ height: 100 }), /成型空间/)
  await assert.rejects(fit({ width: 0.1 }), /倍数/)
  assert.deepEqual(await readFile(src), buffer)
  await writeFile(src, 'solid triangle\nvertex 0 0 0\nvertex 4 0 0\nvertex 0 4 0\nendsolid\n')
  await assert.rejects(fit({ height: 1 }), /厚度/)
})
