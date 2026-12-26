import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { createHash, randomUUID } from 'node:crypto'
import { createReadStream, mkdirSync, writeFileSync, unlinkSync } from 'node:fs'
import { readFile, writeFile, unlink } from 'node:fs/promises'
import { join, posix } from 'node:path'
import { SaxesParser } from 'saxes'
import yauzl from 'yauzl'
import { normalizeSource } from '../src/workshop/provenance.mjs'

const MiB = 1024 * 1024
const limits = { maxEntries: 200, maxBytes: 512 * MiB }
const maxSize = 80 * MiB
const maxTriangles = 2_000_000
const maxVertices = 2_000_000
const badModel = '无法读取模型，请检查文件，或从建模软件重新导出 STL'
function fail(message = badModel, statusCode = 422) {
  throw Object.assign(new Error(message), { statusCode })
}

function identity(user) {
  if (!Number.isSafeInteger(user?.id) || user.id < 1) fail('请先登录', 401)
  return user.id
}

function filename(raw) {
  const file = posix.basename(String(raw).replaceAll('\\', '/')).normalize('NFC')
  const ext = /\.(stl|obj|3mf)$/i.exec(file)
  if (!ext) fail('支持 STL、OBJ 或源模型 3MF 文件', 415)
  const stem = file
    .slice(0, ext.index)
    .replace(/[^\p{L}\p{N} _().-]/gu, '_')
    .replace(/^[. -]+/, '')
    .trim()
    .slice(0, 80)
    .toWellFormed()
  const format = ext[1].toLowerCase()
  return { name: (stem || 'model') + '.' + format, format }
}

function publicModel(row, owner) {
  const { id, name, format, size, triangles, createdAt } = row
  const model = { id, name, format, size, triangles, dimensions: JSON.parse(row.dimensions), createdAt }
  if (row.userId === owner && row.volume_mm3 > 0 && row.surface_mm2 > 0)
    model.geometry = {
      volumeMm3: row.volume_mm3,
      surfaceMm2: row.surface_mm2,
      projectedZMm2: row.projection_z_mm2,
    }
  return model
}

export default async function register(app, ctx) {
  const { db, dataDir } = ctx
  const dir = join(dataDir, 'models')
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  db.exec(
    'CREATE TABLE IF NOT EXISTS models (' +
      'id TEXT PRIMARY KEY, userId INTEGER NOT NULL, name TEXT NOT NULL, format TEXT NOT NULL, ' +
      'size INTEGER NOT NULL, digest TEXT NOT NULL, triangles INTEGER NOT NULL, ' +
      'dimensions TEXT NOT NULL, createdAt TEXT NOT NULL, UNIQUE(userId, digest, format))',
  )
  // Keep the member's reference out of job tickets, printer telemetry and AI context.
  db.exec(
    'CREATE TABLE IF NOT EXISTS model_sources (model_id TEXT PRIMARY KEY REFERENCES models(id) ON DELETE CASCADE, source TEXT NOT NULL)',
  )
  // No startup scans or changes to legacy model rows. A missing measurement
  // means callers must fall back to the original dimensions-only estimate.
  db.exec(`CREATE TABLE IF NOT EXISTS model_geometry (
    model_id TEXT PRIMARY KEY REFERENCES models(id) ON DELETE CASCADE,
    volume_mm3 REAL NOT NULL, surface_mm2 REAL NOT NULL, projection_z_mm2 REAL NOT NULL
  )`)
  const measure = db.prepare(
    'INSERT INTO model_geometry(model_id,volume_mm3,surface_mm2,projection_z_mm2) VALUES (?,?,?,?)',
  )
  const modelRows = 'FROM models m LEFT JOIN model_geometry g ON m.id=g.model_id'
  const metadata = 'SELECT m.*,g.volume_mm3,g.surface_mm2,g.projection_z_mm2 ' + modelRows
  const query = db.prepare(metadata + ' WHERE m.id = ?')
  const bind = db.prepare(
    'INSERT INTO model_sources(model_id,source) VALUES (?,?) ON CONFLICT(model_id) DO NOTHING',
  )
  const reference = db.prepare('SELECT source FROM model_sources WHERE model_id=?')
  ctx.recordSource = (user, id, input, requireMatch = true) => {
    const owner = identity(user)
    const row = query.get(id)
    if (!row || row.userId !== owner) fail('找不到本人模型', 404)
    const source = normalizeSource(input)
    if (!source) fail('请核对作品来源', 400)
    const canonical = JSON.stringify(source)
    if (bind.run(id, canonical).changes) return source
    const prior = reference.get(id).source
    if (requireMatch && prior !== canonical) fail('此文件已收录，保留了先前的作品来源。', 409)
    return JSON.parse(prior)
  }
  app.post('/api/models/:id/source', { bodyLimit: 8192 }, async (req) => ({
    source: ctx.recordSource(req.user, req.params.id, req.body),
  }))
  const hasJobs = db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='jobs'")
  // The queue is registered after this module. A missing job table must never allow removal.
  app.addHook('onReady', async () => {
    if (hasJobs.get()) db.exec('CREATE INDEX IF NOT EXISTS jobs_model_reference ON jobs(model_id)')
  })
  function library(owner) {
    const rows = db
      .prepare(
        'SELECT m.*,g.volume_mm3,g.surface_mm2,g.projection_z_mm2,s.source ' +
          modelRows +
          ' LEFT JOIN model_sources s ON m.id=s.model_id WHERE m.userId=? ORDER BY m.createdAt DESC, m.id',
      )
      .all(owner)
    const used =
      hasJobs.get() &&
      new Set(
        db
          .prepare(
            'SELECT DISTINCT model_id FROM jobs JOIN models ON models.id = jobs.model_id WHERE models.userId = ?',
          )
          .all(owner)
          .map((row) => row.model_id),
      )
    return {
      models: rows.map((row) => ({
        ...publicModel(row, owner),
        ...(row.source ? { source: JSON.parse(row.source) } : {}),
        referenced: !used || used.has(row.id),
      })),
      usage: { ...quota.get(owner), ...limits },
    }
  }
  const duplicate = db.prepare(metadata + ' WHERE m.userId = ? AND m.digest = ? AND m.format = ?')
  const quota = db.prepare(
    'SELECT count(*) AS entries, coalesce(sum(size),0) AS bytes FROM models WHERE userId = ?',
  )
  const total = db.prepare('SELECT coalesce(sum(size),0) AS bytes FROM models')
  const insert = db.prepare(
    'INSERT INTO models (id,userId,name,format,size,digest,triangles,dimensions,createdAt) VALUES (?,?,?,?,?,?,?,?,?)',
  )
  const path = (model) => join(dir, model.id + '.' + model.format)
  ctx.model = (user, id) => {
    const owner = identity(user)
    const row = typeof id === 'string' && query.get(id)
    if (!row || (row.userId !== owner && user.role !== 'admin')) fail('找不到模型', 404)
    return publicModel(row, owner)
  }
  ctx.modelPath = (user, id) => path(ctx.model(user, id))
  function checkQuota(owner, size) {
    const { entries, bytes } = quota.get(owner)
    if (entries >= limits.maxEntries || bytes + size > limits.maxBytes)
      fail('个人模型库已达 200 个或 512 MiB，请先清理未引用的文件', 413)
    if (total.get().bytes + size > 4096 * MiB) fail('工作室模型库已满，请联系管理员', 507)
  }

  let active = 0
  async function limited(action) {
    if (active >= 2) fail('模型处理中，请稍后重试', 429)
    active++
    try {
      return await action()
    } finally {
      active--
    }
  }
  async function save(user, rawName, bytes) {
    const owner = identity(user)
    const { name, format } = filename(rawName)
    if (!(bytes instanceof Uint8Array) || !bytes.length) fail('文件为空')
    if (bytes.length > maxSize) fail('模型不能超过 80 MiB', 413)
    const digest = createHash('sha256').update(bytes).digest('hex')
    const prior = duplicate.get(owner, digest, format)
    if (prior) return publicModel(prior, owner)
    checkQuota(owner, bytes.length)
    const geometry = await inspect(format, bytes, 0, true)
    const model = {
      id: randomUUID(),
      name,
      format,
      size: bytes.length,
      ...geometry,
      createdAt: new Date().toISOString(),
    }
    // Serialize the quota recheck and insert, including deduplication of concurrent uploads.
    db.exec('BEGIN IMMEDIATE')
    try {
      const existing = duplicate.get(owner, digest, format)
      if (existing) {
        db.exec('COMMIT')
        return publicModel(existing, owner)
      }
      checkQuota(owner, bytes.length)
      insert.run(
        model.id,
        owner,
        name,
        format,
        bytes.length,
        digest,
        model.triangles,
        JSON.stringify(model.dimensions),
        model.createdAt,
      )
      if (model.geometry)
        measure.run(
          model.id,
          model.geometry.volumeMm3,
          model.geometry.surfaceMm2,
          model.geometry.projectedZMm2,
        )
      writeFileSync(path(model), bytes, { mode: 0o600, flag: 'wx' })
      db.exec('COMMIT')
      return model
    } catch (error) {
      db.exec('ROLLBACK')
      if (error.statusCode) throw error
      fail('模型未能保存，请检查存储空间', 503)
    }
  }
  async function geometryOnly(user, id) {
    const model = ctx.model(user, id)
    const source = await readFile(path(model))
    const bytes = await inspect(model.format, source, model.triangles)
    return Buffer.from(bytes.buffer)
  }
  // Blender only sees triangle data, never project metadata or references.
  ctx.withMesh = (user, id, callback) =>
    limited(async () => {
      const bytes = await geometryOnly(user, id)
      const target = join(dir, randomUUID() + '.temp.stl')
      await writeFile(target, bytes, { flag: 'wx', mode: 0o600 })
      try {
        return await callback(target)
      } finally {
        await unlink(target)
      }
    })
  ctx.saveModel = (user, rawName, bytes) => limited(() => save(user, rawName, bytes))
  app.post('/api/models', { bodyLimit: maxSize + MiB }, async (req) =>
    limited(async () => {
      identity(req.user)
      if (!req.isMultipart()) fail('请使用文件上传表单', 415)
      let bytes, name
      try {
        const limits = { files: 1, fields: 0, parts: 2, fileSize: maxSize + 1 }
        for await (const part of req.parts({ limits })) {
          if (part.type !== 'file' || part.fieldname !== 'file' || bytes) fail('请只上传一个模型文件', 400)
          name = part.filename
          filename(name)
          bytes = await part.toBuffer()
          if (part.file.truncated || bytes.length > maxSize) fail('模型不能超过 80 MiB', 413)
        }
      } catch (error) {
        if (error.statusCode === 415) throw error
        if (error.statusCode === 413) fail('仅支持单个 80 MiB 以内的模型文件', 413)
        fail('无法接收文件，请只上传一个模型文件', 400)
      }
      if (!bytes) fail('请上传模型文件', 400)
      return { model: await save(req.user, name, bytes) }
    }),
  )
  // Commit removal and a cleanup receipt together. Retry interrupted unlinks at startup.
  db.exec('CREATE TABLE IF NOT EXISTS model_cleanup (id TEXT PRIMARY KEY, format TEXT NOT NULL)')
  const finish = db.prepare('DELETE FROM model_cleanup WHERE id = ?')
  function cleanFile(row) {
    if (!/^[0-9a-f-]{36}$/.test(row.id) || !['stl', 'obj', '3mf'].includes(row.format) || query.get(row.id))
      return false
    try {
      unlinkSync(path(row))
    } catch (error) {
      if (error.code !== 'ENOENT') return false
    }
    finish.run(row.id)
    return true
  }
  for (const row of db.prepare('SELECT * FROM model_cleanup').all()) cleanFile(row)
  app.get('/api/models', async (req) => library(identity(req.user)))
  app.delete('/api/models/:id', async (req) => {
    const owner = identity(req.user)
    const id = req.params.id
    if (req.body?.confirmId !== id) fail('请明确确认要删除的模型', 400)
    db.exec('BEGIN IMMEDIATE')
    let row
    try {
      row = query.get(id)
      if (!row || row.userId !== owner) fail('模型已移除或不存在', 404)
      if (!hasJobs.get()) fail('无法确认模型引用，请稍后再试', 503)
      if (db.prepare('SELECT 1 FROM jobs WHERE model_id = ? LIMIT 1').get(id))
        fail('已有任务引用此模型，不能删除', 409)
      db.prepare('INSERT INTO model_cleanup VALUES (?,?)').run(row.id, row.format)
      db.prepare('DELETE FROM models WHERE userId=? AND id=?').run(owner, id)
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
    return { removed: id, cleanupPending: !cleanFile(row) }
  })
  app.get('/api/models/:id/preview', async (req, reply) => {
    const bytes = await limited(() => geometryOnly(req.user, req.params.id))
    return reply
      .type('application/octet-stream')
      .header('Cache-Control', 'private, no-store')
      .header('X-Content-Type-Options', 'nosniff')
      .send(bytes)
  })
  app.get('/api/models/:id/download', async (req, reply) => {
    const model = ctx.model(req.user, req.params.id)
    return reply
      .type('application/octet-stream')
      .header('Cache-Control', 'private, no-store')
      .header('X-Content-Type-Options', 'nosniff')
      .header(
        'Content-Disposition',
        'attachment; filename="model.' +
          model.format +
          "\"; filename*=UTF-8''" +
          encodeURIComponent(model.name).replaceAll('(', '%28').replaceAll(')', '%29'),
      )
      .send(createReadStream(path(model)))
  })
}

// Geometry parsing runs outside the HTTP event loop. Only bounded geometry results cross back.
export function inspect(format, source, previewFaces = 0, measureGeometry = false) {
  return new Promise((resolve, reject) => {
    const bytes = Uint8Array.from(source)
    const worker = new Worker(new URL(import.meta.url), {
      workerData: { task: 'inspect-model', bytes, format, previewFaces, measureGeometry },
      transferList: [bytes.buffer],
      execArgv: [],
      resourceLimits: { maxOldGenerationSizeMb: 320, stackSizeMb: 4 },
    })
    function invalid(message = badModel) {
      reject(Object.assign(new Error(message), { statusCode: 422 }))
    }
    const timeout = setTimeout(() => {
      void worker.terminate()
      invalid('模型解析超时，请先减面或导出二进制 STL')
    }, 30_000)
    let answered = false
    worker.once('message', (response) => {
      answered = true
      if (response.error) invalid(response.error)
      else resolve(response)
    })
    worker.once('error', () => invalid())
    worker.once('exit', () => {
      clearTimeout(timeout)
      if (!answered) invalid()
    })
  })
}

// Work in the worker only, on the same transformed triangles as the preview.
// This estimates material in a mesh, not printability or absence of self-intersections.
const maxMeasuredFaces = 65_536
function measureMesh(points, faces) {
  if (faces < 4 || faces % 2) return
  // Weld by exact coordinates. A tolerance could close a real gap. Each edge
  // must occur once in each direction, connecting the faces of one shell.
  const vertices = new Map()
  const edges = new Map()
  const parent = new Uint32Array(faces + 1)
  function root(i) {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]]
      i = parent[i]
    }
    return i
  }
  const ids = [0, 0, 0]
  for (let face = 1, i = 0; face <= faces; face++) {
    parent[face] = face
    for (let j = 0; j < 3; j++, i += 3) {
      const key = points[i] + ',' + points[i + 1] + ',' + points[i + 2]
      if (!vertices.has(key)) {
        if (vertices.size >= faces) return
        vertices.set(key, vertices.size)
      }
      ids[j] = vertices.get(key)
    }
    for (let j = 0; j < 3; j++) {
      const a = ids[j],
        b = ids[(j + 1) % 3]
      if (a === b) return
      const key = Math.min(a, b) * maxMeasuredFaces + Math.max(a, b)
      const direction = a < b ? 1 : -1
      const other = edges.get(key)
      if (other === undefined) edges.set(key, direction * face)
      else {
        if (other * direction >= 0) return
        edges.set(key, 0)
        parent[root(face)] = root(Math.abs(other))
      }
    }
  }
  if (edges.size * 2 !== faces * 3) return

  // Sum signed tetrahedra about a nearby point to avoid cancellation for
  // far-translated parts. Do not take absolute values triangle by triangle:
  // concave regions must subtract from the total.
  const shells = new Map()
  let surfaceMm2 = 0,
    projectedZMm2 = 0
  for (let face = 1, i = 0; face <= faces; face++, i += 9) {
    const id = root(face)
    let shell = shells.get(id)
    if (!shell) {
      if (shells.size >= 32) return
      const origin = points.subarray(i, i + 3)
      shell = { origin, lo: [...origin], hi: [...origin], signed: 0, magnitude: 0 }
      shells.set(id, shell)
    }
    for (let j = i; j < i + 9; j += 3) {
      for (let k = 0; k < 3; k++) {
        shell.lo[k] = Math.min(shell.lo[k], points[j + k])
        shell.hi[k] = Math.max(shell.hi[k], points[j + k])
      }
    }
    const x = points[i],
      y = points[i + 1],
      z = points[i + 2]
    const ux = points[i + 3] - x,
      uy = points[i + 4] - y,
      uz = points[i + 5] - z
    const vx = points[i + 6] - x,
      vy = points[i + 7] - y,
      vz = points[i + 8] - z
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx
    const area = Math.hypot(nx, ny, nz) / 2
    if (!area) return
    surfaceMm2 += area
    // Counts top and bottom skins separately, not the footprint of their union.
    projectedZMm2 += Math.abs(nz) / 2
    const o = shell.origin
    const six = (x - o[0]) * nx + (y - o[1]) * ny + (z - o[2]) * nz
    shell.signed += six
    shell.magnitude += Math.abs(six)
  }
  // A disjoint mirrored instance contributes positively. Nested or touching
  // boxes could be cavities or overlaps, which require actual slicing.
  let volumeMm3 = 0
  const parts = [...shells.values()]
  for (let i = 0; i < parts.length; i++) {
    const { lo, hi, signed, magnitude } = parts[i]
    const box = (hi[0] - lo[0]) * (hi[1] - lo[1]) * (hi[2] - lo[2])
    const volume = Math.abs(signed) / 6
    if (!(volume > magnitude * 1e-10 && volume <= box * (1 + 1e-8))) return
    for (let j = 0; j < i; j++) {
      const prev = parts[j]
      if (!lo.some((v, k) => v > prev.hi[k] || hi[k] < prev.lo[k])) return
    }
    volumeMm3 += volume
  }
  return { volumeMm3, surfaceMm2, projectedZMm2 }
}

// The preview is an inert, geometry-only binary STL. Keep it out of storage.
const preview = workerData?.previewFaces ? Buffer.alloc(84 + 50 * workerData.previewFaces) : null
function bounds(knownFaces = 0) {
  let emitted = 0
  // Cap optional coordinates at 4.5 MiB, skip allocation for large binary STLs,
  // and never construct topology maps for an over-budget OBJ or 3MF.
  let points =
    !preview && workerData?.measureGeometry && knownFaces <= maxMeasuredFaces
      ? new Float64Array(9 * (knownFaces || maxMeasuredFaces))
      : null
  let used = 0
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity]
  return {
    add(x, y, z) {
      if (!(Math.abs(x) <= 1e7 && Math.abs(y) <= 1e7 && Math.abs(z) <= 1e7)) fail()
      if (points && used >= points.length) points = null
      if (points) {
        points[used++] = x
        points[used++] = y
        points[used++] = z
      }
      if (preview) {
        const offset = 96 + 50 * Math.floor(emitted / 3) + 12 * (emitted % 3)
        preview.writeFloatLE(x, offset)
        preview.writeFloatLE(y, offset + 4)
        preview.writeFloatLE(z, offset + 8)
        emitted++
      }
      lo[0] = Math.min(lo[0], x)
      lo[1] = Math.min(lo[1], y)
      lo[2] = Math.min(lo[2], z)
      hi[0] = Math.max(hi[0], x)
      hi[1] = Math.max(hi[1], y)
      hi[2] = Math.max(hi[2], z)
    },
    finish(triangles) {
      const dimensions = hi.map((v, i) => Math.round((v - lo[i]) * 1000) / 1000)
      if (!triangles || triangles > maxTriangles || dimensions.filter((v) => v > 0).length < 2) fail()
      if (preview) {
        if (triangles !== workerData.previewFaces || emitted !== triangles * 3) fail()
        preview.writeUInt32LE(triangles, 80)
      }
      const result = { triangles, dimensions }
      if (points && used === triangles * 9 && dimensions.every((d) => d > 0)) {
        const geometry = measureMesh(points, triangles)
        if (geometry) result.geometry = geometry
      }
      return result
    },
  }
}
function number(s) {
  if (typeof s !== 'string' || s.length > 64 || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(s))
    fail()
  const value = Number(s)
  if (!Number.isFinite(value)) fail()
  return value
}

function* lines(bytes) {
  let start = 0
  while (start < bytes.length) {
    const nl = bytes.indexOf(10, start)
    const end = nl < 0 ? bytes.length : nl
    if (end - start > 65_536) fail()
    const line = bytes.toString('utf8', start, end).trim()
    start = end + 1
    if (line.includes('\0')) fail()
    if (line) yield line
  }
}
function stl(bytes) {
  const count = bytes.length >= 84 && bytes.readUInt32LE(80)
  const binary = count && bytes.length === 84 + count * 50
  const box = bounds(binary ? count : 0)
  if (binary) {
    for (let i = 0; i < count; i++) {
      for (let offset = 96 + 50 * i, j = 0; j < 3; offset += 12, j++) {
        box.add(bytes.readFloatLE(offset), bytes.readFloatLE(offset + 4), bytes.readFloatLE(offset + 8))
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
function obj(bytes) {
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

async function threeMF(bytes) {
  const archive = await yauzl.fromBufferPromise(bytes, { strictFileNames: true, validateEntrySizes: true })
  const parts = new Map()
  let expanded = 0,
    triangles = 0,
    vertices = 0
  if (archive.entryCount > 1024) fail()
  for await (const entry of archive.eachEntry()) {
    const file = entry.fileName.toLowerCase()
    expanded += entry.uncompressedSize
    if (expanded > 128 * MiB || entry.isEncrypted()) fail('3MF 须未加密且解包小于 128 MiB')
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
    const stream = await archive.openReadStreamPromise(entry)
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

if (!isMainThread && workerData?.task === 'inspect-model') {
  try {
    const bytes = Buffer.from(workerData.bytes.buffer)
    const result = await { obj, stl, '3mf': threeMF }[workerData.format](bytes)
    if (preview) parentPort.postMessage(preview, [preview.buffer])
    else parentPort.postMessage(result)
  } catch (e) {
    parentPort.postMessage({ error: e.statusCode === 422 ? e.message : badModel })
  }
}
