// Supabase data access for the calendar: planned sessions, their plans and activities in a range.
// The client is narrowed at runtime (same pattern as the backend modules) so tests can inject a
// plain fake without the deep supabase-js generic types.

import { supabase } from '../../../lib/supabase'
import { localDateOf, type ActivitySummary, type PlannedSession, type SessionStep } from '../model/matching'

export class CalendarClientError extends Error {
  readonly table: string
  constructor(message: string, table: string) {
    super(message)
    this.name = 'CalendarClientError'
    this.table = table
  }
}

interface DbResult {
  data: unknown
  error: { message?: string } | null
}

export interface CalendarBuilder extends PromiseLike<DbResult> {
  select(columns: string): CalendarBuilder
  eq(column: string, value: string): CalendarBuilder
  gte(column: string, value: string): CalendarBuilder
  lte(column: string, value: string): CalendarBuilder
  in(column: string, values: readonly string[]): CalendarBuilder
  order(column: string, options?: { ascending?: boolean }): CalendarBuilder
  update(values: Record<string, unknown>): CalendarBuilder
  single(): PromiseLike<DbResult>
}

export interface CalendarDb {
  from(table: string): CalendarBuilder
}

// supabase-js `from()` returns a query builder: filters (eq, order…) and `then` only exist after
// select()/update(), so only the entry points are checked here.
const BUILDER_METHODS = ['select', 'update'] as const

function isBuilder(value: unknown): value is CalendarBuilder {
  if (typeof value !== 'object' || value === null) return false
  return BUILDER_METHODS.every((method) => typeof Reflect.get(value, method) === 'function')
}

export function toCalendarDb(client: unknown): CalendarDb {
  if (typeof client !== 'object' || client === null) throw new CalendarClientError('client is not an object', 'client')
  const from = Reflect.get(client, 'from')
  if (typeof from !== 'function') throw new CalendarClientError('client does not expose from()', 'client')
  return {
    from(table) {
      const builder: unknown = from.call(client, table)
      if (!isBuilder(builder)) throw new CalendarClientError(`no query builder for ${table}`, table)
      return builder
    },
  }
}

export interface CalendarRange {
  sessions: PlannedSession[]
  activities: ActivitySummary[]
}

export type PushOutcome =
  | { kind: 'ok'; action: string }
  | { kind: 'not_connected' }
  | { kind: 'reauth_required' }
  | { kind: 'error'; message: string }

export interface CalendarClient {
  fetchRange(athleteId: string, from: string, to: string): Promise<CalendarRange>
  rescheduleSession(athleteId: string, sessionId: string, newDate: string): Promise<PlannedSession>
  /** Narrative summary of the cached analysis of an activity, if any. */
  fetchAnalysisSummary?(athleteId: string, activityId: string): Promise<string | null>
  /** Whether the athlete has an active intervals.icu connection (needed to send sessions to the watch). */
  fetchIntervalsConnected?(athleteId: string): Promise<boolean>
  /** Pushes one planned session to the intervals.icu calendar (`intervals-push-plan`). */
  pushSession?(sessionId: string): Promise<PushOutcome>
}

export interface CalendarClientOptions {
  /** Calls an edge function with the signed-in session; injected in tests. */
  callFunction?(name: string, body: Record<string, unknown>): Promise<{ status: number; body: unknown }>
}

function unwrap(result: DbResult, table: string): unknown {
  if (result.error) throw new CalendarClientError(result.error.message ?? 'database error', table)
  return result.data
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function records(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter(isRecord) : isRecord(value) ? [value] : []
}

function str(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

function strOrNull(value: unknown): string | null {
  return typeof value === 'string' ? value : null
}

function numOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

const SESSION_COLUMNS =
  'id,plan_id,scheduled_date,sport,title,purpose,duration_min,intensity,status,source,ai_rationale,completed_activity_id,intervals_event_id,steps'

const PLAN_COLUMNS = 'id,title,status,start_date,end_date,weeks'

interface PlanInfo {
  title: string
  status: string
  startDate: string | null
  weeks: number | null
}

function toSteps(value: unknown): SessionStep[] {
  if (!Array.isArray(value)) return []
  return value.filter(isRecord).map((step) => {
    const target = isRecord(step.target) ? step.target : null
    const low = target ? numOrNull(target.low) : null
    const high = target ? numOrNull(target.high) : null
    return {
      kind: str(step.kind, 'other'),
      durationMin: numOrNull(step.duration_min),
      distanceM: numOrNull(step.distance_m),
      repeat: numOrNull(step.repeat),
      target: target && low !== null && high !== null ? { metric: str(target.metric), low, high } : null,
      notes: strOrNull(step.notes),
    }
  })
}

function toPlanInfo(row: Record<string, unknown>): PlanInfo {
  const status = str(row.status, 'active')
  const start = strOrNull(row.start_date)
  const end = strOrNull(row.end_date)
  const stored = numOrNull(row.weeks)
  const span = start && end ? Math.ceil((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`) + 86_400_000) / (7 * 86_400_000)) : null
  return {
    title: str(row.title),
    status: PLAN_STATUSES.has(status) ? status : 'active',
    startDate: start,
    weeks: stored ?? (span !== null && Number.isFinite(span) && span > 0 ? span : null),
  }
}

function narrativeSummary(narrative: unknown): string | null {
  if (typeof narrative === 'string') {
    try {
      const parsed: unknown = JSON.parse(narrative)
      if (isRecord(parsed) && typeof parsed.summary === 'string') return parsed.summary
    } catch {
      return narrative.trim() ? narrative : null
    }
    return null
  }
  return isRecord(narrative) && typeof narrative.summary === 'string' ? narrative.summary : null
}

const ACTIVITY_COLUMNS = 'id,sport,name,started_at,duration_s,distance_m,source,ai_eligible'

const PLAN_STATUSES = new Set(['draft', 'active', 'archived'])

function toSession(row: Record<string, unknown>, plans: Map<string, PlanInfo>): PlannedSession {
  const planId = strOrNull(row.plan_id)
  const plan = planId ? plans.get(planId) : undefined
  const status = str(row.status, 'planned')
  const source = str(row.source, 'manual')
  return {
    id: str(row.id),
    planId,
    planTitle: plan?.title ?? null,
    planStatus: plan?.status ?? null,
    date: str(row.scheduled_date),
    sport: str(row.sport, 'other'),
    title: str(row.title, ''),
    purpose: str(row.purpose),
    durationMin: numOrNull(row.duration_min) ?? 0,
    intensity: str(row.intensity, 'easy'),
    status: status === 'completed' || status === 'missed' || status === 'cancelled' ? status : 'planned',
    source: source === 'ai' || source === 'library' ? source : 'manual',
    rationale: strOrNull(row.ai_rationale),
    completedActivityId: strOrNull(row.completed_activity_id),
    intervalsEventId: strOrNull(row.intervals_event_id),
    steps: toSteps(row.steps),
    planStartDate: plan?.startDate ?? null,
    planWeeks: plan?.weeks ?? null,
  }
}

function toActivity(row: Record<string, unknown>): ActivitySummary {
  const startedAt = str(row.started_at)
  return {
    id: str(row.id),
    sport: str(row.sport, 'other'),
    name: str(row.name, ''),
    startedAt,
    localDate: localDateOf(startedAt),
    durationS: numOrNull(row.duration_s),
    distanceM: numOrNull(row.distance_m),
    source: str(row.source, 'intervals_icu'),
    aiEligible: row.ai_eligible === true,
  }
}

export function createCalendarClient(db: CalendarDb, options: CalendarClientOptions = {}): CalendarClient {
  return {
    async fetchRange(athleteId, from, to) {
      const sessionRows = records(
        unwrap(
          await db
            .from('planned_sessions')
            .select(SESSION_COLUMNS)
            .eq('athlete_id', athleteId)
            .gte('scheduled_date', from)
            .lte('scheduled_date', to)
            .order('scheduled_date', { ascending: true }),
          'planned_sessions',
        ),
      )

      const planIds = [...new Set(sessionRows.map((row) => strOrNull(row.plan_id)).filter((id): id is string => id !== null))]
      const plans = new Map<string, PlanInfo>()
      if (planIds.length > 0) {
        const planRows = records(
          unwrap(await db.from('plans').select(PLAN_COLUMNS).eq('athlete_id', athleteId).in('id', planIds), 'plans'),
        )
        for (const row of planRows) plans.set(str(row.id), toPlanInfo(row))
      }

      const activityRows = records(
        unwrap(
          await db
            .from('activities')
            .select(ACTIVITY_COLUMNS)
            .eq('athlete_id', athleteId)
            .gte('started_at', `${from}T00:00:00`)
            .lte('started_at', `${to}T23:59:59.999`)
            .order('started_at', { ascending: true }),
          'activities',
        ),
      )

      return {
        sessions: sessionRows.map((row) => toSession(row, plans)),
        activities: activityRows.map(toActivity),
      }
    },

    async rescheduleSession(athleteId, sessionId, newDate) {
      const updated = unwrap(
        await db
          .from('planned_sessions')
          .update({ scheduled_date: newDate })
          .eq('id', sessionId)
          .eq('athlete_id', athleteId)
          .select(SESSION_COLUMNS)
          .single(),
        'planned_sessions',
      )
      const row = records(updated)[0]
      if (!row) throw new CalendarClientError('reschedule returned no row', 'planned_sessions')
      const planId = strOrNull(row.plan_id)
      const plans = new Map<string, PlanInfo>()
      if (planId) {
        const planRows = records(unwrap(await db.from('plans').select(PLAN_COLUMNS).eq('id', planId), 'plans'))
        for (const plan of planRows) plans.set(str(plan.id), toPlanInfo(plan))
      }
      return toSession(row, plans)
    },

    async fetchAnalysisSummary(athleteId, activityId) {
      const rows = records(
        unwrap(
          await db
            .from('analyses')
            .select('narrative,created_at')
            .eq('athlete_id', athleteId)
            .eq('activity_id', activityId)
            .eq('kind', 'activity')
            .order('created_at', { ascending: false }),
          'analyses',
        ),
      )
      for (const row of rows) {
        const summary = narrativeSummary(row.narrative)
        if (summary) return summary
      }
      return null
    },

    async fetchIntervalsConnected(athleteId) {
      const rows = records(
        unwrap(await db.from('connections').select('provider,status').eq('athlete_id', athleteId).eq('provider', 'intervals_icu'), 'connections'),
      )
      return rows.some((row) => row.status === 'active')
    },

    async pushSession(sessionId) {
      if (!options.callFunction) return { kind: 'error', message: 'push is not configured' }
      try {
        const { status, body } = await options.callFunction('intervals-push-plan', { session_id: sessionId })
        const error = isRecord(body) && typeof body.error === 'string' ? body.error : null
        if (status >= 200 && status < 300) return { kind: 'ok', action: isRecord(body) ? str(body.action, 'created') : 'created' }
        if (error === 'not_connected') return { kind: 'not_connected' }
        if (error === 'reauth_required') return { kind: 'reauth_required' }
        return { kind: 'error', message: error ?? `status ${status}` }
      } catch (err) {
        return { kind: 'error', message: err instanceof Error ? err.message : 'push failed' }
      }
    },
  }
}

export function supabaseCalendarClient(): CalendarClient {
  const env = import.meta.env
  const base = `${String(env.VITE_SUPABASE_URL ?? '')}/functions/v1`
  const apiKey = typeof env.VITE_SUPABASE_ANON_KEY === 'string' ? env.VITE_SUPABASE_ANON_KEY : ''
  return createCalendarClient(toCalendarDb(supabase), {
    async callFunction(name, body) {
      const { data } = await supabase.auth.getSession()
      const token = data.session?.access_token ?? ''
      const res = await fetch(`${base}/${name}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', apikey: apiKey, authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      })
      const parsed: unknown = await res.json().catch(() => null)
      return { status: res.status, body: parsed }
    },
  })
}
