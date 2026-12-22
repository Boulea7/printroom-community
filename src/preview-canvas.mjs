import { Color, Matrix4, Vector3 } from 'three'

// Lightweight orthographic fallback for browsers without WebGL 2. Keeps the same
// orbit controls. Limit software rendering to small meshes on low-power devices.
export function canvasPreview(canvas) {
  const ctx = canvas.getContext('2d')
  if (!ctx) throw Error('无法创建画布')
  let ratio = 1,
    frame
  const matrix = new Matrix4()
  const light = new Vector3(-0.45, 0.7, 0.65).normalize()
  const vertex = new Vector3(),
    normal = new Vector3()
  const tone = new Color()
  function draw(mesh, camera) {
    const { position, normal: normals } = mesh.geometry.attributes
    const halfWidth = canvas.width / 2,
      halfHeight = canvas.height / 2
    const centerY = halfHeight * (1 + camera.projectionMatrix.elements[9])
    const scale = (halfHeight * camera.projectionMatrix.elements[5]) / camera.position.length()
    camera.updateMatrixWorld()
    mesh.updateMatrixWorld()
    matrix.multiplyMatrices(camera.matrixWorldInverse, mesh.matrixWorld)
    const coords = new Float32Array(position.count * 2)
    const faces = []
    for (let i = 0; i < position.count; i += 3) {
      let depth = 0
      for (let j = i; j < i + 3; j++) {
        vertex.fromBufferAttribute(position, j).applyMatrix4(matrix)
        coords[j * 2] = halfWidth + vertex.x * scale
        coords[j * 2 + 1] = centerY - vertex.y * scale
        depth += vertex.z
      }
      faces.push({ index: i, depth })
    }
    faces.sort((a, b) => a.depth - b.depth)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.lineWidth = mesh.material.wireframe ? ratio : 0.55
    ctx.lineJoin = 'round'
    for (const { index: i } of faces) {
      normal.fromBufferAttribute(normals, i).transformDirection(matrix)
      if (normal.z < 0) normal.negate()
      const intensity = 0.41 + 0.64 * Math.max(0, light.dot(normal))
      ctx.fillStyle = ctx.strokeStyle = tone.copy(mesh.material.color).multiplyScalar(intensity).getStyle()
      ctx.beginPath()
      ctx.moveTo(coords[2 * i], coords[2 * i + 1])
      ctx.lineTo(coords[2 * i + 2], coords[2 * i + 3])
      ctx.lineTo(coords[2 * i + 4], coords[2 * i + 5])
      ctx.closePath()
      if (!mesh.material.wireframe) ctx.fill()
      ctx.stroke()
    }
  }
  return {
    setPixelRatio(value) {
      ratio = value
    },
    setSize(w, h) {
      canvas.width = Math.ceil(w * ratio)
      canvas.height = Math.ceil(h * ratio)
    },
    render(scene, camera) {
      const mesh = scene.children[0]
      if (mesh.geometry.attributes.position.count > 120000) throw Error('软件渲染面数超出限制')
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = null
        draw(mesh, camera)
      })
    },
    dispose() {
      cancelAnimationFrame(frame)
    },
  }
}
