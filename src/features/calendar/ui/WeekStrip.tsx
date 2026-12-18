import { useI18n } from '../../../shared/i18n'
import { cx } from '../../../shared/ui'
import { formatWeekday, formatWeekdayLetter, parseIso, weekDays } from '../model/dates'
import type { SessionWithState } from '../model/matching'

export interface WeekStripProps {
  anchor: string
  selected: string
  today: string
  byDate: Map<string, SessionWithState[]>
  onSelect: (date: string) => void
}

/** Mobile week strip: letter, day number and a dot for days with sessions; the selected day is a dark tile. */
export function WeekStrip({ anchor, selected, today, byDate, onSelect }: WeekStripProps) {
  const { t, locale } = useI18n()
  const days = weekDays(anchor)

  return (
    <nav aria-label={t('calendar.weekStrip')} className="flex items-stretch justify-between gap-1 rounded-panel bg-paper p-2 shadow-scene">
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
            aria-current={isToday ? 'date' : undefined}
            aria-label={`${parseIso(iso).getDate()} ${formatWeekday(iso, locale)}${count > 0 ? ` · ${t('calendar.sessionsCount', { count })}` : ''}`}
            className={cx(
              'flex min-h-20 flex-1 flex-col items-center justify-center gap-1 rounded-nav px-1 py-2 transition-colors',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
              isSelected ? 'bg-forest text-on-accent' : 'text-ink hover:bg-sunken',
            )}
          >
            <span className="text-xs font-semibold">{formatWeekdayLetter(iso, locale)}</span>
            <span className={cx('num text-xl font-bold', isToday && !isSelected && 'text-accent-strong')}>{parseIso(iso).getDate()}</span>
            <span aria-hidden className={cx('size-1.5 rounded-full', count === 0 ? 'bg-transparent' : isSelected ? 'bg-accent' : 'bg-accent-strong')} />
          </button>
        )
      })}
    </nav>
  )
}
