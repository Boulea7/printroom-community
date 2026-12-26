// Only the measured timeline is authoritative for net printing. The operator's
// billable minutes may include setup and do not fill gaps in the event log.
export function usageFor(job, admin) {
  const { id, status, actual } = job
  if (
    !admin ||
    !['completed', 'failed'].includes(status) ||
    !Number.isFinite(actual?.grams) ||
    Math.round(actual.grams * 100) <= 0
  )
    return null
  const fields = [
    'grams',
    'wasteG',
    'machineMin',
    'laborMin',
    'energyKwh',
    'shipping',
    'other',
    'compensation',
  ]
  return {
    schema: 'printroom.usage.v1',
    id,
    status,
    actual: {
      ...Object.fromEntries(fields.map((k) => [k, Number.isFinite(actual[k]) ? actual[k] : null])),
      printMin: Number.isFinite(job.printMin) && job.printMin >= 0 ? job.printMin : null,
    },
  }
}
