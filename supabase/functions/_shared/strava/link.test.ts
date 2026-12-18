// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest'
import { decryptToken, importTokenKey } from '../crypto.ts'
import { secretAad } from './connection.ts'
import { tokenResponse } from './fixtures.ts'
import { completeLink, disconnect, LinkError, startLink } from './link.ts'
import { sealState, STRAVA_DEAUTHORIZE_URL, STRAVA_TOKEN_URL } from './oauth.ts'
import { fakeFetch, type FakeRoute, type FakeStravaDb, newStravaDb, seedStravaConnection } from './testing.ts'
import type { StravaDeps } from './types.ts'

const ANA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const BEA = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const NOW = new Date('2024-11-25T12:00:00Z')
const OAUTH = { clientId: '123', clientSecret: 'shh', redirectUri: 'https://app.example/connect/strava', scope: 'read,activity:read_all' }
const KEY = btoa(String.fromCharCode(...Array.from({ length: 32 }, (_, i) => 255 - i)))
const exchange = (): FakeRoute => ({ method: 'POST', url: STRAVA_TOKEN_URL, json: tokenResponse({ athlete: { id: 9001, firstname: 'Ana' } }) })

let key: CryptoKey
let db: FakeStravaDb

function setup(routes: FakeRoute[]): { deps: StravaDeps; calls: ReturnType<typeof fakeFetch>['calls'] } {
  const fetch = fakeFetch(routes)
  return { deps: { db, fetch: fetch.fn, key, oauth: OAUTH, now: () => NOW }, calls: fetch.calls }
}

async function linkError(promise: Promise<unknown>): Promise<string> {
  const error = await promise.catch((e: unknown) => e)
  if (!(error instanceof LinkError)) throw new Error(`expected LinkError, got ${String(error)}`)
  return error.code
}

beforeEach(async () => {
  key = await importTokenKey(KEY)
  db = newStravaDb(() => NOW)
})

describe('startLink', () => {
  it('builds the Strava authorize URL with the env config and a sealed state', async () => {
    const { deps } = setup([])
    const url = new URL((await startLink(deps, ANA)).url)
    expect(url.origin + url.pathname).toBe('https://www.strava.com/oauth/authorize')
    expect(url.searchParams.get('client_id')).toBe('123')
    expect(url.searchParams.get('redirect_uri')).toBe(OAUTH.redirectUri)
    expect(url.searchParams.get('response_type')).toBe('code')
    expect(url.searchParams.get('scope')).toBe('read,activity:read_all')
    expect(url.searchParams.get('state')).not.toContain(ANA)
  })
})

describe('completeLink', () => {
  it('exchanges the code server-side, stores encrypted tokens and returns only non-secret fields', async () => {
    const { deps, calls } = setup([exchange()])
    const state = await sealState(key, ANA, NOW)

    const linked = await completeLink(deps, ANA, { code: 'the-code', state, scope: 'read,activity:read_all' })

    expect(Object.fromEntries(new URLSearchParams(calls[0]?.body))).toEqual({ client_id: '123', client_secret: 'shh', code: 'the-code', grant_type: 'authorization_code' })
    expect(linked).toEqual({ connectionId: expect.any(String), stravaAthleteId: '9001', scopes: ['read', 'activity:read_all'] })
    expect(JSON.stringify(linked)).not.toMatch(/acc-new|ref-new/)
    expect(db.rows('connections')).toEqual([expect.objectContaining({ athlete_id: ANA, provider: 'strava', external_user_id: '9001', status: 'active', scopes: ['read', 'activity:read_all'] })])
    const secret = db.rows('connection_secrets')[0]!
    expect(secret.access_token).not.toBe('acc-new')
    expect(await decryptToken(key, String(secret.access_token), secretAad(linked.connectionId))).toBe('acc-new')
    expect(await decryptToken(key, String(secret.refresh_token), secretAad(linked.connectionId))).toBe('ref-new')
  })

  it('rejects a state minted for another athlete, a tampered state or an expired one', async () => {
    const { deps, calls } = setup([exchange()])
    expect(await linkError(completeLink(deps, ANA, { code: 'c', state: await sealState(key, BEA, NOW), scope: 'activity:read' }))).toBe('state_mismatch')
    expect(await linkError(completeLink(deps, ANA, { code: 'c', state: 'garbage', scope: 'activity:read' }))).toBe('state_invalid')
    expect(await linkError(completeLink(deps, ANA, { code: 'c', state: await sealState(key, ANA, new Date('2024-11-25T11:40:00Z')), scope: 'activity:read' }))).toBe('state_invalid')
    expect(calls).toEqual([])
  })

  it('refuses a grant without activity read scope before exchanging the code', async () => {
    const { deps, calls } = setup([exchange()])
    expect(await linkError(completeLink(deps, ANA, { code: 'c', state: await sealState(key, ANA, NOW), scope: 'read' }))).toBe('scope_missing')
    expect(calls).toEqual([])
    expect(db.rows('connections')).toEqual([])
  })

  it('maps Strava 403 to athlete_limit and other failures to exchange_failed', async () => {
    const state = await sealState(key, ANA, NOW)
    expect(await linkError(completeLink(setup([{ method: 'POST', url: STRAVA_TOKEN_URL, status: 403, json: {} }]).deps, ANA, { code: 'c', state, scope: 'activity:read' }))).toBe('athlete_limit')
    expect(await linkError(completeLink(setup([{ method: 'POST', url: STRAVA_TOKEN_URL, status: 400, json: {} }]).deps, ANA, { code: 'c', state, scope: 'activity:read' }))).toBe('exchange_failed')
    expect(db.rows('connection_secrets')).toEqual([])
  })

  it('refuses a Strava account already linked to another user without storing tokens', async () => {
    db.seed('connections', [{ id: 'c-bea', athlete_id: BEA, provider: 'strava', external_user_id: '9001', status: 'active' }])
    const { deps } = setup([exchange()])
    expect(await linkError(completeLink(deps, ANA, { code: 'c', state: await sealState(key, ANA, NOW), scope: 'activity:read' }))).toBe('already_linked')
    expect(db.rows('connection_secrets')).toEqual([])
  })
})

describe('disconnect', () => {
  it('deauthorizes on Strava with the stored token and deletes the athlete Strava data', async () => {
    await seedStravaConnection(db, key, { athleteId: ANA, connectionId: 'c-ana', stravaAthleteId: '9001', access: 'acc-ana', refresh: 'ref-ana', expiresAt: '2024-11-25T18:00:00Z' })
    db.seed('activities', [{ id: 'a1', athlete_id: ANA, provider: 'strava', provider_activity_id: '1', fetched_at: NOW.toISOString() }])
    const { deps, calls } = setup([{ method: 'POST', url: STRAVA_DEAUTHORIZE_URL, json: { access_token: 'acc-ana' } }])

    expect(await disconnect(deps, ANA)).toEqual({ deauthorized: true, secrets: 1, activities: 1, streams: 0 })
    expect(new URLSearchParams(calls[0]?.body).get('access_token')).toBe('acc-ana')
    expect(db.rows('connection_secrets')).toEqual([])
    expect(db.rows('activities')).toEqual([])
    expect(db.rows('connections')[0]).toMatchObject({ status: 'revoked', external_user_id: null })
  })

  it('still deletes local data when Strava cannot be reached', async () => {
    await seedStravaConnection(db, key, { athleteId: ANA, connectionId: 'c-ana', stravaAthleteId: '9001', access: 'acc-ana', refresh: 'ref-ana', expiresAt: '2024-11-25T18:00:00Z' })
    const logs: string[] = []
    const { deps } = setup([{ method: 'POST', url: STRAVA_DEAUTHORIZE_URL, status: 503, json: {} }])
    expect(await disconnect(deps, ANA, (m) => logs.push(m))).toEqual({ deauthorized: false, secrets: 1, activities: 0, streams: 0 })
    expect(logs).toEqual(['strava deauthorize failed: Strava deauthorize failed (503)'])
  })
})
