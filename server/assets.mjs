import { h3cDiameterWarning } from '../src/preview-settings.mjs'
import { h3c } from '../src/catalog.mjs'
import { stockOf } from '../src/material-stock.mjs'
import { receiptError } from '../src/material-receipt.mjs'
import { z } from 'zod'
import { createHash, randomUUID } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'

// Names are allow-listed, not copied from arbitrary household asset entries.
const tools = new Map([
  ['Bambu Lab H3C', '打印机'],
  ['AMS 3H', '供料系统'],
  ['纹理 PEI 打印板', '打印板'],
  ['增稳低温打印板', '打印板'],
  ['工程材料打印板', '打印板'],
  ['1.75 mm 打印头', '打印头'],
  ['2.85 mm 打印头', '打印头'],
  ['水口钳', '后处理'],
  ['锉刀', '后处理'],
  ['什锦锉', '后处理'],
  ['去毛刺刀', '后处理'],
  ['刮铲', '后处理'],
  ['护目镜', '防护'],
  ['游标卡尺', '测量'],
  ['数显卡尺', '测量'],
  ['数显游标卡尺', '测量'],
  ['密封袋', '保存'],
  ['干燥剂', '保存'],
  ['空料盘', '料盘'],
  ['可复用料盘', '料盘'],
])
const labels = ['带盘', '补充装', '待核盘']
const valid = (condition) => {
  if (!condition) throw new Error('库存格式不兼容')
}
const label = (value) => typeof value === 'string' && value.trim() && value.length <= 120
const mass = (n) =>
  Number.isFinite(n) && Math.abs(n) < 1e8 && n === Math.round((n + Number.EPSILON) * 100) / 100
const round = (n) => Math.round((n + Number.EPSILON) * 100) / 100
const isH3C = (device) => device.id === 'h3c' && device.support === 'h3c'
const slotNumber = (n, device) => Number.isInteger(n) && n >= 1 && n <= device.slotDiameters.length
const fits = (n, item, device) =>
  device.support !== 'display' &&
  item?.diameter === device.slotDiameters[n - 1] &&
  (!isH3C(device) || !h3cDiameterWarning(item))
const fail = (statusCode, message) => {
  throw Object.assign(new Error(message), { statusCode })
}

function project(data) {
  valid(
    data?.version === 1 && ['assets', 'rolls', 'prints', 'adjustments'].every((k) => Array.isArray(data[k])),
  )
  const balance = new Map()
  for (const r of data.rolls) {
    valid(label(r.id) && !balance.has(r.id) && mass(r.netG) && r.netG > 0)
    balance.set(r.id, r.netG)
  }
  function change(id, amount) {
    valid(balance.has(id) && mass(amount))
    balance.set(id, round(balance.get(id) + amount))
  }
  for (const p of data.prints) {
    valid(Array.isArray(p.lines))
    for (const l of p.lines) {
      valid(mass(l.grams) && l.grams > 0)
      change(l.rollId, -l.grams)
    }
  }
  for (const a of data.adjustments) change(a.rollId, a.delta)

  const groups = new Map()
  for (const r of data.rolls) {
    const grams = balance.get(r.id)
    valid(grams >= 0 && grams <= r.netG && (r.shared === undefined || typeof r.shared === 'boolean'))
    if (!grams || r.shared === false) continue
    valid(
      [r.brand, r.material, r.color].every(label) &&
        typeof r.code === 'string' &&
        labels.includes(r.pack) &&
        typeof r.hex === 'string' &&
        /^#[a-f\d]{6}$/i.test(r.hex) &&
        typeof r.verified === 'boolean' &&
        Number.isFinite(r.diameter) &&
        r.diameter > 0,
    )
    const { brand, material, color, diameter } = r
    const hex = r.hex.toLowerCase()
    const key = JSON.stringify([brand, material, color, r.code, hex, diameter])
    const id = 'm_' + createHash('sha256').update(key).digest('hex').slice(0, 24)
    if (!groups.has(id))
      groups.set(id, {
        id,
        brand,
        material,
        color,
        hex,
        diameter,
        grams: 0,
        rolls: 0,
        verified: true,
        verifiedG: 0,
        pendingG: 0,
        verifiedRolls: 0,
        maxVerifiedRollG: 0,
        loaded: [],
        pack: r.pack,
      })
    const g = groups.get(id)
    g.grams = round(g.grams + grams)
    g.rolls++
    if (r.verified) {
      g.verifiedG = round(g.verifiedG + grams)
      g.verifiedRolls++
      g.maxVerifiedRollG = Math.max(g.maxVerifiedRollG, grams)
    } else {
      g.pendingG = round(g.pendingG + grams)
      g.verified = false
    }
    if (g.pack !== r.pack) g.pack = '混合包装'
  }
  const equipment = new Map()
  for (const a of data.assets) {
    valid(a.shared === undefined || typeof a.shared === 'boolean')
    if (a.shared === false || !tools.has(a.name)) continue
    valid(Number.isSafeInteger(a.count) && a.count > 0 && typeof a.verified === 'boolean')
    const item = equipment.get(a.name) || {
      name: a.name,
      category: tools.get(a.name),
      count: 0,
      verified: true,
    }
    item.count += a.count
    item.verified &&= a.verified
    equipment.set(a.name, item)
  }
  return { materials: Array.from(groups.values()), tools: Array.from(equipment.values()) }
}

function liveMapping(printer, materials, device) {
  if (!printer?.connected || !Array.isArray(printer.slots)) return []
  const slots = new Map()
  for (const s of printer.slots) {
    if (!slotNumber(s?.slot, device)) continue
    const matches = materials.filter(
      (m) =>
        fits(s.slot, m, device) &&
        (s.materialId
          ? s.materialId === m.id
          : m.material.toLowerCase() === String(s.material).toLowerCase() &&
            m.hex === String(s.hex).toLowerCase()),
    )
    // A repeated slot or ambiguous SKU must not appear as a confirmed match.
    const id = !slots.has(s.slot) && matches.length === 1 ? matches[0].id : null
    const slot = { slot: s.slot, materialId: id }
    // Only expose an estimate for a unique match, never merge it into the ledger.
    if (id && Number.isFinite(s.grams) && s.grams >= 0 && s.grams <= 5000) slot.reportedG = s.grams
    slots.set(s.slot, slot)
  }
  const result = [...slots.values()].sort((a, b) => a.slot - b.slot)
  for (const { slot, materialId } of result) {
    const item = materials.find((m) => m.id === materialId)
    if (item) item.loaded.push(slot)
  }
  return result
}

const textField = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[^\u0000-\u001f\u007f]+$/)
const common = {
  id: z.string().min(1).max(64).optional(),
  version: z.number().int().positive().optional(),
  verified: z.boolean().default(false),
  active: z.boolean().default(true),
}
const changeSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('material'),
    item: z.strictObject({
      ...common,
      brand: textField,
      material: textField,
      color: textField,
      hex: z
        .string()
        .regex(/^#[a-f\d]{6}$/i)
        .toLowerCase(),
      diameter: z.union([z.literal(1.75), z.literal(2.85)]),
      pack: z.enum([...labels, '混合包装']),
      rolls: z.number().int().min(0).max(100000),
      grams: z.number().nonnegative().refine(mass),
      verifiedRolls: z.number().int().positive().max(100000).optional(),
      verifiedG: z.number().positive().refine(mass).optional(),
      maxVerifiedRollG: z.number().positive().refine(mass).nullable().optional(),
    }),
  }),
  z.strictObject({
    kind: z.literal('tool'),
    item: z.strictObject({
      ...common,
      name: textField,
      category: textField,
      count: z.number().int().min(0).max(100000),
    }),
  }),
])

function localInventory(db, readManual, writeManual) {
  db.exec(`CREATE TABLE IF NOT EXISTS printroom_inventory (
    id TEXT PRIMARY KEY, kind TEXT NOT NULL, sku TEXT UNIQUE NOT NULL,
    details TEXT NOT NULL, version INTEGER NOT NULL, updated_at TEXT NOT NULL
  )`)
  const rows = db.prepare('SELECT * FROM printroom_inventory ORDER BY rowid')
  const lookup = db.prepare('SELECT * FROM printroom_inventory WHERE id=?')
  const duplicate = db.prepare('SELECT id FROM printroom_inventory WHERE sku=? AND id!=?')
  const save = db.prepare(`INSERT INTO printroom_inventory(id,kind,sku,details,version,updated_at)
    VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET sku=excluded.sku,details=excluded.details,
      version=excluded.version,updated_at=excluded.updated_at`)

  function read(admin = false) {
    const result = { materials: [], tools: [], updatedAt: null, connected: true }
    for (const row of rows.all()) {
      if (!result.updatedAt || row.updated_at > result.updatedAt) result.updatedAt = row.updated_at
      const { active, ...spec } = JSON.parse(row.details)
      const material = row.kind === 'material'
      const list = material ? result.materials : result.tools
      if (admin) list.push({ ...spec, active, id: row.id, version: row.version })
      else if (active && (material ? spec.grams : spec.count) > 0) {
        if (material) list.push({ ...spec, ...stockOf(spec), id: row.id, loaded: [] })
        else list.push(spec)
      }
    }
    return result
  }

  function update(body) {
    const parsed = changeSchema.safeParse(body)
    if (!parsed.success) fail(400, '请检查名称、颜色、线径、数量和余量，克数最多保留两位小数')
    const { kind, item } = parsed.data
    const { id, version, ...spec } = item
    const material = kind === 'material'
    const issue = material && receiptError(spec)
    if (issue) fail(400, issue)
    const key = material ? [spec.brand, spec.material, spec.color, spec.hex, spec.diameter] : [spec.name]
    const sku = JSON.stringify(key).toLowerCase()
    const ref = id ?? (material ? 'm_' : 't_') + randomUUID()
    db.exec('BEGIN IMMEDIATE')
    try {
      const previous = lookup.get(ref)
      if (id && previous?.kind !== kind) fail(404, '未找到这条记录，请刷新')
      if (version !== previous?.version) fail(409, '记录已经变更，请刷新清单后重新编辑')
      if (duplicate.get(sku, ref)) fail(409, '已有同款记录，请在原记录中修改或重新启用')
      const now = new Date().toISOString()
      if (material && previous) {
        const changed = previous.sku !== sku
        if (changed && db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='jobs'").get()) {
          const pending = db.prepare(`SELECT 1 FROM jobs, json_each(jobs.settings,'$.materialIds') AS chosen
            WHERE jobs.status NOT IN ('completed','cancelled','failed') AND chosen.value=? LIMIT 1`)
          if (pending.get(ref)) fail(409, '未结束的任务正在使用该款，请先处理任务或新增其他材料')
        }
        const manual = readManual.get()
        if (manual) {
          const slots = JSON.parse(manual.slots)
          const count = slots.filter((s) => s.materialId === ref).length
          if (count && (!spec.active || changed || count > spec.rolls)) {
            const time = Math.max(Date.now(), Date.parse(manual.updated_at) + 1)
            writeManual.run(
              JSON.stringify(slots.filter((s) => s.materialId !== ref)),
              new Date(time).toISOString(),
            )
          }
        }
      }
      save.run(ref, kind, sku, JSON.stringify(spec), (version ?? 0) + 1, now)
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
    return { ...read(true), savedId: ref }
  }
  return { read, update }
}

export default async function register(app, ctx) {
  const file = ctx.config.inventoryFile ?? process.env.PRINTROOM_INVENTORY
  const { db } = ctx
  const device = ctx.catalog?.active ?? h3c
  const diameters = device.slotDiameters
  // Keep the original H3C records. Other profiles are independent even after a restart.
  const scope = isH3C(device)
    ? ''
    : '_' +
      createHash('sha256')
        .update(JSON.stringify([device.id, diameters]))
        .digest('hex')
        .slice(0, 24)
  const slotTable = (file ? 'printroom_manual_slots' : 'printroom_local_slots') + scope
  db.exec(`CREATE TABLE IF NOT EXISTS ${slotTable} (
    id INTEGER PRIMARY KEY CHECK(id=1), slots TEXT NOT NULL, updated_at TEXT NOT NULL
  )`)
  const read = db.prepare(`SELECT slots, updated_at FROM ${slotTable} WHERE id=1`)
  const write = db.prepare(`INSERT INTO ${slotTable}(id,slots,updated_at)
    VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET slots=excluded.slots,updated_at=excluded.updated_at`)
  const local = file ? null : localInventory(db, read, write)
  function requireLocal(request) {
    if (request.user?.role !== 'admin') fail(403, '只有管理员可管理库存')
    if (!local) fail(409, '已连接只读账本，请在源账本中修改')
  }
  app.get('/api/admin/inventory', async (request) => {
    requireLocal(request)
    return local.read(true)
  })
  app.post('/api/admin/inventory', async (request) => {
    requireLocal(request)
    return local.update(request.body)
  })
  let cached
  function inventory() {
    if (local) return local.read()
    const stat = statSync(file)
    valid(stat.isFile() && stat.size <= 16 * 1024 * 1024)
    const key = [stat.dev, stat.ino, stat.size, stat.mtimeMs, stat.ctimeMs].join('-')
    if (key !== cached?.key) cached = { key, projection: project(JSON.parse(readFileSync(file, 'utf8'))) }
    return { ...structuredClone(cached.projection), connected: true, updatedAt: stat.mtime.toISOString() }
  }

  ctx.assets = () => {
    let result
    try {
      result = inventory()
    } catch {
      cached = undefined
      result = { materials: [], tools: [], connected: false, updatedAt: null }
    }
    for (const item of result.materials) item.available = diameters.some((_, i) => fits(i + 1, item, device))
    const manual = read.get()
    const manualSlots = manual ? JSON.parse(manual.slots) : []
    const liveSlots = isH3C(device) ? liveMapping(ctx.printer?.(), result.materials, device) : []
    return {
      ...result,
      inventoryMode: local ? 'local' : 'file',
      manualSlots,
      manualUpdatedAt: manual?.updated_at ?? null,
      liveSlots,
    }
  }
  app.get('/api/assets', async (request) => {
    if (!request.user) fail(401, '请登录')
    return ctx.assets()
  })
  app.put('/api/admin/slots', async (request) => {
    if (request.user?.role !== 'admin') fail(403, '只有管理员可登记料槽')
    const { slots, manualUpdatedAt } = request.body ?? {}
    if (device.support === 'display') fail(409, '当前机型仅供展示')
    if (request.body?.deviceId !== undefined && request.body.deviceId !== device.id)
      fail(409, '设备已经变更，请刷新后再登记')
    if (!Array.isArray(slots) || slots.length > diameters.length)
      fail(400, '请提交 0–' + diameters.length + ' 个料槽')
    const snapshot = ctx.assets()
    if (!snapshot.connected) fail(503, '库存暂不可用，未更改料槽')
    if (manualUpdatedAt !== undefined && manualUpdatedAt !== snapshot.manualUpdatedAt) {
      fail(409, '料槽已被更新，请关闭后重新登记')
    }
    const seen = new Set()
    const counts = new Map()
    const clean = slots.map((s) => {
      if (!slotNumber(s?.slot, device) || seen.has(s.slot))
        fail(400, '槽号需在 1–' + diameters.length + ' 之间，且不可重复')
      seen.add(s.slot)
      const item = snapshot.materials.find((m) => m.id === s.materialId)
      if (!item?.available) fail(400, '请选择有库存且线径适配的耗材')
      if (!fits(s.slot, item, device))
        fail(
          400,
          isH3C(device)
            ? '8 号仅适配 2.85 mm TPU，其他槽仅适配 1.75 mm 耗材'
            : '该槽位仅适配 ' + diameters[s.slot - 1] + ' mm 耗材',
        )
      const count = (counts.get(item.id) ?? 0) + 1
      if (count > item.rolls) fail(400, '登记的料槽数超过该款的账面卷数')
      counts.set(item.id, count)
      return { slot: s.slot, materialId: item.id }
    })
    const timestamp = Math.max(Date.now(), (Date.parse(snapshot.manualUpdatedAt) || 0) + 1)
    write.run(JSON.stringify(clean.sort((a, b) => a.slot - b.slot)), new Date(timestamp).toISOString())
    return ctx.assets()
  })
}
