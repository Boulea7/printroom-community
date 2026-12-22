// History is browser-local. Never persist file contents, URLs, unsubmitted drafts,
// credentials, or arbitrary fields returned by providers. Resolve model IDs only
// against the signed-in user's current library.
const prefix = 'printroom:chat:v1:'
const lifetime = 30 * 24 * 3600 * 1000
const maxChars = 750000
const maxThreads = 32
const maxMessages = 80
const generations = new Map()

function ownerKey(id) {
  return typeof id === 'string' && /^[a-f0-9]{32}$/.test(id) ? prefix + id : null
}

function storage(type) {
  try {
    return globalThis[type]
  } catch {
    return null
  }
}

// Invalidate pending async callbacks as well as clearing the current tab.
export function clearChatSession(userId) {
  const key = ownerKey(userId)
  if (!key && userId != null) return
  if (key) generations.delete(key)
  else generations.clear()
  const session = storage('sessionStorage')
  try {
    if (key) session?.removeItem(key)
    else if (session) {
      for (let i = session.length - 1; i >= 0; i--) {
        const name = session.key(i)
        if (name?.startsWith(prefix)) session.removeItem(name)
      }
    }
  } catch {
    return false
  }
  return true
}

function safeText(value, limit) {
  if (typeof value !== 'string') return ''
  // Best effort for pasted secrets. Never treat browser storage as a password vault.
  if (
    /\b(?:bearer\s+|otpauth:|data:[^\s,]*;base64,|sk-[\w-]{16}|gh[pousr]_[\w-]{16}|-----BEGIN [A-Z ]*PRIVATE KEY)|(?:password|api[_ -]?key|token|secret|cookie|authorization|密码|验证码|邀请码|密钥)["']?\s*[:：=]|(?:密码|验证码|邀请码|密钥)(?:是|为|\s+)\s*\S/i.test(
      value,
    )
  )
    return '已省略可能含有敏感信息的内容'
  return value.slice(0, limit)
}

function reference(value) {
  return typeof value === 'string' && /^[\w-]{1,128}$/.test(value) ? value : null
}

function newId() {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16))
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

function parameters(s) {
  if (!s || typeof s !== 'object') return
  const values = {}
  for (const k of ['layerHeight', 'nozzle', 'infill', 'walls', 'copies', 'scale']) {
    if (Number.isFinite(s[k])) values[k] = s[k]
  }
  if (typeof s.supports === 'boolean') values.supports = s.supports
  if (Array.isArray(s.materialIds)) values.materialIds = s.materialIds.slice(0, 16).filter(reference)
  if (s.notes) values.notes = safeText(s.notes, 500)
  if (Object.keys(values).length) return values
}

function thread(raw) {
  if (!reference(raw?.id) || !Array.isArray(raw.messages) || !Number.isFinite(raw.updatedAt)) return null
  const messages = []
  for (const m of raw.messages.slice(-maxMessages)) {
    if (!['user', 'assistant'].includes(m?.role) || typeof m.content !== 'string') continue
    const provider = ['codex', 'claude'].includes(m.provider) ? m.provider : 'local'
    const previous = messages.at(-1)
    // Older clients tagged a locally answered question with the requested remote assistant.
    // Reclassify that question before building any follow-up context, including branches.
    if (m.role === 'assistant' && provider === 'local' && previous?.role === 'user') {
      previous.provider = 'local'
      delete previous.codexMode
    }
    const localReason = provider === 'local' && m.role === 'assistant' && safeText(m.localReason, 240).trim()
    messages.push({
      key: messages.length,
      role: m.role,
      content: safeText(m.content, 16000),
      provider,
      ...(provider === 'codex' && ['cli', 'api'].includes(m.codexMode) && { codexMode: m.codexMode }),
      ...(localReason && { localReason }),
      ...(m.role === 'assistant' &&
        ['edit', 'box', 'tag', 'pad'].includes(m.modelOperation) && { modelOperation: m.modelOperation }),
      warning: safeText(m.warning, 800),
      settings: parameters(m.settings),
      modelId: reference(m.model?.id ?? m.modelId),
      sourceModelId: reference(m.sourceModel?.id ?? m.sourceModelId),
    })
  }
  if (!messages.length) return null
  const title = safeText(raw.title, 80).trim() || messages[0].content.slice(0, 32).trim() || '未命名对话'
  return {
    id: raw.id,
    title,
    updatedAt: raw.updatedAt,
    pinned: raw.pinned === true,
    archived: raw.archived === true,
    // Retain only the privacy preference. No order draft, address or delivery data.
    ...(raw.private === true && { private: true }),
    messages,
    modelId: reference(raw.model?.id ?? raw.modelId),
  }
}

function restore(row, models) {
  if (!row) return null
  const byId = new Map((models || []).filter(Boolean).map((m) => [m.id, m]))
  function resolve(r) {
    const model = byId.get(r.modelId) || null
    const sourceModel = byId.get(r.sourceModelId) || null
    return {
      ...r,
      model,
      sourceModel,
      missingModel: !!r.modelId && !model,
      missingSourceModel: !!r.sourceModelId && !sourceModel,
    }
  }
  const copy = structuredClone(row)
  return { ...resolve(copy), messages: copy.messages.map(resolve) }
}

export function createChatHistory(userId, options = {}) {
  const key = ownerKey(userId)
  const session = key && (options.session ?? storage('sessionStorage'))
  const local = key && (options.local ?? storage('localStorage'))
  const now = options.now || Date.now
  const generation = generations.get(key) ?? Symbol()
  generations.set(key, generation)
  const valid = () => generations.get(key) === generation
  let rows = [],
    active = null,
    persistent = false,
    warning = '',
    last = null
  const failed = '浏览器未能保存历史，本次更改仅在当前页面可用。'
  const conflict = '其他页面已修改历史，请刷新后再操作。'
  const find = (id) => rows.find((item) => item.id === id)

  function load() {
    if (!valid()) return
    if (!key) {
      warning = failed
      return
    }
    try {
      last = local?.getItem(key) ?? null
    } catch {
      last = null
    }
    // A damaged or foreign snapshot cannot stand in for consent. Leave it
    // untouched, and try the current tab before falling back to an empty list.
    if (last !== null) {
      try {
        read(last, true)
        return
      } catch {
        warning = '无法读取本机对话，已切换到当前标签页。'
      }
    }
    try {
      const raw = session?.getItem(key)
      if (raw != null) read(raw, false)
    } catch {
      warning = '无法读取本机对话历史，可以开始新对话。'
    }
  }

  function read(raw, durable) {
    if (raw.length > maxChars) throw Error()
    const data = JSON.parse(raw)
    if (data?.owner !== key || !Array.isArray(data.rows)) throw Error()
    const restored = []
    const seen = new Set()
    const time = now()
    for (const candidate of data.rows.slice(0, maxThreads)) {
      const row = thread(candidate)
      if (!row || row.updatedAt <= time - lifetime || row.updatedAt > time || seen.has(row.id)) continue
      seen.add(row.id)
      restored.push(row)
    }
    rows = restored
    persistent = durable
    const selected = find(data.active)
    active = selected && !selected.archived ? selected.id : null
    if (rows.length !== data.rows.length) persist()
  }

  function persist() {
    if (!valid()) return false
    warning = ''
    // The active thread always survives pruning; evict the oldest unpinned thread first.
    const evict = () => {
      const i = rows.findLastIndex((row) => !row.pinned && row.id !== active)
      const index = i < 0 ? rows.findLastIndex((row) => row.id !== active) : i
      return rows.splice(index, 1)[0]
    }
    if (rows.length > maxThreads) evict()
    const encode = () => JSON.stringify({ owner: key, active, rows })
    let raw = encode()
    if (raw.length > maxChars) {
      // Count lengths once instead of serializing the whole history for each eviction.
      let size = raw.length
      while (size > maxChars && rows.length > 1) {
        size -= JSON.stringify(evict()).length + 1
      }
      while (size > maxChars && rows[0].messages.length > 2) {
        const removed = rows[0].messages.splice(0, 2)
        size -= JSON.stringify(removed).length - 1
      }
      raw = encode()
      warning = '本机历史空间已满，仅保留最近的消息。'
    }
    try {
      const target = persistent ? local : session
      if (!target) throw Error()
      if (persistent && local.getItem(key) !== last) {
        warning = conflict
        return false
      }
      if (!persistent && !rows.length) target.removeItem(key)
      else target.setItem(key, raw)
      if (persistent) last = raw
      return true
    } catch {
      warning = failed
      return false
    }
  }

  load()
  return {
    get persistent() {
      return valid() && persistent
    },
    get warning() {
      return warning
    },
    list(query = '') {
      if (!valid()) return []
      const q = query.normalize('NFKC').trim().toLowerCase()
      const match = (text) => text.normalize('NFKC').toLowerCase().includes(q)
      return rows
        .filter((r) => !q || match(r.title) || r.messages.some((m) => match(m.content)))
        .map(({ id, title, updatedAt, messages, pinned, archived }) => {
          const hit = q && messages.find((m) => match(m.content))
          const start = hit ? Math.max(0, hit.content.normalize('NFKC').toLowerCase().indexOf(q) - 16) : 0
          const snippet = hit ? (start ? '…' : '') + hit.content.slice(start, start + 90) : ''
          return { id, title, updatedAt, pinned, archived, count: messages.length, snippet }
        })
        .sort((a, b) => Number(b.pinned) - Number(a.pinned))
    },
    get(id, models = []) {
      return valid() ? restore(find(id), models) : null
    },
    current(models = []) {
      return this.get(active, models)
    },
    save(data) {
      if (!valid()) return null
      const id = reference(data?.id) || newId()
      const prev = find(id)
      const row = thread({
        ...data,
        id,
        pinned: prev?.pinned,
        archived: prev?.archived,
        // A later turn without an order draft must not silently make a private job public.
        private: prev?.private === true || data?.private === true,
        title: data?.title || prev?.title,
        updatedAt: now(),
      })
      if (!row) return null
      rows = [row, ...rows.filter((r) => r.id !== id)]
      active = id
      persist()
      return id
    },
    select(id) {
      if (!valid() || (id != null && !find(id))) return false
      active = id ?? null
      return persist()
    },
    pin(id, enabled) {
      const row = find(id)
      if (!valid() || !row || typeof enabled !== 'boolean') return false
      row.pinned = enabled
      return persist()
    },
    archive(id, enabled) {
      const row = find(id)
      if (!valid() || !row || typeof enabled !== 'boolean') return false
      row.archived = enabled
      if (enabled && active === id) active = null
      return persist()
    },
    fork(id, untilIndex) {
      const row = find(id)
      if (!valid() || !row) return null
      const index = untilIndex ?? row.messages.length - 1
      if (!Number.isInteger(index) || index < 0 || index >= row.messages.length) return null
      const messages = row.messages.slice(0, index + 1)
      const cut = messages.at(-1)
      const modelId = index === row.messages.length - 1 ? row.modelId : cut.modelId || cut.sourceModelId
      const branch = thread({
        id: newId(),
        title: '分支 · ' + row.title,
        private: row.private,
        messages,
        modelId,
        updatedAt: now(),
      })
      // Branch creation must never evict the source, even if a large model discussion fills storage.
      if (
        rows.length >= maxThreads ||
        JSON.stringify({ owner: key, active: branch.id, rows: [branch, ...rows] }).length > maxChars
      ) {
        warning = '请先移除不需要的对话，再创建分支。'
        return null
      }
      rows.unshift(branch)
      active = branch.id
      persist()
      return branch.id
    },
    rename(id, value) {
      const row = find(id)
      const title = safeText(value, 80).trim()
      if (!valid() || !row || !title) return false
      row.title = title
      return persist()
    },
    remove(id) {
      if (!valid() || !find(id)) return false
      rows = rows.filter((r) => r.id !== id)
      if (id === active) active = null
      return persist()
    },
    clear() {
      rows = []
      active = null
      return persist()
    },
    setPersistent(enable) {
      if (!valid()) return false
      if (typeof enable !== 'boolean') return false
      if (persistent === enable) return true
      try {
        if (!local || local.getItem(key) !== last) {
          warning = local ? conflict : failed
          return false
        }
        if (!enable) {
          local.removeItem(key)
          last = null
          persistent = false
          return persist()
        }
        persistent = true
        if (!persist()) {
          persistent = false
          return false
        }
        try {
          session?.removeItem(key)
        } catch {
          // Do not claim persistence failed when the durable write succeeded.
          warning = '本机已保存，但未能清理当前标签的临时副本。'
        }
        return true
      } catch {
        warning = failed
        return false
      }
    },
  }
}
