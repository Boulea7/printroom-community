/*! AgentScreen adaptation © 2026 Shane Levine (MIT).
 * Source https://www.beautifului.dev/r/agent-screen.json
 * See upstream/beautiful/{LICENSE,manifest.json,raw/components/primitives/AgentScreen.tsx}.
 * Portaled viewer, icon paths, title bar, screen frame, media fit and collapse.
 * Here the media is one interactive device model, with no recording or live stream.
 */
import { isValidElement, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  Dialog,
  DialogTrigger,
  DialogPopup,
  DialogClose,
  DialogTitle,
  DialogDescription,
} from './upstream/coss/ui/dialog'
import { Hand, LoaderCircle, Scan, ZoomIn, ZoomOut } from 'lucide-react'
import { Button } from './upstream/coss/ui/button'
import { Tooltip, TooltipProvider, TooltipPopup, TooltipTrigger } from './upstream/coss/ui/tooltip'
import { presets } from './catalog.mjs'
import { PrinterViewIcon } from './ui/PrinterViewIcons'
import './Printer3D.css'

// The GLB is expressed in millimetres and Y is up. Match the Cycles portrait
// without continuous shadow-map passes. Occlusion changes at the chamber,
// the rail assembly and the back of the AMS, not with the viewer's yaw.
function cabinetFinish(m, id) {
  const studio = id === 'h3c'
  const openFrame = id.startsWith('a')
  const filament = m.name.startsWith('Filament')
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
  if (m.name === 'Side') m.opacity = studio ? 0.75 : 0.46
  if (filament) {
    m.roughness = 0.57
    m.envMapIntensity = 0.58
  }

  // Keep the shader key independent of spool colors and printer state.
  const finishKey = glass ? 'smoke' : silver ? 'satin' : filament ? 'filament' : 'chassis'
  m.customProgramCacheKey = () => id + '-' + finishKey
  m.onBeforeCompile = (shader) => {
    // The smaller portraits use a quantized mesh. Recover millimetres with
    // the glTF node transform before computing cabinet-space surface detail.
    const position = studio ? 'position' : '(modelMatrix * vec4(position, 1.)).xyz'
    shader.vertexShader =
      'varying vec3 casePosition;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n casePosition = ' + position + ';',
      )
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
        : filament
          ? `
      // Fine winding bands disappear at small sizes instead of aliasing.
      float phase=casePosition.x*1.2;
      float bands=cos(phase*6.2831853)*(1.-smoothstep(.05,.65,fwidth(phase)));
      outgoingLight *= .97+.075*bands;
    `
          : openFrame
            ? `
      outgoingLight *= mix(.61,1.,smoothstep(0.,112.,casePosition.y));
    `
            : !studio
              ? `
      vec3 pos=casePosition;
      float sides=1.-smoothstep(155.,194.,abs(pos.x));
      float depth=1.-smoothstep(167.,211.,abs(pos.z));
      float interior=smoothstep(28.,90.,pos.y)*(1.-smoothstep(305.,429.,pos.y));
      float ao=1.-sides*depth*interior*.72;
      outgoingLight=(outgoingLight-totalEmissiveRadiance)*ao+totalEmissiveRadiance;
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
async function viewer(canvas, signal, id) {
  const studio = id === 'h3c'
  const [T, { GLTFLoader }, { RoomEnvironment }, buffer] = await Promise.all([
    import('three'),
    import('three/addons/loaders/GLTFLoader.js'),
    import('three/addons/environments/RoomEnvironment.js'),
    fetch(studio ? '/h3c-studio.glb' : '/printers/' + id + '.glb', { signal }).then((res) => {
      if (!res.ok) throw Error()
      return res.arrayBuffer()
    }),
  ])
  signal.throwIfAborted()
  const { scene: machine, cameras } = await new GLTFLoader().parseAsync(buffer, '')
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
      // Each profile mounts a fresh canvas. Retire the old context immediately
      // when paging through the full catalog on a memory-constrained phone.
      if (!context.isContextLost()) renderer.forceContextLoss()
    },
    { once: true },
  )
  if (studio) machine.position.y = -489
  scene.add(machine)
  const spools = [],
    lights = []
  machine.traverse((part) => {
    const m = part.material
    if (!m) return
    cabinetFinish(m, id)
    if (m.transparent) {
      m.depthWrite = false
      m.side = T.DoubleSide
      m.forceSinglePass = true
      m.envMapIntensity = 0.4
    }
    if (m.name.startsWith('Thread')) spools.push({ m, n: Number(m.name.slice(6)), color: m.color.clone() })
    if (studio && m.name === 'LED') lights.push(m)
  })
  renderer.toneMapping = T.AgXToneMapping
  renderer.toneMappingExposure = studio ? 0.91 : 1.12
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
  // Orbit the exact Blender portrait camera for each catalog model. Restoring
  // the original view therefore keeps the pose from the static fallback.
  const camera = studio ? new T.PerspectiveCamera(14.86, 1, 10, 12000) : cameras[0]
  if (!camera?.isPerspectiveCamera) throw Error()
  const base = camera.position.clone()
  const direction = camera.getWorldDirection(new T.Vector3())
  const targetZ = studio ? -4 : 0
  const targetY = studio ? 0 : base.y - (base.z * direction.y) / direction.z
  const radius = studio ? 4594 : Math.hypot(base.x, base.z)
  const bearing = studio ? 0.487 : Math.atan2(base.x, base.z)
  camera.near = 10
  // One-shot renders only. Keep thin mechanical edges legible on 1× displays.
  const targetDpr = Math.min(Math.max(1.75, window.devicePixelRatio || 1), 2)
  const draw = (angle, colors, state) => {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    if (!w || !h) return
    // Bound GPU use when inspecting a large portrait or zooming the inset.
    const dpr = Math.min(targetDpr, 2304 / Math.max(w, h), Math.sqrt(3500000 / (w * h)))
    if (canvas.width !== Math.floor(dpr * w) || canvas.height !== Math.floor(dpr * h)) {
      renderer.setDrawingBufferSize(w, h, dpr)
    }
    const r = studio ? radius * Math.max(1, (0.72 * h) / w) : radius
    const yaw = bearing + angle
    camera.position.set(Math.sin(yaw) * r, studio ? 601 : base.y, Math.cos(yaw) * r + targetZ)
    camera.aspect = w / h
    camera.lookAt(0, targetY, targetZ)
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

// AgentScreen's opposite-corner expand/collapse controls.
const openIcon = (
  <>
    <polyline points="15 3 21 3 21 9" />
    <polyline points="9 21 3 21 3 15" />
    <line x1="21" y1="3" x2="14" y2="10" />
    <line x1="3" y1="21" x2="10" y2="14" />
  </>
)
const collapseIcon = (
  <>
    <polyline points="4 14 10 14 10 20" />
    <polyline points="20 10 14 10 14 4" />
    <line x1="14" y1="10" x2="21" y2="3" />
    <line x1="3" y1="21" x2="10" y2="14" />
  </>
)
function Ico({ path, size = 16 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {path}
    </svg>
  )
}

// Lobe UI src/Icon/Icon.tsx (MIT © 2023 LobeHub)
function PreviewIcon({ icon, size = 17 }) {
  const SvgIcon = icon
  return isValidElement(icon) ? (
    icon
  ) : (
    <SvgIcon aria-hidden width={size} height={size} size={size} strokeWidth={1.8} />
  )
}

// Lobe UI src/ActionIconGroup/ActionIconGroup.tsx (MIT © 2023 LobeHub)
function ActionIconGroup({ items, label: groupLabel, disabled, tooltipPlacement = 'bottom' }) {
  return (
    <TooltipProvider delay={320}>
      <div role="group" aria-label={groupLabel} className="pr-model-actions" data-glass data-shadow>
        {items.map(({ icon, key, label, onClick, loading, shortcut, value, ...itemRest }) => (
          <Tooltip key={key}>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size={value ? 'sm' : 'icon'}
                  aria-label={label}
                  aria-keyshortcuts={shortcut}
                  onClick={onClick}
                  disabled={disabled || loading || itemRest.disabled}
                />
              }
            >
              <PreviewIcon icon={icon} />
              {value && (
                <span aria-live="polite" aria-atomic="true">
                  {value}
                </span>
              )}
            </TooltipTrigger>
            <TooltipPopup side={tooltipPlacement} sideOffset={8}>
              {label}
              {shortcut && <kbd>{shortcut}</kbd>}
            </TooltipPopup>
          </Tooltip>
        ))}
      </div>
    </TooltipProvider>
  )
}

// A single media node is reparented on expand. React keeps the same canvas
// mounted across both views so rotation and the WebGL context survive.
function ModelScreen({ title, caption, children, controls, canRotate = false, onReset }) {
  const [open, setOpen] = useState(false)
  const [zoom, setZoom] = useState(1)
  const mount = useRef(null)
  const viewport = useRef(null)
  // coss mounts its dialog portal after the trigger has opened. React 19
  // detaches this ref on unmount, including when a profile is switched.
  const attach = useCallback((stage) => {
    const node = mount.current
    if (!node || !stage) return
    const source = node.parentElement
    stage.append(node)
    return () => {
      source.prepend(node)
    }
  }, [])
  const center = useRef({ x: 0.5, y: 0.5 })
  const drag = useRef(null)
  const [hand, setHand] = useState(false)
  const pan = zoom > 1 && (!canRotate || hand)
  function resizeTo(value) {
    const next = Math.max(1, Math.min(2.5, value))
    const area = viewport.current
    if (next === zoom || !area) return
    center.current = {
      x: (area.scrollLeft + area.clientWidth / 2) / area.scrollWidth,
      y: (area.scrollTop + area.clientHeight / 2) / area.scrollHeight,
    }
    if (next === 1) setHand(false)
    setZoom(next)
  }
  useLayoutEffect(() => {
    const area = viewport.current
    if (!area) return
    area.scrollLeft = center.current.x * area.scrollWidth - area.clientWidth / 2
    area.scrollTop = center.current.y * area.scrollHeight - area.clientHeight / 2
  }, [zoom, open])

  function resetView() {
    resizeTo(1)
    onReset?.()
  }

  const toolbar = (
    <div className="pr-model-tools flex shrink-0 items-center gap-1.5">
      <ActionIconGroup
        label="缩放模型"
        items={[
          {
            key: 'out',
            label: '缩小模型',
            icon: ZoomOut,
            shortcut: '-',
            disabled: zoom <= 1,
            onClick: () => resizeTo(zoom - 0.5),
          },
          {
            key: 'fit',
            label: '适配窗口',
            icon: Scan,
            shortcut: '0',
            value: Math.round(zoom * 100) + '%',
            onClick: resetView,
          },
          {
            key: 'in',
            label: '放大模型',
            icon: ZoomIn,
            shortcut: '=',
            disabled: zoom >= 2.5,
            onClick: () => resizeTo(zoom + 0.5),
          },
        ]}
      />
      <DialogClose
        render={<Button variant="outline" size="icon" aria-label="退出全屏预览" title="退出全屏预览 (Esc)" />}
      >
        <Ico size={16} path={collapseIcon} />
      </DialogClose>
    </div>
  )
  return (
    <div className="pr-model-screen group/screen">
      <div ref={mount} className="pr-model-media">
        {children}
      </div>
      <Dialog
        open={open}
        onOpenChange={(value) => {
          if (value) {
            setZoom(1)
            setHand(false)
            drag.current = null
          }
          setOpen(value)
        }}
      >
        <DialogTrigger
          render={
            <Button
              type="button"
              variant="outline"
              size="icon-lg"
              className="pr-device-command pr-model-open"
              aria-label={'全屏查看 ' + title}
              title="全屏查看设备"
            />
          }
        >
          <Ico path={openIcon} />
        </DialogTrigger>
        <DialogPopup
          onKeyDown={(e) => {
            if (e.ctrlKey || e.altKey || e.metaKey || e.defaultPrevented) return
            if (!['+', '=', '-', '0'].includes(e.key)) return
            e.preventDefault()
            e.stopPropagation()
            if (e.key === '0') resetView()
            else resizeTo(zoom + (e.key === '-' ? -0.5 : 0.5))
          }}
          showCloseButton={false}
          bottomStickOnMobile={false}
          className="bui-theme pr-model-viewer pr-model-window relative flex max-h-full flex-col overflow-hidden rounded-[16px] bg-surface p-2 pt-0 shadow-overlay"
        >
          <div className="pr-model-bar flex shrink-0 items-center justify-between gap-3 px-1.5">
            <DialogTitle className="truncate text-[13px] font-semibold text-ink">
              {title}
              <span className="pr-model-kind"> · 外观示意</span>
            </DialogTitle>
            {toolbar}
          </div>
          <div
            ref={viewport}
            className="pr-model-inset relative min-h-0 rounded-[8px] bg-inset"
            data-zoom={zoom > 1}
            data-pan={pan}
            onPointerDown={(e) => {
              if (!pan || e.button !== 0 || !e.isPrimary || e.pointerType === 'touch') return
              const area = e.currentTarget
              drag.current = {
                id: e.pointerId,
                x: area.scrollLeft + e.clientX,
                y: area.scrollTop + e.clientY,
              }
              area.setPointerCapture(e.pointerId)
            }}
            onPointerMove={(e) => {
              const start = drag.current
              if (!pan || start?.id !== e.pointerId) return
              e.currentTarget.scrollLeft = start.x - e.clientX
              e.currentTarget.scrollTop = start.y - e.clientY
            }}
            onLostPointerCapture={() => {
              drag.current = null
            }}
            tabIndex={zoom > 1 ? 0 : undefined}
            role="region"
            aria-label="模型细节"
          >
            <div
              ref={attach}
              className="pr-model-stage"
              style={{ width: zoom * 100 + '%', height: zoom * 100 + '%' }}
            />
          </div>
          <div className="pr-model-foot">
            <DialogDescription>
              {caption}
              {pan ? ' · 拖动平移' : canRotate ? ' · 横拖旋转，双击复位' : ''}
            </DialogDescription>
            {canRotate && zoom > 1 && (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      type="button"
                      size="icon-lg"
                      variant="outline"
                      className="pr-device-command pr-model-hand"
                      aria-label="平移模式"
                      aria-pressed={pan}
                      onClick={() => setHand(!hand)}
                    />
                  }
                >
                  <PreviewIcon icon={Hand} />
                </TooltipTrigger>
                <TooltipPopup>{pan ? '切回旋转' : '拖动平移'}</TooltipPopup>
              </Tooltip>
            )}
            {controls}
          </div>
        </DialogPopup>
      </Dialog>
      {!open && controls}
    </div>
  )
}

export default function Printer3D({ printer, materials = [], profile }) {
  const title = profile?.model || printer?.model || 'H3C'
  const id =
    profile?.id ||
    title
      .toLowerCase()
      .replace(/^bambu lab /, '')
      .replaceAll(' ', '-')
      .replace('x1-carbon', 'x1c')
  // Custom profiles get the neutral illustration. Never construct a file
  // path from a site-defined brand or model name.
  const preset = presets.find((p) => p.id === id)
  if (preset)
    return (
      <StudioPortrait
        key={preset.id}
        profile={preset}
        display={profile?.support === 'display'}
        printer={printer}
        materials={materials}
      />
    )
  return (
    <ModelScreen key={id} title={title} caption="通用机型示意，以实际设备为准">
      <div className="pr-device pr-gallery">
        <img src="/printers/generic.webp" alt={title + ' 通用示意'} draggable={false} />
        <span className="pr-gallery-caption">通用示意</span>
      </div>
    </ModelScreen>
  )
}

function StudioPortrait({ printer, materials, profile, display }) {
  const { id, model } = profile
  const studio = id === 'h3c'
  const title = studio ? 'H3C + AMS 3H' : model
  const telemetry = studio && !display && printer?.connected
  const canvas = useRef(null),
    gesture = useRef(null),
    angle = useRef(0)
  const draw = useRef(null),
    live = useRef({})
  const [mode, setMode] = useState('still')
  const [rotated, setRotated] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const colors = new Map()
  if (telemetry)
    for (const slot of printer.slots || []) {
      const hex = slot.hex || materials.find((m) => m.id === slot.materialId)?.hex
      if (/^#[a-f0-9]{6}$/i.test(hex)) colors.set(Number(slot.slot), hex)
    }
  const state = telemetry ? printer.state : 'offline'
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
      if (ctrl.signal.aborted) return
      ctrl.abort()
      setMode('fallback')
    }
    const timer = window.setTimeout(fallback, 15000)
    el.addEventListener('webglcontextlost', fallback)
    viewer(el, ctrl.signal, id)
      .then((fn) => {
        if (ctrl.signal.aborted) return
        clearTimeout(timer)
        draw.current = fn
        paint()
        resize = new ResizeObserver(paint)
        resize.observe(el)
        setMode('ready')
      })
      .catch(fallback)
    return () => {
      clearTimeout(timer)
      el.removeEventListener('webglcontextlost', fallback)
      ctrl.abort()
      resize?.disconnect()
      draw.current = null
    }
  }, [active, id, attempt])
  const message =
    mode === 'fallback'
      ? '当前显示静态图，点击重试三维预览'
      : mode === 'loading'
        ? '正在载入三维模型'
        : rotated
          ? '恢复初始视角'
          : '旋转查看设备'
  const caption = !studio
    ? '外观和选配件仅作示意'
    : colors.size && mode === 'ready'
      ? '按设备上报颜色示意，灰色表示未知'
      : '料卷配色为示意'
  const pending = !printer?.connected && import.meta.env?.VITE_PRINTROOM_PENDING?.trim()
  const status = display ? '仅展示' : pending || (!printer?.connected ? '未连接' : '')
  const controls = (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            variant="outline"
            size="icon-lg"
            className="pr-device-command pr-model-turn"
            aria-label={message}
            data-mode={mode}
            data-printing={state === 'printing'}
            aria-description={
              mode === 'fallback' ? undefined : '可横向拖动设备或使用左右方向键旋转，按 Home 键复位'
            }
            aria-keyshortcuts={mode === 'fallback' ? undefined : 'ArrowLeft ArrowRight Home'}
            aria-busy={mode === 'loading'}
            onClick={() => {
              if (mode === 'fallback') {
                setAttempt((n) => n + 1)
                setMode('loading')
              } else rotate(rotated ? null : -0.79)
            }}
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
  )
  return (
    <ModelScreen
      title={title}
      onReset={() => {
        if (rotated) rotate(null)
      }}
      caption={[status, caption].filter(Boolean).join(' · ')}
      controls={controls}
      canRotate={mode !== 'fallback'}
    >
      <div
        className={
          'pr-device pr-device-' +
          mode +
          (studio ? '' : ' pr-gallery') +
          (id === 'p3c' ? ' pr-gallery-tall' : '')
        }
        data-active={state === 'printing'}
        data-family={profile.family}
      >
        <div
          className="pr-machine"
          title={mode === 'fallback' ? caption : caption + ' · 横向拖动旋转，双击复位'}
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
          <img
            src={studio ? '/h3c-studio.webp' : '/printers/' + id + '.webp'}
            draggable={false}
            alt={title + ' 外观模型，' + caption}
          />
          <canvas key={attempt} ref={canvas} aria-hidden="true" />
        </div>
        <span className="pr-device-hint" aria-live="polite">
          {message}
        </span>
      </div>
    </ModelScreen>
  )
}
