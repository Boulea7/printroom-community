// WebSpeechDictationAdapter exposes a status (including failures with no speech)
// and two streams: final fragments and the replaceable interim phrase.
export const maxLength = 2000

const errors = new Map([
  ['not-allowed', '请允许浏览器使用麦克风后再试。'],
  ['service-not-allowed', '浏览器禁止了语音服务，请检查设置。'],
  ['audio-capture', '未能使用麦克风，请检查输入设备。'],
  ['no-speech', '没有听到声音，请重试。'],
  ['timeout', '已到 60 秒，听写已停止。'],
  ['network', '语音服务连接失败，请检查网络。'],
])

export function captureDictation(active, readText, preview, done) {
  let final = ''
  let closed = false
  let stopping = false

  function abort() {
    try {
      active.cancel()
    } catch {
      // A browser can throw when abort races the native end event.
    }
  }
  function finish(status) {
    if (closed) return
    closed = true
    clearInterval(timer)
    clearTimeout(deadline)
    // Preserve anything added after recording began, e.g. a pasted quote.
    const before = readText()
    const remaining = Math.max(0, maxLength - before.length)
    const text = before + final.slice(0, remaining).replace(/[\uD800-\uDBFF]$/, '')
    const error =
      status.reason === 'error'
        ? errors.get(status.error?.code) || '无法使用语音输入，请检查麦克风权限和浏览器语音服务。'
        : status.reason === 'cancelled'
          ? '语音识别中断，请重试。'
          : ''
    const notice =
      final.length > remaining
        ? '已到 2000 字上限，末尾部分未加入。'
        : final
          ? '已加入识别出的文字，请核对后发送。'
          : error
            ? ''
            : '未识别出文字，请重试。'
    done({ text, error, notice })
  }
  function stop() {
    if (closed || stopping) return
    stopping = true
    active.stop().catch(() => {
      if (closed) return
      finish({ reason: 'error' })
      abort()
    })
  }
  function cancel() {
    if (closed) return
    closed = true
    clearInterval(timer)
    clearTimeout(deadline)
    abort()
  }
  const deadline = setTimeout(() => {
    finish({ reason: 'error', error: { code: 'timeout' } })
    abort()
  }, 60_000)
  const timer = setInterval(() => {
    if (active.status.type === 'ended') finish(active.status)
  }, 150)
  active.onSpeech(({ transcript, isFinal }) => {
    if (closed) return
    if (isFinal) final += transcript
    preview(isFinal ? final : final + transcript)
    if (final.length + readText().length >= maxLength) stop()
  })
  active.onSpeechEnd(({ transcript }) => {
    if (closed) return
    final = transcript
    finish(active.status)
  })
  return { stop, cancel }
}
