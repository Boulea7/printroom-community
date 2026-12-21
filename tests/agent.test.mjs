import { test } from 'node:test'
import assert from 'node:assert/strict'
import Fastify from 'fastify'
import { DatabaseSync } from 'node:sqlite'
import register from '../server/agent.mjs'

async function setup(t, config = {}) {
  const app = Fastify()
  const db = new DatabaseSync(':memory:')
  const rendered = []
  const model = { id: 'm1', format: 'obj', dimensions: [23, 10, 7], name: 'private-file.obj', triangles: 42 }
  const ctx = {
    db,
    config: {
      agentEnv: {},
      agentFetch() {
        throw Error('Network disabled')
      },
      ...config,
    },
    printer: () => ({ connected: false, state: 'offline', serial: 'private-serial' }),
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
        { own: false, title: 'private-title', owner: 'private-user', status: 'awaiting_clear', position: 1 },
        { own: true, position: null, status: 'held' },
        { own: true, title: 'private-title', position: 2, waitMin: 5, status: 'queued' },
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
    saveModel: async (user, name, buffer) => ({ id: 'm2', format: 'stl', name, size: buffer.length }),
  }
  app.addHook('preHandler', async (req) => {
    if (!req.headers.anonymous) req.user = { id: 5, role: 'member', email: 'private-email' }
  })
  await register(app, ctx)
  t.after(async () => {
    await app.close()
    db.close()
  })
  return {
    ctx,
    rendered,
    app,
    post: (message, opts = {}) =>
      app.inject({ url: '/api/chat', method: 'POST', payload: { message, ...opts } }),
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
  assert.deepEqual(rendered[1].spec, { kind: 'box', width: 90, depth: 45, height: 30, wall: 2 })
  await post('做个直径24毫米，厚3毫米的脚垫')
  assert.deepEqual(rendered[2].spec, { kind: 'pad', diameter: 24, height: 3 })
  assert.equal((await post('缩放到80%')).statusCode, 400)
  assert.equal((await post('旋转20度', { modelId: 'other' })).statusCode, 404)
  const edit = await post('缩放到 80%，绕 Z 轴旋转 90 度，减面到 5000 面', { modelId: 'm1' })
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
  const { post, rendered } = await setup(t, {
    agentEnv: { PRINTROOM_OPENAI_API_KEY: 'test-only', PRINTROOM_ANTHROPIC_API_KEY: 'test-only' },
    agentFetch: async (url, options) => {
      const body = JSON.parse(options.body)
      requests.push(body)
      const props = (body.text || body.output_config).format.schema.properties
      const result = Object.fromEntries(Object.keys(props).map((k) => [k, null]))
      Object.assign(result, {
        reply: '无需等待，可以立即开打。建议试印。',
        materialIds: ['w'],
        layerHeight: 0.2,
        kind: 'pad',
      })
      const text = JSON.stringify(result)
      return {
        ok: true,
        json: async () =>
          body.text
            ? { output: [{ type: 'message', content: [{ type: 'output_text', text }] }] }
            : { content: [{ type: 'text', text }] },
      }
    },
  })
  for (const provider of ['codex', 'claude']) {
    const reply = await post('打印建议', {
      modelId: 'm1',
      provider,
      history: [{ role: 'user', content: '请核对机时费率和账单' }],
    })
    assert.equal(reply.statusCode, 200)
    assert.deepEqual(reply.json().settings, { materialIds: ['w'], layerHeight: 0.2 })
    assert.match(reply.json().reply, /开打时间待机主确认/)
    assert.doesNotMatch(reply.json().reply, /立即开打/)
  }
  assert.equal(rendered.length, 0)
  assert.equal(requests.length, 2)
  assert.equal(requests[0].store, false)
  assert.deepEqual(requests[0].tools, [])
  assert.ok(!requests[1].tools)
  assert.doesNotMatch(JSON.stringify(requests), /private-|m1|test-only|机时费率和账单/)
})

test('Unconfigured and malformed input fail closed; budget limits calls', async (t) => {
  const { post } = await setup(t, { agentEnv: { PRINTROOM_OPENAI_API_KEY: 'test-only' } })
  assert.equal((await post('请给建议', { provider: 'codex' })).statusCode, 503)
  assert.equal((await post('test', { history: [{ role: 'system', content: 'test' }] })).statusCode, 400)
  assert.equal((await post('a'.repeat(2001))).statusCode, 400)
  for (let i = 0; i < 11; i++) assert.equal((await post('工具')).statusCode, 200)
  assert.equal((await post('工具')).statusCode, 429)
})

import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import models from '../server/models.mjs'
import { transform } from '../server/blender.mjs'

const blender =
  spawnSync(process.env.PRINTROOM_BLENDER || 'blender', ['-b', '--version'], { timeout: 10000 }).status === 0
test('Chat → actual Blender draft → model library → second draft', { skip: !blender }, async (t) => {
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
    const response = await app.inject({ url: '/api/chat', method: 'POST', payload })
    assert.equal(response.statusCode, 200, response.body)
    return response.json().model
  }
  const draft = await post({ message: '做一个 40×18×2 mm 的蓝色标签，孔径 4 mm' })
  assert.deepEqual(draft.dimensions, [40, 18, 2])
  const edit = await post({ message: '缩放到 50%，绕 Z 轴旋转 90 度', modelId: draft.id })
  assert.deepEqual(edit.dimensions.map(Math.round), [9, 20, 1])
  assert.notEqual(edit.id, draft.id)
  assert.equal((await app.inject('/api/models')).json().models.length, 2)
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
    { ...inventory.materials[0], id: 'cyan', material: 'PLA Palette', color: '青' },
    { ...inventory.materials[0], id: 'magenta', material: 'PLA Palette', color: '品红' },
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
  const env = { PRINTROOM_CODEX_BIN: process.execPath, PRINTROOM_CODEX_HOME: home }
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
