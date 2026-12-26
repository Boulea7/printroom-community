import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import Fastify from 'fastify'
import { h3cProfile, h3cSeries } from '../src/h3c-materials.mjs'
import { h3c } from '../src/catalog.mjs'
import {
  tpuSlotHint,
  materialAdvisories,
  materialWarning,
  settingsFrom,
  estimate,
} from '../src/preview-settings.mjs'
import {
  mass,
  nozzleOptions,
  packagingTips,
  stockLine,
  stockCheck,
  slotLine,
  selectionKey,
  verifySelection,
  changedSetup,
  timeBasis,
} from '../src/submission-check.mjs'
import jobs from '../server/jobs.mjs'

const verified = {
  id: 'gray',
  color: '灰',
  material: 'PLA Basic',
  diameter: 1.75,
  available: true,
  verified: true,
  rolls: 1,
  grams: 300,
  loaded: [3],
}
const mixed = {
  ...verified,
  rolls: 3,
  grams: 1400,
  verified: false,
  verifiedG: 400,
  verifiedRolls: 2,
  maxVerifiedRollG: 200,
  pendingG: 1000,
}
const soft = { ...verified, id: 'soft', material: 'TPU 75A', diameter: 2.85, loaded: [8] }
const sliced = settingsFrom({ materialIds: [verified.id] }, h3c)
const fine = { ...sliced, nozzle: 0.2, layerHeight: 0.16 }

test('Selected material distinguishes checked, pending and the largest single roll', () => {
  assert.equal(stockLine(mixed), '已验收 400 g · 待验收 1 kg · 最大单卷 200 g')
  assert.equal(stockLine({ ...verified, verified: false }), '待验收 300 g')
  assert.equal(stockLine({ ...verified, rolls: 3 }), '已验收 300 g · 单卷余量未知')
  assert.equal(mass(1000.01), '1,000.01 g')
  assert.equal(stockCheck(mixed, ''), '')
  assert.equal(stockCheck(mixed, 0), '')
  assert.match(stockCheck(mixed, 199.99), /有单卷可覆盖/)
  assert.match(stockCheck(mixed, 200.01), /最大单卷还差 0.01 g/)
  assert.match(stockCheck(mixed, 350), /最大单卷还差 150 g/)
  assert.match(stockCheck(mixed, 600), /已验收还差 200 g/)
  assert.match(stockCheck(mixed, 1444), /还差 44 g/)
  assert.match(stockCheck({ ...verified, rolls: 2 }, 200), /单卷余量未知/)
  assert.match(stockCheck({ ...verified, verified: false }, 1), /先核对待验收/)
})

test('A stale device reading cannot replace a manual assignment or become a live slot', () => {
  const manual = [
    { materialId: verified.id, slot: 4 },
    { materialId: 'other', slot: 5 },
  ]
  assert.equal(slotLine(verified, manual, false), '手动登记 4 号 · 未获设备确认')
  assert.equal(slotLine(verified, manual, true), '设备 3 号 · 手动登记 4 号')
  assert.equal(slotLine(verified, [{ materialId: verified.id, slot: 3 }], true), '设备 3 号')
  assert.equal(slotLine(verified, [], false), '未获设备确认')
})

test('An open confirmation is invalidated only when the relevant device, selected stock or slot changed', async () => {
  const key = selectionKey(h3c, [mixed], [], true)
  const check = (material = mixed, active = h3c, overrides) =>
    verifySelection(
      async (path) => {
        if (path === '/api/catalog') return { active }
        assert.equal(path, '/api/assets')
        return { connected: true, materials: [soft, material], ...overrides }
      },
      key,
      [mixed.id],
    )
  await check({ ...mixed, updatedAt: 'new' }, h3c, { manualSlots: [{ materialId: soft.id, slot: 8 }] })
  await assert.rejects(check(undefined, undefined, { connected: false }), /未连接库存/)
  await assert.rejects(check({ ...mixed, id: 'other' }), /已变更/)
  await assert.rejects(check({ ...mixed, loaded: [] }), /已变更/)
  await assert.rejects(check({ ...mixed, maxVerifiedRollG: 300 }), /已变更/)
  await assert.rejects(check({ ...mixed, color: '银' }), /已变更/)
  await assert.rejects(check(undefined, { ...h3c, nozzles: [0.4] }), /已变更/)
  await assert.rejects(check(undefined, { ...h3c, id: 'other' }), /已变更/)
  await assert.rejects(
    verifySelection(
      async () => {
        throw Error('离线')
      },
      key,
      [mixed.id],
    ),
    /离线/,
  )
})

test('Replacing a different file requires a decision for scale, quantity, material, slicer time or notes', () => {
  const defaults = settingsFrom({}, h3c)
  assert.equal(changedSetup(defaults, {}, h3c), false)
  for (const patch of [{ scale: 125 }, { copies: 5 }, { materialIds: ['gray'] }, { notes: '分件' }])
    assert.equal(changedSetup({ ...defaults, ...patch }, {}, h3c), true)
  assert.equal(changedSetup(defaults, { durationMin: 123 }, h3c), true)
  const narrow = { ...h3c, nozzles: [0.2] }
  assert.equal(changedSetup(settingsFrom({}, narrow), {}, narrow), false)
})

test('Flat geometry does not imply a measured print time and the queue cap is labelled', () => {
  const flat = { dimensions: [10, 0, 10] }
  const full = { dimensions: [300, 300, 300] }
  assert.equal(timeBasis(flat, estimate(flat, sliced)), '占位估时')
  assert.equal(timeBasis(full, estimate(full, { ...sliced, copies: 20 })), '估时已封顶')
  assert.equal(timeBasis(full, 12), '尺寸粗估')
  assert.equal(timeBasis(full, 43200, 43200), '切片预估')
})

test('H3C hotend selection distinguishes unsupported from discouraged combinations', () => {
  for (const material of ['PLA Glow', 'PLA-CF', 'PAHT-CF', 'ABS-GF', 'TPU 95A HF', 'TPU for AMS', 'PVA']) {
    const items = [{ ...verified, material }]
    assert.match(materialWarning(items, fine, h3c), /0\.2 mm/)
    assert.equal(materialWarning(items, sliced, h3c), '')
    assert.equal(materialWarning(items, fine, { ...h3c, id: 'other', support: 'manual' }), '')
  }
  for (const material of ['PLA Galaxy', 'PLA Translucent', 'PETG Translucent']) {
    const items = [{ ...verified, material }]
    assert.equal(materialWarning(items, fine, h3c), '')
    assert.match(materialAdvisories(items, fine, h3c).join(), /不推荐/)
  }
  for (const material of ['PLA Basic', 'PLA Metal', 'Support for PLA/PETG']) {
    const items = [{ ...verified, material }]
    assert.equal(materialWarning(items, fine, h3c), '')
    assert.deepEqual(materialAdvisories(items, fine, h3c), [])
  }
})

test('2.85 mm TPU is a feed diameter, not a nozzle. Adhesion caution does not outlaw removable supports', () => {
  assert.match(materialWarning([soft], fine, h3c), /不支持 0\.2/)
  assert.match(materialWarning([{ ...soft, material: 'PLA' }], sliced, h3c), /仅用于/)
  assert.match(materialWarning([soft, { ...soft, id: 'other' }], sliced, h3c), /最多可同时使用 1 种/)
  for (const material of ['TPU75A', 'TPU-75A', 'TPU 75A (2.85mm)']) {
    for (const base of ['PLA Basic', 'PLA Palette', 'PETG HF']) {
      const items = [
        { ...soft, material },
        { ...verified, material: base },
      ]
      for (const supports of [true, false]) {
        const config = { ...sliced, supports }
        assert.equal(materialWarning(items, config, h3c), '')
        const text = materialAdvisories(items, config, h3c).join()
        assert.match(text, /分件装配/)
        assert.match(text, /可拆支撑/)
        assert.match(text, /8 号直通口/)
        assert.match(text, /盘下方/)
        assert.doesNotMatch(
          materialAdvisories(items, config, { id: 'other', support: 'manual' }).join(),
          /8 号/,
        )
      }
    }
  }
  assert.doesNotMatch(materialAdvisories([soft], sliced, h3c).join(), /分件装配/)
})

test('H3C standard soft TPU flags a mismatched 2/4 or multicolour 6, never TPU for AMS', () => {
  const material = { ...verified, material: 'TPU 95A HF' }
  for (const slot of [2, 4, 6]) {
    const roll = { ...material, loaded: [slot] }
    assert.match(materialAdvisories([roll, verified], sliced, h3c).join(), /槽位与所选打印方式不符/)
    if (slot === 6)
      assert.doesNotMatch(materialAdvisories([roll], sliced, h3c).join(), /槽位与所选打印方式不符/)
  }
  assert.deepEqual(materialAdvisories([{ ...verified, material: 'TPU for AMS' }], sliced, h3c), [])
})

test('Manual TPU feed hints are specific to the H3C, diameter and hardness', () => {
  const roll = { ...verified, material: 'TPU-90A' }
  for (const slot of [2, 4]) assert.match(tpuSlotHint(roll, slot, h3c), /没有直通口/)
  assert.match(tpuSlotHint(roll, 6, h3c), /单色.*多色.*脱出/)
  assert.equal(tpuSlotHint(roll, 1, h3c), '')
  assert.equal(tpuSlotHint(soft, 2, h3c), '')
  assert.equal(tpuSlotHint(roll, 2, { ...h3c, support: 'manual' }), '')
  for (const material of ['TPU for AMS', 'TPU 98A', 'PLA', 'TPU 95A for AMS']) {
    assert.equal(tpuSlotHint({ ...roll, material }, 4, h3c), '')
  }
})

test('Draft separates manual TPU records from online reports without changing eligibility', () => {
  const roll = { ...verified, id: 'tpu', material: 'TPU 92A', loaded: [2] }
  const manual = [
    { slot: 4, materialId: roll.id },
    { slot: 6, materialId: roll.id },
    { slot: 2, materialId: verified.id },
  ]
  const tips = materialAdvisories([roll, verified], sliced, h3c, manual, true)
  assert.match(
    tips.find((tip) => tip.startsWith('设备上报')),
    /核对 2 号/,
  )
  assert.match(
    tips.find((tip) => tip.startsWith('手动登记')),
    /核对 4、6 号/,
  )
  const offline = materialAdvisories([roll], sliced, h3c, manual, false)
  assert.doesNotMatch(offline.join(), /设备上报/)
  assert.match(
    offline.find((tip) => tip.startsWith('手动登记')),
    /核对 4 号/,
  )
  assert.deepEqual(roll.loaded, [2])
  assert.ok(!materialWarning([roll], sliced, h3c))
})

test('Only refills mention spare spools, mixed and unknown packs require checking the actual roll', () => {
  assert.deepEqual(packagingTips([undefined, { pack: '带盘' }]), [])
  for (const pack of ['混合包装', '待核盘']) {
    const tips = packagingTips([{ pack }, { pack }])
    assert.equal(tips.length, 1)
    assert.match(tips[0], /余量足够的那一卷是否已装盘/)
    assert.doesNotMatch(tips[0], /空盘|补充装/)
  }
  const both = packagingTips([{ pack: '混合包装' }, { pack: '待核盘' }, { pack: '补充装' }])
  assert.match(both[0], /补充装.*空盘/)
  assert.match(both[1], /混合包装、待核盘/)
})

test('Server enforces the same nozzle checks but accepts a TPU job with a PLA support request', async (t) => {
  const db = new DatabaseSync(':memory:')
  const app = Fastify()
  t.after(async () => {
    await app.close()
    db.close()
  })
  db.exec("CREATE TABLE users(id INTEGER PRIMARY KEY, username TEXT); INSERT INTO users VALUES (1,'tester')")
  app.addHook('preHandler', async (req) => {
    req.user = { id: 1, role: 'member' }
  })
  await jobs(app, {
    db,
    notify() {},
    printer: () => ({ connected: false }),
    model: () => ({ dimensions: [10, 10, 10] }),
    assets: () => ({
      connected: true,
      materials: [soft, verified, { ...verified, id: 'glow', material: 'PLA Glow' }],
    }),
  })
  const post = (settings) =>
    app.inject({
      method: 'POST',
      url: '/api/jobs',
      payload: {
        title: 'test',
        modelId: 'sample',
        private: true,
        settings,
      },
    })
  for (const id of ['glow', 'soft']) {
    const res = await post({ ...fine, materialIds: [id] })
    assert.equal(res.statusCode, 400)
    assert.match(res.json().message, /0\.2 mm/)
  }
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM jobs').get().n, 0)
  const res = await post({ ...sliced, materialIds: [soft.id, verified.id], supports: true })
  assert.equal(res.statusCode, 200, res.body)
  assert.equal(res.json().job.status, 'queued')
})

test('Nozzle picker follows the submission rules without changing the draft or hiding its previous value', () => {
  const choices = (...items) =>
    nozzleOptions(items, h3c)
      .filter((n) => n.disabled)
      .map((n) => n.value)
  const before = structuredClone(soft)
  assert.deepEqual(choices(), [])
  assert.deepEqual(choices(verified), [])
  assert.deepEqual(choices(soft), [0.2])
  assert.deepEqual(choices(verified, soft), [0.2])
  assert.deepEqual(choices(soft, undefined), [0.2])
  assert.deepEqual(choices(soft, { ...soft, id: 'second' }), [0.2])
  assert.deepEqual(choices({ ...verified, material: 'TPU 95A HF' }), [0.2])
  assert.deepEqual(choices({ ...verified, material: 'PLA Glow' }), [0.2])
  assert.deepEqual(choices({ ...verified, material: 'PLA Galaxy' }), [])
  assert.deepEqual(choices({ ...soft, available: false }), [])
  const other = { ...h3c, id: 'manual', support: 'manual', nozzles: [0.2, 0.4] }
  assert.deepEqual(nozzleOptions([soft], other), [
    { value: 0.2, disabled: false, caution: false },
    { value: 0.4, disabled: false, caution: false },
  ])
  assert.deepEqual(soft, before)
})

test('The menu distinguishes discouraged choices from blocked ones even in a mix', () => {
  const choices = (...names) =>
    nozzleOptions(
      names.map((material, i) => ({ ...verified, id: String(i), material })),
      h3c,
    )
  const caution = (...names) =>
    choices(...names)
      .filter((n) => n.caution)
      .map((n) => n.value)
  assert.deepEqual(caution('PLA Basic'), [])
  assert.deepEqual(caution('PLA Galaxy'), [0.2])
  assert.deepEqual(caution('PETG Translucent', 'PLA Silk+'), [0.2, 0.6, 0.8])
  assert.deepEqual(caution('PLA Aero'), [0.6, 0.8])
  assert.deepEqual(choices('PLA Galaxy', 'PLA Glow')[0], { value: 0.2, disabled: true, caution: false })
  assert.deepEqual(caution('PC', 'PLA Glow'), [])
})

test('Each material guide row agrees with the nozzle menu and the submitted job, including compact labels', () => {
  for (const name of h3cSeries) {
    const profile = h3cProfile(name, h3c)
    const ref = profile.hotends[profile.diameter === 2.85 ? 2 : 0].choices
    for (const material of [name, name.replaceAll('-', '‑'), name.replace(/[- ]/g, ''), name.toLowerCase()]) {
      const roll = { ...verified, material, diameter: profile.diameter }
      for (const choice of nozzleOptions([roll], h3c)) {
        const level = ref.find((n) => n.value === choice.value).level
        const disabled = level === 'absent' || level === 'blocked'
        const tag = material + ' · ' + choice.value
        assert.equal(choice.disabled, disabled, tag)
        assert.equal(choice.caution, level === 'caution', tag)
        assert.equal(!!materialWarning([roll], { nozzle: choice.value }, h3c), disabled, tag)
      }
    }
  }
})

test('H3C checks spool diameter before recommending a hotend without rewriting the recorded spool', async () => {
  const { h3cPreset } = await import('../src/h3c-materials.mjs')
  for (const [material, diameter] of [
    ['TPU 75A', 1.75],
    ['TPU‑75A', 1.75],
    ['TPU for AMS', 2.85],
    ['TPU95A HF', 2.85],
  ]) {
    const item = Object.freeze({ ...verified, material, diameter })
    assert.match(materialWarning([item], sliced, h3c), /登记为.*线径.*核对卷标/)
    assert.match(materialWarning([{ ...item, available: false }], sliced, h3c), /核对卷标/)
    assert.equal(h3cPreset(material, diameter), undefined)
    assert.deepEqual(materialAdvisories([item], sliced, h3c), [])
    assert.equal(materialWarning([item], sliced, { ...h3c, id: 'custom', support: 'manual' }), '')
  }
  for (const grade of ['TPU 85A', 'TPU 90A']) {
    for (const diameter of [1.75, 2.85]) {
      assert.equal(materialWarning([{ ...verified, material: grade, diameter }], sliced, h3c), '')
      assert.equal(h3cPreset(grade, diameter), diameter === 2.85 ? 'Generic TPU' : grade)
    }
  }
  assert.equal(h3cPreset('Generic TPU', 1.75), undefined)
  assert.equal(h3cPreset('Generic TPU', 2.85), 'Generic TPU')
})
