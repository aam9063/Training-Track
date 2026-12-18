// Strava API Policy 7.4: when an athlete revokes access, delete their Strava data (within 30 days; done
// immediately here). Used by the webhook (`athlete` update with authorized = "false") and by the in-app
// disconnect. Deletes the encrypted tokens, every Strava activity and its streams, and marks the connection
// revoked without keeping the Strava athlete id. intervals.icu rows are never touched.
import { findConnectionByStravaId, loadConnection, type StravaConnection, updateConnection } from './connection.ts'
import { asRows, PROVIDER, type SupabaseLike, unwrap } from './types.ts'

export interface RevokeResult {
  secrets: number
  activities: number
  streams: number
}

function count(data: unknown): number {
  return Array.isArray(data) ? data.length : 0
}

/** Deletes the athlete's Strava tokens, activities and streams. Safe to call repeatedly. */
export async function revokeAthleteStrava(db: SupabaseLike, athleteId: string, connection?: StravaConnection | null): Promise<RevokeResult> {
  const linked = connection === undefined ? await loadConnection(db, athleteId) : connection
  const result: RevokeResult = { secrets: 0, activities: 0, streams: 0 }

  if (linked) {
    result.secrets = count(unwrap('delete strava secrets', await db.from('connection_secrets')
      .delete().eq('connection_id', linked.id).eq('athlete_id', athleteId).select('id')))
  }

  const activities = asRows(unwrap('list strava activities', await db.from('activities')
    .select('id').eq('athlete_id', athleteId).eq('provider', PROVIDER)))
  for (const activity of activities) {
    result.streams += count(unwrap('delete strava streams', await db.from('activity_streams')
      .delete().eq('activity_id', activity.id).eq('athlete_id', athleteId).select('activity_id')))
  }
  result.activities = count(unwrap('delete strava activities', await db.from('activities')
    .delete().eq('athlete_id', athleteId).eq('provider', PROVIDER).select('id')))

  if (linked) {
    await updateConnection(db, linked, { status: 'revoked', external_user_id: null, scopes: [], last_sync_at: null })
  }
  return result
}

/** Webhook path: resolves the athlete from the Strava owner id. Returns null when nobody is linked to it. */
export async function revokeByStravaAthlete(db: SupabaseLike, stravaAthleteId: string): Promise<(RevokeResult & { athleteId: string }) | null> {
  const connection = await findConnectionByStravaId(db, stravaAthleteId)
  if (!connection) return null
  return { athleteId: connection.athleteId, ...await revokeAthleteStrava(db, connection.athleteId, connection) }
}
