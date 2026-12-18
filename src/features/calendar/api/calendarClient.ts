// Supabase data access for the calendar: planned sessions, their plans and activities in a range.
// The client is narrowed at runtime (same pattern as the backend modules) so tests can inject a
// plain fake without the deep supabase-js generic types.

import { supabase } from '../../../lib/supabase'
import { localDateOf, type ActivitySummary, type PlannedSession } from '../model/matching'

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

const BUILDER_METHODS = ['select', 'eq', 'gte', 'lte', 'in', 'order', 'update', 'single'] as const

function isBuilder(value: unknown): value is CalendarBuilder {
  if (typeof value !== 'object' || value === null) return false
  if (typeof Reflect.get(value, 'then') !== 'function') return false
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

export interface CalendarClient {
  fetchRange(athleteId: string, from: string, to: string): Promise<CalendarRange>
  rescheduleSession(athleteId: string, sessionId: string, newDate: string): Promise<PlannedSession>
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
  'id,plan_id,scheduled_date,sport,title,purpose,duration_min,intensity,status,source,ai_rationale,completed_activity_id,intervals_event_id'

const ACTIVITY_COLUMNS = 'id,sport,name,started_at,duration_s,distance_m,source,ai_eligible'

const PLAN_STATUSES = new Set(['draft', 'active', 'archived'])

function toSession(row: Record<string, unknown>, plans: Map<string, { title: string; status: string }>): PlannedSession {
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

export function createCalendarClient(db: CalendarDb): CalendarClient {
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
      const plans = new Map<string, { title: string; status: string }>()
      if (planIds.length > 0) {
        const planRows = records(
          unwrap(await db.from('plans').select('id,title,status').eq('athlete_id', athleteId).in('id', planIds), 'plans'),
        )
        for (const row of planRows) {
          const id = str(row.id)
          const status = str(row.status, 'active')
          plans.set(id, { title: str(row.title), status: PLAN_STATUSES.has(status) ? status : 'active' })
        }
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
      const plans = new Map<string, { title: string; status: string }>()
      if (planId) {
        const planRows = records(unwrap(await db.from('plans').select('id,title,status').eq('id', planId), 'plans'))
        for (const plan of planRows) {
          plans.set(str(plan.id), { title: str(plan.title), status: str(plan.status, 'active') })
        }
      }
      return toSession(row, plans)
    },
  }
}

export function supabaseCalendarClient(): CalendarClient {
  return createCalendarClient(toCalendarDb(supabase))
}
