import { useMemo, useState } from 'react'
import { FiCalendar, FiChevronLeft, FiChevronRight, FiMessageCircle } from 'react-icons/fi'
import { Link } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { useI18n } from '../../../shared/i18n'
import { useOnlineStatus } from '../../../shared/hooks/useOnlineStatus'
import { Button, EmptyState, ErrorState, Tabs } from '../../../shared/ui'
import type { CalendarClient } from '../api/calendarClient'
import { formatMonthYear, formatWeekday, parseIso, startOfWeek } from '../model/dates'
import { todayIso } from '../model/matching'
import { useCalendar, type CalendarMode } from '../model/useCalendar'
import { DayPanel } from './DayPanel'
import { MonthGrid } from './MonthGrid'
import { WeekBoard } from './WeekBoard'
import { WeekStrip } from './WeekStrip'

export interface CalendarScreenProps {
  client: CalendarClient | null
  /** Overrides the signed-in athlete (tests). */
  athleteId?: string | null
  today?: string
  initialView?: CalendarMode
}

export function CalendarScreen({ client, athleteId: athleteProp, today: todayProp, initialView }: CalendarScreenProps) {
  const { t, locale } = useI18n()
  const { user } = useAuth() as { user?: { id?: string } | null }
  const online = useOnlineStatus()
  const athleteId = athleteProp ?? user?.id ?? null
  const today = todayProp ?? todayIso()
  const { state, actions } = useCalendar({ client, athleteId, today, initialMode: initialView ?? 'week' })
  const [notice, setNotice] = useState<string | null>(null)

  const periodLabel = useMemo(() => {
    if (state.mode === 'month') return formatMonthYear(state.anchor, locale)
    const from = startOfWeek(state.anchor)
    return t('calendar.weekOf', { date: `${parseIso(from).getDate()} ${formatWeekday(from, locale)}` })
  }, [state.mode, state.anchor, locale, t])

  const handleMove = (sessionId: string, newDate: string) => {
    setNotice(null)
    void actions.moveSession(sessionId, newDate).then((ok) => {
      setNotice(ok ? t('calendar.sessionMoved', { date: newDate }) : t('calendar.moveFailed'))
    })
  }

  const daySessions = state.byDate.get(state.selected) ?? []
  const dayActivities = state.activitiesByDate.get(state.selected) ?? []
  const isEmpty = state.status === 'ready' && state.sessions.length === 0

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col gap-3 rounded-panel bg-paper p-4 shadow-scene sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={actions.prev} aria-label={t('calendar.previous')}>
            <FiChevronLeft className="size-5" aria-hidden />
          </Button>
          <h2 className="min-w-40 text-center text-base font-semibold capitalize text-ink sm:min-w-48 sm:text-lg">{periodLabel}</h2>
          <Button variant="ghost" size="sm" onClick={actions.next} aria-label={t('calendar.next')}>
            <FiChevronRight className="size-5" aria-hidden />
          </Button>
          <Button variant="secondary" size="sm" onClick={actions.goToday}>
            {t('calendar.today')}
          </Button>
        </div>
        <Tabs
          label={t('calendar.viewsLabel')}
          value={state.mode}
          onChange={(id) => actions.setMode(id as CalendarMode)}
          items={[
            { id: 'week', label: t('calendar.viewWeek') },
            { id: 'month', label: t('calendar.viewMonth') },
          ]}
        />
      </header>

      {!online ? (
        <p role="status" className="rounded-control bg-sunken px-3 py-2 text-sm text-ink-soft">
          {t('calendar.offline')}
        </p>
      ) : null}

      {notice ? (
        <p role="status" className="rounded-control bg-accent-surface px-3 py-2 text-sm text-accent-strong">
          {notice}
        </p>
      ) : null}

      {state.status === 'error' ? (
        <ErrorState
          title={t('calendar.errorTitle')}
          description={state.error ?? undefined}
          onRetry={actions.reload}
          retryLabel={t('calendar.retry')}
        />
      ) : null}

      {state.status === 'loading' ? (
        <div aria-busy="true" aria-label={t('calendar.loading')} className="flex flex-col gap-3 rounded-panel bg-paper p-4 shadow-scene">
          <div className="h-14 animate-pulse rounded-control bg-sunken" />
          <div className="h-32 animate-pulse rounded-control bg-sunken" />
        </div>
      ) : null}

      {isEmpty ? (
        <EmptyState
          title={t('calendar.emptyTitle')}
          description={t('calendar.emptyDescription')}
          icon={FiCalendar}
          action={
            <Link to="/athlete/chat">
              <Button variant="primary" leadingIcon={<FiMessageCircle className="size-4" aria-hidden />}>
                {t('calendar.emptyAction')}
              </Button>
            </Link>
          }
        />
      ) : null}

      {state.status === 'ready' && !isEmpty ? (
        <>
          {state.mode === 'month' ? (
            <MonthGrid
              anchor={state.anchor}
              selected={state.selected}
              today={state.today}
              byDate={state.byDate}
              onSelect={actions.select}
            />
          ) : (
            <>
              <div className="md:hidden">
                <WeekStrip
                  anchor={state.anchor}
                  selected={state.selected}
                  today={state.today}
                  byDate={state.byDate}
                  onSelect={actions.select}
                />
              </div>
              <WeekBoard
                anchor={state.anchor}
                selected={state.selected}
                today={state.today}
                byDate={state.byDate}
                movingId={state.movingId}
                onSelect={actions.select}
                onMove={handleMove}
              />
            </>
          )}
          <DayPanel
            date={state.selected}
            sessions={daySessions}
            activities={dayActivities}
            movingId={state.movingId}
            onMove={handleMove}
          />
        </>
      ) : null}
    </div>
  )
}
