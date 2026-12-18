// Pure helpers for the plan draft card and the session tiles: first-week summary, plan length in
// weeks and the headline value of a session (distance from its steps, otherwise its duration).

import type { PlanDraft, PlanSessionDraft } from './types'

const DAY_MS = 86_400_000

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function positive(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null
}

/** Total distance of structured steps (distance × repeat), or null when no step has a distance. */
export function stepsDistanceM(steps: unknown): number | null {
  if (!Array.isArray(steps)) return null
  let total = 0
  let any = false
  for (const step of steps) {
    if (!isRecord(step)) continue
    const distance = positive(step.distance_m)
    if (distance === null) continue
    any = true
    total += distance * (positive(step.repeat) ?? 1)
  }
  return any ? total : null
}

export type SessionValue = { unit: 'km'; value: number } | { unit: 'min'; value: number }

/** Headline value of a session: kilometres when its steps carry distances, otherwise minutes. */
export function sessionValue(session: { steps?: unknown; duration_min: number | null }): SessionValue | null {
  const distance = stepsDistanceM(session.steps)
  if (distance !== null) return { unit: 'km', value: distance / 1000 }
  return session.duration_min !== null && session.duration_min > 0 ? { unit: 'min', value: session.duration_min } : null
}

function dayIndex(iso: string): number {
  return Math.floor(Date.parse(`${iso}T00:00:00Z`) / DAY_MS)
}

/** Number of calendar weeks the plan spans (at least 1). */
export function planWeeks(plan: Pick<PlanDraft, 'start_date' | 'end_date'>): number {
  const days = dayIndex(plan.end_date) - dayIndex(plan.start_date) + 1
  return Number.isFinite(days) && days > 0 ? Math.ceil(days / 7) : 1
}

/** Sessions of the first seven days of the plan, in date order. */
export function firstWeekSessions(plan: Pick<PlanDraft, 'start_date' | 'sessions'>): PlanSessionDraft[] {
  const start = dayIndex(plan.start_date)
  return plan.sessions
    .filter((session) => {
      const offset = dayIndex(session.date) - start
      return offset >= 0 && offset < 7
    })
    .sort((a, b) => a.date.localeCompare(b.date))
}

/** Sum of the distances of the given sessions in km, or null when none has a distance. */
export function totalKm(sessions: readonly PlanSessionDraft[]): number | null {
  let total = 0
  let any = false
  for (const session of sessions) {
    const distance = stepsDistanceM(session.steps)
    if (distance === null) continue
    any = true
    total += distance / 1000
  }
  return any ? total : null
}

/** Library session ids cited by the draft, first occurrence first. */
export function librarySessionIds(plan: Pick<PlanDraft, 'sessions'>): string[] {
  return [...new Set(plan.sessions.map((session) => session.library_session_id))]
}
