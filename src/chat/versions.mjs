// Keep a bounded set of complete paths. Prefixes share references in memory only.
// The history store sanitizes each path independently before serialization.
const versionLimit = 8

export function versionState(row) {
  return {
    versionOrder: row?.versionOrder ?? 0,
    alternatives: row?.alternatives?.filter((path) => Number.isSafeInteger(path.order)) || [],
  }
}

function currentPath(state, messages, modelId) {
  return { messages, modelId, order: state.versionOrder }
}

export function branchFrom(state, messages, modelId, at, question, answer) {
  const paths = [...state.alternatives, currentPath(state, messages, modelId)]
  const versionOrder = Math.max(...paths.map((p) => p.order)) + 1
  if (!Number.isSafeInteger(versionOrder)) throw Error('版本数量已达上限，请新建对话。')
  return {
    messages: [
      ...messages.slice(0, at),
      { ...question, key: at, revisionId: versionOrder },
      { ...answer, key: at + 1, revisionId: versionOrder },
    ],
    state: { versionOrder, alternatives: paths.slice(-versionLimit) },
  }
}

function matchingTurn(a, b) {
  return (
    a &&
    b &&
    a.role === b.role &&
    a.content === b.content &&
    a.revisionId === b.revisionId &&
    a.provider === b.provider &&
    a.codexMode === b.codexMode &&
    (a.model?.id ?? a.modelId ?? null) === (b.model?.id ?? b.modelId ?? null) &&
    (a.sourceModel?.id ?? a.sourceModelId ?? null) === (b.sourceModel?.id ?? b.sourceModelId ?? null)
  )
}

// Like a branch picker, show siblings at their first differing turn only.
// A nested edit belongs to its parent and must not appear as another root answer.
export function versionOptions(state, messages, index) {
  if (!state.alternatives.length || !messages[index]) return null
  const at = messages[index].role === 'assistant' ? index - 1 : index
  if (at < 0 || messages[at]?.role !== 'user' || messages[at + 1]?.role !== 'assistant') return null
  const siblings = new Map()
  const active = messages[at].revisionId ?? 0
  for (const path of state.alternatives) {
    const other = path.messages
    if (other[at]?.role !== 'user' || other[at + 1]?.role !== 'assistant') continue
    const id = other[at].revisionId ?? 0
    if (id === active) continue
    let i = 0
    while (i < at && matchingTurn(messages[i], other[i])) i++
    if (i === at) siblings.set(id, path)
  }
  if (!siblings.size) return null
  const changed = [...siblings.values()].some(
    ({ messages: other }) => other[at].content !== messages[at].content,
  )
  if (changed !== (index === at)) return null
  const keys = [...siblings.keys(), active].sort((a, b) => a - b)
  const cursor = keys.indexOf(active)
  return {
    index: cursor + 1,
    count: keys.length,
    at,
    // The active slot reads the live messages. Keep sibling identity for a guarded commit.
    paths: keys.map((key) => siblings.get(key) ?? null),
    prev: siblings.get(keys[cursor - 1]),
    next: siblings.get(keys[cursor + 1]),
  }
}

export function switchVersion(state, messages, modelId, path) {
  return {
    versionOrder: path.order,
    alternatives: [...state.alternatives.filter((p) => p !== path), currentPath(state, messages, modelId)],
  }
}

// Resolve both sides against one library snapshot, keeping the original path
// object for switchVersion and its identity check.
export function resolveVersionModels(messages, byId) {
  return messages.map((turn) => {
    const item = byId.get(turn.model?.id ?? turn.modelId)
    const source = byId.get(turn.sourceModel?.id ?? turn.sourceModelId)
    return {
      ...turn,
      model: item,
      sourceModel: source,
      modelId: turn.model?.id ?? turn.modelId,
      sourceModelId: turn.sourceModel?.id ?? turn.sourceModelId,
      missingModel: !item && !!(turn.model || turn.modelId),
      missingSourceModel: !source && !!(turn.sourceModel || turn.sourceModelId),
    }
  })
}
