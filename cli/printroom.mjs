#!/usr/bin/env node
import { createInterface } from 'node:readline'
import { setTimeout as delay } from 'node:timers/promises'
import { parseArgs } from 'node:util'
import { join, basename } from 'node:path'
import { homedir } from 'node:os'
import { mkdir, readFile, writeFile, stat } from 'node:fs/promises'
import {
  client,
  getSite,
  whoami,
  workshop,
  importWorkshop,
  inventory,
  ownModels,
  pinCodex,
  reviewJob,
  supportedFile,
} from './client.mjs'

const usage = `Printroom · 共享打印
用法  printroom 命令 [参数] [--site https://域名] [--json]

  --version                        查看本地 CLI 版本
  login 用户名 [--password-stdin]   登录并记住当前站点
  whoami | logout                  查看当前账号或注销此站点
  filaments [关键词]                材料选型参考，现货请查 assets
  catalog                          当前机型、成型尺寸、兼容料槽与喷嘴
  status | slots                   打印机、实机及手动槽位
  assets [关键词] [--grams 克数]     共享库存和指定单卷用量核对
  queue [--mine] | wait            排队、暂缓、交付进度和预估等待
  job 任务ID [--watch 秒]           查看任务，可等待下一次状态或排位变化
  metrics [任务ID] [--rates]        本人任务耗时与费用，费率仅限管理员
  workshop [关键词]                 查站内模型和 MakerWorld 精选链接
    [--source all|local|makerworld] [--max-edge 最长边毫米]
  import 工坊ID [--confirm]         预览站内模型，确认后入个人库，不入队
  models [关键词] | upload 文件路径  模型库、上传 STL / OBJ / 3MF
  download 模型ID --out 路径        下载到新文件
  preview 模型ID --title 名称 --materials ID,ID  预检，不入队
  submit  模型ID --title 名称 --materials ID,ID  提交，默认公开
    [--private] [--layer 层高] [--nozzle 喷嘴] [--infill 15] [--walls 2]
    [--supports] [--copies 1] [--scale 100] [--notes 说明]
    [--minutes 预计分钟] [--shipping] [--printer 活动机型ID]
    submit 另可传 --request-id 唯一请求编号
  cancel 任务ID                    取消允许撤回的任务
  chat "问题" [--model 模型ID] [--provider local|codex|claude]
  chat --interactive [--model 模型ID] [--provider local|codex|claude]
  providers                        查看可用助手，chat 可用 --codex-mode cli|api 锁定 Codex 连接方式
  notifications [--unread | --read-id 编号 | --read]  查通知、单条或全部已读
  skill install codex|claude       安装本地 Agent Skill，不覆盖现有文件
`

const flags = {
  login: ['password-stdin'],
  logout: [],
  whoami: [],
  status: [],
  catalog: [],
  assets: ['grams'],
  slots: [],
  queue: ['mine'],
  job: ['watch'],
  filaments: [],
  metrics: ['rates'],
  wait: [],
  models: [],
  workshop: ['source', 'max-edge'],
  import: ['confirm'],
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
  chat: ['model', 'provider', 'interactive', 'codex-mode'],
  providers: [],
  notifications: ['read', 'read-id', 'unread'],
  skill: [],
}
flags.preview = [...flags.submit]
flags.submit.push('request-id')
const booleanFlags = [
  'interactive',
  'confirm',
  'unread',
  'json',
  'rates',
  'password-stdin',
  'mine',
  'private',
  'supports',
  'shipping',
  'read',
]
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

// A conversation lives only in this process. Never forward a local reply to an
// online provider, including a reply routed locally by the server for privacy.
async function converse(request, options) {
  const provider = options.provider ?? 'local'
  const channel = await pinCodex(request, provider, options['codex-mode'])
  let modelId = options.model
  let settings
  let history = []
  const tty = process.stdin.isTTY && !json
  const lines = createInterface({ input: process.stdin, crlfDelay: Infinity })
  const prompt = () => {
    if (tty) process.stderr.write('你 › ')
  }
  if (tty)
    process.stderr.write(
      '当前助手 ' +
        provider +
        (channel.codexMode ? ' ' + channel.codexMode : '') +
        ' · /new 清空上下文 · /exit 退出。只生成草稿，不会入队。\n',
    )
  prompt()
  try {
    for await (const input of lines) {
      const message = input.trim()
      if (message === '/exit') break
      if (message === '/new') {
        modelId = undefined
        settings = undefined
        history = []
      } else if (message) {
        const result = await request('chat', { message, provider, ...channel, modelId, history, settings })
        if (result.provider === provider) {
          if (result.model?.id) modelId = result.model.id
          if (result.settings || result.model) settings = result.settings
          history = [
            ...history,
            { role: 'user', content: message },
            { role: 'assistant', content: result.reply.slice(0, 4000) },
          ].slice(-8)
        }
        const response = { ...result, currentModelId: modelId ?? null }
        if (tty) {
          if (result.localReason) console.log(clean(result.localReason))
          console.log(clean(result.reply))
          if (result.warning) console.log(clean(result.warning))
          if (result.settings) console.log('预览参数', JSON.stringify(result.settings))
          if (modelId) console.log('当前模型', clean(modelId))
        } else console.log(JSON.stringify(response))
      }
      prompt()
    }
  } finally {
    lines.close()
  }
}

async function watchJob(request, id, seconds) {
  const limit = Number(seconds)
  if (!Number.isInteger(limit) || limit < 1 || limit > 86400) throw Error('请指定 1–86400 秒的等待时间')
  const deadline = Date.now() + limit * 1000
  let initial
  while (true) {
    const { jobs } = await request('jobs')
    const job = jobs.find((j) => j.id === id && j.own)
    if (!job) throw Error('仅可跟踪本人可见的任务，请先查 queue --mine')
    const key = JSON.stringify([job.status, job.position, job.deliveryStatus, job.holdReason])
    initial ??= key
    const changed = key !== initial
    const remaining = deadline - Date.now()
    if (changed || remaining <= 0) return { job, changed, timedOut: !changed }
    await delay(Math.min(15000, remaining))
  }
}

async function main() {
  const args = process.argv.slice(2)
  if (['--version', '-v'].includes(args[0]) && args.slice(1).every((a) => a === '--json')) {
    const { version } = JSON.parse(await readFile(new URL('package.json', import.meta.url), 'utf8'))
    return json ? { version } : 'Printroom CLI ' + version
  }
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
    cmd === 'chat' && o.interactive
      ? 1
      : ['metrics', 'filaments', 'models', 'workshop', 'assets'].includes(cmd) && arg
        ? 2
        : cmd === 'skill'
          ? 3
          : ['login', 'job', 'upload', 'download', 'submit', 'preview', 'cancel', 'chat', 'import'].includes(
                cmd,
              )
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
  const { request, login, logout } = client(site, { pinSession: true })
  switch (cmd) {
    case 'login':
      return login(arg, o['password-stdin'])
    case 'logout':
      return logout()
    case 'whoami':
      return whoami(request, site)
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
      return inventory(await request('assets'), {
        query: arg,
        grams: o.grams === undefined ? undefined : Number(o.grams),
      })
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
      if (cmd === 'job' && o.watch !== undefined) return watchJob(request, arg, o.watch)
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
        const job = own.find((j) => j.id === arg)
        if (!job) throw Error('本人队列和最近历史中没有此任务')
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
      // A machine owner's web view can include other members' private files and notes.
      // Keep the terminal safe to share with the operator's Agent.
      const queue = o.mine
        ? own
        : jobs.map((j) =>
            j.own
              ? j
              : {
                  own: false,
                  printerId: j.printerId,
                  status: j.status,
                  position: j.position,
                  durationMin: j.durationMin,
                  waitMin: j.waitMin,
                  remainingMin: j.remainingMin,
                  estimated: j.estimated,
                },
          )
      return { jobs: queue, ...summary }
    }
    case 'workshop':
      return workshop(request, site, {
        query: arg,
        source: o.source,
        maxEdge: o['max-edge'] === undefined ? undefined : Number(o['max-edge']),
      })
    case 'import':
      return importWorkshop(request, site, arg, () => o.confirm)
    case 'models': {
      const { models, usage } = await request('models')
      return { models: ownModels(models, arg), usage }
    }
    case 'upload': {
      const info = await stat(arg)
      if (!info.isFile() || info.size <= 0 || info.size > 80 * 1024 * 1024 || !supportedFile(basename(arg)))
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
      const { estimate, usesGeometry, materialWarning, materialAdvisories, fitWarning, settingsFrom } =
        await import('./estimate.mjs').catch((err) => {
          if (err.code !== 'ERR_MODULE_NOT_FOUND') throw err
          return import('../src/preview-settings.mjs')
        })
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
      const checks = reviewJob(
        job,
        model,
        selected,
        printer,
        materialAdvisories(selected, job.settings, active),
      )
      if (cmd === 'submit') {
        const result = await request('jobs', job, { idempotencyKey: o['request-id'], printerId: active.id })
        return { ...result, ...checks }
      }
      const durationMin = job.durationMin ?? estimate(model, job.settings, active)
      return {
        active,
        submitted: false,
        ...checks,
        durationMin,
        durationSource: job.durationMin ? 'user' : 'geometry',
        durationBasis: job.durationMin
          ? 'user'
          : usesGeometry(model)
            ? 'mesh'
            : model.dimensions?.every((x) => x > 0)
              ? 'bounds'
              : 'placeholder',
        job,
        model,
        materials: selected,
        waitMin,
        estimated,
        printerConnected: printer.connected,
        note: '等待与打印时长分别估算，实际时间以切片和现场清台进度为准。',
      }
    }
    case 'cancel': {
      const id = idPath(arg)
      const { jobs } = await request('jobs')
      if (!jobs.some((j) => j.id === arg && j.own && j.actions?.includes('cancel')))
        throw Error('仅能撤销本人可取消的任务，请先查 queue --mine')
      return request('jobs/' + id + '/action', { action: 'cancel' })
    }
    case 'chat': {
      if (o.provider !== undefined && !['local', 'codex', 'claude'].includes(o.provider))
        throw Error('请选择 local、codex 或 claude')
      if (o.model !== undefined) idPath(o.model)
      if (o.interactive) return converse(request, o)
      const channel = await pinCodex(request, o.provider ?? 'local', o['codex-mode'])
      return request('chat', { message: arg, modelId: o.model, provider: o.provider, ...channel })
    }
    case 'providers':
      return request('chat')
    case 'notifications': {
      if ([o.read, o.unread, o['read-id']].filter((v) => v !== undefined).length > 1)
        throw Error('已读与筛选选项不能同时使用')
      if (o.read) return request('notifications/read', {})
      if (o['read-id'] !== undefined) {
        const id = Number(o['read-id'])
        if (!/^[1-9]\d*$/.test(o['read-id']) || !Number.isSafeInteger(id)) throw Error('请指定通知编号')
        const { notifications } = await request('notifications')
        const current = notifications.find((n) => n.id === id)
        if (!current) throw Error('最近的通知中没有该编号')
        if (!current.read) await request('notifications/read', { id })
        return { ok: true, id }
      }
      const result = await request('notifications')
      return o.unread ? { ...result, notifications: result.notifications.filter((n) => !n.read) } : result
    }
  }
}
try {
  const value = await main()
  if (value !== undefined)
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
