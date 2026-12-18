// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest'
import { encryptToken, importTokenKey } from '../crypto.ts'
import { parseWebhook, processWebhook } from './webhook.ts'
import { secretAad, type SyncDeps } from './sync.ts'
import { runActivity, runStreams, wellnessDay } from './fixtures.ts'
import { FakeDb, fakeFetch, type FakeRoute } from './testing.ts'

const BASE = 'https://intervals.icu/api/v1'
const ANA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const CONN = 'c0aa0000-0000-4000-8000-000000000001'
const SECRET = 'ooKeodacie8I'
const KEY = btoa(String.fromCharCode(...Array.from({ length: 32 }, (_, i) => 50 + i)))

let db: FakeDb
let key: CryptoKey

function deps(routes: FakeRoute[]): { deps: SyncDeps; calls: ReturnType<typeof fakeFetch>['calls'] } {
  const fetch = fakeFetch(routes)
  return { deps: { db, fetch: fetch.fn, key, oauth: { clientId: '1', clientSecret: 's', redirectUri: 'https://x' }, now: () => new Date('2024-11-21T10:00:00Z') }, calls: fetch.calls }
}

beforeEach(async () => {
  key = await importTokenKey(KEY)
  db = new FakeDb({ uniques: { activities: [['athlete_id', 'provider', 'provider_activity_id']], wellness: [['athlete_id', 'date']] }, keyless: ['activity_streams'] })
  db.seed('connections', [{ id: CONN, athlete_id: ANA, provider: 'intervals_icu', external_user_id: '2049151', intervals_athlete_id: '2049151', status: 'active' }])
  db.seed('connection_secrets', [{ connection_id: CONN, athlete_id: ANA, access_token: await encryptToken(key, 'tok', secretAad(CONN)), refresh_token: null, expires_at: null }])
})

const uploaded = (activity: Record<string, unknown>, athleteId = '2049151') => ({
  secret: SECRET,
  events: [{ athlete_id: athleteId, type: 'ACTIVITY_UPLOADED', timestamp: '2024-12-06T06:40:47.011+00:00', activity }],
})

describe('parseWebhook', () => {
  it('accepts a payload with the right secret', () => {
    expect(parseWebhook(uploaded(runActivity), SECRET)).toEqual({ ok: true, events: uploaded(runActivity).events })
  })

  it('rejects a wrong or missing secret', () => {
    expect(parseWebhook({ ...uploaded(runActivity), secret: 'nope' }, SECRET)).toEqual({ ok: false, reason: 'bad_secret' })
    expect(parseWebhook({ events: [] }, SECRET)).toEqual({ ok: false, reason: 'bad_secret' })
    expect(parseWebhook('junk', SECRET)).toEqual({ ok: false, reason: 'bad_payload' })
  })

  it('refuses to verify against an empty configured secret', () => {
    expect(parseWebhook({ secret: '', events: [] }, '')).toEqual({ ok: false, reason: 'bad_secret' })
  })
})

describe('processWebhook', () => {
  it('syncs the uploaded activity for the mapped athlete', async () => {
    const { deps: d } = deps([
      { method: 'GET', url: `${BASE}/activity/i55751783`, json: runActivity },
      { method: 'GET', url: `${BASE}/activity/i55751783/streams.json`, json: runStreams },
    ])
    await expect(processWebhook(d, uploaded(runActivity).events)).resolves.toEqual({ handled: 1, skipped: 0 })
    expect(db.rows('activities')).toEqual([expect.objectContaining({ athlete_id: ANA, provider_activity_id: 'i55751783' })])
  })

  it('handles ACTIVITY_ANALYZED and ACTIVITY_UPDATED the same way', async () => {
    const { deps: d, calls } = deps([
      { method: 'GET', url: `${BASE}/activity/i55751783`, json: runActivity },
      { method: 'GET', url: `${BASE}/activity/i55751783/streams.json`, json: runStreams },
    ])
    const events = ['ACTIVITY_ANALYZED', 'ACTIVITY_UPDATED'].map((type) => ({ athlete_id: '2049151', type, activity: { id: 'i55751783' } }))
    await expect(processWebhook(d, events)).resolves.toEqual({ handled: 2, skipped: 0 })
    expect(db.rows('activities')).toHaveLength(1)
    expect(calls).toHaveLength(4)
  })

  it('skips unknown athletes, Strava activities and unrelated events without API calls', async () => {
    const { deps: d, calls } = deps([])
    const events = [
      ...uploaded(runActivity, '42').events,
      ...uploaded({ ...runActivity, source: 'STRAVA' }).events,
      { athlete_id: '2049151', type: 'SPORT_SETTINGS_UPDATED' },
      { athlete_id: '2049151', type: 'ACTIVITY_UPLOADED' },
    ]
    await expect(processWebhook(d, events)).resolves.toEqual({ handled: 0, skipped: 4 })
    expect(calls).toHaveLength(0)
    expect(db.rows('activities')).toHaveLength(0)
  })

  it('refreshes recent wellness on WELLNESS_UPDATED', async () => {
    const { deps: d, calls } = deps([{ method: 'GET', url: `${BASE}/athlete/0/wellness`, json: [wellnessDay] }])
    await expect(processWebhook(d, [{ athlete_id: '2049151', type: 'WELLNESS_UPDATED' }])).resolves.toEqual({ handled: 1, skipped: 0 })
    expect(new URL(calls[0]!.url).search).toBe('?oldest=2024-11-18&newest=2024-11-21')
    expect(db.rows('wellness')).toHaveLength(1)
  })

  it('keeps going when one event fails', async () => {
    const { deps: d } = deps([
      { method: 'GET', url: `${BASE}/activity/bad`, status: 500, json: {} },
      { method: 'GET', url: `${BASE}/activity/i55751783`, json: runActivity },
      { method: 'GET', url: `${BASE}/activity/i55751783/streams.json`, json: runStreams },
    ])
    const events = [
      { athlete_id: '2049151', type: 'ACTIVITY_UPLOADED', activity: { id: 'bad' } },
      { athlete_id: '2049151', type: 'ACTIVITY_UPLOADED', activity: { id: 'i55751783' } },
    ]
    await expect(processWebhook(d, events)).resolves.toEqual({ handled: 1, skipped: 1 })
  })
})
