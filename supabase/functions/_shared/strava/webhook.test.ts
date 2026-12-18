// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest'
import { importTokenKey } from '../crypto.ts'
import { STRAVA_API_BASE } from './api.ts'
import { detailRun, runStreams } from './fixtures.ts'
import { fakeFetch, type FakeRoute, type FakeStravaDb, newStravaDb, seedStravaConnection } from './testing.ts'
import type { StravaDeps } from './types.ts'
import { parseEvent, processEvent, type StravaEvent, verifyHandshake } from './webhook.ts'

const ANA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const NOW = new Date('2024-11-25T12:00:00Z')
const OAUTH = { clientId: '123', clientSecret: 'shh', redirectUri: 'https://app.example/connect/strava', scope: 'read,activity:read_all' }
const KEY = btoa(String.fromCharCode(...Array.from({ length: 32 }, (_, i) => i * 2)))
const SUB = '120475'

let key: CryptoKey
let db: FakeStravaDb

function setup(routes: FakeRoute[]): { deps: StravaDeps; calls: ReturnType<typeof fakeFetch>['calls'] } {
  const fetch = fakeFetch(routes)
  return { deps: { db, fetch: fetch.fn, key, oauth: OAUTH, now: () => NOW }, calls: fetch.calls }
}

function event(overrides: Partial<StravaEvent>): StravaEvent {
  return { objectType: 'activity', aspectType: 'create', objectId: '154504250376', ownerId: '9001', updates: {}, ...overrides }
}

beforeEach(async () => {
  key = await importTokenKey(KEY)
  db = newStravaDb(() => NOW)
  await seedStravaConnection(db, key, { athleteId: ANA, connectionId: 'c-ana', stravaAthleteId: '9001', access: 'acc-ana', refresh: 'ref-ana', expiresAt: '2024-11-25T18:00:00Z' })
})

describe('verifyHandshake', () => {
  const params = (token: string, mode = 'subscribe', challenge = '15f7d1a91c1f40f8a748fd134752feb3') =>
    new URLSearchParams({ 'hub.mode': mode, 'hub.verify_token': token, 'hub.challenge': challenge })

  it('echoes the challenge when the verify token matches the secret', () => {
    expect(verifyHandshake(params('s3cret'), 's3cret')).toEqual({ ok: true, challenge: '15f7d1a91c1f40f8a748fd134752feb3' })
  })

  it('rejects a wrong token, wrong mode, missing challenge or an empty configured secret', () => {
    expect(verifyHandshake(params('trainingtrack_webhook_2025'), 's3cret')).toEqual({ ok: false })
    expect(verifyHandshake(params('s3cret', 'unsubscribe'), 's3cret')).toEqual({ ok: false })
    expect(verifyHandshake(params('s3cret', 'subscribe', ''), 's3cret')).toEqual({ ok: false })
    expect(verifyHandshake(params(''), '')).toEqual({ ok: false })
  })
})

describe('parseEvent', () => {
  const payload = { aspect_type: 'update', event_time: 1516126040, object_id: 1360128428, object_type: 'activity', owner_id: 134815, subscription_id: 120475, updates: { title: 'Messy' } }

  it('parses a Strava event carrying our subscription id', () => {
    expect(parseEvent(payload, SUB)).toEqual({ ok: true, event: { objectType: 'activity', aspectType: 'update', objectId: '1360128428', ownerId: '134815', updates: { title: 'Messy' } } })
  })

  it('rejects another subscription and malformed events', () => {
    expect(parseEvent({ ...payload, subscription_id: 1 }, SUB)).toEqual({ ok: false, reason: 'bad_subscription' })
    expect(parseEvent(payload, '')).toEqual({ ok: false, reason: 'bad_subscription' })
    expect(parseEvent({ ...payload, object_type: 'club' }, SUB)).toEqual({ ok: false, reason: 'bad_payload' })
    expect(parseEvent({ ...payload, aspect_type: 'rename' }, SUB)).toEqual({ ok: false, reason: 'bad_payload' })
    expect(parseEvent({ ...payload, owner_id: undefined }, SUB)).toEqual({ ok: false, reason: 'bad_payload' })
    expect(parseEvent('nope', SUB)).toEqual({ ok: false, reason: 'bad_payload' })
  })
})

describe('processEvent', () => {
  it('athlete deauthorization deletes the tokens and every Strava row of that athlete', async () => {
    db.seed('activities', [
      { id: 'a1', athlete_id: ANA, provider: 'strava', source: 'strava_display', provider_activity_id: '1', fetched_at: NOW.toISOString() },
      { id: 'i1', athlete_id: ANA, provider: 'intervals_icu', source: 'intervals_icu', provider_activity_id: 'i1', fetched_at: null },
    ])
    db.seed('activity_streams', [{ activity_id: 'a1', athlete_id: ANA, fetched_at: NOW.toISOString() }])
    const { deps, calls } = setup([])

    expect(await processEvent(deps, event({ objectType: 'athlete', aspectType: 'update', objectId: '9001', updates: { authorized: 'false' } }))).toBe('revoked')
    expect(calls).toEqual([])
    expect(db.rows('connection_secrets')).toEqual([])
    expect(db.rows('activities').map((r) => r.id)).toEqual(['i1'])
    expect(db.rows('activity_streams')).toEqual([])
    expect(db.rows('connections')[0]).toMatchObject({ status: 'revoked', external_user_id: null })
  })

  it('ignores other athlete updates', async () => {
    const { deps } = setup([])
    expect(await processEvent(deps, event({ objectType: 'athlete', aspectType: 'update', updates: { authorized: 'true' } }))).toBe('ignored')
    expect(db.rows('connection_secrets')).toHaveLength(1)
  })

  it('activity create re-fetches from Strava and stores a display-only row with streams', async () => {
    const { deps } = setup([
      { method: 'GET', url: `${STRAVA_API_BASE}/activities/154504250376`, json: detailRun },
      { method: 'GET', url: `${STRAVA_API_BASE}/activities/154504250376/streams`, json: runStreams },
    ])
    expect(await processEvent(deps, event({}))).toBe('upserted')
    expect(db.rows('activities')).toEqual([expect.objectContaining({ athlete_id: ANA, provider: 'strava', source: 'strava_display', polyline: 'full~poly', fetched_at: NOW.toISOString() })])
    expect(db.rows('activity_streams')).toHaveLength(1)
  })

  it('activity delete removes our copy and purges the athlete expired rows', async () => {
    db.seed('activities', [
      { id: 'a1', athlete_id: ANA, provider: 'strava', provider_activity_id: '154504250376', fetched_at: NOW.toISOString() },
      { id: 'old', athlete_id: ANA, provider: 'strava', provider_activity_id: '2', fetched_at: '2024-11-01T00:00:00Z' },
    ])
    const { deps, calls } = setup([])
    expect(await processEvent(deps, event({ aspectType: 'delete' }))).toBe('deleted')
    expect(db.rows('activities')).toEqual([])
    expect(calls).toEqual([])
  })

  it('reports events for an unknown Strava athlete without touching data', async () => {
    const { deps, calls } = setup([])
    expect(await processEvent(deps, event({ ownerId: '777' }))).toBe('unknown_athlete')
    expect(await processEvent(deps, event({ objectType: 'athlete', aspectType: 'update', ownerId: '777', updates: { authorized: 'false' } }))).toBe('unknown_athlete')
    expect(calls).toEqual([])
    expect(db.rows('connection_secrets')).toHaveLength(1)
  })
})
