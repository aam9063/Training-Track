import { FiActivity } from 'react-icons/fi'
import { Link } from 'react-router-dom'
import { useI18n } from '../../../shared/i18n'
import { EmptyState } from '../../../shared/ui'
import { formatDayMonth, formatWeekday } from '../model/dates'
import type { ActivitySummary, SessionWithState } from '../model/matching'
import { SessionCard } from './SessionCard'

export interface DayPanelProps {
  date: string
  sessions: SessionWithState[]
  activities: ActivitySummary[]
  movingId: string | null
  onMove: (sessionId: string, newDate: string) => void
}

function formatDuration(seconds: number | null): string | null {
  if (!seconds || seconds <= 0) return null
  const minutes = Math.round(seconds / 60)
  return `${minutes} min`
}

function formatDistance(meters: number | null): string | null {
  if (!meters || meters <= 0) return null
  return `${(meters / 1000).toFixed(1)} km`
}

export function DayPanel({ date, sessions, activities, movingId, onMove }: DayPanelProps) {
  const { t, locale } = useI18n()

  return (
    <section aria-label={`${t('calendar.title')} · ${formatDayMonth(date, locale)}`} className="flex flex-col gap-3 rounded-panel bg-paper p-4 shadow-scene">
      <header className="flex items-baseline justify-between gap-2">
        <h3 className="text-base font-semibold text-ink">
          {formatWeekday(date, locale)} {formatDayMonth(date, locale)}
        </h3>
        <span className="text-xs text-ink-muted">{t('calendar.sessionsCount', { count: sessions.length })}</span>
      </header>

      {sessions.length === 0 ? (
        <EmptyState title={t('calendar.noSessionsDay')} description={t('calendar.emptyDescription')} icon={FiActivity} headingLevel={3} />
      ) : (
        <div className="flex flex-col gap-2">
          {sessions.map((session) => (
            <SessionCard key={session.id} session={session} moving={movingId === session.id} onMove={onMove} />
          ))}
        </div>
      )}

      {activities.length > 0 ? (
        <div className="flex flex-col gap-2 border-t border-line pt-3">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
            {t('calendar.activitiesCount', { count: activities.length })}
          </h4>
          <ul className="flex flex-col gap-1.5">
            {activities.map((activity) => {
              const duration = formatDuration(activity.durationS)
              const distance = formatDistance(activity.distanceM)
              return (
                <li key={activity.id}>
                  <Link
                    to={`/athlete/activity/${activity.id}`}
                    className="flex items-center justify-between gap-2 rounded-control bg-raised px-3 py-2 text-sm text-ink hover:bg-sunken focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    <span className="truncate font-medium">{activity.name || t(`chat.sport.${activity.sport as 'running'}`)}</span>
                    <span className="num shrink-0 text-xs text-ink-muted">
                      {[duration, distance].filter(Boolean).join(' · ')}
                    </span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>
      ) : null}
    </section>
  )
}
