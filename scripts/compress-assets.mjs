import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { brotliCompressSync, constants, gzipSync } from 'node:zlib'

// Only distribution assets. Leave API responses, account data and downloads alone.
// The original remains available to clients that request identity.
export function compressAssets(dist) {
  const totals = { files: 0, identity: 0, br: 0, gzip: 0 }
  const variants = [
    ['br', '.br', (bytes) => brotliCompressSync(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: 6 } })],
    ['gzip', '.gz', (bytes) => gzipSync(bytes, { level: 7 })],
  ]
  for (const file of readdirSync(dist, { recursive: true, withFileTypes: true })) {
    if (!file.isFile() || !/\.(?:js|css|glb|stl|svg|txt|html)$/.test(file.name)) continue
    const name = join(file.parentPath, file.name)
    const bytes = readFileSync(name)
    if (bytes.length < 1024) continue
    totals.files++
    totals.identity += bytes.length
    for (const [format, ext, encode] of variants) {
      const compressed = encode(bytes)
      if (compressed.length + 64 >= bytes.length) {
        totals[format] += bytes.length
        continue
      }
      writeFileSync(name + ext, compressed)
      totals[format] += compressed.length
    }
  }
  return totals
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const dist = fileURLToPath(new URL('../dist/', import.meta.url))
  console.log('Static assets (bytes)', compressAssets(dist))
}
