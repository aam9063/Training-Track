// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest'
import { importTokenKey } from '../crypto.ts'
import { STRAVA_API_BASE } from './api.ts'
import { detailRun, runStreams, summaryRide, summaryRun } from './fixtures.ts'
import { importActivityDetail, importRecent, syncStravaActivity } from './sync.ts'
import { fakeFetch, type FakeRoute, type FakeStravaDb, newStravaDb, seedStravaConnection } from './testing.ts'
import type { StravaDeps } from './types.ts'

const ANA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const BEA = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const CONN_ANA = 'c0aa0000-0000-4000-8000-000000000001'
const NOW = new Date('2024-11-25T12:00:00Z')
const OAUTH = { clientId: '123', clientSecret: 'shh', redirectUri: 'https://app.example/connect/strava', scope: 'read,activity:read_all' }
const KEY = btoa(String.fromCharCode(...Array.from({ length: 32 }, (_, i) => i * 5)))

let key: CryptoKey
let db: FakeStravaDb

function setup(routes: FakeRoute[]): { deps: StravaDeps; calls: ReturnType<typeof fakeFetch>['calls'] } {
  const fetch = fakeFetch(routes)
  return { deps: { db, fetch: fetch.fn, key, oauth: OAUTH, now: () => NOW }, calls: fetch.calls }
}

beforeEach(async () => {
  key = await importTokenKey(KEY)
  db = newStravaDb(() => NOW)
  await seedStravaConnection(db, key, { athleteId: ANA, connectionId: CONN_ANA, stravaAthleteId: '9001', access: 'acc-ana', refresh: 'ref-ana', expiresAt: '2024-11-25T18:00:00Z' })
})

describe('importRecent', () => {
  it('imports summaries as display-only rows stamped with fetched_at and updates the connection', async () => {
    const { deps, calls } = setup([{ method: 'GET', url: `${STRAVA_API_BASE}/athlete/activities`, json: [summaryRun, summaryRide, { id: 1 }] }])

    expect(await importRecent(deps, ANA)).toEqual({ status: 'ok', imported: 2, skipped: 1, purged: 0 })

    const rows = db.rows('activities')
    expect(rows.map((r) => r.provider_activity_id)).toEqual(['154504250376', '154504250377'])
    for (const row of rows) {
      expect(row).toMatchObject({ athlete_id: ANA, provider: 'strava', source: 'strava_display', fetched_at: NOW.toISOString() })
    }
    expect(rows.some((r) => r.source === 'intervals_icu')).toBe(false)
    expect(new URL(calls[0]!.url).searchParams.get('after')).toBe(String(NOW.getTime() / 1000 - 30 * 86_400))
    expect(db.rows('connections')[0]).toMatchObject({ status: 'active', last_sync_at: NOW.toISOString() })
  })

  it('purges the athlete expired rows before importing and refreshes fetched_at of re-listed rows', async () => {
    db.seed('activities', [
      { id: 'old', athlete_id: ANA, provider: 'strava', source: 'strava_display', provider_activity_id: '1', fetched_at: '2024-11-10T00:00:00Z' },
      { id: 'run', athlete_id: ANA, provider: 'strava', source: 'strava_display', provider_activity_id: '154504250376', fetched_at: '2024-11-20T00:00:00Z' },
    ])
    const { deps } = setup([{ method: 'GET', url: `${STRAVA_API_BASE}/athlete/activities`, json: [summaryRun] }])

    expect(await importRecent(deps, ANA, { days: 7 })).toMatchObject({ status: 'ok', imported: 1, purged: 1 })
    expect(db.rows('activities')).toHaveLength(1)
    expect(db.rows('activities')[0]).toMatchObject({ id: 'run', fetched_at: NOW.toISOString() })
    expect(db.rpcCalls[0]).toEqual({ fn: 'purge_expired_strava_cache', args: { p_athlete_id: ANA } })
  })

  it('pages until a short page and caps the window at 90 days', async () => {
    const page = Array.from({ length: 100 }, (_, i) => ({ ...summaryRun, id: 1000 + i }))
    const { deps, calls } = setup([
      { method: 'GET', url: /page=1&/, json: page },
      { method: 'GET', url: /page=2&/, json: [summaryRide] },
    ])
    expect(await importRecent(deps, ANA, { days: 400 })).toMatchObject({ imported: 101 })
    expect(calls).toHaveLength(2)
    expect(new URL(calls[0]!.url).searchParams.get('after')).toBe(String(NOW.getTime() / 1000 - 90 * 86_400))
  })

  it('reports not_connected for an athlete without Strava, after still purging their rows', async () => {
    db.seed('activities', [{ id: 'b-old', athlete_id: BEA, provider: 'strava', provider_activity_id: '7', fetched_at: '2024-11-01T00:00:00Z' }])
    const { deps, calls } = setup([])
    expect(await importRecent(deps, BEA)).toEqual({ status: 'not_connected', imported: 0, skipped: 0, purged: 1 })
    expect(calls).toEqual([])
  })

  it('reports reauth_required when Strava keeps rejecting the token', async () => {
    const { deps } = setup([
      { method: 'GET', url: `${STRAVA_API_BASE}/athlete/activities`, status: 401, json: {} },
      { method: 'POST', url: 'https://www.strava.com/oauth/token', status: 401, json: {} },
    ])
    expect(await importRecent(deps, ANA)).toMatchObject({ status: 'reauth_required' })
    expect(db.rows('connections')[0]?.status).toBe('expired')
  })
})

describe('importActivityDetail', () => {
  it('stores the full polyline and streams for the caller own Strava activity', async () => {
    db.seed('activities', [{ id: 'run', athlete_id: ANA, provider: 'strava', source: 'strava_display', provider_activity_id: '154504250376', polyline: 'summary~poly', fetched_at: '2024-11-24T00:00:00Z' }])
    const { deps } = setup([
      { method: 'GET', url: `${STRAVA_API_BASE}/activities/154504250376`, json: detailRun },
      { method: 'GET', url: `${STRAVA_API_BASE}/activities/154504250376/streams`, json: runStreams },
    ])

    expect(await importActivityDetail(deps, ANA, 'run')).toBe('upserted')
    expect(db.rows('activities')[0]).toMatchObject({ id: 'run', polyline: 'full~poly', calories: 712, source: 'strava_display', fetched_at: NOW.toISOString() })
    expect(db.rows('activity_streams')).toEqual([expect.objectContaining({ activity_id: 'run', athlete_id: ANA, heartrate: [120, 128, 133, 139], fetched_at: NOW.toISOString() })])
  })

  it('cannot reach another athlete activity or an intervals.icu row', async () => {
    db.seed('activities', [
      { id: 'bea-run', athlete_id: BEA, provider: 'strava', provider_activity_id: '5', fetched_at: NOW.toISOString() },
      { id: 'ana-int', athlete_id: ANA, provider: 'intervals_icu', provider_activity_id: 'i5', fetched_at: null },
    ])
    const { deps, calls } = setup([])
    expect(await importActivityDetail(deps, ANA, 'bea-run')).toBe('not_found')
    expect(await importActivityDetail(deps, ANA, 'ana-int')).toBe('not_found')
    expect(calls).toEqual([])
  })
})

describe('syncStravaActivity', () => {
  it('deletes our copy and its streams when Strava no longer returns the activity', async () => {
    db.seed('activities', [{ id: 'run', athlete_id: ANA, provider: 'strava', provider_activity_id: '42', fetched_at: NOW.toISOString() }])
    db.seed('activity_streams', [{ activity_id: 'run', athlete_id: ANA, fetched_at: NOW.toISOString() }])
    const { deps } = setup([{ method: 'GET', url: `${STRAVA_API_BASE}/activities/42`, status: 404, json: {} }])

    expect(await syncStravaActivity(deps, ANA, '42')).toBe('gone')
    expect(db.rows('activities')).toEqual([])
    expect(db.rows('activity_streams')).toEqual([])
  })

  it('does nothing for a revoked connection', async () => {
    db.rows('connections')[0]!.status = 'revoked'
    const { deps, calls } = setup([])
    expect(await syncStravaActivity(deps, ANA, '42')).toBe('not_connected')
    expect(calls).toEqual([])
  })
})
