// One worker per open dialog. Cancellation releases the File and the whole parse,
// even for synchronous OBJ decoding or a compressed project that takes too long.
export function previewInBrowser(file, receive) {
  let worker
  let done = false
  const timeout = setTimeout(() => finish({ error: '本机读取超时，请减面或用切片软件查看。' }), 15000)
  function finish(result) {
    if (done) return
    done = true
    clearTimeout(timeout)
    worker?.terminate()
    if (result) receive(result)
  }
  const unavailable = () => finish({ error: '本机预览暂不可用。请重新打开预览，或改用切片软件。' })
  try {
    worker = new Worker(new URL('./local-geometry.worker.mjs', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }) => finish(data)
    worker.onerror = worker.onmessageerror = unavailable
    worker.postMessage(file)
  } catch {
    unavailable()
  }
  return () => finish()
}

export function fitNote(dimensions, volume) {
  if (dimensions.some((d) => d === 0)) return '有一轴厚度为零，请检查单位和模型。'
  if (!Array.isArray(volume) || volume.length !== 3 || !volume.every((v) => Number.isFinite(v) && v > 0))
    return ''
  const over = dimensions.flatMap((d, i) => (d > volume[i] ? ['XYZ'[i]] : []))
  return over.length ? over.join('、') + ' 轴超出当前成型空间。请在切片软件中复核摆放或缩放。' : ''
}
