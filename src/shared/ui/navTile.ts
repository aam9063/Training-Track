import { cx } from './cx'

/** Shared tile style for rail items, bottom-bar items and rail footer buttons. */
export function navTileClass(isActive: boolean, extra?: string) {
  return cx(
    'relative flex flex-col items-center gap-1 rounded-tile text-center text-[11px] font-semibold leading-tight font-stretch-condensed transition-colors',
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
    isActive ? 'bg-accent-surface text-ink' : 'text-ink-muted hover:bg-sunken hover:text-ink',
    extra,
  )
}
