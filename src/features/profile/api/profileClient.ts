// Data access for the Profile tab: the athlete row, platform connections, recent analyses,
// data export and the account actions (connect/disconnect/sync/delete) through edge functions.

import { supabase } from '../../../lib/supabase'

export class ProfileClientError extends Error {
  readonly table: string
  constructor(message: string, table: string) {
    super(message)
    this.name = 'ProfileClientError'
    this.table = table
  }
}

interface DbResult {
  data: unknown
  error: { message?: string } | null
  count?: number | null
}

export interface ProfileBuilder extends PromiseLike<DbResult> {
  select(columns: string, options?: { count?: 'exact'; head?: boolean }): ProfileBuilder
  update(values: Record<string, unknown>): ProfileBuilder
  eq(column: string, value: string): ProfileBuilder
  in(column: string, values: readonly string[]): ProfileBuilder
  order(column: string, options?: { ascending?: boolean }): ProfileBuilder
  limit(count: number): ProfileBuilder
  single(): PromiseLike<DbResult>
  maybeSingle(): PromiseLike<DbResult>
}

export interface ProfileDb {
  from(table: string): ProfileBuilder
}

// supabase-js `from()` returns a query builder: filters (eq, order…) and `then` only exist after
// select()/update(), so only the entry points are checked here.
const METHODS = ['select', 'update'] as const

function isBuilder(value: unknown): value is ProfileBuilder {
  if (typeof value !== 'object' || value === null) return false
  return METHODS.every((method) => typeof Reflect.get(value, method) === 'function')
}

export function toProfileDb(client: unknown): ProfileDb {
  if (typeof client !== 'object' || client === null) throw new ProfileClientError('client is not an object', 'client')
  const from = Reflect.get(client, 'from')
  if (typeof from !== 'function') throw new ProfileClientError('client does not expose from()', 'client')
  return {
    from(table) {
      const builder: unknown = from.call(client, table)
      if (!isBuilder(builder)) throw new ProfileClientError(`no query builder for ${table}`, table)
      return builder
    },
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function records(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter(isRecord) : isRecord(value) ? [value] : []
}

function unwrap(result: DbResult, table: string): unknown {
  if (result.error) throw new ProfileClientError(result.error.message ?? 'database error', table)
  return result.data
}

function str(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

function strOrNull(value: unknown): string | null {
  return typeof value === 'string' && value !== '' ? value : null
}

function numOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

export type SportOption = 'running' | 'cycling' | 'strength' | 'triathlon'
export type Provider = 'intervals_icu' | 'strava'

export interface AthleteProfileData {
  firstName: string
  lastName: string
  birthDate: string | null
  sex: string | null
  weightKg: number | null
  heightCm: number | null
  sports: SportOption[]
  primarySport: string | null
  hrMax: number | null
  restingHr: number | null
  ftpW: number | null
  runThresholdPaceSPerKm: number | null
  units: 'metric' | 'imperial'
  locale: 'es' | 'en'
  timezone: string
  /** Lactate threshold heart rate (bpm). */
  thresholdHr: number | null
  goalName: string | null
  goalDate: string | null
  goalTimeS: number | null
}

export interface ProfilePatch {
  first_name?: string
  last_name?: string
  birth_date?: string | null
  sex?: string | null
  weight_kg?: number | null
  height_cm?: number | null
  sports?: SportOption[]
  primary_sport?: string | null
  hr_max?: number | null
  resting_hr?: number | null
  ftp_w?: number | null
  run_threshold_pace_s_per_km?: number | null
  units?: 'metric' | 'imperial'
  locale?: 'es' | 'en'
  timezone?: string
  threshold_hr?: number | null
  goal_name?: string | null
  goal_date?: string | null
  goal_time_s?: number | null
}

export interface ConnectionRow {
  provider: Provider
  status: 'active' | 'revoked' | 'error' | 'expired'
  lastSyncAt: string | null
  externalUserId: string | null
  /** Strava: number of display-only activities imported, when known. */
  activityCount: number | null
}

export interface RecentAnalysis {
  id: string
  activityId: string
  activityName: string | null
  sport: string | null
  startedAt: string | null
  createdAt: string
  summary: string | null
}

export interface FunctionCall {
  status: number
  body: unknown
}

export interface ProfileClient {
  loadProfile(athleteId: string): Promise<AthleteProfileData>
  saveProfile(athleteId: string, patch: ProfilePatch): Promise<void>
  loadConnections(athleteId: string): Promise<ConnectionRow[]>
  loadRecentAnalyses(athleteId: string, limit?: number): Promise<RecentAnalysis[]>
  exportData(athleteId: string): Promise<Record<string, unknown>>
  startConnect(provider: Provider): Promise<string>
  completeConnect(provider: Provider, params: { code: string; state: string; scope?: string }): Promise<boolean>
  disconnect(provider: Provider): Promise<void>
  syncNow(provider: Provider): Promise<string>
  deleteAccount(confirmation: string): Promise<void>
}

const PROFILE_COLUMNS =
  'first_name,last_name,birth_date,sex,weight_kg,height_cm,sports,primary_sport,hr_max,resting_hr,ftp_w,run_threshold_pace_s_per_km,units,locale,timezone,threshold_hr,goal_name,goal_date,goal_time_s'

const SPORTS: readonly SportOption[] = ['running', 'cycling', 'strength', 'triathlon']

export function toProfileData(row: Record<string, unknown>): AthleteProfileData {
  const sports = Array.isArray(row.sports) ? row.sports.filter((s): s is SportOption => typeof s === 'string' && (SPORTS as readonly string[]).includes(s)) : []
  return {
    firstName: str(row.first_name),
    lastName: str(row.last_name),
    birthDate: strOrNull(row.birth_date),
    sex: strOrNull(row.sex),
    weightKg: numOrNull(row.weight_kg),
    heightCm: numOrNull(row.height_cm),
    sports,
    primarySport: strOrNull(row.primary_sport),
    hrMax: numOrNull(row.hr_max),
    restingHr: numOrNull(row.resting_hr),
    ftpW: numOrNull(row.ftp_w),
    runThresholdPaceSPerKm: numOrNull(row.run_threshold_pace_s_per_km),
    units: row.units === 'imperial' ? 'imperial' : 'metric',
    locale: row.locale === 'en' ? 'en' : 'es',
    timezone: str(row.timezone, 'Europe/Madrid'),
    thresholdHr: numOrNull(row.threshold_hr),
    goalName: strOrNull(row.goal_name),
    goalDate: strOrNull(row.goal_date),
    goalTimeS: numOrNull(row.goal_time_s),
  }
}

function toConnection(row: Record<string, unknown>): ConnectionRow | null {
  const provider = row.provider === 'strava' ? 'strava' : row.provider === 'intervals_icu' ? 'intervals_icu' : null
  if (!provider) return null
  const status = str(row.status, 'active')
  return {
    provider,
    status: status === 'revoked' || status === 'error' || status === 'expired' ? status : 'active',
    lastSyncAt: strOrNull(row.last_sync_at),
    externalUserId: strOrNull(row.external_user_id),
    activityCount: null,
  }
}

function toAnalysis(row: Record<string, unknown>): RecentAnalysis {
  let summary: string | null = null
  const narrative = row.narrative
  if (typeof narrative === 'string') {
    try {
      const parsed: unknown = JSON.parse(narrative)
      if (isRecord(parsed) && typeof parsed.summary === 'string') summary = parsed.summary
    } catch {
      summary = null
    }
  } else if (isRecord(narrative) && typeof narrative.summary === 'string') {
    summary = narrative.summary
  }
  return {
    id: str(row.id),
    activityId: str(row.activity_id),
    activityName: null,
    sport: null,
    startedAt: null,
    createdAt: str(row.created_at),
    summary,
  }
}

export interface ProfileClientOptions {
  callFunction(name: string, body: Record<string, unknown>): Promise<FunctionCall>
}

function errorMessage(body: unknown, status: number): string {
  if (isRecord(body)) {
    if (typeof body.message === 'string') return body.message
    if (typeof body.error === 'string') return body.error
  }
  return `status ${status}`
}

function assertOk(result: FunctionCall, what: string): unknown {
  if (result.status < 200 || result.status >= 300) throw new ProfileClientError(errorMessage(result.body, result.status), what)
  return result.body
}

export function createProfileClient(db: ProfileDb, options: ProfileClientOptions): ProfileClient {
  return {
    async loadProfile(athleteId) {
      const data = unwrap(await db.from('athletes').select(PROFILE_COLUMNS).eq('id', athleteId).single(), 'athletes')
      const row = records(data)[0]
      if (!row) throw new ProfileClientError('profile not found', 'athletes')
      return toProfileData(row)
    },

    async saveProfile(athleteId, patch) {
      unwrap(await db.from('athletes').update({ ...patch }).eq('id', athleteId).select('id').single(), 'athletes')
    },

    async loadConnections(athleteId) {
      const data = records(
        unwrap(await db.from('connections').select('provider,status,last_sync_at,external_user_id').eq('athlete_id', athleteId), 'connections'),
      )
      const connections = data.map(toConnection).filter((c): c is ConnectionRow => c !== null)
      const strava = connections.find((c) => c.provider === 'strava' && c.status === 'active')
      if (strava) {
        try {
          const counted = await db
            .from('activities')
            .select('id', { count: 'exact', head: true })
            .eq('athlete_id', athleteId)
            .eq('source', 'strava_display')
          strava.activityCount = counted.error ? null : (counted.count ?? null)
        } catch {
          strava.activityCount = null
        }
      }
      return connections
    },

    async loadRecentAnalyses(athleteId, limit = 10) {
      const rows = records(
        unwrap(
          await db
            .from('analyses')
            .select('id,activity_id,created_at,narrative,metrics')
            .eq('athlete_id', athleteId)
            .order('created_at', { ascending: false })
            .limit(limit),
          'analyses',
        ),
      )
      const analyses = rows.map(toAnalysis)
      const ids = [...new Set(analyses.map((a) => a.activityId).filter(Boolean))]
      if (ids.length === 0) return analyses
      try {
        const activities = records(
          unwrap(await db.from('activities').select('id,name,sport,started_at').eq('athlete_id', athleteId).in('id', ids), 'activities'),
        )
        const byId = new Map(activities.map((a) => [str(a.id), a]))
        return analyses.map((analysis) => {
          const activity = byId.get(analysis.activityId)
          return activity
            ? { ...analysis, activityName: strOrNull(activity.name), sport: strOrNull(activity.sport), startedAt: strOrNull(activity.started_at) }
            : analysis
        })
      } catch {
        return analyses
      }
    },

    async exportData(athleteId) {
      const profile = unwrap(await db.from('athletes').select('*').eq('id', athleteId).single(), 'athletes')
      const activities = unwrap(
        await db.from('activities').select('*').eq('athlete_id', athleteId).order('started_at', { ascending: false }).limit(1000),
        'activities',
      )
      const sessions = unwrap(
        await db
          .from('planned_sessions')
          .select('*')
          .eq('athlete_id', athleteId)
          .order('scheduled_date', { ascending: true })
          .limit(1000),
        'planned_sessions',
      )
      const analyses = unwrap(
        await db.from('analyses').select('*').eq('athlete_id', athleteId).order('created_at', { ascending: false }).limit(500),
        'analyses',
      )
      return { exportedAt: new Date().toISOString(), profile, activities, planned_sessions: sessions, analyses }
    },

    async startConnect(provider) {
      const name = provider === 'intervals_icu' ? 'intervals-oauth' : 'strava-token-exchange'
      const body = assertOk(await options.callFunction(name, { action: 'start' }), name)
      const url = isRecord(body) && typeof body.url === 'string' ? body.url : ''
      if (!url) throw new ProfileClientError('missing authorize url', name)
      return url
    },

    async completeConnect(provider, params) {
      const name = provider === 'intervals_icu' ? 'intervals-oauth' : 'strava-token-exchange'
      const body = assertOk(await options.callFunction(name, { action: 'callback', ...params }), name)
      return isRecord(body) && body.connected === true
    },

    async disconnect(provider) {
      if (provider === 'strava') {
        assertOk(await options.callFunction('strava-token-exchange', { action: 'disconnect' }), 'strava-token-exchange')
        return
      }
      assertOk(await options.callFunction('intervals-oauth', { action: 'disconnect' }), 'intervals-oauth')
    },

    async syncNow(provider) {
      if (provider === 'intervals_icu') {
        const body = assertOk(await options.callFunction('intervals-sync', { mode: 'incremental' }), 'intervals-sync')
        return isRecord(body) && typeof body.status === 'string' ? body.status : 'ok'
      }
      const body = assertOk(await options.callFunction('strava-fetch-streams', { action: 'import' }), 'strava-fetch-streams')
      return isRecord(body) && typeof body.status === 'string' ? body.status : 'ok'
    },

    async deleteAccount(confirmation) {
      assertOk(await options.callFunction('delete-account', { confirmation }), 'delete-account')
    },
  }
}

export function supabaseProfileClient(): ProfileClient {
  const env = import.meta.env
  const base = `${String(env.VITE_SUPABASE_URL ?? '')}/functions/v1`
  const apiKey = typeof env.VITE_SUPABASE_ANON_KEY === 'string' ? env.VITE_SUPABASE_ANON_KEY : ''
  return createProfileClient(toProfileDb(supabase), {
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
