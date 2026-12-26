import test from 'node:test'
import assert from 'node:assert/strict'
import { usageFor } from '../src/usage-export.mjs'

const run = {
  id: 'a302d634-1022-46ae-8d87-c3843672606e',
  title: 'not in export',
  status: 'completed',
  notes: 'not in export',
  printMin: 45,
  durationMin: 77,
  pauseMin: 15,
  actual: {
    machineMin: 60,
    printMin: 93,
    grams: 16.26,
    wasteG: 10,
    laborMin: 0,
    notes: 'not in export',
    materialIds: ['not in export'],
  },
}
test('single usage separates status time from billing without including identity, rates or model data', () => {
  const file = usageFor(run, true)
  assert.deepEqual(file, {
    schema: 'printroom.usage.v1',
    id: run.id,
    status: 'completed',
    actual: {
      grams: 16.26,
      wasteG: 10,
      printMin: 45,
      machineMin: 60,
      laborMin: 0,
      shipping: null,
      energyKwh: null,
      other: null,
      compensation: null,
    },
  })
  for (const value of [NaN, Infinity, undefined, null, -1]) {
    assert.equal(usageFor({ ...run, printMin: value }, true).actual.printMin, null)
  }
  assert.equal(usageFor({ ...run, printMin: 0, status: 'failed' }, true).actual.printMin, 0)
  assert.equal(usageFor({ ...run, actual: { grams: 2 } }, true).actual.machineMin, null)
})
test('usage is exported only with measured grams, for a completed or failed job, by the owner', () => {
  assert.equal(usageFor(run, false), null)
  for (const status of ['printing', 'awaiting_clear', 'cancelled', 'queued'])
    assert.equal(usageFor({ ...run, status }, true), null)
  for (const grams of [0, null, -8, 0.0001, undefined])
    assert.equal(usageFor({ ...run, actual: { grams } }, true), null)
})
