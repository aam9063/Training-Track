import { useI18n } from '../../../shared/i18n'
import { cx } from '../../../shared/ui'
import { formatWeekday, parseIso, weekDays } from '../model/dates'
import type { SessionWithState } from '../model/matching'

export interface WeekStripProps {
  anchor: string
  selected: string
  today: string
  byDate: Map<string, SessionWithState[]>
  onSelect: (date: string) => void
}

export function WeekStrip({ anchor, selected, today, byDate, onSelect }: WeekStripProps) {
  const { t, locale } = useI18n()
  const days = weekDays(anchor)

  return (
    <nav aria-label={t('calendar.title')} className="flex items-center justify-between gap-1 rounded-panel bg-paper p-1.5 shadow-scene">
      {days.map((iso) => {
        const count = (byDate.get(iso) ?? []).length
        const isSelected = iso === selected
        const isToday = iso === today
        return (
          <button
            key={iso}
            type="button"
            onClick={() => onSelect(iso)}
            aria-pressed={isSelected}
            aria-label={`${parseIso(iso).getDate()} ${formatWeekday(iso, locale)}${count > 0 ? ` · ${t('calendar.sessionsCount', { count })}` : ''}`}
            className={cx(
              'flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 rounded-nav px-1 py-2 text-sm transition-colors',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
              isSelected ? 'bg-accent-surface text-accent-strong' : 'text-ink-soft hover:bg-sunken',
            )}
          >
            <span className="text-[10px] font-medium uppercase text-ink-muted">{formatWeekday(iso, locale).slice(0, 2)}</span>
            <span className={cx('num text-sm font-semibold', isToday && 'text-accent-strong')}>{parseIso(iso).getDate()}</span>
            <span
              aria-hidden
              className={cx('size-1.5 rounded-full', count === 0 ? 'bg-transparent' : isSelected ? 'bg-accent-strong' : 'bg-accent')}
            />
          </button>
        )
      })}
    </nav>
  )
}
