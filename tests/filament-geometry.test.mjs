import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Raycaster, Vector3 } from 'three'
import { buildFilament } from '../src/filament-geometry.mjs'

const bounds = (part) => new Box3().setFromObject(part, true)
const reel = buildFilament({ hex: '#ff6811', diameter: 1.75 })

test('reusable spool has a hollow centre, separate hubs and a 200 × 67 mm envelope', () => {
  reel.display('带盘')
  const front = bounds(reel.front)
  const rear = bounds(reel.rear)
  assert.deepEqual(front.clone().union(rear).getSize(new Vector3()).toArray().map(Math.round), [200, 200, 67])
  assert.ok(rear.max.z > -front.min.z)
  const ray = new Raycaster(new Vector3(0, 0, 100), new Vector3(0, 0, -1))
  assert.equal(ray.intersectObject(reel.front).length, 0)
  assert.equal(ray.intersectObject(reel.rear).length, 0)
  // Raycast both an aperture and its adjacent web. Painted dots would fail.
  ray.ray.origin.set(2.3, 66.7, 100)
  assert.equal(ray.intersectObject(reel.front).length, 0)
  ray.ray.origin.set(4.6, 66.7, 100)
  assert.ok(ray.intersectObject(reel.front).length)
  ray.ray.origin.set(15, -94, 100)
  assert.equal(ray.intersectObject(reel.front).length, 0)
  // A transverse cut through the flange must put the filament inside the hole.
  const cross = new Raycaster(new Vector3(45, -94, 32), new Vector3(-1, 0, 0))
  const [hit] = cross.intersectObject(reel.tip)
  assert.ok(hit.point.x > 15.8 && hit.point.x < 15.9)
})

test('a packaged refill keeps its paper core, keyed notch and four straps', () => {
  reel.display('补充装')
  assert.equal(reel.front.visible || reel.rear.visible || reel.tip.visible, false)
  assert.ok(reel.bands.visible && reel.core.visible && reel.turns.visible)
  assert.equal(reel.bands.children.length, 4)
  const ray = new Raycaster(new Vector3(0, 0, -28), new Vector3(1, 0, 0))
  assert.equal(ray.intersectObject(reel.core).length, 0)
  ray.ray.origin.z = 28
  assert.ok(ray.intersectObject(reel.core).length)
  const wide = new Raycaster(new Vector3(60, 0, -28), new Vector3(-1, 0, 0))
  assert.ok(wide.intersectObject(reel.rear).some((p) => p.point.x > 41))
})

test('the exploded view separates the same parts and resets without accumulating offsets', () => {
  const color = reel.turns.material.color.getHexString()
  for (let i = 0; i < 3; i++) {
    reel.display('分解图')
    assert.ok(reel.front.visible && reel.rear.visible && reel.bands.visible)
    assert.equal(reel.tip.visible, false)
    assert.ok(bounds(reel.rear).max.z < bounds(reel.bands).min.z)
    assert.ok(bounds(reel.front).min.z > bounds(reel.bands).max.z)
    reel.display('带盘')
    assert.equal(reel.bands.visible, false)
    assert.ok(reel.tip.visible)
    assert.equal(reel.front.position.z + reel.rear.position.z, 0)
  }
  assert.equal(color, 'ff6811')
  assert.equal(reel.turns.material.color.getHexString(), color)
})

test('winding pitch reflects gauge, never private stock or receipt quantities', () => {
  const wide = buildFilament({ diameter: 2.85, hex: 'invalid', verifiedG: 125 })
  assert.ok(wide.turns.geometry.attributes.position.count < reel.turns.geometry.attributes.position.count)
  assert.equal(wide.turns.material.color.getHexString(), '939598')
  const size = bounds(wide.turns).getSize(new Vector3())
  assert.ok(Math.abs(size.x - bounds(reel.turns).getSize(new Vector3()).x) < 2)
  const shapes = new Set()
  wide.group.traverse((o) => {
    if (o.isMesh) shapes.add(o.geometry)
  })
  for (const geometry of shapes) {
    for (const attribute of Object.values(geometry.attributes))
      assert.ok(attribute.array.every(Number.isFinite))
  }
})
