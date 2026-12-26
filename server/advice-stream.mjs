// Use the same sentence boundary for previews and the final offline answer.
// A promise about starting the machine must not appear even briefly while offline.
const timingClaim =
  /(?:离线|未连接|未上线|不在线|待机主确认|前方工作量|队列|排队|等待|分钟|立即|马上|立刻|开打|开始打印|开始打|现在.*打印|随时|不用等|无需等|right away|now|immediately|ready)/i
export function offlineAdvice(text) {
  return text
    .split(/(?<=[。！？!?\n])/)
    .filter((part) => !timingClaim.test(part))
    .join('')
}

// Accept only a top-level JSON reply string. Decode escapes only after
// a whole JSON string fragment is present. Don't forward parameters or tool data.
// Some adapters reorder schema keys, so validate any preceding JSON members.
export function replyPreview(connected, emit) {
  let source = ''
  let start = 0
  let cursor = 0
  let sent = 0
  let done = false
  return (delta) => {
    if (done) return
    source += delta
    if (source.length > 65536) {
      done = true
      return
    }
    if (!start) {
      const opening = /[{,][ \t\r\n]*"reply"[ \t\r\n]*:[ \t\r\n]*"/.exec(source)
      if (!opening) {
        if (source.length > 8192) done = true
        return
      }
      const prefix = source.slice(0, opening.index).trim()
      try {
        if (
          opening[0][0] === '{'
            ? prefix
            : !prefix.startsWith('{') || Object.hasOwn(JSON.parse(prefix + '}'), 'reply')
        ) {
          done = true
          return
        }
      } catch {
        done = true
        return
      }
      start = cursor = opening.index + opening[0].length
    }
    // Hold the last unfinished sentence until its punctuation or the closing
    // quote. Multiple sentences in one provider chunk produce only one frame.
    let end = start
    while (cursor < source.length) {
      const c = source[cursor]
      if (c === '"') {
        done = true
        end = cursor
        break
      }
      if (c === '\\') {
        if (cursor + 1 === source.length) break
        cursor += source[cursor + 1] === 'u' ? 6 : 2
        if (source[cursor - 1] === 'n') end = cursor
      } else {
        cursor++
        if (/[。！？!?]/.test(c)) end = cursor
      }
    }
    if (start === end) return
    let text
    try {
      text = JSON.parse('"' + source.slice(start, end) + '"')
    } catch {
      done = true
      return
    }
    start = end
    sent += text.length
    if (sent > 2800 || !text.isWellFormed()) {
      done = true
      return
    }
    const value = connected ? text : offlineAdvice(text)
    if (value) emit(value)
  }
}

const invalid = () => {
  throw new SyntaxError('Invalid advice stream')
}

async function* events(body) {
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let bytes = 0
  let buffer = ''
  let data = []
  for await (const chunk of body) {
    if ((bytes += chunk.byteLength) > 2 * 1024 * 1024) invalid()
    const lines = (buffer + decoder.decode(chunk, { stream: true })).split('\n')
    buffer = lines.pop()
    for (const raw of lines) {
      const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw
      if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''))
      if (line === '' && data.length) {
        const value = data.join('\n')
        data = []
        if (value !== '[DONE]') yield JSON.parse(value)
      }
    }
  }
  decoder.decode()
  invalid() // EOF without an explicit provider completion.
}

export const answerItem = (item) =>
  item?.type === 'message' &&
  (!item.role || item.role === 'assistant') &&
  (!item.phase || item.phase === 'final_answer')

export async function readProviderStream(body, openai, onText) {
  let id, finished, stopped
  let text = ''
  function append(delta) {
    if (typeof delta !== 'string' || text.length + delta.length > 65536 || finished) invalid()
    text += delta
    onText(delta)
  }
  for await (const event of events(body)) {
    if (event.type === 'error') invalid()
    if (openai) {
      if (event.type === 'response.failed' || event.type === 'response.incomplete') invalid()
      if (event.type === 'response.output_item.added' && answerItem(event.item)) {
        if (id != null || !event.item.id) invalid()
        id = event.item.id
      }
      if (
        event.type === 'response.output_text.delta' &&
        id &&
        event.item_id === id &&
        event.content_index === 0
      ) {
        append(event.delta)
      }
      if (event.type === 'response.completed') {
        const answer = event.response?.output?.find(answerItem)
        const final = answer?.content?.find((part) => part.type === 'output_text')?.text
        if (event.response?.status !== 'completed' || (id && answer?.id !== id) || (text && final !== text))
          invalid()
        return JSON.parse(final)
      }
    } else {
      if (event.type === 'content_block_start' && event.content_block?.type === 'text') {
        if (id != null || !Number.isInteger(event.index)) invalid()
        id = event.index
        if (event.content_block.text) append(event.content_block.text)
      }
      if (
        event.type === 'content_block_delta' &&
        id != null &&
        id === event.index &&
        event.delta?.type === 'text_delta'
      ) {
        append(event.delta.text)
      }
      if (event.type === 'content_block_stop' && id != null && id === event.index) finished = true
      if (event.type === 'message_delta' && event.delta?.stop_reason) stopped = event.delta.stop_reason
      if (event.type === 'message_stop') {
        if (!finished || stopped !== 'end_turn') invalid()
        return JSON.parse(text)
      }
    }
  }
}
