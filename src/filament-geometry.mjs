// Original geometry, in millimetres. Only the assembled 200 × 67 mm envelope
// follows the PLA Basic data sheet. See docs/spools.md for the simplifications.
import {
  BoxGeometry,
  Color,
  CubicBezierCurve3,
  CurvePath,
  LineCurve3,
  CylinderGeometry,
  DirectionalLight,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  HemisphereLight,
  LatheGeometry,
  Mesh,
  MeshStandardMaterial,
  OrthographicCamera,
  Path,
  Scene,
  Shape,
  TubeGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'

const tau = 2 * Math.PI
const radial = (points, segments = 108) =>
  new LatheGeometry(
    points.map(([radius, z]) => new Vector2(radius, z)),
    segments,
  ).rotateX(Math.PI / 2)

function ring(r, outer, z0, z1, b = 0.25) {
  return radial([
    [outer - b, z0],
    [outer, z0 + b],
    [outer, z1 - b],
    [outer - b, z1],
    [r + b, z1],
    [r, z1 - b],
    [r, z0 + b],
    [r + b, z0],
    [outer - b, z0],
  ])
}

// One meridian with rounded shoulders and concave gaps instead of a separate
// cylinder per turn. The front, outer face and back share the same vertices.
function winding(diameter) {
  const points = []
  const shades = []
  function side(n, add) {
    for (let j = 0; j < n; j++) {
      for (let k = 0; k < 5; k++) {
        const t = k / 5
        const crown = Math.sqrt(4 * t * (1 - t))
        points.push(add((j + t) / n, diameter * 0.39 * crown))
        shades.push(0.68 + 0.32 * crown)
      }
    }
  }
  const layers = Math.round(46 / diameter)
  side(layers, (t, h) => [44 + 46 * t, -29.6 - h])
  side(Math.round(59.2 / diameter), (t, h) => [90 + h, -29.6 + 59.2 * t])
  side(layers, (t, h) => [90 - 46 * t, 29.6 + h])
  points.push([44, 29.6])
  shades.push(0.68)
  const geometry = radial(points)
  const colors = new Float32Array(geometry.attributes.position.count * 3)
  for (let i = 0; i < colors.length; i += 3) colors.fill(shades[(i / 3) % shades.length], i, i + 3)
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  return geometry
}

// Extrude actual perforations. Repeating four quadrants bounds triangulation
// work on phones while allowing the filament to show through from both sides.
function quadrant() {
  const shape = new Shape()
  shape.absarc(0, 0, 98.6, 0, Math.PI / 2, false)
  shape.lineTo(0, 27.5)
  shape.absarc(0, 0, 27.5, Math.PI / 2, 0, true)
  shape.closePath()
  function hole(x, y, radius, steps = 10) {
    const path = new Path()
    for (let k = 0; k < steps; k++) {
      const a = (k * tau) / steps
      const px = x + radius * Math.cos(a),
        py = y + radius * Math.sin(a)
      if (k === 0) path.moveTo(px, py)
      else path.lineTo(px, py)
    }
    path.closePath()
    shape.holes.push(path)
  }
  for (let i = 0; i < 20; i++)
    for (let j = 0; j < 20; j++) {
      const x = (i + 0.5) * 4.6,
        y = (j + 0.5) * 4.6
      const r = Math.hypot(x, y)
      if (r <= 45 || r >= 92) continue
      hole(x, y, Math.min(1.55, 0.85 + 0.12 * Math.min(92 - r, r - 45)))
    }
  hole(15, 94, 2.1, 20)
  hole(94, 15, 2.1, 20)
  return new ExtrudeGeometry(shape, { depth: 1.4, curveSegments: 60, bevelEnabled: false }).translate(
    0,
    0,
    31.1,
  )
}

function add(parent, geometry, material, x = 0, y = 0, z = 0) {
  const m = new Mesh(geometry, material)
  m.position.set(x, y, z)
  parent.add(m)
  return m
}

const plastic = (color, roughness = 0.63, properties = {}) =>
  new MeshStandardMaterial({ color, roughness, ...properties })

function flange(sign, plate, ivory, edge) {
  const group = new Group()
  group.rotation.y = sign === 1 ? 0 : Math.PI
  // The rear flange has the longer hub. The shorter one nests inside it.
  const wide = sign === -1
  const joint = wide ? -8 : 8
  for (let i = 0; i < 4; i++) add(group, plate, ivory).rotation.z = (i * Math.PI) / 2
  add(group, ring(98, 100, 29.5, 33.5, 0.5), ivory)
  add(group, ring(27, 28.6, 30, 33, 0.3), ivory)
  add(group, ring(26.8, 40.7, 30.6, 32.4), ivory)
  add(group, ring(39, 40.6, joint, 30.8), ivory)
  add(group, ring(wide ? 30 : 27, wide ? 31.6 : 28.8, wide ? joint : joint - 7, 31.2), edge)
  const span = 30.6 - joint
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4
    const r = wide ? 35 : 33.8
    add(
      group,
      new BoxGeometry(wide ? 8 : 10.6, 1.25, span),
      ivory,
      r * Math.cos(a),
      r * Math.sin(a),
      joint + span / 2,
    ).rotation.z = a
    if (!wide && i % 2 === 0)
      add(group, new BoxGeometry(2, 8, 2), ivory, 29 * Math.cos(a), 29 * Math.sin(a), 3).rotation.z = a
  }
  if (wide) add(group, new BoxGeometry(3.2, 6, 5), ivory, -41.8, 0, 28.1)
  return group
}

function cartridge() {
  const core = new Group()
  const paper = plastic(0xb48c5c, 0.93)
  const inner = plastic(0x735237, 0.95)
  // The notch faces the long hub. Cutting a short open arc leaves the rest
  // of the tube and the edges of the card clearly visible when separated.
  add(core, ring(41.3, 44.2, -25.1, 30.7), paper)
  const rim = new Shape()
  const angle = 0.105
  rim.absarc(0, 0, 44.2, angle, tau - angle, false)
  rim.absarc(0, 0, 41.3, tau - angle, angle, true)
  rim.closePath()
  add(
    core,
    new ExtrudeGeometry(rim, { depth: 5.6, curveSegments: 55, bevelEnabled: false }),
    paper,
    0,
    0,
    -30.7,
  )
  add(core, ring(41.2, 41.45, -25, 30.72, 0.04), inner)
  for (const r of [42.2, 43.3]) add(core, ring(r, r + 0.18, 30.7, 30.8, 0.035), inner)
  return core
}

function ties() {
  const group = new Group()
  const clear = plastic(0xf4f6fc, 0.3, { transparent: true, opacity: 0.5, depthWrite: false })
  const mark = plastic(0xb94b3f)
  const strip = new BoxGeometry(51.2, 11, 0.36)
  const long = new BoxGeometry(0.36, 11, 62.4)
  const stripe = new BoxGeometry(39, 1.2, 0.32)
  for (let i = 0; i < 4; i++) {
    const band = new Group()
    band.rotation.z = (i * Math.PI) / 2 + Math.PI / 4
    group.add(band)
    add(band, long, clear, 91.3)
    add(band, long, clear, 40.9)
    add(band, long, mark, 91.53).scale.y = 0.082
    for (const side of [-1, 1]) {
      add(band, strip, clear, 66, 0, 31 * side)
      add(band, stripe, mark, 66, 0, 31.28 * side)
    }
  }
  return group
}

export function buildFilament({ hex, diameter }) {
  const group = new Group()
  const color = new Color(/^#[a-f\d]{6}$/i.test(hex) ? hex : '#939598')
  const gauge = diameter === 2.85 ? 2.85 : 1.75
  const turns = add(group, winding(gauge), plastic(color, 0.45, { vertexColors: true }))
  const core = cartridge()
  const bands = ties()
  const plate = quadrant()
  const ivory = plastic(0xe8e9e7)
  const edge = plastic(0xbfc3c5)
  const rear = flange(-1, plate, ivory, edge)
  const front = flange(1, plate, ivory, edge)
  // A plain adhesive colour tab without manufacturer's markings or weight ticks.
  const tab = new Shape()
  tab.absarc(-79, 0, 8, -Math.PI / 2, Math.PI / 2, true)
  tab.absarc(-59, 0, 8, Math.PI / 2, -Math.PI / 2, true)
  tab.closePath()
  add(
    front,
    new ExtrudeGeometry(tab, { depth: 0.2, curveSegments: 18, bevelEnabled: false }),
    plastic(0xffffff, 0.89),
    0,
    0,
    32.53,
  )
  add(front, new CylinderGeometry(4.5, 4.5, 0.21, 30).rotateX(Math.PI / 2), plastic(color), -78, 0, 32.79)
  // Thread the free end into one of the larger holes near the rim.
  const eyelet = new Vector3(15, -94, 29)
  const path = new CurvePath()
  path.add(
    new CubicBezierCurve3(
      new Vector3(51, -72, 23),
      new Vector3(22, -97, 24),
      new Vector3(15, -94, 25),
      eyelet,
    ),
  )
  path.add(new LineCurve3(eyelet, new Vector3(15, -94, 39)))
  const tip = add(group, new TubeGeometry(path, 30, gauge / 2, 10), plastic(color, 0.45))
  group.add(core, bands, rear, front)
  function display(mode) {
    const spread = mode === '分解图'
    rear.visible = front.visible = mode !== '补充装'
    bands.visible = mode !== '带盘'
    tip.visible = !bands.visible
    front.position.z = spread ? 96 : 0
    rear.position.z = -front.position.z
  }
  display('带盘')
  return { group, display, turns, core, bands, front, rear, tip }
}

function release(scene) {
  const assets = new Set()
  scene.traverse((o) => {
    if (o.isMesh) {
      assets.add(o.geometry)
      assets.add(o.material)
    }
  })
  for (const item of assets) item.dispose()
}

// The renderer, geometry and controls load only after the user opens a reel.
// Coalesced frames and static lights let the GPU idle between interactions.
export function createViewer(element, material, failed) {
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true })
  if (!context) throw Error('WebGL 2 unavailable')
  const scene = new Scene()
  const camera = new OrthographicCamera(-1, 1, 1, -1, 1, 1600)
  let renderer, controls, frame, observer, mode, opening
  function draw() {
    if (frame != null) return
    frame = requestAnimationFrame((now) => {
      frame = null
      try {
        opening?.(now)
        renderer.render(scene, camera)
      } catch {
        failed()
      }
    })
  }
  function dispose() {
    if (frame != null) cancelAnimationFrame(frame)
    opening = null
    observer?.disconnect()
    canvas.removeEventListener('webglcontextlost', failed)
    controls?.dispose()
    release(scene)
    renderer?.dispose()
    if (!context.isContextLost()) renderer?.forceContextLoss()
    canvas.remove()
  }
  try {
    renderer = new WebGLRenderer({ canvas, context, antialias: true, alpha: true })
    const reel = buildFilament(material)
    scene.add(reel.group, new HemisphereLight(0xfffefa, 0xa7aec2, 1.04))
    for (const [x, y, z, c, intensity] of [
      [-2, 4, 3, 0xfffaf2, 2.16],
      [3, 1, -4, 0xd8edff, 2.1],
      [4, -1, 2, 0xffffff, 0.56],
      [-4, 1, -2, 0xeefaff, 1.2],
    ]) {
      const lamp = new DirectionalLight(c, intensity)
      lamp.position.set(x, y, z)
      scene.add(lamp)
    }

    element.append(canvas)
    canvas.addEventListener('webglcontextlost', failed)
    controls = new OrbitControls(camera, canvas)
    controls.enablePan = false
    controls.minZoom = 0.68
    controls.maxZoom = 3.6
    controls.zoomSpeed = 1.2
    controls.rotateSpeed = 0.75
    controls.addEventListener('change', draw)
    function resize() {
      const w = Math.max(1, element.clientWidth),
        h = Math.max(1, element.clientHeight)
      renderer.setPixelRatio(Math.min(2, Math.max(1.5, window.devicePixelRatio || 1)))
      renderer.setSize(w, h, false)
      const width = mode === '分解图' ? 340 : 234
      const unit = Math.max(width / w, (mode === '分解图' ? 257 : 234) / h)
      Object.assign(camera, {
        left: (-w * unit) / 2,
        right: (w * unit) / 2,
        bottom: (-h * unit) / 2,
        top: (h * unit) / 2,
      })
      camera.updateProjectionMatrix()
      draw()
    }
    function reset() {
      if (mode === '分解图') camera.position.set(-3.7, 0.7, 1.35)
      else camera.position.set(-1.35, 0.66, 1.55)
      camera.position.setLength(650)
      camera.zoom = 1
      controls.update()
      resize()
    }
    function display(value) {
      const spread = mode === '分解图' || value === '分解图'
      reel.display(value)
      mode = value
      opening = null
      if (spread) reset()
      else draw()
      // Only separate the shells. Keep the camera under direct user control.
      if (value === '分解图' && matchMedia('(prefers-reduced-motion: no-preference)').matches) {
        const start = performance.now()
        opening = (now) => {
          const t = Math.max(0, Math.min(1, (now - start) / 280))
          reel.front.position.z = 96 * (1 - (1 - t) ** 3)
          reel.rear.position.z = -reel.front.position.z
          if (t < 1) draw()
          else opening = null
        }
      }
    }
    function act(key) {
      if (key === '0' || key === 'Home') reset()
      else if (key === 'ArrowLeft' || key === 'ArrowRight')
        controls.rotateLeft(((key === 'ArrowLeft' ? 1 : -1) * Math.PI) / 8)
      else if (key === 'ArrowUp' || key === 'ArrowDown')
        controls.rotateUp(((key === 'ArrowUp' ? 1 : -1) * Math.PI) / 8)
      else if (key === '+' || key === '=') controls.dollyIn(0.82)
      else if (key === '-') controls.dollyOut(0.82)
      else return false
      controls.update()
      return true
    }
    observer = new ResizeObserver(resize)
    observer.observe(element)
    reset()
    return { dispose, display, act }
  } catch (error) {
    dispose()
    throw error
  }
}
