import { readFile } from 'node:fs/promises'
import { z } from 'zod'
import { localModels } from '../src/workshop/catalog.mjs'
import { makerModels } from '../src/workshop/makerworld.mjs'
import { searchModels } from '../src/workshop/search.mjs'

const entries = [
  ...localModels.map((item) => ({ ...item, kind: 'local' })),
  ...makerModels.map((item) => ({ ...item, kind: 'makerworld' })),
]
const filters = z.strictObject({
  q: z.string().trim().max(2048).optional(),
  source: z.enum(['local', 'makerworld', 'all']).default('all'),
  maxEdge: z
    .string()
    .regex(/^\d{1,5}(?:\.\d{1,3})?$/)
    .transform(Number)
    .pipe(z.number().positive())
    .optional(),
})
const selection = z.strictObject({ id: z.string().regex(/^[a-zA-Z0-9_-]{1,96}$/) })
const reject = (message, statusCode = 400) => {
  throw Object.assign(new Error(message), { statusCode })
}

// This catalogue has no personal data and never fetches a visitor-provided link.
// Stay on the authenticated route so all clients see the same site and session.
export default async function workshop(app, ctx) {
  app.get('/api/workshop', async (req) => {
    const parsed = filters.safeParse(req.query)
    if (!parsed.success) reject('请检查工坊关键词、来源或最大边长（毫米）')
    const { q, source, maxEdge } = parsed.data
    const candidates = source === 'all' ? entries : entries.filter((m) => m.kind === source)
    return { items: searchModels(candidates, { query: q, maxEdge }) }
  })
  app.post(
    '/api/workshop/import',
    {
      bodyLimit: 512,
      config: { rateLimit: { max: 20, timeWindow: 60000 } },
    },
    async (req) => {
      const parsed = selection.safeParse(req.body)
      if (!parsed.success) reject('请选择一个站内工坊模型')
      const item = localModels.find((m) => m.id === parsed.data.id)
      if (!item || !/^\/workshop\/[\w-]+\.stl$/.test(item.file)) reject('此作品不支持站内直接导入', 404)
      const file = new URL('../public' + item.file, import.meta.url)
      const bytes = await readFile(file).catch(() => reject('工坊模型暂时不可用', 503))
      if (bytes.length !== 84 + 50 * item.triangles || bytes.readUInt32LE(80) !== item.triangles)
        reject('模型与工坊目录不匹配，请联系站点管理员', 503)
      const model = await ctx.saveModel(req.user, item.title + '.stl', bytes)
      const source = ctx.recordSource(req.user, model.id, { kind: 'local', id: item.id }, false)
      return { model: { ...model, source } }
    },
  )
}
