// Beautiful UI SegmentedControl · https://www.beautifului.dev/r/segmented-control.json · MIT, see ../ui/LICENSE.beautiful-ui
'use client'

/** Segmented control — equal-width segments, sliding thumb. */
import './SegmentedControl.css'
// Filters retain independent focus and pressed state even inside forms.
export function SegmentedControl({ options, value, onChange, label, className = '', disabled = false }) {
  if (!options.length) return null
  const index = options.indexOf(value)
  return (
    <div
      className={`pr-segments bui-theme relative inline-grid select-none rounded-full bg-line/60 p-0.5 ${className}`}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0,1fr))` }}
      role="group"
      aria-label={label}
    >
      <span
        aria-hidden
        hidden={index < 0}
        className="pr-segments-thumb absolute inset-y-0.5 rounded-full bg-surface shadow-hairline
          transition-transform duration-200"
        style={{
          width: `calc((100% - 4px) / ${options.length})`,
          left: 2,
          transform: `translateX(${index * 100}%)`,
          transitionTimingFunction: 'cubic-bezier(0.23, 1, 0.32, 1)',
        }}
      />
      {options.map((opt) => (
        <button
          key={opt}
          type="button"
          disabled={disabled}
          aria-pressed={opt === value}
          onClick={() => onChange(opt)}
          className={`relative z-10 rounded-full px-3 text-[13px] font-medium
            transition-colors duration-150
            ${opt === value ? 'text-ink' : 'text-ink-3 hover:text-ink-2'}`}
        >
          {opt}
        </button>
      ))}
    </div>
  )
}
