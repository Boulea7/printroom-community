import { Unzip, UnzipInflate, unzipSync } from 'fflate'
import { read3MF, readOBJ, readSTL } from './mesh-reader.mjs'

const MiB = 1024 * 1024
const maxFile = 32 * MiB
const maxXML = 32 * MiB
const localLimits = { maxTriangles: 700_000, maxVertices: 700_000 }
const maxDrawn = 240_000
const generic = '无法在本机读取这个模型。请在切片软件中检查，或重新导出 STL。'

function stop(message = generic) {
  throw Object.assign(new Error(message), { statusCode: 422 })
}

// The viewer takes canonical binary STL only. Never transfer source metadata,
// auxiliary files, textures or an externally addressable model id to it.
function previewBounds(knownFaces = 0) {
  const lo = [Infinity, Infinity, Infinity]
  const hi = [-Infinity, -Infinity, -Infinity]
  let count = 0
  let mesh = knownFaces > maxDrawn ? null : new DataView(new ArrayBuffer(84 + 50 * (knownFaces || 512)))
  return {
    add(x, y, z) {
      if (!(Math.abs(x) <= 1e7 && Math.abs(y) <= 1e7 && Math.abs(z) <= 1e7)) stop()
      lo[0] = Math.min(lo[0], x)
      lo[1] = Math.min(lo[1], y)
      lo[2] = Math.min(lo[2], z)
      hi[0] = Math.max(hi[0], x)
      hi[1] = Math.max(hi[1], y)
      hi[2] = Math.max(hi[2], z)
      const face = Math.floor(count / 3)
      if (face >= maxDrawn) mesh = null
      if (mesh) {
        if (84 + 50 * (face + 1) > mesh.byteLength) {
          const next = new Uint8Array(84 + 50 * Math.min(face * 2, maxDrawn))
          next.set(new Uint8Array(mesh.buffer))
          mesh = new DataView(next.buffer)
        }
        const offset = 96 + 50 * face + 12 * (count % 3)
        mesh.setFloat32(offset, x, true)
        mesh.setFloat32(offset + 4, y, true)
        mesh.setFloat32(offset + 8, z, true)
      }
      count++
    },
    finish(triangles) {
      const dimensions = hi.map((v, i) => Math.round((v - lo[i]) * 1000) / 1000)
      if (!triangles || count !== triangles * 3 || dimensions.filter((d) => d > 0).length < 2) stop()
      if (!mesh) return { triangles, dimensions, bytes: null }
      mesh.setUint32(80, triangles, true)
      const size = 84 + 50 * triangles
      return {
        triangles,
        dimensions,
        bytes: size === mesh.byteLength ? mesh.buffer : mesh.buffer.slice(0, size),
      }
    },
  }
}

// Enumerate the directory without inflating it. Feed .model entries in small
// pieces and cap actual expansion as well as reported size. Skip all other payloads.
function projectArchive(bytes) {
  const entries = new Map()
  let total = 0
  let xml = 0
  const tooLarge = '3MF 内容较大，本机预览只读取展开后合计不超过 32 MiB 的几何文件。'
  unzipSync(bytes, {
    filter({ name, originalSize }) {
      const fileName = name.toLowerCase()
      if (
        !fileName ||
        entries.size >= 1024 ||
        entries.has(fileName) ||
        !Number.isSafeInteger(originalSize) ||
        originalSize < 0 ||
        /^(?:\/|[a-z]:)|\\|(?:^|\/)\.\.(?:\/|$)/i.test(fileName)
      )
        stop()
      total += originalSize
      if (total > 128 * MiB) stop('3MF 解包后超过 128 MiB，请先导出目标零件。')
      const model = fileName.endsWith('.model')
      if (model && (xml += originalSize) > maxXML) stop(tooLarge)
      entries.set(fileName, { fileName, uncompressedSize: originalSize, model, seen: false, chunks: [] })
      return false
    },
  })
  let read = 0
  const zip = new Unzip((part) => {
    const entry = entries.get(part.name.toLowerCase())
    if (!entry || entry.seen) stop()
    entry.seen = true
    if (!entry.model) return
    if (![0, 8].includes(part.compression)) stop()
    let received = 0
    part.ondata = (error, chunk, final) => {
      if (error || entry.complete) stop()
      read += chunk.byteLength
      received += chunk.byteLength
      if (read > maxXML || received > entry.uncompressedSize) stop(tooLarge)
      if (chunk.length) entry.chunks.push(chunk)
      if (final) {
        if (received !== entry.uncompressedSize) stop()
        entry.complete = true
      }
    }
    part.start()
  })
  zip.register(UnzipInflate)
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    zip.push(bytes.subarray(offset, offset + 8192), offset + 8192 >= bytes.length)
  }
  for (const entry of entries.values()) {
    if (entry.model && !entry.complete) stop()
  }
  return [...entries.values()].map((entry) => ({ ...entry, open: () => entry.chunks }))
}

export async function inspectLocal(file) {
  if (
    !file?.size ||
    !/\.(?:stl|obj|3mf)$/i.test(file.name) ||
    /\.(?:bgcode|gcode|gco|nc)(?:\.|$)/i.test(file.name)
  )
    stop('请选择 STL、OBJ 或源模型 3MF。')
  if (file.size > maxFile) stop('文件超过本机预览的 32 MiB 上限，请在切片软件中查看。')
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (bytes.byteLength !== file.size) stop()
  if (/\.stl$/i.test(file.name)) return readSTL(bytes, previewBounds)
  if (/\.obj$/i.test(file.name)) return readOBJ(bytes, previewBounds, localLimits)
  return read3MF(projectArchive(bytes), previewBounds, localLimits)
}

export function localPreviewError(error) {
  return error?.statusCode === 422 ? error.message : generic
}
