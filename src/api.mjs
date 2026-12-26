const ndjson = 'application/x-ndjson'
const stages = ['planning', 'validating', 'modeling', 'saving']
const validReply = (value) => typeof value?.reply === 'string' && value.reply.trim().length > 0

// A chat POST may have already saved a model. Never replay it on a broken stream.
async function readChat(body, onStage, onDelta) {
  const reader = body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let bytes = 0
  let buffer = ''
  let terminal
  let lastStage = -1
  let previewSize = 0
  try {
    while (true) {
      const { value, done } = await reader.read()
      bytes += value?.byteLength ?? 0
      if (bytes > 512 * 1024) throw new Error()
      buffer += decoder.decode(value, { stream: !done })
      const lines = buffer.split('\n')
      buffer = done ? '' : lines.pop()
      for (const line of lines) {
        if (!line.trim()) continue
        if (terminal) throw new Error()
        const frame = JSON.parse(line)
        if (frame.type === 'stage') {
          const index = stages.indexOf(frame.stage)
          if (index <= lastStage) throw new Error()
          lastStage = index
          onStage?.(frame.stage)
        } else if (frame.type === 'delta' && onDelta && lastStage === 0) {
          if (typeof frame.text !== 'string' || !frame.text || (previewSize += frame.text.length) > 2800)
            throw new Error()
          onDelta(frame.text)
        } else if (frame.type === 'result' && validReply(frame.result)) {
          terminal = frame
        } else if (
          frame.type === 'error' &&
          Number.isInteger(frame.status) &&
          frame.status >= 400 &&
          frame.status <= 599
        ) {
          terminal = frame
        } else throw new Error()
      }
      if (done) {
        if (!terminal) throw new Error()
        return terminal
      }
    }
  } finally {
    void reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

export async function api(path, options = {}) {
  if (!path.startsWith('/api/') || new URL(path, location.origin).origin !== location.origin) {
    throw new Error('无法访问工作台以外的接口。')
  }
  const { body, headers, signal, onStage, onDelta, method = 'GET', ...rest } = options
  const isJson = body !== undefined && !(body instanceof FormData)
  const fields = new Headers(headers)
  const chat = path === '/api/chat' && method === 'POST'
  const preview = chat && typeof onDelta === 'function'
  const progress = preview || (chat && typeof onStage === 'function')
  if (preview) fields.set('X-Printroom-Stream', 'text')
  fields.set('Accept', progress ? ndjson : 'application/json')
  if (isJson) fields.set('Content-Type', 'application/json')
  const timeout = AbortSignal.timeout(method === 'GET' ? 20000 : 180000)
  let response, json, failure
  try {
    response = await fetch(path, {
      ...rest,
      method,
      headers: fields,
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      body: isJson ? JSON.stringify(body) : body,
      credentials: 'same-origin',
      mode: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
    })
    if (response.status === 204 && !progress) return {}
    const mime = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
    if (progress && response.ok && mime === ndjson) {
      const frame = await readChat(response.body, onStage, preview ? onDelta : null)
      if (frame.type === 'result') return frame.result
      failure = frame.status
      json = frame
    } else if (mime === 'application/json') {
      json = await response.json()
      if (progress && response.ok && !validReply(json)) throw new Error()
    }
  } catch (e) {
    if (signal?.aborted) throw e
    if (timeout.aborted) throw new Error('请求超时，请先刷新确认结果。')
    if (progress) throw new Error('未收到完整回复。如有生成模型，请先在「我的模型」中确认。')
    throw new Error('连接中断，请检查网络后重试。')
  }
  if (failure || !response.ok || !json) {
    const status = failure ?? response.status
    const message =
      status === 429
        ? '请求较频繁，请稍后再试。'
        : typeof json?.error === 'string'
          ? progress
            ? json.error.slice(0, 512)
            : json.error
          : '暂时无法获取数据，请稍后重试。'
    throw Object.assign(new Error(message), { status })
  }
  return json
}
