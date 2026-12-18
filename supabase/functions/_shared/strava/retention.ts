// Strava API Policy 6.2: Strava data may be cached for at most seven (7) days. Rows carry `fetched_at`;
// public.purge_expired_strava_cache() deletes expired Strava activities and streams (hourly via pg_cron,
// and for one athlete on every sync / webhook through purgeExpired). Readers skip expired rows with isExpired
// or by filtering on cacheCutoff().
import { isRecord, type StravaDb, unwrap } from './types.ts'

export const STRAVA_CACHE_MAX_AGE_DAYS = 7
const DAY_MS = 86_400_000

/** Oldest `fetched_at` that may still be served. */
export function cacheCutoff(now: Date = new Date()): Date {
  return new Date(now.getTime() - STRAVA_CACHE_MAX_AGE_DAYS * DAY_MS)
}

/** True when a Strava row must no longer be served (missing or unreadable fetched_at counts as expired). */
export function isExpired(fetchedAt: string | null | undefined, now: Date = new Date()): boolean {
  if (!fetchedAt) return true
  const time = Date.parse(fetchedAt)
  if (Number.isNaN(time)) return true
  return time < cacheCutoff(now).getTime()
}

export interface PurgeResult {
  activities: number
  streams: number
}

/** Runs the database purge, for one athlete or (no id) for everyone. */
export async function purgeExpired(db: StravaDb, athleteId?: string): Promise<PurgeResult> {
  const data = unwrap('purge expired strava cache', await db.rpc('purge_expired_strava_cache', { p_athlete_id: athleteId ?? null }))
  return {
    activities: isRecord(data) && typeof data.activities === 'number' ? data.activities : 0,
    streams: isRecord(data) && typeof data.streams === 'number' ? data.streams : 0,
  }
}
