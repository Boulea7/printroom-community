import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { inspect } from '../server/models.mjs'
import { defaults, estimate, usesGeometry } from '../src/preview-settings.mjs'

const standard = { ...defaults, materialIds: ['sample'] }
const detail = { ...standard, layerHeight: 0.16, infill: 20, walls: 3, copies: 2, scale: 120 }

function box(w, d, h) {
  return {
    dimensions: [w, d, h],
    geometry: {
      volumeMm3: w * d * h,
      surfaceMm2: 2 * (w * d + d * h + w * h),
      projectedZMm2: 2 * w * d,
    },
  }
}

test('Reject unusable measurements without changing the old box or flat-model path', () => {
  const old = { dimensions: [78, 90.734, 55] }
  assert.equal(estimate(old, detail), 804)
  for (const geometry of [
    undefined,
    { volumeMm3: 3000 },
    { volumeMm3: -1, surfaceMm2: 1000 },
    { volumeMm3: 100, surfaceMm2: NaN },
    { volumeMm3: 100, surfaceMm2: 0 },
    { volumeMm3: Infinity, surfaceMm2: 100 },
    { volumeMm3: 1000000, surfaceMm2: 100000 },
    { volumeMm3: 100, surfaceMm2: 1 },
    { volumeMm3: 100, surfaceMm2: 250, projectedZMm2: 300 },
  ]) {
    const model = { ...old, geometry }
    assert.equal(usesGeometry(model), false)
    assert.equal(estimate(model, detail), 804)
  }
  assert.equal(estimate(box(10, 10, 0), detail), 120)
  assert.equal(estimate({}, standard), 60)
  assert.equal(estimate({ dimensions: [] }, { copies: 2 }), 120)
  assert.equal(estimate(box(300, 300, 300), { ...detail, copies: 100 }), 43200)
})

test('Scale only once, preserve warm-up and keep layer cooling on a tall, thin part', () => {
  const cube = box(40, 40, 40)
  const total = (overrides) => estimate(cube, { ...standard, ...overrides })
  assert.equal(total({ scale: 150 }), estimate(box(60, 60, 60), standard))
  assert.ok(total({ walls: 3 }) > total({}))
  assert.ok(total({ infill: 100 }) > total({ infill: 0 }))
  assert.ok(total({ layerHeight: 0.08 }) > total({ layerHeight: 0.28 }))
  assert.ok(total({ supports: true }) >= total({}))
  assert.equal(total({ materialIds: ['a', 'b'] }), total({}) + 5)
  assert.ok(total({ copies: 2 }) > total({}))
  assert.ok(total({ copies: 2 }) < 2 * total({}))
  assert.ok(estimate(box(10, 10, 100), standard) > estimate(box(100, 10, 10), standard))
  const { projectedZMm2, ...geometry } = cube.geometry
  assert.ok(usesGeometry({ ...cube, geometry }))
  assert.ok(Number.isFinite(estimate({ ...cube, geometry }, standard)))
})

// Predeclared split: every third entry in the initial 28-model catalog, starting
// with lean. Reference minutes are actual Studio 2.9.2.65 offline projections.
// Keep these observations here, never in the production estimator.
const all = ['lean', 'fold', 'bits', 'grid', 'seedling', 'whale', 'cards', 'tray', 'dock']
const three = ['lean', 'fold', 'whale']
const samples = [
  [all, standard, [50, 87, 36, 16, 32, 32, 52, 75, 100]],
  [all, detail, [202, 361, 129, 41, 82, 88, 194, 278, 390]],
  [three, { nozzle: 0.2, layerHeight: 0.1, scale: 80 }, [122, 199, 70]],
  [three, { nozzle: 0.6, layerHeight: 0.3 }, [38, 67, 25]],
  [three, { nozzle: 0.8, layerHeight: 0.4 }, [37, 65, 21]],
  [three, { infill: 100 }, [101, 126, 47]],
  [three, { infill: 0 }, [34, 61, 30]],
  [three, { supports: true }, [50, 87, 32]],
  [three, { layerHeight: 0.08 }, [105, 194, 61]],
  [three, { layerHeight: 0.28 }, [40, 69, 28]],
  [three, { scale: 50 }, [21, 34, 15]],
  [three, { copies: 4 }, [178, 325, 87]],
  [three, { scale: 150 }, [105, 174, 58]],
]

test('Measure held-out workshop meshes and compare against 51 offline slicing results', async (t) => {
  const path = (id) => fileURLToPath(new URL('../public/workshop/' + id + '.stl', import.meta.url))
  const models = new Map()
  for (const id of all) {
    const model = await inspect('stl', readFileSync(path(id)), 0, true)
    assert.ok(usesGeometry(model), id)
    models.set(id, model)
  }
  const old = []
  const current = []
  const real = process.env.PRINTROOM_TEST_ESTIMATES === '1'
  for (const [ids, params, minutes] of samples) {
    const settings = { ...standard, ...params }
    for (const [index, id] of ids.entries()) {
      const model = models.get(id)
      let target = minutes[index]
      if (real) {
        const { sliceEstimate } = await import('../scripts/printer-studio.mjs')
        const report = await sliceEstimate(
          {
            printerId: 'h3c',
            printerModel: 'H3C',
            support: 'h3c',
            format: 'stl',
            settings,
            materials: [
              { id: 'sample', brand: '拓竹', material: 'PLA Basic', hex: '#FFFFFF', diameter: 1.75 },
            ],
          },
          path(id),
        )
        assert.equal(report.dispatched, false)
        target = report.durationMin
        t.diagnostic(id + ' → ' + target + ' min ' + report.warning)
      }
      const boxOnly = estimate({ dimensions: model.dimensions }, settings)
      const mesh = estimate(model, settings)
      assert.ok(Number.isSafeInteger(mesh) && mesh > 0 && mesh <= 43200)
      old.push(Math.abs(boxOnly - target) / target)
      current.push(Math.abs(mesh - target) / target)
      if (id === 'lean' && params === detail) {
        assert.equal(boxOnly, 804)
        assert.ok(Math.abs(mesh - target) / target < 0.25)
      }
    }
  }
  const median = (values) => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)]
  const summary = (values) => (100 * median(values)).toFixed(1) + '%'
  t.diagnostic('Median absolute percentage error: ' + summary(old) + ' → ' + summary(current))
  assert.equal(current.length, 51)
  assert.ok(median(current) < 0.2)
  assert.ok(current.filter((error, i) => error < old[i]).length >= 44)
})
