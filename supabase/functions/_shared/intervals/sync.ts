// Idempotent intervals.icu -> Supabase sync for one athlete (activities, streams, wellness).
// Every write is scoped to the athlete that owns the intervals_icu connection and keyed on
// provider = 'intervals_icu', so Strava rows (provider 'strava') are never matched or modified.
import { decryptToken, encryptToken } from '../crypto.ts'
import { createIntervalsClient, IntervalsAuthError, type IntervalsClient, type TokenProvider } from './api.ts'
import { mapActivity, mapStreams, mapWellness, polylineFromStreams, type ActivityRow, type WellnessRow } from './map.ts'
import { isTokenExpired, OAuthTokenError, refreshAccessToken, type OAuthConfig, type TokenSet } from './oauth.ts'
import { type FetchLike, isRecord, type SupabaseLike, unwrap } from './types.ts'

export interface SyncDeps {
  db: SupabaseLike
  fetch: FetchLike
  key: CryptoKey
  oauth: OAuthConfig
  now?: () => Date
}

export interface SyncOptions {
  mode: 'backfill' | 'incremental'
  /** Days fetched on the first sync (default 90). */
  backfillDays?: number
  /** Width of each activities request (default 30 days). */
  windowDays?: number
  /** Overlap before last_sync_at on incremental runs (default 2 days) to catch late edits. */
  overlapDays?: number
}

export type SyncStatus = 'ok' | 'not_connected' | 'reauth_required'

export interface SyncReport {
  status: SyncStatus
  activities: number
  streams: number
  wellness: number
  skipped: number
  oldest: string | null
  newest: string | null
}

export interface IntervalsConnection {
  id: string
  athleteId: string
  status: string
  lastSyncAt: string | null
}

const PROVIDER = 'intervals_icu'
const DAY_MS = 86_400_000
const ACTIVITY_CONFLICT = 'athlete_id,provider,provider_activity_id'

/** Associated data binding encrypted tokens to their connection row. */
export function secretAad(connectionId: string): string {
  return `intervals_icu:connection:${connectionId}`
}

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10)
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS)
}

/** Contiguous windows [oldest date, newest date 23:59:59] covering the range, `days` wide. */
export function dateWindows(oldest: Date, newest: Date, days: number): Array<{ oldest: string; newest: string }> {
  const windows: Array<{ oldest: string; newest: string }> = []
  const last = new Date(`${isoDate(newest)}T00:00:00Z`)
  let start = new Date(`${isoDate(oldest)}T00:00:00Z`)
  while (start.getTime() <= last.getTime()) {
    const endCandidate = addDays(start, days - 1)
    const end = endCandidate.getTime() < last.getTime() ? endCandidate : last
    windows.push({ oldest: isoDate(start), newest: `${isoDate(end)}T23:59:59` })
    start = addDays(end, 1)
  }
  return windows
}

export async function loadConnection(db: SupabaseLike, athleteId: string): Promise<IntervalsConnection | null> {
  const data = unwrap('load intervals connection', await db.from('connections')
    .select('id, athlete_id, status, last_sync_at')
    .eq('athlete_id', athleteId)
    .eq('provider', PROVIDER)
    .maybeSingle())
  if (!isRecord(data) || typeof data.id !== 'string') return null
  return {
    id: data.id,
    athleteId,
    status: String(data.status ?? 'active'),
    lastSyncAt: typeof data.last_sync_at === 'string' ? data.last_sync_at : null,
  }
}

/** Resolves our athlete from the intervals.icu athlete id carried by webhooks ("2049151" or "i2049151"). */
export async function findAthleteByIntervalsId(db: SupabaseLike, intervalsAthleteId: string): Promise<string | null> {
  const bare = intervalsAthleteId.replace(/^i/, '')
  const data = unwrap('find connection by intervals athlete', await db.from('connections')
    .select('athlete_id')
    .eq('provider', PROVIDER)
    .eq('external_user_id', bare)
    .maybeSingle())
  return isRecord(data) && typeof data.athlete_id === 'string' ? data.athlete_id : null
}

async function setConnectionStatus(db: SupabaseLike, connection: IntervalsConnection, patch: Record<string, unknown>): Promise<void> {
  unwrap('update intervals connection', await db.from('connections').update(patch).eq('id', connection.id).eq('athlete_id', connection.athleteId))
}

/** Encrypts and stores a token set for the connection (insert or replace). */
export async function storeTokens(deps: SyncDeps, connectionId: string, athleteId: string, tokens: TokenSet): Promise<void> {
  const aad = secretAad(connectionId)
  unwrap('store intervals tokens', await deps.db.from('connection_secrets').upsert({
    connection_id: connectionId,
    athlete_id: athleteId,
    access_token: await encryptToken(deps.key, tokens.accessToken, aad),
    refresh_token: tokens.refreshToken ? await encryptToken(deps.key, tokens.refreshToken, aad) : null,
    expires_at: tokens.expiresAt,
  }, { onConflict: 'connection_id' }))
}

/** Token provider backed by connection_secrets: decrypts, refreshes when expired or on 401, re-encrypts. */
export function connectionTokens(deps: SyncDeps, connection: IntervalsConnection): TokenProvider {
  const now = () => deps.now?.() ?? new Date()
  let current: string | null = null
  let refreshToken: string | null = null

  async function refresh(): Promise<string | null> {
    if (!refreshToken) {
      await setConnectionStatus(deps.db, connection, { status: 'expired' })
      return null
    }
    try {
      const tokens = await refreshAccessToken(deps.fetch, deps.oauth, refreshToken, now())
      await storeTokens(deps, connection.id, connection.athleteId, tokens)
      current = tokens.accessToken
      refreshToken = tokens.refreshToken
      return current
    } catch (error) {
      if (error instanceof OAuthTokenError && error.status !== null && error.status < 500) {
        await setConnectionStatus(deps.db, connection, { status: 'expired' })
        return null
      }
      throw error
    }
  }

  return {
    async get() {
      if (current) return current
      const secret = unwrap('load intervals tokens', await deps.db.from('connection_secrets')
        .select('access_token, refresh_token, expires_at')
        .eq('connection_id', connection.id)
        .eq('athlete_id', connection.athleteId)
        .maybeSingle())
      if (!isRecord(secret) || typeof secret.access_token !== 'string') {
        await setConnectionStatus(deps.db, connection, { status: 'expired' })
        throw new IntervalsAuthError('no stored intervals.icu token for this connection')
      }
      const aad = secretAad(connection.id)
      refreshToken = typeof secret.refresh_token === 'string' ? await decryptToken(deps.key, secret.refresh_token, aad) : null
      const expiresAt = typeof secret.expires_at === 'string' ? secret.expires_at : null
      if (isTokenExpired(expiresAt, now())) {
        const fresh = await refresh()
        if (!fresh) throw new IntervalsAuthError()
        return fresh
      }
      current = await decryptToken(deps.key, secret.access_token, aad)
      return current
    },
    refresh,
  }
}

async function upsertActivityWithStreams(deps: SyncDeps, client: IntervalsClient, row: ActivityRow): Promise<void> {
  const streams = await client.getStreams(row.provider_activity_id)
  const saved = unwrap('upsert activity', await deps.db.from('activities')
    .upsert({ ...row, polyline: polylineFromStreams(streams) }, { onConflict: ACTIVITY_CONFLICT })
    .select('id, athlete_id, provider')
    .single())
  if (!isRecord(saved) || typeof saved.id !== 'string' || saved.athlete_id !== row.athlete_id || saved.provider !== PROVIDER) {
    throw new Error(`activity upsert returned an unexpected row for ${row.provider_activity_id}`)
  }
  unwrap('upsert activity streams', await deps.db.from('activity_streams')
    .upsert({ ...mapStreams(row.athlete_id, saved.id, streams) }, { onConflict: 'activity_id' }))
}

async function upsertWellness(deps: SyncDeps, rows: WellnessRow[]): Promise<void> {
  if (rows.length === 0) return
  unwrap('upsert wellness', await deps.db.from('wellness').upsert(rows.map((r) => ({ ...r })), { onConflict: 'athlete_id,date' }))
}

function emptyReport(status: SyncStatus): SyncReport {
  return { status, activities: 0, streams: 0, wellness: 0, skipped: 0, oldest: null, newest: null }
}

/** Backfill or incremental sync of activities (+ streams) and wellness for one athlete. */
export async function runSync(deps: SyncDeps, athleteId: string, options: SyncOptions): Promise<SyncReport> {
  const connection = await loadConnection(deps.db, athleteId)
  if (!connection) return emptyReport('not_connected')
  const now = deps.now?.() ?? new Date()
  const client = createIntervalsClient(deps.fetch, connectionTokens(deps, connection))

  const overlap = options.overlapDays ?? 2
  const from = options.mode === 'incremental' && connection.lastSyncAt
    ? addDays(new Date(connection.lastSyncAt), -overlap)
    : addDays(now, -(options.backfillDays ?? 90))
  const windows = dateWindows(from, now, options.windowDays ?? 30)
  const report: SyncReport = { ...emptyReport('ok'), oldest: windows[0]?.oldest ?? null, newest: windows.at(-1)?.newest ?? null }

  try {
    for (const window of windows) {
      for (const raw of await client.listActivities(window.oldest, window.newest)) {
        const row = mapActivity(athleteId, raw)
        if (!row) {
          report.skipped += 1
          continue
        }
        await upsertActivityWithStreams(deps, client, row)
        report.activities += 1
        report.streams += 1
      }
    }
    const wellness = (await client.listWellness(isoDate(from), isoDate(now)))
      .map((raw) => mapWellness(athleteId, raw))
      .filter((row): row is WellnessRow => row !== null)
    await upsertWellness(deps, wellness)
    report.wellness = wellness.length
  } catch (error) {
    if (error instanceof IntervalsAuthError) return { ...emptyReport('reauth_required'), oldest: report.oldest, newest: report.newest }
    throw error
  }

  await setConnectionStatus(deps.db, connection, { status: 'active', last_sync_at: now.toISOString() })
  return report
}

export type ActivitySyncResult = 'upserted' | 'skipped' | 'not_connected' | 'reauth_required'

/** Syncs one activity by intervals.icu id (webhook path). */
export async function syncActivity(deps: SyncDeps, athleteId: string, intervalsActivityId: string): Promise<ActivitySyncResult> {
  const connection = await loadConnection(deps.db, athleteId)
  if (!connection) return 'not_connected'
  const client = createIntervalsClient(deps.fetch, connectionTokens(deps, connection))
  try {
    const row = mapActivity(athleteId, await client.getActivity(intervalsActivityId))
    if (!row) return 'skipped'
    await upsertActivityWithStreams(deps, client, row)
    return 'upserted'
  } catch (error) {
    if (error instanceof IntervalsAuthError) return 'reauth_required'
    throw error
  }
}

/** Re-reads wellness for the last `days` days (webhook path). */
export async function syncRecentWellness(deps: SyncDeps, athleteId: string, days = 3): Promise<ActivitySyncResult> {
  const connection = await loadConnection(deps.db, athleteId)
  if (!connection) return 'not_connected'
  const now = deps.now?.() ?? new Date()
  const client = createIntervalsClient(deps.fetch, connectionTokens(deps, connection))
  try {
    const rows = (await client.listWellness(isoDate(addDays(now, -days)), isoDate(now)))
      .map((raw) => mapWellness(athleteId, raw))
      .filter((row): row is WellnessRow => row !== null)
    await upsertWellness(deps, rows)
    return 'upserted'
  } catch (error) {
    if (error instanceof IntervalsAuthError) return 'reauth_required'
    throw error
  }
}
