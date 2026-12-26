import { stockOf } from './material-stock.mjs'
import { h3cNozzleLevel, materialWarning, settingsFrom, usesGeometry } from './preview-settings.mjs'

const number = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 })
export const mass = (n) =>
  n >= 1000 && n % 10 === 0 ? number.format(n / 1000) + ' kg' : number.format(n) + ' g'

// Check one material at a time. An unavailable spool or a slot conflict
// should not disable every diameter while the user is correcting a draft.
export function nozzleOptions(selected, active) {
  const materials = selected.filter((item) => item && !materialWarning([item], {}, active))
  const h3c = active.id === 'h3c' && active.support === 'h3c'
  return active.nozzles.map((value) => {
    const nozzle = { nozzle: value }
    const disabled = materials.some((item) => !!materialWarning([item], nozzle, active))
    const caution = h3c && !disabled && materials.some((item) => h3cNozzleLevel(item, value) === 'caution')
    return { value, disabled, caution }
  })
}

export function stockLine(material) {
  const { verifiedG, pendingG, maxVerifiedRollG } = stockOf(material)
  if (!verifiedG) return '待验收 ' + mass(pendingG)
  const parts = ['已验收 ' + mass(verifiedG)]
  if (pendingG) parts.push('待验收 ' + mass(pendingG))
  if (maxVerifiedRollG == null) parts.push('单卷余量未知')
  else if (maxVerifiedRollG < verifiedG) parts.push('最大单卷 ' + mass(maxVerifiedRollG))
  return parts.join(' · ')
}

// The amount entered by the user already includes all plates and copies.
// Never apportion the job's aggregate weight between colours or multiply it again.
export function stockCheck(material, need) {
  if (!Number.isFinite(need) || need <= 0) return ''
  const { verifiedG, pendingG, maxVerifiedRollG } = stockOf(material)
  const diff = (available) => mass(Math.round((need - available) * 100) / 100)
  if (need > material.grams)
    return (pendingG ? '含待验收还差 ' : '库存还差 ') + diff(material.grams) + '，请减量或换料。'
  if (need > verifiedG) return '已验收还差 ' + diff(verifiedG) + '，先核对待验收的 ' + mass(pendingG) + '。'
  if (maxVerifiedRollG == null) return '合计可覆盖，单卷余量未知，请逐卷核对。'
  if (need > maxVerifiedRollG) return '最大单卷还差 ' + diff(maxVerifiedRollG) + '，请分盘或确认能否续料。'
  return '账面有单卷可覆盖，开打前再核实余量和槽位。'
}

export function packagingTips(selected) {
  const packs = new Set(selected.map((m) => m?.pack))
  const tips = []
  if (packs.has('补充装')) tips.push('选材中有补充装，请先确认已装盘或有可用空盘。')
  const uncertain = ['混合包装', '待核盘'].filter((pack) => packs.has(pack))
  if (uncertain.length) tips.push('选材中有' + uncertain.join('、') + '，请核对余量足够的那一卷是否已装盘。')
  return tips
}

export function slotLine(material, manualSlots, online) {
  const live = online ? material.loaded || [] : []
  const manual = manualSlots.filter((s) => s.materialId === material.id).map((s) => s.slot)
  const slots = live.length ? ['设备 ' + live.join('、') + ' 号'] : []
  if (manual.length && (manual.length !== live.length || manual.some((n) => !live.includes(n)))) {
    slots.push('手动登记 ' + manual.join('、') + ' 号')
    if (!live.length) slots.push('未获设备确认')
  }
  return slots.join(' · ') || '未获设备确认'
}

// Only invalidate a confirmation for changes that affect this selection.
// Unrelated stock movements and a ticking queue should not interrupt the user.
export function selectionKey(active, selected, manualSlots, online) {
  return JSON.stringify([
    active.id,
    active.model,
    active.support,
    active.slotDiameters,
    active.nozzles,
    active.volume,
    selected.map(
      (m) =>
        m && [
          m.id,
          m.brand,
          m.material,
          m.color,
          m.hex,
          m.diameter,
          m.available,
          m.grams,
          m.rolls,
          m.pack,
          stockOf(m),
          slotLine(m, manualSlots, online),
        ],
    ),
  ])
}

export function changedSetup(settings, draft, active) {
  const defaults = settingsFrom({}, active)
  return Boolean(
    draft.durationMin ||
    Object.keys(defaults).some((key) =>
      key === 'materialIds' ? settings.materialIds.length : defaults[key] !== settings[key],
    ),
  )
}

export function timeBasis(model, duration, sliced) {
  if (sliced) return '切片预估'
  if (!model?.dimensions?.every((v) => v > 0)) return model ? '占位估时' : '尺寸粗估'
  return duration >= 43200 ? '估时已封顶' : usesGeometry(model) ? '几何粗估' : '尺寸粗估'
}

// Recheck when confirming, even if the tab spent minutes in the background.
// POST /api/jobs still owns final model access, compatibility and idempotency.
export async function verifySelection(api, key, ids) {
  const [{ active }, assets] = await Promise.all([api('/api/catalog'), api('/api/assets')])
  if (!assets.connected) throw Error('未连接库存，本次未入队。请刷新后重试。')
  const current = ids.map((id) => assets.materials.find((m) => m.id === id))
  if (key !== selectionKey(active, current, assets.manualSlots ?? [], true))
    throw Error('设备、选材或槽位已变更，本次未入队。请重新核对，若机型已变更请刷新页面。')
}
