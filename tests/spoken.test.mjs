import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import Fastify from 'fastify'
import register from '../server/agent.mjs'
import { readSpoken } from '../server/spoken.mjs'
import { workshopRoute } from '../src/workshop/search.mjs'
import { makerModels } from '../src/workshop/makerworld.mjs'
import { localModels } from '../src/workshop/catalog.mjs'

// Exercise the real request, inventory, parameter and draft paths without a physical printer.
async function session(t) {
  const app = Fastify()
  const db = new DatabaseSync(':memory:')
  const models = []
  const prompts = []
  t.after(async () => {
    await app.close()
    db.close()
  })
  app.addHook('preHandler', async (req) => {
    req.user = { id: 3, role: 'member' }
  })
  const materials = ['白色', '灰色', '红色', '黑色'].map((color) => ({
    id: color,
    color,
    material: 'PLA Basic',
    grams: 500,
    diameter: 1.75,
    available: true,
    verified: true,
  }))
  await register(app, {
    db,
    config: {
      agentEnv: { PRINTROOM_OPENAI_API_KEY: 'test-only' },
      async agentFetch(_, options) {
        const body = JSON.parse(options.body)
        prompts.push(JSON.parse(body.input))
        const properties = body.text.format.schema.properties
        const text = JSON.stringify({
          ...Object.fromEntries(Object.keys(properties).map((key) => [key, null])),
          kind: 'box',
          reply: '红色',
          materialIds: ['红色'],
        })
        return {
          ok: true,
          json: async () => ({ output: [{ type: 'message', content: [{ type: 'output_text', text }] }] }),
        }
      },
    },
    assets: () => ({ connected: true, materials, tools: [] }),
    jobs: () => ({ jobs: [], waitMin: 0 }),
    printer: () => ({ connected: false }),
    async transform(_, spec) {
      models.push(spec)
      return { filename: 'box.stl', buffer: Buffer.alloc(1) }
    },
    async saveModel() {
      const { width, depth, height } = models.at(-1)
      return { id: 'draft', format: 'stl', dimensions: [width, depth, height] }
    },
  })
  async function ask(message, extra) {
    const response = await app.inject({ method: 'POST', url: '/api/chat', payload: { message, ...extra } })
    assert.equal(response.statusCode, 200, message + ' · ' + response.body)
    return response.json()
  }
  return { ask, models, prompts }
}

test('Negative colors are not selected, inherited or allowed to displace a positive request', async (t) => {
  const { ask } = await session(t)
  const settings = { materialIds: ['红色'], layerHeight: 0.16 }
  for (const message of [
    '不要红色，换成白色PLA',
    '给我选白色的 PLA Basic，灰色不要',
    '把红色换成白色',
    '红色，不对，改成白色',
    '红色和灰色都不要，改成白色',
    '不要红色、灰色，换成白色',
    '白色不要支撑',
    '不是红色，要白色',
    '取消红色，换成白色',
    '不要“红色”，要「白色」',
  ]) {
    const result = await ask(message, { settings })
    assert.deepEqual(result.settings?.materialIds, ['白色'], message)
    if (message === '不要红色，换成白色PLA') assert.match(result.reply, /已排除红色。/)
    assert.equal(result.settings.layerHeight, 0.16)
  }
  assert.deepEqual((await ask('不要红色', { settings })).settings.materialIds, [])
  assert.deepEqual((await ask('红色和白色')).settings.materialIds.sort(), ['白色', '红色'].sort())
})

test('Spoken fractions, quantities and corrections are interpreted as complete values', async (t) => {
  const { ask, models } = await session(t)
  const msg = '层高零点一六，做两份，填充百分之二十'
  const first = await ask(msg)
  assert.deepEqual(first.settings, { nozzle: 0.4, layerHeight: 0.16, infill: 20, copies: 2, walls: 3 })
  const next = await ask('打印十二份，不要支撑', { history: [{ role: 'user', content: msg }] })
  assert.deepEqual(next.settings, { ...first.settings, copies: 12, supports: false })
  assert.equal((await ask('再加一份', { settings: next.settings })).settings.copies, 13)
  for (const message of ['层高 0.2，不对，改成 0.16', '层高零点二，不对，改成零点一六']) {
    assert.equal((await ask(message)).settings.layerHeight, 0.16)
  }
  assert.equal((await ask('打印两份，不对，改成四份')).settings.copies, 4)
  assert.equal((await ask('打两件，不对，我是说四份')).settings.copies, 4)
  assert.equal((await ask('把层高从0.2改成0.16')).settings.layerHeight, 0.16)
  assert.equal((await ask('层高 零 点 一 六')).settings.layerHeight, 0.16)
  assert.equal((await ask('百分之二十五填充，四道墙')).settings.infill, 25)
  assert.equal((await ask('百分之零填充，四道墙')).settings.infill, 0)
  assert.equal(models.length, 0)
})

test('Spoken model dimensions reach the geometry service in millimetres, without altering history', async (t) => {
  const { ask, models } = await session(t)
  for (const message of [
    '做一个80乘60乘32毫米的收纳盒，壁厚2毫米',
    '做一个八十乘以六十乘三十二毫米的收纳盒，壁厚两毫米',
    '做一个长八十、宽六十、高三十二的收纳盒，壁厚两毫米',
    '做一个“八十乘六十乘三十二”毫米的收纳盒，壁厚两毫米',
    '做一个收纳盒，８０毫米乘６０毫米乘３２毫米，壁厚２毫米，打印三份',
  ]) {
    const result = await ask(message)
    assert.deepEqual(models.at(-1), { kind: 'box', width: 80, depth: 60, height: 32, wall: 2 })
    assert.equal(result.settings.copies, message.includes('三份') ? 3 : 1)
    await ask('层高零点二', { history: [{ role: 'user', content: message }] })
  }
  assert.equal(models.length, 5)
})

test('One design and its print run remain distinct across sentences', async (t) => {
  const { ask, models } = await session(t)
  const result = await ask(
    '做一个九十二乘以四十八乘二十六毫米的收纳盒，壁厚一点六毫米。不要红色，换成白色P L A。层高零点二，不对，改成零点一六，打印十二份，不要支撑，填充百分之二十',
  )
  assert.deepEqual(models, [{ kind: 'box', width: 92, depth: 48, height: 26, wall: 1.6 }])
  assert.deepEqual(result.settings, {
    layerHeight: 0.16,
    infill: 20,
    copies: 12,
    materialIds: ['白色'],
    walls: 3,
    nozzle: 0.4,
    scale: 100,
    supports: false,
  })
  assert.match(result.reply, /92 × 48 × 26 mm，12 份/)
})

test('Quoted examples and linked file names are not local modeling commands', async (t) => {
  const { ask, models } = await session(t)
  for (const message of ['举例“做一个红色的盒子”', 'https://example.org/做个80×60×32盒子.stl']) {
    const result = await ask(message)
    assert.equal(result.settings, undefined)
  }
  assert.equal(models.length, 0)
})

test('Printer and workshop names tolerate dictation; separated letters keep material exclusions', async (t) => {
  const { ask } = await session(t)
  assert.equal(readSpoken('拓猪 H 三 C 与 A M S 三 H、T P U 七十五 A').text, '拓竹 H3C 与 AMS 3H、TPU 75A')
  assert.match((await ask('介绍一下拓竹 H 三 C')).reply, /H3C.*330/)
  assert.match((await ask('我想从 MakerWord 选个模型')).reply, /创意工坊.*MakerWorld/)
  const { reply } = await ask('非 P L A 常用的材料有哪些')
  assert.match(reply, /PETG HF/)
  assert.doesNotMatch(reply, /PLA/)
  for (const message of ['TPU75A 黑色，喷口是 2.85 毫米', '用二点八五毫米的喷嘴']) {
    const answer = await ask(message)
    assert.match(answer.reply, /2\.85 mm.*耗材线径.*喷嘴.*8 号/)
    assert.equal(answer.settings, undefined)
  }
})

test('Conflicts request clarification before remote calls or geometry changes', async (t) => {
  const { ask, models, prompts } = await session(t)
  for (const message of [
    '做一个80乘60乘32毫米的收纳盒，宽90毫米',
    '做标签，40×18×2 或 50×18×2',
    '做一个宽四十毫米，高十五毫米，高二十毫米的盒子',
    '做一个直径二十毫米的圆垫，直径二十五毫米',
    '层高0.16，层高0.24',
    '做个盒子，打印二三份',
    '做个盒子，打印2.5份',
    '做个盒子，打印三到四份',
    '做个盒子，层高0.16或0.2',
    '做个盒子，打印两份或三份',
    '不要做一个80乘60乘32毫米的收纳盒',
    '做个盒子，喷口是二点八五毫米',
  ]) {
    const result = await ask(message, { provider: 'codex' })
    assert.equal(result.provider, 'local', message)
    assert.match(result.localReason, /核对/)
    assert.equal(result.settings, undefined)
    assert.equal(result.model, undefined)
  }
  assert.equal(prompts.length, 0)
  assert.equal(models.length, 0)
})

test('Unresolved dimensions or color requests ask for a single target', async (t) => {
  const { ask, models } = await session(t)
  for (const message of [
    '做个盒子，内宽五十毫米',
    '做个宽负五毫米的盒子',
    '不要白色，还是要白色',
    '打印负三份',
    '层高负零点一六',
  ]) {
    const result = await ask(message)
    assert.equal(result.settings, undefined)
    assert.match(result.localReason, /核对/)
  }
  assert.equal(models.length, 0)
})

test('Remote assistant sees literal user text, but cannot reuse an excluded color in a draft', async (t) => {
  const { ask, models, prompts } = await session(t)
  const message = '做一个盒子，不要红色，换成白色 P L A，层高零点二'
  const result = await ask(message, { provider: 'codex' })
  assert.equal(prompts[0].message, message)
  assert.match(result.reply, /颜色.*冲突/)
  assert.equal(models.length, 0)
})

test('Common Chinese words are not print counts, nozzle diameters or heights', async (t) => {
  const { ask, models } = await session(t)
  const part = await ask('打印零件用什么材料？')
  assert.equal(part.settings, undefined)
  const next = await ask('喷嘴一样，层高一样，填充改成百分之二十', {
    settings: { nozzle: 0.4, layerHeight: 0.16 },
  })
  assert.equal(next.settings.nozzle, 0.4)
  assert.equal(next.settings.layerHeight, 0.16)
  assert.equal(next.settings.infill, 20)
  assert.equal((await ask('做个厚一点的标签')).model, undefined)
  assert.equal(models.length, 0)
})

test('A tool organizer is a material question, not a request for tool inventory', async (t) => {
  const { ask } = await session(t)
  for (const [question, answer] of [
    ['我准备在书架旁收纳工具，户外件用什么材料？', /ASA/],
    ['收纳工具用什么耗材？', /PLA Basic/],
    ['工具挂架用什么料？', /PETG HF/],
  ]) {
    const { reply } = await ask(question)
    assert.match(reply, answer)
    assert.doesNotMatch(reply, /已登记工具|拆支撑/)
  }
  assert.match((await ask('现在有哪些工具？')).reply, /已登记工具/)
})

test('Spoken workshop requests offer only real catalog routes, with no generation or external query', async (t) => {
  const { ask, prompts, models } = await session(t)
  const extra = { provider: 'codex' }
  const answer = await ask('找下 MakerWord 上的手机架，内部备注 abc123def', extra)
  assert.equal(answer.provider, 'local')
  assert.doesNotMatch(answer.reply, /abc123def|https?:|[?&]q=/)
  assert.match(answer.reply, /斜倚手机架/)
  assert.match(answer.reply, /便携手机架/)
  const routes = [...answer.reply.matchAll(/\]\((#workshop\?[^)]+)\)/g)].map((m) => workshopRoute(m[1]))
  assert.deepEqual(
    routes.map((r) => r.section),
    ['local', 'maker', 'maker'],
  )
  for (const { section, id, query } of routes) {
    assert.equal(query, '')
    const models = section === 'maker' ? makerModels : localModels
    assert.ok(models.some((m) => m.id === id))
  }
  assert.match((await ask('在创意工坊找“手机支架”', extra)).reply, /斜倚手机架/)
  const global = await ask('只要 MakerWorld 国际站，帮我搜手机架', extra)
  assert.match(global.reply, /id=mw-global-/)
  assert.doesNotMatch(global.reply, /id=mw-cn-|source=local/)
  const local = await ask('只搜站内创意工坊，帮我找个理线器', extra)
  assert.match(local.reply, /四槽理线座/)
  assert.doesNotMatch(local.reply, /id=mw-/)
  await ask('找找 MakerWord 上能做标签的盒子', extra)
  const prior = await ask('我从 MakerWord 下载的零件，层高零点一六，填充百分之二十')
  assert.equal(prior.settings.layerHeight, 0.16)
  assert.equal(prior.settings.infill, 20)
  assert.doesNotMatch(prior.reply, /创意工坊/)
  const noMatch = await ask('在 MakerWorld 上找一个宇宙番茄飞船', extra)
  assert.match(noMatch.reply, /创意工坊/)
  assert.doesNotMatch(noMatch.reply, /id=/)
  assert.equal(prompts.length, 0)
  assert.equal(models.length, 0)
})

test('Weather exposure and excluded families both constrain a recommendation, including a spoken follow-up', async (t) => {
  const { ask, models } = await session(t)
  for (const message of [
    '哪些非 P L A 材料适合做室外的花盆？',
    '除了 PLA 还有什么料适合放在户外？',
    '家里有哪些材料适合长期日晒？',
    '抗紫外线的非 PLA 材料选哪一款？',
    '用什么料做露天工具挂架？',
  ]) {
    const answer = await ask(message)
    assert.match(answer.reply, /按户外耐候需求筛选（1 项）/)
    assert.match(answer.reply, /ASA（.*无匹配库存.*局部排风/)
    assert.doesNotMatch(answer.reply, /PETG|TPU|PLA|ABS|紫色|缺货|通用需求|已登记的/)
    assert.equal(answer.settings, undefined)
  }
  for (const message of [
    '不用 ASA，户外花盆用什么材料？',
    '只用 PLA 做室外花盆可以吗？',
    '不使用 A S A，有什么非 PLA 材料适合露天？',
  ]) {
    const answer = await ask(message)
    assert.match(answer.reply, /没有明确标注户外耐候/)
    assert.doesNotMatch(answer.reply, /ASA（|PLA Basic（|已登记的|匹配到|登记配色/)
    assert.equal(answer.settings, undefined)
  }
  const excluded = await ask('不要 PLA，也不要 ASA，改成白色，放在户外用。')
  assert.doesNotMatch(excluded.reply, /匹配到|ASA（/)
  assert.equal(excluded.settings?.materialIds, undefined)
  assert.equal(models.length, 0)
})

test('Names of objects are not colors, even when a word starts with a color name', async (t) => {
  const { ask } = await session(t)
  for (const message of [
    '蓝牙音箱支架用什么料？',
    '打印金属质感的外壳用什么材料？',
    '空白标签用什么料？',
    '红外遥控器收纳盒应该用什么材料？',
  ]) {
    const answer = await ask(message)
    assert.doesNotMatch(answer.reply, /指定材料|缺货|匹配到/)
    assert.equal(answer.settings?.materialIds, undefined)
  }
  assert.deepEqual((await ask('把蓝牙音箱支架换成白色')).settings.materialIds, ['白色'])
  const mono = await ask('除了 P L A，做脚垫用哪种材料？')
  assert.match(mono.reply, /TPU 95A（/)
  assert.doesNotMatch(mono.reply, /PETG|ABS|ASA/)
})
