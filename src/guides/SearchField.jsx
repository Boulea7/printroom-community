import './SearchField.css'
// Beautiful UI SearchList · controlled input row · https://www.beautifului.dev/r/search-list.json · MIT, see ../ui/LICENSE.beautiful-ui
// Lobe UI src/SearchBar/SearchBar.tsx · MIT, see ../upstream/lobe/LICENSE
import { Kbd } from '../upstream/affect/kbd'
import { useEffect, useRef, useState } from 'react'
import { Input } from '../upstream/coss/ui/input'
import { IconButton } from '../upstream/affect/icon-button'
import { X } from 'lucide-react'
export function SearchField({ query, setQuery, labels, maxLength = 100, className = '', onSearch }) {
  const inputReference = useRef(null)
  const [showTag, setShowTag] = useState(true)
  const handleFocus = () => setShowTag(false)
  const handleBlur = () => setShowTag(true)
  const handleChange = (event) => setQuery(event.target.value)
  useEffect(() => {
    function focusSearch(e) {
      if (
        e.key !== '/' ||
        e.metaKey ||
        e.altKey ||
        e.ctrlKey ||
        e.defaultPrevented ||
        e.isComposing ||
        e.repeat
      )
        return
      if (
        e.target?.isContentEditable ||
        e.target?.closest?.('input,textarea,select,[role=combobox],[role=dialog],[role=listbox],[role=menu]')
      )
        return
      if (document.querySelector('[aria-modal=true]') || !inputReference.current?.getClientRects().length)
        return
      e.preventDefault()
      inputReference.current.focus()
      inputReference.current.select()
    }
    document.addEventListener('keydown', focusSearch)
    return () => document.removeEventListener('keydown', focusSearch)
  }, [])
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
        ref={inputReference}
        aria-keyshortcuts="/"
        onBlur={handleBlur}
        onFocus={handleFocus}
        type="search"
        unstyled
        maxLength={maxLength}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing && onSearch) {
            e.preventDefault()
            onSearch(query)
          }
          if (e.key === 'Escape' && query && !e.nativeEvent.isComposing) {
            e.preventDefault()
            setQuery('')
          }
        }}
        value={query}
        onChange={handleChange}
        placeholder={labels.placeholder}
        aria-label={labels.ariaLabel}
        className="min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none placeholder:text-ink-3"
      />
      {showTag && !query && <Kbd keys="/" aria-hidden className="pr-search-shortcut" />}
      {query && (
        <IconButton
          label="清空搜索"
          icon={<X size={14} />}
          size="sm"
          onClick={() => {
            setQuery('')
            inputReference.current?.focus()
          }}
        />
      )}
    </div>
  )
}
