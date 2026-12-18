// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest'
import { encryptToken, importTokenKey } from '../crypto.ts'
import { pushAcceptedSessions, pushPlannedSession, toIntervalsEvent } from './planPush.ts'
import { secretAad, type SyncDeps } from './sync.ts'
import { createdEvent } from './fixtures.ts'
import { FakeDb, fakeFetch, type FakeRoute } from './testing.ts'

const BASE = 'https://intervals.icu/api/v1'
const ANA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const BEA = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const CONN = 'c0aa0000-0000-4000-8000-000000000001'
const NOW = new Date('2026-12-18T10:00:00Z')
const KEY = btoa(String.fromCharCode(...Array.from({ length: 32 }, (_, i) => 100 + i)))

let db: FakeDb
let key: CryptoKey

const session = (over: Record<string, unknown> = {}) => ({
  id: 'ps-1',
  athlete_id: ANA,
  plan_id: null,
  scheduled_date: '2026-12-20',
  sport: 'running',
  title: 'Rodaje suave',
  purpose: 'Aerobic base',
  duration_min: 45,
  status: 'planned',
  intervals_event_id: null,
  ...over,
})

function deps(routes: FakeRoute[]): { deps: SyncDeps; calls: ReturnType<typeof fakeFetch>['calls'] } {
  const fetch = fakeFetch(routes)
  return { deps: { db, fetch: fetch.fn, key, oauth: { clientId: '1', clientSecret: 's', redirectUri: 'https://x' }, now: () => NOW }, calls: fetch.calls }
}

beforeEach(async () => {
  key = await importTokenKey(KEY)
  db = new FakeDb()
  db.seed('connections', [{ id: CONN, athlete_id: ANA, provider: 'intervals_icu', external_user_id: '2049151', status: 'active' }])
  db.seed('connection_secrets', [{ connection_id: CONN, athlete_id: ANA, access_token: await encryptToken(key, 'tok', secretAad(CONN)), refresh_token: null, expires_at: null }])
})

describe('toIntervalsEvent', () => {
  it('maps a planned session to a WORKOUT event keyed by external_id', () => {
    expect(toIntervalsEvent(session())).toEqual({
      category: 'WORKOUT',
      start_date_local: '2026-12-20T00:00:00',
      type: 'Run',
      name: 'Rodaje suave',
      description: 'Aerobic base',
      moving_time: 2700,
      external_id: 'ps-1',
    })
  })

  it.each([['cycling', 'Ride'], ['swimming', 'Swim'], ['strength', 'WeightTraining'], ['mobility', 'Yoga']])('maps sport %s to %s', (sport, type) => {
    expect(toIntervalsEvent(session({ sport })).type).toBe(type)
  })

  it('omits empty description and duration', () => {
    const event = toIntervalsEvent(session({ purpose: null, duration_min: null }))
    expect(event).not.toHaveProperty('description')
    expect(event).not.toHaveProperty('moving_time')
  })
})

describe('pushPlannedSession', () => {
  it('creates the event and stores the returned id', async () => {
    db.seed('planned_sessions', [session()])
    const { deps: d, calls } = deps([{ method: 'POST', url: `${BASE}/athlete/0/events`, json: createdEvent }])
    await expect(pushPlannedSession(d, ANA, 'ps-1')).resolves.toEqual({ sessionId: 'ps-1', action: 'created', eventId: '33375903' })
    expect(db.rows('planned_sessions')[0]).toMatchObject({ intervals_event_id: '33375903' })
    expect(JSON.parse(calls[0]!.body)).toMatchObject({ external_id: 'ps-1', start_date_local: '2026-12-20T00:00:00' })
  })

  it('updates the event on reschedule', async () => {
    db.seed('planned_sessions', [session({ intervals_event_id: '33375903', scheduled_date: '2026-12-22' })])
    const { deps: d, calls } = deps([{ method: 'PUT', url: `${BASE}/athlete/0/events/33375903`, json: createdEvent }])
    await expect(pushPlannedSession(d, ANA, 'ps-1')).resolves.toEqual({ sessionId: 'ps-1', action: 'updated', eventId: '33375903' })
    expect(JSON.parse(calls[0]!.body)).toMatchObject({ start_date_local: '2026-12-22T00:00:00' })
  })

  it('recreates the event when it was deleted in intervals.icu', async () => {
    db.seed('planned_sessions', [session({ intervals_event_id: '1' })])
    const { deps: d } = deps([
      { method: 'PUT', url: `${BASE}/athlete/0/events/1`, status: 404, json: {} },
      { method: 'POST', url: `${BASE}/athlete/0/events`, json: { ...createdEvent, id: 2 } },
    ])
    await expect(pushPlannedSession(d, ANA, 'ps-1')).resolves.toEqual({ sessionId: 'ps-1', action: 'created', eventId: '2' })
    expect(db.rows('planned_sessions')[0]).toMatchObject({ intervals_event_id: '2' })
  })

  it('deletes the event on cancel and clears the id', async () => {
    db.seed('planned_sessions', [session({ intervals_event_id: '33375903', status: 'cancelled' })])
    const { deps: d, calls } = deps([{ method: 'DELETE', url: `${BASE}/athlete/0/events/33375903`, json: {} }])
    await expect(pushPlannedSession(d, ANA, 'ps-1')).resolves.toEqual({ sessionId: 'ps-1', action: 'deleted', eventId: null })
    expect(db.rows('planned_sessions')[0]).toMatchObject({ intervals_event_id: null })
    expect(calls).toHaveLength(1)
  })

  it('skips cancelled sessions that were never pushed and completed sessions', async () => {
    db.seed('planned_sessions', [session({ status: 'cancelled' }), session({ id: 'ps-2', status: 'completed', intervals_event_id: '9' })])
    const { deps: d, calls } = deps([])
    await expect(pushPlannedSession(d, ANA, 'ps-1')).resolves.toEqual({ sessionId: 'ps-1', action: 'skipped', eventId: null })
    await expect(pushPlannedSession(d, ANA, 'ps-2')).resolves.toEqual({ sessionId: 'ps-2', action: 'skipped', eventId: '9' })
    expect(calls).toHaveLength(0)
  })

  it('refuses a session of another athlete', async () => {
    db.seed('planned_sessions', [session({ athlete_id: BEA })])
    const { deps: d, calls } = deps([])
    await expect(pushPlannedSession(d, ANA, 'ps-1')).rejects.toThrow('planned session ps-1 not found')
    expect(calls).toHaveLength(0)
  })
})

describe('pushAcceptedSessions', () => {
  it('pushes one-off sessions and sessions of active plans, never drafts or past sessions', async () => {
    db.seed('plans', [{ id: 'plan-active', athlete_id: ANA, status: 'active' }, { id: 'plan-draft', athlete_id: ANA, status: 'draft' }])
    db.seed('planned_sessions', [
      session({ id: 'one-off' }),
      session({ id: 'in-active', plan_id: 'plan-active' }),
      session({ id: 'in-draft', plan_id: 'plan-draft' }),
      session({ id: 'past', scheduled_date: '2026-12-01' }),
      session({ id: 'other', athlete_id: BEA }),
    ])
    const { deps: d, calls } = deps([{ method: 'POST', url: `${BASE}/athlete/0/events`, json: createdEvent }])
    const report = await pushAcceptedSessions(d, ANA)
    expect(report.status).toBe('ok')
    expect(report.results.map((r) => [r.sessionId, r.action])).toEqual([['one-off', 'created'], ['in-active', 'created']])
    expect(calls).toHaveLength(2)
  })

  it('returns not_connected when the athlete has no intervals connection', async () => {
    const { deps: d } = deps([])
    await expect(pushAcceptedSessions(d, BEA)).resolves.toEqual({ status: 'not_connected', results: [] })
  })

  it('returns reauth_required when the token is rejected', async () => {
    db.seed('planned_sessions', [session()])
    const { deps: d } = deps([{ method: 'POST', url: `${BASE}/athlete/0/events`, status: 401, json: {} }])
    await expect(pushAcceptedSessions(d, ANA)).resolves.toEqual({ status: 'reauth_required', results: [] })
    expect(db.rows('connections')[0]).toMatchObject({ status: 'expired' })
  })
})
