import { readFileSync, statSync } from 'node:fs'
import { z } from 'zod'
import { presets, defaultCatalog } from '../src/catalog.mjs'

const id = z.string().regex(/^[a-z][a-z0-9-]{0,31}$/)
const text = z
  .string()
  .trim()
  .min(1)
  .max(32)
  .regex(/^[\p{L}\p{N} +_.()-]+$/u)
const settings = {
  slotDiameters: z
    .array(z.literal([1.75, 2.85]))
    .min(1)
    .max(16)
    .optional(),
  nozzles: z
    .array(z.literal([0.2, 0.4, 0.6, 0.8]))
    .min(1)
    .max(4)
    .refine((values) => new Set(values).size === values.length)
    .optional(),
}
const edge = z.number().positive().max(10000)
const entry = z.union([
  id,
  z.strictObject({ id, ...settings }),
  z.strictObject({ id, brand: text, model: text, volume: z.tuple([edge, edge, edge]), ...settings }),
])
const schema = z.strictObject({ activeId: id, models: z.array(entry).min(1).max(32) })

function profile(raw) {
  const config = typeof raw === 'string' ? { id: raw } : raw
  const base = presets.find((p) => p.id === config.id)
  if (base) {
    if ('brand' in config || (base.id === 'h3c' && config.slotDiameters)) {
      throw Error('不能覆盖内置机型信息或 H3C 料槽')
    }
    return { ...base, ...config }
  }
  if (!('brand' in config)) throw Error('未知的机型编号，请为自定义机型提供品牌、型号和尺寸')
  return {
    ...config,
    family: 'generic',
    slotDiameters: config.slotDiameters ?? [1.75],
    nozzles: config.nozzles ?? [0.4],
    support: 'manual',
    note: '自定义机型，尺寸与料槽以机主登记为准',
  }
}

export function parseCatalog(input) {
  const result = schema.safeParse(input)
  if (!result.success) throw Error('机型目录格式错误，请核对机型、尺寸和允许公开的字段')
  const { activeId, models: entries } = result.data
  const models = entries.map(profile).map((p) => (p.id === activeId ? p : { ...p, support: 'display' }))
  if (new Set(models.map((m) => m.id)).size !== models.length) throw Error('机型编号重复')
  const active = models.find((p) => p.id === activeId)
  if (!active) throw Error('活动机型须在公开目录内')
  return { activeId, active, models }
}

export function loadCatalog(file = process.env.PRINTROOM_CATALOG_FILE) {
  if (!file) return defaultCatalog
  let json
  try {
    const info = statSync(file)
    if (!info.isFile() || info.size > 65536) throw Error()
    json = JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    throw Error('无法读取机型目录，请提供不超过 64 KiB 的 JSON 文件')
  }
  return parseCatalog(json)
}

export default async function register(app, ctx) {
  ctx.catalog = loadCatalog(ctx.config?.catalogFile)
  app.get('/api/catalog', async () => ctx.catalog)
}
