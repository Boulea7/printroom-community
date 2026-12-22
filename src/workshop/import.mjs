import { localModels } from './catalog.mjs'

const limit = 80 * 1024 * 1024

export function validateFile(file) {
  if (!(file instanceof File)) throw Error('请先选择已下载的模型文件。')
  if (!/\.(?:stl|obj|3mf)$/i.test(file.name) || /\.(?:gcode|bgcode|gco|nc)(?:\.|$)/i.test(file.name))
    throw Error('请选 STL、OBJ 或纯几何 3MF，不支持切片指令。')
  if (!file.size) throw Error('文件为空，请重新下载。')
  if (file.size > limit) throw Error('文件超过 80 MiB，请先简化模型。')
  return file
}

// A saved link, user-entered path or provider URL is never a file source.
// Fetch the shipped catalogue entry only, without forwarding session credentials.
export async function workshopBytes(item, signal = new AbortController().signal) {
  signal.throwIfAborted()
  const asset = localModels.find((m) => m.id === item?.id && m.file === item.file)
  if (!asset || !/^\/workshop\/[\w-]+\.stl$/.test(asset.file)) throw Error('请从原站下载模型后选择本地文件。')
  const response = await fetch(asset.file, {
    mode: 'same-origin',
    credentials: 'omit',
    redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
  })
  if (!response.ok || Number(response.headers.get('Content-Length')) > limit)
    throw Error('工坊模型暂时无法读取。请刷新后重试。')
  const bytes = await response.arrayBuffer()
  signal.throwIfAborted()
  // Catch an expired catalogue or an HTML fallback before preview or upload.
  if (
    bytes.byteLength < 134 ||
    bytes.byteLength > limit ||
    bytes.byteLength !== 84 + 50 * asset.triangles ||
    new DataView(bytes).getUint32(80, true) !== asset.triangles
  )
    throw Error('模型文件与工坊目录不匹配，请刷新后重试。')
  return bytes
}

// Only call after a user action. The server owns format inspection, quota and
// content-based deduplication per account. A filename cannot identify a model.
export async function importWorkshop({
  api,
  refresh,
  setInitial,
  navigate,
  notify,
  item,
  file,
  destination,
  initial,
  signal = new AbortController().signal,
}) {
  if (!['submit', 'chat', 'models'].includes(destination)) throw Error('请选择模型的使用方式。')
  signal.throwIfAborted()
  const chosen =
    file ??
    new File([await workshopBytes(item, signal)], item.title + '.stl', {
      type: 'model/stl',
    })
  const body = new FormData()
  body.append('file', validateFile(chosen))
  const { model } = await api('/api/models', { method: 'POST', body, signal })
  signal.throwIfAborted()
  if (!model?.id) throw Error('未收到模型编号，请先到模型库核对。')
  try {
    await refresh()
  } catch {
    signal.throwIfAborted()
    throw Error('文件已入库，列表同步失败。请到模型库刷新查看。')
  }
  signal.throwIfAborted()
  // Do not carry over an unrelated job title, model transforms or a previous message.
  if (destination !== 'models') {
    // Only an explicit return from the empty model slot can resume its settings.
    const resume = initial?.workshopDraft
    const previous = resume?.draft ?? initial?.draft
    const title = resume?.draft?.title?.trim()
    const shipping = initial?.delivery === 'shipping' || previous?.delivery === 'shipping'
    setInitial({
      model,
      ...((initial?.private === true || previous?.private === true) && { private: true }),
      ...(shipping && { delivery: 'shipping' }),
      ...(resume && { settings: resume.settings }),
      ...((title || (shipping && destination === 'chat')) && {
        draft: { ...(title && { title }), ...(shipping && { delivery: 'shipping' }) },
      }),
      ...(destination === 'chat' && {
        chatDraft: {
          text: '这个模型适合什么材料？需要哪些打印参数？',
          provider: 'default',
        },
      }),
    })
  }
  navigate(destination)
  notify?.('模型已在个人模型库中')
  return model
}
