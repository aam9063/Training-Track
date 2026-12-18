import { useRef } from 'react'
import type { ComponentType, KeyboardEvent } from 'react'
import { cx } from './cx'

export interface TabItem {
  id: string
  label: string
  icon?: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>
  /** id of the tabpanel this tab controls, if the consumer renders one. */
  controls?: string
}

export interface TabsProps {
  /** Accessible name of the tablist. */
  label: string
  items: TabItem[]
  /** id of the selected tab. */
  value: string
  onChange: (id: string) => void
  className?: string
}

/**
 * Accessible tablist with roving tabindex and automatic activation:
 * ArrowLeft/ArrowRight move and select, Home/End jump to the ends.
 * The selected tab sits on the accent-surface tile.
 */
export function Tabs({ label, items, value, onChange, className }: TabsProps) {
  const refs = useRef<Array<HTMLButtonElement | null>>([])

  const focusAt = (index: number) => {
    const count = items.length
    if (count === 0) return
    const next = ((index % count) + count) % count
    const item = items[next]
    if (!item) return
    onChange(item.id)
    refs.current[next]?.focus()
  }

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const moves: Record<string, number> = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: items.length - 1 }
    const target = moves[event.key]
    if (target === undefined) return
    event.preventDefault()
    focusAt(target)
  }

  return (
    <div role="tablist" aria-label={label} className={cx('flex gap-1 rounded-panel bg-surface p-1.5', className)}>
      {items.map((item, index) => {
        const selected = item.id === value
        const Icon = item.icon
        return (
          <button
            key={item.id}
            ref={(node) => {
              refs.current[index] = node
            }}
            type="button"
            role="tab"
            id={`tab-${item.id}`}
            aria-selected={selected}
            aria-controls={item.controls}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(item.id)}
            onKeyDown={(event) => onKeyDown(event, index)}
            className={cx(
              'flex min-h-11 flex-1 items-center justify-center gap-2 rounded-nav px-3 text-sm font-medium transition-colors',
              selected ? 'bg-accent-surface text-accent-strong' : 'text-ink-muted hover:bg-sunken hover:text-ink',
            )}
          >
            {Icon ? <Icon className="size-4" aria-hidden /> : null}
            {item.label}
          </button>
        )
      })}
    </div>
  )
}
