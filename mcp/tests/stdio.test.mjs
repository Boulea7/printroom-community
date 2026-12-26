import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { createHash, randomUUID } from 'node:crypto'
import { mkdtemp, writeFile, mkdir, symlink, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { ElicitRequestSchema } from '@modelcontextprotocol/sdk/types.js'
import pkg from '../package.json' with { type: 'json' }

test('SDK stdio, ephemeral HTTP fixture, approvals, model workspace and private jobs', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'printroom-sdk-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const log = []
  const chats = []
  const notices = [
    { id: 4, title: '准备取件', body: '请联系机主', read: false, owner: 'omit' },
    { id: 3, title: '已完成', read: true },
  ]
  const approvals = []
  const token = randomUUID()
  const model = { id: 'model-1', name: 'box.stl', dimensions: [10, 20, 5] }
  const workshopModel = {
    kind: 'local',
    id: 'duo',
    title: '双格随手盘',
    dimensions: [128, 76, 19],
    license: 'MIT',
    sensitive: 'omit',
  }
  const stock = {
    id: 'PLA',
    material: 'PLA Basic',
    color: '蓝色',
    available: true,
    diameter: 1.75,
    grams: 1200,
    rolls: 3,
    verifiedG: 700,
    pendingG: 500,
    verifiedRolls: 2,
    maxVerifiedRollG: 400,
    privateNote: 'omit',
  }
  const active = {
    id: 'mini',
    brand: 'Example',
    model: 'Mini',
    volume: [30, 40, 50],
    nozzles: [0.6],
    slotDiameters: [1.75],
    support: 'manual',
  }
  const ledger = {
    admin: true,
    rates: { secret: 'omit' },
    summary: { count: 3 },
    jobs: [
      {
        id: 'foreign',
        own: false,
        status: 'completed',
        waitMin: 501,
        estimate: { cost: { total: 3202 } },
        actual: { cost: { total: 80 } },
      },
      {
        id: 'first',
        own: true,
        status: 'completed',
        waitMin: 0.2,
        printMin: 20,
        pauseMin: 0,
        durationMin: 22,
        title: 'omit',
        estimate: { rates: { secret: 'omit' }, note: 'omit', cost: { total: 0.1, missing: ['omit'] } },
        actual: { cost: { total: 0, missing: [] }, note: 'omit' },
      },
      {
        id: 'second',
        own: true,
        status: 'queued',
        waitMin: 0.1,
        estimate: { cost: { total: 0.2, missing: [] } },
      },
    ],
  }
  const server = createServer(async (req, res) => {
    if (req.headers.authorization !== 'Bearer ' + token) return res.writeHead(401).end('{}')
    const path = req.url.slice(5)
    let body = ''
    for await (const b of req) body += b
    if (req.method === 'POST') log.push(path)
    if (
      req.method === 'POST' &&
      path === 'jobs' &&
      (!req.headers['idempotency-key'] || req.headers['x-printroom-printer'] !== active.id)
    )
      return res.writeHead(409).end('{}')
    if (path === 'chat' && req.method === 'POST') chats.push(JSON.parse(body))
    if (path === 'notifications/read') {
      const notice = notices.find((n) => n.id === JSON.parse(body).id)
      if (!notice || Object.keys(JSON.parse(body)).length !== 1) return res.writeHead(400).end('{}')
      notice.read = true
    }
    const result = {
      me: { user: { username: 'fixture', role: 'member', email: 'omit', historyId: 'omit' } },
      workshop: {
        items: [workshopModel, { kind: 'makerworld', id: 'mw-cn-99', title: '链接', modelId: '99' }],
      },
      'workshop?source=local': { items: [workshopModel] },
      'workshop/import': { model: { ...model, sensitive: 'omit' } },
      metrics: ledger,
      filaments: {
        filamentTiers: ['常用', '按需'],
        filaments: [
          {
            id: 'pla-basic',
            material: 'PLA Basic',
            tier: '常用',
            use: '原型',
            diameter: 1.75,
            secret: 'omit',
          },
          {
            id: 'tpu',
            material: 'TPU 75A',
            tier: '按需',
            keywords: '柔性',
            risk: '禁用 1.75 mm 料路',
            diameter: 2.85,
          },
        ],
      },

      catalog: { active, activeId: active.id, models: [active, { id: 'second', support: 'display' }] },
      printer: { connected: false, state: 'offline', secret: token },
      assets: {
        connected: true,
        materials: [stock],
      },
      jobs:
        req.method === 'GET'
          ? {
              jobs: [
                { id: 'other-job', own: false, private: true, title: 'hidden' },
                {
                  id: 'mine',
                  own: true,
                  owner: 'omit',
                  handoffId: 'omit',
                  modelId: model.id,
                  remainingMin: 11,
                  settings: { copies: 2, notes: 'omit' },
                  status: 'queued',
                  actions: ['cancel'],
                },
              ],
              waitMin: 90,
            }
          : { job: { ...JSON.parse(path === 'jobs' ? body : '{}'), status: 'queued' } },
      models: { model, models: [{ ...model, source: { kind: 'makerworld', url: 'omit' } }] },
      notifications: { notifications: notices, emailEnabled: false, emailVerified: false, email: 'omit' },
      'notifications/read': { ok: true },
      chat:
        req.method === 'GET'
          ? { providers: ['local', 'codex'], codexMode: 'api', secret: 'omit' }
          : {
              reply: 'Ready',
              model: { ...model, internal: 'omit' },
              settings: { scale: 100, notes: 'omit' },
            },

      'jobs/mine/action': { job: { id: 'mine', status: 'cancelled' } },
    }
    res.end(JSON.stringify(result[path]))
  })
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  t.after(() => server.close())
  const site = 'http://127.0.0.1:' + server.address().port
  const base = join(dir, 'printroom')
  await mkdir(base, { mode: 0o700 })
  const workspace = join(dir, 'files')
  await mkdir(workspace)
  await writeFile(join(workspace, 'box.stl'), 'fixture')
  await symlink(join(workspace, 'box.stl'), join(workspace, 'link.stl'))
  await writeFile(
    join(base, createHash('sha256').update(site).digest('hex') + '.json'),
    JSON.stringify({ site, token }),
    { mode: 0o600 },
  )
  let approve = false
  let whileConfirming
  async function start(args, interactive = false) {
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: ['main.mjs', '--site', site, ...args],
      env: { XDG_CONFIG_HOME: dir },
    })
    const client = new Client(
      { name: 'stdio-test', version: '1.0.0' },
      { capabilities: interactive ? { elicitation: { form: {} } } : {} },
    )
    if (interactive)
      client.setRequestHandler(ElicitRequestSchema, async ({ params }) => {
        approvals.push(params.message)
        whileConfirming?.()
        return { action: 'accept', content: { approve } }
      })
    await client.connect(transport)
    t.after(() => client.close())
    const invoke = async (name, input = {}, fail = false) => {
      const r = await client.callTool({ name, arguments: input })
      assert.equal(!!r.isError, fail, r.content[0].text)
      return fail ? null : JSON.parse(r.content[0].text)
    }
    return { client, invoke }
  }
  const { invoke, client } = await start(['--workspace', workspace], true)
  assert.equal(client.getServerVersion().version, pkg.version)
  assert.equal((await client.listTools()).tools.length, 19)
  assert.deepEqual(await invoke('whoami'), { site, username: 'fixture', role: 'member' })
  const listing = await invoke('workshop', { limit: 1 })
  assert.equal(listing.items.length, 1)
  assert.equal(listing.total, 2)
  assert.equal(listing.items[0].preview, site + '/#workshop?id=duo')
  assert.doesNotMatch(JSON.stringify(listing), /omit/)
  const external = await invoke('workshop', { offset: 1 })
  assert.equal(external.items[0].importable, false)
  await invoke('import_workshop', { itemId: 'mw-cn-99' }, true)
  await invoke('import_workshop', { itemId: 'duo' }, true)
  assert.match(approvals.at(-1), /双格随手盘.*MIT/s)
  assert.doesNotMatch(approvals.at(-1), /omit/)
  assert.deepEqual(await invoke('printer_status'), { connected: false, state: 'offline' })
  assert.equal((await invoke('inventory')).total, 1)
  const check = await invoke('inventory', { query: 'ＰＬＡ 蓝', grams: 401 })
  assert.equal(check.materials[0].singleRollEnough, false)
  assert.equal(check.materials[0].verifiedG, 700)
  assert.equal(check.materials[0].pendingG, 500)
  assert.doesNotMatch(JSON.stringify(check), /omit/)
  assert.equal((await invoke('inventory', { query: '白' })).total, 0)
  assert.equal((await invoke('inventory', { query: 'blue 基础 1.75 mm 不要 TPU' })).total, 1)
  assert.equal((await invoke('inventory', { query: '非 PLA' })).total, 0)
  await invoke('inventory', { grams: 0 }, true)
  const queue = await invoke('queue')
  assert.equal(queue.jobs[0].title, undefined)
  assert.equal(queue.connected, false)
  assert.equal(queue.state, 'offline')
  assert.match(queue.notice, /预计前方工作量/)
  assert.match(queue.notice, /机主确认/)
  assert.equal((await invoke('models')).models[0].id, model.id)
  assert.equal((await invoke('models', { query: 'makerworld' })).models[0].origin, 'makerworld')
  assert.doesNotMatch(JSON.stringify(await invoke('models')), /omit/)
  assert.equal((await invoke('models', { query: 'BOX 10×20×5' })).total, 1)
  assert.equal((await invoke('models', { query: 'missing' })).total, 0)
  const job = { title: 'test', modelId: model.id, settings: { materialIds: ['PLA'] } }
  assert.equal((await invoke('catalog')).activeId, 'mini')
  await invoke('preview_job', { ...job, printerId: 'second' }, true)
  await invoke('preview_job', { ...job, settings: { ...job.settings, scale: 500 } }, true)
  await invoke('preview_job', { ...job, settings: { ...job.settings, nozzle: 0.4 } }, true)
  active.support = 'display'
  await invoke('preview_job', job, true)
  active.support = 'manual'
  const stale = await invoke('preview_job', job)
  active.id = 'other'
  await invoke('submit_job', { draftId: stale.draftId }, true)
  active.id = 'mini'
  const first = await invoke('preview_job', job)
  assert.equal(first.job.private, true)
  assert.match(first.visibility, /私密/)
  assert.match(first.warnings.join(' '), /500 g 待验收.*未连接/)
  assert.equal(first.stock[0].maxVerifiedRollG, 400)
  assert.equal(first.printerConnected, false)
  assert.deepEqual(first.dimensionsMm, model.dimensions)
  const publicPreview = await invoke('preview_job', {
    ...job,
    private: false,
    settings: { ...job.settings, scale: 150 },
  })
  assert.match(publicPreview.visibility, /公开/)
  assert.deepEqual(publicPreview.dimensionsMm, [15, 30, 7.5])
  assert.equal(first.job.settings.nozzle, 0.6)
  assert.equal(first.printer.id, 'mini')
  await invoke('submit_job', { draftId: first.draftId }, true)
  assert.match(
    approvals.at(-1),
    /私密.*单件 10 × 20 × 5 mm.*喷嘴 0.6 mm.*待验收 500 g.*最大单卷 400 g.*前方工作量 90 分钟/s,
  )
  await invoke('mark_notification_read', { notificationId: 4 }, true)
  assert.match(approvals.at(-1), /准备取件/)
  assert.equal(notices[0].read, false)
  assert.deepEqual(log, [])
  approve = true
  const changedStock = await invoke('preview_job', job)
  stock.maxVerifiedRollG = 350
  await invoke('submit_job', { draftId: changedStock.draftId }, true)
  assert.deepEqual(log, [])
  stock.maxVerifiedRollG = 400
  const changing = await invoke('preview_job', job)
  whileConfirming = () => {
    stock.maxVerifiedRollG = 390
  }
  await invoke('submit_job', { draftId: changing.draftId }, true)
  whileConfirming = undefined
  assert.equal(stock.maxVerifiedRollG, 390)
  assert.deepEqual(log, [])
  stock.maxVerifiedRollG = 400
  await invoke('submit_job', { draftId: first.draftId }, true)
  const second = await invoke('preview_job', job)
  assert.equal((await invoke('submit_job', { draftId: second.draftId })).private, true)
  await invoke('upload', { file: 'link.stl' }, true)
  await invoke('upload', { file: 'part.gcode.3mf' }, true)
  await invoke('upload', { file: 'box.stl' })
  await invoke('chat', { message: '尺寸' })
  await invoke('cancel_job', { jobId: 'mine' })
  const plain = await start([])
  await plain.invoke('chat', { message: '尺寸' }, true)
  await plain.invoke('import_workshop', { itemId: 'duo' }, true)
  assert.deepEqual(log, ['jobs', 'models', 'chat', 'jobs/mine/action'])
  const ro = await start(['--read-only'])
  const readTools = (await ro.client.listTools()).tools
  assert.equal(readTools.length, 13)
  assert.equal(
    readTools.some((tool) => tool.name === 'import_workshop'),
    false,
  )
  assert.equal((await ro.invoke('workshop')).total, 2)
  assert.ok(readTools.every((t) => t.annotations.readOnlyHint))
  const details = await ro.invoke('job', { jobId: 'mine' })
  assert.deepEqual(details.settings, { copies: 2 })
  assert.equal(details.canCancel, true)
  assert.equal(details.remainingMin, 11)
  assert.doesNotMatch(JSON.stringify(details), /omit/)
  await ro.invoke('job', { jobId: 'other-job' }, true)
  assert.deepEqual(await ro.invoke('providers'), { providers: ['local', 'codex'], codexMode: 'api' })
  const unseen = await ro.invoke('notifications', { unreadOnly: true })
  assert.equal(unseen.total, 1)
  assert.equal(unseen.unread, 1)
  assert.doesNotMatch(JSON.stringify(unseen), /omit/)
  assert.equal((await ro.invoke('notifications', { offset: 1 })).notifications[0].id, 3)
  await invoke('mark_notification_read', { notificationId: 88 }, true)
  await plain.invoke('mark_notification_read', { notificationId: 4 }, true)
  assert.equal((await invoke('mark_notification_read', { notificationId: 4 })).changed, true)
  assert.equal((await invoke('mark_notification_read', { notificationId: 4 })).changed, false)
  assert.equal((await ro.invoke('notifications')).unread, 0)
  const follow = {
    settings: { copies: 3, supports: false },
    provider: 'codex',
    modelId: model.id,
    message: '缩小一点',
    history: [
      { role: 'user', content: '测试收纳盒' },
      { role: 'assistant', content: '已完成' },
    ],
  }
  await invoke('chat', { ...follow, settings: { notes: 'omit' } }, true)
  await invoke('chat', { ...follow, settings: { copies: -1 } }, true)
  await invoke('chat', { ...follow, provider: 'claude' }, true)
  await invoke('chat', { ...follow, codexMode: 'cli' }, true)
  await invoke('chat', { ...follow, history: [{ role: 'system', content: 'bad' }] }, true)
  await invoke('chat', { ...follow, history: Array(9).fill(follow.history[0]) }, true)
  await invoke('chat', { ...follow, modelId: 'foreign' }, true)
  approve = false
  await invoke('chat', follow, true)
  assert.match(approvals.at(-1), /测试收纳盒/)
  assert.match(approvals.at(-1), /在线模型/)
  assert.match(approvals.at(-1), /box.stl/)
  approve = true
  const reply = await invoke('chat', follow)
  assert.equal(reply.nextModelId, model.id)
  assert.doesNotMatch(JSON.stringify(reply), /omit/)
  assert.equal(chats.length, 2)
  assert.deepEqual(chats.at(-1), { ...follow, codexMode: 'api' })
  assert.deepEqual(log.slice(4), ['notifications/read', 'chat'])
  const imported = await invoke('import_workshop', { itemId: 'duo' })
  assert.equal(imported.nextModelId, model.id)
  assert.equal(imported.submitted, false)
  assert.doesNotMatch(JSON.stringify(imported), /omit/)
  assert.equal(log.at(-1), 'workshop/import')

  const guide = await ro.invoke('filaments')
  assert.equal(guide.total, 2)
  assert.match(guide.notice, /不代表本站库存/)
  assert.doesNotMatch(JSON.stringify(guide), /omit/)
  assert.equal((await ro.invoke('filaments', { keyword: 'ＰＬＡ 原型' })).filaments[0].id, 'pla-basic')
  assert.equal((await ro.invoke('filaments', { keyword: '柔性 2.85' })).filaments[0].id, 'tpu')
  for (const keyword of ['非 PLA', 'TPU 七五 A', '线径二点八五毫米']) {
    assert.deepEqual(
      (await ro.invoke('filaments', { keyword })).filaments.map((f) => f.id),
      ['tpu'],
    )
  }
  assert.deepEqual(
    (await ro.invoke('filaments', { keyword: '1.75 mm' })).filaments.map((f) => f.id),
    ['pla-basic'],
  )
  assert.equal((await ro.invoke('filaments', { keyword: 'unknown' })).total, 0)
  assert.equal((await ro.invoke('filaments', { limit: 1, offset: 1 })).filaments[0].id, 'tpu')
  const metrics = await ro.invoke('metrics', { limit: 1 })
  assert.equal(metrics.jobs.length, 1)
  assert.deepEqual(metrics.summary, {
    count: 2,
    durationMin: { total: 22, known: 1 },
    waitMin: { total: 0.3, known: 2 },
    printMin: { total: 20, known: 1 },
    pauseMin: { total: 0, known: 1 },
    clearMin: { total: null, known: 0 },
    estimate: { total: 0.3, known: 2, partial: true },
    actual: { total: 0, known: 1, partial: true },
  })
  assert.doesNotMatch(JSON.stringify(metrics), /omit|foreign|rates|note|title|missing|3202/)
  await ro.invoke('metrics', { jobId: 'foreign' }, true)
  assert.equal((await ro.invoke('metrics', { offset: 1 })).jobs[0].id, 'second')
  assert.deepEqual((await ro.invoke('metrics', { jobId: 'first' })).summary.actual, {
    total: 0,
    known: 1,
    partial: false,
  })
  ledger.admin = false
  ledger.jobs[1].actual = null
  ledger.jobs[1].estimate = null
  const member = await ro.invoke('metrics', { jobId: 'first' })
  assert.equal(member.summary.count, 1)
  assert.equal(member.summary.estimate.total, null)
  assert.equal(member.jobs[0].actual, null)
  assert.equal((await ro.invoke('metrics', { jobId: 'second' })).summary.estimate.partial, false)
  ledger.jobs = []
  assert.equal((await ro.invoke('metrics')).summary.count, 0)
  await writeFile(
    join(base, createHash('sha256').update(site).digest('hex') + '.json'),
    JSON.stringify({ site, token: randomUUID() }),
    { mode: 0o600 },
  )
  const changed = await client.callTool({ name: 'models', arguments: {} })
  assert.equal(changed.isError, true)
  assert.match(changed.content[0].text, /重启 MCP/)
})
