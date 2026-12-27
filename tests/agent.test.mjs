import { test } from 'node:test'
import assert from 'node:assert/strict'
import Fastify from 'fastify'
import { DatabaseSync } from 'node:sqlite'
import register from '../server/agent.mjs'
import { conversationInput, submissionDraft } from '../src/chat/draft.mjs'

async function setup(t, config = {}) {
  const app = Fastify()
  const db = new DatabaseSync(':memory:')
  const rendered = []
  const model = {
    id: 'm1',
    format: 'obj',
    dimensions: [23, 10, 7],
    name: 'private-file.obj',
    triangles: 42,
  }
  const ctx = {
    db,
    config: {
      agentEnv: {},
      agentFetch() {
        throw Error('Network disabled')
      },
      ...config,
    },
    printer: () => ({
      connected: false,
      state: 'offline',
      serial: 'private-serial',
    }),
    assets: () => ({
      connected: true,
      materials: [
        {
          id: 'w',
          material: 'PLA Basic',
          color: '白',
          diameter: 1.75,
          grams: 950,
          available: true,
          verified: false,
          loaded: [1],
        },
        {
          id: 's',
          material: 'TPU 75A',
          color: '黑',
          diameter: 2.85,
          grams: 1000,
          available: true,
          verified: false,
          loaded: [],
        },
      ],
      manualSlots: [{ slot: 8, materialId: 's' }],
      tools: [{ name: '打印板', verified: true, count: 1 }],
    }),
    jobs: () => ({
      jobs: [
        {
          own: false,
          title: 'private-title',
          owner: 'private-user',
          status: 'awaiting_clear',
          position: 1,
        },
        { own: true, position: null, status: 'held' },
        {
          own: true,
          title: 'private-title',
          position: 2,
          waitMin: 5,
          status: 'queued',
        },
      ],
      waitMin: 45,
    }),
    model: (user, id) => {
      if (user.id === 5 && id === model.id) return model
      throw Object.assign(Error('模型不可用'), { statusCode: 404 })
    },
    withMesh: (u, id, cb) => cb('/temp/' + id + '.stl'),
    transform: async (path, spec) => {
      rendered.push({ path, spec })
      return { filename: 'draft.stl', buffer: Buffer.alloc(1) }
    },
    saveModel: async (user, name, buffer) => ({
      id: 'm2',
      format: 'stl',
      name,
      size: buffer.length,
    }),
  }
  app.addHook('preHandler', async (req) => {
    if (!req.headers.anonymous) req.user = config.actor ?? { id: 5, role: 'member', email: 'private-email' }
  })
  await register(app, ctx)
  t.after(async () => {
    app.server.closeAllConnections()
    await app.close()
    db.close()
  })
  return {
    ctx,
    rendered,
    app,
    post: (message, opts = {}) =>
      app.inject({
        url: '/api/chat',
        method: 'POST',
        payload: { message, ...opts },
      }),
  }
}

test('Local material, queue, slot and tool advice', async (t) => {
  const { app, post, ctx } = await setup(t)
  assert.deepEqual((await app.inject('/api/chat')).json().providers, ['local'])
  const { reply } = (await post('上盘情况、工具、队列要等多久？')).json()
  for (const msg of [
    '2 个未结束',
    '45 分钟',
    '设备离线',
    '取件清台',
    '打印板',
    '手动登记',
    '8 号',
    '暂无确认的实机上盘信息',
    '位置为 2',
  ])
    assert.ok(reply.includes(msg), reply)
  assert.doesNotMatch(reply, /1 号/)
  ctx.printer = () => ({ connected: true, state: 'idle' })
  assert.match((await post('上盘情况')).json().reply, /实机上盘 1 号 PLA Basic 白/)
  const result = await post('用白色 PLA，层高 0.16，填充 20%，打印 2 份，要支撑')
  assert.deepEqual(result.json().settings, {
    materialIds: ['w'],
    nozzle: 0.4,
    layerHeight: 0.16,
    infill: 20,
    walls: 3,
    copies: 2,
    supports: true,
  })
  assert.equal((await post('TPU 喷嘴 0.2 层高 0.12')).statusCode, 400)
  assert.equal((await post('打印', { provider: 'codex' })).statusCode, 409)
})

test('Draft operations are limited to model scope and never dispatch', async (t) => {
  const { post, rendered } = await setup(t)
  const first = await post('做一个 40×18×2 mm 的白色标签，孔径 4 mm')
  assert.equal(first.json().model.id, 'm2')
  assert.deepEqual(rendered[0], {
    path: null,
    spec: { kind: 'tag', width: 40, depth: 18, height: 2, hole: 4 },
  })
  assert.equal((await post('生成 90x45x30 的收纳盒，壁厚2')).statusCode, 200)
  assert.deepEqual(rendered[1].spec, {
    kind: 'box',
    width: 90,
    depth: 45,
    height: 30,
    wall: 2,
  })
  await post('做个直径24毫米，厚3毫米的脚垫')
  assert.deepEqual(rendered[2].spec, { kind: 'pad', diameter: 24, height: 3 })
  assert.equal((await post('缩放到80%')).statusCode, 400)
  assert.equal((await post('旋转20度', { modelId: 'other' })).statusCode, 404)
  const edit = await post('缩放到 80%，绕 Z 轴旋转 90 度，减面到 5000 面', {
    modelId: 'm1',
  })
  assert.equal(edit.json().settings.scale, 100)
  assert.deepEqual(rendered[3], {
    path: '/temp/m1.stl',
    spec: { kind: 'edit', scale: 0.8, rotate: [0, 0, 90], faces: 5000 },
  })
  await post('能否生成标签？')
  assert.equal(rendered.length, 4)
})

test('Opt-in providers receive only scoped summaries, no tools or files', async (t) => {
  const requests = []
  const { ctx, post, rendered } = await setup(t, {
    agentEnv: {
      PRINTROOM_OPENAI_API_KEY: 'test-only',
      PRINTROOM_ANTHROPIC_API_KEY: 'test-only',
    },
    agentFetch: async (url, options) => {
      const body = JSON.parse(options.body)
      requests.push(body)
      const props = (body.text || body.output_config).format.schema.properties
      const result = Object.fromEntries(Object.keys(props).map((k) => [k, null]))
      Object.assign(result, {
        reply: '设备离线。无需等待，可以立即开打。建议试印。设备离线，开打时间待机主确认。',
        materialIds: ['w'],
        layerHeight: 0.2,
        kind: 'pad',
      })
      const text = JSON.stringify(result)
      return {
        ok: true,
        json: async () =>
          body.text
            ? {
                output: [{ type: 'message', content: [{ type: 'output_text', text }] }],
              }
            : { content: [{ type: 'text', text }] },
      }
    },
  })
  const stock = ctx.assets()
  stock.materials[0].hex = '#F5F5F2'
  ctx.assets = () => stock
  for (const provider of ['codex', 'claude']) {
    const reply = await post('打印建议', {
      modelId: 'm1',
      provider,
      history: [{ role: 'user', content: '请核对机时费率和账单' }],
    })
    assert.equal(reply.statusCode, 200)
    assert.deepEqual(reply.json().settings, {
      materialIds: ['w'],
      layerHeight: 0.2,
    })
    assert.equal(reply.json().reply, '建议试印。\n设备离线，开打时间待机主确认。')
    assert.doesNotMatch(reply.json().reply, /立即开打/)
  }
  assert.equal(rendered.length, 0)
  assert.equal(requests.length, 2)
  assert.equal(requests[0].store, false)
  assert.deepEqual(requests[0].tools, [])
  assert.ok(!requests[1].tools)
  assert.doesNotMatch(JSON.stringify(requests), /private-|m1|test-only|机时费率和账单|#f5f5f2|previewHex/i)
})

test('Unconfigured and malformed input fail closed; budget limits calls', async (t) => {
  const { post } = await setup(t, {
    agentEnv: { PRINTROOM_OPENAI_API_KEY: 'test-only' },
  })
  assert.equal((await post('请给建议', { provider: 'codex' })).statusCode, 503)
  assert.equal((await post('test', { history: [{ role: 'system', content: 'test' }] })).statusCode, 400)
  assert.equal((await post('a'.repeat(2001))).statusCode, 400)
  for (let i = 0; i < 11; i++) assert.equal((await post('工具')).statusCode, 200)
  assert.equal((await post('工具')).statusCode, 429)
})

import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { hasBlender } from './blender-available.mjs'
import models from '../server/models.mjs'
import { transform, ModelingError } from '../server/blender.mjs'

test('Chat → actual Blender draft → model library → second draft', { skip: !hasBlender }, async (t) => {
  const app = Fastify(),
    db = new DatabaseSync(':memory:')
  const dataDir = await mkdtemp(join(tmpdir(), 'printroom-agent-test-'))
  t.after(async () => {
    await app.close()
    db.close()
    await rm(dataDir, { recursive: true, force: true })
  })
  app.addHook('preHandler', async (req) => {
    req.user = { id: 6, role: 'member' }
  })
  const ctx = {
    db,
    dataDir,
    config: { agentEnv: {} },
    transform,
    printer: () => ({ connected: false }),
    assets: () => ({ connected: false, materials: [], tools: [] }),
    jobs: () => ({ jobs: [], waitMin: 0 }),
  }
  await models(app, ctx)
  await register(app, ctx)
  const post = async (payload) => {
    const response = await app.inject({
      url: '/api/chat',
      method: 'POST',
      payload,
    })
    assert.equal(response.statusCode, 200, response.body)
    return response.json().model
  }
  const draft = await post({
    message: '做一个 40×18×2 mm 的蓝色标签，孔径 4 mm',
  })
  assert.deepEqual(draft.dimensions, [40, 18, 2])
  const edit = await post({
    message: '缩放到 50%，绕 Z 轴旋转 90 度',
    modelId: draft.id,
  })
  assert.deepEqual(edit.dimensions.map(Math.round), [9, 20, 1])
  assert.notEqual(edit.id, draft.id)
  const target = await post({ message: '把宽改到 18 mm', modelId: edit.id })
  assert.deepEqual(target.dimensions.map(Math.round), [18, 40, 2])
  const box = await post({ message: '做一个桌面收纳盒，80 × 60 × 32 mm，壁厚 2 mm' })
  assert.deepEqual(box.dimensions.map(Math.round), [80, 60, 32])
  const enlarged = await post({ message: '等比例放大到宽 100 mm，层高 0.16，做 2 份', modelId: box.id })
  assert.deepEqual(enlarged.dimensions.map(Math.round), [100, 75, 40])
  assert.notEqual(enlarged.id, box.id)
  assert.equal((await app.inject('/api/models')).json().models.length, 5)
})

test('Anonymous clients cannot view providers, projected inventory or slots', async (t) => {
  const { app } = await setup(t)
  for (const method of ['GET', 'POST']) {
    const res = await app.inject({
      method,
      url: '/api/chat',
      headers: { anonymous: '1' },
      ...(method === 'POST' ? { payload: { message: '库存和槽位' } } : {}),
    })
    assert.equal(res.statusCode, 401)
    assert.doesNotMatch(res.body, /PLA Basic|TPU|providers|槽位/)
  }
})
test('No substitution for missing white TPU and no false receipt claims', async (t) => {
  const { post, ctx } = await setup(t)
  for (const message of ['请用白色 TPU', 'TPU白有货吗', '请用紫色软料', '黑色和白色 TPU']) {
    const { reply, settings } = (await post(message)).json()
    assert.match(reply, /缺货.*未自动替换/)
    assert.equal(settings?.materialIds, undefined)
  }
  const black = (await post('黑色 TPU')).json()
  assert.deepEqual(black.settings.materialIds, ['s'])
  assert.match(black.reply, /待验收，预计 1000 g/)
  const inventory = ctx.assets()
  inventory.materials[0].verified = true
  inventory.materials.push(
    {
      ...inventory.materials[0],
      id: 'cyan',
      material: 'PLA Palette',
      color: '青',
    },
    {
      ...inventory.materials[0],
      id: 'magenta',
      material: 'PLA Palette',
      color: '品红',
    },
  )
  ctx.assets = () => inventory
  const colors = (await post('有哪些颜色可以打印？现在上盘了哪些？')).json().reply
  assert.match(colors, /已验收，账面 950 g/)
  assert.match(colors, /待验收，预计 1000 g/)
  assert.match(colors, /手动登记/)
  assert.match(colors, /暂无确认的实机上盘/)
  assert.doesNotMatch((await post('有哪些已验收颜色')).json().reply, /TPU/)
  assert.deepEqual((await post('调色盘蓝色、粉色')).json().settings.materialIds, ['cyan', 'magenta'])
  inventory.connected = false
  assert.match((await post('白色 TPU')).json().reply, /库存未连接/)
})

import { cliAvailable, disabledFeatures } from '../scripts/agent-codex.mjs'
import { mkdir, writeFile, unlink } from 'node:fs/promises'
test('CLI declines instruction files, skills, hooks and unknown entries in temporary service home', async (t) => {
  assert.ok(disabledFeatures.includes('hooks'))
  if (process.platform !== 'darwin') return
  const dir = await mkdtemp(join(tmpdir(), 'printroom-guard-'))
  t.after(() => rm(dir, { recursive: true }))
  const home = join(dir, 'printroom-codex')
  await mkdir(home, { mode: 0o700 })
  await writeFile(join(home, 'auth.json'), '{}', { mode: 0o600 })
  const env = {
    PRINTROOM_CODEX_BIN: process.execPath,
    PRINTROOM_CODEX_HOME: home,
  }
  assert.equal(cliAvailable(env), true)
  for (const filename of [
    'AGENTS.override.md',
    'AGENTS.md',
    'config.toml',
    'policy.json',
    'hooks.json',
    'foo.config.toml',
  ]) {
    await writeFile(join(home, filename), '')
    assert.equal(cliAvailable(env), false)
    await unlink(join(home, filename))
  }
  await mkdir(join(home, 'skills'))
  assert.equal(cliAvailable(env), false)
})

test('Non-H3C advice and validation use only current volume, nozzles and slots', async (t) => {
  const { post, ctx } = await setup(t)
  ctx.catalog = {
    active: {
      id: 'mini',
      brand: 'Demo',
      model: 'Mini',
      volume: [20, 20, 20],
      slotDiameters: [1.75],
      nozzles: [0.2],
      support: 'manual',
    },
  }
  const reply = (await post('请介绍机型、槽位、喷嘴、黑色 TPU 和工具')).json()
  assert.match(reply.reply, /Demo Mini.*20 × 20 × 20 mm/)
  assert.doesNotMatch(reply.reply, /H3C|8 号|2\.85|直入/)
  assert.equal(reply.settings.nozzle, 0.2)
  assert.equal(reply.settings.layerHeight, 0.1)
  assert.equal(reply.settings.materialIds, undefined)
  const installed = (await post('现在装的是什么喷嘴？')).json()
  assert.match(installed.reply, /无法确认实际/)
  assert.doesNotMatch(installed.reply, /H3C|8 号|2\.85|直入/)
  assert.equal(installed.settings, undefined)
  const proposal = (await post('用白色 PLA 打印', { modelId: 'm1' })).json()
  assert.match(proposal.warning, /超出/)
  assert.equal((await post('喷嘴 0.4')).statusCode, 400)
  const assets = ctx.assets()
  assets.materials.push({ ...assets.materials[0], color: '红', id: 'r' })
  ctx.assets = () => assets
  const multi = await post('使用白色和红色 PLA')
  assert.equal(multi.statusCode, 400)
  assert.match(multi.body, /Mini 最多可同时使用 1 种/)
})

import { filaments } from '../src/filaments.mjs'
test('Reference guide comes from the shared catalog and keeps unavailable variants separate', async (t) => {
  const { post, ctx } = await setup(t)
  const all = (await post('查看 25 项常用材料参考')).json()
  assert.match(all.reply, /不代表在库、实机支持或已上盘/)
  for (const f of filaments) assert.ok(all.reply.includes(f.material + '（'), f.material)
  assert.equal(all.settings?.materialIds, undefined)
  const basic = (await post('PLA Basic 怎么用')).json().reply
  assert.ok(basic.includes(filaments.find((f) => f.id === 'pla-basic').risk))
  assert.match(basic, /待验收 白/)
  const soft = (await post('申请黑色 TPU 95A')).json()
  assert.equal(soft.settings?.materialIds, undefined)
  assert.match(soft.reply, /无匹配库存/)
  assert.doesNotMatch(soft.reply, /8 号|75A/)
  const outdoor = (await post('户外件用什么材料？')).json()
  assert.match(outdoor.reply, /ASA.*无匹配库存/)
  assert.equal(outdoor.settings?.materialIds, undefined)
  ctx.catalog = {
    active: {
      id: 'a1',
      brand: 'Demo',
      model: 'Mini',
      volume: [180, 180, 180],
      slotDiameters: [1.75],
      nozzles: [0.4],
      support: 'manual',
    },
  }
  const unavailable = (await post('TPU 75A 兼容性')).json().reply
  assert.match(unavailable, /当前线径不适配/)
  assert.doesNotMatch(unavailable, /H3C|8 号/)
})
test('Offline zero is workload only; private statistics stay local even when a provider is configured', async (t) => {
  let sent = 0
  const { ctx, post } = await setup(t, {
    agentEnv: { PRINTROOM_OPENAI_API_KEY: 'test-only' },
    agentFetch: async () => {
      sent++
      throw Error('unexpected')
    },
  })
  ctx.jobs = () => ({ jobs: [], waitMin: 0 })
  for (const provider of ['local', 'codex']) {
    const answer = (await post('现在提交要等待多久？', { provider })).json()
    assert.match(answer.reply, /前方工作量约 0 分钟.*开打时间待机主确认/)
    assert.doesNotMatch(answer.reply, /预计等待 0|立即开打|即刻开打/)
    const stats = (await post('我有多少打印时间成本？', { provider })).json()
    assert.equal(stats.provider, 'local')
    assert.match(stats.reply, /#metrics/)
    assert.doesNotMatch(stats.reply, /前方工作量|预计等待/)
  }
  assert.equal(sent, 0)
})

test('Every filament has an individually queryable local reference with a risk note', async (t) => {
  for (let i = 0; i < filaments.length; i += 10) {
    const { post } = await setup(t)
    for (const item of filaments.slice(i, i + 10)) {
      const response = (await post(item.material)).json()
      assert.ok(response.reply.includes(item.risk), item.material)
    }
  }
})

test('Chinese exclusion, comparison and family questions distinguish summaries from the catalog', async (t) => {
  const { post } = await setup(t)
  for (const message of [
    '常见的非 PLA 材料有哪些？',
    '非PLA有哪些？',
    '除了 PLA 还有哪些材料',
    'PLA 以外常用什么材料？',
    '常用非 PLA 选哪一款',
  ]) {
    const { reply, settings } = (await post(message)).json()
    assert.match(reply, /常用优先/)
    assert.match(reply, /PETG HF（常用/)
    assert.match(reply, /TPU 95A（按需/)
    assert.doesNotMatch(reply, /PLA|专项|已登记的 TPU 75A/)
    if (message.includes('选哪')) assert.match(reply, /先看 PETG HF/)
    assert.equal(settings, undefined)
  }
  const both = (await post('PLA 和非 PLA 各有什么常见选择')).json().reply
  assert.match(both, /PLA 系列\nPLA Basic.*\nPLA（.*\n非 PLA 系列\nPETG HF/)
  for (const name of ['PLA', 'PETG', 'TPU']) {
    const { reply } = (await post(name + ' 有哪些类型')).json()
    for (const f of filaments)
      assert.equal(reply.includes(f.material + '（'), name === f.family, name + ' ' + f.material)
  }
  const all = (await post('所有非 PLA 材料模板')).json().reply
  for (const f of filaments) assert.equal(all.includes(f.material + '（'), f.family !== 'PLA', f.material)
  const triple = (await post('常见PLA、PETG、TPU该怎么选？')).json().reply
  assert.match(triple, /PLA Basic.*[\s\S]*PETG HF.*[\s\S]*TPU 95A/)
  assert.doesNotMatch(triple, /TPU 75A|ASA（|8 号/)
  const common = (await post('常用材料有哪些')).json().reply
  assert.doesNotMatch(common, /专项|PVA/)
  assert.match(common, /PLA Basic.*\nPLA（.*\nPETG HF/)
})
test('Inventory exclusions never suggest unavailable guide entries, combined cost and wait stay local', async (t) => {
  let calls = 0
  const { post } = await setup(t, {
    agentEnv: { PRINTROOM_OPENAI_API_KEY: 'test-only' },
    agentFetch: () => {
      calls++
    },
  })
  const stock = (await post('家里的非 PLA 库存有哪些？')).json().reply
  assert.match(stock, /TPU 75A 黑/)
  assert.doesNotMatch(stock, /PETG|PLA|参考/)
  assert.match((await post('有黑色 TPU 95A 库存吗')).json().reply, /缺货/)
  assert.doesNotMatch((await post('PETG 有哪些现货')).json().reply, /材料参考|PETG HF/)
  const combined = (await post('有哪些颜色可以选，等多久？')).json().reply
  assert.match(combined, /白.*黑/)
  assert.match(combined, /前方工作量约 45 分钟/)
  const mixed = (await post('现在要排队等多久？还要花多少钱？', { provider: 'codex' })).json()
  assert.equal(mixed.provider, 'local')
  assert.equal(calls, 0)
  assert.match(mixed.reply, /前方工作量约 45 分钟/)
  assert.match(mixed.reply, /#metrics/)
})

test('Draft follow-ups preserve explicit settings without replaying old operations', async (t) => {
  const { post, ctx, rendered } = await setup(t)
  const stock = ctx.assets()
  stock.materials.push({ ...stock.materials[0], color: '蓝', id: 'blue' })
  ctx.assets = () => stock
  const message = '用白色 PLA，层高 0.16，填充 20%，打印 2 份，要支撑'
  const modelId = 'm1'
  const first = (await post(message, { modelId })).json()
  const second = (await post('再大一点', { modelId, settings: first.settings })).json()
  assert.deepEqual(second.settings, { ...first.settings, scale: 110 })
  assert.match(second.reply, /25.3 × 11 × 7.7 mm/)
  const blue = (await post('改成蓝色', { modelId, settings: second.settings })).json()
  assert.deepEqual(blue.settings, {
    ...second.settings,
    materialIds: ['blue'],
  })
  const more = (
    await post('再加一份，取消支撑，填充改到 32%，层高改为 0.12', {
      modelId,
      settings: blue.settings,
    })
  ).json()
  assert.deepEqual(more.settings, {
    ...blue.settings,
    copies: 3,
    supports: false,
    infill: 32,
    layerHeight: 0.12,
  })
  const time = (await post('这个要打多久？', { modelId, settings: more.settings })).json()
  assert.match(time.reply, /3 份按包围盒粗估/)
  assert.match(time.reply, /前方工作量约 45 分钟/)
  const absent = (await post('换成黑色', { modelId, settings: more.settings })).json()
  assert.match(absent.reply, /未自动替换/)
  assert.equal(absent.settings?.materialIds?.length ?? 0, 0)
  const noModel = (await post('再大一点', { settings: more.settings })).json()
  assert.match(noModel.reply, /选择模型/)
  const fallback = (
    await post('改成蓝色', {
      modelId,
      history: [
        { role: 'user', content: message },
        { role: 'user', content: '缩放到50%' },
        { role: 'assistant', content: '减面到5000面，层高0.4' },
      ],
    })
  ).json()
  assert.deepEqual(fallback.settings, {
    ...first.settings,
    materialIds: ['blue'],
  })
  const copies = (await post('改成两份，关闭支撑', { modelId, settings: more.settings })).json()
  assert.equal(copies.settings.copies, 2)
  stock.materials.at(-1).grams = 0
  const stale = (await post('填充改为 18%', { modelId, settings: blue.settings })).json()
  assert.deepEqual(stale.settings.materialIds, [])
  assert.match(stale.reply, /先前的配色已不可用/)
  assert.equal(rendered.length, 0)
})
test('Only explicit geometry edits create a model; retained print scale is reset only for resizing', async (t) => {
  const { post, rendered } = await setup(t)
  const opts = {
    modelId: 'm1',
    settings: { scale: 120, materialIds: ['w'], layerHeight: 0.16 },
  }
  const edit = (await post('宽改为 30，深调到 15', opts)).json()
  assert.deepEqual(rendered[0].spec, { kind: 'edit', width: 30, depth: 15 })
  assert.match(edit.reply, /多轴独立/)
  assert.equal(edit.settings.scale, 100)
  const reduce = (await post('减面到 5000 面', opts)).json()
  assert.equal(reduce.settings.scale, 120)
  assert.equal((await post('宽改到 10 cm', opts)).statusCode, 400)
  assert.equal((await post('宽改到10 mm', { modelId: 'other' })).statusCode, 404)
  await post('不要缩放到 50%', opts)
  await post('层高改到 0.12', opts)
  assert.equal(rendered.length, 2)
  for (const settings of [
    { notes: 'private' },
    { scale: 0 },
    { scale: 1001 },
    { copies: 2.5 },
    { materialIds: ['w', 'w'] },
  ])
    assert.equal((await post('改成两份，填充40%', { ...opts, settings })).statusCode, 400)
})

test('Local model replies give only the resulting dimensions and leave detailed settings to the card', async (t) => {
  const { post, ctx } = await setup(t)
  const source = { id: 'box', format: 'stl', dimensions: [80, 60, 32], triangles: 28 }
  ctx.model = () => source
  ctx.saveModel = async () => source
  const first = (await post('帮我做一个 80×60×32 mm 的收纳盒，壁厚 2 mm')).json()
  assert.match(
    first.reply,
    /^已生成开口盒的 STL 草稿，壁厚和底厚均为 2 mm，未加入队列。\n单件 80 × 60 × 32 mm，1 份/,
  )
  const partial = (await post('帮我做个宽八十毫米的收纳盒')).json()
  assert.match(partial.reply, /深 60 mm、高 32 mm 采用模板默认值，未加入队列。/)
  assert.doesNotMatch(partial.reply, /宽 80 mm/)
  ctx.saveModel = async () => ({ ...source, id: 'edit', dimensions: [100, 75, 40] })
  const edit = (
    await post('宽改到 100 mm，打印两份', {
      modelId: 'box',
      settings: { ...first.settings, layerHeight: 0.16 },
    })
  ).json()
  assert.match(edit.reply, /等比缩放.*STL 草稿.*原稿保留.*未加入队列。\n单件 100 × 75 × 40 mm，2 份/)
  assert.doesNotMatch(edit.reply, /80 × 60|28 个三角面/)
  assert.equal(edit.settings.layerHeight, 0.16)
  for (const draft of [first, edit]) {
    assert.match(draft.reply, /不含排队和清台。以切片为准/)
    assert.doesNotMatch(draft.reply, /建议从|喷嘴|层高|填充|已选|STL草稿|\n\n/)
  }
})

test('A width-first or action-first request preserves the axis, copies and print parameters', async (t) => {
  const { post, rendered } = await setup(t)
  const opts = { modelId: 'm1', settings: { scale: 125, infill: 20 } }
  const edit = (await post('等比例放大到宽 100 mm，层高 0.16，做 2 份', opts)).json()
  assert.deepEqual(rendered[0]?.spec, { kind: 'edit', width: 100 })
  assert.equal(edit.settings.scale, 100)
  assert.equal(edit.settings.copies, 2)
  assert.equal(edit.settings.layerHeight, 0.16)
  assert.equal(edit.settings.infill, 20)
  for (const [message, params] of [
    ['把宽改到 100 mm', { width: 100 }],
    ['等比缩放至宽度为 100 毫米', { width: 100 }],
    ['把高度等比例缩小到 25.5mm', { height: 25.5 }],
    ['调整为深 ７５ ｍｍ', { depth: 75 }],
    ['把模型宽度调整到 98，填充 15%', { width: 98 }],
    ['放大至 100 mm 宽', { width: 100 }],
    ['宽改为 120，深调到 70，高设成 30', { width: 120, depth: 70, height: 30 }],
    ['等比例放大到宽 100 mm，不要支撑', { width: 100 }],
  ]) {
    const before = rendered.length
    const response = await post(message, opts)
    assert.equal(response.statusCode, 200, message)
    assert.deepEqual(rendered[before]?.spec, { kind: 'edit', ...params }, message)
  }
  assert.equal((await post('等比例放大到宽 100 mm')).statusCode, 400)
})

test('Questions, negated edits and retracted requests never edit a model', async (t) => {
  const { post, rendered } = await setup(t)
  for (const message of [
    '不要等比例放大到宽 100 mm，层高 0.16',
    '别把宽度改到100',
    '暂时不用把模型放大到宽 100 mm',
    '我不是要等比例放大到宽 100 mm',
    '我没让你把宽度改到 100',
    '等比例放大到宽 100 mm，算了不要改',
    '等比例放大到宽 100 mm 可以吗',
    '请问等比例放大到宽 100 mm 后多高',
    '如果等比例放大到宽 100 mm，层高选多少',
    '能否放大至 100 mm 宽',
    '把宽度改为 100？',
  ]) {
    assert.equal((await post(message, { modelId: 'm1' })).statusCode, 200, message)
    assert.equal(rendered.length, 0, message)
  }
})

test('Only explicit outer dimensions count, never layer height, cavity or line width', async (t) => {
  const { post, rendered } = await setup(t)
  for (const message of [
    '原稿宽度 100 mm，层高改到 0.16',
    '把线宽改到 0.42 mm',
    '孔深调整到 10mm',
    '壁高调整到 25mm',
    '内宽改到 85',
    '底层高度调整到 0.2',
    '支撑高度改到 10',
    '把填充改为 10%，打印 2 份',
  ]) {
    assert.equal((await post(message, { modelId: 'm1' })).statusCode, 200, message)
    assert.equal(rendered.length, 0, message)
  }
})

test('Unsupported units, ambiguous ranges and conflicting targets fail before geometry generation', async (t) => {
  const { post, rendered } = await setup(t)
  for (const suffix of [
    '10 cm',
    '4 英寸',
    '10 厘米',
    '0.1 m',
    '125%',
    '2倍',
    '100–120 mm',
    '100 mm 到 120 mm',
    '100.5.5 mm',
    '100 mm，宽改到 120',
    '100 mm，深改到 75',
    '-5mm',
  ]) {
    const r = await post('等比例放大到宽 ' + suffix, { modelId: 'm1' })
    assert.equal(r.statusCode, 400, suffix)
  }
  assert.equal(rendered.length, 0)
})

test('Target sizes pass through existing Blender limits', async (t) => {
  const { post, ctx } = await setup(t)
  ctx.transform = transform
  for (const request of ['放大到宽 331 mm', '缩小到高 0.05 mm', '调整为深 321 mm']) {
    const response = await post(request, { modelId: 'm1' })
    assert.equal(response.statusCode, 400, request)
    assert.match(response.json().message, /范围/)
  }
})

test('Preserving print settings or proportions does not cancel an explicit geometry edit', async (t) => {
  const { post, rendered } = await setup(t)
  const opts = { modelId: 'm1', settings: { layerHeight: 0.16, copies: 2, infill: 20 } }
  for (const message of [
    '把宽改到100 mm，其他打印参数不变',
    '等比放大到宽100 mm，层高和份数不变',
    '将模型等比例缩放至宽度 100 mm，比例不变',
    '层高不变，把宽改到100 mm',
  ]) {
    const before = rendered.length
    const result = (await post(message, opts)).json()
    assert.deepEqual(rendered[before]?.spec, { kind: 'edit', width: 100 }, message)
    for (const [key, value] of Object.entries(opts.settings)) assert.equal(result.settings[key], value)
  }
  for (const message of ['宽和深分别改到100和75 mm', '宽度、深度分别调整为 100 mm、75 mm']) {
    const before = rendered.length
    await post(message, opts)
    assert.deepEqual(rendered[before]?.spec, { kind: 'edit', width: 100, depth: 75 }, message)
  }
  for (const message of [
    '宽度不变，宽改到100 mm',
    '等比放大到宽100 mm，宽度保持不变',
    '别把宽和深分别改到100和75 mm',
  ]) {
    const before = rendered.length
    await post(message, opts)
    assert.equal(rendered.length, before, message)
  }
})

function mockCli(overrides = {}) {
  const calls = []
  let available = true
  const actor = { id: 5, role: 'admin', email: 'private-email' }
  const agentEnv = { PRINTROOM_CODEX_USE_OWNER_LOGIN: '1', PRINTROOM_CODEX_OWNER_ID: '5', ...overrides }
  const agentCli = {
    cliAvailable() {
      return available
    },
    async codexExec(env, prompt, schema) {
      calls.push({ prompt, schema })
      return {
        ...Object.fromEntries(Object.keys(schema.properties).map((k) => [k, null])),
        reply: '建议试印白色。',
        materialIds: ['w'],
        layerHeight: 0.16,
        kind: 'none',
      }
    },
  }
  return {
    actor,
    agentEnv,
    agentCli,
    calls,
    disable() {
      available = false
    },
  }
}

test('Deferring the queue preserves a corrected draft, local or Codex, and the original prompt', async (t) => {
  const cli = mockCli()
  const execute = cli.agentCli.codexExec
  const box = { kind: 'box', width: 96, depth: 64, height: 32, wall: 2 }
  cli.agentCli.codexExec = async (...args) => ({
    ...(await execute(...args)),
    ...box,
    nozzle: '0.4',
    copies: 2,
    infill: 20,
    walls: 3,
    supports: false,
  })
  const { post, rendered } = await setup(t, cli)
  const request =
    '做一个开口收纳盒，80×60×30 毫米，说错了，是九十六乘六十四乘三十二毫米，壁厚 2 毫米。白色 PLA Basic 打两件，喷嘴零点四，层高零点一六，填充百分之二十，三圈墙，不要支撑。只出模型和参数，先别排队。'
  for (const provider of ['local', 'codex']) {
    const result = (await post(request, { provider })).json()
    assert.equal(result.provider, provider)
    assert.equal(result.modelOperation, 'box', result.reply)
    assert.deepEqual(rendered.at(-1).spec, box)
    assert.deepEqual(result.settings, {
      materialIds: ['w'],
      layerHeight: 0.16,
      nozzle: 0.4,
      walls: 3,
      infill: 20,
      copies: 2,
      supports: false,
      scale: 100,
    })
    assert.match(result.reply, /未加入队列/)
    assert.doesNotMatch(result.reply, /前方工作量|你的队列位置/)
  }
  assert.equal(rendered.length, 2)
  assert.equal(cli.calls.length, 1)
  assert.equal(JSON.parse(cli.calls[0].prompt).message, request)
  const mismatch = (await post(request.replace('九十六', '九十五'), { provider: 'codex' })).json()
  assert.match(mismatch.reply, /尺寸与本次要求不符/)
  assert.equal(rendered.length, 2)
})

test('Drafting without dispatch covers creation, editing and parameter-only requests', async (t) => {
  const cli = mockCli()
  const execute = cli.agentCli.codexExec
  cli.agentCli.codexExec = async (...args) => ({
    ...(await execute(...args)),
    kind: 'edit',
    width: 120,
  })
  const { post, rendered } = await setup(t, cli)
  for (const text of [
    '先不要加入打印队列，帮我等比放大到宽 120 毫米。',
    '把宽改到 120 毫米，先别排队。',
    '改成宽 120 毫米，先不加入打印队列。',
    '等比放大到宽 120 mm，暂不入队。',
    '等比放大到宽 120 mm，先别开打。',
    '帮我等比放大到宽 120 mm，别提交打印。',
  ]) {
    const result = (await post(text, { provider: 'codex', modelId: 'm1' })).json()
    assert.equal(result.provider, 'codex', text)
    assert.equal(result.modelOperation, 'edit', result.reply)
    assert.deepEqual(rendered.at(-1).spec, { kind: 'edit', width: 120 })
  }
  const advice = (
    await post('先别排队，只给打印参数，层高零点一六。', { provider: 'codex', modelId: 'm1' })
  ).json()
  assert.equal(advice.provider, 'codex')
  assert.equal(advice.settings.layerHeight, 0.16)
  assert.equal(advice.model, undefined)
  assert.equal(rendered.length, 6)
})

test('A short spoken resize uses the chosen attachment and keeps its print settings', async (t) => {
  const cli = mockCli()
  const execute = cli.agentCli.codexExec
  let resize = { width: 48 }
  cli.agentCli.codexExec = async (...args) => ({
    ...(await execute(...args)),
    kind: 'edit',
    ...resize,
  })
  const settings = {
    materialIds: ['w'],
    layerHeight: 0.16,
    nozzle: 0.4,
    walls: 3,
    infill: 20,
    copies: 2,
    supports: false,
    scale: 100,
  }
  const request = '请把当前附件等比缩到宽四十八毫米，沿用它的颜色和全部打印设置。只出模型和参数，先别排队。'
  const cases = [
    [request, { width: 48 }],
    ['宽度等比例缩至四十八毫米，先不入队。', { width: 48 }],
    ['先别排队，把模型缩成四十八毫米宽。', { width: 48 }],
    ['先不提交打印，调整附件，把深度缩到八毫米。', { depth: 8 }],
    ['把附件缩为高五毫米。', { height: 5 }],
    ['把它等比缩到百分之五十，先别排队。', { scale: 0.5 }],
    ['缩至 75%，暂不入队。', { scale: 0.75 }],
    ['把模型等比缩成一半。先别排队。', { scale: 0.5 }],
    ['把它缩小 75%，先别排队。', { scale: 0.25 }],
  ]
  for (const provider of ['local', 'codex']) {
    const { post, rendered } = await setup(t, cli)
    for (const [message, target] of cases) {
      resize = target
      const result = (await post(message, { provider, modelId: 'm1', settings })).json()
      assert.equal(result.provider, provider, message + ' · ' + (result.error ?? result.reply))
      assert.equal(result.modelOperation, 'edit', result.reply)
      assert.deepEqual(rendered.at(-1).spec, { kind: 'edit', ...target })
      assert.deepEqual(result.settings, settings, message)
      assert.doesNotMatch(result.reply, /前方工作量|你的队列位置/)
      if (provider === 'codex') assert.equal(JSON.parse(cli.calls.at(-1).prompt).message, message)
    }
    if (provider === 'codex') {
      assert.equal(cli.calls.length, cases.length)
      resize = { width: 49 }
      const mismatch = (await post(request, { provider, modelId: 'm1', settings })).json()
      assert.match(mismatch.reply, /尺寸与本次要求不符/)
    }
    assert.equal(rendered.length, cases.length)
  }
})

test('Short resize words cannot override a question, negative, example or queue request', async (t) => {
  const cli = mockCli()
  const execute = cli.agentCli.codexExec
  cli.agentCli.codexExec = async (...args) => ({
    ...(await execute(...args)),
    kind: 'edit',
    width: 48,
  })
  const { post, rendered } = await setup(t, cli)
  for (const message of [
    '不要把宽缩到四十八毫米，先别排队。',
    '别把它缩到百分之五十，先别排队。',
    '如果缩为宽48毫米，先不排队。',
    '「等比缩到宽48毫米」，先别排队。',
    '先别排队，打印后会收缩到宽48毫米。',
    '填充缩到百分之五十，先别排队。',
    '先别排队，材料冷却后会收缩到 98%。',
    '先别排队，放到宽48毫米的盒子里。',
    '先别排队，等比缩到宽四十八毫米还要等多久？',
    '缩至 75%，先别排队。现在排到第几了？',
    '先别排队，现在队列有几个任务？',
  ]) {
    const result = (await post(message, { provider: 'codex', modelId: 'm1' })).json()
    assert.equal(result.provider, 'local', message)
    assert.equal(result.model, undefined, message)
  }
  assert.equal(cli.calls.length, 0)
  assert.equal(rendered.length, 0)
  const direct = await setup(t, cli)
  for (const message of ['不要把高度缩成五毫米。', '别缩到宽48毫米。', '打印后收缩为宽48毫米。']) {
    for (const provider of ['local', 'codex']) {
      const response = await direct.post(message, { provider, modelId: 'm1' })
      assert.equal(response.statusCode, 200, message)
      assert.equal(response.json().model, undefined, message)
    }
  }
  assert.equal(direct.rendered.length, 0)
})

test('Short resize instructions keep the unit and conflicting-axis checks', async (t) => {
  const { post, rendered } = await setup(t)
  for (const message of [
    '把它等比缩到宽四十八厘米，先别排队。',
    '宽缩到48mm，宽缩成49mm。',
    '等比缩到宽48mm，高缩到8mm，先不入队。',
    '宽缩为48mm，缩到50%。',
    '缩到宽-20mm。',
  ]) {
    const result = await post(message, { modelId: 'm1' })
    assert.equal(result.statusCode, 400, message)
  }
  assert.equal(rendered.length, 0)
})

test('Deferral is not authorization to model, disclose private data or send queue questions', async (t) => {
  const cli = mockCli()
  const { post, rendered } = await setup(t, cli)
  for (const message of [
    '先别排队。',
    '先别排队，队列现在有几件？',
    '做个收纳盒先别排队，前面要等多久？',
    '先别排队，做一个盒子，设备状态怎么样？',
    '先别排队，做一个盒子，成本多少？',
    '先别排队，做一个盒子，排期给我看看',
    '暂不排队，做一个盒子，我排到第几了？',
    '做个盒子，先别排队和生成模型。',
  ]) {
    const result = (await post(message, { provider: 'codex' })).json()
    assert.equal(result.provider, 'local', message)
    assert.equal(result.model, undefined, message)
  }
  assert.equal(rendered.length, 0)
  const offline = (await post('别联网，帮我做个 60×35×20 的盒子，先别排队。', { provider: 'codex' })).json()
  assert.equal(offline.provider, 'local')
  assert.equal(offline.modelOperation, 'box', offline.reply)
  assert.equal(cli.calls.length, 0)
})

test('A print deferral cannot undo a separate ban on modeling', async (t) => {
  const cli = mockCli()
  const execute = cli.agentCli.codexExec
  cli.agentCli.codexExec = async (...args) => ({
    ...(await execute(...args)),
    kind: 'box',
    width: 64,
    depth: 48,
    height: 32,
  })
  const { post, rendered } = await setup(t, cli)
  for (const message of [
    '先别做盒子，先别排队。',
    '先别排队，也不要做盒子。',
    '先不要排队，别设计 64×48×32 的盒子。',
    '生成 64×48×32 的盒子，先别排队，先别建模。',
    '暂时不排队，只给我打印参数，不要生成模型。',
    '先别排队，先不要做 64×48×32 的盒子。',
    '请读一遍「做一个 64×48×32 的盒子」。',
    '「做一个 64×48×32 的盒子」，先别排队。',
    '如果先别排队，做个 64×48×32 的盒子要等多久？',
    '先别排队，先别打印。',
    '不要建模和排队，先别提交打印。',
  ]) {
    const result = (await post(message, { provider: 'codex' })).json()
    assert.equal(result.model, undefined, message)
  }
  assert.equal(rendered.length, 0)
})

test('A standalone deferral neither acts on an existing job nor leaks a file inspection', async (t) => {
  const cli = mockCli()
  const { post, rendered } = await setup(t, cli)
  for (const message of ['先别排队。', '先不要提交打印任务！', '暂时不用打印，先别入队。']) {
    const result = (await post(message, { provider: 'codex' })).json()
    assert.equal(result.provider, 'local', message)
    assert.match(result.reply, /没有提交打印，也不会暂停或取消已有任务/)
    assert.doesNotMatch(result.reply, /前方工作量|你的队列位置/)
  }
  const inspection = (
    await post('先不要排队，只看看这个附件的尺寸。', { provider: 'codex', modelId: 'm1' })
  ).json()
  assert.match(inspection.reply, /23 × 10 × 7 mm/)
  assert.equal(inspection.provider, 'local')
  assert.equal(rendered.length, 0)
  assert.equal(cli.calls.length, 0)
})

test('Only the explicitly bound admin sees owner Codex CLI; default selection is opt-in and backwards compatible', async (t) => {
  const cli = mockCli()
  const { app, post } = await setup(t, cli)
  const get = async () => (await app.inject('/api/chat')).json()
  assert.deepEqual(await get(), { providers: ['local', 'codex'], codexMode: 'cli', defaultProvider: 'codex' })
  assert.equal((await post('打印建议')).json().provider, 'local')
  assert.equal(cli.calls.length, 0)
  const advice = (await post('给这个模型一些打印建议', { provider: 'codex', modelId: 'm1' })).json()
  assert.equal(advice.provider, 'codex')
  assert.equal(advice.codexMode, 'cli')
  assert.deepEqual(advice.settings, { layerHeight: 0.16, materialIds: ['w'] })
  assert.equal(cli.calls.length, 1)
  const { prompt, schema } = cli.calls[0]
  assert.equal(schema.additionalProperties, false)
  assert.deepEqual(schema.required.sort(), Object.keys(schema.properties).sort())
  assert.doesNotMatch(prompt, /private-|m1|ownerId|PRINTROOM_|@/)
  assert.match(prompt, /H3C/)
  assert.match(prompt, /PLA Basic/)
  assert.match(prompt, /\[23,10,7\]/)
  assert.match(prompt, /"waitMin":45/)
  for (const [id, role, disabled] of [
    [6, 'admin', false],
    [5, 'member', false],
    [6, 'member', false],
    [5, 'admin', true],
  ]) {
    Object.assign(cli.actor, { id, role, disabled })
    assert.deepEqual(await get(), { providers: ['local'], codexMode: null, defaultProvider: 'local' })
    assert.equal((await post('打印建议', { provider: 'codex' })).statusCode, 409)
  }
  assert.equal(cli.calls.length, 1)
})

test('Owner ID is required, canonical, and does not repurpose shared API or dedicated CLI', async (t) => {
  for (const id of [undefined, '05', '5.0', '5 ', '0', '-1']) {
    const cli = mockCli({ PRINTROOM_CODEX_OWNER_ID: id })
    cli.agentCli.cliAvailable = () => {
      throw Error('must not access an owner profile')
    }
    const { app } = await setup(t, cli)
    assert.deepEqual((await app.inject('/api/chat')).json(), {
      providers: ['local'],
      codexMode: null,
      defaultProvider: 'local',
    })
  }
  const dedicated = mockCli({
    PRINTROOM_CODEX_USE_OWNER_LOGIN: undefined,
    PRINTROOM_CODEX_OWNER_ID: undefined,
  })
  const { app } = await setup(t, dedicated)
  assert.deepEqual((await app.inject('/api/chat')).json(), {
    providers: ['local', 'codex'],
    codexMode: 'cli',
    defaultProvider: 'local',
  })
  const api = mockCli({ PRINTROOM_OPENAI_API_KEY: 'test-only' })
  api.actor.role = 'member'
  const shared = await setup(t, api)
  assert.deepEqual((await shared.app.inject('/api/chat')).json(), {
    providers: ['local', 'codex'],
    codexMode: 'api',
    defaultProvider: 'local',
  })
})

test('Explicit owner mode never uses API on CLI failure; queue status and private stats remain local', async (t) => {
  const cli = mockCli({ PRINTROOM_OPENAI_API_KEY: 'test-only' })
  let http = 0
  const { app, post, ctx } = await setup(t, {
    ...cli,
    agentFetch: async () => {
      http++
      throw Error('test-only')
    },
  })
  ctx.printer = () => ({ connected: true, state: 'printing', progress: 32, remainingMin: 16 })
  for (const message of ['设备状态和队列还有多久？', '我的打印成本', '前方工作量有多少？']) {
    const result = (await post(message, { provider: 'codex' })).json()
    assert.equal(result.provider, 'local')
    assert.match(result.localReason, /本机/)
    assert.equal(result.codexMode, undefined)
  }
  assert.equal(cli.calls.length, 0)
  cli.agentCli.codexExec = async () => {
    throw Error('private-network-log')
  }
  const response = await post('建议一款耗材', { provider: 'codex' })
  assert.equal(response.statusCode, 503)
  assert.match(response.json().error, /Codex CLI.*网络.*未自动切换/)
  assert.doesNotMatch(response.body, /private-network-log/)
  cli.agentCli.codexExec = async () => ({ reply: 'not a structured result' })
  assert.match((await post('给一些建议', { provider: 'codex' })).json().error, /结构化/)
  for (const [code, label] of [
    ['AUTH', /登录/],
    ['NETWORK', /网络/],
    ['TIMEOUT', /超时/],
    ['INIT', /启动失败/],
    ['UNAVAILABLE', /暂不可用/],
  ]) {
    cli.agentCli.codexExec = async () => {
      throw Object.assign(Error('do-not-display'), { code })
    }
    const problem = await post('打印建议', { provider: 'codex' })
    assert.equal(problem.statusCode, 503)
    assert.match(problem.json().error, label)
    assert.doesNotMatch(problem.body, /do-not-display/)
  }
  cli.disable()
  assert.deepEqual((await app.inject('/api/chat')).json(), {
    providers: ['local'],
    codexMode: null,
    defaultProvider: 'local',
  })
  assert.equal((await post('打印建议', { provider: 'codex' })).statusCode, 409)
  assert.equal(http, 0)
})

test('Draft confirmation refers to this input and reports the saved dimensions, with no implicit job', async (t) => {
  const cli = mockCli()
  const render = cli.agentCli.codexExec
  cli.agentCli.codexExec = async (...args) => ({
    ...(await render(...args)),
    kind: 'edit',
    scale: 1.5,
    reply: '请复核实际尺寸。',
  })
  const { ctx, post, rendered } = await setup(t, cli)
  ctx.saveModel = async () => ({ id: 'm3', format: 'stl', dimensions: [34.5, 15, 10.5] })
  for (const provider of ['local', 'codex']) {
    const draft = (await post('把这个模型缩放到 150%', { provider, modelId: 'm1' })).json()
    assert.match(draft.reply, /缩放至本次输入模型的 150%.*原稿保留.*未加入队列。\n单件 34.5 × 15 × 10.5 mm/)
    assert.equal(draft.settings.scale, 100)
    if (provider === 'codex') {
      assert.match(draft.reply, /请复核实际尺寸。\n设备离线，开打时间待机主确认。$/)
      assert.doesNotMatch(draft.reply, /前方工作量|无法确认实际进度/)
    }
    assert.equal(draft.model.id, 'm3')
    assert.equal(draft.modelOperation, 'edit')
  }
  assert.equal(rendered.length, 2)
})

test('Optional Codex channel pin rejects stale CLI and API selections before sending', async (t) => {
  const cli = mockCli({ PRINTROOM_OPENAI_API_KEY: 'test-only' })
  let apiCalls = 0
  const { post } = await setup(t, {
    ...cli,
    agentFetch: async (_, options) => {
      apiCalls++
      const props = JSON.parse(options.body).text.format.schema.properties
      const text = JSON.stringify({
        ...Object.fromEntries(Object.keys(props).map((k) => [k, null])),
        reply: '建议先试印。',
        kind: 'none',
        materialIds: [],
      })
      return {
        ok: true,
        json: async () => ({ output: [{ type: 'message', content: [{ type: 'output_text', text }] }] }),
      }
    },
  })
  const send = (codexMode) => post('请推荐耗材', { provider: 'codex', codexMode })
  const staleApi = await send('api')
  assert.equal(staleApi.statusCode, 409)
  assert.match(staleApi.body, /重新选择/)
  assert.equal(cli.calls.length, 0)
  assert.equal((await send('cli')).json().codexMode, 'cli')
  assert.equal((await send()).json().codexMode, 'cli')
  cli.actor.role = 'member'
  assert.equal((await send('cli')).statusCode, 409)
  assert.equal(apiCalls, 0)
  assert.equal((await send('api')).json().codexMode, 'api')
  assert.equal((await send()).json().codexMode, 'api')
  assert.equal(apiCalls, 2)
  assert.equal(cli.calls.length, 2)
})

const streamHeaders = { accept: 'application/x-ndjson' }
const cliAsk = { message: '建议一款耗材', provider: 'codex', codexMode: 'cli' }
const streamAsk = (app, payload, headers = {}) =>
  app.inject({ method: 'POST', url: '/api/chat', headers: { ...streamHeaders, ...headers }, payload })
const frames = (response) => response.body.trimEnd().split('\n').map(JSON.parse)

test('Opt-in chat preserves JSON preflight and emits only real stages and the validated JSON result', async (t) => {
  const cli = mockCli()
  const { app, post } = await setup(t, cli)
  for (const [payload, headers, status] of [
    [cliAsk, { anonymous: 'yes' }, 401],
    [{ ...cliAsk, codexMode: 'api' }, {}, 409],
    [{ ...cliAsk, message: '' }, {}, 400],
    [{ ...cliAsk, modelId: 'other' }, {}, 404],
    [{ ...cliAsk, message: '查询打印成本' }, {}, 200],
    [{ ...cliAsk, message: '排队多久？' }, {}, 200],
  ]) {
    const response = await streamAsk(app, payload, headers)
    assert.equal(response.statusCode, status)
    assert.match(response.headers['content-type'], /^application\/json/)
  }
  assert.equal(cli.calls.length, 0)
  const render = cli.agentCli.codexExec
  cli.agentCli.codexExec = async (...args) => ({ ...(await render(...args)), kind: 'edit', scale: 1.5 })
  const payload = { ...cliAsk, message: '把这个模型缩放到 150%', modelId: 'm1' }
  const result = (await post(payload.message, payload)).json()
  const response = await streamAsk(app, payload)
  assert.match(response.headers['content-type'], /^application\/x-ndjson/)
  assert.match(response.headers['cache-control'], /no-store/)
  assert.doesNotMatch(response.body, /private-|PRINTROOM_/)
  assert.deepEqual(frames(response), [
    ...['planning', 'validating', 'modeling', 'saving'].map((stage) => ({ type: 'stage', stage })),
    { type: 'result', result },
  ])
  assert.equal(cli.calls.length, 2)
})

test('Stream errors are terminal and never contain raw diagnostics or invalid model output', async (t) => {
  const cli = mockCli()
  const { app, ctx } = await setup(t, cli)
  cli.agentCli.codexExec = async () => ({ reply: 'private-unvalidated' })
  const invalid = await streamAsk(app, cliAsk)
  assert.deepEqual(
    frames(invalid).map((frame) => frame.stage || frame.type),
    ['planning', 'validating', 'error'],
  )
  assert.equal(frames(invalid).at(-1).status, 503)
  assert.doesNotMatch(invalid.body, /private-/)
  cli.agentCli.codexExec = async () => {
    throw Object.assign(Error('private-log'), { code: 'AUTH' })
  }
  const failure = await streamAsk(app, cliAsk)
  assert.match(frames(failure).at(-1).error, /登录/)
  assert.doesNotMatch(failure.body, /private-/)
  ctx.transform = async () => {
    throw Object.assign(Error('private-path'), { statusCode: 422 })
  }
  const geometry = await streamAsk(app, { message: '生成 90x45x30 的收纳盒，壁厚2' })
  assert.deepEqual(
    frames(geometry).map((frame) => frame.stage || frame.type),
    ['modeling', 'error'],
  )
  assert.equal(frames(geometry).at(-1).status, 422)
  assert.doesNotMatch(geometry.body, /private-/)
})

test('Modeling guidance survives streaming and raw 504 errors stay private', async (t) => {
  const { app, ctx } = await setup(t, mockCli())
  const message = '生成 90x45x30 的收纳盒，壁厚2'
  for (const [error, status, publicText] of [
    [new ModelingError(504, '建模超时，请稍后重试。'), 504, '建模超时，请稍后重试。'],
    [new ModelingError(429, '建模工作台正忙。'), 429, '建模工作台正忙。'],
    [Object.assign(Error('private-path'), { statusCode: 504 }), 504, '服务暂不可用，请稍后重试'],
  ]) {
    ctx.transform = async () => {
      throw error
    }
    const response = await streamAsk(app, { message })
    assert.deepEqual(frames(response), [
      { type: 'stage', stage: 'modeling' },
      { type: 'error', status, error: publicText },
    ])
  }
  ctx.transform = () => transform(null, { kind: 'box', width: 900 })
  const response = await streamAsk(app, { message })
  assert.match(frames(response).at(-1).error, /宽度范围/)
})

async function readFirstStageAndCancel(app, payload, stage) {
  const origin = await app.listen({ port: 0, host: '127.0.0.1' })
  // Abort the HTTP request itself, just like Chat's stop button. Cancelling
  // only a piped TextDecoderStream leaves the socket open in some Node 22 builds.
  const control = new AbortController()
  const response = await fetch(origin + '/api/chat', {
    method: 'POST',
    headers: { ...streamHeaders, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.any([control.signal, AbortSignal.timeout(3000)]),
  })
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  let text = ''
  while (!text.includes('\n')) {
    const { value, done } = await reader.read()
    assert.equal(done, false)
    text += value
  }
  assert.deepEqual(JSON.parse(text), { type: 'stage', stage })
  control.abort()
  await reader.cancel().catch((error) => assert.equal(error.name, 'AbortError'))
}

for (const mode of ['cli', 'api']) {
  test(
    'Chat disconnect cancels ' + mode + ' before completion and releases the user slot',
    { timeout: 6000 },
    async (t) => {
      const cli = mockCli({ PRINTROOM_OPENAI_API_KEY: 'test-only' })
      if (mode === 'api') cli.actor.role = 'member'
      const cancelled = Promise.withResolvers()
      let calls = 0
      function wait(signal) {
        calls++
        return new Promise((_, reject) => {
          signal.addEventListener(
            'abort',
            () => {
              reject(signal.reason)
              cancelled.resolve()
            },
            { once: true },
          )
        })
      }
      cli.agentCli.codexExec = (_, __, ___, signal) => wait(signal)
      const { app, post } = await setup(t, { ...cli, agentFetch: (_, options) => wait(options.signal) })
      await readFirstStageAndCancel(app, { ...cliAsk, codexMode: mode }, 'planning')
      await cancelled.promise
      await new Promise((resolve) => setImmediate(resolve))
      assert.equal((await post('推荐耗材')).statusCode, 200)
      assert.equal(calls, 1)
    },
  )
}

test('Disconnect during geometry prevents a subsequent draft save', { timeout: 6000 }, async (t) => {
  const { app, ctx, post } = await setup(t)
  const closed = Promise.withResolvers()
  const finish = Promise.withResolvers()
  let saves = 0
  app.server.once('request', (_, res) => res.once('close', closed.resolve))
  ctx.transform = async () => finish.promise
  ctx.saveModel = async () => {
    saves++
  }
  await readFirstStageAndCancel(app, { message: '生成 90x45x30 的收纳盒，壁厚2' }, 'modeling')
  await closed.promise
  finish.resolve({ filename: 'test.stl', buffer: Buffer.alloc(1) })
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(saves, 0)
  assert.equal((await post('推荐耗材')).statusCode, 200)
})

test('model edits distinguish mesh time from box time without burying the action under a catalogue', async (t) => {
  const { post, ctx } = await setup(t)
  const model = ctx.model({ id: 5 }, 'm1')
  model.geometry = { volumeMm3: 1610, surfaceMm2: 922, projectedZMm2: 460 }
  const opts = { modelId: model.id }
  const edit = (await post('不要黑色，换成白色 P L A Basic，打两份，填充百分之二十。', opts)).json()
  assert.match(edit.reply, /2 份按几何粗估/)
  assert.doesNotMatch(edit.reply, /相关材料参考|优先核对已登记/)
  assert.match(edit.reply, /PLA Basic 白.*待验收/)
  assert.deepEqual(edit.settings.materialIds, ['w'])
  assert.match((await post('介绍一下 PLA Basic 的用途和风险', opts)).json().reply, /相关材料参考/)
})

test('Deferring a print while checking filament, nozzles or cost is not a queue inquiry', async (t) => {
  const cli = mockCli()
  const { post, rendered } = await setup(t, cli)
  for (const [question, answer] of [
    ['先查一下库存，白色 PLA Basic 单卷够三百五十克吗？', /350 g/],
    ['TPU75A 黑色，喷口是 2.85 毫米。', /2\.85/],
    ['这单成本多少？', /打印统计/],
    ['列出库存颜色。', /PLA Basic/],
  ]) {
    for (const queue of [false, true]) {
      const message = question + '先别排队。' + (queue ? '现在队列里要等多久？' : '')
      const result = (await post(message, { provider: 'codex' })).json()
      assert.equal(result.provider, 'local', message)
      assert.equal(result.model, undefined, message)
      assert.match(result.reply, answer, message + '\n' + result.reply)
      if (queue) assert.equal(result.reply.match(/前方工作量/g)?.length, 1, message + '\n' + result.reply)
      else assert.doesNotMatch(result.reply, /前方工作量|队列有|你的队列位置/, message + '\n' + result.reply)
    }
  }
  assert.equal(rendered.length, 0)
  assert.equal(cli.calls.length, 0)
})

test('preview RGB is local to a single generated file, never a spool selection or a carried setting', async (t) => {
  const { ctx, post } = await setup(t)
  const stock = ctx.assets()
  ctx.assets = () => stock
  const white = stock.materials[0]
  white.hex = '#F5F5F2'
  const palette = { ...white, id: 'p', material: 'PLA Palette', hex: '#f5f5f2' }
  stock.materials.push(palette)
  const create = async (color) => {
    const response = await post('生成 82×56×28 的收纳盒，壁厚2，' + color)
    assert.equal(response.statusCode, 200)
    const result = response.json()
    assert.equal(result.modelOperation, 'box', result.reply)
    return result
  }
  const generated = await create('用白色')
  assert.equal(generated.previewHex, '#f5f5f2')
  assert.match(generated.reply, /多个系列/)
  assert.equal(generated.settings.materialIds, undefined)
  assert.equal(generated.settings.previewHex, undefined)
  assert.equal(generated.model.previewHex, undefined)
  const edit = await post('缩放到80%', { modelId: 'm1', settings: generated.settings })
  assert.equal(edit.json().modelOperation, 'edit')
  assert.equal(edit.json().previewHex, undefined)
  for (const color of ['不要白色', '用白色和紫色', '用紫色', '白色对比不同材料', '只看已验收的白色']) {
    assert.equal((await create(color)).previewHex, undefined, color)
  }
  const specified = await create('用白色 PLA Basic')
  assert.equal(specified.previewHex, undefined)
  assert.deepEqual(specified.settings.materialIds, ['w'])
  palette.hex = '#f4f4f4'
  assert.equal((await create('白色')).previewHex, undefined)
  palette.hex = white.hex = '#fff'
  assert.equal((await create('白色')).previewHex, undefined)
  palette.hex = white.hex = '#f5f5f2'
  assert.equal((await post('白色有哪些材料')).json().previewHex, undefined)
  assert.equal((await create('不用蓝色，改用白色')).previewHex, '#f5f5f2')
})

test('single color follow-ups keep model settings and select only an unambiguous material', async (t) => {
  const { ctx, post, rendered } = await setup(t)
  const stock = ctx.assets()
  const white = stock.materials[0]
  stock.materials.push(
    { ...white, color: '蓝', id: 'blue' },
    { ...white, material: 'PLA Palette', id: 'palette' },
  )
  ctx.assets = () => stock
  ctx.model({ id: 5 }, 'm1').dimensions = [41, 28, 14]
  const base = {
    nozzle: 0.4,
    layerHeight: 0.16,
    infill: 20,
    walls: 4,
    copies: 2,
    scale: 100,
    supports: false,
  }
  async function ask(message, settings = base) {
    const res = await post(message, { modelId: 'm1', settings })
    assert.equal(res.statusCode, 200, res.body)
    const result = res.json()
    assert.match(result.reply, /未加入队列/)
    assert.doesNotMatch(result.reply, /层高|料位|喷嘴|粗估|分钟|道墙/)
    assert.ok(result.reply.length < 110, result.reply)
    assert.equal(result.previewHex, undefined)
    return result
  }
  const first = await ask('这版选 PLA Basic 白色，保持原尺寸和模型，先别排队。')
  assert.deepEqual(first.settings, { ...base, materialIds: ['w'] })
  assert.match(first.reply, /PLA Basic 白.*待验收/)
  const next = await ask('改成蓝色，先别排队。', first.settings)
  assert.deepEqual(next.settings, { ...base, materialIds: ['blue'] })
  assert.match(next.reply, /沿用.*PLA Basic 蓝.*待验收/)
  const missing = await ask('改成紫色，先别排队。', next.settings)
  assert.match(missing.reply, /未自动替换/)
  assert.deepEqual(missing.settings, { ...base, materialIds: [] })
  const ambiguous = await ask('改成白色。', missing.settings)
  assert.match(ambiguous.reply, /指定系列/)
  const source = ctx.model({ id: 5 }, 'm1')
  const request = conversationInput({
    messages: [
      {
        role: 'assistant',
        content: ambiguous.reply,
        provider: 'local',
        sourceModel: source,
        settings: ambiguous.settings,
      },
    ],
    context: { model: source, settings: next.settings },
    source,
    channel: 'local',
    materials: stock.materials,
  })
  assert.deepEqual(request.settings, { ...base, materialIds: [] })
  assert.equal(
    (await post('改成白色', { modelId: 'm1', settings: { ...base, previewHex: '#123456' } })).statusCode,
    400,
  )
  assert.deepEqual(rendered, [])
})

test('color follow-ups with extra requests still answer queue and slicing questions', async (t) => {
  const { post } = await setup(t)
  const multi = (await post('换成白色，打两份，填充百分之二十。', { modelId: 'm1' })).json()
  assert.equal(multi.settings.copies, 2)
  assert.equal(multi.settings.infill, 20)
  assert.match(multi.reply, /粗估/)
  const queue = (await post('改成白色，当前排队多久？', { modelId: 'm1' })).json()
  assert.match(queue.reply, /45 分钟/)
  assert.deepEqual(queue.settings.materialIds, ['w'])
  const palette = (await post('改成青色。', { modelId: 'm1' })).json()
  assert.match(palette.reply, /叠色预设/)
})

test('spoken color follow-ups clear an unavailable choice across a form handoff and the next turn', async (t) => {
  const { post, ctx, rendered } = await setup(t)
  const source = ctx.model({ id: 5 }, 'm1')
  const { materials } = ctx.assets()
  const prior = {
    materialIds: ['w'],
    layerHeight: 0.12,
    nozzle: 0.4,
    walls: 3,
    copies: 2,
    infill: 30,
    scale: 90,
    supports: false,
  }
  const context = { model: source, settings: prior }
  const before = {
    role: 'assistant',
    provider: 'local',
    content: '选白色',
    sourceModel: source,
    settings: prior,
  }
  const cleared = { ...prior, materialIds: [] }
  for (const message of [
    '只改成 PLA Basic 紫色',
    '改成紫色吧，先别排队。',
    '请帮我把颜色换成紫色就好。',
    '仅换成紫色，模型不变。',
    '就换成紫色吧。',
    '请把颜色改成紫色，其他不变。',
    '改成紫色呀。',
  ]) {
    const answer = (await post(message, { modelId: source.id, settings: prior })).json()
    assert.match(answer.reply, /未自动替换/, message)
    const original = { ...before, content: answer.reply, settings: answer.settings }
    const input = conversationInput({
      messages: [before, original],
      context,
      source,
      channel: 'local',
      materials,
    })
    assert.deepEqual(input.settings, cleared, message)
    const entry = { ...original, settings: { ...original.settings } }
    // A draft card cannot display a checkbox for an empty list.
    delete entry.settings.materialIds
    const form = submissionDraft({ context, entry, original, materials })
    assert.deepEqual(form.settings.materialIds ?? [], [], message)
    assert.equal(form.settings.scale, prior.scale)
    assert.equal(form.settings.layerHeight, prior.layerHeight)
    assert.match(answer.reply, /未加入队列/, message)
  }
  assert.deepEqual(rendered, [])
})

test('spoken color follow-ups distinguish asking from selecting', async (t) => {
  const { post, ctx } = await setup(t)
  const stock = ctx.assets()
  stock.materials.push({ ...stock.materials[0], color: '蓝', id: 'blue' })
  ctx.assets = () => stock
  const opts = { modelId: 'm1', settings: { materialIds: ['w'], copies: 2 } }
  for (const message of [
    '改成蓝色可以吗？',
    '能不能改成蓝色',
    '只改成蓝色？',
    '蓝色有货吗？',
    '改成紫色怎么样？',
    '有没有蓝色？',
    '能不能换成蓝色呀',
    '改成蓝色，可以吗？',
    '换成蓝色行吗',
    '我想问一下，白色还有吗？',
    '换成 TPU 黑色可以吗？',
  ]) {
    const answer = (await post(message, opts)).json()
    assert.match(answer.reply, /蓝|紫|白|黑/, message)
    assert.equal(answer.settings, undefined, message)
    assert.doesNotMatch(answer.reply, /草稿已选|草稿改为|暂未选料/, message)
  }
})

test('spoken color follow-ups keep material advice for explicitly named families', async (t) => {
  const { post, ctx } = await setup(t)
  const stock = ctx.assets()
  stock.materials.push({ ...stock.materials[0], color: '蓝', id: 'blue' })
  ctx.assets = () => stock
  const opts = { modelId: 'm1', settings: { materialIds: ['w'], copies: 2 } }
  const time = (await post('请问蓝色打多久？', opts)).json()
  assert.match(time.reply, /粗估/)
  const missing = (await post('只换成 PETG 紫色，先别排队。', opts)).json()
  assert.deepEqual(missing.settings?.materialIds, [])
  assert.equal(missing.settings.copies, 2)
  assert.match(missing.reply, /未自动替换/)
  const chosen = (await post('只改成 PLA Basic 蓝色', opts)).json()
  assert.deepEqual(chosen.settings.materialIds, ['blue'])
  assert.equal(chosen.settings.copies, 2)
  assert.doesNotMatch(chosen.reply, /层高|粗估/)
})
