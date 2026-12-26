import { createHash } from 'node:crypto'
import { crc32 } from 'node:zlib'
import yauzl from 'yauzl'
import { z } from 'zod'
import { inspect } from './models.mjs'

// Smithsonian publishes only Open Access files through this specific v1 endpoint.
// Neither search text nor a client-supplied URL ever participates in an upstream request.
const indexUrl = 'https://3d-api.si.edu/api/v1.0/content/file/search?model_type=stl&rows=150'
const resource =
  /^https:\/\/3d-api\.si\.edu\/content\/document\/3d_package:([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})\/resources\/([A-Za-z0-9_-][A-Za-z0-9_.-]{0,159})\.(zip|stl)$/
const MiB = 1024 * 1024
const maxSource = 64 * MiB
const maxMesh = 80 * MiB
const key = (value) => createHash('sha256').update(value).digest('hex').slice(0, 32)
const id = z.string().regex(/^[a-f0-9]{32}$/)
const selection = z.object({ id, part: id.optional() }).strict()
const limited = (max) => ({ bodyLimit: 512, config: { rateLimit: { max, timeWindow: 60000 } } })

function rejectFile() {
  throw Error('unsupported file')
}

async function collect(stream, limit) {
  const chunks = []
  let size = 0
  for await (const chunk of stream) {
    size += chunk.byteLength
    if (size > limit) rejectFile()
    chunks.push(chunk)
  }
  if (!size) rejectFile()
  return Buffer.concat(chunks, size)
}

async function download(http, url, limit, signal) {
  const res = await http(url, {
    signal,
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
  })
  if (res.status !== 200 || Number(res.headers.get('content-length')) > limit) {
    await res.body?.cancel()
    rejectFile()
  }
  return collect(res.body, limit)
}

function catalog(bytes) {
  const { rows } = JSON.parse(bytes.toString('utf8'))
  const models = new Map()
  if (!Array.isArray(rows) || rows.length > 150) rejectFile()
  for (const row of rows) {
    const c = row?.content
    if (c?.usage !== 'Download3D' || c.model_type !== 'stl' || typeof c.uri !== 'string') continue
    const match = resource.exec(c.uri)
    if (!match || c.file_type !== match[3] || c.model_url !== '3d_package:' + match[1]) continue
    if (c.file_size != null && (!Number.isSafeInteger(c.file_size) || c.file_size <= 0)) continue
    const title = typeof row.title === 'string' && row.title.trim()
    if (!title || title.startsWith(':') || title.length > 180 || /[\p{Cc}\p{Cf}]/u.test(title)) continue
    const id = key(c.uri)
    models.set(id, {
      uri: c.uri,
      item: {
        id,
        title,
        object: match[1],
        filename: match[2] + '.' + match[3],
        size: c.file_size ?? null,
        externalOnly: c.file_size > maxSource,
      },
    })
  }
  if (!models.size) rejectFile()
  return { models, fetchedAt: Date.now() }
}

async function unpack(bytes, selected) {
  const zip = await yauzl.fromBufferPromise(bytes, { lazyEntries: true, strictFileNames: true })
  try {
    if (!zip.entryCount || zip.entryCount > 256) rejectFile()
    const entries = new Map()
    let total = 0
    for await (const entry of zip.eachEntry()) {
      total += entry.uncompressedSize
      const name = entry.fileName
      if (total > 256 * MiB || name.length > 320 || /[\p{Cc}\p{Cf}]/u.test(name)) rejectFile()
      if (!/\.stl$/i.test(name) || /(^|\/)(?:__MACOSX\/|\.)/.test(name)) continue
      if (
        /\.(?:gcode|bgcode|gco|nc)\./i.test(name) ||
        entry.isEncrypted() ||
        ![0, 8].includes(entry.compressionMethod) ||
        entry.externalFileAttributes >>> 28 === 10 ||
        !entry.uncompressedSize ||
        entry.uncompressedSize > maxMesh
      )
        rejectFile()
      const id = key(name + '\n' + entry.crc32)
      if (entries.has(id)) rejectFile()
      entries.set(id, entry)
    }
    if (!entries.size) rejectFile()
    // Some mechanical collections contain hundreds of parts. Never choose the first one.
    if (!selected && entries.size > 1) {
      return {
        parts: [...entries].map(([id, entry]) => ({
          id,
          name: entry.fileName,
          size: entry.uncompressedSize,
        })),
      }
    }
    const entry = selected ? entries.get(selected) : entries.values().next().value
    if (!entry) rejectFile()
    const mesh = await collect(await zip.openReadStreamPromise(entry), entry.uncompressedSize)
    if (mesh.length !== entry.uncompressedSize || crc32(mesh) !== entry.crc32) rejectFile()
    return { mesh }
  } finally {
    zip.close()
  }
}

export default async function openCatalog(app, { config }) {
  const http = config.openCatalogFetch ?? fetch
  let index
  let refreshing
  let active = 0
  let lastArchive
  app.post('/api/open-catalog', limited(20), async (req, reply) => {
    if (!z.object({}).strict().safeParse(req.body).success)
      return reply.code(400).send({ error: '请从工坊获取开放目录。' })
    try {
      if (!index || Date.now() - index.fetchedAt > 3600000) {
        refreshing ??= download(http, indexUrl, MiB, AbortSignal.timeout(15000))
          .then(catalog)
          .finally(() => {
            refreshing = undefined
          })
        index = await refreshing
      }
      return { items: [...index.models.values()].map(({ item }) => item), fetchedAt: index.fetchedAt }
    } catch {
      return reply.code(502).send({ error: '未能读取馆方目录，请稍后重试，或直接访问馆方网站。' })
    }
  })

  app.post('/api/open-catalog/file', limited(12), async (req, reply) => {
    const choice = selection.safeParse(req.body)
    if (!choice.success) return reply.code(400).send({ error: '请选择馆藏条目。' })
    const { id, part } = choice.data
    const record = index?.models.get(id)
    if (!record || Date.now() - index.fetchedAt > 3600000)
      return reply.code(409).send({ error: '目录已更新，请重新获取后再试。' })
    if (record.item.externalOnly)
      return reply.code(413).send({ error: '源文件超过 64 MiB，请前往馆方查看。' })
    if (active >= 2) return reply.code(429).send({ error: '正在处理其他馆藏，请稍后重试。' })

    const controller = new AbortController()
    const cancel = () => controller.abort()
    reply.raw.once('close', cancel)
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(90000)])
    active++
    try {
      // Keep a single public package in memory briefly for explicit part selection.
      const cached = lastArchive?.id === id && lastArchive.until > Date.now()
      const bytes = cached ? lastArchive.bytes : await download(http, record.uri, maxSource, signal)
      if (record.item.size && bytes.length !== record.item.size) rejectFile()
      const packed = record.uri.endsWith('.zip')
      if (!packed && part) rejectFile()
      const { mesh, parts } = packed ? await unpack(bytes, part) : { mesh: bytes }
      if (parts) {
        lastArchive = { id, bytes, until: Date.now() + 180000 }
        setTimeout(() => {
          if (lastArchive?.until <= Date.now()) lastArchive = undefined
        }, 180001).unref()
        return { parts }
      }
      signal.throwIfAborted()
      const { triangles, dimensions } = await inspect('stl', mesh)
      if (84 + 50 * triangles > maxMesh || dimensions.some((n) => n <= 0)) rejectFile()
      signal.throwIfAborted()
      const geometry = await inspect('stl', mesh, triangles)
      signal.throwIfAborted()
      return reply
        .header('Content-Disposition', 'attachment; filename="smithsonian.stl"')
        .header('X-Printroom-Dimensions', dimensions.join(','))
        .type('model/stl')
        .send(Buffer.from(geometry.buffer))
    } catch {
      return reply.code(422).send({ error: '馆藏文件暂不可用、过大或无法解析。请重试或到馆方核对原件。' })
    } finally {
      reply.raw.off('close', cancel)
      active--
    }
  })
}
