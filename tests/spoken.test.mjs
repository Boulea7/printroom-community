import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import Fastify from 'fastify'
import register from '../server/agent.mjs'
import { boxAxisChoices, conversationInput } from '../src/chat/draft.mjs'
import { attachmentQuestion, readSpoken, rollQuestion } from '../server/spoken.mjs'
import { workshopRoute } from '../src/workshop/search.mjs'
import { makerModels } from '../src/workshop/makerworld.mjs'
import { localModels } from '../src/workshop/catalog.mjs'
import { h3c, presets } from '../src/catalog.mjs'

// Exercise the real request, inventory, parameter and draft paths without a physical printer.
async function session(t, extraStock = [], proposed = {}, file = {}) {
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
  materials.push(...extraStock)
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
          ...proposed,
        })
        return {
          ok: true,
          json: async () => ({ output: [{ type: 'message', content: [{ type: 'output_text', text }] }] }),
        }
      },
    },
    assets: () => ({ connected: true, materials, tools: [] }),
    model(owner, id) {
      assert.deepEqual(owner, { id: 3, role: 'member' })
      assert.equal(id, 'draft')
      return { id, format: 'stl', dimensions: [80, 60, 40], ...file }
    },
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

test('收纳盒的单个无方向毫米数先追问，不让任何助手猜测或用默认尺寸出图', async (t) => {
  const { ask, models, prompts } = await session(t)
  for (const provider of ['local', 'codex']) {
    for (const [message, value] of [
      ['请给我一个白色 PLA 的 80 毫米收纳盒方案，保持原尺寸，先别排队。', '80'],
      ['做个九十毫米收纳盒，保持原尺寸', '90'],
      ['生成 90.5 mm 的开口收纳盒', '90.5'],
      ['做个盒子，尺寸九十毫米，壁厚两毫米', '90'],
      ['做一个90毫米的白色收纳盒，先别排队', '90'],
      ['做个盒子，尺寸改成九十毫米，先别排队', '90'],
    ]) {
      const result = await ask(message, { provider })
      assert.equal(result.provider, 'local')
      assert.ok(result.reply.includes(value + ' mm'), message + result.reply)
      assert.equal(result.boxAxisMm, Number(value))
      assert.match(result.reply, /宽、深还是高/)
      assert.doesNotMatch(result.reply, /各料位|整机|当前队列/)
      assert.equal(result.model, undefined)
      assert.equal(result.settings, undefined)
    }
  }
  assert.deepEqual(models, [])
  assert.deepEqual(prompts, [])
})

test('点选方向只改一个位置，保留语音原文、材料与暂缓要求', async (t) => {
  const { ask, models } = await session(t)
  const content = '做个九十毫米的白色收纳盒，壁厚两毫米，先别排队'
  const result = await ask(content)
  const original = { role: 'user', provider: 'local', content }
  const choices = boxAxisChoices(original, result.boxAxisMm)
  assert.equal(choices.length, 3)
  for (const [i, axis] of ['width', 'depth', 'height'].entries()) {
    const message = choices[i].message
    assert.equal(message, content.replace('九十', '宽深高'[i] + '九十'))
    const next = await ask(message)
    assert.deepEqual(models.at(-1), { kind: 'box', [axis]: 90, wall: 2 })
    assert.deepEqual(next.settings.materialIds, ['白色'])
  }
  assert.equal(original.content, content)
  assert.deepEqual(boxAxisChoices({ ...original, provider: 'codex' }, 90), [])
  assert.deepEqual(boxAxisChoices({ ...original, content: content + '，另一个也是90mm' }, 90), [])
  assert.deepEqual(boxAxisChoices(original, 80), [])
  assert.equal(
    boxAxisChoices({ ...original, content: '做个９０．５ mm 盒子' }, 90.5)[1].message,
    '做个深９０．５ mm 盒子',
  )
})

test('连续后置方向和紧邻的改口按轴处理，保留前置写法和工艺参数', async (t) => {
  const { ask, models } = await session(t)
  for (const message of [
    '做个九十毫米宽、五十毫米深、三十毫米高的收纳盒，先别排队',
    '做个九十毫米宽五十毫米深三十毫米高的盒子',
    '做个收纳盒，宽90毫米深50毫米高30毫米',
    '做个盒子，90mm 宽，50mm 深，30mm 高',
  ]) {
    const result = await ask(message)
    assert.equal(result.modelOperation, 'box', message + result.reply)
    assert.deepEqual(models.at(-1), { kind: 'box', width: 90, depth: 50, height: 30 }, message)
  }
  await ask('做一个90毫米宽的收纳盒，不对，改成95毫米宽，先别排队')
  assert.deepEqual(models.at(-1), { kind: 'box', width: 95 })
  await ask('做个盒子，九十毫米宽，先别排队')
  assert.deepEqual(models.at(-1), { kind: 'box', width: 90 })
  assert.equal(models.length, 6)
})

test('口述尺寸区分方向、工艺参数、原尺寸和实际设备提问', async (t) => {
  const { ask, models } = await session(t)
  for (const message of ['做个宽九十毫米的收纳盒', '做一个九十毫米宽的盒子', '做个盒子，宽改成九十毫米']) {
    await ask(message)
    assert.deepEqual(models.at(-1), { kind: 'box', width: 90 })
  }
  await ask('做个壁厚两毫米的收纳盒，喷嘴 0.4 毫米，层高 0.2 毫米')
  assert.deepEqual(models.at(-1), { kind: 'box', wall: 2 })
  await ask('做个90×56×32mm的盒子')
  assert.deepEqual(models.at(-1), { kind: 'box', width: 90, depth: 56, height: 32 })
  assert.equal(models.length, 5)
  const draft = await ask('白色 PLA，保持原尺寸，只给切片参数，先别排队。', { modelId: 'draft' })
  assert.doesNotMatch(draft.reply, /各料位|整机/)
  assert.deepEqual(draft.settings.materialIds, ['白色'])
  const machine = await ask('打印机的最大尺寸和料位？')
  assert.match(machine.reply, /1–7 号 1\.75 mm、8 号 2\.85 mm、9 号 1\.75 mm/)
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

const spool = (grade, diameter) => ({
  id: 'tpu' + grade,
  material: 'TPU ' + grade + 'A',
  diameter,
  color: '黑色',
  grams: 700,
  available: true,
  verified: true,
})
const soft = [spool(75, 2.85), spool(95, 1.75)]

test('Hardness, colour and diameter must all match the same spool', async (t) => {
  const { ask } = await session(t, soft)
  for (const [message, id] of [
    ['T P U 七 五 A 的版本，黑色', 'tpu75'],
    ['T P U 7 5 A 的版本，黑色', 'tpu75'],
    ['T P U 9 5 A 黑色', 'tpu95'],
    ['黑色TPU，线径是二点八五毫米', 'tpu75'],
    ['黑色，一点七五毫米的TPU', 'tpu95'],
    ['用黑色 TPU九五 A，料径 1.75，喷嘴 0.4', 'tpu95'],
    ['黑色TPU，线径 2.85，不对，改成 1.75', 'tpu95'],
    ['TPU 95A 黑色，不对，改成 75A', 'tpu75'],
    ['TPU 95A，不对，TPU 七五 A 黑色', 'tpu75'],
    ['TPU 75A 黑色，改为 95A', 'tpu95'],
  ]) {
    const result = await ask(message)
    assert.deepEqual(result.settings?.materialIds, [id], message)
    if (id === 'tpu95') assert.doesNotMatch(result.reply, /8 号直入|2\.85 mm TPU 75A/, message)
  }
  const black = await ask('用黑色 TPU')
  assert.equal(black.settings?.materialIds, undefined)
  assert.match(black.reply, /多个系列/)
  const advice = await ask('TPU 75A 与 95A 的区别？')
  assert.match(advice.reply, /TPU 75A/)
  assert.match(advice.reply, /TPU 95A/)
  assert.equal(advice.settings?.materialIds, undefined)
})

test('No downgrade to the only available black TPU, or carry from an incompatible draft', async (t) => {
  const { ask } = await session(t, [soft[1]])
  const settings = { materialIds: ['tpu95'], layerHeight: 0.2 }
  for (const message of [
    'T P U 七五 A 黑色',
    '黑色TPU，线径是 2.85 毫米',
    'TPU 95A 黑色，不对，改成 75A',
    '黑色 TPU 90A',
    '线径换成 2.85，层高 0.16',
    '黑色，TPU 75A 的 2.85 mm 版本',
  ]) {
    const result = await ask(message, { settings })
    assert.ok(!result.settings?.materialIds?.length, message)
    assert.doesNotMatch(result.reply, /匹配到 TPU 95A/)
  }
  const wall = await ask('用黑色TPU做个盒子，壁厚 2.85 毫米')
  assert.deepEqual(wall.settings.materialIds, ['tpu95'])
  assert.doesNotMatch(wall.reply, /8 号直入/)
})

test('Nozzle mix-ups and contradictory grades stop before external calls and geometry', async (t) => {
  const { ask, prompts, models } = await session(t, soft)
  for (const message of [
    'T P U 七五 A 的版本，黑色，喷口用 2.85 毫米',
    '黑色TPU 75A，喷嘴直径选两点八五毫米',
    'TPU 75A 的版本，黑色，线径是 1.75 毫米',
    '做个黑色TPU 95A的脚垫，线材直径2.85毫米',
    '用黑色 TPU，线径 1.75 或 2.85',
    '选黑色 TPU 75A 还是 95A，做个盒子',
    '做一个黑色TPU的盒子，线径1.75，料径2.85',
  ]) {
    const result = await ask(message, { provider: 'codex' })
    assert.equal(result.provider, 'local', message)
    assert.match(result.reply, /线径|硬度/)
    assert.equal(result.settings, undefined)
  }
  assert.deepEqual(prompts, [])
  assert.deepEqual(models, [])
})

test('Remote proposals must respect a requested TPU grade, diameter and family', async (t) => {
  const { ask, models, prompts } = await session(t, soft, { materialIds: ['tpu95'] })
  for (const message of [
    '用黑色TPU七五A做个盒子',
    '做个黑色TPU盒子，线径 2.85',
    '用黑色 PLA Basic 做个盒子',
  ]) {
    const result = await ask(message, { provider: 'codex' })
    assert.equal(result.settings, undefined, message)
    assert.match(result.reply, /材料|线径|硬度/)
  }
  assert.equal(prompts.length, 3)
  assert.equal(models.length, 0)
})

test('A provider cannot apply the first value of a corrected setting or dimension', async (t) => {
  const { ask, models } = await session(t, [], {
    materialIds: [],
    height: 30,
    width: 80,
    depth: 60,
    layerHeight: 0.2,
    copies: 2,
    supports: true,
  })
  for (const message of [
    '做个盒子，层高零点二，不对，改成零点一六',
    '做个盒子，宽八十，深六十，高三十，不对，改成四十毫米',
    '做个盒子，打印两份，不对，改成四份',
    '做个盒子，不要支撑',
  ]) {
    const result = await ask(message, { provider: 'codex' })
    assert.equal(result.settings, undefined, message)
    assert.match(result.reply, /参数|尺寸/)
  }
  assert.equal(models.length, 0)
})

test('Only an adjacent, compatible correction replaces a numeric setting', async (t) => {
  const { ask, models } = await session(t)
  await ask('做个盒子，宽八十，深六十，高三十。不对，改成四十毫米')
  assert.deepEqual(models.at(-1), { kind: 'box', width: 80, depth: 60, height: 40 })
  await ask('做一个八十成六十成三十毫米的盒子，壁厚不要两毫米，要三毫米')
  assert.deepEqual(models.at(-1), { kind: 'box', width: 80, depth: 60, height: 30, wall: 3 })
  for (const message of [
    '层高零点二。不对，改成零点一六',
    '层高零点二，不对，我说的是零点一六',
    '层高不要0.2，用0.16',
    '层高不要零点二，用零点一六',
    '层高改为零点二，口误，层高零点一六',
    '层高零点二！口误，零点一二；说错了，是零点一六',
  ])
    assert.equal((await ask(message)).settings?.layerHeight, 0.16, message)
  const result = await ask('层高零点二，填充百分之二十，不对，改成百分之十，不对，改成百分之三十，打印两件')
  assert.equal(result.settings.layerHeight, 0.2)
  assert.equal(result.settings.infill, 30)
  assert.equal(result.settings.copies, 2)
})

test('Explicit print counts survive design nouns and omitted or changed counters', async (t) => {
  const { ask } = await session(t)
  for (const message of [
    '做一个80乘60乘32毫米的盒子，打印三个',
    '做一个盒子，打三个',
    '打印两份，不对，改成三',
    '打印两个。不对，三个',
    '打印两件，不对，四份，不对，我是说三个',
    '打三件',
    '打印三份不要支撑',
    '不要打印两份，改成三份',
  ])
    assert.equal((await ask(message)).settings?.copies, 3, message)
  assert.equal((await ask('打印十二个')).settings?.copies, 12)
})

test('A single design keeps the print run and one-copy changes stay relative', async (t) => {
  const { ask } = await session(t)
  const settings = { copies: 5 }
  assert.equal((await ask('做一个盒子', { settings })).settings?.copies, 5)
  assert.equal((await ask('少打一份', { settings })).settings?.copies, 4)
  assert.equal((await ask('再加1份', { settings })).settings?.copies, 6)
  assert.equal((await ask('再加一个', { settings })).settings?.copies, 6)
  assert.equal((await ask('减少一件', { settings })).settings?.copies, 4)
})

test('Ordinary nouns and questions do not set copies', async (t) => {
  const { ask } = await session(t)
  for (const message of ['一个盒子用什么材料？', '打印零件用什么料？', '能打印几个？', '打印三个可以吗？'])
    assert.equal((await ask(message)).settings, undefined, message)
})

test('Negated or unresolved quantities stop before changing settings or generating geometry', async (t) => {
  const { ask, models, prompts } = await session(t)
  for (const message of [
    '不要打印三份',
    '不要再加一份',
    '别打两件',
    '做个盒子，别打两个',
    '做个盒子，打两分',
    '打印三到四个',
    '打印两个或三个',
    '打印二三个',
    '打印负三个',
    '打印两份，不对，改成负三',
    '打印两份，不对，改成三毫米',
    '打印两份，不对，改成三点五',
  ]) {
    const result = await ask(message, { provider: 'codex' })
    assert.match(result.localReason || '', /核对/, message)
    assert.equal(result.settings, undefined, message)
  }
  assert.equal(prompts.length, 0)
  assert.equal(models.length, 0)
})

test('A repair must match the intended unit and have an unambiguous target', async (t) => {
  const { ask, models, prompts } = await session(t)
  for (const message of [
    '做个八乘六乘三厘米的盒子',
    '层高零点二，不对，改成负零点一六',
    '层高零点二，不对，改成三份',
    '层高0.2，不对，改成0.16厘米',
    '做个盒子，宽八十，不对，改成五厘米',
    '做个八十乘六十乘三十的盒子，不对，最后是四十毫米',
  ]) {
    const result = await ask(message, { provider: 'codex' })
    assert.match(result.localReason || '', /核对/, message)
    assert.equal(result.settings, undefined, message)
  }
  assert.equal(prompts.length, 0)
  assert.equal(models.length, 0)
})

test('Spoken color corrections exclude superseded choices and keep the final colors', async (t) => {
  const { ask } = await session(t)
  for (const message of [
    '红色，不对，是白色',
    '红色改为白色',
    '不要用那个红色，换成白色',
    '不要再用红色，换成白色',
    '用红色，不要了，换白色',
    '红色。说错了！我是说白色',
    '红色，不对，灰色，口误，应该是白色',
    '红色和灰色改为白色',
  ]) {
    const result = await ask(message, { settings: { materialIds: ['红色'] } })
    assert.deepEqual(result.settings?.materialIds, ['白色'], message)
    assert.ok(readSpoken(message).exclude.includes('红'), message)
  }
  const pair = await ask('分别用红色和白色')
  assert.deepEqual(pair.settings.materialIds.sort(), ['红色', '白色'].sort())
  const multiple = await ask('不要用那个红色，要白色和灰色')
  assert.deepEqual(multiple.settings.materialIds.sort(), ['白色', '灰色'].sort())
  assert.equal((await ask('不要再用红色，还是要红色')).settings, undefined)
})

test('A corrected color stays excluded from online drafts without rewriting provider input', async (t) => {
  const { ask, prompts, models } = await session(t)
  const message = '做一个盒子，红色，不对，是白色'
  const result = await ask(message, { provider: 'codex' })
  assert.equal(prompts[0].message, message)
  assert.match(result.reply, /颜色.*冲突/)
  assert.equal(models.length, 0)
})

test('Support commands distinguish negation, corrections and nearby colors', async (t) => {
  const { ask } = await session(t)
  for (const message of ['不要用支撑', '支撑不要', '别加支撑', '不要再加支撑', '支撑 不用 了']) {
    const result = await ask(message, { settings: { supports: true } })
    assert.equal(result.settings?.supports, false, message)
  }
  for (const message of ['白色不要支撑', '不要支撑，改用白色']) {
    const result = await ask(message)
    assert.equal(result.settings?.supports, false, message)
    assert.deepEqual(result.settings?.materialIds, ['白色'], message)
  }
  assert.equal((await ask('不要支撑，不对，开启支撑')).settings?.supports, true)
  assert.equal((await ask('开启支撑，又不要支撑')).settings, undefined)
  assert.equal((await ask('支撑打开')).settings?.supports, true)
})

test('Support nouns and questions do not enable or disable supports', async (t) => {
  const { ask } = await session(t)
  for (const message of [
    '不要红色支撑',
    '支撑不要红色',
    '用支撑材料',
    '不要用支撑耗材',
    '打印手机支撑架',
    '这个模型需要支撑吗',
    '要不要加支撑',
    '是不是要支撑',
    '可以不用支撑吗',
  ]) {
    const result = await ask(message)
    assert.equal(result.settings?.supports, undefined, message)
    assert.equal(result.settings?.materialIds, undefined, message)
  }
})

test('Pauses, alternative colors and support history keep their original scope', async (t) => {
  const { ask } = await session(t)
  for (const message of ['支撑，不要了', '要支撑。说错了，不要', '别再开支撑']) {
    assert.equal((await ask(message)).settings?.supports, false, message)
  }
  for (const message of ['支撑要不要红色', '用红色还是白色？']) {
    assert.deepEqual(readSpoken(message).exclude, [], message)
    assert.equal((await ask(message)).settings, undefined, message)
  }
  const history = [
    { role: 'user', content: '支撑不要' },
    { role: 'user', content: '支撑材料有哪些' },
  ]
  assert.equal((await ask('用白色', { history })).settings.supports, false)
  assert.deepEqual((await ask('不要改成红色，用白色')).settings.materialIds, ['白色'])
  assert.deepEqual(readSpoken('红色，不对，灰色，再改成白色').exclude, ['红', '灰'])
})

test('A rejected TPU grade never negates its replacement or falls back to black PLA', async (t) => {
  const { ask } = await session(t, soft)
  for (const [message, target] of [
    ['不要 TPU 95A，换成 TPU 75A 黑色', 'tpu75'],
    ['不要 TPU 九五 A，换黑色的 TPU 七五 A', 'tpu75'],
    ['黑色TPU七五A，改为九五A', 'tpu95'],
    ['别用 T P U 七 五 A 黑色，用九十五A', 'tpu95'],
    ['不用TPU75A，改用95A黑色', 'tpu95'],
    ['TPU 95A 黑色，换成 TPU 75A 白色', null],
  ]) {
    const result = await ask(message)
    assert.deepEqual(result.settings?.materialIds, target ? [target] : undefined, message)
  }
  for (const message of ['不要 TPU 95A 黑色', '不要用 TPU 七五 A，改成七五 A 黑色', '黑色 TPU 九十 A']) {
    const result = await ask(message)
    assert.equal(result.settings?.materialIds, undefined, message)
  }
})

test('Online proposals check the exact color and series but allow ordinary design choices', async (t) => {
  const { ask, models } = await session(t, [], {
    width: 80,
    height: 30,
    depth: 60,
    materialIds: ['白色'],
    layerHeight: 0.16,
    copies: 3,
    supports: false,
    reply: '已按指定尺寸做盒子。',
  })
  const params = { provider: 'codex' }
  for (const message of [
    '用 PLA Basic 黑色做盒子',
    '用 PLA Matte 白色做盒子',
    '用 PLA 白色做盒子，开启支撑',
  ]) {
    const result = await ask(message, params)
    assert.equal(result.settings, undefined, message)
    assert.match(result.reply, /未生成草稿/)
  }
  assert.equal(models.length, 0)
  const accepted = await ask(
    '做一个精细的八十乘六十乘三十毫米的盒子，白色 PLA Basic，打三个，支撑不要',
    params,
  )
  assert.deepEqual(accepted.settings?.materialIds, ['白色'])
  assert.equal(accepted.settings.copies, 3)
  assert.equal(accepted.settings.supports, false)
  assert.equal(models.length, 1)
})

test('An explicit nozzle and infill survive 用 and corrections, including online validation', async (t) => {
  const { ask, models } = await session(t, [], { materialIds: [], infill: 15 })
  const message = '做个盒子，喷嘴用零点四，不对，改成零点六，填充用百分之三十'
  const local = await ask(message)
  assert.equal(local.settings.nozzle, 0.6)
  assert.equal(local.settings.infill, 30)
  const online = await ask(message, { provider: 'codex' })
  assert.equal(online.settings, undefined)
  assert.match(online.reply, /参数/)
  assert.equal(models.length, 1)
})

test('Correcting the series and its color drops the entire earlier material', async (t) => {
  const matte = { ...soft[0], id: 'matte', color: '白色', material: 'PLA Matte', diameter: 1.75 }
  const white = { ...soft[1], id: 'white95', color: '白色' }
  const { ask } = await session(t, [...soft, white, matte])
  for (const [message, id] of [
    ['做个盒子，用 PLA Basic 红色，不对，换成 PLA Matte 白色', 'matte'],
    ['做个盒子，黑色TPU75A，换成白色TPU95A', 'white95'],
    ['做个盒子，白色TPU95A，换成TPU七五A黑色', 'tpu75'],
    ['做个盒子，红色 PLA Basic，改成白色 PLA Matte', 'matte'],
    ['做个盒子，TPU 95A 黑色，不对，改成白色 PLA Basic', '白色'],
    ['用黑色 TPU 75A，说错了，用白色 TPU 95A', 'white95'],
  ])
    assert.deepEqual((await ask(message)).settings?.materialIds, [id], message)
  const blocked = await session(t, [], { materialIds: ['白色'] })
  const request = '做个盒子，用 PLA Basic 红色，不对，换成 PLA Matte 白色'
  assert.equal((await blocked.ask(request)).settings?.materialIds, undefined)
  assert.equal((await blocked.ask(request, { provider: 'codex' })).settings, undefined)
  assert.equal(blocked.models.length, 1)
})

test('Online parameter-only cards must account for explicit fields, even false or zero', async (t) => {
  const proposal = { kind: 'none', copies: 3, materialIds: [], reply: '建议打印三份。' }
  const { ask, models } = await session(t, [], proposal)
  for (const message of [
    '三份，别加支撑，层高零点一六',
    '改成三份，喷嘴用零点六',
    '改成三份，四道墙',
    '改成三份，填充百分之零',
    '改成三份，换成白色 PLA',
  ]) {
    const reply = await ask(message, { provider: 'codex' })
    assert.equal(reply.settings, undefined, message)
    assert.match(reply.reply, /未生成草稿/, message)
  }
  Object.assign(proposal, { supports: false, layerHeight: 0.16 })
  const valid = await ask('三份，别加支撑，层高零点一六', { provider: 'codex' })
  assert.deepEqual(valid.settings, { copies: 3, supports: false, layerHeight: 0.16 })
  proposal.copies = proposal.layerHeight = proposal.supports = null
  const advice = await ask('层高零点一六有什么特点？', { provider: 'codex' })
  assert.equal(advice.settings, undefined)
  assert.equal(advice.reply.startsWith(proposal.reply), true)
  assert.deepEqual(models, [])
})

test('Only current model and assistant settings reach the follow-up; presets stay out of online prompts', async (t) => {
  const proposal = { kind: 'none', copies: 3, materialIds: [], reply: '建议打印三份。' }
  const { ask, prompts } = await session(t, [], proposal)
  const source = { id: 'draft' }
  const settings = { materialIds: ['灰色', '白色'], copies: 2, layerHeight: 0.16, notes: 'not-for-remote' }
  const messages = [
    { role: 'assistant', provider: 'codex', model: source, settings, content: '已生成。' },
    {
      role: 'assistant',
      provider: 'codex',
      model: { id: 'other' },
      settings: { materialIds: ['红色'] },
      content: '另一个模型。',
    },
    {
      role: 'assistant',
      provider: 'local',
      model: source,
      settings: { materialIds: ['黑色'] },
      content: '仅在本地。',
    },
  ]
  const input = (turns) =>
    conversationInput({
      channel: 'codex',
      messages: turns,
      context: {},
      source,
      materials: ['灰色', '白色', '红色', '黑色'].map((id) => ({ id, available: true, grams: 200 })),
    })
  const extra = { provider: 'codex', modelId: source.id }
  const same = await ask('改成三份，其他不变', { ...extra, ...input(messages) })
  assert.deepEqual(same.settings, { materialIds: ['灰色', '白色'], copies: 3, layerHeight: 0.16 })
  assert.deepEqual(prompts[0].history, [{ role: 'assistant', content: '已生成。' }])
  assert.doesNotMatch(JSON.stringify(prompts[0]), /not-for-remote|materialIds|另一个模型|仅在本地/)
  for (const turns of [[], messages.slice(1)]) {
    const other = await ask('改成三份', { ...extra, ...input(turns) })
    assert.deepEqual(other.settings, { copies: 3 })
  }
  const kept = await ask('改成三份配色不变', { ...extra, ...input(messages) })
  assert.deepEqual(kept.settings.materialIds, ['灰色', '白色'])
  proposal.materialIds = ['黑色']
  const changed = await ask('三份，其他不变', { ...extra, ...input(messages) })
  assert.equal(changed.settings, undefined)
  assert.match(changed.reply, /配色/)
  const swapped = await ask('三份，换成黑色', { ...extra, ...input(messages) })
  assert.deepEqual(swapped.settings.materialIds, ['黑色'])
})

test('Online follow-ups drop the whole old palette on material changes, stale stock and resets', async (t) => {
  const proposal = { kind: 'none', copies: 3, materialIds: [], reply: '三份。' }
  const { ask, prompts } = await session(t, soft, proposal)
  const extra = { provider: 'codex', settings: { materialIds: ['白色'], layerHeight: 0.16 } }
  for (const message of [
    '改成三份，不要白色',
    '改成三份，换成 TPU 75A',
    '三份，换个配色',
    '三份，线径 2.85 毫米',
  ]) {
    const reply = await ask(message, extra)
    assert.deepEqual(reply.settings?.materialIds, [], message)
    assert.match(reply.warning, /重新选料/, message)
  }
  const stale = await ask('改成三份', {
    provider: 'codex',
    settings: { materialIds: ['白色', 'stale-id'] },
  })
  assert.deepEqual(stale.settings, { copies: 3, materialIds: [] })
  assert.match(stale.warning, /重新选料/)
  assert.doesNotMatch(JSON.stringify(prompts.at(-1)), /stale-id/)
  proposal.nozzle = '0.2'
  const incompatible = await ask('改成三份，喷嘴用零点二', {
    provider: 'codex',
    settings: { materialIds: ['tpu75'] },
  })
  assert.deepEqual(incompatible.settings, { copies: 3, nozzle: 0.2, materialIds: [] })
  assert.match(incompatible.warning, /重新选料/)
  proposal.nozzle = null
  const reset = await ask('重置参数，改成三份', extra)
  assert.equal(reset.settings.layerHeight, undefined)
  assert.ok(!reset.settings.materialIds?.length)
  proposal.kind = 'box'
  const fresh = await ask('做一个新盒子，三份', extra)
  assert.equal(fresh.modelOperation, 'box')
  assert.ok(!fresh.settings.materialIds?.length)
})

test('Material exclusion lists apply to inventory, references and previous choices', async (t) => {
  const petg = { ...soft[1], id: 'petg', material: 'PETG HF' }
  const matte = { ...soft[1], id: 'matte', color: '蓝色', material: 'PLA Matte' }
  const { ask } = await session(t, [...soft, petg, matte])
  const settings = { materialIds: ['petg'], layerHeight: 0.16 }
  const pick = await ask('黑色，不要 TPU、PETG', { settings })
  assert.deepEqual(pick.settings?.materialIds, ['黑色'])
  assert.doesNotMatch(pick.reply, /TPU|PETG/)
  const cleared = await ask('不要 TPU、PETG', { settings })
  assert.deepEqual(cleared.settings, { materialIds: [], layerHeight: 0.16 })
  const stock = await ask('除了 PLA Basic 还有哪些在库材料', { settings })
  assert.equal(stock.settings, undefined)
  assert.match(stock.reply, /PLA Matte/)
  assert.match(stock.reply, /PETG HF/)
  assert.doesNotMatch(stock.reply, /PLA Basic/)
  const guide = await ask('除了 PLA Basic、PETG 还有哪些材料参考')
  assert.doesNotMatch(guide.reply, /PLA Basic（|PETG HF（/)
  assert.match(guide.reply, /TPU 95A（/)
  const replacement = await ask('不要 TPU 95A，换成 TPU 75A 黑色', { settings })
  assert.deepEqual(replacement.settings?.materialIds, ['tpu75'])
  assert.equal(replacement.settings.layerHeight, 0.16)
})

test('Online drafts reject each excluded family and allow a sibling series', async (t) => {
  const petg = { ...soft[1], id: 'petg', material: 'PETG HF' }
  const matte = { ...soft[1], id: 'matte', material: 'PLA Matte' }
  const proposed = { kind: 'none', materialIds: ['petg'] }
  const { ask } = await session(t, [...soft, petg, matte], proposed)
  const params = { provider: 'codex', settings: { materialIds: ['petg'] } }
  for (const id of ['petg', 'tpu95']) {
    proposed.materialIds = [id]
    const blocked = await ask('黑色，不要 TPU、PETG', params)
    assert.equal(blocked.settings, undefined)
    assert.match(blocked.reply, /未生成草稿/)
  }
  proposed.materialIds = ['黑色']
  const blockedSeries = await ask('黑色，除了 PLA Basic、TPU 和 PETG 以外', params)
  assert.equal(blockedSeries.settings, undefined)
  proposed.materialIds = []
  const cleared = await ask('不要 TPU、PETG', params)
  assert.deepEqual(cleared.settings?.materialIds, [])
  proposed.materialIds = ['matte']
  const allowed = await ask('黑色，除了 PLA Basic、TPU 和 PETG 以外', params)
  assert.deepEqual(allowed.settings?.materialIds, ['matte'])
})

// A roll question must not be answered with a multi-roll total or change a draft.
const singleRoll = {
  id: 'orange',
  material: 'PLA Basic',
  color: '橙',
  diameter: 1.75,
  available: true,
  verified: true,
  verifiedG: 380,
  verifiedRolls: 2,
  maxVerifiedRollG: 200,
  pendingG: 0,
  grams: 380,
}

test('单卷核对按每种材料分别处理，不合计多卷、不改参数、不发给外部助手', async (t) => {
  const { ask, models, prompts } = await session(t, [singleRoll])
  for (const message of [
    '橙色一卷够三百五十克吗？',
    '橙色单卷至少 0.35 kg',
    '橙色单卷要 200g，不对，是 350 克',
  ]) {
    const answer = await ask(message, {
      provider: 'codex',
      modelId: 'draft',
      settings: { materialIds: ['白色'], copies: 2 },
    })
    assert.equal(answer.provider, 'local')
    assert.match(answer.reply, /单卷.*350 g/)
    assert.match(answer.reply, /PLA Basic 橙/)
    assert.match(answer.reply, /200 g.*差 150 g/)
    assert.match(answer.reply, /多卷合计/)
    assert.doesNotMatch(answer.reply, /白色|建议从|喷嘴|生成草稿/)
    assert.equal(answer.settings, undefined)
    assert.equal(answer.model, undefined)
  }
  assert.deepEqual(models, [])
  assert.deepEqual(prompts, [])
})

test('单卷比较保留小数精度，不把未验收卷、未知单卷和其他颜色当作可用', async (t) => {
  const { ask } = await session(t, [
    { ...singleRoll, grams: 1380, pendingG: 1000, verified: false },
    { ...singleRoll, id: 'green', color: '绿', maxVerifiedRollG: null },
    {
      ...singleRoll,
      id: 'purple',
      color: '紫',
      verifiedG: 0,
      verifiedRolls: 0,
      maxVerifiedRollG: 0,
      grams: 1000,
      pendingG: 1000,
      verified: false,
    },
    { ...singleRoll, id: 'brown', color: '棕', available: false },
  ])
  assert.match((await ask('橙色单卷够 0.2 公斤吗')).reply, /单卷.*200 g.*够/)
  assert.match((await ask('橙色单卷够 200.01克吗')).reply, /差 0.01 g/)
  assert.match((await ask('橙色库存够半公斤吗？')).reply, /500 g.*[\s\S]*待验收/)
  assert.match((await ask('紫色单卷够 350 克吗')).reply, /待验收/)
  assert.match((await ask('绿色单卷够 350 克吗')).reply, /缺少单卷余量/)
  assert.match((await ask('绿色单卷最多还剩多少克')).reply, /单卷余量待核/)
  assert.match((await ask('棕色单卷够 70g 吗')).reply, /暂无匹配/)
  assert.match((await ask('橙色单卷够一千克吗')).reply, /1000 g/)
  assert.match((await ask('橙色库存里单卷够 1,000 g 吗')).reply, /1000 g/)
})

test('黑色单卷与半透黑分开显示，排除 TPU、PETG，不能用其他颜色直接替换', async (t) => {
  const { ask } = await session(t, [
    {
      ...singleRoll,
      id: 'semi',
      color: '半透黑',
      material: 'PLA Palette',
      verifiedRolls: 1,
      verifiedG: 700,
      grams: 700,
    },
    { ...singleRoll, id: 'tpu', color: '黑', material: 'TPU 75A', diameter: 2.85 },
    { ...singleRoll, id: 'petg', color: '黑', material: 'PETG HF' },
  ])
  const probe = await ask('黑色，不要 TPU、PETG，库存里有哪些料？单卷够 350 克吗？')
  assert.match(probe.reply, /PLA Basic 黑色/)
  assert.match(probe.reply, /半透黑.*单独/)
  assert.doesNotMatch(probe.reply, /TPU|PETG|白色|喷嘴/)
  assert.ok(!probe.settings)
  const strict = await ask('纯黑色单卷够 350 克吗？')
  assert.doesNotMatch(strict.reply, /半透黑/)
  const selected = await ask('调色盘半透黑单卷至少350克')
  assert.match(selected.reply, /半透黑.*700 g/)
  assert.doesNotMatch(selected.reply, /PLA Basic/)
})

test('单卷重量不明确时先确认，多种用量、负数和更正不生成新草稿', async (t) => {
  const { ask, prompts, models } = await session(t, [singleRoll])
  for (const text of [
    '一卷够 20 到 50 克吗',
    '单卷够 200 克还是 350 克',
    '单卷 -200g 够吗',
    '单卷够 0 克吗',
    '单卷够三百五克吗',
    '单卷够10.125g吗',
    '这一卷够吗？',
    '单卷要 300 克，不对，400 毫米',
  ]) {
    const answer = await ask(text, { provider: 'codex' })
    assert.equal(answer.provider, 'local', text)
    assert.match(answer.reply, /请.*(?:克|重量|用量)/, text)
    assert.ok(!answer.settings)
  }
  assert.deepEqual(prompts, [])
  assert.deepEqual(models, [])
})

test('单卷余量和单盘排版、剩余时间分开，只有明确的库存问题才按克数查', () => {
  for (const request of [
    '这一盘切片需要多少时间',
    '单盘至少4份',
    '一盘能打多少件？',
    '一卷多少钱？',
    '这一盘还要多久',
    '至少打印 4 件，颜色选库存里的灰色',
    '生成一个收纳盒，单个盒子约 350g',
  ])
    assert.equal(rollQuestion(request), undefined, request)
  for (const [question, grams] of [
    ['灰色单卷 350 克', 350],
    ['1卷够三百五十克吗', 350],
    ['单盘有 0.35 kg 吗', 350],
    ['白色单卷够三百五十克，不对，改成四百克吗', 400],
    ['一卷够 0.00001 kg 吗', 0.01],
    ['单轴够半公斤吗', 500],
    ['灰色单卷至少二百点零一克', 200.01],
    ['这一卷够1千克吗', 1000],
  ]) {
    assert.equal(rollQuestion(readSpoken(question).text).grams, grams, question)
  }
})

test('只核对所选卷，不丢排期，不读取不存在的旧选择', async (t) => {
  const { ask, prompts } = await session(t, [singleRoll])
  const exact = await ask('橙色单卷够「200 克」吗')
  assert.match(exact.reply, /重量刚好，没有余量/)
  assert.match((await ask('单卷够9 8 4 克吗')).reply, /请给出/)
  const attached = await ask('这卷 350 克够吗？还要排队多久？', {
    provider: 'codex',
    settings: { materialIds: ['orange'] },
  })
  assert.match(attached.reply, /排队|队列|开打|工作量/)
  assert.match(attached.reply, /PLA Basic 橙.*200 g.*150 g/)
  assert.doesNotMatch(attached.reply, /白色/)
  const stale = await ask('选中的这一卷够 300g 吗？', { settings: { materialIds: ['gone'] } })
  assert.match(stale.reply, /颜色或系列/)
  assert.ok(!stale.settings)
  assert.deepEqual(prompts, [])
})

test('Settings only keeps explicit print choices when modeling is declined', async (t) => {
  const { ask, models } = await session(t)
  const initial = await ask(
    '做一只桌面手机支架，选白色 PLA Basic，先做 2 个，喷嘴零点四，层高零点二，填充百分之二十五。只要参数建议，不用创建模型。',
  )
  assert.deepEqual(initial.settings, {
    materialIds: ['白色'],
    nozzle: 0.4,
    copies: 2,
    layerHeight: 0.2,
    infill: 25,
    walls: 3,
  })
  assert.match(initial.reply, /2 份/)
  assert.doesNotMatch(initial.reply, /各料位|相关材料参考|优先核对已登记/)
  assert.match((await ask('喷嘴零点四，PLA Basic，只要参数建议，也说明车内受热风险。')).reply, /受热|暴晒/)
  assert.match((await ask('喷嘴零点四，只给切片参数，另外确认料位线径。')).reply, /各料位线径/)
  for (const message of [
    '做个 80×60×32 收纳盒，只要打印参数，层高零点一六。',
    '做一个 80×60×32 的盒子，先别建模，只给切片建议，层高零点一六。',
    '做个 80×60×32 的盒子，层高零点一六，仅给参数，不要生成文件。',
    '做个 80×60×32 的盒子，层高零点一六，只需要给出打印参数，不要创建或修改模型。',
    '做个 80×60×32 的盒子，层高零点一六，先别建模，帮我推荐一下打印参数。',
    '做个 80×60×32 的盒子，只说下切片参数，层高零点一六，不用生成 STL。',
    '做个 80×60×32 的盒子，层高零点一六，参数就好，不要生成也不要修改模型。',
    '做个 80×60×32 的盒子，无需创建模型，只看切片参数，层高零点一六。',
    '把选中模型旋转三十度，只要参数建议，不要修改原模型。层高零点一六。',
  ]) {
    const result = await ask(message, { modelId: 'draft', settings: initial.settings })
    assert.equal(result.model, undefined, message)
    assert.deepEqual(result.settings, { ...initial.settings, layerHeight: 0.16 }, message)
    assert.doesNotMatch(result.reply, /已生成|已保存/)
  }
  assert.deepEqual(models, [])
})

test('Settings only cannot create a file even if a provider proposes geometry or sees prior edits', async (t) => {
  const proposal = {
    reply: '已创建收纳盒。',
    width: 80,
    depth: 60,
    height: 32,
    materialIds: ['白色'],
    nozzle: '0.4',
    layerHeight: 0.2,
    infill: 25,
    copies: 2,
  }
  const { ask, models, prompts } = await session(t, [], proposal)
  const extra = { provider: 'codex', history: [{ role: 'user', content: '创建一个收纳盒' }] }
  for (const message of [
    '做一只桌面手机支架，选白色 PLA Basic，先做 2 个，喷嘴零点四，层高零点二，填充百分之二十五。只要参数建议，不用创建模型。',
    '做个 80×60×32 的收纳盒，先做两个，白色 PLA Basic。只要参数建议。',
  ]) {
    const result = await ask(message, extra)
    assert.equal(result.provider, 'codex')
    assert.equal(prompts.at(-1).message, message)
    assert.equal(prompts.at(-1).settingsOnly, true)
    assert.equal(result.settings?.copies, 2)
    assert.deepEqual(result.settings.materialIds, ['白色'])
    assert.equal(result.model, undefined)
    assert.doesNotMatch(result.reply, /已创建/)
  }
  Object.assign(proposal, { kind: 'edit', rotateX: 30, reply: '已旋转模型。' })
  const edit = await ask('旋转三十度，仅需打印设置，模型不用动。', { ...extra, modelId: 'draft' })
  assert.doesNotMatch(edit.reply, /已旋转/)
  assert.equal(edit.settings?.infill, 25)
  assert.equal(edit.model, undefined)
  Object.assign(proposal, { kind: 'none', copies: 3, reply: '建议改成三份。' })
  const crossed = await ask('做两份，只要参数建议，不用创建模型。', extra)
  assert.match(crossed.reply, /参数.*不符/)
  assert.equal(crossed.settings, undefined)
  assert.deepEqual(models, [])
})

test('Settings only does not authorize an ambiguous copy count or override a cancellation', async (t) => {
  const { ask, models, prompts } = await session(t)
  for (const message of [
    '不用创建模型。',
    '不要做一个 80×60×32 的收纳盒，先说参数。',
    '停止建模，只要打印参数。',
    '不用创建模型，只给参数建议，算了。',
    '不用创建模型，别给我参数建议。',
    '取消创建模型，只给参数。',
    '不要创建模型，不要只给参数建议。',
    '不要生成三个盒子，只给切片参数。',
    '不要打三份，只想要打印参数，不用创建模型。',
    '做两到三份，只要参数，不用建模。',
    '只给参数建议，层高零点二还是零点一六，不要创建模型。',
    '不用创建模型。我举例说“只要参数建议”。',
  ]) {
    const result = await ask(message, { provider: 'codex' })
    assert.match(result.localReason ?? '', /核对/, message)
    assert.equal(result.settings, undefined, message)
    assert.equal(result.model, undefined, message)
  }
  assert.deepEqual(prompts, [])
  assert.deepEqual(models, [])
})

test('An explicit offline instruction keeps this message and its history out of an online request', async (t) => {
  const { ask, models, prompts } = await session(t, [], { kind: 'none', materialIds: [] })
  const messages = [
    '不要联网，层高零点二，只给参数建议。',
    '别发给外部模型，只要切片参数，不用创建模型。',
    '仅使用本地规则，给我参数建议。',
    '不要联网，只给切片参数。用白色 PLA Basic，喷嘴零点四，打两份，不对，是三份，层高零点一六，填充百分之二十五。先别建模。',
  ]
  for (const message of messages) {
    const result = await ask(message, { provider: 'codex', codexMode: 'cli' })
    assert.equal(result.provider, 'local')
    assert.match(result.localReason ?? '', /本地规则/)
    assert.match(result.localReason, /下一条/)
    if (message.includes('打两份')) {
      assert.doesNotMatch(result.reply, /各料位|相关材料参考/)
      assert.equal(result.settings.copies, 3)
      assert.equal(result.settings.layerHeight, 0.16)
    }
    assert.ok(result.settings)
  }
  assert.deepEqual(prompts, [])
  const next = await ask('推荐一种适合摆件的材料。', {
    provider: 'codex',
    history: messages.map((content) => ({ role: 'user', content })),
  })
  assert.equal(next.provider, 'codex')
  assert.deepEqual(prompts[0].history, [])
  assert.deepEqual(models, [])
})

test('A set of settings does not count as a printed copy or authorize modeling', async (t) => {
  const { ask, models } = await session(t)
  const settings = { copies: 4, infill: 25, layerHeight: 0.16 }
  for (const phrase of [
    '只给我一组打印参数',
    '只要那一份打印参数',
    '只想看看切片参数',
    '只给我一份切片参数建议',
    '只 需要 给 我 一 份 切片 参数',
    '只想让你给我一套打印参数',
    '只给我参数，不用创建模型了',
    '只要参数建议，不需要建模了',
    '只给我打印参数，请不要创建任何模型',
    '只给我一个切片设置，先别建模',
    '只推荐一份打印参数，不用建模',
  ]) {
    const result = await ask('先做个 80×60×32 盒子，' + phrase, { settings })
    assert.equal(result.model, undefined, phrase)
    assert.equal(result.settings?.copies, 4, phrase)
    assert.equal(result.settings?.layerHeight, 0.16, phrase)
  }
  const actual = await ask('打印一份，只给我一组打印参数。', { settings })
  assert.equal(actual.settings.copies, 1)
  assert.deepEqual(models, [])
})

test('Retracting the request for settings must not resume a preceding modeling request', async (t) => {
  const { ask, models, prompts } = await session(t)
  for (const ending of ['参数也不要了', '切片参数不用了', '参数建议也取消吧', '参数建议也不要了，停止建模']) {
    const result = await ask('做个 80×60×32 盒子，只要参数建议，' + ending, { provider: 'codex' })
    assert.equal(result.provider, 'local', ending)
    assert.equal(result.model, undefined, ending)
    assert.equal(result.settings, undefined, ending)
    assert.match(result.reply, /未生成|不会生成|已取消/, ending)
  }
  assert.deepEqual(models, [])
  assert.deepEqual(prompts, [])
})

test('Offline instructions tolerate dictation spaces, a named provider and a direct object', async (t) => {
  const { ask, prompts } = await session(t, [], { kind: 'none', materialIds: [] })
  const variants = [
    '请不要发给 Codex',
    '不要把这条发给外部模型',
    '不要用在线助手',
    '不要把这个消息发给 Claude',
    '这次只在本地回答',
    '不要调 用 云端 模型',
    '不 要 联 网',
    '请勿将本次请求发送给第三方',
    '不用任何在线助手',
    '不要上传到云端',
  ]
  for (const phrase of variants) {
    const result = await ask(phrase + '，只给我一份切片参数建议。', { provider: 'codex' })
    assert.equal(result.provider, 'local', phrase)
    assert.ok(result.settings, phrase)
  }
  assert.deepEqual(prompts, [])
  const online = await ask('我不要重复介绍请用在线助手给出建议。', {
    provider: 'codex',
    history: [
      { role: 'user', content: '不要把这条发给外部模型' },
      { role: 'assistant', content: '上一条只在本地作答。' },
    ],
  })
  assert.equal(online.provider, 'codex')
  assert.deepEqual(prompts[0].history, [])
})

test('Full dictation corrects the whole size and leaves the separate print settings intact', async (t) => {
  const { ask, models } = await session(t)
  const message =
    '做一个桌面收纳盒，八十乘六十乘三十，不对，改成九十六乘六十四乘三十二，单位毫米，顶部敞开，壁厚两毫米。用白色 PLA Basic 打两件，喷嘴零点四，层高零点一六，填充百分之二十，三圈墙，不要支撑。'
  const result = await ask(message)
  assert.deepEqual(models, [{ kind: 'box', width: 96, depth: 64, height: 32, wall: 2 }])
  const { copies, nozzle, layerHeight, infill, walls, supports, materialIds } = result.settings
  assert.deepEqual(
    { copies, nozzle, layerHeight, infill, walls, supports, materialIds },
    {
      copies: 2,
      nozzle: 0.4,
      layerHeight: 0.16,
      infill: 20,
      walls: 3,
      supports: false,
      materialIds: ['白色'],
    },
  )
})

test('Adjacent dimensions accept an explicit replacement, including a box noun between the two sizes', async (t) => {
  const { ask, models } = await session(t)
  const cases = [
    '做个八十乘以六十乘三十毫米的盒子，不对，改成九十六乘六十四乘三十二毫米',
    '做个八十成六十成三十的收纳盒，改成九十六成六十四成三十二，分两份打印',
    '做个收纳盒，80*60*30mm，改成 96x64x32mm',
    '做个收纳盒，80毫米乘60毫米乘30毫米，口误，应该是 96毫米乘64毫米乘32毫米',
    '做一个盒子，80×60×30，尺寸不对，改成九十六乘六十四乘三十二',
    '做个盒子，八十乘六十乘三十，单位毫米，不对，应该是九十六乘六十四乘三十二',
    '做个盒子，80×60×30，改成92×63×31，说错了，是96×64×32',
    '做个盒子，80×60×30，不对，改成96×64×32，层高零点二，不对，是零点一六',
  ]
  for (const message of cases) {
    const before = models.length
    await ask(message)
    assert.equal(models.length, before + 1, message)
    assert.deepEqual(models.at(-1), { kind: 'box', width: 96, depth: 64, height: 32 }, message)
  }
  await ask('做个标签，50×20×2，不对改成60×30×2.5，孔径四毫米')
  assert.deepEqual(models.at(-1), { kind: 'tag', width: 60, depth: 30, height: 2.5, hole: 4 })
  await ask('做个脚垫 30×3，说错了，改成40×4毫米')
  assert.deepEqual(models.at(-1), { kind: 'pad', diameter: 40, height: 4 })
})

test('Explicitly correcting one named axis never changes the others', async (t) => {
  const { ask, models } = await session(t)
  for (const [utterance, dimensions] of [
    ['不对，高度改为四十毫米', [80, 60, 40]],
    ['宽改成九十，深改成六十四，高改成三十二', [90, 64, 32]],
    ['说错了，改成宽九十六毫米', [96, 60, 30]],
    ['不对，是深六十四毫米', [80, 64, 30]],
    ['不对，改成96×64×32，高改到四十', [96, 64, 40]],
  ]) {
    const [width, depth, height] = dimensions
    const before = models.length
    await ask('做个收纳盒，80×60×30毫米，' + utterance + '。壁厚两毫米。')
    assert.equal(models.length, before + 1, utterance)
    assert.deepEqual(models.at(-1), { kind: 'box', width, depth, height, wall: 2 }, utterance)
  }
})

test('Partial sizes, alternative sizes, wrong units and unclear axis corrections do not reach modeling', async (t) => {
  const cases = [
    '做个盒子，80×60×30，不对，改成90×70',
    '做个盒子，80×60×30，还是96×64×32',
    '做个盒子，80×60×30，不对，最后是四十毫米',
    '做个盒子，80×60×30，改成四十毫米',
    '做个盒子，80×60×30，不对，改成96×64×32，另做一个40×30×10',
    '做个盒子，80×60×30，不对，改成96×64×32×4',
    '做个盒子，80×60×30，改成96×64×32，单位是厘米',
    '做个盒子，80×60×30，改成96×64×32英寸',
    '做个盒子，80×60×30，宽90毫米',
    '做个盒子，80×60×30，宽改成负90毫米',
    '做个盒子，80×60×30，宽改成0毫米',
    '做个盒子，80×60×30，不对，改成96×64×0',
    '做个盒子，80×60×30，不对，改成96×64×32%，壁厚两毫米',
    '做个标签，50×20×2，改成60×30',
    '做个圆垫，30×3，改成40×4×1',
  ]
  for (let start = 0; start < cases.length; start += 8) {
    const { ask, models, prompts } = await session(t)
    for (const message of cases.slice(start, start + 8)) {
      const parsed = readSpoken(message)
      assert.ok(parsed.clarify, message)
      const answer = await ask(message, { provider: 'codex' })
      assert.equal(answer.model, undefined, message)
      assert.equal(answer.settings, undefined, message)
    }
    assert.deepEqual(models, [])
    assert.deepEqual(prompts, [])
  }
})

test('Keep the original wording for the online assistant but reject its obsolete size', async (t) => {
  const { ask, models, prompts } = await session(t, [], {
    kind: 'box',
    width: 80,
    depth: 60,
    height: 30,
    materialIds: [],
  })
  const message = '做个盒子，80×60×30，不对，改成96×64×32'
  const result = await ask(message, { provider: 'codex' })
  assert.equal(prompts[0]?.message, message)
  assert.equal(result.model, undefined)
  assert.match(result.reply, /尺寸/)
  assert.deepEqual(models, [])
})

test('Keep clearly worded chained corrections and leave the unedited dimensions alone', async (t) => {
  const { ask, models } = await session(t)
  for (const [phrase, width, depth, height] of [
    ['宽改成九十毫米，深度也改成六十四毫米', 90, 64, 30],
    ['改成96×64×32，高再改成三十五', 96, 64, 35],
    ['宽改成九十毫米，不对，是九十五毫米', 95, 60, 30],
    ['不对，尺寸改成96×64×32', 96, 64, 32],
    ['高改成四十，宽深不变', 80, 60, 40],
    ['高度不对，改成四十，宽和深不变', 80, 60, 40],
    ['改成九十六毫米乘六十四毫米乘三十二毫米，打印两件', 96, 64, 32],
    ['高改为四十，深度也改成五十', 80, 50, 40],
  ]) {
    const n = models.length
    const answer = await ask('做个盒子，80×60×30，' + phrase)
    assert.equal(models.length, n + 1, phrase)
    assert.deepEqual(models.at(-1), { kind: 'box', width, depth, height }, phrase)
    if (phrase.endsWith('打印两件')) assert.equal(answer.settings.copies, 2)
  }
})

test('Do not silently use a previous dimension when a revision is ambiguous or unsafe', () => {
  for (const phrase of [
    '宽改成九十毫米到九十五毫米',
    '宽改成九十毫米或九十五毫米',
    '宽改成九十毫米，或者九十五毫米',
    '高度改成四十，宽高不变',
    '宽改为原来的一半',
    '把宽度再加五毫米',
    '改成96×64×32，单位改成厘米',
    '改成96×64×32，单位用的是厘米',
    '改成96×64×32毫米的内尺寸',
    '厚度改成两毫米',
    '不对，改成96×64×32件',
    '不对，改成96×64×32份',
    '不对，改成96×64×32克',
    '壁厚两毫米，不对，改成96×64×32毫米',
    '改成96×64×32，宽八十',
    '高改成四十至五十毫米',
    '高改成40，深也改成负九十',
    '高度改成三十二毫米或三十四毫米',
    '宽改成负九十',
  ])
    assert.ok(readSpoken('做个盒子，80×60×30，' + phrase).clarify, phrase)
})

test('A box has one shared wall and floor gauge and a distinct outside height', async (t) => {
  const { ask, models, prompts } = await session(t)
  for (const message of [
    '做个盒子，80×60×30，壁厚三毫米，底厚两毫米',
    '做个盒子，80×60×30，不对，改成96×64×32，底板厚度两毫米',
    '做个盒子，宽八十，深六十，高三十，底厚两毫米',
    '做个盒子，80×60×30，不对，改成96×64×32的标签',
    '做个盒子，80×60×30，改成90×64×32，不是90，还是80',
    '做个盒子，80×60×30，改成90×64×32，壁厚两毫米，改成三毫米，或者四毫米',
  ]) {
    const answer = await ask(message, { provider: 'codex' })
    assert.equal(answer.model, undefined, message)
    assert.ok(readSpoken(message).clarify, message)
  }
  assert.deepEqual(prompts, [])
  assert.deepEqual(models, [])
  for (const phrase of [
    '壁厚改成三毫米',
    '壁厚两毫米，改为三毫米',
    '壁厚两毫米，不对，改为三毫米',
    '壁厚和底厚都是三毫米',
    '壁厚三毫米，底厚三毫米',
    '壁厚三毫米，底厚和壁厚相同',
  ]) {
    const before = models.length
    await ask('做个收纳盒，80×60×30，改成96×64×32，' + phrase)
    assert.equal(models.length, before + 1, phrase)
    assert.deepEqual(models.at(-1), { kind: 'box', width: 96, depth: 64, height: 32, wall: 3 }, phrase)
  }
})

test('只读尺寸与三角面数不被「不要生成」截断，也不调用在线助手或返回可采纳的修改', async (t) => {
  const { ask, prompts, models } = await session(t)
  for (const message of [
    '只请核对现在附件的长宽高，不要生成模型。',
    '只看一下当前附件的长宽高，不要建模。',
    '帮我核对附件尺寸，不要生成也不要修改模型',
    '附件有多大？',
    '不需要创建新文件，告诉我这个模型的宽深高',
    '不要联网，请检查原始文件的外尺寸。',
    '请问当前模型有多少个三角面？',
    '只想看这份附件的尺寸和面数，不用改原件。',
    '长宽高分别是多少毫米',
    '看看选中的模型尺寸',
    '帮我看下这个 STL 的长、宽、高，先别生成新的。',
    '这个模型按当前草稿缩放后有多大？',
  ]) {
    const result = await ask(message, {
      modelId: 'draft',
      provider: 'codex',
      settings: { copies: 2, scale: 125 },
    })
    assert.equal(result.provider, 'local', message)
    assert.match(result.reply, /80 × 60 × 40 mm/, message)
    assert.match(result.reply, /125%.*100 × 75 × 50 mm/, message)
    assert.match(result.reply, /三角面数暂时未知/, message)
    assert.equal(result.model, undefined, message)
    assert.equal(result.settings, undefined, message)
  }
  assert.equal(prompts.length, 0)
  assert.equal(models.length, 0)
})

test('read-only checks distinguish an unknown file, an unavailable measurement and a known mesh', async (t) => {
  const { ask, prompts } = await session(t, [], {}, { triangles: 24000, dimensions: null })
  assert.equal(attachmentQuestion('查下 3MF 的面数。'), true)
  const noFile = await ask('请核对附件尺寸，别建模。', { provider: 'codex' })
  assert.match(noFile.reply, /还没有选中模型/)
  const flat = await ask('请核对附件尺寸和三角面数。', { provider: 'codex', modelId: 'draft' })
  assert.match(flat.reply, /外尺寸暂时无法确认/)
  assert.match(flat.reply, /24,000 个三角面/)
  assert.doesNotMatch(flat.reply, / mm/)
  assert.equal(prompts.length, 0)
  const plane = await session(t, [], {}, { triangles: 2, dimensions: [72.125, 13.12, 0] })
  const result = await plane.ask('这份附件的尺寸是多少？', { modelId: 'draft' })
  assert.match(result.reply, /72\.125 × 13\.12 × 0 mm/)
  assert.match(result.reply, /2 个三角面/)
  assert.doesNotMatch(result.reply, /缩放/)
})

test('an attachment measurement cannot capture printing instructions, examples, or mixed questions', () => {
  for (const message of [
    '怎么修改附件尺寸？',
    '把这个模型的宽改成 120 毫米',
    '不要看附件尺寸，改成白色。',
    '请检查模型尺寸，给出打印建议。',
    '哪些尺寸适合我的打印机？',
    '「核对附件尺寸」是上一句话',
    '请核对料盘的尺寸',
    '把模型缩小一点，别改原件',
    '这个东西多大能打印？',
    '做个盒子，长宽高为 80 60 40',
    '看看当前模型尺寸和排队时间',
    '只给我层高，不要生成。',
    '附件大小多少 MB？',
    '取消',
    '能给我尺寸吗，孔径多少',
    '80 × 60 × 40',
    '重置参数',
    '改成这次的两倍，缩放后多大？',
    '把这个模型缩放到五十毫米，看看尺寸',
  ])
    assert.equal(attachmentQuestion(message), false, message)
})

test('Read-only TPU nozzle questions distinguish the 8th inlet from the whole H3C', async (t) => {
  const { ask, models, prompts } = await session(t, [
    { id: 'soft', color: '黑', material: 'TPU 75A', diameter: 2.85, available: true, grams: 900 },
  ])
  for (const message of [
    '还有一个 TPU75A 的版本，黑色，喷口是 2.85 毫米的，这是它自带的。',
    '黑色的 TPU 75A 能用哪些喷嘴？',
    '2.85 毫米的 TPU，喷嘴怎么选？',
    'H 三 C 八号位支持哪些喷嘴',
    'TPU 75A 用 0.6 的喷头合适吗？',
    'T P U 七十五 A 能用什么喷嘴，不要生成模型。',
    '当前用的是什么喷嘴？',
  ]) {
    const result = await ask(message, {
      provider: 'codex',
      modelId: 'draft',
      settings: { materialIds: ['soft'], nozzle: 0.4 },
    })
    assert.equal(result.provider, 'local')
    assert.match(result.reply, /2\.85 mm.*8 号.*专用热端.*0\.4 \/ 0\.6 \/ 0\.8 mm/s, message)
    assert.doesNotMatch(result.reply, /0\.2|已配置喷嘴|已装好/, message)
    assert.equal(result.settings, undefined)
    assert.equal(result.model, undefined)
  }
  for (const message of [
    'TPU 75A 能用 0.2 mm 的喷嘴吗？',
    '75A 这种线能上 0.2 吗',
    'TPU 75A 能用零点二的喷嘴吗',
  ]) {
    const result = await ask(message, { provider: 'codex' })
    assert.match(result.reply, /不支持 0\.2 mm.*8 号/s, message)
    assert.equal(result.settings, undefined)
  }
  assert.deepEqual(models, [])
  assert.deepEqual(prompts, [])
})

test('Nozzle lookup never claims to have detected hardware and respects an explicit material change', async (t) => {
  const { ask, models, prompts } = await session(t, [
    { id: 'soft', color: '黑', material: 'TPU 75A', diameter: 2.85, available: true, grams: 900 },
  ])
  const options = { provider: 'codex', settings: { materialIds: ['soft'] } }
  const pla = await ask('PLA Basic 怎么选喷嘴？', options)
  assert.match(pla.reply, /PLA Basic.*0\.2 \/ 0\.4/)
  assert.doesNotMatch(pla.reply, /8 号|专用热端/)
  const hf = await ask('TPU 95A HF 能用 0.2 喷嘴吗', options)
  assert.match(hf.reply, /不支持 0\.2 mm.*1\.75 mm/)
  assert.doesNotMatch(hf.reply, /8 号|2\.85 mm/)
  const machine = await ask('H3C 整机有哪些喷嘴？', options)
  assert.match(machine.reply, /整机.*0\.2.*8 号.*0\.4 \/ 0\.6 \/ 0\.8/)
  const real = await ask('H3C 现在装的是什么喷嘴？', { provider: 'codex' })
  assert.match(real.reply, /无法确认实际/)
  assert.doesNotMatch(real.reply, /0\.4|已配置喷嘴/)
  for (const result of [pla, hf, machine, real]) assert.equal(result.settings, undefined)
  assert.deepEqual(prompts, [])
  assert.deepEqual(models, [])
})

test('An inquiry is not inherited as a nozzle command. An actual nozzle request still works', async (t) => {
  const { ask, models } = await session(t)
  const history = [{ role: 'user', content: '喷嘴 0.6 可以用吗' }]
  const lookup = await ask(history[0].content)
  assert.equal(lookup.settings, undefined)
  const answer = await ask('只要一份参数建议，不要建模。', { history })
  assert.equal(answer.settings.nozzle, 0.4)
  const next = await ask('喷嘴改为 0.6，层高 0.24，只要参数建议。')
  assert.equal(next.settings.nozzle, 0.6)
  assert.equal(next.settings.layerHeight, 0.24)
  assert.deepEqual(models, [])
})

test('Asking for one recommendation without geometry keeps the number of printed parts', async (t) => {
  const { ask, models, prompts } = await session(t, [
    { id: 'soft', color: '黑', material: 'TPU 75A', diameter: 2.85, available: true, grams: 900 },
  ])
  for (const message of [
    '黑色 TPU 75A，做一份参数建议，不要生成模型。',
    '给一份切片参数建议，不用创建模型。',
    '不要生成模型，整理一份打印参数建议。',
  ]) {
    const r = await ask(message, { settings: { copies: 4, infill: 25 } })
    assert.equal(r.settings?.copies, 4, message)
    assert.equal(r.settings?.infill, 25)
    assert.equal(r.settings.nozzle, 0.4)
    assert.equal(r.model, undefined)
  }
  for (const message of [
    '不要给我参数建议，也不要生成模型。',
    '不需要参数建议，不要生成模型。',
    '做一份参数建议，不要生成模型。算了。',
  ]) {
    const r = await ask(message, { provider: 'codex' })
    assert.equal(r.settings, undefined, message)
    assert.equal(r.model, undefined)
  }
  assert.deepEqual(models, [])
  assert.deepEqual(prompts, [])
})

test('Read-only hotend advice respects the filament, hotend type and warning level', async (t) => {
  const { ask, models, prompts } = await session(t)
  for (const [question, yes, no] of [
    ['PLA Basic 能用 2.85 mm 专用热端吗？', /8 号直通口仅用于.*2\.85 mm/, /0\.4/],
    ['PLA Glow 能用 0.2 mm 喷嘴吗？', /不支持 0\.2 mm.*0\.4 \/ 0\.6 \/ 0\.8/, /不推荐/],
    ['PLA Galaxy 能用 0.2 mm 喷嘴吗？', /不推荐.*0\.2 mm/, /不支持/],
    ['PLA Silk+ 用什么喷嘴？', /可选 0\.2 \/ 0\.4 mm.*不推荐.*0\.6 \/ 0\.8 mm/, /不支持/],
    ['PA6-CF 的 HF 热端可以用哪些喷嘴？', /高流量.*可选 0\.6 \/ 0\.8 mm.*不推荐.*0\.4 mm/, /0\.2/],
    ['TPU 90A 用高流量热端可以吗？', /不推荐.*0\.4 \/ 0\.6 \/ 0\.8 mm/, /可选|8 号/],
    ['TPU 75A 能用普通热端吗？', /标准热端和 HF 热端都不适用.*8 号/, /1\.75/],
    ['TPU 98A 用哪种喷嘴？', /卷标/, /专用|0\.4/],
    ['PLA Palette 应该装哪个喷嘴？', /卷标/, /0\.2|0\.4/],
    ['我现在打印机上装的是 0.4 吗？', /无法确认实际/, /队列|工作量|0\.4/],
    ['TPU 75A 喷嘴怎么选，排队多久？', /队列.*8 号/s, /0\.2/],
  ]) {
    const result = await ask(question, { provider: 'codex' })
    assert.match(result.reply, yes, question)
    assert.doesNotMatch(result.reply, no, question)
    assert.equal(result.settings, undefined, question)
  }
  assert.deepEqual(models, [])
  assert.deepEqual(prompts, [])
})

test('Spoken hardware questions are scoped to a specific material, machine and available selection', async (t) => {
  const { ask, models, prompts } = await session(t)
  for (const [q, yes, no] of [
    ['PLA Basic 和 TPU 95A 能用 0.2 喷嘴吗', /逐个/, /可选 0\.2/],
    ['PLA Basic 和 75A 共用 0.2 喷嘴吗', /逐个/, /可选 0\.2/],
    ['玻纤 ABS 可以用 0.2 喷嘴吗', /完整牌号/, /可选 0\.2/],
    ['ABS‑GF 可以用 0.2 喷嘴吗', /不支持 0\.2.*#guide\?hotend=abs-gf/s, /可选 0\.2/],
    ['TPU 75A 能用 1.75 的喷嘴吗', /线径.*2\.85.*8 号/, /机型可选/],
    ['TPU75A 用哪支喷嘴', /8 号.*0\.4/, /0\.2/],
    ['TPU 75A 线径是 1.75 还是 2.85？', /线径是 2\.85 mm/, /有多个/],
    ['TPU 75A，能走 AMS 吗？', /8 号.*自动进料口不支持.*直通口可用/s, /自动进料口可用/],
  ]) {
    const result = await ask(q, { provider: 'codex' })
    assert.match(result.reply, yes, q)
    assert.doesNotMatch(result.reply, no, q)
    assert.equal(result.settings, undefined, q)
  }
  assert.deepEqual(models, [])
  assert.deepEqual(prompts, [])
})

test('Read-only lookup separates installed hardware, other machines and actual modeling instructions', async (t) => {
  const { ask, models, prompts } = await session(t)
  for (const [q, yes, no] of [
    ['TPU 95A HF 走 AMS 哪个进料口？', /自动进料不支持.*直通口可用.*2、4 号.*6 号/, /8 号/],
    ['TPU for AMS 能走 AMS 自动进料吗', /自动进料可用/, /8 号|不支持/],
    ['H3C 现在装哪支喷嘴', /无法确认实际/, /0\.4/],
    ['TPU 75A 用喷嘴零点二可以不', /不支持 0\.2 mm.*8 号/, /已配置/],
    ['TPU 75A 喷嘴用 0.4 还是 0.6？', /0\.4 \/ 0\.6 \/ 0\.8/, /多个数值/],
    ['P1S 用什么喷嘴？', /机型与当前站点不同/, /8 号|0\.4/],
    ['H2C 用什么喷嘴？', /机型与当前站点不同/, /8 号|0\.4/],
  ]) {
    const result = await ask(q, { provider: 'codex' })
    assert.match(result.reply, yes, q)
    assert.doesNotMatch(result.reply, no, q)
    assert.equal(result.settings, undefined, q)
  }
  const stale = await ask('我选的耗材可以用什么喷嘴？', {
    provider: 'codex',
    settings: { materialIds: ['红色', 'expired'] },
  })
  assert.match(stale.reply, /失效/)
  assert.equal(stale.settings, undefined)
  assert.deepEqual(models, [])
  assert.deepEqual(prompts, [])
  for (const text of [
    '用白色 PLA Basic 选一个合适的喷嘴帮我出个模型可以吗？',
    'TPU 75A 选哪个喷嘴？帮我做一个 80×60×32 的盒子。',
    'TPU 75A，喷嘴 0.4，打印两份可以吗？',
  ]) {
    assert.equal(readSpoken(text).nozzleQuestion, false, text)
  }
})

test('A named AMS 3H slot takes precedence over general feed compatibility', async (t) => {
  const { ask, models, prompts } = await session(t)
  for (const [q, yes, no] of [
    ['TPU 75A 能走 2 号直通口吗？', /2 号没有直通口.*1\.75.*8 号/, /直通口可用/],
    ['TPU 75A 走四号槽吗？', /4 号没有直通口.*专用热端/, /直通口可用/],
    ['TPU 75A 能走六号吗？', /6 号.*不能走 2\.85.*单色.*8 号/, /6 号直通口可用/],
    ['TPU 85A 2.85 可以走 2、4 号直通口吗？', /Generic TPU.*2、4 号没有直通口.*8 号/, /直通口可用/],
    ['TPU 90A 走第六个进料口行吗？', /两种线径.*6 号有直通口.*单色.*2\.85 mm 版/, /自动进料可用/],
    ['TPU 95A HF 走槽位 6 可以吗？', /6 号有直通口.*多色换头.*脱出/, /自动进料可用/],
    ['TPU 95A HF 用八号位进料行吗？', /8 号直通口仅用于.*2\.85/, /直通口可用/],
    ['调色盘能走八号直通口吗？', /PLA Palette.*1\.75.*不能走.*8 号/, /TPU|直通口可用/],
    ['TPU for AMS 能走二号槽自动进料吗？', /2 号没有直通口.*自动进料可用/, /直通口可用/],
    ['2 和 4 号、6 号还是 8 号可以直通进料？', /2、4 号没有直通口.*6 号.*单色.*8 号.*逐个/, /直通口可用/],
    ['P1S 的 2 号直通口能用吗？', /机型与当前站点不同/, /没有直通口|8 号/],
    ['TPU 75A 能走 10 号直通口吗？', /槽位为 1 至 9 号/, /直通口可用/],
  ]) {
    const result = await ask(q, { provider: 'codex' })
    assert.equal(result.provider, 'local', q)
    assert.match(result.reply, yes, q)
    assert.doesNotMatch(result.reply, no, q)
    assert.equal(result.settings, undefined, q)
  }
  for (const [alias, slot] of [
    ['一', 1],
    ['3', 3],
    ['五', 5],
    ['七', 7],
    ['9', 9],
  ]) {
    const { nozzleReply } = readSpoken('TPU 95A HF 能走' + alias + '号吗？', h3c)
    assert.ok(nozzleReply.startsWith(slot + ' 号有直通口。'))
    assert.match(nozzleReply, /1\.75 mm.*3、5、6、7 号直通口/)
  }
  const p1s = presets.find((p) => p.id === 'p1s')
  assert.ok(p1s)
  assert.doesNotMatch(readSpoken('TPU 75A 能走 2 号直通口吗？', p1s).nozzleReply, /2 号没有|8 号/)
  for (const q of ['TPU 第 2 号任务排到哪了？', '第 4 号订单排队多久？', '用 TPU 75A 做个 6 号模型可以吗？'])
    assert.equal(readSpoken(q, h3c).nozzleQuestion, false, q)
  assert.deepEqual(models, [])
  assert.deepEqual(prompts, [])
})

test('Slot advice honors registered diameters and does not lend a conflicting spool another preset', async (t) => {
  const rolls = [
    ['wrong75', 'TPU 75A', 1.75],
    ['wrongAMS', 'TPU for AMS', 2.85],
    ['soft', 'TPU 85A', 2.85],
    ['thin', 'TPU 85A', 1.75],
  ].map(([id, material, diameter]) => ({ id, material, diameter, color: '黑', grams: 900, available: true }))
  const { ask, prompts, models } = await session(t, rolls)
  for (const [ids, q, expect] of [
    [['wrong75'], '这卷能走 8 号直通口吗？', /1\.75.*2\.85.*核对卷标/],
    [['wrong75'], '这卷能用 8 号热端吗？', /1\.75.*2\.85.*核对卷标/],
    [[], '我选的能走八号直通口吗？', /请按卷标/],
    [['wrong75'], 'TPU 75A 怎么选喷嘴？', /1\.75.*2\.85.*核对卷标/],
    [['wrongAMS'], '这卷怎么选喷嘴？', /2\.85.*1\.75.*核对卷标/],
    [['thin'], '这卷能走 6 号槽吗？', /6 号有直通口.*1\.75.*单色/],
    [['soft'], '这卷能走 8 号直通口吗？', /Generic TPU.*8 号.*专用热端/],
    [['thin', 'soft'], '这卷能走 8 号直通口吗？', /逐个/],
    [['missing'], '这卷能走 8 号直通口吗？', /失效/],
    [['wrong75'], 'PLA Basic 怎么选喷嘴？', /PLA Basic.*可选/],
  ]) {
    const result = await ask(q, { provider: 'codex', settings: { materialIds: ids } })
    assert.match(result.reply, expect, q)
    if (ids[0]?.startsWith('wrong') && !q.includes('PLA'))
      assert.doesNotMatch(result.reply, /可用|可选|#guide/)
    assert.equal(result.settings, undefined)
  }
  assert.deepEqual(models, [])
  assert.deepEqual(prompts, [])
})

test('TPU hardness alone does not identify the filament diameter or the correct preset', async (t) => {
  const { ask, models, prompts } = await session(t)
  for (const [q, yes, no] of [
    ['TPU90A 2.85能走AMS吗？', /Generic TPU.*8 号.*自动进料口不支持.*直通口可用/s, /1\.75/],
    ['TPU 85A 线径2.85能用0.2喷嘴吗？', /不支持 0\.2.*8 号.*hotend=generic-tpu/s, /1\.75/],
    ['TPU 85A用2.85的线能打印吗？', /Generic TPU.*专用热端/, /已设置/],
    ['TPU 90A 线径 1.75 mm 能用 HF 热端吗？', /原厂不推荐HF/, /8 号|Generic TPU/],
    ['TPU 90A 的喷口是 2.85 毫米吗', /线径.*喷嘴.*Generic TPU.*8 号/, /0\.2/],
    ['TPU85A 的线径是 2.85mm 用啥喷嘴', /Generic TPU.*0\.4/, /1\.75/],
    ['TPU 85A 的线径是1.75还是2.85？', /1\.75 mm、2\.85 mm 两种线径.*卷标/, /有多个/],
    ['TPU 90A 线径多少？', /两种线径.*卷标/, /线径为 1\.75/],
    ['TPU75A 软料能用0.2吗', /不支持 0\.2.*8 号/, /不同材料/],
    ['Generic TPU 用什么喷嘴？', /专用热端.*0\.4.*generic-tpu/s, /0\.2/],
  ]) {
    const result = await ask(q, { provider: 'codex' })
    assert.match(result.reply, yes, q)
    assert.doesNotMatch(result.reply, no, q)
    assert.equal(result.settings, undefined, q)
  }
  assert.deepEqual(models, [])
  assert.deepEqual(prompts, [])
})

test('Only a named grade and matching diameter determine the guide for a feed question', () => {
  for (const [q, positive, negative] of [
    ['95A HF 在 6 号口能混色吗？', /只建议单色.*#guide\?hotend=tpu-95a-hf/s, /8 号/],
    ['85A 可以走 8 号直通口吗？', /先看卷标.*1\.75 mm 版不适用/s, /这卷可以/],
    ['TPU 75A 进几号口', /8 号直通口/, /1\.75 mm 可选/],
    ['TPU 95A HF 在直通口 2 可以用吗', /2 号没有直通口/, /2 号有直通口/],
    ['Generic TPU 1.75 走哪个口？', /1\.75 mm 线材不适用.*具体牌号/, /默认走 8 号|#guide/],
  ]) {
    const { nozzleReply } = readSpoken(q, h3c)
    assert.match(nozzleReply, positive, q)
    assert.doesNotMatch(nozzleReply, negative, q)
  }
})
