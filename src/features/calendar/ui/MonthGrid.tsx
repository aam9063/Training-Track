import { useI18n } from '../../../shared/i18n'
import { cx } from '../../../shared/ui'
import { formatWeekday, isSameMonth, monthMatrix, parseIso, weekDays } from '../model/dates'
import type { SessionWithState } from '../model/matching'

export interface MonthGridProps {
  anchor: string
  selected: string
  today: string
  byDate: Map<string, SessionWithState[]>
  onSelect: (date: string) => void
}

function dayNumber(iso: string): number {
  return parseIso(iso).getDate()
}

export function MonthGrid({ anchor, selected, today, byDate, onSelect }: MonthGridProps) {
  const { t, locale } = useI18n()
  const weeks = monthMatrix(anchor)
  const labels = weekDays(anchor)

  return (
    <section aria-label={t('calendar.title')} className="rounded-panel bg-paper p-3 shadow-scene">
      <div className="grid grid-cols-7 gap-1 pb-1 text-center text-[11px] font-medium uppercase tracking-wide text-ink-muted">
        {labels.map((day) => (
          <span key={day} aria-hidden>
            {formatWeekday(day, locale).slice(0, 2)}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {weeks.flat().map((iso) => {
          const sessions = byDate.get(iso) ?? []
          const inMonth = isSameMonth(iso, anchor)
          const isToday = iso === today
          const isSelected = iso === selected
          return (
            <button
              key={iso}
              type="button"
              onClick={() => onSelect(iso)}
              aria-pressed={isSelected}
              aria-label={`${dayNumber(iso)} ${formatWeekday(iso, locale)}`}
              className={cx(
                'flex h-14 flex-col items-center justify-start gap-1 rounded-control p-1.5 text-sm transition-colors sm:h-16',
                'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
                isSelected ? 'bg-accent-surface text-accent-strong' : 'text-ink hover:bg-sunken',
                !inMonth && 'text-ink-muted',
                isToday && !isSelected && 'ring-1 ring-accent',
              )}
            >
              <span className={cx('num text-xs font-semibold', isToday && 'text-accent-strong')}>{dayNumber(iso)}</span>
              <span className="flex flex-wrap items-center justify-center gap-0.5" aria-hidden>
                {sessions.slice(0, 3).map((session) => (
                  <span
                    key={session.id}
                    className={cx(
                      'size-1.5 rounded-full',
                      session.state === 'done' ? 'bg-accent' : session.state === 'missed' ? 'bg-danger' : 'bg-accent-strong',
                    )}
                  />
                ))}
              </span>
            </button>
          )
        })}
      </div>
    </section>
  )
}
