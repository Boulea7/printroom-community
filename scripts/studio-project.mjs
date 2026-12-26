// Prepare an inert, geometry-only plate. Studio writes one binary STL per copy.
// Do not merge project settings, machine G-code, file names or source STL headers.
import { readdirSync, readFileSync, lstatSync } from 'node:fs'
import { join } from 'node:path'

function requireMatch(condition) {
  if (!condition) throw new Error('Studio 导出的几何与预切排版不一致，未保存。请在桌面端手动排版。')
}

export function combinePlate(directory, objects) {
  const files = readdirSync(directory)
  const remaining = objects.slice()
  const faces = objects[0]?.triangle_count
  requireMatch(
    files.length === objects.length &&
      objects.length > 0 &&
      objects.length <= 100 &&
      Number.isInteger(faces) &&
      faces > 0 &&
      faces * objects.length <= 2_000_000 &&
      objects.every((o) => o.triangle_count === faces),
  )
  const output = Buffer.alloc(84 + 50 * faces * objects.length)
  output.writeUInt32LE(faces * objects.length, 80)
  for (const [index, file] of files.entries()) {
    const path = join(directory, file)
    const stat = lstatSync(path)
    requireMatch(file.endsWith('.stl') && stat.isFile() && stat.size === 84 + faces * 50)
    const mesh = readFileSync(path)
    requireMatch(mesh.byteLength === stat.size && mesh.readUInt32LE(80) === faces)
    const lo = [Infinity, Infinity, Infinity]
    const hi = [-Infinity, -Infinity, -Infinity]
    for (let offset = 84; offset < mesh.length; offset += 50) {
      for (let k = 0; k < 9; k++) {
        const coord = mesh.readFloatLE(offset + 12 + k * 4)
        const axis = k % 3
        lo[axis] = Math.min(lo[axis], coord)
        hi[axis] = Math.max(hi[axis], coord)
      }
    }
    const matched = remaining.findIndex(
      ({ bbox: b }) =>
        [b.x, b.y, b.z].every((v, i) => Math.abs(v - lo[i]) < 0.001) &&
        [b.width, b.depth, b.height].every((v, i) => Math.abs(v - (hi[i] - lo[i])) < 0.001),
    )
    requireMatch(matched !== -1)
    remaining.splice(matched, 1)
    mesh.copy(output, 84 + index * faces * 50, 84)
  }
  return output
}
