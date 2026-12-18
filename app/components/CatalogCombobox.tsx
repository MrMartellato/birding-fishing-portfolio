'use client'

import { useId, useMemo, useState } from 'react'
import { searchCatalog, type CatalogOption, type SearchMode } from './catalog'

type CatalogComboboxProps = {
  id: string
  value: string
  onChange: (value: string) => void
  /** Called when the user picks a suggestion (after onChange with its label) */
  onSelect?: (option: CatalogOption) => void
  options: CatalogOption[]
  searchMode?: SearchMode
  placeholder?: string
  required?: boolean
}

/**
 * Text input with an autocomplete dropdown. Typing filters the catalog;
 * clicking a suggestion (or Enter on a highlighted one) selects it. Any text
 * that isn't in the catalog can still be submitted as-is.
 */
export default function CatalogCombobox({
  id,
  value,
  onChange,
  onSelect,
  options,
  searchMode = 'label',
  placeholder,
  required = false,
}: CatalogComboboxProps) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const listId = useId()

  const suggestions = useMemo(
    () => searchCatalog(options, value, searchMode),
    [options, value, searchMode]
  )

  const showList = open && options.length > 0
  const activeIndex = active >= 0 && active < suggestions.length ? active : -1

  const choose = (option: CatalogOption) => {
    onChange(option.label)
    onSelect?.(option)
    setOpen(false)
    setActive(-1)
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (!open) {
        setOpen(true)
        setActive(suggestions.length > 0 ? 0 : -1)
      } else if (suggestions.length > 0) {
        setActive((prev) => (prev + 1) % suggestions.length)
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (!open) {
        setOpen(true)
        setActive(suggestions.length > 0 ? suggestions.length - 1 : -1)
      } else if (suggestions.length > 0) {
        setActive((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1))
      }
    } else if (e.key === 'Enter') {
      if (showList && activeIndex >= 0) {
        e.preventDefault()
        choose(suggestions[activeIndex])
      }
    } else if (e.key === 'Escape') {
      if (showList) {
        e.preventDefault()
        setOpen(false)
        setActive(-1)
      }
    } else if (e.key === 'Tab') {
      setOpen(false)
    }
  }

  return (
    <div className="relative">
      <input
        id={id}
        type="text"
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList && activeIndex >= 0 ? `${listId}-opt-${activeIndex}` : undefined}
        autoComplete="off"
        spellCheck={false}
        value={value}
        placeholder={placeholder}
        required={required}
        onChange={(e) => {
          onChange(e.target.value)
          setOpen(true)
          setActive(-1)
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          setOpen(false)
          setActive(-1)
        }}
        onKeyDown={handleKeyDown}
        className="w-full px-4 py-2 pr-9 bg-dark-surface border border-pastel-purple/30 rounded-lg text-pastel-blue placeholder-pastel-blue/50 focus:ring-2 focus:ring-pastel-purple focus:border-pastel-purple transition-colors"
      />
      <button
        type="button"
        tabIndex={-1}
        aria-label="Show suggestions"
        onMouseDown={(e) => {
          e.preventDefault()
          setOpen((prev) => !prev)
          setActive(-1)
        }}
        className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-pastel-blue/50 transition-colors hover:bg-dark-surface/80 hover:text-pastel-blue"
      >
        <svg
          className="h-3.5 w-3.5"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {showList && (
        <ul
          id={listId}
          role="listbox"
          className="absolute left-0 right-0 top-full z-30 mt-1 max-h-64 overflow-y-auto rounded-lg border border-pastel-purple/40 bg-[#11162b] shadow-2xl shadow-black/60"
        >
          {suggestions.length === 0 ? (
            <li role="presentation" className="px-3 py-2 text-xs text-pastel-blue/60">
              No matches — keep your own wording, or try a shorter search.
            </li>
          ) : (
            suggestions.map((option, index) => (
              <li
                key={`${option.label}|${option.detail}`}
                id={`${listId}-opt-${index}`}
                role="option"
                aria-selected={index === activeIndex}
                onMouseDown={(e) => {
                  e.preventDefault()
                  choose(option)
                }}
                onMouseEnter={() => setActive(index)}
                className={`flex cursor-pointer items-baseline justify-between gap-3 px-3 py-2 text-sm transition-colors ${
                  index === activeIndex
                    ? 'bg-pastel-purple/25 text-white'
                    : 'text-pastel-blue hover:bg-dark-surface/80'
                }`}
              >
                <span className="truncate">{option.label}</span>
                {option.detail && (
                  <span className="shrink-0 font-mono text-[10px] tracking-wide text-pastel-purple/80">
                    {option.detail}
                  </span>
                )}
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  )
}
