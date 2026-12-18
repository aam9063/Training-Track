// Test doubles for the Strava modules: the intervals.icu routed fetch and in-memory Supabase client, plus
// an `rpc` that mirrors public.purge_expired_strava_cache (pgTAP covers the real function).
// Only imported by *.test.ts files.
import { encryptToken } from '../crypto.ts'
import { FakeDb, type FakeDbOptions } from '../intervals/testing.ts'
import { secretAad } from './connection.ts'
import type { DbResponse, Row, StravaDb } from './types.ts'

export { fakeFetch, type FakeCall, type FakeRoute } from '../intervals/testing.ts'

const SEVEN_DAYS_MS = 7 * 86_400_000

function expired(value: unknown, cutoff: number): boolean {
  return typeof value !== 'string' || Date.parse(value) < cutoff
}

export class FakeStravaDb extends FakeDb implements StravaDb {
  readonly rpcCalls: Array<{ fn: string; args: Record<string, unknown> | undefined }> = []

  constructor(private readonly clock: () => Date, options: FakeDbOptions = {}) {
    super(options)
  }

  rpc(fn: string, args?: Record<string, unknown>): PromiseLike<DbResponse> {
    this.rpcCalls.push({ fn, args })
    if (fn !== 'purge_expired_strava_cache') return Promise.resolve({ data: null, error: { message: `unknown function ${fn}` } })
    const athleteId = args?.p_athlete_id ?? null
    const cutoff = this.clock().getTime() - SEVEN_DAYS_MS
    const activities = this.rows('activities')
    const inScope = (row: Row) => row.provider === 'strava' && (athleteId === null || row.athlete_id === athleteId)
    const stravaIds = new Map(activities.filter(inScope).map((row) => [row.id, row]))
    const streams = this.rows('activity_streams')
    const keptStreams = streams.filter((s) => {
      const activity = stravaIds.get(s.activity_id)
      return !activity || !(expired(s.fetched_at, cutoff) || expired(activity.fetched_at, cutoff))
    })
    const streamsDeleted = streams.length - keptStreams.length
    streams.splice(0, streams.length, ...keptStreams)
    const keptActivities = activities.filter((row) => !(inScope(row) && expired(row.fetched_at, cutoff)))
    const activitiesDeleted = activities.length - keptActivities.length
    activities.splice(0, activities.length, ...keptActivities)
    return Promise.resolve({ data: { activities: activitiesDeleted, streams: streamsDeleted }, error: null })
  }
}

/** Seeds an active Strava connection with encrypted tokens. */
export async function seedStravaConnection(db: FakeStravaDb, key: CryptoKey, params: {
  athleteId: string
  connectionId: string
  stravaAthleteId: string
  access: string
  refresh: string
  expiresAt: string
}): Promise<void> {
  const aad = secretAad(params.connectionId)
  db.seed('connections', [{
    id: params.connectionId,
    athlete_id: params.athleteId,
    provider: 'strava',
    external_user_id: params.stravaAthleteId,
    status: 'active',
    scopes: ['read', 'activity:read_all'],
    last_sync_at: null,
  }])
  db.seed('connection_secrets', [{
    id: `s-${params.connectionId}`,
    connection_id: params.connectionId,
    athlete_id: params.athleteId,
    access_token: await encryptToken(key, params.access, aad),
    refresh_token: await encryptToken(key, params.refresh, aad),
    expires_at: params.expiresAt,
  }])
}

export function newStravaDb(clock: () => Date): FakeStravaDb {
  return new FakeStravaDb(clock, {
    uniques: {
      activities: [['athlete_id', 'provider', 'provider_activity_id']],
      connections: [['athlete_id', 'provider'], ['provider', 'external_user_id']],
      connection_secrets: [['connection_id']],
    },
    keyless: ['activity_streams'],
  })
}
