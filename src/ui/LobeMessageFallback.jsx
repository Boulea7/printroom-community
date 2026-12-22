// ChatItem supplies this node to renderMessage. The thread provides its own
// Markdown and editor. If a caller omits the renderer, return React text only.
export default function LobeMessageFallback({ value }) {
  return typeof value === 'string' ? value : null
}
