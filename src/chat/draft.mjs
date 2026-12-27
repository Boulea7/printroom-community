import { transferPreferences } from '../task-preferences.mjs'
import { decimal } from '../search-terms.mjs'

// Reuse the user's own text, including the material and any "do not submit"
// instruction. Never guess between two places with the same measurement.
export function boxAxisChoices(question, mm) {
  if (question?.role !== 'user' || question.provider !== 'local' || !Number.isFinite(mm) || mm <= 0) return []
  const raw = question.content
  if (!raw || raw.length >= 2000) return []
  const measurement =
    /([\d０-９零〇一二两三四五六七八九十百千]+(?:[点.．][\d０-９零〇一二三四五六七八九]+)?)\s*(?:毫米|mm|ｍｍ)/gi
  const matches = [...raw.matchAll(measurement)].filter((m) => Number(decimal(m[1].normalize('NFKC'))) === mm)
  if (matches.length !== 1) return []
  const at = matches[0].index
  return ['宽', '深', '高'].map((axis) => ({
    label: axis + ' ' + mm + ' mm',
    message: raw.slice(0, at) + axis + raw.slice(at),
  }))
}

// Page memory only. Never write unsent text, File objects or draft context to browser storage.
export function createDraftBuffer() {
  const threads = new Map()
  let loose = []
  let sequence = 0
  const hasText = (d) => !!(d.text?.trim() || d.heldText?.length)
  const hasFiles = (d) => !!d.file || !!d.uploads?.length
  return {
    park(id, value, temporary = false) {
      if (temporary) return
      if (id) threads.set(id, value)
      else if (
        hasText(value) ||
        value.model ||
        value.unresolved ||
        hasFiles(value) ||
        value.context?.fromSubmit
      ) {
        loose.unshift({ key: ++sequence, value })
      }
    },
    peek(id) {
      return threads.get(id)
    },
    hasText() {
      return [...threads.values()].some(hasText)
    },
    take(id) {
      if (!id) return
      const draft = threads.get(id)
      threads.delete(id)
      return draft
    },
    list() {
      return loose.map(({ key, value }) => ({
        key,
        name: value.file?.name || value.model?.name || value.text?.trim().slice(0, 42) || '打印草稿',
        count: value.uploads?.length || Number(!!(value.model || value.file)),
      }))
    },
    recover(key) {
      const index = loose.findIndex((row) => row.key === key)
      if (index < 0) return
      return loose.splice(index, 1)[0].value
    },
    hasFiles() {
      return loose.some((row) => hasFiles(row.value)) || [...threads.values()].some(hasFiles)
    },
    hasUnsent() {
      return loose.length > 0 || [...threads.values()].some((d) => hasFiles(d) || hasText(d))
    },
    discard(id) {
      if (id) threads.delete(id)
      else {
        threads.clear()
        loose = []
      }
    },
  }
}

function safeMaterials(settings, materials) {
  const ids = settings.materialIds
  if (
    Array.isArray(ids) &&
    !ids.every((id) =>
      materials.some(
        (m) =>
          m.id === id && m.available && (m.rolls == null || m.rolls > 0) && (m.grams == null || m.grams > 0),
      ),
    )
  ) {
    // Mixed palettes are positional. Dropping one colour would change the remaining assignments.
    return { ...settings, materialIds: [] }
  }
  return settings
}

function sameChannel(context, provider = 'local') {
  return (context.provider || 'local') === provider
}

function modelKey(turn) {
  return turn.model?.id || turn.modelId || turn.sourceModel?.id || turn.sourceModelId || undefined
}

export function conversationInput({ messages, context, source, channel, materials = [], until }) {
  const prefix = (until == null ? messages : messages.slice(0, until)).filter((turn, i, path) => {
    if (turn.provider !== channel || turn.missingModel || turn.missingSourceModel) return false
    if (modelKey(turn) !== source?.id) return false
    // An edit that produced B is not a pending instruction when A is selected again.
    // Pair before filtering so a deleted output still identifies the completed edit.
    const reply = path[i + 1]
    if (turn.role !== 'user' || reply?.role !== 'assistant') return true
    const output = reply.model?.id ?? reply.modelId
    return !output || output === source?.id
  })
  const previous = prefix.findLast((turn) => turn.role === 'assistant' && turn.settings)
  const initial = sameChannel(context, channel) && source?.id === context.model?.id
  const merged = safeMaterials({ ...(initial && context.settings), ...previous?.settings }, materials)
  const allowed = ['layerHeight', 'nozzle', 'infill', 'walls', 'copies', 'scale', 'supports', 'materialIds']
  // Explicit {} prevents a local engine from guessing settings from an earlier model.
  const settings = Object.fromEntries(
    Object.entries(merged).filter(([key, value]) => allowed.includes(key) && value != null && value !== ''),
  )
  const history = prefix.slice(-8).map(({ role, content }) => ({ role, content: content.slice(0, 4000) }))
  return { history, settings }
}

export function submissionDraft({ context, entry, original, materials = [] }) {
  const model = entry.model || entry.sourceModel || null
  const same = !!model?.id && model.id === context.model?.id && sameChannel(context, entry.provider)
  const settings = { ...(same && context.settings), ...entry.settings }
  // DraftCard only forwards checked rows. Never reinsert an excluded row from the original form.
  for (const key of Object.keys(original?.settings || {})) {
    if (!Object.hasOwn(entry.settings || {}, key)) delete settings[key]
  }
  const checked = safeMaterials(settings, materials)
  const draft = same && context.draft ? { ...context.draft } : {}
  const preferences = transferPreferences(context)
  if (preferences.private) draft.private = true
  if (preferences.delivery === 'shipping') draft.delivery = 'shipping'
  if (same && (Object.keys(entry.settings || {}).length || checked !== settings || original?.settings))
    draft.durationMin = ''
  return { model, settings: checked, draft }
}

// Regenerating a previous turn should not replace the user's active attachment or unsent draft.
export function resultingModel({ retryTurn, current, generated, source }) {
  return retryTurn ? current : generated || source
}

// Submission fields outlive a route. Only an explicit question may carry them into chat.
// Consume that request even if the user leaves before the lazy chat module has mounted.
export function workspaceTransition(state, page) {
  if (state.page === page) return state
  const { chatDraft, message, fromSubmit, ...initial } = state.initial
  if (page !== 'chat') return { page, initial }
  if (!chatDraft && !message) return { page, initial, chatEntry: {} }

  const entry = {}
  // Keep background order details out of a new design or an unrelated attachment.
  if (
    !chatDraft?.fresh &&
    !chatDraft?.file &&
    ['submit', 'models', 'queue', 'workshop'].includes(state.page)
  ) {
    const { model, settings, draft, delivery } = initial
    Object.assign(entry, { model, settings, draft, delivery, private: initial.private, fromSubmit })
    if (state.page === 'queue') entry.fromQueue = true
    if (model?.source) {
      const { source, ...geometry } = model
      entry.model = geometry
    }
  }
  if (state.page === 'materials' && chatDraft?.materialIds?.length)
    entry.settings = { materialIds: [...chatDraft.materialIds] }
  const hasAttachment = entry.model || chatDraft?.file
  return {
    page,
    initial,
    chatEntry: {
      ...entry,
      private: entry.private === true || entry.draft?.private === true,
      chatDraft: {
        ...chatDraft,
        text: chatDraft?.text || message || '',
        provider: hasAttachment || entry.fromSubmit ? 'local' : chatDraft?.provider || 'local',
      },
    },
  }
}

// A docked panel can display an earlier version or the input file of an edited result.
// Do not substitute that input when the expected generated model has gone missing.
export function previewTarget(messages, preview, dock) {
  if (dock) {
    if (!dock.id) return null
    for (const turn of messages) {
      if (turn.model?.id === dock.id) return turn.model
      if (turn.sourceModel?.id === dock.id) return turn.sourceModel
    }
    return null
  }
  if (preview == null) return null
  const turn = messages.find((item) => item.key === preview)
  if (!turn || turn.missingModel) return null
  return turn.model || (!turn.modelId && turn.sourceModel) || null
}

// Reopening a stored CLI conversation does not authorize forwarding it to an API (or vice versa).
export function restoredChoice(turn) {
  if (turn?.provider !== 'codex') return turn?.provider || 'local'
  return { provider: 'codex', codexMode: turn.codexMode }
}

export function resolvedChoice(choice, codexMode) {
  if (choice?.provider !== 'codex') return choice
  return codexMode && choice.codexMode === codexMode ? 'codex' : ''
}
