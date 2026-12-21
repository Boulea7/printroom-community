export async function api(path, options = {}) {
  if (!path.startsWith('/api/') || new URL(path, location.origin).origin !== location.origin) {
    throw new Error('无法访问工作台以外的接口。')
  }
  const { body, headers, signal, method = 'GET', ...rest } = options
  const isJson = body !== undefined && !(body instanceof FormData)
  const fields = new Headers(headers)
  fields.set('Accept', 'application/json')
  if (isJson) fields.set('Content-Type', 'application/json')
  const timeout = AbortSignal.timeout(method === 'GET' ? 20000 : 180000)
  let response, json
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
    if (response.status === 204) return {}
    if (response.headers.get('content-type')?.includes('application/json')) json = await response.json()
  } catch (e) {
    if (signal?.aborted) throw e
    if (timeout.aborted) throw new Error('请求超时，请先刷新确认结果。')
    throw new Error('连接中断，请检查网络后重试。')
  }
  if (!response.ok || !json) {
    const message =
      response.status === 429
        ? '请求较频繁，请稍后再试。'
        : typeof json?.error === 'string'
          ? json.error
          : '暂时无法获取数据，请稍后重试。'
    throw Object.assign(new Error(message), { status: response.status })
  }
  return json
}
