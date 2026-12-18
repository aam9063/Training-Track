// Pure view helpers for planned sessions: planned distance from structured steps, the short
// subtitle of a calendar pill ("6×800 m", "10 km", "35 min"), the step rows of the day detail,
// kilometre totals and the plan week ("Semana 6 de 14").

import type { Locale, MessageKey, Translate } from '../../../shared/i18n'
import { daysBetween, startOfWeek } from './dates'
import type { ActivitySummary, SessionState, SessionStep, SessionWithState } from './matching'

export function formatNumber(value: number, locale: Locale, digits = 1): string {
  return new Intl.NumberFormat(locale === 'es' ? 'es-ES' : 'en-GB', { maximumFractionDigits: digits }).format(value)
}

/** Planned distance of a session in metres (distance × repeat over its steps), or null. */
export function plannedDistanceM(session: { steps?: SessionStep[] }): number | null {
  let total = 0
  let any = false
  for (const step of session.steps ?? []) {
    if (step.distanceM === null || step.distanceM <= 0) continue
    any = true
    total += step.distanceM * (step.repeat !== null && step.repeat > 0 ? step.repeat : 1)
  }
  return any ? total : null
}

function distanceLabel(metres: number, locale: Locale): string {
  return metres < 1000 ? `${Math.round(metres)} m` : `${formatNumber(metres / 1000, locale)} km`
}

function durationLabel(minutes: number, locale: Locale): string {
  const seconds = Math.round(minutes * 60)
  if (minutes < 1 || (!Number.isInteger(minutes) && seconds < 300)) return `${seconds} s`
  return `${formatNumber(minutes, locale)} min`
}

/** Short label of a planned session: the main repeated set, else its distance, else its duration. */
export function plannedLabel(session: { steps?: SessionStep[]; durationMin: number }, locale: Locale): string | null {
  const repeated = (session.steps ?? []).find((step) => step.kind === 'work' && step.repeat !== null && step.repeat > 1)
  if (repeated) {
    const unit = repeated.distanceM !== null ? distanceLabel(repeated.distanceM, locale) : repeated.durationMin !== null ? durationLabel(repeated.durationMin, locale) : null
    if (unit) return `${repeated.repeat}×${unit}`
  }
  const distance = plannedDistanceM(session)
  if (distance !== null) return distanceLabel(distance, locale)
  return session.durationMin > 0 ? durationLabel(session.durationMin, locale) : null
}

/** What was done: the matched activity distance, else its duration. */
export function doneLabel(activity: ActivitySummary | undefined, locale: Locale): string | null {
  if (!activity) return null
  if (activity.distanceM !== null && activity.distanceM > 0) return distanceLabel(activity.distanceM, locale)
  return activity.durationS !== null && activity.durationS > 0 ? durationLabel(Math.round(activity.durationS / 60), locale) : null
}

/** Pill subtitle: done sessions show what was done, the rest what is planned. */
export function pillLabel(session: SessionWithState, activity: ActivitySummary | undefined, locale: Locale): string | null {
  if (session.state === 'done') return doneLabel(activity, locale) ?? plannedLabel(session, locale)
  return plannedLabel(session, locale)
}

const STEP_KEYS: Record<string, MessageKey> = {
  warmup: 'calendar.step.warmup',
  work: 'calendar.step.work',
  recovery: 'calendar.step.recovery',
  cooldown: 'calendar.step.cooldown',
  strength: 'calendar.step.strength',
  other: 'calendar.step.other',
}

const TARGET_KEYS: Record<string, MessageKey> = {
  hr_max_pct: 'calendar.target.hrMax',
  threshold_pace_pct: 'calendar.target.thresholdPace',
  ftp_pct: 'calendar.target.ftp',
  rpe: 'calendar.target.rpe',
}

export interface StepRow {
  label: string
  value: string
}

/** Rows of the day detail: one per step, label on the left and its amount/target on the right. */
export function stepRows(steps: readonly SessionStep[], t: Translate, locale: Locale): StepRow[] {
  return steps.map((step) => {
    const amount = step.distanceM !== null ? distanceLabel(step.distanceM, locale) : step.durationMin !== null ? durationLabel(step.durationMin, locale) : null
    const repeated = step.repeat !== null && step.repeat > 1
    const label = repeated && amount ? `${step.repeat} × ${amount}` : t(STEP_KEYS[step.kind] ?? 'calendar.step.other')
    const targetKey = step.target ? TARGET_KEYS[step.target.metric] : undefined
    const target =
      step.target && targetKey
        ? t(targetKey, {
            range: step.target.low === step.target.high ? formatNumber(step.target.low, locale, 0) : `${formatNumber(step.target.low, locale, 0)}-${formatNumber(step.target.high, locale, 0)}`,
          })
        : null
    const value = [repeated ? null : amount, target, step.notes].filter(Boolean).join(' · ')
    return { label, value }
  })
}

const STATE_KEYS: Record<SessionState, MessageKey> = {
  planned: 'calendar.stateWord.planned',
  done: 'calendar.stateWord.done',
  missed: 'calendar.stateWord.missed',
  cancelled: 'calendar.stateWord.cancelled',
}

export function stateWord(state: SessionState, t: Translate): string {
  return t(STATE_KEYS[state])
}

/** Planned and done kilometres of the given sessions (cancelled ones are left out). */
export function kmTotals(
  sessions: readonly SessionWithState[],
  activitiesById: ReadonlyMap<string, ActivitySummary>,
): { plannedKm: number; doneKm: number } {
  let planned = 0
  let done = 0
  for (const session of sessions) {
    if (session.state === 'cancelled') continue
    planned += plannedDistanceM(session) ?? 0
    if (session.state === 'done' && session.matchedActivityId) done += activitiesById.get(session.matchedActivityId)?.distanceM ?? 0
  }
  return { plannedKm: planned / 1000, doneKm: done / 1000 }
}

/** Week of the plan that contains `weekStart` (Monday), e.g. 6 of 14, or null outside the plan. */
export function planWeek(sessions: readonly SessionWithState[], weekStart: string): { week: number; total: number } | null {
  const session = sessions.find((s) => s.planStartDate && s.planWeeks && s.planStatus !== 'archived')
  if (!session?.planStartDate || !session.planWeeks) return null
  const week = Math.floor(daysBetween(startOfWeek(session.planStartDate), weekStart) / 7) + 1
  return week >= 1 && week <= session.planWeeks ? { week, total: session.planWeeks } : null
}

const SPORT_KEYS: Record<string, MessageKey> = {
  running: 'chat.sport.running',
  cycling: 'chat.sport.cycling',
  swimming: 'chat.sport.swimming',
  strength: 'chat.sport.strength',
  mobility: 'chat.sport.mobility',
  triathlon: 'chat.sport.triathlon',
  walking: 'chat.sport.walking',
  hiking: 'chat.sport.hiking',
}

export function sportKey(sport: string): MessageKey {
  return SPORT_KEYS[sport] ?? 'chat.sport.other'
}
