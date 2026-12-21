const measurements = [
  'grams',
  'wasteG',
  'materialCost',
  'energyKwh',
  'laborMin',
  'machineMin',
  'shipping',
  'other',
  'compensation',
]

export function hasMeasurement(entry) {
  return measurements.some((key) => Number.isFinite(entry?.[key]))
}

// CNY. Quantize components separately so their displayed sum matches the total.
function amount(value) {
  return Math.round((value + Number.EPSILON * value) * 100) / 100
}

function product(quantity, rate, divisor = 1) {
  if (quantity == null) return null
  if (quantity === 0) return 0
  return rate == null ? null : amount((quantity * rate) / divisor)
}

function subtotal(values) {
  const known = values.filter((x) => x != null)
  return known.length ? amount(known.reduce((sum, x) => sum + x, 0)) : null
}

export function estimateCost(inputs, rates) {
  const items = {
    material:
      inputs.materialCost == null
        ? product(inputs.grams, rates.materialPerKg, 1000)
        : amount(inputs.materialCost),
    electricity: product(inputs.energyKwh, rates.electricityPerKwh),
    shipping: inputs.shipping == null ? null : amount(inputs.shipping),
    other: inputs.other == null ? null : amount(inputs.other),
    compensation: inputs.compensation == null ? null : amount(inputs.compensation),
  }
  const cash = subtotal(Object.values(items))
  items.labor = product(inputs.laborMin, rates.laborPerHour, 60)
  items.machine = product(inputs.machineMin, rates.machinePerHour, 60)
  return {
    ...items,
    cash,
    total: subtotal([cash, items.labor, items.machine]),
    missing: Object.keys(items).filter((key) => items[key] == null),
  }
}
