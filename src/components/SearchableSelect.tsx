import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'

interface SearchableSelectProps {
  value: string
  options: string[]
  onChange: (value: string) => void
  placeholder?: string
  disabled?: boolean
  emptyText?: string
  ariaLabel?: string
  renderOption?: (option: string) => ReactNode
}

/**
 * Выпадающий список с поиском. Используется для выбора города и станции метро.
 * Значение можно очистить, чтобы пользователь мог выбрать другой вариант.
 */
export function SearchableSelect({
  value,
  options,
  onChange,
  placeholder = 'Начните вводить',
  disabled = false,
  emptyText = 'Ничего не найдено',
  ariaLabel,
  renderOption,
}: SearchableSelectProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false)
        setQuery('')
      }
    }
    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [open])

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase()
    if (!normalized) return options
    return options.filter((option) => option.toLowerCase().includes(normalized))
  }, [options, query])

  const select = (option: string) => {
    onChange(option)
    setOpen(false)
    setQuery('')
  }

  return (
    <div className={`search-select${disabled ? ' is-disabled' : ''}`} ref={rootRef}>
      <input
        aria-label={ariaLabel}
        autoComplete="off"
        disabled={disabled}
        placeholder={value ? undefined : placeholder}
        value={open ? query : value}
        onFocus={() => {
          if (disabled) return
          setOpen(true)
          setQuery('')
        }}
        onChange={(event) => {
          setOpen(true)
          setQuery(event.target.value)
        }}
      />
      {value && !disabled && (
        <button
          className="search-select-clear"
          type="button"
          aria-label="Очистить значение"
          onClick={() => {
            onChange('')
            setQuery('')
            setOpen(false)
          }}
        >
          ×
        </button>
      )}
      {open && !disabled && (
        <div className="search-select-menu" role="listbox">
          {filtered.length === 0 ? (
            <span className="search-select-empty">{emptyText}</span>
          ) : (
            filtered.map((option) => (
              <button
                key={option}
                type="button"
                role="option"
                aria-selected={option === value}
                className={option === value ? 'selected' : ''}
                onClick={() => select(option)}
              >
                {renderOption ? renderOption(option) : option}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  )
}
