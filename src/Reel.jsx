import { useEffect, useRef } from 'react'

// Filter the neutral pair once at each display density, before applying each
// color. Direct CSS scaling of the fine winding creates obvious moiré.
const images = new Map()
const layers = new Map()
const painted = new Map()

function original(path) {
  if (!images.has(path)) {
    const image = new Image()
    image.src = path
    images.set(
      path,
      image
        .decode()
        .then(() => image)
        .catch((error) => {
          images.delete(path)
          throw error
        }),
    )
  }
  return images.get(path)
}

function raster(image, size) {
  const canvas = document.createElement('canvas')
  canvas.width = size * 26
  canvas.height = size * 25
  const ctx = canvas.getContext('2d')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
  return ctx.getImageData(0, 0, canvas.width, canvas.height)
}

async function shade(kind, hex, size) {
  const pair = kind + size
  const key = pair + hex
  if (!layers.has(pair)) {
    const originals = await Promise.all(
      ['black', 'white'].map((t) => original('/' + kind + '-' + t + '.png')),
    )
    if (!layers.has(pair)) {
      if (layers.size >= 6) layers.delete(layers.keys().next().value)
      layers.set(
        pair,
        originals.map((image) => raster(image, size)),
      )
    }
  }
  if (painted.has(key)) return painted.get(key)

  const [dark, light] = layers.get(pair)
  const colors = hex
    .slice(1)
    .match(/../g)
    .map((x) => Math.pow(parseInt(x, 16) / 255, 1.2))
  const out = new ImageData(dark.width, dark.height)
  for (let i = 0; i < out.data.length; i += 4) {
    for (let j = 0; j < 3; j++) {
      const d = dark.data[i + j],
        l = light.data[i + j]
      out.data[i + j] = d + (l - d) * colors[j]
    }
    out.data[i + 3] = dark.data[i + 3]
  }
  if (painted.size >= 20) painted.delete(painted.keys().next().value)
  painted.set(key, out)
  return out
}

export default function Reel({ hex, refill = false }) {
  const ref = useRef(null)
  useEffect(() => {
    const canvas = ref.current
    const color = /^#[a-f0-9]{6}$/i.test(hex) ? hex : '#939598'
    let active = true
    let size = 0
    async function draw() {
      const height = Math.min(canvas.clientHeight, (canvas.clientWidth * 25) / 26)
      const next = Math.min(20, Math.ceil((height * window.devicePixelRatio) / 25))
      if (!height || next === size) return
      size = next
      try {
        const pixels = await shade(refill ? 'refill' : 'spool', color, next)
        if (!active || size !== next) return
        canvas.width = pixels.width
        canvas.height = pixels.height
        canvas.getContext('2d').putImageData(pixels, 0, 0)
        canvas.style.background = ''
      } catch {
        if (!active || size !== next) return
        canvas.width = 26
        canvas.height = 25
        canvas.style.background =
          'radial-gradient(circle,transparent 14%,#ccc 15% 19%,' +
          color +
          ' 20% 50%,#ccc 51% 55%,transparent 56%)'
      }
    }
    const resize = typeof ResizeObserver !== 'undefined' && new ResizeObserver(draw)
    const start = () => {
      if (!active) return
      if (resize) resize.observe(canvas)
      draw()
    }
    const lazy =
      typeof IntersectionObserver !== 'undefined' &&
      new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            lazy.disconnect()
            start()
          }
        },
        { rootMargin: '160px' },
      )
    if (lazy) lazy.observe(canvas)
    else start()
    return () => {
      active = false
      if (lazy) lazy.disconnect()
      if (resize) resize.disconnect()
    }
  }, [hex, refill])

  function tilt(event) {
    if (
      event.pointerType !== 'mouse' ||
      !window.matchMedia('(prefers-reduced-motion: no-preference)').matches
    )
      return
    event.currentTarget.animate?.([{ rotate: '0deg' }, { rotate: '-2deg' }, { rotate: '0deg' }], {
      duration: 480,
      easing: 'ease-out',
    })
  }

  return (
    <span className="reel" aria-hidden="true">
      <canvas ref={ref} width="26" height="25" onPointerEnter={tilt} />
    </span>
  )
}
