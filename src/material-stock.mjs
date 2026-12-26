// SPDX-License-Identifier: MIT
// A combined weight cannot prove a single roll is large enough. Older
// inventories without a split are counted as pending unless fully checked.
export function stockOf(item) {
  const grams = item.grams ?? 0
  const verifiedG = item.verifiedG ?? (item.verified ? grams : 0)
  const verifiedRolls = item.verifiedRolls ?? (item.verified ? (item.rolls ?? 0) : 0)
  return {
    verifiedG,
    pendingG: item.pendingG ?? Math.round((grams - verifiedG) * 100) / 100,
    verifiedRolls,
    maxVerifiedRollG: !verifiedG ? 0 : verifiedRolls === 1 ? verifiedG : (item.maxVerifiedRollG ?? null),
  }
}
