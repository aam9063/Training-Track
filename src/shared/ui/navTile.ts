import { cx } from './cx'

/** Shared tile style for rail items, bottom-bar items and rail footer buttons. */
export function navTileClass(isActive: boolean, extra?: string) {
  return cx(
    'relative flex flex-col items-center gap-1 rounded-nav text-center text-[11px] font-medium leading-tight font-stretch-condensed transition-colors',
    isActive ? 'bg-accent-surface text-accent-strong' : 'text-ink-muted hover:bg-sunken hover:text-ink',
    extra,
  )
}
