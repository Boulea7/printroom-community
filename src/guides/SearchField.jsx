import './SearchField.css'
// Beautiful UI SearchList · controlled input row · https://www.beautifului.dev/r/search-list.json · MIT, see ../ui/LICENSE.beautiful-ui
import { useRef } from 'react'
import { Input } from '../upstream/coss/ui/input'
import { Button } from '../upstream/beautiful/raw/components/atoms/Button'
export function SearchField({ query, setQuery, labels, maxLength = 100, className = '' }) {
  const ref = useRef(null)
  return (
    <div
      className={
        className +
        ' pr-search-field flex h-10 items-center gap-2 border-b border-line px-3 transition-colors duration-100 hover:bg-hover'
      }
    >
      <svg
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="var(--ink-3)"
        strokeWidth="2"
        strokeLinecap="round"
        className="shrink-0"
      >
        <circle cx="11" cy="11" r="7" />
        <path d="M21 21l-4.3-4.3" />
      </svg>
      <Input
        ref={ref}
        type="search"
        unstyled
        maxLength={maxLength}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && query) {
            e.preventDefault()
            setQuery('')
          }
        }}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={labels.placeholder}
        aria-label={labels.ariaLabel}
        className="min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none placeholder:text-ink-3"
      />
      {query && (
        <Button
          variant="quiet"
          size="xs"
          aria-label="清空搜索"
          type="button"
          onClick={() => {
            setQuery('')
            ref.current?.focus()
          }}
          className="flex size-6 p-0 items-center justify-center rounded-full text-ink-3
                transition-colors duration-100 hover:bg-line/70 hover:text-ink"
          style={{ animation: 'fade-in 150ms ease-out both' }}
        >
          <svg
            width="11"
            height="11"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
          >
            <path d="M18 6L6 18M6 6l12 12" />
          </svg>
        </Button>
      )}
    </div>
  )
}
