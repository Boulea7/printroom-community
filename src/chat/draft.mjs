// Page memory only. Never write unsent text, File objects or draft context to browser storage.
export function createDraftBuffer() {
  const threads = new Map()
  let loose = []
  let sequence = 0
  const hasFiles = (d) => !!d.file || !!d.uploads?.length
  return {
    park(id, value, temporary = false) {
      if (temporary) return
      if (id) threads.set(id, value)
      else if (
        value.text?.trim() ||
        value.model ||
        value.unresolved ||
        hasFiles(value) ||
        value.context?.fromSubmit
      ) {
        loose.unshift({ key: ++sequence, value })
      }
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
  const prefix = (until == null ? messages : messages.slice(0, until)).filter(
    (turn) =>
      turn.provider === channel &&
      !turn.missingModel &&
      !turn.missingSourceModel &&
      modelKey(turn) === source?.id,
  )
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
  if (context.draft?.private || context.private) draft.private = true
  if (same && (Object.keys(entry.settings || {}).length || checked !== settings || original?.settings))
    draft.durationMin = ''
  return { model, settings: checked, draft }
}

// Regenerating a previous turn should not replace the user's active attachment or unsent draft.
export function resultingModel({ retryTurn, current, generated, source }) {
  return retryTurn ? current : generated || source
}
