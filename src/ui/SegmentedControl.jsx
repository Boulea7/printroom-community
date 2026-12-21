// Adapted from Beautiful UI, components/atoms/SegmentedControl.tsx.
// https://www.beautifului.dev/#segmented-control · MIT, see LICENSE.beautiful-ui
import './SegmentedControl.css'

/** Equal-width filter buttons with a sliding thumb. All choices remain keyboard reachable. */
export function SegmentedControl({ options, value, onChange, label, className = '', disabled = false }) {
  const index = options.indexOf(value)
  if (!options.length) return null
  return (
    <div
      className={`pr-segments ${className}`}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
      role="group"
      aria-label={label}
    >
      {index >= 0 && (
        <span
          aria-hidden="true"
          className="pr-segments-thumb"
          style={{
            width: `calc((100% - 4px) / ${options.length})`,
            left: 2,
            transform: `translateX(${index * 100}%)`,
            transitionTimingFunction: 'cubic-bezier(0.23, 1, 0.32, 1)',
          }}
        />
      )}
      {options.map((opt) => (
        <button
          key={opt}
          type="button"
          aria-pressed={opt === value}
          disabled={disabled}
          onClick={() => onChange(opt)}
        >
          {opt}
        </button>
      ))}
    </div>
  )
}
