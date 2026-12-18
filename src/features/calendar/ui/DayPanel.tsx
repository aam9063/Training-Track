import { Link } from 'react-router-dom'
import { useI18n } from '../../../shared/i18n'
import { cx } from '../../../shared/ui'
import { formatDayLongMonth } from '../model/dates'
import type { ActivitySummary, SessionWithState } from '../model/matching'
import { doneLabel, plannedLabel, sportKey, stateWord, stepRows } from '../model/sessionView'

export interface DayPanelProps {
  date: string
  sessions: SessionWithState[]
  /** Activities logged that day that no session claimed. */
  extraActivities: ActivitySummary[]
  activitiesById: ReadonlyMap<string, ActivitySummary>
  /** Analysis summaries by activity id (loaded on demand). */
  summaries: ReadonlyMap<string, string | null>
  className?: string
}

const primaryLink = cx(
  'flex min-h-12 w-full items-center justify-center rounded-control bg-accent-strong px-5 text-base font-semibold text-on-accent transition-colors hover:bg-accent-hover',
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
)

function SessionBlock({
  session,
  activity,
  summary,
}: {
  session: SessionWithState
  activity: ActivitySummary | undefined
  summary: string | null | undefined
}) {
  const { t, locale } = useI18n()
  const planned = plannedLabel(session, locale)
  const done = doneLabel(activity, locale)
  const steps = stepRows(session.steps ?? [], t, locale)
    .map((row) => [row.label, row.value].filter(Boolean).join(' '))
    .join(', ')
  const readout = summary ?? [session.purpose, steps].filter(Boolean).join('. ')

  return (
    <article className="flex flex-col gap-5">
      <h3 className="text-3xl font-extrabold tracking-tight text-ink">{session.title}</h3>
      <dl className="grid grid-cols-2 gap-4 border-y border-line py-4">
        <div className="flex flex-col gap-0.5">
          <dt className="text-sm text-ink-soft">{t('calendar.plannedLabel')}</dt>
          <dd className="num text-2xl font-bold text-ink">{planned ?? '—'}</dd>
        </div>
        <div className="flex flex-col gap-0.5">
          <dt className="text-sm text-ink-soft">{t('calendar.doneLabel')}</dt>
          <dd className="num text-2xl font-bold text-ink">{done ?? '—'}</dd>
        </div>
      </dl>
      {readout ? <p className="text-base leading-relaxed text-ink-soft">{readout}</p> : null}
      {session.matchedActivityId ? (
        <Link to={`/athlete/activity/${session.matchedActivityId}`} className={primaryLink}>
          {t('calendar.viewFullAnalysis')}
        </Link>
      ) : null}
    </article>
  )
}

/** Desktop day card: state line, title, planned vs done, readout and the link to the analysis. */
export function DayPanel({ date, sessions, extraActivities, activitiesById, summaries, className }: DayPanelProps) {
  const { t, locale } = useI18n()
  const first = sessions[0]
  const stateLine = first ? `${formatDayLongMonth(date, locale)} · ${stateWord(first.state, t)}` : formatDayLongMonth(date, locale)

  return (
    <section aria-label={t('calendar.dayDetail', { date: formatDayLongMonth(date, locale) })} className={cx('flex flex-col gap-6 rounded-panel bg-paper p-8 shadow-scene', className)}>
      <p className="text-sm text-ink-soft">{stateLine}</p>
      {sessions.length === 0 && extraActivities.length === 0 ? (
        <div className="flex flex-col gap-3">
          <h3 className="text-2xl font-extrabold text-ink">{t('calendar.noSessionsDay')}</h3>
          <p className="text-base text-ink-soft">{t('calendar.emptyDescription')}</p>
          <Link to="/athlete/chat" className="text-sm font-semibold text-accent-strong underline underline-offset-2 hover:text-accent-hover">
            {t('calendar.emptyAction')}
          </Link>
        </div>
      ) : null}
      {sessions.map((session) => {
        const activity = session.matchedActivityId ? activitiesById.get(session.matchedActivityId) : undefined
        return (
          <SessionBlock
            key={session.id}
            session={session}
            activity={activity}
            summary={session.matchedActivityId ? summaries.get(session.matchedActivityId) : undefined}
          />
        )
      })}
      {extraActivities.length > 0 ? (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold text-ink">{t('calendar.activitiesCount', { count: extraActivities.length })}</h3>
          <ul className="flex flex-col divide-y divide-line border-y border-line">
            {extraActivities.map((activity) => (
              <li key={activity.id}>
                <Link
                  to={`/athlete/activity/${activity.id}`}
                  className="flex items-baseline justify-between gap-3 py-3 text-sm text-ink hover:text-accent-strong"
                >
                  <span className="truncate font-semibold">{activity.name || t(sportKey(activity.sport))}</span>
                  <span className="num shrink-0 text-ink-soft">{doneLabel(activity, locale) ?? ''}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <p className="mt-auto pt-4 text-sm text-ink-soft">{t('calendar.dragHint')}</p>
    </section>
  )
}
