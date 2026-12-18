// Planned vs done matching: a planned session is done when the athlete logged a matching activity.

import { isoDate, parseIso } from './dates'

/** One structured step of a planned session (warm-up, work, recovery…), as stored in `steps`. */
export interface SessionStep {
  kind: string
  durationMin: number | null
  distanceM: number | null
  repeat: number | null
  target: { metric: string; low: number; high: number } | null
  notes: string | null
}

export interface PlannedSession {
  id: string
  planId: string | null
  planTitle: string | null
  planStatus: string | null
  date: string
  sport: string
  title: string
  purpose: string
  durationMin: number
  intensity: string
  status: 'planned' | 'completed' | 'missed' | 'cancelled'
  source: 'ai' | 'library' | 'manual'
  rationale: string | null
  completedActivityId: string | null
  intervalsEventId: string | null
  steps?: SessionStep[]
  /** Start date and length of the session's plan, for "Semana 6 de 14". */
  planStartDate?: string | null
  planWeeks?: number | null
}

export interface ActivitySummary {
  id: string
  sport: string
  name: string
  startedAt: string
  localDate: string
  durationS: number | null
  distanceM: number | null
  source: string
  aiEligible: boolean
}

export type SessionState = 'planned' | 'done' | 'missed' | 'cancelled'

export interface SessionWithState extends PlannedSession {
  state: SessionState
  matchedActivityId: string | null
}

/** Activity duration tolerance around the planned duration for an unlinked match. */
export const DURATION_TOLERANCE = 0.25

function sportCompatible(a: string, b: string): boolean {
  if (a === b) return true
  const endurance = new Set(['running', 'cycling', 'swimming', 'triathlon'])
  return endurance.has(a) && endurance.has(b)
}

export function localDateOf(startedAt: string): string {
  const date = new Date(startedAt)
  return Number.isNaN(date.getTime()) ? startedAt.slice(0, 10) : isoDate(date)
}

export function activityMatches(session: PlannedSession, activity: ActivitySummary): boolean {
  if (activity.localDate !== session.date) return false
  if (!sportCompatible(session.sport, activity.sport)) return false
  const plannedS = session.durationMin * 60
  const actualS = activity.durationS ?? 0
  if (plannedS <= 0 || actualS <= 0) return true
  return Math.abs(actualS - plannedS) / plannedS <= DURATION_TOLERANCE
}

export interface MatchResult {
  sessions: SessionWithState[]
  byDate: Map<string, SessionWithState[]>
}

export function matchSessions(
  planned: readonly PlannedSession[],
  activities: readonly ActivitySummary[],
  todayIso: string,
): MatchResult {
  const used = new Set<string>()
  const sessions: SessionWithState[] = []

  for (const session of planned) {
    let state: SessionState = session.status === 'cancelled' ? 'cancelled' : 'planned'
    let matched: string | null = null

    if (session.completedActivityId) {
      const linked = activities.find((a) => a.id === session.completedActivityId)
      if (linked) {
        matched = linked.id
        used.add(linked.id)
        state = 'done'
      }
    }

    if (!matched && session.status !== 'cancelled') {
      const candidate = activities.find((a) => !used.has(a.id) && activityMatches(session, a))
      if (candidate) {
        matched = candidate.id
        used.add(candidate.id)
        state = 'done'
      }
    }

    if (!matched && session.status !== 'cancelled' && session.date < todayIso) state = 'missed'
    if (session.status === 'completed') state = 'done'

    sessions.push({ ...session, state, matchedActivityId: matched })
  }

  const byDate = new Map<string, SessionWithState[]>()
  for (const session of sessions) {
    const list = byDate.get(session.date) ?? []
    list.push(session)
    byDate.set(session.date, list)
  }
  for (const list of byDate.values()) list.sort((a, b) => a.title.localeCompare(b.title))

  return { sessions, byDate }
}

/** Today as a local ISO day. */
export function todayIso(now: Date = new Date()): string {
  return isoDate(now)
}

export { parseIso }
