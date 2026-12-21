import { useEffect, useRef, useState } from 'react'
import { LoaderCircle } from 'lucide-react'
import { Button } from './upstream/coss/ui/button'
import { Tooltip, TooltipPopup, TooltipTrigger } from './upstream/coss/ui/tooltip'
import { PrinterViewIcon } from './ui/PrinterViewIcons'
import './Printer3D.css'

// The GLB is expressed in millimetres and Y is up. Match the Cycles portrait
// without continuous shadow-map passes. Occlusion changes at the chamber,
// the rail assembly and the back of the AMS, not with the viewer's yaw.
function cabinetFinish(m) {
  const glass = m.transparent
  const silver = m.name === 'Silver aluminium'
  if (silver) {
    // Blender evaluates anisotropy procedurally. This GLB has neither UVs nor
    // tangents, so reconstructing a tangent frame in Three is undefined.
    // Keep directional grain in the cabinet-space shader below instead.
    m.anisotropy = 0
    m.roughness = 0.41
    m.metalness = 0.53
    m.envMapIntensity = 0.71
  }
  if (m.name === 'LCD') m.roughness = 0.52
  if (m.name === 'LCD cells') m.roughness = 0.76
  if (m.name.startsWith('Thread')) {
    m.roughness = 0.53
    m.envMapIntensity = 0.53
  }
  if (m.name === 'Door') m.opacity = 0.57
  if (m.name === 'Glass') m.opacity = 0.5
  if (m.name === 'Lid') m.opacity = 0.36
  if (m.name === 'Side') m.opacity = 0.75

  // Keep the shader key independent of spool colors and printer state.
  m.customProgramCacheKey = () => (glass ? 'smoke-v2' : silver ? 'satin-v2' : 'chassis-v2')
  m.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 casePosition;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n casePosition = position;')
    const finish = glass
      ? `
      // Broad studio strip lights reflected by the door and curved cover.
      vec3 eyeRay=normalize(vViewPosition);
      vec3 reflected=transformDirectionByInverseViewMatrix(reflect(-eyeRay,normal),viewMatrix);
      float stripDistance=abs(reflected.x+.58+.08*reflected.y);
      float strip=(1.-smoothstep(.014,.102,stripDistance))*smoothstep(.3,.8,reflected.z);
      float fresnel=pow(1.-clamp(dot(normal,eyeRay),0.,1.),3.);
      outgoingLight = .35*outgoingLight + vec3(.92,.96,1.)*(.029*strip+.034*fresnel);
      diffuseColor.a = min(.92,diffuseColor.a+fresnel*.18);
    `
      : silver
        ? `
      // Fine horizontal brushing, filtered as the cabinet recedes.
      float grain=fract(sin(dot(floor(casePosition*vec3(.08,.50,.08)),vec3(6.37,12.93,5.31)))*9182.74);
      // Broad softbox fill on the two side panels, with a satin highlight
      // toward the top lip. Avoid clipped white edge reflections.
      float upper = smoothstep(0., 585., casePosition.y);
      vec3 fill = vec3(.073,.078,.085)*(.77+.45*upper);
      outgoingLight = (.986+.028*grain)*(fill+1.02*outgoingLight/(1.+.62*outgoingLight));
    `
        : `
      vec3 pos=casePosition;
      float depthFade=1.-smoothstep(229.,273.,abs(pos.z));
      float cavity=(1.-smoothstep(189.,204.,abs(pos.x)))*depthFade;
      float core=smoothstep(46.,95.,pos.y)*(1.-smoothstep(368.,435.,pos.y));
      float lower=1.-smoothstep(502.,526.,pos.y);
      float shadow=mix(.42,.057,core);
      float chamber=mix(1.,shadow,cavity*lower);
      float feeds=smoothstep(574.,612.,pos.y)*(1.-smoothstep(747.,783.,pos.y));
      chamber*=1.-feeds*cavity*.61;
      outgoingLight = (outgoingLight-totalEmissiveRadiance)*chamber+totalEmissiveRadiance;
    `
    shader.fragmentShader =
      'varying vec3 casePosition;\n' +
      shader.fragmentShader.replace('#include <opaque_fragment>', finish + '\n #include <opaque_fragment>')
  }
}

// Keep the studio render until the first interaction or live spool update.
// An inactive scene has no render loop. Its only asset is our local, texture-free GLB.
async function viewer(canvas, signal) {
  const [T, { GLTFLoader }, { RoomEnvironment }, buffer] = await Promise.all([
    import('three'),
    import('three/addons/loaders/GLTFLoader.js'),
    import('three/addons/environments/RoomEnvironment.js'),
    fetch('/h3c-studio.glb', { signal }).then((res) => {
      if (!res.ok) throw Error()
      return res.arrayBuffer()
    }),
  ])
  signal.throwIfAborted()
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true })
  if (!context) throw Error()
  const renderer = new T.WebGLRenderer({
    canvas,
    context,
    alpha: true,
    antialias: true,
  })
  const scene = new T.Scene()
  let env, room, pmrem
  signal.addEventListener(
    'abort',
    () => {
      env?.dispose()
      room?.dispose()
      pmrem?.dispose()
      scene.traverse((o) => {
        o.geometry?.dispose()
        o.material?.dispose()
      })
      renderer.dispose()
    },
    { once: true },
  )
  const { scene: machine } = await new GLTFLoader().parseAsync(buffer, '')
  signal.throwIfAborted()
  machine.position.y = -489
  scene.add(machine)
  const spools = [],
    lights = []
  machine.traverse((part) => {
    const m = part.material
    if (!m) return
    cabinetFinish(m)
    if (m.transparent) {
      m.depthWrite = false
      m.side = T.DoubleSide
      m.forceSinglePass = true
      m.envMapIntensity = 0.4
    }
    if (m.name.startsWith('Thread')) spools.push({ m, n: Number(m.name.slice(6)), color: m.color.clone() })
    if (m.name === 'LED') lights.push(m)
  })
  renderer.toneMapping = T.AgXToneMapping
  renderer.toneMappingExposure = 0.91
  room = new RoomEnvironment()
  pmrem = new T.PMREMGenerator(renderer)
  env = pmrem.fromScene(room, 0.04)
  scene.environment = env.texture
  scene.environmentIntensity = 0.58
  const addLight = (x, y, z, warm, intensity) => {
    const source = new T.DirectionalLight(warm, intensity)
    source.position.set(x, y, z)
    scene.add(source)
  }
  addLight(-1, 1, 1, 0xfff9f1, 1.77)
  addLight(0.7, 0.2, -1, 0xe7eeff, 1.42)
  addLight(0.3, 0.3, 1, 0xf0f7ff, 0.46)
  const camera = new T.PerspectiveCamera(14.86, 1, 10, 12000)
  // One-shot renders only. Keep thin mechanical edges legible on 1× displays.
  renderer.setPixelRatio(Math.min(Math.max(1.75, window.devicePixelRatio || 1), 2))
  const draw = (angle, colors, state) => {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    if (!w || !h) return
    if (
      canvas.width !== Math.floor(renderer.getPixelRatio() * w) ||
      canvas.height !== Math.floor(renderer.getPixelRatio() * h)
    )
      renderer.setSize(w, h, false)
    const r = 4594 * Math.max(1, (0.72 * h) / w)
    const yaw = 0.487 + angle
    camera.position.set(Math.sin(yaw) * r, 601, Math.cos(yaw) * r - 4)
    camera.aspect = w / h
    camera.lookAt(0, 0, -4)
    camera.updateProjectionMatrix()
    for (const { m, n, color } of spools) {
      if (colors.size) m.color.set(colors.get(n) || '#85888c')
      else m.color.copy(color)
    }
    for (const m of lights)
      m.emissive.set(
        state === 'printing'
          ? '#5edca3'
          : state === 'error'
            ? '#fa5534'
            : state === 'paused'
              ? '#f4bd61'
              : '#b2defc',
      )
    renderer.render(scene, camera)
  }
  return draw
}

const portraits = new Set([
  'a1-mini',
  'a1',
  'p3c',
  'p2s',
  'p1s',
  'p1p',
  'x1',
  'x1e',
  'x1c',
  'h2d',
  'h2d-pro',
  'h2s',
  'h2c',
  'generic',
  'a2l',
  'x2d',
])

export default function Printer3D({ printer, materials = [], profile }) {
  const title = profile?.model || printer?.model || 'H3C'
  const id =
    profile?.id ||
    title
      .toLowerCase()
      .replace(/^bambu lab /, '')
      .replaceAll(' ', '-')
      .replace('x1-carbon', 'x1c')
  if (id === 'h3c') return <StudioPortrait printer={printer} materials={materials} />
  const image = portraits.has(id) ? id : 'generic'
  return (
    <div className={'pr-device pr-gallery ' + (image === 'p3c' ? 'pr-gallery-tall' : '')}>
      <img key={image} src={'/printers/' + image + '.webp'} alt={title + ' 外观示意'} draggable={false} />
      <span className="pr-gallery-caption" title="选配件及料卷仅用于示意，以实际配置为准">
        {image === 'generic' ? '通用示意' : '机型示意'}
      </span>
    </div>
  )
}

function StudioPortrait({ printer, materials = [] }) {
  const canvas = useRef(null),
    gesture = useRef(null),
    angle = useRef(0)
  const draw = useRef(null),
    live = useRef({})
  const [mode, setMode] = useState('still')
  const [rotated, setRotated] = useState(false)
  const colors = new Map()
  if (printer?.connected)
    for (const slot of printer.slots || []) {
      const hex = slot.hex || materials.find((m) => m.id === slot.materialId)?.hex
      if (/^#[a-f0-9]{6}$/i.test(hex)) colors.set(Number(slot.slot), hex)
    }
  const state = printer?.connected ? printer.state : 'offline'
  const signatures = JSON.stringify([...colors])
  const request = () => setMode((m) => (m === 'still' ? 'loading' : m))
  const paint = () => draw.current?.(angle.current, live.current.colors, live.current.state)
  function rotate(delta) {
    if (mode === 'fallback') return
    request()
    const turn = delta === null ? 0 : angle.current + delta
    angle.current = Math.atan2(Math.sin(turn), Math.cos(turn))
    setRotated(Math.abs(angle.current) > 0.001)
    paint()
  }
  useEffect(() => {
    live.current = { colors, state }
    if (colors.size) request()
    paint()
  }, [signatures, state])
  const active = mode === 'loading' || mode === 'ready'
  useEffect(() => {
    if (!active) return
    const ctrl = new AbortController()
    const el = canvas.current
    let resize
    const fallback = () => {
      if (!ctrl.signal.aborted) setMode('fallback')
    }
    el.addEventListener('webglcontextlost', fallback)
    viewer(el, ctrl.signal)
      .then((fn) => {
        if (ctrl.signal.aborted) return
        draw.current = fn
        paint()
        resize = new ResizeObserver(paint)
        resize.observe(el)
        setMode('ready')
      })
      .catch(fallback)
    return () => {
      ctrl.abort()
      resize?.disconnect()
      el.removeEventListener('webglcontextlost', fallback)
      draw.current = null
    }
  }, [active])
  const message =
    mode === 'fallback'
      ? '当前浏览器仅支持静态图'
      : mode === 'loading'
        ? '正在载入三维模型'
        : rotated
          ? '恢复初始视角'
          : '旋转查看设备'
  const caption = colors.size && mode === 'ready' ? '按设备上报颜色示意，灰色表示未知' : '料卷配色为示意'
  return (
    <div className={'pr-device pr-device-' + mode} data-active={state === 'printing'}>
      <div
        className="pr-machine"
        title={caption + ' · 横向拖动旋转，双击复位'}
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0 || mode === 'fallback') return
          gesture.current = { id: e.pointerId, x: e.clientX }
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e) => {
          const from = gesture.current
          if (from?.id !== e.pointerId) return
          const dx = e.clientX - from.x
          if (Math.abs(dx) >= 1) {
            rotate((-dx * 5) / e.currentTarget.clientHeight)
            from.x = e.clientX
          }
        }}
        onLostPointerCapture={(e) => {
          if (gesture.current?.id === e.pointerId) gesture.current = null
        }}
        onDoubleClick={() => {
          if (rotated) rotate(null)
        }}
      >
        <img src="/h3c-studio.webp" draggable={false} alt={'H3C 与 AMS 3H 外观模型，' + caption} />
        <canvas ref={canvas} aria-hidden="true" />
      </div>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              type="button"
              variant="outline"
              size="icon-lg"
              className="pr-device-command"
              aria-label={message}
              aria-description={
                mode === 'fallback' ? undefined : '可横向拖动设备或使用左右方向键旋转，按 Home 键复位'
              }
              aria-keyshortcuts={mode === 'fallback' ? undefined : 'ArrowLeft ArrowRight Home'}
              disabled={mode === 'fallback'}
              aria-busy={mode === 'loading'}
              onClick={() => rotate(rotated ? null : -0.79)}
              onKeyDown={(e) => {
                if (e.altKey || e.metaKey || e.ctrlKey || e.shiftKey) return
                if (['ArrowLeft', 'ArrowRight', 'Home'].includes(e.key)) {
                  e.preventDefault()
                  e.stopPropagation()
                  rotate(e.key === 'Home' ? null : e.key === 'ArrowRight' ? 0.3 : -0.3)
                }
              }}
            />
          }
        >
          {mode === 'fallback' ? (
            '2D'
          ) : mode === 'loading' ? (
            <LoaderCircle aria-hidden="true" />
          ) : (
            <PrinterViewIcon reset={rotated} />
          )}
        </TooltipTrigger>
        <TooltipPopup sideOffset={7}>
          {message}
          {mode === 'ready' || mode === 'still' ? (
            <div className="pr-device-shortcuts">拖动或按 ← → 旋转 · Home 复位</div>
          ) : null}
        </TooltipPopup>
      </Tooltip>
      <span className="pr-device-hint" aria-live="polite">
        {message}
      </span>
    </div>
  )
}
