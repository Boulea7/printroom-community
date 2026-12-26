import { replaceModel } from '../submit-draft.mjs'
import { localModels } from './catalog.mjs'
import { normalizeSource, workshopSource } from './provenance.mjs'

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
  const source = workshopSource(item, file)
  const local = source?.kind === 'local'
  if (!file && (!local || !localModels.some((m) => m.id === item.id && m.file === item.file)))
    throw Error('请从站内工坊选择模型，或先下载原作文件。')
  if (file && (item?.url || item?.kind === 'smithsonian') && !source)
    throw Error('无法识别作品来源，请重新打开作品。')

  // Shipped models already exist on this server. Preview is independent and
  // optional; never download the mesh just to post the same bytes back.
  let result
  if (local) {
    result = await api('/api/workshop/import', { method: 'POST', body: { id: source.id }, signal })
  } else {
    const body = new FormData()
    body.append('file', validateFile(file))
    result = await api('/api/models', { method: 'POST', body, signal })
  }
  signal.throwIfAborted()
  if (!result?.model?.id) throw Error('未收到模型编号，请先到模型库核对。')
  // Source information is for the owner's library, not the next chat or job.
  const { source: existing, ...model } = result.model
  let warning = ''
  if (source) {
    const conflict = '该文件已入库，保留了原有来源。'
    try {
      const saved =
        existing ??
        (
          await api('/api/models/' + encodeURIComponent(model.id) + '/source', {
            method: 'POST',
            body: source,
            signal,
          })
        ).source
      const confirmed = normalizeSource(saved)
      if (!confirmed) throw Error()
      if (JSON.stringify(confirmed) !== JSON.stringify(source)) warning = conflict
    } catch (err) {
      signal.throwIfAborted()
      if (err.status === 401) throw err
      warning = err.status === 409 ? conflict : '模型已入库，未能确认来源。请到模型库核对。'
    }
  }
  signal.throwIfAborted()
  try {
    await refresh()
  } catch {
    signal.throwIfAborted()
    throw Error('文件已入库，列表同步失败。请到模型库刷新查看。')
  }
  signal.throwIfAborted()
  // Do not carry over an unrelated job title, model transforms or a previous message.
  if (destination === 'models') {
    setInitial?.((previous) => ({ ...previous, libraryModelId: model.id }))
  } else {
    // Only an explicit return from the empty model slot can resume its settings.
    const resume = initial?.workshopDraft
    const fallback = replaceModel(initial, model)
    const restricted = fallback.draft.private || resume?.draft?.private === true
    const settings =
      resume?.settings ??
      (fallback.settings?.materialIds?.length ? { materialIds: fallback.settings.materialIds } : undefined)
    const title = resume?.draft?.title?.trim()
    const shipping = resume?.draft?.delivery === 'shipping' || fallback.draft.delivery === 'shipping'
    setInitial({
      model,
      ...(restricted && { private: true }),
      ...(shipping && { delivery: 'shipping' }),
      ...(settings && { settings }),
      ...((title || ((shipping || restricted) && destination === 'chat')) && {
        draft: {
          ...(title && { title }),
          ...(shipping && { delivery: 'shipping' }),
          ...(restricted && destination === 'chat' && { private: true }),
        },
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
  if (warning) notify?.(warning, 'error')
  else {
    // The server deduplicates by content. Even if it returns an earlier filename,
    // show the actual library entry that will be used in the next action.
    const dimensions = model.dimensions?.map((n) => Number(n.toFixed(1))).join(' × ')
    notify?.(
      ['个人模型库 · #' + model.id.slice(0, 8), model.name, dimensions && dimensions + ' mm']
        .filter(Boolean)
        .join(' · '),
    )
  }
  return model
}
