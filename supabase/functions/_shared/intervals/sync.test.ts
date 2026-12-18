// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest'
import { decryptToken, encryptToken, importTokenKey } from '../crypto.ts'
import { dateWindows, findAthleteByIntervalsId, runSync, secretAad, syncActivity, type SyncDeps } from './sync.ts'
import { rideActivity, rideStreams, runActivity, runStreams, stravaStub, tokenResponse, wellnessDay, wellnessSparse } from './fixtures.ts'
import { FakeDb, fakeFetch, type FakeRoute } from './testing.ts'

const BASE = 'https://intervals.icu/api/v1'
const ANA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const BEA = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const CONN_ANA = 'c0aa0000-0000-4000-8000-000000000001'
const CONN_BEA = 'c0bb0000-0000-4000-8000-000000000001'
const NOW = new Date('2024-11-25T12:00:00Z')
const OAUTH = { clientId: '123', clientSecret: 'shh', redirectUri: 'https://app.example/connect/intervals' }
const KEY = btoa(String.fromCharCode(...Array.from({ length: 32 }, (_, i) => i * 3)))

let key: CryptoKey
let db: FakeDb

function newDb(): FakeDb {
  return new FakeDb({
    uniques: {
      activities: [['athlete_id', 'provider', 'provider_activity_id']],
      connections: [['athlete_id', 'provider'], ['provider', 'external_user_id']],
      wellness: [['athlete_id', 'date']],
    },
    keyless: ['activity_streams'],
  })
}

async function seedConnection(athleteId: string, connectionId: string, intervalsId: string, secret: { access: string; refresh?: string; expiresAt?: string }, lastSyncAt: string | null = null) {
  db.seed('connections', [{ id: connectionId, athlete_id: athleteId, provider: 'intervals_icu', external_user_id: intervalsId, intervals_athlete_id: intervalsId, status: 'active', last_sync_at: lastSyncAt }])
  db.seed('connection_secrets', [{
    id: `s-${connectionId}`,
    connection_id: connectionId,
    athlete_id: athleteId,
    access_token: await encryptToken(key, secret.access, secretAad(connectionId)),
    refresh_token: secret.refresh ? await encryptToken(key, secret.refresh, secretAad(connectionId)) : null,
    expires_at: secret.expiresAt ?? null,
  }])
}

function deps(routes: FakeRoute[]): { deps: SyncDeps; calls: ReturnType<typeof fakeFetch>['calls'] } {
  const fetch = fakeFetch(routes)
  return { deps: { db, fetch: fetch.fn, key, oauth: OAUTH, now: () => NOW }, calls: fetch.calls }
}

const happyRoutes = (): FakeRoute[] => [
  { method: 'GET', url: `${BASE}/athlete/0/activities`, json: [rideActivity, runActivity, stravaStub], once: true },
  { method: 'GET', url: `${BASE}/athlete/0/activities`, json: [] },
  { method: 'GET', url: `${BASE}/activity/i55751783/streams.json`, json: runStreams },
  { method: 'GET', url: `${BASE}/activity/i55751790/streams.json`, json: rideStreams },
  { method: 'GET', url: `${BASE}/athlete/0/wellness`, json: [wellnessDay, wellnessSparse] },
]

beforeEach(async () => {
  key = await importTokenKey(KEY)
  db = newDb()
  await seedConnection(ANA, CONN_ANA, '2049151', { access: 'tok-ana' })
})

describe('dateWindows', () => {
  it('splits a range into contiguous inclusive windows', () => {
    expect(dateWindows(new Date('2024-11-01T09:00:00Z'), new Date('2024-11-25T12:00:00Z'), 10)).toEqual([
      { oldest: '2024-11-01', newest: '2024-11-10T23:59:59' },
      { oldest: '2024-11-11', newest: '2024-11-20T23:59:59' },
      { oldest: '2024-11-21', newest: '2024-11-25T23:59:59' },
    ])
  })
})

describe('runSync backfill', () => {
  it('upserts activities, streams and wellness for the connected athlete only', async () => {
    const { deps: d, calls } = deps(happyRoutes())
    const report = await runSync(d, ANA, { mode: 'backfill', backfillDays: 20, windowDays: 10 })
    expect(report).toEqual({ status: 'ok', activities: 2, streams: 2, wellness: 2, skipped: 1, oldest: '2024-11-05', newest: '2024-11-25T23:59:59' })

    const activities = db.rows('activities')
    expect(activities.map((a) => [a.athlete_id, a.provider, a.source, a.provider_activity_id, a.sport])).toEqual([
      [ANA, 'intervals_icu', 'intervals_icu', 'i55751790', 'cycling'],
      [ANA, 'intervals_icu', 'intervals_icu', 'i55751783', 'running'],
    ])
    const run = activities.find((a) => a.provider_activity_id === 'i55751783')!
    expect(run.polyline).toEqual(expect.any(String))
    const streams = db.rows('activity_streams')
    expect(streams.map((s) => s.activity_id).sort()).toEqual(activities.map((a) => a.id).sort())
    expect(streams.every((s) => s.athlete_id === ANA)).toBe(true)
    expect(db.rows('wellness').map((w) => [w.athlete_id, w.date])).toEqual([[ANA, '2024-11-20'], [ANA, '2024-11-21']])
    expect(db.rows('connections')[0]).toMatchObject({ status: 'active', last_sync_at: NOW.toISOString() })

    const listed = calls.filter((c) => c.url.startsWith(`${BASE}/athlete/0/activities`)).map((c) => new URL(c.url).searchParams.get('oldest'))
    expect(listed).toEqual(['2024-11-05', '2024-11-15', '2024-11-25'])
    expect(calls.every((c) => c.headers.authorization === 'Bearer tok-ana')).toBe(true)
  })

  it('is idempotent: a second run updates the same rows', async () => {
    await runSync(deps(happyRoutes()).deps, ANA, { mode: 'backfill', backfillDays: 20, windowDays: 10 })
    const ids = db.rows('activities').map((a) => a.id)
    await runSync(deps(happyRoutes()).deps, ANA, { mode: 'backfill', backfillDays: 20, windowDays: 10 })
    expect(db.rows('activities').map((a) => a.id)).toEqual(ids)
    expect(db.rows('activity_streams')).toHaveLength(2)
    expect(db.rows('wellness')).toHaveLength(2)
  })

  it('never touches Strava rows, even with the same external id', async () => {
    const strava = { id: 'strava-row', athlete_id: ANA, provider: 'strava', source: 'strava_display', provider_activity_id: 'i55751783', sport: 'running', name: 'Strava copy' }
    db.seed('activities', [strava])
    db.seed('activity_streams', [{ activity_id: 'strava-row', athlete_id: ANA, time_s: [0, 1] }])
    await runSync(deps(happyRoutes()).deps, ANA, { mode: 'backfill', backfillDays: 20, windowDays: 10 })
    expect(db.rows('activities').find((a) => a.id === 'strava-row')).toEqual(strava)
    expect(db.rows('activity_streams').find((s) => s.activity_id === 'strava-row')).toEqual({ activity_id: 'strava-row', athlete_id: ANA, time_s: [0, 1] })
    expect(db.rows('activities')).toHaveLength(3)
  })

  it('leaves other athletes untouched and uses only the caller token', async () => {
    await seedConnection(BEA, CONN_BEA, '999', { access: 'tok-bea' })
    db.seed('activities', [{ id: 'bea-run', athlete_id: BEA, provider: 'intervals_icu', source: 'intervals_icu', provider_activity_id: 'i55751783', sport: 'running', name: 'Bea' }])
    const { deps: d, calls } = deps(happyRoutes())
    await runSync(d, ANA, { mode: 'backfill', backfillDays: 20, windowDays: 10 })
    expect(db.rows('activities').find((a) => a.id === 'bea-run')).toMatchObject({ athlete_id: BEA, name: 'Bea' })
    expect(db.rows('activities').filter((a) => a.athlete_id === BEA)).toHaveLength(1)
    expect(db.rows('connections').find((c) => c.id === CONN_BEA)).toMatchObject({ last_sync_at: null })
    expect(calls.some((c) => c.headers.authorization === 'Bearer tok-bea')).toBe(false)
  })

  it('returns not_connected without calling intervals.icu', async () => {
    const { deps: d, calls } = deps(happyRoutes())
    await expect(runSync(d, BEA, { mode: 'backfill' })).resolves.toMatchObject({ status: 'not_connected', activities: 0 })
    expect(calls).toHaveLength(0)
  })
})

describe('runSync incremental', () => {
  it('starts two days before the last sync', async () => {
    db = newDb()
    await seedConnection(ANA, CONN_ANA, '2049151', { access: 'tok-ana' }, '2024-11-24T08:00:00Z')
    const { deps: d, calls } = deps(happyRoutes())
    const report = await runSync(d, ANA, { mode: 'incremental' })
    expect(report).toMatchObject({ status: 'ok', oldest: '2024-11-22', newest: '2024-11-25T23:59:59' })
    expect(new URL(calls.find((c) => c.url.includes('/wellness'))!.url).searchParams.get('oldest')).toBe('2024-11-22')
  })
})

describe('token handling', () => {
  it('marks the connection expired on 401 when there is no refresh token', async () => {
    const { deps: d } = deps([{ method: 'GET', url: `${BASE}/athlete/0/activities`, status: 401, json: {} }])
    await expect(runSync(d, ANA, { mode: 'backfill', backfillDays: 5 })).resolves.toMatchObject({ status: 'reauth_required', activities: 0 })
    expect(db.rows('connections')[0]).toMatchObject({ status: 'expired', last_sync_at: null })
    expect(db.rows('activities')).toHaveLength(0)
  })

  it('refreshes an expired token before calling the API and re-encrypts it', async () => {
    db = newDb()
    await seedConnection(ANA, CONN_ANA, '2049151', { access: 'old', refresh: 'r1', expiresAt: '2024-11-25T11:00:00Z' })
    const before = db.rows('connection_secrets')[0]!.access_token
    const { deps: d, calls } = deps([
      { method: 'POST', url: 'https://intervals.icu/api/oauth/token', json: { ...tokenResponse, access_token: 'fresh', expires_in: 3600 } },
      { method: 'GET', url: `${BASE}/athlete/0/activities`, json: [] },
      { method: 'GET', url: `${BASE}/athlete/0/wellness`, json: [] },
    ])
    await expect(runSync(d, ANA, { mode: 'backfill', backfillDays: 5 })).resolves.toMatchObject({ status: 'ok' })
    const secret = db.rows('connection_secrets')[0]!
    expect(secret.access_token).not.toBe(before)
    expect(String(secret.access_token)).not.toContain('fresh')
    await expect(decryptToken(key, String(secret.access_token), secretAad(CONN_ANA))).resolves.toBe('fresh')
    await expect(decryptToken(key, String(secret.refresh_token), secretAad(CONN_ANA))).resolves.toBe('r1')
    expect(secret.expires_at).toBe('2024-11-25T13:00:00.000Z')
    expect(calls.filter((c) => c.url.startsWith(BASE)).every((c) => c.headers.authorization === 'Bearer fresh')).toBe(true)
  })

  it('refreshes on 401 and retries when a refresh token exists', async () => {
    db = newDb()
    await seedConnection(ANA, CONN_ANA, '2049151', { access: 'old', refresh: 'r1' })
    const { deps: d } = deps([
      { method: 'GET', url: `${BASE}/athlete/0/activities`, status: 401, json: {}, once: true },
      { method: 'POST', url: 'https://intervals.icu/api/oauth/token', json: { ...tokenResponse, access_token: 'fresh' } },
      { method: 'GET', url: `${BASE}/athlete/0/activities`, json: [] },
      { method: 'GET', url: `${BASE}/athlete/0/wellness`, json: [] },
    ])
    await expect(runSync(d, ANA, { mode: 'backfill', backfillDays: 5 })).resolves.toMatchObject({ status: 'ok' })
    await expect(decryptToken(key, String(db.rows('connection_secrets')[0]!.access_token), secretAad(CONN_ANA))).resolves.toBe('fresh')
  })

  it('marks the connection expired when the refresh is rejected', async () => {
    db = newDb()
    await seedConnection(ANA, CONN_ANA, '2049151', { access: 'old', refresh: 'r1', expiresAt: '2024-11-25T11:00:00Z' })
    const { deps: d } = deps([{ method: 'POST', url: 'https://intervals.icu/api/oauth/token', status: 400, json: { error: 'invalid_grant' } }])
    await expect(runSync(d, ANA, { mode: 'backfill', backfillDays: 5 })).resolves.toMatchObject({ status: 'reauth_required' })
    expect(db.rows('connections')[0]).toMatchObject({ status: 'expired' })
  })
})

describe('syncActivity (webhook path)', () => {
  it('fetches one activity with streams and upserts it', async () => {
    const { deps: d } = deps([
      { method: 'GET', url: `${BASE}/activity/i55751783`, json: runActivity },
      { method: 'GET', url: `${BASE}/activity/i55751783/streams.json`, json: runStreams },
    ])
    await expect(syncActivity(d, ANA, 'i55751783')).resolves.toBe('upserted')
    expect(db.rows('activities')).toHaveLength(1)
    expect(db.rows('activity_streams')).toHaveLength(1)
  })

  it('skips Strava stubs without writing', async () => {
    const { deps: d } = deps([{ method: 'GET', url: `${BASE}/activity/12345678901`, json: stravaStub }])
    await expect(syncActivity(d, ANA, '12345678901')).resolves.toBe('skipped')
    expect(db.rows('activities')).toHaveLength(0)
  })
})

describe('findAthleteByIntervalsId', () => {
  it('resolves the athlete from the stored intervals athlete id', async () => {
    await expect(findAthleteByIntervalsId(db, '2049151')).resolves.toBe(ANA)
    await expect(findAthleteByIntervalsId(db, 'i2049151')).resolves.toBe(ANA)
    await expect(findAthleteByIntervalsId(db, '42')).resolves.toBeNull()
  })
})
