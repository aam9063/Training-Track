// Deterministic safety validator for generated training plans (T10, S6).
// The model chooses and parametrizes library sessions; every rule here is code, never the model.
// Rules (constants in DEFAULT_PLAN_LIMITS):
//   weekly_ramp          week total duration must not grow more than +10% week over week (hard)
//   long_session_share   longest session of a week <= 40% of that week's total (hard)
//   hard_day_adjacent    no two hard/very_hard sessions on consecutive days (hard)
//   missing_rest_day     at most 6 sessions per week and not every day scheduled (hard)
//   taper_missing        with a goal date and >= 3 weeks, the last week is <= 75% of the peak week (hard)
//   missing_library_session  every session cites a library session that exists (hard)
//   weekly_hours_exceeded    week total <= 110% of the athlete's weekly hours (soft)

import type { Locale } from '../ai/prompts/index.ts'
import type { PlanDraft, PlanSessionDraft } from '../ai/validate.ts'

export interface PlanLimits {
  /** Max week-over-week growth of total duration, in percent. */
  maxWeeklyRampPct: number
  /** Max share of the week's duration a single session may take, in percent. */
  maxLongSessionSharePct: number
  /** Max sessions per week. */
  maxSessionsPerWeek: number
  /** Last week duration as a fraction of the peak week when there is a goal date. */
  taperRatio: number
  /** Allowed overshoot of the athlete's weekly hours, in percent. */
  weeklyHoursTolerancePct: number
}

export const DEFAULT_PLAN_LIMITS: PlanLimits = {
  maxWeeklyRampPct: 10,
  maxLongSessionSharePct: 40,
  maxSessionsPerWeek: 6,
  taperRatio: 0.75,
  weeklyHoursTolerancePct: 10,
}

export type PlanIssueCode =
  | 'missing_library_session'
  | 'weekly_ramp'
  | 'long_session_share'
  | 'hard_day_adjacent'
  | 'missing_rest_day'
  | 'taper_missing'
  | 'weekly_hours_exceeded'

export interface PlanIssue {
  code: PlanIssueCode
  message: string
  date?: string
  week?: string
  session_index?: number
}

export interface ValidationResult {
  ok: boolean
  hard: PlanIssue[]
  soft: PlanIssue[]
}

export interface ValidateOptions {
  limits?: Partial<PlanLimits>
  locale?: Locale
  weeklyHours?: number | null
}

const HARD_INTENSITIES = new Set<PlanSessionDraft['intensity']>(['hard', 'very_hard'])

/** Monday-based week key for an ISO date (YYYY-MM-DD). */
export function weekKey(date: string): string {
  const [y, m, d] = date.split('-').map(Number)
  const utc = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1))
  const dow = (utc.getUTCDay() + 6) % 7
  utc.setUTCDate(utc.getUTCDate() - dow)
  return utc.toISOString().slice(0, 10)
}

export function dayDiff(a: string, b: string): number {
  const [ay, am, ad] = a.split('-').map(Number)
  const [by, bm, bd] = b.split('-').map(Number)
  const ua = Date.UTC(ay ?? 1970, (am ?? 1) - 1, ad ?? 1)
  const ub = Date.UTC(by ?? 1970, (bm ?? 1) - 1, bd ?? 1)
  return Math.round(Math.abs(ua - ub) / 86_400_000)
}

const MESSAGES: Record<Locale, Record<PlanIssueCode, string>> = {
  es: {
    missing_library_session: 'La sesión cita una sesión de biblioteca que no existe',
    weekly_ramp: 'La semana crece más del 10% respecto a la anterior',
    long_session_share: 'Una sesión ocupa más del 40% del volumen semanal',
    hard_day_adjacent: 'Hay dos días duros consecutivos',
    missing_rest_day: 'La semana no deja ningún día de descanso',
    taper_missing: 'Falta la puesta a punto antes del objetivo',
    weekly_hours_exceeded: 'La semana supera las horas semanales disponibles',
  },
  en: {
    missing_library_session: 'The session cites a library session that does not exist',
    weekly_ramp: 'The week grows more than 10% over the previous one',
    long_session_share: 'One session takes more than 40% of the weekly volume',
    hard_day_adjacent: 'Two hard days are scheduled back to back',
    missing_rest_day: 'The week leaves no rest day',
    taper_missing: 'The taper before the goal is missing',
    weekly_hours_exceeded: 'The week exceeds the available weekly hours',
  },
}

export function validatePlanDraft(
  draft: PlanDraft,
  knownLibraryIds: ReadonlySet<string>,
  options: ValidateOptions = {},
): ValidationResult {
  const limits: PlanLimits = { ...DEFAULT_PLAN_LIMITS, ...options.limits }
  const locale: Locale = options.locale ?? 'es'
  const hard: PlanIssue[] = []
  const soft: PlanIssue[] = []
  const msg = (code: PlanIssueCode) => MESSAGES[locale][code]

  draft.sessions.forEach((session, index) => {
    if (!knownLibraryIds.has(session.library_session_id)) {
      hard.push({
        code: 'missing_library_session',
        message: `${msg('missing_library_session')}: ${session.library_session_id}`,
        date: session.date,
        session_index: index,
      })
    }
  })

  const byWeek = new Map<string, PlanSessionDraft[]>()
  for (const session of draft.sessions) {
    const key = weekKey(session.date)
    const list = byWeek.get(key) ?? []
    list.push(session)
    byWeek.set(key, list)
  }
  const weeks = [...byWeek.entries()].sort(([a], [b]) => (a < b ? -1 : 1))

  let previousTotal: number | null = null
  const totals = new Map<string, number>()
  for (const [week, sessions] of weeks) {
    const total = sessions.reduce((sum, s) => sum + s.duration_min, 0)
    totals.set(week, total)

    if (sessions.length > limits.maxSessionsPerWeek) {
      hard.push({ code: 'missing_rest_day', message: `${msg('missing_rest_day')} (${sessions.length} sessions)`, week })
    }
    const days = new Set(sessions.map((s) => s.date))
    if (days.size >= 7) {
      hard.push({ code: 'missing_rest_day', message: msg('missing_rest_day'), week })
    }
    const longest = Math.max(...sessions.map((s) => s.duration_min))
    if (total > 0 && (longest / total) * 100 > limits.maxLongSessionSharePct) {
      hard.push({ code: 'long_session_share', message: msg('long_session_share'), week })
    }
    if (previousTotal !== null && previousTotal > 0) {
      const growthPct = ((total - previousTotal) / previousTotal) * 100
      if (growthPct > limits.maxWeeklyRampPct + 0.001) {
        hard.push({ code: 'weekly_ramp', message: `${msg('weekly_ramp')} (${Math.round(growthPct)}%)`, week })
      }
    }
    if (options.weeklyHours != null && options.weeklyHours > 0) {
      const allowed = options.weeklyHours * 60 * (1 + limits.weeklyHoursTolerancePct / 100)
      if (total > allowed) {
        soft.push({ code: 'weekly_hours_exceeded', message: msg('weekly_hours_exceeded'), week })
      }
    }
    previousTotal = total
  }

  const hardSessions = draft.sessions.filter((s) => HARD_INTENSITIES.has(s.intensity)).sort((a, b) => (a.date < b.date ? -1 : 1))
  for (let i = 1; i < hardSessions.length; i++) {
    const prev = hardSessions[i - 1]
    const curr = hardSessions[i]
    if (prev && curr && dayDiff(prev.date, curr.date) <= 1) {
      hard.push({ code: 'hard_day_adjacent', message: msg('hard_day_adjacent'), date: curr.date })
    }
  }

  if (draft.goal_date && weeks.length >= 3) {
    const last = weeks[weeks.length - 1]
    const peak = Math.max(...[...totals.entries()].filter(([week]) => week !== last?.[0]).map(([, total]) => total))
    const lastTotal = last ? totals.get(last[0]) ?? 0 : 0
    if (peak > 0 && lastTotal > peak * limits.taperRatio) {
      hard.push({ code: 'taper_missing', message: msg('taper_missing'), week: last?.[0] })
    }
  }

  return { ok: hard.length === 0, hard, soft }
}
