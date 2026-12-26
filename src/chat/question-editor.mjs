// A transfer asks before replacing a draft. A revision must never send a
// file staged for the next question along with an earlier message.
export function editorActions({ busy, staged }, value, original) {
  const canTransfer = !busy && value.trim() !== '' && value.length <= 2000
  return {
    canTransfer,
    canRevise: canTransfer && !staged && value.trim() !== original.trim(),
  }
}

export function revisionAttachment(turn, selected) {
  const file = turn?.model
  if (!file || turn.missingModel) return turn?.modelId ? '原附件已移除' : '不附带模型'
  const parts = [file.name]
  if (file.id) {
    let count = 8
    if (selected?.id && selected.id !== file.id) {
      while (file.id.slice(0, count) === selected.id.slice(0, count)) count++
    }
    parts.push('#' + file.id.slice(0, count))
  }
  const size = file.dimensions
  if (Array.isArray(size) && size.length === 3 && size.every(Number.isFinite))
    parts.push(size.join(' × ') + ' mm')
  return parts.filter(Boolean).join(' · ')
}

// Keep the Lobe textarea and its actions in the message pane, including when
// the keyboard or a pending attachment leaves less than ten lines available.
export function openQuestionEditor(input, stopScroll) {
  const editor = input.closest('.pt-edit')
  const pane = editor.closest('.prc-scroll')
  stopScroll()
  input.focus({ preventScroll: true })
  input.setSelectionRange(input.value.length, input.value.length)
  if (!pane) return

  let width, height
  function fit() {
    const extra = editor.offsetHeight - input.offsetHeight
    const limit = Math.max(48, pane.clientHeight - extra - 18)
    input.style.setProperty('--pt-editor-space', limit + 'px')
    const resized = width !== pane.clientWidth || height !== pane.clientHeight
    width = pane.clientWidth
    height = pane.clientHeight
    const active = input.ownerDocument.activeElement
    if (!editor.contains(active)) return
    if (resized && active === input && input.selectionStart === input.value.length) {
      input.scrollTop = input.scrollHeight
    }

    const viewport = pane.getBoundingClientRect()
    const box = editor.getBoundingClientRect()
    // If even two lines and the toolbar don't fit, keep the caret in view.
    const target = box.height <= viewport.height - 16 ? box : input.getBoundingClientRect()
    const top = target.top - viewport.top - 8
    const bottom = target.bottom - viewport.bottom + 8
    if (top < 0) pane.scrollTop += top
    else if (bottom > 0) pane.scrollTop += bottom
  }
  fit()
  let frame
  const observer = new ResizeObserver(() => {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(fit)
  })
  observer.observe(pane)
  observer.observe(editor)
  return () => {
    cancelAnimationFrame(frame)
    observer.disconnect()
  }
}

// The on-screen keyboard may resize only the visual viewport. The portal
// sits outside the chat column, so its height cannot inherit --chat-screen.
export function watchExpandedEditor(field, viewport = window.visualViewport) {
  const layer = field.closest('[role="dialog"]')
  const panel = field.closest('.pt-question-modal')
  const observer = new ResizeObserver(() => {
    if (field.selectionStart === field.value.length) field.scrollTop = field.scrollHeight
  })
  observer.observe(field)
  function size() {
    if (!layer || !panel || !viewport) return
    const typing = viewport.scale === 1 && window.innerHeight - viewport.height > 110
    layer.style.height = typing ? viewport.height + 'px' : ''
    layer.style.top = typing ? viewport.offsetTop + 'px' : ''
    panel.style.maxHeight = typing ? Math.max(0, viewport.height - 12) + 'px' : ''
  }
  size()
  viewport?.addEventListener('resize', size)
  viewport?.addEventListener('scroll', size)
  return () => {
    observer.disconnect()
    viewport?.removeEventListener('resize', size)
    viewport?.removeEventListener('scroll', size)
  }
}
