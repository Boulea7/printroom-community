import { readFileSync, lstatSync, realpathSync, mkdirSync, writeFileSync } from 'node:fs'
import { isAbsolute, join, relative, sep } from 'node:path'
import { randomUUID } from 'node:crypto'
import { registerStudio } from './studio-receipt.mjs'
import { h3c } from '../src/catalog.mjs'

const isH3C = (device) => device.id === 'h3c' && device.support === 'h3c' && device.model === 'H3C'

const staleMs = 90_000
const fail = (statusCode, message) => {
  throw Object.assign(new Error(message), { statusCode })
}
const allowed = ['idle', 'printing', 'paused', 'error']
const oneOf = (value, max) => (Number.isFinite(value) && value >= 0 && value <= max ? value : null)
const validTime = (t) =>
  typeof t === 'string' &&
  Number.isFinite(Date.parse(t)) &&
  Date.now() - Date.parse(t) < staleMs &&
  Date.parse(t) - Date.now() < 5000
const materialName = (s) =>
  typeof s === 'string' &&
  /^(?:PLA|TPU|PVA|PETG|PET|ASA|ABS|PA|PC|PPS|PEBA|BVOH|PCTG|TPE|HIPS|PPA)[A-Za-z0-9+ ._\-/]{0,28}$/i.test(s)
const colorHex = (s) =>
  typeof s === 'string' && /^#?[0-9a-f]{6}([0-9a-f]{2})?$/i.test(s)
    ? '#' + s.replace('#', '').slice(0, 6).toLowerCase()
    : undefined

function slots(input) {
  if (!Array.isArray(input) || input.length > 9) return []
  const seen = new Set()
  const result = []
  for (const s of input) {
    if (!Number.isInteger(s?.slot) || s.slot < 1 || s.slot > 9 || seen.has(s.slot)) return []
    seen.add(s.slot)
    const item = { slot: s.slot }
    if (typeof s.materialId === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(s.materialId))
      item.materialId = s.materialId
    if (materialName(s.material)) item.material = s.material
    if (colorHex(s.hex)) item.hex = colorHex(s.hex)
    if (oneOf(s.grams, 5000) !== null) item.grams = s.grams
    result.push(item)
  }
  return result.sort((a, b) => a.slot - b.slot)
}

// Only emit a small shared projection. In particular, never emit raw task names,
// camera URLs, device identifiers, HA responses, printer messages or credentials.
export function projectPrinter(snapshot, source = 'file', device = h3c) {
  const native = isH3C(device)
  const result = {
    model: device.model,
    printerId: device.id,
    brand: device.brand,
    support: device.support,
    connected: false,
    state: 'offline',
    progress: null,
    remainingMin: null,
    updatedAt: null,
    slots: [],
    source,
    capabilities: device.support === 'display' ? [] : ['handoff'],
  }
  if (['file', 'home-assistant'].includes(source)) result.capabilities.push('refresh')
  if (
    snapshot?.model !== device.model ||
    (!native && (source !== 'file' || device.support !== 'manual' || snapshot?.printerId !== device.id)) ||
    (snapshot?.printerId !== undefined && snapshot.printerId !== device.id) ||
    snapshot.connected !== true ||
    !validTime(snapshot.updatedAt) ||
    !allowed.includes(snapshot.state)
  )
    return result
  const active = ['printing', 'paused'].includes(snapshot.state)
  return {
    ...result,
    connected: true,
    state: snapshot.state,
    updatedAt: new Date(snapshot.updatedAt).toISOString(),
    progress: active ? oneOf(snapshot.progress, 100) : null,
    remainingMin: active ? oneOf(snapshot.remainingMin, 100800) : null,
    slots: native ? slots(snapshot.slots) : [],
  }
}

function localJSON(path) {
  const stat = lstatSync(path)
  if (
    !stat.isFile() ||
    stat.size > 32768 ||
    stat.mode & 0o077 ||
    (process.getuid && stat.uid !== process.getuid())
  )
    throw Error('请检查文件权限和大小')
  return JSON.parse(readFileSync(path, 'utf8'))
}

const number = (str) => (typeof str === 'string' && /^\d+(\.\d+)?$/.test(str) ? Number(str) : null)
function minutes(entity) {
  const n = number(entity?.state)
  if (n === null) return null
  switch (entity.attributes?.unit_of_measurement) {
    case 'min':
      return Math.ceil(n)
    case 'h':
      return Math.ceil(n * 60)
    case 's':
      return Math.ceil(n / 60)
    default:
      return null
  }
}
async function homeAssistant(file) {
  const { url, entities, token } = localJSON(file)
  const base = new URL(url)
  if (
    (base.protocol !== 'https:' &&
      !(base.protocol === 'http:' && ['127.0.0.1', '[::1]'].includes(base.hostname))) ||
    base.username ||
    base.password ||
    base.pathname !== '/' ||
    base.search ||
    base.hash ||
    typeof token !== 'string' ||
    !token ||
    !entities?.status
  )
    throw Error('请检查本机 HA 配置')
  const get = async (id) => {
    if (!id || typeof id !== 'string' || !/^(binary_)?sensor\.[a-z0-9_]{1,150}$/.test(id)) return null
    const response = await fetch(new URL('/api/states/' + id, base), {
      headers: { Authorization: 'Bearer ' + token },
      signal: AbortSignal.timeout(5000),
      redirect: 'error',
    })
    if (!response.ok) return null
    const value = await response.json()
    return value.entity_id === id && !['unknown', 'unavailable'].includes(value.state) ? value : null
  }
  const refs = Array.isArray(entities.slots) ? entities.slots.slice(0, 9) : []
  const [status, progress, remaining, heartbeat, ...trays] = await Promise.all(
    [entities.status, entities.progress, entities.remaining, entities.heartbeat, ...refs].map((id) =>
      get(id).catch(() => null),
    ),
  )
  if (!status || (entities.heartbeat && heartbeat?.state !== 'on')) return null
  const beacon = heartbeat || status
  const state = {
    running: 'printing',
    printing: 'printing',
    prepare: 'printing',
    pause: 'paused',
    paused: 'paused',
    finish: 'idle',
    finished: 'idle',
    idle: 'idle',
    failed: 'error',
    error: 'error',
  }[String(status.state).toLowerCase()]
  return {
    connected: true,
    model: 'H3C',
    state,
    updatedAt: beacon.last_reported || beacon.last_updated,
    progress: number(progress?.state),
    remainingMin: minutes(remaining),
    slots: trays.flatMap((sensor, i) => {
      if (!sensor) return []
      const a = sensor.attributes || {}
      if (a.empty === true || a.unknown === true || ['Empty', '?'].includes(sensor.state))
        return [{ slot: i + 1 }]
      return [
        {
          slot: i + 1,
          material: materialName(a.name) ? a.name : materialName(sensor.state) ? sensor.state : a.type,
          hex: a.color,
          grams: a.remaining_weight_g,
        },
      ]
    }),
  }
}

export default async function register(app, ctx) {
  const device = ctx.catalog?.active ?? h3c
  const native = isH3C(device)
  if (ctx.db) registerStudio(app, ctx, native)
  const file =
    device.support === 'display' ? null : (ctx.config.printerFile ?? process.env.PRINTROOM_PRINTER_FILE)
  const ha = native ? (ctx.config.haFile ?? process.env.PRINTROOM_HA_FILE) : null
  if (file && ha) throw Error('设备状态只能指定一个来源')
  const source = file ? 'file' : ha ? 'home-assistant' : native ? 'none' : device.support
  let snapshot = null,
    inflight
  function refresh() {
    if (!ha) return Promise.resolve()
    if (!inflight)
      inflight = homeAssistant(ha)
        .then((value) => {
          snapshot = value
        })
        .catch(() => {
          snapshot = null
        })
        .finally(() => {
          inflight = null
        })
    return inflight
  }
  if (ha) {
    void refresh()
    const tick = setInterval(refresh, 20_000)
    tick.unref()
    app.addHook('onClose', async () => {
      clearInterval(tick)
      await inflight
    })
  }
  ctx.printer = () => {
    try {
      return projectPrinter(file ? localJSON(file) : snapshot, source, device)
    } catch {
      return projectPrinter(null, source, device)
    }
  }
  app.get('/api/printer', async () => ctx.printer())
  app.post('/api/admin/printer/:command', async (req) => {
    if (req.user?.role !== 'admin') fail(403, '仅管理员可刷新设备')
    if (req.params.command !== 'refresh') fail(400, '请在打印机或拓竹官方应用中操作')
    await refresh()
    return ctx.printer()
  })
  ctx.dispatch = async (job, path) => {
    if (job?.status !== 'ready') fail(409, '仅待开打的队首任务可交接')
    if (device.support === 'display' || (!native && device.support !== 'manual'))
      fail(409, '当前设备只支持展示')
    if (job.printerId && job.printerId !== device.id) fail(409, '任务与当前设备不匹配，请重新确认')
    const printer = ctx.printer()
    if (printer.connected && printer.state !== 'idle') fail(409, '设备忙碌或报错，请在实机检查后重试')
    let modelPath
    try {
      modelPath = relative(realpathSync(ctx.dataDir), realpathSync(path))
      if (
        !lstatSync(path).isFile() ||
        !modelPath ||
        isAbsolute(modelPath) ||
        modelPath.split(sep).includes('..')
      )
        throw Error()
    } catch {
      fail(409, '模型文件不可用，请重新上传')
    }
    const format = String(job.format || job.model?.format || '')
      .toLowerCase()
      .replace(/^\./, '')
    if (!['stl', 'obj', '3mf', 'step', 'stp'].includes(format)) fail(422, 'Studio 交接需要已识别的模型类型')
    const handoffId = randomUUID()
    const folder = join(ctx.dataDir, 'handoffs')
    const materials = ctx.assets?.().materials || []
    const ticket = {
      handoffId,
      printerId: device.id,
      printerModel: device.model,
      support: device.support,
      jobId: job.id,
      modelId: job.modelId,
      format,
      modelPath,
      createdAt: new Date().toISOString(),
      settings: job.settings,
      materials: (job.settings?.materialIds || []).map((id) => {
        const m = materials.find((x) => x.id === id)
        return m
          ? { id, brand: m.brand, material: m.material, color: m.color, hex: m.hex, diameter: m.diameter, loaded: m.loaded }
          : { id }
      }),
    }
    try {
      mkdirSync(folder, { recursive: true, mode: 0o700 })
      writeFileSync(join(folder, handoffId + '.json'), JSON.stringify(ticket, null, 2) + '\n', {
        mode: 0o600,
        flag: 'wx',
      })
    } catch {
      fail(500, '本机无法写入切片交接单')
    }
    return {
      dispatched: false,
      mode: native ? 'handoff' : 'manual',
      handoffId,
      message: native
        ? '已准备本机交接单。请在 Mac 上用 Bambu Studio 复核并发送，实机开打后再确认。'
        : '已准备 ' + device.model + ' 人工交接单，请使用对应设备的切片软件复核并在现场开打。',
    }
  }
}
