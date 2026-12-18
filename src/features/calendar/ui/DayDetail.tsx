import { Link } from 'react-router-dom'
import { useI18n } from '../../../shared/i18n'
import { cx } from '../../../shared/ui'
import { formatWeekdayLongDay } from '../model/dates'
import type { ActivitySummary, SessionWithState } from '../model/matching'
import { doneLabel, sportKey, stateWord, stepRows } from '../model/sessionView'
import { useLongPress } from '../model/useLongPress'

export interface DayDetailProps {
  date: string
  today: string
  sessions: SessionWithState[]
  extraActivities: ActivitySummary[]
  /** Push to the intervals.icu calendar: null while the connection is unknown. */
  intervalsConnected: boolean | null
  pushingId: string | null
  canPush: boolean
  onPush: (session: SessionWithState) => void
  /** Long press (or the keyboard move button) starts moving a session to another day. */
  onStartMove: (session: SessionWithState) => void
}

const buttonBase = cx(
  'flex min-h-14 items-center justify-center rounded-control px-4 text-base font-semibold transition-colors',
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
  'disabled:cursor-not-allowed disabled:opacity-50',
)

function SessionDetail({
  session,
  date,
  today,
  intervalsConnected,
  pushing,
  canPush,
  onPush,
  onStartMove,
}: {
  session: SessionWithState
  date: string
  today: string
  intervalsConnected: boolean | null
  pushing: boolean
  canPush: boolean
  onPush: () => void
  onStartMove: () => void
}) {
  const { t, locale } = useI18n()
  const movable = session.state === 'planned' || session.state === 'missed'
  const press = useLongPress(() => {
    if (movable) onStartMove()
  })
  const rows = stepRows(session.steps ?? [], t, locale)
  const pushable = canPush && intervalsConnected === true && session.state === 'planned' && session.date >= today
  const line = [formatWeekdayLongDay(date, locale), date === today ? t('calendar.todayWord') : null, stateWord(session.state, t)].filter(Boolean).join(' · ')

  return (
    <article className="flex flex-col gap-5" data-session={session.id}>
      <div {...(movable ? press : {})} className={cx('flex select-none flex-col gap-1', movable && 'touch-manipulation')}>
        <p className="text-base text-ink-soft">{line}</p>
        <h3 className="text-4xl font-extrabold tracking-tight text-ink">{session.title}</h3>
        {movable ? (
          <button
            type="button"
            onClick={onStartMove}
            className="sr-only focus:not-sr-only focus:self-start focus:rounded-control focus:px-2 focus:py-1 focus:text-sm focus:text-accent-strong"
          >
            {t('calendar.moveSessionNamed', { title: session.title })}
          </button>
        ) : null}
      </div>

      {rows.length > 0 ? (
        <ul className="border-t-2 border-ink">
          {rows.map((row, index) => (
            <li key={`${row.label}-${index}`} className="flex items-baseline justify-between gap-4 border-b border-line py-4 text-lg">
              <span className="text-ink">{row.label}</span>
              <span className="num shrink-0 text-right text-ink-soft">{row.value}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="border-t-2 border-ink pt-4 text-lg leading-relaxed text-ink-soft">{session.purpose}</p>
      )}

      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={onPush}
          disabled={!pushable || pushing}
          aria-busy={pushing || undefined}
          className={cx(buttonBase, 'bg-accent-strong text-on-accent hover:bg-accent-hover')}
        >
          {pushing ? t('calendar.pushing') : t('calendar.pushToWatch')}
        </button>
        <Link to="/athlete/chat" className={cx(buttonBase, 'border border-line-strong bg-paper text-ink hover:bg-sunken')}>
          {t('calendar.changeInChat')}
        </Link>
      </div>
      {intervalsConnected === false ? <p className="text-sm text-ink-soft">{t('calendar.pushNeedsIntervals')}</p> : null}
      {session.matchedActivityId ? (
        <Link to={`/athlete/activity/${session.matchedActivityId}`} className="text-base font-semibold text-accent-strong underline underline-offset-2">
          {t('calendar.viewFullAnalysis')}
        </Link>
      ) : null}
    </article>
  )
}

/** Mobile day detail: state line, title, step rows, "Enviar al reloj" and "Cambiar en el chat". */
export function DayDetail({ date, today, sessions, extraActivities, intervalsConnected, pushingId, canPush, onPush, onStartMove }: DayDetailProps) {
  const { t, locale } = useI18n()
  return (
    <section aria-label={t('calendar.dayDetail', { date: formatWeekdayLongDay(date, locale) })} className="flex flex-col gap-8">
      {sessions.length === 0 ? (
        <div className="flex flex-col gap-2">
          <p className="text-base text-ink-soft">{[formatWeekdayLongDay(date, locale), date === today ? t('calendar.todayWord') : null].filter(Boolean).join(' · ')}</p>
          <h3 className="text-3xl font-extrabold text-ink">{t('calendar.noSessionsDay')}</h3>
          <Link to="/athlete/chat" className="text-base font-semibold text-accent-strong underline underline-offset-2">
            {t('calendar.emptyAction')}
          </Link>
        </div>
      ) : (
        sessions.map((session) => (
          <SessionDetail
            key={session.id}
            session={session}
            date={date}
            today={today}
            intervalsConnected={intervalsConnected}
            pushing={pushingId === session.id}
            canPush={canPush}
            onPush={() => onPush(session)}
            onStartMove={() => onStartMove(session)}
          />
        ))
      )}
      {extraActivities.length > 0 ? (
        <ul className="flex flex-col divide-y divide-line border-y border-line">
          {extraActivities.map((activity) => (
            <li key={activity.id}>
              <Link to={`/athlete/activity/${activity.id}`} className="flex items-baseline justify-between gap-3 py-4 text-lg text-ink">
                <span className="truncate font-semibold">{activity.name || t(sportKey(activity.sport))}</span>
                <span className="num shrink-0 text-ink-soft">{doneLabel(activity, locale) ?? ''}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      {sessions.length > 0 ? <p className="text-sm text-ink-soft">{t('calendar.longPressHint')}</p> : null}
    </section>
  )
}
