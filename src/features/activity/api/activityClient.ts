// Data access for the activity analysis screen: the activity row itself and the AI analysis through
// the activity-analysis edge function (which computes metrics in code and caches the narrative).

import { supabase } from '../../../lib/supabase'
import { parseMetrics, parseNarrative, type ActivityMetricsView, type NarrativeView } from '../model/metrics'

export class ActivityClientError extends Error {
  readonly table: string
  constructor(message: string, table: string) {
    super(message)
    this.name = 'ActivityClientError'
    this.table = table
  }
}

interface DbResult {
  data: unknown
  error: { message?: string } | null
}

export interface ActivityBuilder extends PromiseLike<DbResult> {
  select(columns: string): ActivityBuilder
  update(values: Record<string, unknown>): ActivityBuilder
  eq(column: string, value: string): ActivityBuilder
  single(): PromiseLike<DbResult>
  maybeSingle(): PromiseLike<DbResult>
}

export interface ActivityDb {
  from(table: 'activities' | 'activity_streams'): ActivityBuilder
}

// supabase-js `from()` returns a query builder: filters (eq, order…) and `then` only exist after
// select()/update(), so only the entry points are checked here.
const METHODS = ['select', 'update'] as const

function isBuilder(value: unknown): value is ActivityBuilder {
  if (typeof value !== 'object' || value === null) return false
  return METHODS.every((method) => typeof Reflect.get(value, method) === 'function')
}

export function toActivityDb(client: unknown): ActivityDb {
  if (typeof client !== 'object' || client === null) throw new ActivityClientError('client is not an object', 'client')
  const from = Reflect.get(client, 'from')
  if (typeof from !== 'function') throw new ActivityClientError('client does not expose from()', 'client')
  return {
    from(table) {
      const builder: unknown = from.call(client, table)
      if (!isBuilder(builder)) throw new ActivityClientError(`no query builder for ${table}`, table)
      return builder
    },
  }
}

export interface ActivityDetail {
  id: string
  name: string
  sport: string
  startedAt: string
  durationS: number | null
  distanceM: number | null
  elevationGainM: number | null
  avgHr: number | null
  maxHr: number | null
  avgPowerW: number | null
  avgPaceSPerKm: number | null
  trainingLoad: number | null
  polyline: string | null
  source: string
  aiEligible: boolean
  cadence: number | null
  /** Perceived effort 1-10 recorded by the athlete. */
  rpe: number | null
}

/** Raw sample streams of an activity (same index = same instant). */
export interface StreamSeries {
  timeS: number[]
  velocityMps: number[]
  heartrate: number[]
  distanceM: number[]
}

export interface AnalysisPayload {
  metrics: ActivityMetricsView | null
  narrative: NarrativeView | null
  narrativeError: string | null
}

export type AnalysisOutcome =
  | { kind: 'ok'; payload: AnalysisPayload }
  | { kind: 'not_eligible' }
  | { kind: 'quota_exceeded' }
  | { kind: 'error'; message: string }

export interface ActivityClient {
  fetchActivity(athleteId: string, activityId: string): Promise<ActivityDetail | null>
  fetchAnalysis(activityId: string): Promise<AnalysisOutcome>
  /** Pace/HR streams for the chart; null when the activity has none. */
  fetchStreams?(athleteId: string, activityId: string): Promise<StreamSeries | null>
  /** Saves `activities.rpe` (null clears it) for the athlete's own activity. */
  saveRpe?(athleteId: string, activityId: string, rpe: number | null): Promise<void>
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function str(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function strOrNull(value: unknown): string | null {
  return typeof value === 'string' ? value : null
}

function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : typeof value === 'string' && value !== '' && Number.isFinite(Number(value)) ? Number(value) : null
}

const ACTIVITY_COLUMNS =
  'id,name,sport,started_at,duration_s,distance_m,elevation_gain_m,avg_hr,max_hr,avg_power_w,avg_pace_s_per_km,training_load,polyline,source,ai_eligible,cadence,rpe'

function numbers(value: unknown): number[] {
  return Array.isArray(value) ? value.map((v) => (typeof v === 'number' && Number.isFinite(v) ? v : Number.NaN)) : []
}

function toDetail(row: Record<string, unknown>): ActivityDetail {
  return {
    id: str(row.id),
    name: str(row.name),
    sport: str(row.sport) || 'other',
    startedAt: str(row.started_at),
    durationS: num(row.duration_s),
    distanceM: num(row.distance_m),
    elevationGainM: num(row.elevation_gain_m),
    avgHr: num(row.avg_hr),
    maxHr: num(row.max_hr),
    avgPowerW: num(row.avg_power_w),
    avgPaceSPerKm: num(row.avg_pace_s_per_km),
    trainingLoad: num(row.training_load),
    polyline: strOrNull(row.polyline),
    source: str(row.source) || 'intervals_icu',
    aiEligible: row.ai_eligible === true,
    cadence: num(row.cadence),
    rpe: num(row.rpe),
  }
}

export interface ActivityClientOptions {
  /** Calls the activity-analysis function; injected in tests. */
  callAnalysis(activityId: string): Promise<{ status: number; body: unknown }>
}

export function createActivityClient(db: ActivityDb, options: ActivityClientOptions): ActivityClient {
  return {
    async fetchActivity(athleteId, activityId) {
      const result = await db
        .from('activities')
        .select(ACTIVITY_COLUMNS)
        .eq('id', activityId)
        .eq('athlete_id', athleteId)
        .maybeSingle()
      if (result.error) throw new ActivityClientError(result.error.message ?? 'query failed', 'activities')
      const data = result.data
      return isRecord(data) ? toDetail(data) : null
    },

    async fetchStreams(athleteId, activityId) {
      const result = await db
        .from('activity_streams')
        .select('time_s,velocity_mps,heartrate,distance_m')
        .eq('activity_id', activityId)
        .eq('athlete_id', athleteId)
        .maybeSingle()
      if (result.error) throw new ActivityClientError(result.error.message ?? 'query failed', 'activity_streams')
      const data = result.data
      if (!isRecord(data)) return null
      const series: StreamSeries = {
        timeS: numbers(data.time_s),
        velocityMps: numbers(data.velocity_mps),
        heartrate: numbers(data.heartrate),
        distanceM: numbers(data.distance_m),
      }
      return series.velocityMps.length > 1 || series.heartrate.length > 1 ? series : null
    },

    async saveRpe(athleteId, activityId, rpe) {
      const result = await db.from('activities').update({ rpe }).eq('id', activityId).eq('athlete_id', athleteId).select('id').single()
      if (result.error) throw new ActivityClientError(result.error.message ?? 'update failed', 'activities')
    },

    async fetchAnalysis(activityId) {
      try {
        const { status, body } = await options.callAnalysis(activityId)
        if (status === 422) return { kind: 'not_eligible' }
        if (status === 429) return { kind: 'quota_exceeded' }
        if (status < 200 || status >= 300) return { kind: 'error', message: `status ${status}` }
        const analysis = isRecord(body) && isRecord(body.analysis) ? body.analysis : null
        const narrativeError = isRecord(body) && typeof body.narrative_error === 'string' ? body.narrative_error : null
        return {
          kind: 'ok',
          payload: {
            metrics: analysis ? parseMetrics(analysis.metrics) : null,
            narrative: analysis ? parseNarrative(analysis.narrative) : null,
            narrativeError,
          },
        }
      } catch (error) {
        return { kind: 'error', message: error instanceof Error ? error.message : 'analysis request failed' }
      }
    },
  }
}

/** App adapter: Supabase rows + the activity-analysis function with the signed-in session. */
export function supabaseActivityClient(): ActivityClient {
  const env = import.meta.env
  const endpoint = `${String(env.VITE_SUPABASE_URL ?? '')}/functions/v1/activity-analysis`
  const apiKey = typeof env.VITE_SUPABASE_ANON_KEY === 'string' ? env.VITE_SUPABASE_ANON_KEY : ''
  return createActivityClient(toActivityDb(supabase), {
    async callAnalysis(activityId) {
      const { data } = await supabase.auth.getSession()
      const token = data.session?.access_token ?? ''
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          apikey: apiKey,
          authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action: 'get', activityId }),
      })
      const body: unknown = await res.json().catch(() => null)
      return { status: res.status, body }
    },
  })
}
