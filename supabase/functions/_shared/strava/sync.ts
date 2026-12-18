// Display-only Strava import for one athlete. Every write is scoped to the athlete that owns the Strava
// connection and keyed on provider = 'strava', so intervals.icu rows are never matched or modified.
// Each import refreshes fetched_at (the 7-day cache clock) and purges the athlete's expired rows first.
import { connectionTokens, createStravaClient, StravaAuthError, type StravaClient } from './api.ts'
import { loadConnection, type StravaConnection, updateConnection } from './connection.ts'
import { mapActivity, mapStreams, polylineFromStreams, type StravaActivityRow } from './map.ts'
import { purgeExpired } from './retention.ts'
import { asRows, isRecord, PROVIDER, type StravaDeps, unwrap } from './types.ts'

const ACTIVITY_CONFLICT = 'athlete_id,provider,provider_activity_id'
const DAY_MS = 86_400_000
export const DEFAULT_IMPORT_DAYS = 30
export const MAX_IMPORT_DAYS = 90
const PER_PAGE = 100
const MAX_PAGES = 5

export type ImportStatus = 'ok' | 'not_connected' | 'reauth_required'

export interface ImportReport {
  status: ImportStatus
  imported: number
  skipped: number
  purged: number
}

export type ActivityResult = 'upserted' | 'gone' | 'not_found' | 'not_connected' | 'reauth_required'

async function activeConnection(deps: StravaDeps, athleteId: string): Promise<StravaConnection | null> {
  const connection = await loadConnection(deps.db, athleteId)
  return connection && connection.status !== 'revoked' ? connection : null
}

function clientFor(deps: StravaDeps, connection: StravaConnection): StravaClient {
  return createStravaClient(deps.fetch, connectionTokens(deps, connection), () => deps.now?.() ?? new Date())
}

async function upsertActivity(deps: StravaDeps, row: StravaActivityRow): Promise<string> {
  const saved = unwrap('upsert strava activity', await deps.db.from('activities')
    .upsert({ ...row }, { onConflict: ACTIVITY_CONFLICT })
    .select('id, athlete_id, provider')
    .single())
  if (!isRecord(saved) || typeof saved.id !== 'string' || saved.athlete_id !== row.athlete_id || saved.provider !== PROVIDER) {
    throw new Error(`strava activity upsert returned an unexpected row for ${row.provider_activity_id}`)
  }
  return saved.id
}

/** Deletes one Strava activity (and its streams) of the athlete. Returns the number of activities deleted. */
export async function deleteStravaActivity(deps: Pick<StravaDeps, 'db'>, athleteId: string, stravaActivityId: string): Promise<number> {
  const rows = asRows(unwrap('find strava activity', await deps.db.from('activities')
    .select('id').eq('athlete_id', athleteId).eq('provider', PROVIDER).eq('provider_activity_id', stravaActivityId)))
  for (const row of rows) {
    unwrap('delete strava streams', await deps.db.from('activity_streams').delete().eq('activity_id', row.id).eq('athlete_id', athleteId))
  }
  const deleted = unwrap('delete strava activity', await deps.db.from('activities')
    .delete().eq('athlete_id', athleteId).eq('provider', PROVIDER).eq('provider_activity_id', stravaActivityId).select('id'))
  return Array.isArray(deleted) ? deleted.length : 0
}

/** Imports the summaries of the athlete's activities that started in the last `days` days. */
export async function importRecent(deps: StravaDeps, athleteId: string, options: { days?: number } = {}): Promise<ImportReport> {
  const now = deps.now?.() ?? new Date()
  const purged = (await purgeExpired(deps.db, athleteId)).activities
  const connection = await activeConnection(deps, athleteId)
  if (!connection) return { status: 'not_connected', imported: 0, skipped: 0, purged }

  const days = Math.min(Math.max(Math.floor(options.days ?? DEFAULT_IMPORT_DAYS), 1), MAX_IMPORT_DAYS)
  const after = Math.floor((now.getTime() - days * DAY_MS) / 1000)
  const client = clientFor(deps, connection)
  const report: ImportReport = { status: 'ok', imported: 0, skipped: 0, purged }

  try {
    for (let page = 1; page <= MAX_PAGES; page++) {
      const batch = await client.listActivities({ after, page, perPage: PER_PAGE })
      for (const raw of batch) {
        const row = mapActivity(athleteId, raw, now)
        if (!row) {
          report.skipped += 1
          continue
        }
        await upsertActivity(deps, row)
        report.imported += 1
      }
      if (batch.length < PER_PAGE) break
    }
  } catch (error) {
    if (error instanceof StravaAuthError) return { ...report, status: 'reauth_required' }
    throw error
  }

  await updateConnection(deps.db, connection, { status: 'active', last_sync_at: now.toISOString() })
  return report
}

async function fetchDetailAndStreams(deps: StravaDeps, client: StravaClient, athleteId: string, stravaActivityId: string): Promise<ActivityResult> {
  const now = deps.now?.() ?? new Date()
  const detail = await client.getActivity(stravaActivityId)
  const row = detail === null ? null : mapActivity(athleteId, detail, now)
  if (!row) {
    await deleteStravaActivity(deps, athleteId, stravaActivityId)
    return 'gone'
  }
  const streams = await client.getStreams(stravaActivityId)
  const id = await upsertActivity(deps, { ...row, polyline: row.polyline ?? polylineFromStreams(streams) })
  if (streams !== null) {
    unwrap('upsert strava streams', await deps.db.from('activity_streams')
      .upsert({ ...mapStreams(athleteId, id, streams, now) }, { onConflict: 'activity_id' }))
  }
  return 'upserted'
}

/** Webhook path (create / update): fetches detail + streams by Strava id; a 404 deletes our copy. */
export async function syncStravaActivity(deps: StravaDeps, athleteId: string, stravaActivityId: string): Promise<ActivityResult> {
  const connection = await activeConnection(deps, athleteId)
  if (!connection) return 'not_connected'
  try {
    return await fetchDetailAndStreams(deps, clientFor(deps, connection), athleteId, stravaActivityId)
  } catch (error) {
    if (error instanceof StravaAuthError) return 'reauth_required'
    throw error
  }
}

/** App path: refreshes one of the caller's Strava activities (detail polyline + streams) by our row id. */
export async function importActivityDetail(deps: StravaDeps, athleteId: string, activityId: string): Promise<ActivityResult> {
  const row = unwrap('load strava activity', await deps.db.from('activities')
    .select('id, provider_activity_id')
    .eq('id', activityId)
    .eq('athlete_id', athleteId)
    .eq('provider', PROVIDER)
    .maybeSingle())
  if (!isRecord(row) || typeof row.provider_activity_id !== 'string') return 'not_found'
  const result = await syncStravaActivity(deps, athleteId, row.provider_activity_id)
  await purgeExpired(deps.db, athleteId)
  return result
}
