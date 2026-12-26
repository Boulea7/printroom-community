// The composer can hold an unsent attachment from a different branch. Compare
// file IDs, never names, and never substitute the input for an unavailable edit.
export function resultChoice(last, selected, missingId) {
  if (last?.role !== 'assistant' || last.missingModel) return
  const result = last.model || (!last.modelId && !last.missingSourceModel && last.sourceModel)
  if (!result?.id || result.id === selected?.id || result.id === missingId) return
  const dims = (model) => {
    const d = model?.dimensions
    return d?.length === 3 && Array.isArray(d) && d.every(Number.isFinite)
      ? d.map((n) => Number(n.toFixed(2))).join(' × ') + ' mm'
      : '尺寸待核对'
  }
  const before = selected ? dims(selected) : missingId ? '附件不可用' : '未选附件'
  const after = dims(result)
  // Revisions can share both a filename and a bounding box. Show a distinct
  // short ID in that case, including when two IDs share the same prefix.
  let length = 8
  while (selected?.id && result.id.slice(0, length) === selected.id.slice(0, length)) length++
  const ids = [selected, result].map((file) => file?.id && '#' + file.id.slice(0, length))
  return {
    result,
    generated: !!last.model,
    ids,
    before: before === after ? before + ' · ' + ids[0] : before,
    after: before === after ? after + ' · ' + ids[1] : after,
  }
}

// Only permit static workshop deep links. No search terms or other routes.
export function workshopLink(href) {
  return (
    typeof href === 'string' &&
    /^#workshop(?:\?source=(?:local|makerworld)&id=[a-zA-Z0-9_-]{1,96})?$/.test(href)
  )
}

// Only fold the exact server receipt. Retain every other sentence, including
// nonuniform transformations, offline and fit warnings. History, copying,
// quoting, speech and export always use the original complete message.
export function modelEstimate(entry) {
  const { model, modelOperation, content, settings } = entry
  if (!model?.id || !modelOperation || entry.missingModel || !content) return
  const [description, line] = content.split('\n', 2)
  if (!line || !description.endsWith('未加入队列。')) return
  const match =
    /^单件 (\d+(?:\.\d+)? × \d+(?:\.\d+)? × \d+(?:\.\d+)?) mm，(\d+) 份按(?:包围盒|几何)粗估 (\d+) 分钟(?:（暂按单色）)?，不含排队和清台。以切片为准。$/.exec(
      line,
    )
  if (!match || Number(match[2]) !== (settings?.copies ?? 1) || (settings?.scale ?? 100) !== 100) return
  const d = model.dimensions
  if (!Array.isArray(d) || d.length !== 3 || !d.every(Number.isFinite)) return
  if (d.map((n) => Number(n.toFixed(2))).join(' × ') !== match[1]) return
  const receipt = description + '\n' + line
  if (content !== receipt && !content.startsWith(receipt + '\n\n')) return
  const advice = content.slice(receipt.length + 2)
  const heading = {
    tag: '已生成带孔标签（无字）的 STL 草稿，未加入队列。',
    box: '已生成开口盒的 STL 草稿，未加入队列。',
    pad: '已生成圆垫的 STL 草稿，未加入队列。',
  }[modelOperation]
  const canFoldHeading = heading === description && /未入队|未排队|未加入队列|不入队|尚未入队/.test(advice)
  const keepLabel = modelOperation === 'tag' && !advice.includes('无字')
  const title = canFoldHeading ? (keepLabel ? description.replace('，未加入队列。', '。') : '') : description
  const display = [title, advice].filter(Boolean).join('\n\n')
  return {
    receipt,
    copies: Number(match[2]),
    minutes: Number(match[3]),
    preprocess: (text) => (text === content ? display : text),
  }
}

// coss ui chat/lib/split-chat-message-preview (MIT, src/ui/LICENSE.coss).
// Keep CJK runs intact even if an early space occurs before a long paragraph.
export function splitChatMessagePreview(text, maxPreviewLength = 500) {
  if (text.length <= maxPreviewLength) return { preview: text, remainder: null }
  const limit = Math.max(1, Math.floor(maxPreviewLength))
  const paragraphBreak = text.lastIndexOf('\n\n', limit)
  let splitAt = limit
  if (paragraphBreak > limit / 2) splitAt = paragraphBreak
  else {
    for (let index = limit; index > limit / 2; index--) {
      if (/\s/u.test(text[index] ?? '')) {
        splitAt = index
        break
      }
    }
  }
  if (typeof Intl.Segmenter === 'function') {
    const segments = new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)
    for (const { index, segment } of segments) {
      if (index + segment.length > splitAt) {
        splitAt = index || segment.length
        break
      }
    }
  } else if (/^[\uDC00-\uDFFF]$/u.test(text[splitAt] ?? '')) {
    splitAt = splitAt === 1 ? 2 : splitAt - 1
  }
  return {
    preview: text.slice(0, splitAt).trimEnd(),
    remainder: text.slice(splitAt).trimStart() || null,
  }
}
