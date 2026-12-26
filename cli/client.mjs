import { mkdir, lstat, readFile, writeFile, rename, unlink } from 'node:fs/promises'
import { randomUUID, createHash } from 'node:crypto'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { createInterface, emitKeypressEvents } from 'node:readline'

const base = join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'printroom')
const current = join(base, 'current')

export function normalize(value) {
  let url
  try {
    url = new URL(value)
  } catch {
    throw Error('请指定有效的 --site https://域名')
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== '/' ||
    (url.protocol !== 'https:' && !(local && url.protocol === 'http:'))
  )
    throw Error('只接受 HTTPS 站点根地址，本机回环地址可用 HTTP')
  return url.origin
}

function sessionPath(site) {
  return join(base, createHash('sha256').update(site).digest('hex') + '.json')
}
async function ensureDir() {
  await mkdir(base, { recursive: true, mode: 0o700 })
  const stat = await lstat(base)
  if (
    !stat.isDirectory() ||
    (process.platform !== 'win32' && (stat.uid !== process.getuid() || stat.mode & 0o077))
  )
    throw Error('请检查个人 printroom 配置目录的所有者及权限，目录应设为 0700')
}
async function save(path, content) {
  await ensureDir()
  const tmp = join(base, randomUUID() + '.tmp')
  await writeFile(tmp, content, { mode: 0o600, flag: 'wx' })
  try {
    await rename(tmp, path)
  } catch (e) {
    await unlink(tmp).catch(() => {})
    throw e
  }
}
export async function getSite(value) {
  const raw = value || process.env.PRINTROOM_SITE || (await readFile(current, 'utf8').catch(() => null))
  if (!raw) throw Error('请先运行 printroom login 用户名 --site https://域名')
  return normalize(raw)
}

async function tokenFor(site) {
  await ensureDir()
  const path = sessionPath(site)
  const stat = await lstat(path).catch(() => null)
  if (!stat) throw Error('尚未登录此站点')
  if (
    !stat.isFile() ||
    (process.platform !== 'win32' && (stat.uid !== process.getuid() || stat.mode & 0o077))
  )
    throw Error('请检查会话文件所有者及权限，文件应设为 0600')
  let record
  try {
    record = JSON.parse(await readFile(path, 'utf8'))
  } catch {
    throw Error('请重新登录')
  }
  if (record.site !== site || typeof record.token !== 'string' || !record.token)
    throw Error('请重新登录此站点')
  return record.token
}

async function readPassword(stdin, site) {
  const input = process.stdin
  if (stdin) {
    if (input.isTTY) throw Error('交互登录请省略 --password-stdin')
    const lines = createInterface({ input, crlfDelay: Infinity })
    for await (const line of lines) return line
    throw Error('标准输入未收到密码')
  }
  if (!input.isTTY || !process.stderr.isTTY) throw Error('请在交互终端登录，或使用 --password-stdin')
  const original = input.isRaw
  emitKeypressEvents(input)
  input.setRawMode(true)
  input.resume()
  let cleanup
  try {
    return await new Promise((resolve, reject) => {
      const chars = []
      function keypress(str, key) {
        if (key?.ctrl && ['c', 'd'].includes(key.name)) return reject(Error('已取消登录'))
        if (['return', 'enter'].includes(key?.name)) return resolve(chars.join(''))
        if (key?.name === 'backspace') chars.pop()
        else if (key?.ctrl && key.name === 'u') chars.length = 0
        else if (str && !key?.ctrl && !key?.meta && !/[\u0000-\u001f\u007f]/u.test(str)) chars.push(...str)
      }
      input.on('keypress', keypress)
      process.stderr.write(site + ' 登录密码（不回显） ')
      cleanup = () => input.off('keypress', keypress)
    })
  } finally {
    cleanup?.()
    input.setRawMode(original)
    input.pause()
    process.stderr.write('\n')
  }
}

export function client(site, { pinSession = false } = {}) {
  let initialToken

  async function request(path, body, options = {}) {
    const headers = { 'X-Printroom-CLI': '1', Accept: 'application/json' }
    if (options.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey
    if (options.printerId) headers['X-Printroom-Printer'] = options.printerId
    if (!options.anonymous) {
      const token = await tokenFor(site)
      if (pinSession) {
        initialToken ??= token
        if (initialToken !== token) throw Error('登录用户或会话已切换，请重新开始本次操作')
      }
      headers.Authorization = 'Bearer ' + token
    }
    if (body !== undefined && !(body instanceof FormData)) {
      headers['Content-Type'] = 'application/json'
      body = JSON.stringify(body)
    }
    const method = body === undefined ? 'GET' : 'POST'
    let res
    try {
      res = await fetch(site + '/api/' + path, {
        method,
        body,
        headers,
        redirect: 'error',
        signal: AbortSignal.timeout(180000),
      })
    } catch {
      throw Error(
        method === 'GET' ? '无法访问站点，请检查地址与网络' : '请求未确认。请先查询最新状态，避免重复提交',
      )
    }
    if (res.ok && options.download) return res
    const result = await res.json().catch(() => null)
    if (!res.ok) {
      const hint = res.status === 401 ? '请检查登录信息或重新登录' : result?.error
      throw Object.assign(Error(typeof hint === 'string' ? hint : '请求失败 HTTP ' + res.status), {
        status: res.status,
      })
    }
    if (!result) throw Error('未收到预期的 JSON 响应')
    return result
  }
  return {
    request,
    async login(username, stdin) {
      await ensureDir()
      const password = await readPassword(stdin, site)
      if (!password) throw Error('密码不能为空')
      const { user, token } = await request(
        'login',
        { username, password, cli: true, remember: true },
        { anonymous: true },
      )
      if (!user || !token || typeof token !== 'string') throw Error('站点未签发 CLI 会话')
      await save(sessionPath(site), JSON.stringify({ site, token }) + '\n')
      await save(current, site)
      return { site, username: user.username, role: user.role }
    },
    async logout() {
      try {
        await request('logout', {})
      } catch (err) {
        if (err.status !== 401) throw err
      }
      await unlink(sessionPath(site)).catch((e) => {
        if (e.code !== 'ENOENT') throw e
      })
      return { site, loggedOut: true }
    },
  }
}

// These helpers are shared with the stdio server. Only local, fixed messages
// can be forwarded to an Agent as errors.
export class Hint extends Error {}
const pick = (row, keys) => Object.fromEntries(keys.map((key) => [key, row[key]]))
export const modelFields = ['id', 'name', 'size', 'format', 'triangles', 'dimensions', 'createdAt']

export function supportedFile(name) {
  return /\.(stl|obj|3mf)$/i.test(name) && !/\.(gcode|bgcode|gco|nc)(\.|$)/i.test(name)
}

export async function whoami(request, site) {
  const { user } = await request('me')
  if (!user) throw new Hint('请重新登录')
  return { site, username: user.username, role: user.role }
}

export async function workshop(
  request,
  site,
  { query = '', source = 'all', maxEdge, offset = 0, limit } = {},
) {
  const params = new URLSearchParams()
  if (!['all', 'local', 'makerworld'].includes(source)) throw new Hint('来源请选择 all、local 或 makerworld')
  if (query.trim().length > 80) throw new Hint('工坊搜索词限 80 字')
  if (query.trim()) params.set('q', query.trim())
  if (source !== 'all') params.set('source', source)
  if (maxEdge !== undefined) {
    if (!(maxEdge > 0 && maxEdge <= 10000 && Number(maxEdge.toFixed(3)) === maxEdge))
      throw new Hint('最长边应大于 0 且不超过 10000 mm，最多保留三位小数')
    params.set('maxEdge', String(maxEdge))
  }
  let items
  try {
    items = (await request('workshop' + (params.size ? '?' + params : ''))).items
  } catch (e) {
    if ([404, 405, 501].includes(e.status)) throw new Hint('此站点暂不支持工坊接口，请先升级或打开网页')
    throw e
  }
  if (!Array.isArray(items)) throw new Hint('未收到工坊目录，请检查站点版本')
  const rows = items.slice(offset, limit === undefined ? undefined : offset + limit).map((item) => {
    const local = item.kind === 'local'
    return {
      ...pick(item, ['kind', 'id', 'title', 'category', 'description', 'author', 'license']),
      ...(local
        ? pick(item, ['dimensions', 'triangles', 'material'])
        : { ...pick(item, ['region', 'url', 'profileId']), sourceModelId: item.modelId }),
      preview: site + '/#workshop?id=' + encodeURIComponent(item.id),
      importable: local,
    }
  })
  return {
    total: items.length,
    items: rows,
    notice: '仅查站内目录。工坊编号不是个人模型 ID。MakerWorld 仅列原作链接，请在原站核实许可并自行下载。',
  }
}

export async function importWorkshop(request, site, id, approve) {
  if (!/^[a-z0-9-]{1,80}$/.test(id) || id.startsWith('mw-'))
    throw new Hint('只可导入站内模型，请先查 workshop')
  const { items } = await workshop(request, site, { source: 'local' })
  const item = items.find((entry) => entry.id === id && entry.importable)
  if (!item) throw new Hint('此站内模型不可用，请重新查询工坊')
  const preview = { site, item, submitted: false }
  if ((await approve(item)) !== true)
    return { ...preview, imported: false, notice: '核对模型和许可后加 --confirm 入库。不会入队。' }
  const { model } = await request('workshop/import', { id })
  if (!model?.id) throw new Hint('入库结果未确认，请先查个人模型库')
  return { ...preview, imported: true, model: pick(model, modelFields), nextModelId: model.id }
}

function matchQuery(query, fields) {
  const normalize = (s) =>
    s
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[-_\s]/g, '')
  const values = fields.filter((v) => v != null).map((v) => normalize(String(v)))
  return query
    .trim()
    .split(/\s+/)
    .map(normalize)
    .every((term) => !term || values.some((value) => value.includes(term)))
}

export function ownModels(models, query = '') {
  // Member-provided page links remain private to the website.
  return models
    .map((m) => ({
      ...pick(m, [...modelFields, 'referenced']),
      ...(['local', 'makerworld', 'smithsonian'].includes(m.source?.kind) && { origin: m.source.kind }),
      ...(m.source?.kind === 'local' && { workshopId: m.source.id }),
    }))
    .filter((m) =>
      matchQuery(query, [
        m.id,
        m.name,
        m.format,
        m.origin,
        m.workshopId,
        m.dimensions?.join('×'),
        m.dimensions?.join('x'),
      ]),
    )
}

const { stockOf } = await import('./material-stock.mjs').catch((err) => {
  if (err.code !== 'ERR_MODULE_NOT_FOUND') throw err
  return import('../src/material-stock.mjs')
})

const { matchesStock } = await import('./material-filter.mjs').catch((err) => {
  if (err.code !== 'ERR_MODULE_NOT_FOUND') throw err
  return import('../src/material-filter.mjs')
})

export const { filterReferences } = await import('./search-terms.mjs').catch((err) => {
  if (err.code !== 'ERR_MODULE_NOT_FOUND') throw err
  return import('../src/search-terms.mjs')
})

export function inventory(data, { query = '', grams, offset = 0, limit } = {}) {
  if (grams !== undefined && !(Number.isFinite(grams) && grams > 0)) throw new Hint('所需克数必须为正数')
  const rows = data.materials.filter((m) => {
    const fields = [m.id, m.brand, m.material, m.color, m.diameter, m.hex, m.pack]
    if (!m.material || !m.color) return matchQuery(query, fields)
    return matchesStock(m, query, (term) => matchQuery(term, fields))
  })
  const materials = rows.slice(offset, limit === undefined ? undefined : offset + limit).map((m) => {
    const stock = stockOf(m)
    const largest = stock.maxVerifiedRollG
    const enough = Number.isFinite(largest) ? largest >= grams : stock.verifiedG < grams ? false : null
    return {
      ...pick(m, [
        'id',
        'brand',
        'material',
        'color',
        'hex',
        'diameter',
        'pack',
        'grams',
        'rolls',
        'available',
        'verified',
        'loaded',
      ]),
      ...stock,
      ...(grams === undefined ? {} : { singleRollEnough: enough }),
    }
  })
  return {
    ...pick(data, ['connected', 'updatedAt', 'manualUpdatedAt', 'inventoryMode']),
    manualSlots: data.manualSlots?.map((s) => pick(s, ['slot', 'materialId'])),
    liveSlots: data.liveSlots?.map((s) => pick(s, ['slot', 'materialId', 'reportedG'])),
    tools: data.tools
      ?.filter((t) => matchQuery(query, [t.name, t.category]))
      .map((t) => pick(t, ['name', 'category', 'count', 'verified'])),
    total: rows.length,
    materials,
    ...(grams === undefined ? {} : { requiredG: grams }),
    notice:
      'available 仅表示可选，单卷按最大已验收余量核对，null 表示未知。上机看 liveSlots，手工登记和设备估重不能替代验收。',
  }
}

export function reviewJob(job, model, selected, printer, advisories = []) {
  const warnings = [...advisories]
  const stock = selected.map((m) => {
    const counts = stockOf(m)
    const label = [m.material, m.color].filter(Boolean).join(' ') || m.id
    if (counts.pendingG > 0)
      warnings.push(label + ' 有 ' + counts.pendingG + ' g 待验收，已验收 ' + counts.verifiedG + ' g。')
    if (counts.maxVerifiedRollG === null) warnings.push(label + ' 的最大可用单卷余量未知，请机主核对。')
    if (m.pack === '补充装' || m.pack === '混合包装' || m.pack === '待核盘')
      warnings.push(label + ' 请核对是否已装盘。')
    return { id: m.id, ...counts, loaded: m.loaded ?? [] }
  })
  if (!printer.connected) warnings.push('设备未连接，开打时间待机主确认。')
  return {
    visibility: job.private ? '私密，机主仍可查看' : '公开，其他成员可见',
    dimensionsMm: model.dimensions?.map((x) => Number(((x * job.settings.scale) / 100).toFixed(3))),
    stock,
    warnings,
  }
}

export async function pinCodex(request, provider, expected) {
  if (provider !== 'codex' && expected !== undefined) throw new Hint('只有 codex 支持指定连接方式')
  if (provider === 'local') return {}
  const { providers, codexMode } = await request('chat')
  if (!providers.includes(provider)) throw new Hint('该助手尚不可用，请查 providers 后再选择')
  if (provider !== 'codex') return {}
  if (!['api', 'cli'].includes(codexMode) || (expected !== undefined && codexMode !== expected))
    throw new Hint('Codex 连接方式有变，请查 providers 后再选择。未发送问题。')
  return { codexMode }
}
