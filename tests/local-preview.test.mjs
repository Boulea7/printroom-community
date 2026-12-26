import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { strToU8, zipSync } from 'fflate'
import { inspect } from '../server/models.mjs'
import { inspectLocal, localPreviewError } from '../src/local-geometry.mjs'
import { fitNote, previewInBrowser } from '../src/local-preview.mjs'

function sample(name, bytes) {
  return new File([bytes], name, { lastModified: 1000 })
}

async function sameGeometry(file, dimensions) {
  const local = await inspectLocal(file)
  const format = file.name.split('.').pop().toLowerCase()
  const bytes = new Uint8Array(await file.arrayBuffer())
  const saved = await inspect(format, bytes)
  assert.deepEqual(local.dimensions, dimensions)
  assert.deepEqual(saved.dimensions, local.dimensions)
  assert.equal(local.triangles, saved.triangles)
  const preview = await inspect(format, bytes, saved.triangles)
  assert.deepEqual(new Uint8Array(local.bytes), preview)
}

const part =
  '<model unit="inch"><resources><object id="7"><mesh><vertices>' +
  '<vertex x="0" y="0" z="0"/><vertex x="1" y="0" z="0"/><vertex x="0" y="2" z="0.5"/>' +
  '</vertices><triangles><triangle v1="0" v2="1" v3="2"/></triangles></mesh></object></resources></model>'
const project =
  '<model unit="inch" xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06">' +
  '<resources><object id="1"><components><component p:path="/3D/Objects/base.model" objectid="7"/></components></object></resources>' +
  '<build><item objectid="1"/><item objectid="1" transform="1 0 0 0 1 0 0 0 1 3 0 0"/></build></model>'
function archive(extra = {}, level = 6) {
  return sample(
    '双件.3mf',
    zipSync(
      {
        '3D/3dmodel.model': strToU8(project),
        '3D/Objects/base.model': strToU8(part),
        'Metadata/plate_1.png': new Uint8Array(20512),
        ...extra,
      },
      { level },
    ),
  )
}

test('本机预览与服务端对齐二进制与文本 STL，预览没有原文件头', async () => {
  const binary = await readFile(new URL('../public/workshop/flute.stl', import.meta.url))
  binary.set(strToU8('fixture title'))
  const file = sample('花瓶.StL', binary)
  await sameGeometry(file, [82.429, 82.429, 110])
  assert.deepEqual(new Uint8Array((await inspectLocal(file)).bytes, 0, 80), new Uint8Array(80))
  const plain = sample(
    '测试.stl',
    [
      'solid one',
      'facet normal 0 0 1',
      'outer loop',
      'vertex -2 1 0',
      'vertex 3 0 0',
      'vertex 0 2e1 2',
      'endloop',
      'endfacet',
      'endsolid one',
    ].join('\r\n'),
  )
  await sameGeometry(plain, [5, 20, 2])
})
test('负索引 OBJ 多边形和中途扩容保持三角形次序与坐标', async () => {
  const obj = 'v 0 0 0\nv 1 0 0\nv 1 2 1\nv 0 2 1\n' + 'f -4 -3 -2 -1\n'.repeat(300)
  await sameGeometry(sample('桌角.obj', obj), [1, 2, 1])
})
test('3MF 压缩与未压缩的跨文件组件、英寸和实例平移与入库结果一致', async () => {
  for (const level of [0, 6]) await sameGeometry(archive({}, level), [101.6, 50.8, 12.7])
})
test('遇到切片指令、缺失组件或单位不一致时不提供几何预览', async () => {
  await assert.rejects(inspectLocal(archive({ 'Metadata/plate_1.gcode': strToU8('; sample') })), /切片指令/)
  await assert.rejects(
    inspectLocal(archive({ '3D/3dmodel.model': strToU8(project.replace('base.model', 'missing.model')) })),
  )
  await assert.rejects(
    inspectLocal(archive({ '3D/Objects/base.model': strToU8(part.replace('inch', 'centimeter')) })),
    /单位不同/,
  )
  await assert.rejects(inspectLocal(sample('broken.3mf', 'not a project')))
  assert(!localPreviewError(Error('internal details')).includes('internal details'))
})
test('预览前检查文件类型和大小，大文件或切片指令不读取，OBJ 不加载外部材质库', async () => {
  for (const [name, size] of [
    ['a.stl', 32 * 1024 ** 2 + 1],
    ['a.gcode.3mf', 200],
    ['a.png', 1],
    ['a.STL', 0],
  ]) {
    let read = false
    await assert.rejects(
      inspectLocal({
        name,
        size,
        arrayBuffer() {
          read = true
        },
      }),
    )
    assert.equal(read, false)
  }
  await assert.rejects(inspectLocal(sample('支架.obj', 'mtllib colors.mtl\nv 0 0 0\n')), /材质/)
  await assert.rejects(inspectLocal(sample('空白.stl', new Uint8Array(84))))
})
test('超过本地显示预算时保留完整尺寸，不用残缺网格代替模型', async () => {
  const count = 240001
  const bytes = new Uint8Array(84 + 50 * count)
  const view = new DataView(bytes.buffer)
  view.setUint32(80, count, true)
  view.setFloat32(96, 7, true)
  view.setFloat32(100, 8, true)
  view.setFloat32(104 + 50 * (count - 1), 91, true)
  const info = await inspectLocal(sample('精细.stl', bytes))
  assert.deepEqual(info, { triangles: count, dimensions: [7, 8, 91], bytes: null })
})
test('按原方向警告超出范围的轴，不擅自旋转，不把可容纳解释成可打印', () => {
  const volume = [330, 320, 325]
  assert.equal(fitNote(volume, volume), '')
  assert.match(fitNote([332, 198, 400], volume), /^X、Z 轴/)
  assert.match(fitNote([6, 323, 5], volume), /^Y 轴/)
  assert.match(fitNote([20, 20, 0], volume), /零/)
  assert.equal(fitNote(volume, undefined), '')
})
test('关掉预览释放解析线程，同名替换不会收到上一次的结果', (t) => {
  const old = globalThis.Worker
  const workers = []
  t.after(() => {
    if (old === undefined) delete globalThis.Worker
    else globalThis.Worker = old
  })
  globalThis.Worker = class {
    constructor(url) {
      assert.match(url.pathname, /local-geometry\.worker\.mjs$/)
      workers.push(this)
    }
    postMessage(value) {
      this.input = value
    }
    terminate() {
      this.closed = (this.closed || 0) + 1
    }
  }
  const results = []
  const a = sample('测试.stl', 'abc')
  const b = sample('测试.stl', 'def')
  const cancel = previewInBrowser(a, (result) => results.push(result))
  cancel()
  const release = previewInBrowser(b, (result) => results.push(result))
  assert.equal(workers[1].input, b)
  workers[0].onmessage({ data: { dimensions: [16, 22, 8] } })
  workers[1].onmessage({ data: { dimensions: [32, 22, 8] } })
  release()
  assert.deepEqual(results, [{ dimensions: [32, 22, 8] }])
  assert.deepEqual(
    workers.map((w) => w.closed),
    [1, 1],
  )
  previewInBrowser(a, (result) => results.push(result))
  workers[2].onerror()
  workers[2].onmessageerror()
  assert.equal(workers[2].closed, 1)
  assert.equal(results.length, 2)
  assert.match(results[1].error, /本机预览暂不可用/)
})
