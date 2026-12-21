// Beautiful UI SelectionActions, idle prompt and actions bar · MIT, see ../ui/LICENSE.beautiful-ui
// https://www.beautifului.dev/r/selection-actions.json
// Keep the prompt and quick actions. Real replies belong to the user's conversation.
import { useState } from 'react'
import { ArrowUp, MessageCircle, X } from 'lucide-react'
import { Button } from '../upstream/beautiful/raw/components/atoms/Button'
import { Input } from '../upstream/coss/ui/input'

export default function SelectionActions({ actions, onAction }) {
  const [prompt, setPrompt] = useState('')
  const [expanded, setExpanded] = useState(false)
  const hasPrompt = prompt.trim().length > 0
  const reset = () => {
    setExpanded(false)
    setPrompt('')
  }
  return (
    <div className="mat-context flex w-fit max-w-full items-center justify-center gap-0.5 rounded-full bg-surface p-1 font-sans font-normal text-ink shadow-btn">
      {expanded ? (
        <>
          <div className="flex min-w-0 items-center overflow-hidden transition-[max-width,opacity,transform,translate,scale] duration-400">
            <form
              className="flex h-7 min-w-0 items-center transition-[width] duration-400"
              onSubmit={(event) => {
                event.preventDefault()
                if (hasPrompt) onAction(prompt.trim())
              }}
            >
              <Input
                unstyled
                autoFocus
                value={prompt}
                maxLength={400}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape' && !e.nativeEvent.isComposing) reset()
                }}
                aria-label="对当前配色提问"
                placeholder="想用它打什么？"
                className="h-7 w-full bg-transparent pr-2.5 pl-3 text-[12.5px] text-ink placeholder:text-ink-3"
              />
              <Button
                type="submit"
                variant="primary"
                size="xs"
                aria-label="在对话中继续"
                disabled={!hasPrompt}
              >
                <ArrowUp size={16} />
              </Button>
            </form>
          </div>
          <Button type="button" variant="quiet" size="xs" aria-label="收起问题" onClick={reset}>
            <X size={16} />
          </Button>
        </>
      ) : (
        <>
          <Button variant="quiet" size="xs" type="button" onClick={() => setExpanded(true)}>
            <MessageCircle size={14} />
            自定义提问
          </Button>
          <span className="mx-1 h-4 w-px shrink-0 bg-line-strong" />
          {actions.map((item) => (
            <Button
              key={item.id}
              type="button"
              variant="quiet"
              size="xs"
              onClick={() => onAction(item.action)}
            >
              {item.id}
            </Button>
          ))}
        </>
      )}
    </div>
  )
}
