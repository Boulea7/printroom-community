// Beautiful UI RecommendationCard · real navigation instead of demo acceptance · https://www.beautifului.dev/r/recommendation-card.json · MIT, see ../ui/LICENSE.beautiful-ui
'use client'

import { useLayoutEffect, useRef, useState } from 'react'
import { Button } from '../upstream/beautiful/raw/components/atoms/Button'
/* ─────────────────────────────────────────────────────────
 * RECOMMENDATION CARD
 * The card holds its shape. Pressing "Alternatives" opens a
 * new drawer listing the other options; picking one promotes
 * it to the recommendation. The primary action confirms.
 * ───────────────────────────────────────────────────────── */

const t = { title: '想从哪里开始？', alternatives: '换个主题', otherOptions: '其他常见问题' }
function Meter({ signal, tone }: { signal: number; tone: string }) {
  return (
    <span className="flex items-end gap-0.5">
      {[0, 1, 2].map((bar) => (
        <span
          key={bar}
          className="w-1 rounded-full transition-colors duration-300"
          style={{ height: 10, background: bar < signal ? tone : 'var(--line-strong)' }}
        />
      ))}
    </span>
  )
}

/* A label that eases to its new width, so a button that becomes its own
 * result (Accept → Accepted) doesn't knock its neighbour sideways. */
function SwapLabel({ children }: { children: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const [width, setWidth] = useState<number>()
  useLayoutEffect(() => {
    // offsetWidth ignores the button's press scale; +1 covers its rounding
    if (ref.current) setWidth(ref.current.offsetWidth + 1)
  }, [children])
  return (
    <span
      className="inline-flex justify-center overflow-x-clip transition-[width] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)]"
      style={{ width }}
    >
      <span
        key={children}
        ref={ref}
        className="shrink-0 whitespace-nowrap"
        style={{ animation: 'fade-in 180ms ease-out both' }}
      >
        {children}
      </span>
    </span>
  )
}

type Option = {
  key: string
  body: string
  short: string
  signal: number
  tone: string
  label: string
  cta: string
}
export default function RecommendationCard({
  options,
  onAction,
}: {
  options: Option[]
  onAction: (key: string) => void
}) {
  const trigger = useRef<HTMLButtonElement>(null)
  const [selected, setSelected] = useState(0)
  const [open, setOpen] = useState(false)

  const active = options[selected]
  const others = options.map((o, i) => ({ o, i })).filter(({ i }) => i !== selected)

  return (
    <div className="w-full guide-recommendation overflow-hidden rounded-card bg-surface shadow-card">
      <div className="primitive-card-pad">
        <span className="text-[14px] font-medium text-ink">{t.title}</span>
        <p
          key={active.key}
          className="mt-1.5 min-h-12 text-[13px] leading-relaxed text-ink-2"
          style={{ animation: 'fade-in 180ms ease-out both' }}
        >
          {active.body}
        </p>
      </div>

      {/* alternatives drawer — a distinctly new section of the card */}
      <div
        inert={!open}
        className="grid transition-[grid-template-rows,opacity] duration-300"
        style={{
          gridTemplateRows: open ? '1fr' : '0fr',
          opacity: open ? 1 : 0,
          transitionTimingFunction: 'cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      >
        <div className="overflow-hidden">
          <div className="border-t border-line bg-surface px-2 py-2">
            <p className="px-1.5 pb-1 text-[11px] font-medium text-ink-3">{t.otherOptions}</p>
            {others.map(({ o, i }) => (
              <button
                key={o.key}
                type="button"
                onClick={() => {
                  setSelected(i)
                  setOpen(false)
                  trigger.current?.focus()
                }}
                className="flex w-full items-center gap-2.5 rounded-control px-1.5 py-1.5
                  text-left transition-colors duration-100 hover:bg-hover"
              >
                <Meter signal={o.signal} tone={o.tone} />
                <span className="min-w-0 flex-1 truncate text-[12.5px] text-ink">{o.short}</span>
                <span className="shrink-0 text-[11px] text-ink-3">{o.label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="primitive-card-footer flex items-center justify-between flex-wrap gap-3 bg-surface">
        <span className="flex items-center gap-2">
          <Meter signal={active.signal} tone={active.tone} />
          <span className="text-[12.5px] font-medium text-ink-2">{active.label}</span>
        </span>

        <span className="-mr-0.5 flex items-center gap-2">
          <Button
            ref={trigger}
            variant="secondary"
            size="sm"
            aria-expanded={open}
            onClick={() => setOpen((current) => !current)}
            className="px-2.5 text-[12.5px]"
          >
            {t.alternatives}
          </Button>
          <Button variant="primary" size="sm" onClick={() => onAction(active.key)} className="text-[12.5px]">
            <SwapLabel>{active.cta}</SwapLabel>
          </Button>
        </span>
      </div>
    </div>
  )
}
