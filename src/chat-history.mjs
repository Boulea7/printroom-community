import { pickLibrary } from './chat/model-search.mjs'

// The default store is browser-local. Never persist file contents, URLs, unsubmitted drafts,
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

const validOrder = (value) => Number.isSafeInteger(value) && value >= 0
const projectName = (value) => safeText(value, 32).replace(/\s+/gu, ' ').trim()

// Only branches with the same discarded prefix still share a root after trimming.
function samePrefix(active, other, count) {
  for (let i = 0; i < count; i++) {
    const a = active[i],
      b = other[i]
    if (
      !a ||
      !b ||
      a.role !== b.role ||
      a.content !== b.content ||
      a.revisionId !== b.revisionId ||
      a.provider !== b.provider ||
      a.codexMode !== b.codexMode ||
      (a.model?.id ?? a.modelId ?? null) !== (b.model?.id ?? b.modelId ?? null) ||
      (a.sourceModel?.id ?? a.sourceModelId ?? null) !== (b.sourceModel?.id ?? b.sourceModelId ?? null)
    )
      return false
  }
  return true
}

// A revision of an earlier turn may shorten the active path. Align the retained
// window only for newly generated siblings. On disk each path should already
// be bounded; an oversized stored sibling must never shorten active history.
function retainedOffset(active, paths) {
  let offset = Math.max(0, active.length - maxMessages)
  if (!Array.isArray(paths)) return offset
  for (const path of paths.slice(-8)) {
    if (!validOrder(path?.order) || !Array.isArray(path.messages)) continue
    const other = path.messages
    const start = other.length - maxMessages
    if (start <= offset || start % 2 !== 0 || start > active.length - 2 || !samePrefix(active, other, start))
      continue
    // Ignore longer continuations without a selectable sibling in the window.
    for (let i = start; i < active.length - 1; i += 2) {
      if ((active[i]?.revisionId ?? 0) === (other[i]?.revisionId ?? 0)) continue
      if (
        [active, other].every(
          (turns) =>
            turns[i]?.role === 'user' &&
            turns[i + 1]?.role === 'assistant' &&
            validOrder(turns[i].revisionId ?? 0),
        ) &&
        samePrefix(active, other, i)
      )
        offset = start
      break
    }
  }
  return offset
}

function modelTitle(messages) {
  const [first, result] = messages
  // Use the saved result, not a guessed dimension in a self-corrected prompt.
  // Only the first exchange labels a topic. Earlier versions keep their title.
  if (first.content.length > 18 && result?.modelId && result.modelOperation) {
    const shape = { box: '收纳盒', pad: '圆垫', tag: '带孔标签', edit: '模型调整' }[result.modelOperation]
    const receipt = /^已[^\n]+未加入队列。\n单件 (\d+(?:\.\d+)? × \d+(?:\.\d+)? × \d+(?:\.\d+)?) mm，/.exec(
      result.content,
    )
    if (shape && receipt) return shape + ' · ' + receipt[1] + ' mm'
  }
}

function autoTitle(messages) {
  return (
    modelTitle(messages) ||
    messages[0].content
      .slice(0, 32)
      .replace(/[\uD800-\uDBFF]$/, '')
      .trim() ||
    '未命名对话'
  )
}

function measuredDimensions(size) {
  if (!Array.isArray(size) || size.length !== 3 || !size.every((n) => Number.isFinite(n) && n > 0)) return
  const rounded = size.map((n) => Number(n.toFixed(2)))
  if (!rounded.includes(0)) return rounded
}

function shortId(id) {
  return reference(id) && id.length >= 8 ? '#' + id.slice(0, 8) : ''
}

// Build a transient index from the signed-in user's live list only. History
// keeps IDs, never filenames, measured sizes, or model data. Prefer a real
// attachment to an earlier question merely proposing the same dimensions.
function matchingFiles(models, query) {
  const safe = []
  for (const model of models || []) {
    if (!reference(model?.id) || typeof model.name !== 'string' || !model.name) continue
    const name = safeText(model.name, 255)
    const format = typeof model.format === 'string' ? model.format : ''
    const rounded = measuredDimensions(model.dimensions)
    const dimensions = rounded && model.dimensions
    const size = dimensions && dimensions.join(' × ') + ' mm'
    const modelLabel = [shortId(model.id), size].filter(Boolean).join(' · ')
    const file = { id: model.id, name, format, dimensions, modelLabel }
    safe.push(file)
    // The outline rounds to 0.01 mm, but the library can hold 0.001 mm.
    // Accept either representation as a whole, always show the actual value.
    if (rounded?.some((axis, i) => axis !== dimensions[i])) safe.push({ ...file, dimensions: rounded })
  }
  const hits = new Map()
  for (const { id, name, modelLabel } of pickLibrary(safe, query)) {
    hits.set(id, { snippet: name, ...(modelLabel && { modelLabel }) })
  }
  return hits
}

function fileMatch(files, messages, modelId) {
  if (!files?.size) return
  for (const turn of messages) {
    const match = files.get(turn.modelId) || files.get(turn.sourceModelId)
    if (match) return { ...match, hitKey: turn.key }
  }
  return files.get(modelId)
}

// The saved topic is a stable search key. The header and outline describe
// only the active branch, from resolved library objects, never user text.
export function topicOutline(messages, title, generatedTitle = false) {
  const questions = []
  const family = new Set()
  let last
  let draftCount = 0
  for (const [index, turn] of messages.entries()) {
    if (turn.role !== 'user') continue
    const question = { key: turn.key, text: turn.content || '模型附件' }
    questions.push(question)
    const reply = messages[index + 1]
    if (reply?.role !== 'assistant' || !reply.modelOperation || !(reply.model?.id || reply.modelId)) continue
    const size = reply.model?.dimensions
    const missing = reply.missingModel || !reply.model || (reply.modelId && reply.modelId !== reply.model.id)
    const rounded = !missing && measuredDimensions(size)
    const dimension = rounded ? rounded.join(' × ') + ' mm' : ''
    const label = !missing && shortId(reply.model.id)
    if (label) question.modelLabel = label
    const status = missing ? '模型不可用' : dimension || '尺寸待核'
    question.draft = status
    draftCount += 1
    const id = reply.model?.id ?? reply.modelId
    const parent = reply.sourceModel?.id ?? reply.sourceModelId
    if (draftCount === 1 || (reply.modelOperation === 'edit' && family.has(parent))) family.add(id)
    last = { id, status }
  }
  // A renamed, forked or trimmed topic is never repurposed as a readout.
  let heading = title
  if (generatedTitle && draftCount > 1) {
    const name = family.has(last.id) ? title.split(' · ')[0] + ' · 新稿' : '最新草稿'
    heading = name + ' · ' + last.status
  }
  return { heading, questions }
}

// A preview belongs only to this local, generated result, never its input or printing settings.
export function modelPreview({
  provider,
  model,
  modelId,
  modelOperation,
  missingModel,
  settings,
  previewHex,
}) {
  if (
    provider === 'local' &&
    ['edit', 'box', 'tag', 'pad'].includes(modelOperation) &&
    !missingModel &&
    reference(model?.id ?? modelId) &&
    !(model?.id && modelId && model.id !== modelId) &&
    !settings?.materialIds?.length &&
    typeof previewHex === 'string' &&
    /^#[0-9a-f]{6}$/i.test(previewHex)
  )
    return { previewHex: previewHex.toLowerCase() }
}

function thread(raw, newPaths) {
  if (!reference(raw?.id) || !Array.isArray(raw.messages) || !Number.isFinite(raw.updatedAt)) return null
  const messages = []
  const offset = retainedOffset(raw.messages, newPaths)
  for (const m of raw.messages.slice(offset)) {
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
      ...(validOrder(m.revisionId) && { revisionId: m.revisionId }),
      content: safeText(m.content, 16000),
      provider,
      ...(provider === 'codex' && ['cli', 'api'].includes(m.codexMode) && { codexMode: m.codexMode }),
      ...(localReason && { localReason }),
      ...(localReason && Number.isFinite(m.boxAxisMm) && m.boxAxisMm > 0 && { boxAxisMm: m.boxAxisMm }),
      ...(m.role === 'assistant' && modelPreview(m)),
      ...(m.role === 'assistant' &&
        ['edit', 'box', 'tag', 'pad'].includes(m.modelOperation) && {
          modelOperation: m.modelOperation,
        }),
      warning: safeText(m.warning, 800),
      settings: parameters(m.settings),
      modelId: reference(m.model?.id ?? m.modelId),
      sourceModelId: reference(m.sourceModel?.id ?? m.sourceModelId),
    })
  }
  if (!messages.length) return null
  const alternatives = []
  if (Array.isArray(raw.alternatives)) {
    for (const path of raw.alternatives.slice(-8)) {
      if (
        !validOrder(path?.order) ||
        !Array.isArray(path.messages) ||
        path.messages.length <= offset ||
        path.messages.length - offset > maxMessages ||
        !samePrefix(raw.messages, path.messages, offset)
      )
        continue
      // Process all paths through the same privacy boundary. Never save nested branches.
      const clean = thread({
        id: raw.id,
        ...((offset || raw.titleLocked === true) && { titleLocked: true }),
        updatedAt: raw.updatedAt,
        messages: path.messages.slice(offset),
        modelId: path.modelId,
      })
      if (clean)
        alternatives.push({
          messages: clean.messages,
          modelId: clean.modelId,
          order: path.order,
        })
    }
  }
  const project = projectName(raw.project)
  const title = safeText(raw.title, 80).trim() || autoTitle(messages)
  return {
    id: raw.id,
    ...((offset || raw.titleLocked === true) && { titleLocked: true }),
    ...(project && { project }),
    ...(validOrder(raw.versionOrder) && { versionOrder: raw.versionOrder }),
    ...(alternatives.length && { alternatives }),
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

// Cloud copies use the same strict projection in both processes. Keep only
// references and printable settings. Free-form delivery notes stay local.
export function conversationSnapshot(raw) {
  if (!raw || raw.temporary || !Array.isArray(raw.messages)) return null
  const row = thread(raw)
  if (!row) return null
  for (const path of [row, ...(row.alternatives || [])]) {
    for (const m of path.messages) {
      if (m.settings) {
        delete m.settings.notes
        if (!Object.keys(m.settings).length) delete m.settings
      }
    }
  }
  return row
}

// Remember the common ancestor, never the permission to send future changes.
function remoteRef(value) {
  const id = reference(value?.id)
  if (!id || !/^[a-f0-9]{32}$/.test(id) || !Number.isSafeInteger(value.revision) || value.revision < 1)
    return null
  return { id, revision: value.revision }
}

function restore(row, models) {
  if (!row) return null
  const byId = new Map((models || []).filter(Boolean).map((m) => [m.id, m]))
  function resolve(r) {
    const model = byId.get(r.modelId) || null
    const sourceModel = byId.get(r.sourceModelId) || null
    // A null library is still loading. Keep its metadata until the IDs resolve.
    if (!model && models != null) delete r.previewHex
    return {
      ...r,
      model,
      sourceModel,
      missingModel: !!r.modelId && !model,
      missingSourceModel: !!r.sourceModelId && !sourceModel,
    }
  }
  const copy = structuredClone(row)
  return {
    ...resolve(copy),
    messages: copy.messages.map(resolve),
    alternatives: (copy.alternatives || []).map((path) => ({
      ...path,
      messages: path.messages.map(resolve),
    })),
  }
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
      const remote = remoteRef(candidate.remote)
      if (remote) row.remote = remote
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
      for (let i = rows.length - 1; i >= 0 && size > maxChars; i--) {
        const row = rows[i]
        while (size > maxChars && row.alternatives?.length) {
          const paths = row.alternatives
          const oldest = paths.reduce((min, p, j) => (p.order < paths[min].order ? j : min), 0)
          const [path] = paths.splice(oldest, 1)
          size -= JSON.stringify(path).length + (paths.length ? 1 : 0)
        }
      }
      while (size > maxChars && rows.length > 1) {
        size -= JSON.stringify(evict()).length + 1
      }
      while (size > maxChars && rows[0].messages.length > 2) {
        rows[0].titleLocked = true
        const removed = rows[0].messages.splice(0, 2)
        size -= JSON.stringify(removed).length - 1
      }
      rows[0]?.messages.forEach((m, i) => {
        m.key = i
      })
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
    list(query = '', { models = [], project, sort = 'recent', period, kind, previews = false } = {}) {
      if (!valid()) return []
      const fold = (text) => text.normalize('NFKC').toLowerCase()
      const q = fold(query.trim())
      const files = q && matchingFiles(models, q)
      const results = []
      const days = { day: 1, week: 7, month: 30 }[period]
      const time = now()
      const from = Number.isInteger(days) ? time - days * 86400000 : 0
      for (const {
        id,
        title,
        titleLocked,
        updatedAt,
        messages,
        pinned,
        archived,
        project: label,
        modelId,
        private: restricted,
      } of rows) {
        if (project !== undefined && (label || '') !== project) continue
        if (updatedAt <= time - lifetime) continue
        if (updatedAt < from || (kind === 'pinned' && !pinned)) continue
        const hasModel = !!modelId || messages.some((m) => m.modelId || m.sourceModelId)
        if (kind === 'model' && !hasModel) continue
        let hit = !restricted && fileMatch(files, messages, modelId)
        if (q && !hit) {
          for (const message of messages) {
            const normalized = message.content.normalize('NFKC')
            const offset = normalized.toLowerCase().indexOf(q)
            if (offset < 0) continue
            const start = Math.max(0, offset - 16)
            const snippet = (start ? '…' : '') + normalized.slice(start, start + Math.max(90, q.length + 16))
            hit = { hitKey: message.key, snippet }
            break
          }
          if (!hit && !fold(title).includes(q) && !fold(label || '').includes(q)) continue
        }
        results.push({
          id,
          title,
          ...(!titleLocked && title === modelTitle(messages) && { autoModelTitle: true }),
          updatedAt,
          pinned,
          archived,
          count: messages.length,
          ...(hit || { snippet: '' }),
          hasModel,
          // Return only a short text excerpt for the requested card view.
          // Do not attach the private context, model object, or any alternate branch.
          ...(previews &&
            !restricted && {
              preview: safeText(
                messages.findLast((m) => m.content && m.role === 'user' && m.content !== title)?.content ||
                  messages.find((m) => m.content && m.role === 'user')?.content,
                120,
              )
                .replace(/\s+/gu, ' ')
                .trim(),
            }),
          ...(label && { project: label }),
        })
      }
      return results.sort((a, b) =>
        sort === 'oldest'
          ? a.updatedAt - b.updatedAt
          : sort === 'title'
            ? a.title.localeCompare(b.title, 'zh-CN', { numeric: true })
            : Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt,
      )
    },
    get(id, models = []) {
      return valid() ? restore(find(id), models) : null
    },
    snapshot(id) {
      return valid() ? conversationSnapshot(find(id)) : null
    },
    remote(id) {
      return valid() ? remoteRef(find(id)?.remote) : null
    },
    link(id, value) {
      const row = find(id)
      const remote = remoteRef(value)
      if (!valid() || !row || !remote) return false
      // A sync acknowledgement must not cause local eviction.
      const candidate = rows.map((item) => (item.id === id ? { ...item, remote } : item))
      if (JSON.stringify({ owner: key, active, rows: candidate }).length > maxChars) return false
      row.remote = remote
      return persist()
    },
    importConversation(snapshot, value) {
      if (!valid() || snapshot?.temporary) return null
      const remote = remoteRef(value)
      const row = conversationSnapshot({ ...snapshot, id: newId(), updatedAt: now(), archived: false })
      if (!row || !remote) return null
      const original = rows.find(
        (r) => !r.archived && r.remote?.id === remote.id && r.remote.revision === remote.revision,
      )
      if (original) {
        const stored = conversationSnapshot(original)
        const same = { ...row, id: original.id, updatedAt: original.updatedAt }
        if (JSON.stringify(stored) === JSON.stringify(same)) return original.id
      }
      row.remote = remote
      // A later version from another device must not overwrite a tab's
      // in-progress context, attachments, branch selection, or draft buffer.
      const candidate = [row, ...rows]
      if (
        candidate.length > maxThreads ||
        JSON.stringify({ owner: key, active, rows: candidate }).length > maxChars
      ) {
        warning = '本机历史空间不足。请先整理本机对话，再取回。'
        return null
      }
      rows = candidate
      if (persist()) return row.id
      rows = rows.slice(1)
      return null
    },
    current(models = []) {
      return this.get(active, models)
    },
    save(data) {
      if (!valid() || data?.temporary) return null
      const id = reference(data?.id) || newId()
      const prev = find(id)
      const row = thread(
        {
          ...data,
          id,
          pinned: prev?.pinned,
          archived: prev?.archived,
          // A later turn without an order draft must not silently make a private job public.
          private: prev?.private === true || data?.private === true,
          title: data?.title || prev?.title,
          titleLocked:
            !!data?.title ||
            prev?.titleLocked === true ||
            (!!prev && prev.title !== autoTitle(prev.messages)),
          project: prev?.project ?? data?.project,
          alternatives: data?.alternatives ?? prev?.alternatives,
          versionOrder: data?.versionOrder ?? prev?.versionOrder,
          updatedAt: now(),
        },
        data?.alternatives,
      )
      if (!row) return null
      if (prev?.remote) row.remote = prev.remote
      // Never rename a manual, forked or already-trimmed topic on navigation.
      if (
        prev &&
        !row.titleLocked &&
        row.versionOrder !== prev.versionOrder &&
        row.messages[0].role === 'user'
      )
        row.title = autoTitle(row.messages)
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
    // Organizing existing topics must never evict other chats to make room for a label.
    // Commit all selected metadata in one write, including across local-storage conflicts.
    organize(ids, operation, project) {
      if (!valid() || !Array.isArray(ids) || !ids.length || ids.some((id) => !find(id))) return false
      const moving = operation === 'move'
      if (moving ? typeof project !== 'string' : !['pin', 'unpin'].includes(operation)) return false
      const targets = new Set(ids)
      const label = moving ? projectName(project) : ''
      const before = rows
      const candidate = rows.map((row) => {
        if (!targets.has(row.id)) return row
        if (!moving) return { ...row, pinned: operation === 'pin' }
        const next = { ...row }
        if (label) next.project = label
        else delete next.project
        return next
      })
      if (JSON.stringify({ owner: key, active, rows: candidate }).length > maxChars) {
        warning = '本机历史空间不足，未更改任何对话。请先整理历史或缩短项目名。'
        return false
      }
      rows = candidate
      if (persist()) return true
      rows = before
      return false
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
        titleLocked: true,
        private: row.private,
        project: row.project,
        messages,
        modelId,
        updatedAt: now(),
      })
      // Branch creation must never evict the source, even if a large model discussion fills storage.
      if (
        rows.length >= maxThreads ||
        JSON.stringify({
          owner: key,
          active: branch.id,
          rows: [branch, ...rows],
        }).length > maxChars
      ) {
        warning = '请先移除不需要的对话，再创建分支。'
        return null
      }
      rows.unshift(branch)
      active = branch.id
      persist()
      return branch.id
    },
    rename(id, value, project) {
      const row = find(id)
      const title = safeText(value, 80).trim()
      if (!valid() || !row || !title) return false
      if (project !== undefined) {
        if (typeof project !== 'string') return false
        const label = projectName(project)
        if (label) row.project = label
        else delete row.project
      }
      if (project === undefined || title !== row.title) row.titleLocked = true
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
