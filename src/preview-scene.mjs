import {
  AmbientLight,
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  GridHelper,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three'
import { canvasPreview } from './preview-canvas.mjs'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'

// The authenticated endpoint returns a geometry-only binary STL for all input formats.
// Ignore the header and the material attribute field. No imported textures or references.
export function readGeometry(bytes) {
  const dv = new DataView(bytes)
  const count = dv.getUint32(80, true)
  if (count < 1 || count > 2_000_000 || bytes.byteLength !== 84 + 50 * count) throw Error('模型格式无效')
  const positions = new Float32Array(count * 9)
  for (let i = 0; i < count; i++) {
    for (let j = 0; j < 9; j++) {
      const value = dv.getFloat32(96 + 50 * i + 4 * j, true)
      if (!Number.isFinite(value)) throw Error('无效模型坐标')
      positions[9 * i + j] = value
    }
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new BufferAttribute(positions, 3))
  geo.computeVertexNormals()
  geo.rotateX(-Math.PI / 2)
  geo.center()
  geo.computeBoundingBox()
  return geo
}

export async function mount(el, model, signal, lost) {
  if (!el) throw Error()
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true })
  if (!context && model.triangles > 40000) throw Error('模型面数需要 WebGL2')
  const renderer = context
    ? new WebGLRenderer({ canvas, context, alpha: true, antialias: true })
    : canvasPreview(canvas)
  const scene = new Scene()
  let observer,
    controls,
    disposeActive = true
  const dispose = () => {
    if (!disposeActive) return
    disposeActive = false
    observer?.disconnect()
    controls?.dispose()
    scene.traverse((obj) => {
      obj.geometry?.dispose()
      obj.material?.dispose()
    })
    canvas.removeEventListener('webglcontextlost', lost)
    renderer.dispose()
    renderer.forceContextLoss?.()
    canvas.remove()
  }
  try {
    const res = await fetch('/api/models/' + encodeURIComponent(model.id) + '/preview', {
      credentials: 'same-origin',
      mode: 'same-origin',
      redirect: 'error',
      signal: AbortSignal.any([signal, AbortSignal.timeout(90000)]),
      cache: 'no-store',
    })
    if (!res.ok) throw Error('预览未生成')
    const bytes = await res.arrayBuffer()
    signal.throwIfAborted()
    const geometry = readGeometry(bytes)
    const material = new MeshStandardMaterial({
      roughness: 0.68,
      metalness: 0.05,
      side: DoubleSide,
      flatShading: true,
    })
    const mesh = new Mesh(geometry, material)
    scene.add(mesh)
    const dim = geometry.boundingBox.getSize(new Vector3())
    const scale = 2 / dim.length()
    if (!Number.isFinite(scale)) throw Error('外形为空')
    mesh.scale.setScalar(scale)
    const floor = -dim.y * scale * 0.5 - 0.012
    const grid = new GridHelper(5, 28, 0x899099, 0x93969b)
    grid.position.y = floor
    grid.material.transparent = true
    grid.material.opacity = 0.21
    scene.add(grid)
    const shadow = new Mesh(
      new CircleGeometry(1, 64),
      new MeshBasicMaterial({ color: 0x333333, opacity: 0.08, transparent: true }),
    )
    shadow.scale.set(Math.max(0.05, dim.x * scale * 0.56), Math.max(0.05, dim.z * scale * 0.56), 1)
    shadow.rotation.x = -Math.PI / 2
    shadow.position.y = floor + 0.002
    scene.add(shadow)
    const camera = new PerspectiveCamera(36, 1, 0.025, 80)
    const light = new DirectionalLight(0xffffff, 2.5)
    light.position.set(4, 7, 4)
    const rim = new DirectionalLight(0xf7faff, 1.9)
    rim.position.set(-4, 1, -4)
    scene.add(new AmbientLight(0xffffff, 1.32), light, rim)
    controls = new OrbitControls(camera, canvas)
    controls.enablePan = false
    controls.minDistance = 0.5
    controls.maxDistance = 22
    controls.maxPolarAngle = Math.PI
    controls.minPolarAngle = 0
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    const draw = () => {
      if (disposeActive) renderer.render(scene, camera)
    }
    const reset = () => {
      camera.position
        .set(1, 0.78, 1.4)
        .normalize()
        .multiplyScalar(4.2 / Math.min(1, Math.max(0.35, camera.aspect)))
      controls.target.set(0, 0, 0)
      controls.update()
      draw()
    }
    function resize() {
      const w = Math.max(el.clientWidth, 1),
        h = Math.max(el.clientHeight, 1)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h, false)
      draw()
    }
    canvas.addEventListener('webglcontextlost', lost)
    el.append(canvas)
    controls.addEventListener('change', draw)
    observer = new ResizeObserver(resize)
    observer.observe(el)
    resize()
    reset()
    return {
      reset,
      dispose,
      paint(hex) {
        material.color.set(/^#[a-fA-F0-9]{6}$/.test(hex) ? hex : '#ff5428')
        material.color.lerp(new Color(0xdddddd), 0.018)
        draw()
      },
      wire(on) {
        material.wireframe = on
        draw()
      },
      zoom(factor) {
        camera.position.setLength(Math.max(0.5, Math.min(22, camera.position.length() * factor)))
        controls.update()
        draw()
      },
    }
  } catch (err) {
    dispose()
    throw err
  }
}
