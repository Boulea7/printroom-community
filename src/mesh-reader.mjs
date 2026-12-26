// Both workers walk the same triangle order, units and 3MF build transforms.
// The caller supplies a triangle sink and handles archive transport and storage.
import { SaxesParser } from 'saxes'

export const maxTriangles = 2_000_000
const defaultLimits = { maxTriangles, maxVertices: 2_000_000 }
const MiB = 1024 * 1024
function fail(message = '无法读取模型，请检查文件，或从建模软件重新导出 STL') {
  throw Object.assign(new Error(message), { statusCode: 422 })
}

function number(s) {
  if (typeof s !== 'string' || s.length > 64 || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(s))
    fail()
  const value = Number(s)
  if (!Number.isFinite(value)) fail()
  return value
}

function* lines(bytes) {
  const decoder = new TextDecoder()
  let start = 0
  while (start < bytes.length) {
    const nl = bytes.indexOf(10, start)
    const end = nl < 0 ? bytes.length : nl
    if (end - start > 65_536) fail()
    const line = decoder.decode(bytes.subarray(start, end)).trim()
    start = end + 1
    if (line.includes('\0')) fail()
    if (line) yield line
  }
}
export function readSTL(bytes, bounds) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const count = bytes.length >= 84 && view.getUint32(80, true)
  const binary = count && bytes.length === 84 + count * 50
  const box = bounds(binary ? count : 0)
  if (binary) {
    for (let i = 0; i < count; i++) {
      for (let offset = 96 + 50 * i, j = 0; j < 3; offset += 12, j++) {
        box.add(
          view.getFloat32(offset, true),
          view.getFloat32(offset + 4, true),
          view.getFloat32(offset + 8, true),
        )
      }
    }
    return box.finish(count)
  }
  let faces = 0,
    step = 0
  for (const line of lines(bytes)) {
    const [op, ...args] = line.toLowerCase().split(/\s+/)
    if (op === 'solid' && step === 0) step++
    else if (op === 'facet' && args[0] === 'normal' && step === 1) step++
    else if (op === 'outer' && args[0] === 'loop' && step === 2) step++
    else if (op === 'vertex' && args.length === 3 && step >= 3 && step <= 5) {
      box.add(...args.map(number))
      step++
    } else if (op === 'endloop' && step === 6) step++
    else if (op === 'endfacet' && step === 7) {
      faces++
      step = 1
    } else if (op === 'endsolid' && step === 1) step = 0
    else fail()
  }
  if (step) fail()
  return box.finish(faces)
}
export function readOBJ(bytes, bounds, { maxVertices, maxTriangles } = defaultLimits) {
  const box = bounds(),
    points = []
  let faces = 0
  for (const raw of lines(bytes)) {
    const line = raw.split('#', 1)[0].trim()
    if (!line) continue
    const [op, ...args] = line.split(/\s+/)
    if (op === 'v') {
      if (args.length < 3 || points.length >= 3 * maxVertices) fail()
      points.push(...args.slice(0, 3).map(number))
    } else if (op === 'f') {
      if (args.length < 3 || (faces += args.length - 2) > maxTriangles) fail()
      const indices = args.map((ref) => {
        if (!/^-?\d+(?:\/-?\d*)?(?:\/-?\d+)?$/.test(ref)) fail()
        const index = Number(ref.split('/', 1)[0])
        const i = index < 0 ? points.length + 3 * index : 3 * (index - 1)
        if (i < 0 || i >= points.length) fail()
        return i
      })
      for (let k = 2; k < indices.length; k++) {
        for (const i of [indices[0], indices[k - 1], indices[k]]) {
          box.add(points[i], points[i + 1], points[i + 2])
        }
      }
    } else if (op === 'mtllib') fail('请取消导出 OBJ 材质库，或改传 STL')
    else if (!['o', 's', 'g', 'vt', 'vn', 'usemtl', 'vp', 'l', 'p'].includes(op)) fail()
  }
  return box.finish(faces)
}

const units = new Map([
  ['micron', 0.001],
  ['millimeter', 1],
  ['centimeter', 10],
  ['inch', 25.4],
  ['foot', 304.8],
  ['meter', 1000],
])
function transform(point, matrix) {
  if (!matrix) return point
  const [x, y, z] = point
  return [0, 1, 2].map((i) => x * matrix[i] + y * matrix[3 + i] + z * matrix[6 + i] + matrix[9 + i])
}

function reference(attrs, file) {
  const path = Object.keys(attrs).find((k) => k.endsWith(':path'))
  const source = path ? attrs[path].replace(/^\//, '').toLowerCase() : file
  const matrix = attrs.transform?.trim().split(/\s+/).map(number)
  if (matrix && matrix.length !== 12) fail()
  return { id: source + '#' + attrs.objectid, matrix }
}

export async function read3MF(entries, bounds, { maxVertices, maxTriangles } = defaultLimits) {
  const parts = new Map()
  let expanded = 0,
    triangles = 0,
    vertices = 0
  for await (const entry of entries) {
    const file = entry.fileName.toLowerCase()
    expanded += entry.uncompressedSize
    if (expanded > 128 * MiB || entry.encrypted) fail('3MF 须未加密且解包小于 128 MiB')
    if (/\.(?:gcode|gco|bgcode|nc|exe|sh|bat|py|js|command|app|dll|dylib)(?:\.|$)/i.test(file)) {
      fail('请从切片软件导出纯几何模型，去掉切片指令和脚本')
    }
    if (!file.endsWith('.model')) continue
    if (!file.startsWith('3d/') || parts.has(file) || parts.size >= 128) fail()
    const part = { objects: new Map(), build: [], unit: 1 }
    parts.set(file, part)
    const xml = new SaxesParser()
    let current,
      depth = 0
    xml.on('doctype', () => fail())
    xml.on('opentag', ({ name, attributes: a }) => {
      if (++depth > 64) fail()
      switch (name.split(':').at(-1)) {
        case 'model':
          part.unit = units.get(a.unit || 'millimeter')
          if (!part.unit) fail()
          break
        case 'object':
          if (current || !a.id || part.objects.has(a.id) || part.objects.size >= 5000) fail()
          current = { points: [], indices: [], children: [] }
          part.objects.set(a.id, current)
          break
        case 'vertex':
          if (!current || ++vertices > maxVertices) fail()
          current.points.push(number(a.x), number(a.y), number(a.z))
          break
        case 'triangle':
          if (!current || ++triangles > maxTriangles) fail()
          for (const index of [a.v1, a.v2, a.v3]) {
            const n = number(index)
            if (!Number.isInteger(n) || n < 0 || n >= current.points.length / 3) fail()
            current.indices.push(3 * n)
          }
          break
        case 'component':
          if (!current || current.children.length >= 10000) fail()
          current.children.push(reference(a, file))
          break
        case 'item':
          if (part.build.length >= 10000) fail()
          part.build.push(reference(a, file))
          break
      }
    })
    xml.on('closetag', ({ name }) => {
      depth--
      if (name.split(':').at(-1) === 'object') current = null
    })
    const stream = await entry.open()
    const decoder = new TextDecoder('utf-8', { fatal: true })
    for await (const chunk of stream) xml.write(decoder.decode(chunk, { stream: true }))
    xml.write(decoder.decode()).close()
  }

  const root = parts.get('3d/3dmodel.model') || (parts.size === 1 && parts.values().next().value)
  if (!root || !root.build.length) fail('3MF 缺少构建对象，请导出 STL 后再上传')
  const objects = new Map()
  for (const [file, part] of parts) {
    if (part.unit !== root.unit) fail('3MF 各组件单位不同，请统一为毫米')
    for (const [id, mesh] of part.objects) objects.set(file + '#' + id, mesh)
  }
  const box = bounds()
  let faces = 0,
    visits = 0
  function draw(item, transforms) {
    const mesh = objects.get(item.id)
    if (!mesh || transforms.length >= 24 || ++visits > 20000) fail()
    const chain = [item.matrix, ...transforms]
    if ((faces += mesh.indices.length / 3) > maxTriangles) fail()
    for (const i of mesh.indices) {
      const [x, y, z] = chain.reduce(transform, mesh.points.slice(i, i + 3))
      box.add(x * root.unit, y * root.unit, z * root.unit)
    }
    for (const child of mesh.children) draw(child, chain)
  }
  for (const item of root.build) draw(item, [])
  return box.finish(faces)
}
