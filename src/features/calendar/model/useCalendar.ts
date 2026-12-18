import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CalendarClient } from '../api/calendarClient'
import { addDays, addMonths, isoDate, monthRange, startOfMonth } from './dates'
import { matchSessions, todayIso, type ActivitySummary, type PlannedSession, type SessionWithState } from './matching'

export type CalendarMode = 'week' | 'month'
export type CalendarStatus = 'loading' | 'ready' | 'error'

export interface CalendarDataState {
  mode: CalendarMode
  /** Any day inside the visible week/month. */
  anchor: string
  selected: string
  today: string
  status: CalendarStatus
  error: string | null
  sessions: SessionWithState[]
  byDate: Map<string, SessionWithState[]>
  activitiesByDate: Map<string, ActivitySummary[]>
  movingId: string | null
}

export interface CalendarActions {
  setMode(mode: CalendarMode): void
  select(date: string): void
  goToday(): void
  /** Previous/next week or month, following the current mode. */
  prev(): void
  next(): void
  prevMonth(): void
  nextMonth(): void
  reload(): void
  moveSession(sessionId: string, newDate: string): Promise<boolean>
}

export interface UseCalendarOptions {
  client: CalendarClient | null
  athleteId: string | null
  today?: string
  initialAnchor?: string
  initialMode?: CalendarMode
}

function groupActivities(activities: readonly ActivitySummary[]): Map<string, ActivitySummary[]> {
  const map = new Map<string, ActivitySummary[]>()
  for (const activity of activities) {
    const list = map.get(activity.localDate) ?? []
    list.push(activity)
    map.set(activity.localDate, list)
  }
  return map
}

export function useCalendar(options: UseCalendarOptions): { state: CalendarDataState; actions: CalendarActions } {
  const today = options.today ?? todayIso()
  const [mode, setMode] = useState<CalendarMode>(options.initialMode ?? 'week')
  const [anchor, setAnchor] = useState(options.initialAnchor ?? today)
  const [selected, setSelected] = useState(options.initialAnchor ?? today)
  const [status, setStatus] = useState<CalendarStatus>('loading')
  const [error, setError] = useState<string | null>(null)
  const [sessionsRaw, setSessionsRaw] = useState<PlannedSession[]>([])
  const [activities, setActivities] = useState<ActivitySummary[]>([])
  const [movingId, setMovingId] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const requestRef = useRef(0)
  const monthKey = startOfMonth(anchor)

  useEffect(() => {
    if (!options.client || !options.athleteId) return
    const client = options.client
    const athleteId = options.athleteId
    // The month grid of the anchor always contains the anchor's week, so one range serves the
    // desktop month board and the mobile week strip alike.
    const range = monthRange(monthKey)
    const requestId = ++requestRef.current
    const cacheKey = `tt.calendar.cache.${athleteId}`
    setStatus('loading')
    setError(null)
    client
      .fetchRange(athleteId, range.from, range.to)
      .then((data) => {
        if (requestRef.current !== requestId) return
        setSessionsRaw(data.sessions)
        setActivities(data.activities)
        setStatus('ready')
        try {
          window.localStorage.setItem(cacheKey, JSON.stringify({ from: range.from, to: range.to, sessions: data.sessions, activities: data.activities }))
        } catch {
          // storage unavailable: the offline fallback is skipped
        }
      })
      .catch((err: unknown) => {
        if (requestRef.current !== requestId) return
        try {
          const raw = window.localStorage.getItem(cacheKey)
          if (raw) {
            const cached = JSON.parse(raw) as { from: string; to: string; sessions: PlannedSession[]; activities: ActivitySummary[] }
            if (cached.from === range.from && cached.to === range.to) {
              setSessionsRaw(cached.sessions)
              setActivities(cached.activities)
              setStatus('ready')
              return
            }
          }
        } catch {
          // corrupt cache: fall through to the error state
        }
        setError(err instanceof Error ? err.message : 'calendar load failed')
        setStatus('error')
      })
  }, [monthKey, options.client, options.athleteId, reloadKey])

  const { sessions, byDate } = useMemo(() => {
    const result = matchSessions(sessionsRaw, activities, today)
    return result
  }, [sessionsRaw, activities, today])

  const activitiesByDate = useMemo(() => groupActivities(activities), [activities])

  const goToday = useCallback(() => {
    setAnchor(today)
    setSelected(today)
  }, [today])

  const prev = useCallback(() => {
    setAnchor((current) => (mode === 'week' ? addDays(current, -7) : addMonths(current, -1)))
  }, [mode])

  const next = useCallback(() => {
    setAnchor((current) => (mode === 'week' ? addDays(current, 7) : addMonths(current, 1)))
  }, [mode])

  const prevMonth = useCallback(() => setAnchor((current) => addMonths(current, -1)), [])
  const nextMonth = useCallback(() => setAnchor((current) => addMonths(current, 1)), [])

  const select = useCallback((date: string) => {
    setSelected(date)
    setAnchor(date)
  }, [])

  const reload = useCallback(() => setReloadKey((k) => k + 1), [])

  const moveSession = useCallback(
    async (sessionId: string, newDate: string): Promise<boolean> => {
      const client = options.client
      const athleteId = options.athleteId
      const current = sessionsRaw.find((session) => session.id === sessionId)
      if (!client || !athleteId || !current) return false
      if (current.date === newDate) return true
      const previous = sessionsRaw
      setMovingId(sessionId)
      setSessionsRaw((list) => list.map((s) => (s.id === sessionId ? { ...s, date: newDate } : s)))
      try {
        const updated = await client.rescheduleSession(athleteId, sessionId, newDate)
        setSessionsRaw((list) => list.map((s) => (s.id === sessionId ? updated : s)))
        return true
      } catch (err) {
        setSessionsRaw(previous)
        setError(err instanceof Error ? err.message : 'reschedule failed')
        return false
      } finally {
        setMovingId(null)
      }
    },
    [options.client, options.athleteId, sessionsRaw],
  )

  const state: CalendarDataState = {
    mode,
    anchor,
    selected,
    today,
    status,
    error,
    sessions,
    byDate,
    activitiesByDate,
    movingId,
  }

  const actions: CalendarActions = { setMode, select, goToday, prev, next, prevMonth, nextMonth, reload, moveSession }

  return { state, actions }
}

export function initialAnchorFor(now: Date = new Date()): string {
  return isoDate(now)
}
