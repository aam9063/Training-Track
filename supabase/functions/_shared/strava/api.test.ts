// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest'
import { decryptToken, importTokenKey } from '../crypto.ts'
import { connectionTokens, createStravaClient, retryAfterSeconds, STRAVA_API_BASE, StravaAuthError, StravaHttpError, type TokenProvider } from './api.ts'
import { secretAad } from './connection.ts'
import { detailRun, runStreams, tokenResponse } from './fixtures.ts'
import { STRAVA_TOKEN_URL } from './oauth.ts'
import { fakeFetch, type FakeRoute, type FakeStravaDb, newStravaDb, seedStravaConnection } from './testing.ts'
import type { StravaDeps } from './types.ts'

const ANA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const CONN = 'c0aa0000-0000-4000-8000-000000000001'
const NOW = new Date('2024-11-25T12:00:00Z')
const OAUTH = { clientId: '123', clientSecret: 'shh', redirectUri: 'https://app.example/connect/strava', scope: 'read,activity:read_all' }
const KEY = btoa(String.fromCharCode(...Array.from({ length: 32 }, (_, i) => i * 7)))
const CONNECTION = { id: CONN, athleteId: ANA, status: 'active', stravaAthleteId: '9001' }

let key: CryptoKey
let db: FakeStravaDb

function setup(routes: FakeRoute[]): { deps: StravaDeps; calls: ReturnType<typeof fakeFetch>['calls'] } {
  const fetch = fakeFetch(routes)
  return { deps: { db, fetch: fetch.fn, key, oauth: OAUTH, now: () => NOW }, calls: fetch.calls }
}

async function seed(expiresAt: string) {
  await seedStravaConnection(db, key, { athleteId: ANA, connectionId: CONN, stravaAthleteId: '9001', access: 'acc-old', refresh: 'ref-old', expiresAt })
}

beforeEach(async () => {
  key = await importTokenKey(KEY)
  db = newStravaDb(() => NOW)
})

describe('connectionTokens', () => {
  it('uses the stored token while it is valid, without calling Strava', async () => {
    await seed('2024-11-25T18:00:00Z')
    const { deps, calls } = setup([])
    expect(await connectionTokens(deps, CONNECTION).get()).toBe('acc-old')
    expect(calls).toEqual([])
  })

  it('refreshes an expired token and stores the new pair re-encrypted for the connection', async () => {
    await seed('2024-11-25T12:04:00Z')
    const { deps, calls } = setup([{ method: 'POST', url: STRAVA_TOKEN_URL, json: tokenResponse() }])

    expect(await connectionTokens(deps, CONNECTION).get()).toBe('acc-new')

    expect(calls).toHaveLength(1)
    expect(Object.fromEntries(new URLSearchParams(calls[0]?.body))).toEqual({
      client_id: '123', client_secret: 'shh', grant_type: 'refresh_token', refresh_token: 'ref-old',
    })
    const secret = db.rows('connection_secrets')
    expect(secret).toHaveLength(1)
    const stored = secret[0]!
    expect(stored.access_token).not.toContain('acc-new')
    expect(await decryptToken(key, String(stored.access_token), secretAad(CONN))).toBe('acc-new')
    expect(await decryptToken(key, String(stored.refresh_token), secretAad(CONN))).toBe('ref-new')
    expect(stored.expires_at).toBe('2024-11-25T16:00:00.000Z')
    await expect(decryptToken(key, String(stored.access_token), secretAad('another-connection'))).rejects.toThrow('token decryption failed')
  })

  it('marks the connection expired when Strava rejects the refresh token', async () => {
    await seed('2024-11-25T11:00:00Z')
    const { deps } = setup([{ method: 'POST', url: STRAVA_TOKEN_URL, status: 400, json: { message: 'Bad Request' } }])
    await expect(connectionTokens(deps, CONNECTION).get()).rejects.toBeInstanceOf(StravaAuthError)
    expect(db.rows('connections')[0]?.status).toBe('expired')
  })
})

describe('createStravaClient', () => {
  const staticTokens = (refreshed: string | null): TokenProvider => ({ get: async () => 'tok', refresh: async () => refreshed })

  it('lists athlete activities with after, page and per_page', async () => {
    const { fn, calls } = fakeFetch([{ method: 'GET', url: `${STRAVA_API_BASE}/athlete/activities`, json: [detailRun] }])
    const list = await createStravaClient(fn, staticTokens(null)).listActivities({ after: 1_700_000_000.7, page: 2, perPage: 500 })
    expect(list).toEqual([detailRun])
    const url = new URL(calls[0]!.url)
    expect(Object.fromEntries(url.searchParams)).toEqual({ page: '2', per_page: '200', after: '1700000000' })
    expect(calls[0]?.headers.authorization).toBe('Bearer tok')
  })

  it('requests the display streams keyed by type', async () => {
    const { fn, calls } = fakeFetch([{ method: 'GET', url: `${STRAVA_API_BASE}/activities/42/streams`, json: runStreams }])
    expect(await createStravaClient(fn, staticTokens(null)).getStreams('42')).toEqual(runStreams)
    const url = new URL(calls[0]!.url)
    expect(url.searchParams.get('key_by_type')).toBe('true')
    expect(url.searchParams.get('keys')).toBe('time,distance,latlng,altitude,velocity_smooth,heartrate,cadence,watts')
  })

  it('retries once with a refreshed token after a 401', async () => {
    const { fn, calls } = fakeFetch([
      { method: 'GET', url: `${STRAVA_API_BASE}/activities/42`, status: 401, json: {}, once: true },
      { method: 'GET', url: `${STRAVA_API_BASE}/activities/42`, json: detailRun },
    ])
    expect(await createStravaClient(fn, staticTokens('tok-2')).getActivity('42')).toEqual(detailRun)
    expect(calls.map((c) => c.headers.authorization)).toEqual(['Bearer tok', 'Bearer tok-2'])
  })

  it('throws StravaAuthError when the token cannot be refreshed', async () => {
    const { fn } = fakeFetch([{ method: 'GET', url: `${STRAVA_API_BASE}/activities/42`, status: 401, json: {} }])
    await expect(createStravaClient(fn, staticTokens(null)).getActivity('42')).rejects.toBeInstanceOf(StravaAuthError)
  })

  it('returns null for a 404 activity or streams', async () => {
    const { fn } = fakeFetch([
      { method: 'GET', url: `${STRAVA_API_BASE}/activities/42`, status: 404, json: {} },
      { method: 'GET', url: `${STRAVA_API_BASE}/activities/42/streams`, status: 404, json: {} },
    ])
    const client = createStravaClient(fn, staticTokens(null))
    expect(await client.getActivity('42')).toBeNull()
    expect(await client.getStreams('42')).toBeNull()
  })

  it('surfaces 429 with the Retry-After header', async () => {
    const { fn } = fakeFetch([{ method: 'GET', url: `${STRAVA_API_BASE}/athlete/activities`, status: 429, json: {}, headers: { 'retry-after': '120' } }])
    const error = await createStravaClient(fn, staticTokens(null)).listActivities({}).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(StravaHttpError)
    expect(error).toMatchObject({ status: 429, retryAfterSeconds: 120 })
  })

  it('falls back to the next 15-minute window when 429 has no Retry-After', async () => {
    const { fn } = fakeFetch([{ method: 'GET', url: `${STRAVA_API_BASE}/athlete/activities`, status: 429, json: {} }])
    const error = await createStravaClient(fn, staticTokens(null), () => new Date('2024-11-25T12:10:00Z')).listActivities({}).catch((e: unknown) => e)
    expect(error).toMatchObject({ status: 429, retryAfterSeconds: 300 })
  })
})

describe('retryAfterSeconds', () => {
  it('prefers the header and otherwise waits for the quarter hour', () => {
    expect(retryAfterSeconds(new Headers({ 'retry-after': '30' }), NOW)).toBe(30)
    expect(retryAfterSeconds(new Headers(), new Date('2024-11-25T12:14:59Z'))).toBe(1)
    expect(retryAfterSeconds(new Headers(), NOW)).toBe(900)
  })
})
