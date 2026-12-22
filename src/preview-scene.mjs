import {
  Box3,
  Box3Helper,
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  GridHelper,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShadowMaterial,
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

async function libraryBytes(id, signal) {
  const res = await fetch('/api/models/' + encodeURIComponent(id) + '/preview', {
    credentials: 'same-origin',
    mode: 'same-origin',
    redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(90000)]),
    cache: 'no-store',
  })
  if (!res.ok) throw Error('预览未生成')
  return res.arrayBuffer()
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
    frame,
    disposeActive = true
  const dispose = () => {
    if (!disposeActive) return
    disposeActive = false
    if (frame != null) cancelAnimationFrame(frame)
    observer?.disconnect()
    controls?.dispose()
    scene.traverse((obj) => {
      obj.shadow?.dispose()
      obj.geometry?.dispose()
      obj.material?.dispose()
    })
    canvas.removeEventListener('webglcontextlost', lost)
    renderer.dispose()
    renderer.forceContextLoss?.()
    canvas.remove()
  }
  try {
    const bytes =
      typeof model.readWorkshopBytes === 'function'
        ? await model.readWorkshopBytes(signal)
        : await libraryBytes(model.id, signal)
    signal.throwIfAborted()
    const geometry = readGeometry(bytes)
    const material = new MeshStandardMaterial({
      roughness: 0.56,
      metalness: 0.025,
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
    // Model coordinates are millimetres. Convert Z-up to Three's Y-up frame.
    const bounds = new Box3()
    const envelope = new Box3Helper(bounds, 0x8491a0)
    envelope.visible = false
    envelope.material.transparent = true
    envelope.material.opacity = 0.62
    scene.add(envelope)
    const camera = new PerspectiveCamera(36, 1, 0.025, 80)
    // Raking light crosses the opening. Keep the side facing +X out of the
    // key light so the two walls remain legible even without a shadow map.
    const key = new DirectionalLight(0xfffaf5, 3.05)
    key.position.set(-1.45, 5, 4.2)
    const rim = new DirectionalLight(0xe2edff, 0.92)
    rim.position.set(4, 2, -5)
    scene.add(new HemisphereLight(0xfffbf5, 0xc8cee0, 1.03), key, rim)
    // One static 512² depth pass for modest meshes. Orbiting and recoloring
    // reuse it. Large meshes and the software renderer skip it altogether.
    let ground
    if (context && geometry.attributes.position.count <= 360000) {
      renderer.shadowMap.enabled = true
      renderer.shadowMap.autoUpdate = false
      renderer.shadowMap.needsUpdate = true
      key.castShadow = mesh.castShadow = mesh.receiveShadow = true
      key.shadow.mapSize.set(512, 512)
      Object.assign(key.shadow.camera, {
        left: -1.2,
        right: 1.2,
        top: 1.2,
        bottom: -1.2,
        near: 4,
        far: 10,
      })
      key.shadow.camera.updateProjectionMatrix()
      key.shadow.normalBias = 0.006
      key.shadow.bias = -0.0003
      key.shadow.radius = 3.5
      ground = new Mesh(
        new PlaneGeometry(6, 6),
        new ShadowMaterial({ color: 0x0b1120, opacity: 0.24, depthWrite: false }),
      )
      ground.receiveShadow = true
      ground.rotation.x = -Math.PI / 2
      ground.position.y = floor + 0.001
      scene.add(ground)
    }
    controls = new OrbitControls(camera, canvas)
    controls.enablePan = false
    controls.minDistance = 0.5
    controls.maxDistance = 22
    controls.maxPolarAngle = Math.PI
    controls.minPolarAngle = 0
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    // The software path already coalesces redraws. OrbitControls may emit
    // several changes before a single frame during a drag or a reset.
    let initial = true
    const draw = () => {
      if (!disposeActive || initial || frame != null) return
      if (!context) return renderer.render(scene, camera)
      frame = requestAnimationFrame(() => {
        frame = null
        if (disposeActive) renderer.render(scene, camera)
      })
    }
    const reset = (view) => {
      const position =
        view === '俯视'
          ? [0, 1, 0.0001]
          : view === '正视'
            ? [0, 0, 1]
            : view === '侧视'
              ? [1, 0, 0]
              : [1, 1.22, 1.4]
      // A radius-one object fits at any orientation, including edge-on views.
      camera.position.set(...position).setLength(3.43)
      controls.target.set(0, 0, 0)
      controls.update()
      draw()
    }
    let top = 0,
      bottom = 0
    function project() {
      const w = Math.max(el.clientWidth, 1)
      const h = Math.max(el.clientHeight, 1)
      // Keep the grid edge-to-edge while fitting the mesh between both toolbars.
      // Changing the projection preserves the user's camera angle and zoom ratio.
      camera.zoom = Math.max(1, Math.min(w - 12, h - top - bottom)) / h
      camera.setViewOffset(w, h, 0, (bottom - top) / 2, w, h)
      draw()
    }
    function resize() {
      renderer.setSize(Math.max(el.clientWidth, 1), Math.max(el.clientHeight, 1), false)
      project()
    }
    canvas.addEventListener('webglcontextlost', lost)
    el.append(canvas)
    controls.addEventListener('change', draw)
    observer = new ResizeObserver(resize)
    observer.observe(el)
    resize()
    reset()
    initial = false
    renderer.render(scene, camera)
    return {
      reset,
      dispose,
      hasVolume: Boolean(context),
      fit(insetTop, insetBottom) {
        if (top === insetTop && bottom === insetBottom) return
        top = insetTop
        bottom = insetBottom
        project()
      },
      plate(volume, percent) {
        const enabled = Boolean(context && volume && percent > 0)
        envelope.visible = enabled
        const [x, y, z] = enabled ? volume : [1, 1, 1]
        // An oversize part still needs a visible red envelope. Fit both at
        // their true relative scale, including the offset from the plate floor.
        const ratio = enabled ? percent / 100 : 0
        const bedRadius = Math.hypot(x, y, z) / 2
        const partRadius = Math.hypot(
          (dim.x * ratio) / 2,
          (dim.z * ratio) / 2,
          Math.max(z / 2, dim.y * ratio - z / 2),
        )
        const bedScale = 1 / Math.max(bedRadius, partRadius)
        const factor = enabled ? bedScale * ratio : scale
        const base = enabled ? (-z * bedScale) / 2 : (-dim.y * scale) / 2
        const center = base + (dim.y * factor) / 2
        if (ground) {
          if (mesh.scale.x !== factor || mesh.position.y !== center) renderer.shadowMap.needsUpdate = true
          ground.position.y = base - 0.001
        }
        mesh.scale.setScalar(factor)
        mesh.position.y = center
        grid.position.y = base - 0.002
        grid.scale.set(enabled ? (x * bedScale) / 5 : 1, 1, enabled ? (y * bedScale) / 5 : 1)
        if (enabled) {
          bounds.max.set(x, z, y).multiplyScalar(bedScale / 2)
          bounds.min.copy(bounds.max).negate()
          envelope.material.color.set(
            dim.x * factor > x * bedScale || dim.z * factor > y * bedScale || dim.y * factor > z * bedScale
              ? 0xf05d2c
              : 0x8491a0,
          )
        }
        draw()
      },
      paint(hex) {
        material.color.set(/^#[a-fA-F0-9]{6}$/.test(hex) ? hex : '#ff5428')
        material.color.lerp(new Color(0xdddddd), 0.018)
        draw()
      },
      wire(on) {
        material.wireframe = on
        if (ground) {
          ground.visible = !on
          if (!on) renderer.shadowMap.needsUpdate = true
        }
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
