// A model change invalidates dimensions, title, notes, time and materials.
// Keep only handoff preferences. Never widen a private draft during transfer.
export function transferPreferences(initial) {
  return {
    private: initial?.private === true || initial?.draft?.private === true,
    delivery:
      initial?.delivery === 'shipping' || initial?.draft?.delivery === 'shipping' ? 'shipping' : 'pickup',
  }
}

// The source citation is visible to the owner in their model library. It
// should never follow the selected geometry into a chat or submission.
export function draftModel(model) {
  if (!model || !Object.hasOwn(model, 'source')) return model
  const { source, ...geometry } = model
  return geometry
}

// Mounting a pristine form isn't a handoff. In particular its generated defaults
// must not override a member's current conversation or its assistant on the next visit.
export function submissionMemory(model, settings, draft, defaults) {
  const changed = Object.entries(settings).some(([key, value]) =>
    key === 'materialIds' ? value.length > 0 : defaults[key] !== value,
  )
  if (
    !model &&
    !draft.private &&
    draft.delivery === 'pickup' &&
    !draft.title &&
    !draft.durationMin &&
    !changed
  )
    return {}
  return { model: draftModel(model), settings, draft }
}

// Carry only the visibly attached draft. Another file starts a new print.
export function chatHandoff(initial, chatDraft, includeDraft) {
  const handoff = { ...transferPreferences(initial), chatDraft }
  if (!includeDraft || chatDraft.file || !initial) return handoff
  return {
    ...handoff,
    model: draftModel(initial.model),
    settings: initial.settings,
    draft: initial.draft,
    fromSubmit: true,
  }
}
