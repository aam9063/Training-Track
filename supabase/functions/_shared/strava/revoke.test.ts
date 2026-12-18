// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest'
import { importTokenKey } from '../crypto.ts'
import { revokeAthleteStrava, revokeByStravaAthlete } from './revoke.ts'
import { type FakeStravaDb, newStravaDb, seedStravaConnection } from './testing.ts'

const ANA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const BEA = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const CONN_ANA = 'c0aa0000-0000-4000-8000-000000000001'
const CONN_BEA = 'c0bb0000-0000-4000-8000-000000000001'
const NOW = new Date('2024-11-25T12:00:00Z')
const KEY = btoa(String.fromCharCode(...Array.from({ length: 32 }, (_, i) => i + 11)))

let db: FakeStravaDb

beforeEach(async () => {
  const key = await importTokenKey(KEY)
  db = newStravaDb(() => NOW)
  await seedStravaConnection(db, key, { athleteId: ANA, connectionId: CONN_ANA, stravaAthleteId: '9001', access: 'a', refresh: 'r', expiresAt: '2024-11-25T18:00:00Z' })
  await seedStravaConnection(db, key, { athleteId: BEA, connectionId: CONN_BEA, stravaAthleteId: '9002', access: 'b', refresh: 'r', expiresAt: '2024-11-25T18:00:00Z' })
  db.seed('connections', [{ id: 'c-int', athlete_id: ANA, provider: 'intervals_icu', external_user_id: '2049151', status: 'active' }])
  db.seed('connection_secrets', [{ id: 's-int', connection_id: 'c-int', athlete_id: ANA, access_token: 'v1.x.y' }])
  db.seed('activities', [
    { id: 'ana-s1', athlete_id: ANA, provider: 'strava', source: 'strava_display', provider_activity_id: '1', fetched_at: NOW.toISOString() },
    { id: 'ana-s2', athlete_id: ANA, provider: 'strava', source: 'strava_display', provider_activity_id: '2', fetched_at: NOW.toISOString() },
    { id: 'ana-i1', athlete_id: ANA, provider: 'intervals_icu', source: 'intervals_icu', provider_activity_id: 'i1', fetched_at: null },
    { id: 'bea-s1', athlete_id: BEA, provider: 'strava', source: 'strava_display', provider_activity_id: '3', fetched_at: NOW.toISOString() },
  ])
  db.seed('activity_streams', [
    { activity_id: 'ana-s1', athlete_id: ANA },
    { activity_id: 'ana-i1', athlete_id: ANA },
    { activity_id: 'bea-s1', athlete_id: BEA },
  ])
})

describe('revokeAthleteStrava', () => {
  it('deletes the Strava tokens, activities and streams of the athlete only', async () => {
    expect(await revokeAthleteStrava(db, ANA)).toEqual({ secrets: 1, activities: 2, streams: 1 })

    expect(db.rows('activities').map((r) => r.id)).toEqual(['ana-i1', 'bea-s1'])
    expect(db.rows('activity_streams').map((r) => r.activity_id)).toEqual(['ana-i1', 'bea-s1'])
    expect(db.rows('connection_secrets').map((r) => r.connection_id)).toEqual([CONN_BEA, 'c-int'])
    const ana = db.rows('connections').find((r) => r.id === CONN_ANA)
    expect(ana).toMatchObject({ status: 'revoked', external_user_id: null, scopes: [], last_sync_at: null })
    expect(db.rows('connections').find((r) => r.id === 'c-int')).toMatchObject({ status: 'active', external_user_id: '2049151' })
    expect(db.rows('connections').find((r) => r.id === CONN_BEA)).toMatchObject({ status: 'active', external_user_id: '9002' })
  })

  it('is idempotent', async () => {
    await revokeAthleteStrava(db, ANA)
    expect(await revokeAthleteStrava(db, ANA)).toEqual({ secrets: 0, activities: 0, streams: 0 })
  })

  it('still deletes Strava rows when no connection row exists', async () => {
    db.rows('connections').splice(0)
    expect(await revokeAthleteStrava(db, ANA)).toEqual({ secrets: 0, activities: 2, streams: 1 })
  })
})

describe('revokeByStravaAthlete', () => {
  it('resolves the athlete from the Strava owner id', async () => {
    expect(await revokeByStravaAthlete(db, '9002')).toEqual({ athleteId: BEA, secrets: 1, activities: 1, streams: 1 })
    expect(db.rows('activities').map((r) => r.id)).toEqual(['ana-s1', 'ana-s2', 'ana-i1'])
  })

  it('returns null for an unknown Strava athlete and deletes nothing', async () => {
    expect(await revokeByStravaAthlete(db, '777')).toBeNull()
    expect(db.rows('activities')).toHaveLength(4)
    expect(db.rows('connection_secrets')).toHaveLength(3)
  })
})
