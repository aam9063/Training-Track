// Read-only data for the chat side panel ("Lo que el asistente está leyendo") and the mobile
// header: last 7 days of AI-eligible activities, goal, HR thresholds, wellness presence, the
// intervals.icu sync time and the next planned session. Narrowed at runtime like the other
// feature clients so tests inject a plain fake.

import { stepsDistanceM } from '../model/planView'

interface DbResult {
  data: unknown
  error: { message?: string } | null
}

export interface ContextBuilder extends PromiseLike<DbResult> {
  select(columns: string): ContextBuilder
  eq(column: string, value: string | boolean): ContextBuilder
  gte(column: string, value: string): ContextBuilder
  order(column: string, options?: { ascending?: boolean }): ContextBuilder
  limit(count: number): ContextBuilder
}

export interface ContextDb {
  from(table: string): ContextBuilder
}

// supabase-js `from()` returns a query builder: filters (eq, order…) and `then` only exist after
// select()/update(), so only the entry points are checked here.
const METHODS = ['select'] as const

function isBuilder(value: unknown): value is ContextBuilder {
  if (typeof value !== 'object' || value === null) return false
  return METHODS.every((method) => typeof Reflect.get(value, method) === 'function')
}

export function toContextDb(client: unknown): ContextDb {
  if (typeof client !== 'object' || client === null) throw new Error('client is not an object')
  const from = Reflect.get(client, 'from')
  if (typeof from !== 'function') throw new Error('client does not expose from()')
  return {
    from(table) {
      const builder: unknown = from.call(client, table)
      if (!isBuilder(builder)) throw new Error(`no query builder for ${table}`)
      return builder
    },
  }
}

export interface NextSession {
  id: string
  date: string
  title: string
  purpose: string | null
  durationMin: number | null
  distanceM: number | null
}

export interface ChatContext {
  last7: { distanceKm: number; runs: number; strength: number; count: number }
  goal: { name: string; date: string | null } | null
  thresholdHr: number | null
  hrMax: number | null
  hasWellness: boolean
  intervalsConnected: boolean
  lastSyncAt: string | null
  nextSession: NextSession | null
}

export interface ChatContextClient {
  load(athleteId: string, today: string, now?: Date): Promise<ChatContext>
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function rows(result: DbResult): Record<string, unknown>[] {
  if (result.error) return []
  const data = result.data
  return Array.isArray(data) ? data.filter(isRecord) : isRecord(data) ? [data] : []
}

async function safeRows(query: PromiseLike<DbResult>): Promise<Record<string, unknown>[]> {
  try {
    return rows(await query)
  } catch {
    return []
  }
}

const str = (value: unknown): string | null => (typeof value === 'string' && value !== '' ? value : null)
const num = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null)

function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10)
}

export function createChatContextClient(db: ContextDb): ChatContextClient {
  return {
    async load(athleteId, today, now = new Date()) {
      const weekAgo = new Date(now.getTime() - 7 * 86_400_000).toISOString()
      const wellnessFrom = isoDay(new Date(now.getTime() - 14 * 86_400_000))
      const [activities, athletes, plans, wellness, connections, sessions] = await Promise.all([
        safeRows(
          db
            .from('activities')
            .select('sport,distance_m')
            .eq('athlete_id', athleteId)
            .eq('ai_eligible', true)
            .gte('started_at', weekAgo)
            .order('started_at', { ascending: false })
            .limit(200),
        ),
        safeRows(db.from('athletes').select('hr_max,threshold_hr,goal_name,goal_date').eq('id', athleteId).limit(1)),
        safeRows(
          db
            .from('plans')
            .select('title,goal_date')
            .eq('athlete_id', athleteId)
            .eq('status', 'active')
            .order('start_date', { ascending: false })
            .limit(1),
        ),
        safeRows(db.from('wellness').select('date').eq('athlete_id', athleteId).gte('date', wellnessFrom).limit(1)),
        safeRows(db.from('connections').select('provider,status,last_sync_at').eq('athlete_id', athleteId).limit(10)),
        safeRows(
          db
            .from('planned_sessions')
            .select('id,scheduled_date,title,purpose,duration_min,steps')
            .eq('athlete_id', athleteId)
            .eq('status', 'planned')
            .gte('scheduled_date', today)
            .order('scheduled_date', { ascending: true })
            .limit(1),
        ),
      ])

      let distanceM = 0
      let runs = 0
      let strength = 0
      for (const activity of activities) {
        distanceM += num(activity.distance_m) ?? 0
        if (activity.sport === 'running') runs++
        if (activity.sport === 'strength') strength++
      }

      const athlete = athletes[0]
      const plan = plans[0]
      const goalName = str(athlete?.goal_name) ?? str(plan?.title)
      const goal = goalName ? { name: goalName, date: str(athlete?.goal_name) ? str(athlete?.goal_date) : str(plan?.goal_date) } : null

      const intervals = connections.find((c) => c.provider === 'intervals_icu' && c.status === 'active')
      const session = sessions[0]

      return {
        last7: { distanceKm: distanceM / 1000, runs, strength, count: activities.length },
        goal,
        thresholdHr: num(athlete?.threshold_hr),
        hrMax: num(athlete?.hr_max),
        hasWellness: wellness.length > 0,
        intervalsConnected: intervals !== undefined,
        lastSyncAt: str(intervals?.last_sync_at),
        nextSession:
          session && str(session.id) && str(session.scheduled_date)
            ? {
                id: String(session.id),
                date: String(session.scheduled_date),
                title: str(session.title) ?? '',
                purpose: str(session.purpose),
                durationMin: num(session.duration_min),
                distanceM: stepsDistanceM(session.steps),
              }
            : null,
      }
    },
  }
}
