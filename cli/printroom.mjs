#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { join, basename } from 'node:path'
import { homedir } from 'node:os'
import { mkdir, readFile, writeFile, stat } from 'node:fs/promises'
import { client, getSite } from './client.mjs'

const usage = `Printroom · 共享打印
用法  printroom 命令 [参数] [--site https://域名] [--json]

  login 用户名 [--password-stdin]   登录并记住当前站点
  whoami | logout                  查看当前账号或注销此站点
  filaments [关键词]                材料选型参考，现货请查 assets
  catalog                          当前机型、成型尺寸、兼容料槽与喷嘴
  status | assets | slots          打印机、共享库存、实机及手动槽位
  queue [--mine] | wait            排队、暂缓、交付进度和预估等待
  job 任务ID                       查看任务及可用操作
  metrics [任务ID] [--rates]        本人任务耗时与费用，费率仅限管理员
  models | upload 文件路径          模型库、上传 STL / OBJ / 3MF
  download 模型ID --out 路径        下载到新文件
  preview 模型ID --title 名称 --materials ID,ID  预检，不入队
  submit  模型ID --title 名称 --materials ID,ID  提交，默认公开
    [--private] [--layer 层高] [--nozzle 喷嘴] [--infill 15] [--walls 2]
    [--supports] [--copies 1] [--scale 100] [--notes 说明]
    [--minutes 预计分钟] [--shipping] [--printer 活动机型ID]
    submit 另可传 --request-id 唯一请求编号
  cancel 任务ID                    取消允许撤回的任务
  chat "问题" [--model 模型ID] [--provider local|codex|claude]
  providers | notifications [--read]  可用助手、查看或标记已读
  skill install codex|claude       安装本地 Agent Skill，不覆盖现有文件
`

const flags = {
  login: ['password-stdin'],
  logout: [],
  whoami: [],
  status: [],
  catalog: [],
  assets: [],
  slots: [],
  queue: ['mine'],
  job: [],
  filaments: [],
  metrics: ['rates'],
  wait: [],
  models: [],
  upload: [],
  download: ['out'],
  submit: [
    'printer',
    'title',
    'materials',
    'private',
    'layer',
    'nozzle',
    'infill',
    'walls',
    'supports',
    'copies',
    'scale',
    'notes',
    'minutes',
    'shipping',
  ],
  cancel: [],
  chat: ['model', 'provider'],
  providers: [],
  notifications: ['read'],
  skill: [],
}
flags.preview = [...flags.submit]
flags.submit.push('request-id')
const booleanFlags = ['json', 'rates', 'password-stdin', 'mine', 'private', 'supports', 'shipping', 'read']
const json = process.argv.slice(2).includes('--json')
const clean = (s) => s.replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/gu, '')
const idPath = (id) => {
  if (!/^[A-Za-z0-9_:-]{1,160}$/.test(id || '')) throw Error('请检查 ID')
  return encodeURIComponent(id)
}

async function installSkill(target) {
  if (!['codex', 'claude'].includes(target)) throw Error('请指定 codex 或 claude')
  const parent = target === 'codex' ? '.agents' : '.claude'
  const dir = join(homedir(), parent, 'skills', 'printroom')
  const file = join(dir, 'SKILL.md')
  const content = await readFile(new URL('SKILL.md', import.meta.url)).catch(() =>
    readFile(new URL('../skills/printroom/SKILL.md', import.meta.url)),
  )
  await mkdir(dir, { recursive: true, mode: 0o700 })
  try {
    await writeFile(file, content, { mode: 0o600, flag: 'wx' })
  } catch (e) {
    if (e.code !== 'EEXIST') throw e
    if (!(await readFile(file)).equals(content)) throw Error('目标 Skill 已存在且内容不同，请手动核对')
  }
  return { target, installed: true }
}

async function catalog(request) {
  let data
  try {
    data = await request('catalog')
  } catch (e) {
    if ([404, 405, 501].includes(e.status))
      throw Error('此站点不支持机型目录，请机主升级 Printroom 后再预检或提交')
    throw e
  }
  const active = data.active
  if (
    !active ||
    !/^[a-z][a-z0-9-]{0,31}$/.test(active.id) ||
    data.activeId !== active.id ||
    !Array.isArray(active.nozzles) ||
    !active.nozzles.length ||
    !Array.isArray(active.slotDiameters) ||
    !active.slotDiameters.length ||
    !Array.isArray(active.volume) ||
    active.volume.length !== 3 ||
    !active.volume.every((v) => Number.isFinite(v) && v > 0)
  )
    throw Error('站点未返回可识别的机型目录，请核对站点版本和配置')
  return data
}

function makeJob(modelId, o, active, defaults) {
  const number = (name, def, min, max, int = false) => {
    const n = Number(o[name] ?? def)
    if (!Number.isFinite(n) || n < min || n > max || (int && !Number.isInteger(n)))
      throw Error('参数不在允许范围 --' + name)
    return n
  }
  const materialIds = o.materials?.split(',').map((x) => x.trim())
  if (!materialIds?.length || materialIds.some((x) => !x) || !o.title?.trim())
    throw Error('请填写 --title 和 --materials')
  if (new Set(materialIds).size !== materialIds.length) throw Error('请合并重复的材料 ID')
  const settings = {
    materialIds,
    layerHeight: number('layer', defaults.layerHeight, 0.04, 0.48),
    nozzle: number('nozzle', defaults.nozzle, 0.1, 1),
    infill: number('infill', 15, 0, 100),
    walls: number('walls', 2, 1, 20, true),
    supports: !!o.supports,
    copies: number('copies', 1, 1, 100, true),
    scale: number('scale', 100, 1, 1000),
    ...(o.notes ? { notes: o.notes } : {}),
  }
  if (!active.nozzles.includes(settings.nozzle) || settings.layerHeight > settings.nozzle * 0.8 + 1e-6)
    throw Error(active.model + ' 喷嘴请选择 ' + active.nozzles.join(' / ') + ' mm，层高不超过喷嘴直径的 80%')
  if (
    materialIds.length > active.slotDiameters.length ||
    o.title.trim().length > 120 ||
    (o.notes?.length || 0) > 2000
  )
    throw Error('材料最多 ' + active.slotDiameters.length + ' 种，标题限 120 字，备注限 2000 字')
  return {
    modelId,
    title: o.title.trim(),
    private: !!o.private,
    settings,
    delivery: o.shipping ? 'shipping' : 'pickup',
    ...(o.minutes ? { durationMin: number('minutes', 0, 1, 43200, true) } : {}),
  }
}

// The admin API includes all users and free-form notes. The CLI shares only
// the caller's records and explicitly selected numeric fields.
function ownMetrics({ admin, jobs, rates }, id, includeRates) {
  const rows = jobs.filter((j) => j.own === true && (!id || j.id === id))
  if (id && !rows.length) throw Error('没有找到本人的任务记录')
  if (includeRates && admin !== true) throw Error('费率仅限管理员查看')
  const fields = (source, keys) => Object.fromEntries(keys.map((key) => [key, source?.[key] ?? null]))
  const price = (r) =>
    fields(r, ['version', 'materialPerKg', 'electricityPerKwh', 'laborPerHour', 'machinePerHour'])
  const amount = (record) =>
    record?.cost
      ? {
          total: record.cost.total ?? null,
          partial: record.cost.missing?.length > 0,
        }
      : null
  const records = rows.map((j) => ({
    ...fields(j, ['id', 'status', 'durationMin', 'waitMin', 'printMin', 'pauseMin', 'clearMin']),
    estimate: amount(j.estimate),
    ...(admin === true
      ? {
          actual: j.actual
            ? {
                ...fields(j.actual, ['grams', 'wasteG', 'energyKwh', 'laborMin', 'machineMin']),
                ...amount(j.actual),
                ...(includeRates ? { rates: price(j.actual.rates) } : {}),
              }
            : null,
        }
      : {}),
  }))
  return {
    ...(id ? { job: records[0] } : { jobs: records }),
    ...(includeRates ? { rates: price(rates) } : {}),
  }
}

async function main() {
  const args = process.argv.slice(2)
  if (!args.length || args.includes('--help') || args.includes('-h') || args[0] === 'help')
    return json ? { usage } : usage
  const allowed = [...new Set(['site', 'json', ...Object.values(flags).flat()])]
  const options = Object.fromEntries(
    allowed.map((name) => [name, { type: booleanFlags.includes(name) ? 'boolean' : 'string' }]),
  )
  let parsed
  try {
    parsed = parseArgs({ args, options, allowPositionals: true, tokens: true })
  } catch {
    throw Error('参数有误，请运行 printroom --help')
  }
  const { values: o, positionals, tokens } = parsed
  const [cmd, arg, arg2] = positionals
  if (!Object.hasOwn(flags, cmd)) throw Error('未知命令，请运行 printroom --help')
  const count =
    ['metrics', 'filaments'].includes(cmd) && arg
      ? 2
      : cmd === 'skill'
        ? 3
        : ['login', 'job', 'upload', 'download', 'submit', 'preview', 'cancel', 'chat'].includes(cmd)
          ? 2
          : 1
  if (positionals.length !== count || positionals.some((x) => !x.trim()))
    throw Error('参数数量不正确，请运行 printroom --help')
  if (tokens.filter((t) => t.kind === 'option').length !== Object.keys(o).length)
    throw Error('请勿重复提供同一选项')
  for (const option of Object.keys(o))
    if (!['site', 'json', ...flags[cmd]].includes(option)) throw Error('当前命令不支持 --' + option)
  if (cmd === 'skill') {
    if (arg !== 'install') throw Error('请使用 skill install codex 或 skill install claude')
    return installSkill(arg2)
  }
  const site = await getSite(o.site)
  const { request, login, logout } = client(site)
  switch (cmd) {
    case 'login':
      return login(arg, o['password-stdin'])
    case 'logout':
      return logout()
    case 'whoami': {
      const { user } = await request('me')
      if (!user) throw Error('请重新登录')
      return { site, username: user.username, role: user.role }
    }
    case 'filaments': {
      const { filaments, filamentTiers } = await request('filaments')
      const normalize = (text) =>
        String(text)
          .normalize('NFKC')
          .toLowerCase()
          .replace(/[\s_-]/g, '')
      const match = normalize(arg || '')
      return {
        referenceOnly: true,
        note: '仅供选型。实际库存和材料 ID 请查 assets，上机状态请查 slots。',
        filamentTiers,
        filaments: filaments.filter(({ source, ...info }) =>
          Object.values(info).some((value) => normalize(value).includes(match)),
        ),
      }
    }
    case 'metrics':
      return ownMetrics(await request('metrics'), arg, o.rates)
    case 'catalog':
      return catalog(request)
    case 'status':
      return request('printer')
    case 'assets':
      return request('assets')
    case 'slots': {
      const [p, a] = await Promise.all([request('printer'), request('assets')])
      return {
        connected: p.connected,
        updatedAt: p.updatedAt,
        slots: p.slots,
        manualSlots: a.manualSlots,
        manualUpdatedAt: a.manualUpdatedAt,
      }
    }
    case 'queue':
    case 'job':
    case 'wait': {
      const [{ jobs, waitMin, estimated, maxActiveJobs, turnaroundMin }, printer] = await Promise.all([
        request('jobs'),
        cmd === 'job' ? null : request('printer').catch(() => null),
      ])
      const connected = typeof printer?.connected === 'boolean' ? printer.connected : null
      const state = printer?.state ?? 'unknown'
      const own = jobs.filter((j) => j.own)
      const summary = {
        connected,
        state,
        available:
          connected === true && state === 'idle' && waitMin === 0 && !jobs.some((j) => j.position != null),
        startPendingConfirmation: true,
        waitBasis: 'queue-workload',
        waitMin,
        estimated,
        maxActiveJobs,
        turnaroundMin,
        note: '等待分钟仅反映前方工作量。即使为零，开打时间仍待机主确认。',
      }
      if (cmd === 'job') {
        const job = jobs.find((j) => j.id === arg)
        if (!job) throw Error('当前可见的队列和最近历史中没有此任务')
        return { job }
      }
      if (cmd === 'wait')
        return {
          ...summary,
          own: own
            .filter((j) => j.position != null)
            .map(({ id, status, position, waitMin, remainingMin }) => ({
              id,
              status,
              position,
              waitMin,
              remainingMin,
            })),
          held: own
            .filter((j) => j.status === 'held')
            .map(({ id, status, holdReason }) => ({ id, status, holdReason })),
          deliveries: own
            .filter((j) => j.deliveryStatus)
            .map(({ id, delivery, deliveryStatus, deliveredAt }) => ({
              id,
              delivery,
              deliveryStatus,
              deliveredAt,
            })),
        }
      return { jobs: o.mine ? own : jobs, ...summary }
    }
    case 'models':
      return request('models')
    case 'upload': {
      const info = await stat(arg)
      if (!info.isFile() || info.size <= 0 || info.size > 80 * 1024 * 1024 || !/[.](stl|obj|3mf)$/i.test(arg))
        throw Error('请选择 80 MiB 以内的 STL、OBJ 或 3MF 文件')
      const data = new FormData()
      data.append('file', new Blob([await readFile(arg)]), basename(arg))
      return request('models', data)
    }
    case 'download': {
      if (!o.out) throw Error('请用 --out 指定一个新文件')
      const res = await request('models/' + idPath(arg) + '/download', undefined, { download: true })
      if (!res.body || res.headers.get('content-type')?.includes('text/html')) throw Error('不是有效模型响应')
      const parts = []
      let size = 0
      for await (const part of res.body) {
        size += part.length
        if (size > 80 * 1024 * 1024) throw Error('模型超出下载大小限制')
        parts.push(part)
      }
      if (!size) throw Error('模型为空')
      await writeFile(o.out, Buffer.concat(parts), { flag: 'wx', mode: 0o600 })
      return { modelId: arg, size, saved: true }
    }
    case 'preview':
    case 'submit': {
      const { active } = await catalog(request)
      if (active.support === 'display') throw Error('当前机型仅供展示，不能提交打印任务')
      if (o.printer !== undefined && o.printer !== active.id)
        throw Error('活动机型已变化，请重新核对 catalog')
      if (o['request-id'] !== undefined && !/^[A-Za-z0-9_-]{1,100}$/.test(o['request-id']))
        throw Error('请求编号限 1–100 位英文字母、数字、下划线与连字符')
      // Packaged CLI and source checkouts use the same shared preflight rules.
      const { estimate, materialWarning, fitWarning, settingsFrom } = await import('./estimate.mjs').catch(
        (err) => {
          if (err.code !== 'ERR_MODULE_NOT_FOUND') throw err
          return import('../src/preview-settings.mjs')
        },
      )
      const job = makeJob(arg, o, active, settingsFrom({}, active))
      const [{ models }, { materials, connected }, { waitMin, estimated }, printer] = await Promise.all(
        ['models', 'assets', 'jobs', 'printer'].map((path) => request(path)),
      )
      const model = models.find((m) => m.id === arg)
      if (!model) throw Error('未找到自己的模型，请先查看 models')
      const selected = job.settings.materialIds.map((id) => materials.find((m) => m.id === id))
      if (!connected) throw Error('库存未连接，请联系机主核对材料')
      if ((printer.printerId && printer.printerId !== active.id) || printer.model !== active.model)
        throw Error('设备与活动机型不匹配，请刷新站点后重新预检')
      const warning =
        fitWarning(model, job.settings, active) || materialWarning(selected, job.settings, active)
      if (warning) throw Error(warning)
      if (cmd === 'submit')
        return request('jobs', job, { idempotencyKey: o['request-id'], printerId: active.id })
      const durationMin = job.durationMin ?? estimate(model, job.settings, active)
      return {
        active,
        submitted: false,
        durationMin,
        durationSource: job.durationMin ? 'user' : 'geometry',
        job,
        model,
        materials: selected,
        waitMin,
        estimated,
        printerConnected: printer.connected,
        note: '等待与打印时长分别估算，实际时间以切片和现场清台进度为准。',
      }
    }
    case 'cancel':
      return request('jobs/' + idPath(arg) + '/action', { action: 'cancel' })
    case 'chat':
      return request('chat', { message: arg, modelId: o.model, provider: o.provider })
    case 'providers':
      return request('chat')
    case 'notifications':
      return o.read ? request('notifications/read', {}) : request('notifications')
  }
}
try {
  const value = await main()
  console.log(typeof value === 'string' ? value : JSON.stringify(value, null, json ? 0 : 2))
} catch (err) {
  const message =
    err.code === 'EEXIST'
      ? '目标文件已存在，未覆盖'
      : err.code?.startsWith('E')
        ? '本地文件操作失败 ' + err.code
        : clean(err.message)
  console.error(json ? JSON.stringify({ error: message, status: err.status }) : 'Printroom · ' + message)
  process.exitCode = 1
}
