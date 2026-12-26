// Keep the text seen by the author identical to the text accepted by the server.
// Only role and content are projected. In particular, never serialize a message object.
export const shareLimit = 16000
export const durations = [1, 24, 168]

function maskLine(line) {
  if (
    /(?:Bearer\s+|\b(?:gho|github_pat|AIza)[\w-]{20,}|\b(?:sk-|gh[pousr]_)[\w-]{12,}|otpauth:|PRIVATE KEY|(?:password|api[_ -]?key|token|secret|cookie|authorization|邮箱地址|收件地址|收件人|地址|住址|寄到|寄往|邮寄到|身份证|密码|验证码|邀请码|密钥|用户名|账号|姓名|联系方式|手机号码|电话)\s*["']?\s*[:：=是为\s])/i.test(
      line,
    ) ||
    /(?:我叫|本人姓名|我的名字是|寄往|邮寄地址|收货地址|联系地址|配送地址|发货地址|寄件地址|我的地址|住在).{2,}/.test(
      line,
    ) ||
    /(?:省|市|区|县|镇|街道|小区|大道|大街|胡同|弄|路|街|巷).{0,36}(?:路|街|巷|小区|社区|号楼|\d+\s*[号栋单室])/.test(
      line,
    ) ||
    /(?:\b\d{1,6}\s+[\w .-]{1,48}\s+(?:street|st|road|rd|lane|ln|avenue|ave|drive|dr|blvd)\b)|\.(?:stl|obj|3mf|gcode|bgcode)\b/i.test(
      line,
    )
  )
    return '[已隐藏可能敏感的内容]'
  return line
    .replace(
      /(?:[a-z][\w+.-]{0,24}:\/\/|\/api\/|\/Users\/|\/home\/|\/tmp\/|www\.|[a-z]:\\|data:[a-z]+\/|#shared\?key=)[^\s]+/gi,
      '[已隐藏地址]',
    )
    .replace(/[\w.+%-]{1,128}@[\w.-]{1,253}\.[a-z]{2,}/gi, '[已隐藏邮箱]')
    .replace(/(?<!\d)(?:\+?86[ -]?)?1[3-9]\d[ -]?\d{4}[ -]?\d{4}(?!\d)/g, '[已隐藏手机]')
    .replace(/(?<!\d)(?:\d{1,3}\.){3}\d{1,3}(?::\d{1,5})?(?!\d)/g, '[已隐藏地址]')
    .replace(
      /(?:[mt]_)?(?:[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}|[a-f0-9]{24,})|\b[\w-]{43,}\b/gi,
      '[已隐藏编号]',
    )
}

export function redactShareText(value) {
  return value
    .replace(/[\ud800-\udfff]/gu, '\ufffd')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(
      /-----BEGIN [^-\n]*PRIVATE KEY-----[\s\S]*?(?:-----END [^-\n]*PRIVATE KEY-----|$)/gi,
      '[已隐藏密钥]',
    )
    .split(/\r\n?|\n|\u2028|\u2029/)
    .map(maskLine)
    .join('\n')
    .trim()
}

// Account fields are never included in snapshots. A user may still have typed
// their screen name into an answer or question; mask literal occurrences too.
export function memberShareText(value, username) {
  const clean = redactShareText(value)
  if (!username) return clean
  const escaped = username.replace(/[.*+?^$()|[\]{}\\]/g, '\\$&')
  const name = new RegExp('(?<![a-z0-9_-])' + escaped + '(?![a-z0-9_-])', 'gi')
  return clean.replace(/\[已隐藏[^\]\n]{0,20}\]|[^\[\]\n]+/g, (part) =>
    part.startsWith('[已隐藏') ? part : part.replace(name, '[已隐藏账号]'),
  )
}

function previewTurns(messages) {
  return messages.flatMap(({ role, content }) => {
    if (!['assistant', 'user'].includes(role) || typeof content !== 'string') return []
    const text = redactShareText(content)
    return text ? [{ role, content: text }] : []
  })
}

export function shareOptions(messages, index) {
  if (index != null) {
    const message = messages[index]
    return message?.role === 'assistant' ? { 这条回复: previewTurns([message]) } : {}
  }
  const turns = previewTurns(messages)
  const reply = turns.findLast((m) => m.role === 'assistant')
  return { 完整对话: turns, ...(reply ? { 最近回复: [reply] } : {}) }
}

export function sharingBlocked({ temporary, context, current, rows }) {
  return Boolean(
    temporary || context?.private || context?.draft?.private || rows?.find((r) => r.id === current)?.private,
  )
}

export function previewText(turns) {
  return turns.map(({ role, content }) => (role === 'user' ? '我' : '助手') + '\n' + content).join('\n\n')
}

export function readShareKey(hash) {
  return /^#shared\?key=([a-zA-Z0-9_-]{43})$/.exec(hash)?.[1] ?? ''
}
