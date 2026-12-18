import { useEffect, useMemo, useState } from 'react'
import { FiChevronLeft, FiChevronRight, FiX } from 'react-icons/fi'
import { Link } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { useI18n } from '../../../shared/i18n'
import { useOnlineStatus } from '../../../shared/hooks/useOnlineStatus'
import { ErrorState, cx } from '../../../shared/ui'
import type { CalendarClient } from '../api/calendarClient'
import { formatMonthName, formatMonthTitle, isSameMonth, startOfWeek, weekDays } from '../model/dates'
import { todayIso, type ActivitySummary, type SessionWithState } from '../model/matching'
import { formatNumber, kmTotals, planWeek } from '../model/sessionView'
import { useCalendar, type CalendarMode } from '../model/useCalendar'
import { DayDetail } from './DayDetail'
import { DayPanel } from './DayPanel'
import { MonthGrid } from './MonthGrid'
import { WeekStrip } from './WeekStrip'

export interface CalendarScreenProps {
  client: CalendarClient | null
  /** Overrides the signed-in athlete (tests). */
  athleteId?: string | null
  today?: string
  initialView?: CalendarMode
}

type Notice = { tone: 'ok' | 'error'; text: string }

const squareButton = cx(
  'flex size-12 items-center justify-center rounded-control border border-line bg-paper text-ink transition-colors hover:bg-sunken',
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
)

const smallIconButton = cx(
  'flex size-10 items-center justify-center rounded-full text-ink-soft transition-colors hover:bg-sunken hover:text-ink',
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
)

export function CalendarScreen({ client, athleteId: athleteProp, today: todayProp, initialView }: CalendarScreenProps) {
  const { t, locale } = useI18n()
  const { user } = useAuth() as { user?: { id?: string } | null }
  const online = useOnlineStatus()
  const athleteId = athleteProp ?? user?.id ?? null
  const today = todayProp ?? todayIso()
  const { state, actions } = useCalendar({ client, athleteId, today, initialMode: initialView ?? 'week' })
  const [notice, setNotice] = useState<Notice | null>(null)
  const [moving, setMoving] = useState<SessionWithState | null>(null)
  const [pushingId, setPushingId] = useState<string | null>(null)
  const [intervalsConnected, setIntervalsConnected] = useState<boolean | null>(null)
  const [summaries, setSummaries] = useState<ReadonlyMap<string, string | null>>(() => new Map())

  const activitiesById = useMemo(() => {
    const map = new Map<string, ActivitySummary>()
    for (const list of state.activitiesByDate.values()) for (const activity of list) map.set(activity.id, activity)
    return map
  }, [state.activitiesByDate])

  const daySessions = state.byDate.get(state.selected) ?? []
  const claimed = new Set(daySessions.map((s) => s.matchedActivityId).filter(Boolean))
  const extraActivities = (state.activitiesByDate.get(state.selected) ?? []).filter((a) => !claimed.has(a.id))

  useEffect(() => {
    if (!client?.fetchIntervalsConnected || !athleteId) return
    let cancelled = false
    client
      .fetchIntervalsConnected(athleteId)
      .then((connected) => {
        if (!cancelled) setIntervalsConnected(connected)
      })
      .catch(() => {
        if (!cancelled) setIntervalsConnected(null)
      })
    return () => {
      cancelled = true
    }
  }, [client, athleteId])

  const matchedIds = daySessions.map((s) => s.matchedActivityId).filter((id): id is string => id !== null)
  const missingSummary = matchedIds.find((id) => !summaries.has(id)) ?? null
  useEffect(() => {
    if (!client?.fetchAnalysisSummary || !athleteId || !missingSummary) return
    let cancelled = false
    client
      .fetchAnalysisSummary(athleteId, missingSummary)
      .catch(() => null)
      .then((summary) => {
        if (!cancelled) setSummaries((current) => new Map(current).set(missingSummary, summary))
      })
    return () => {
      cancelled = true
    }
  }, [client, athleteId, missingSummary])

  const handleMove = (sessionId: string, newDate: string) => {
    setNotice(null)
    setMoving(null)
    void actions.moveSession(sessionId, newDate).then((ok) => {
      setNotice(ok ? { tone: 'ok', text: t('calendar.sessionMoved', { date: newDate }) } : { tone: 'error', text: t('calendar.moveFailed') })
    })
  }

  const handleDayTap = (iso: string) => {
    if (moving) handleMove(moving.id, iso)
    else actions.select(iso)
  }

  const handlePush = (session: SessionWithState) => {
    if (!client?.pushSession) return
    setNotice(null)
    setPushingId(session.id)
    void client
      .pushSession(session.id)
      .then((outcome) => {
        if (outcome.kind === 'ok') setNotice({ tone: 'ok', text: t('calendar.pushDone') })
        else if (outcome.kind === 'not_connected') {
          setIntervalsConnected(false)
          setNotice({ tone: 'error', text: t('calendar.pushNeedsIntervals') })
        } else if (outcome.kind === 'reauth_required') setNotice({ tone: 'error', text: t('calendar.pushReauth') })
        else setNotice({ tone: 'error', text: t('calendar.pushFailed') })
      })
      .finally(() => setPushingId(null))
  }

  const monthSessions = state.sessions.filter((s) => isSameMonth(s.date, state.anchor))
  const monthKm = kmTotals(monthSessions, activitiesById)
  const weekStart = startOfWeek(state.anchor)
  const weekSet = new Set(weekDays(state.anchor))
  const weekSessions = state.sessions.filter((s) => weekSet.has(s.date))
  const weekKm = kmTotals(weekSessions, activitiesById)
  const week = planWeek(weekSessions.length > 0 ? weekSessions : monthSessions, weekStart)
  const isEmpty = state.status === 'ready' && state.sessions.length === 0

  const banner = (
    <>
      {!online ? (
        <p role="status" className="rounded-control bg-sunken px-4 py-2.5 text-sm text-ink-soft">
          {t('calendar.offline')}
        </p>
      ) : null}
      {notice ? (
        <p
          role="status"
          className={cx(
            'rounded-control px-4 py-2.5 text-sm',
            notice.tone === 'ok' ? 'bg-accent-surface text-accent-strong' : 'bg-terracotta-surface text-terracotta',
          )}
        >
          {notice.text}
        </p>
      ) : null}
      {isEmpty ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-control bg-sunken px-4 py-3">
          <div>
            <p className="text-sm font-semibold text-ink">{t('calendar.emptyTitle')}</p>
            <p className="text-sm text-ink-soft">{t('calendar.emptyDescription')}</p>
          </div>
          <Link to="/athlete/chat" className="text-sm font-semibold text-accent-strong underline underline-offset-2">
            {t('calendar.emptyAction')}
          </Link>
        </div>
      ) : null}
    </>
  )

  if (state.status === 'error') {
    return (
      <div className="flex flex-col gap-4 md:rounded-panel md:bg-paper md:p-8 md:shadow-scene">
        <ErrorState title={t('calendar.errorTitle')} description={state.error ?? undefined} onRetry={actions.reload} retryLabel={t('calendar.retry')} />
      </div>
    )
  }

  if (state.status === 'loading' && state.sessions.length === 0 && state.activitiesByDate.size === 0) {
    return (
      <div aria-busy="true" aria-label={t('calendar.loading')} className="flex flex-col gap-3 md:rounded-panel md:bg-paper md:p-8 md:shadow-scene">
        <div className="h-12 w-56 animate-pulse rounded-control bg-sunken" />
        <div className="h-24 animate-pulse rounded-panel bg-sunken" />
        <div className="h-64 animate-pulse rounded-panel bg-sunken" />
      </div>
    )
  }

  return (
    <>
      {/* Mobile */}
      <div className="flex flex-col gap-5 pb-4 md:hidden">
        <header className="flex items-center justify-between gap-3 pt-2">
          <h1 className="text-4xl font-extrabold tracking-tight text-ink">{formatMonthName(state.anchor, locale)}</h1>
          <div role="tablist" aria-label={t('calendar.viewsLabel')} className="flex rounded-full bg-sunken p-1">
            {(['week', 'month'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                role="tab"
                aria-selected={state.mode === mode}
                onClick={() => actions.setMode(mode)}
                className={cx(
                  'min-h-11 rounded-full px-5 text-base font-semibold transition-colors',
                  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
                  state.mode === mode ? 'bg-paper text-ink shadow-scene' : 'text-ink-soft',
                )}
              >
                {mode === 'week' ? t('calendar.viewWeek') : t('calendar.viewMonth')}
              </button>
            ))}
          </div>
        </header>
        <div className="-mt-3 flex items-center gap-1">
          <p className="num min-w-0 flex-1 text-base text-ink-soft">
            {[
              week ? t('calendar.planWeek', { week: week.week, total: week.total }) : null,
              weekKm.plannedKm > 0
                ? t('calendar.kmWeek', { done: formatNumber(weekKm.doneKm, locale), planned: formatNumber(weekKm.plannedKm, locale) })
                : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          <button type="button" onClick={actions.prev} aria-label={t('calendar.previous')} className={smallIconButton}>
            <FiChevronLeft className="size-5" aria-hidden />
          </button>
          <button type="button" onClick={actions.next} aria-label={t('calendar.next')} className={smallIconButton}>
            <FiChevronRight className="size-5" aria-hidden />
          </button>
        </div>

        {banner}

        {moving ? (
          <div role="status" className="flex items-center gap-3 rounded-control bg-forest px-4 py-3 text-on-accent">
            <p className="min-w-0 flex-1 text-sm">
              <span className="font-semibold">{t('calendar.moveBanner')}</span> · {moving.title}
            </p>
            <button type="button" onClick={() => setMoving(null)} className="flex items-center gap-1 text-sm font-semibold underline underline-offset-2">
              <FiX className="size-4" aria-hidden />
              {t('calendar.moveCancel')}
            </button>
          </div>
        ) : null}

        {state.mode === 'week' ? (
          <WeekStrip anchor={state.anchor} selected={state.selected} today={state.today} byDate={state.byDate} onSelect={handleDayTap} />
        ) : (
          <MonthGrid
            variant="compact"
            anchor={state.anchor}
            selected={state.selected}
            today={state.today}
            byDate={state.byDate}
            activitiesById={activitiesById}
            onSelect={handleDayTap}
          />
        )}

        <DayDetail
          date={state.selected}
          today={state.today}
          sessions={daySessions}
          extraActivities={extraActivities}
          intervalsConnected={intervalsConnected}
          pushingId={pushingId}
          canPush={Boolean(client?.pushSession) && online}
          onPush={handlePush}
          onStartMove={setMoving}
        />
      </div>

      {/* Desktop */}
      <div className="hidden gap-3 md:grid lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_360px]">
        <section aria-label={t('calendar.title')} className="flex min-w-0 flex-col gap-5 rounded-panel bg-paper p-6 shadow-scene lg:p-8">
          <header className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <button type="button" onClick={actions.prevMonth} aria-label={t('calendar.previousMonth')} className={squareButton}>
                <FiChevronLeft className="size-5" aria-hidden />
              </button>
              <h2 className="min-w-56 text-center text-3xl font-extrabold tracking-tight text-ink">{formatMonthTitle(state.anchor, locale)}</h2>
              <button type="button" onClick={actions.nextMonth} aria-label={t('calendar.nextMonth')} className={squareButton}>
                <FiChevronRight className="size-5" aria-hidden />
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-base text-ink-soft">
              {monthKm.plannedKm > 0 ? (
                <p className="num">
                  <span className="font-bold text-ink">{t('calendar.kmValue', { value: formatNumber(monthKm.doneKm, locale, 0) })}</span>{' '}
                  {t('calendar.kmPlannedOf', { value: formatNumber(monthKm.plannedKm, locale, 0) })}
                </p>
              ) : null}
              <ul aria-label={t('calendar.legend')} className="flex items-center gap-4">
                <li className="flex items-center gap-2">
                  <span aria-hidden className="size-3.5 rounded-sm bg-accent-strong" />
                  {t('calendar.legendDone')}
                </li>
                <li className="flex items-center gap-2">
                  <span aria-hidden className="size-3.5 rounded-sm border-2 border-accent-strong" />
                  {t('calendar.legendPlanned')}
                </li>
                <li className="flex items-center gap-2">
                  <span aria-hidden className="size-3.5 rounded-sm bg-terracotta" />
                  {t('calendar.legendMissed')}
                </li>
              </ul>
            </div>
          </header>
          {banner}
          <MonthGrid
            variant="board"
            anchor={state.anchor}
            selected={state.selected}
            today={state.today}
            byDate={state.byDate}
            activitiesById={activitiesById}
            movingId={state.movingId}
            onSelect={actions.select}
            onMove={handleMove}
          />
        </section>
        <DayPanel
          date={state.selected}
          sessions={daySessions}
          extraActivities={extraActivities}
          activitiesById={activitiesById}
          summaries={summaries}
        />
      </div>
    </>
  )
}
