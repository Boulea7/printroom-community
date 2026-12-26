import { stockOf } from './material-stock.mjs'

export function receiptMode(item) {
  if (item.verified) return 'all'
  return item.verifiedRolls == null ? 'pending' : 'partial'
}

// Full and pending rows use the original flag only. A partial receipt stores
// just the verified subset, so the pending amount can never drift on its own.
export function setReceipt(item, mode) {
  const { verifiedG, verifiedRolls, maxVerifiedRollG, ...base } = item
  if (mode === 'partial') return { ...base, verified: false, verifiedRolls: '', verifiedG: '' }
  return { ...base, verified: mode === 'all' }
}

export function addPendingStock(item, rolls, grams) {
  const { verifiedRolls, verifiedG } = stockOf(item)
  const updated = { ...item, rolls, grams, verified: false }
  if (verifiedRolls > 0) return { ...updated, verifiedRolls, verifiedG }
  return setReceipt(updated, 'pending')
}

const cents = (g) => Math.round(g * 100)
export function receiptError(item) {
  const { rolls, grams } = item
  if ((grams === 0) !== (rolls === 0)) return '用尽时卷数和余量请同时填零'
  if (item.verifiedRolls != null || item.verifiedG != null) {
    if (
      item.verified ||
      !(item.verifiedRolls > 0 && item.verifiedRolls < rolls && item.verifiedG > 0 && item.verifiedG < grams)
    )
      return '部分验收的卷数和余量须大于零且小于各自合计。全部核对后请选择「已核对」。'
  }
  const { verifiedRolls, verifiedG, pendingG } = stockOf(item)
  if (cents(verifiedG) < verifiedRolls || cents(pendingG) < rolls - verifiedRolls)
    return '在库每卷至少要有 0.01 g 余量。请移除已经用尽的卷数。'

  if (item.maxVerifiedRollG != null) {
    // Any maximum must cover the average and leave at least 0.01 g per other roll.
    const max = cents(item.maxVerifiedRollG)
    if (
      !verifiedRolls ||
      max * verifiedRolls < cents(verifiedG) ||
      max + verifiedRolls - 1 > cents(verifiedG)
    )
      return '最大单卷余量与已验收的卷数和合计余量不符。请核对实物，未知时留空。'
  }
  return ''
}
