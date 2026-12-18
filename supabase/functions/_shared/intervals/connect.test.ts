// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest'
import { decryptToken, importTokenKey } from '../crypto.ts'
import { completeLink, LinkError, startLink } from './connect.ts'
import { secretAad, type SyncDeps } from './sync.ts'
import { tokenResponse } from './fixtures.ts'
import { FakeDb, fakeFetch, type FakeRoute } from './testing.ts'

const ANA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const BEA = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const NOW = new Date('2026-12-18T10:00:00Z')
const OAUTH = { clientId: '123', clientSecret: 'shh', redirectUri: 'https://app.example/connect/intervals' }
const KEY = btoa(String.fromCharCode(...Array.from({ length: 32 }, (_, i) => 200 - i)))
const TOKEN_URL = 'https://intervals.icu/api/oauth/token'

let db: FakeDb
let key: CryptoKey

function deps(routes: FakeRoute[]): { deps: SyncDeps; calls: ReturnType<typeof fakeFetch>['calls'] } {
  const fetch = fakeFetch(routes)
  return { deps: { db, fetch: fetch.fn, key, oauth: OAUTH, now: () => NOW }, calls: fetch.calls }
}

beforeEach(async () => {
  key = await importTokenKey(KEY)
  db = new FakeDb({ uniques: { connections: [['athlete_id', 'provider'], ['provider', 'external_user_id']], connection_secrets: [['connection_id']] } })
})

async function stateFor(athleteId: string): Promise<{ state: string; challenge: string }> {
  const { url } = await startLink({ key, oauth: OAUTH, now: () => NOW }, athleteId)
  const params = new URL(url).searchParams
  return { state: params.get('state')!, challenge: params.get('code_challenge')! }
}

describe('startLink', () => {
  it('returns an authorize URL whose state is opaque and carries a PKCE challenge', async () => {
    const { url } = await startLink({ key, oauth: OAUTH, now: () => NOW }, ANA)
    const params = new URL(url).searchParams
    expect(params.get('state')).toEqual(expect.any(String))
    expect(params.get('state')).not.toContain(ANA)
    expect(params.get('code_challenge_method')).toBe('S256')
  })
})

describe('completeLink', () => {
  it('exchanges the code with the verifier, stores encrypted tokens and upserts the connection', async () => {
    const { state } = await stateFor(ANA)
    const { deps: d, calls } = deps([{ method: 'POST', url: TOKEN_URL, json: tokenResponse }])
    const result = await completeLink(d, ANA, { code: 'abc', state })
    expect(result).toEqual({ connectionId: expect.any(String), intervalsAthleteId: '2049151' })

    expect(new URLSearchParams(calls[0]!.body).get('code_verifier')).toMatch(/^[A-Za-z0-9_-]{43,128}$/)
    expect(db.rows('connections')).toEqual([expect.objectContaining({
      id: result.connectionId, athlete_id: ANA, provider: 'intervals_icu', external_user_id: '2049151', intervals_athlete_id: '2049151',
      status: 'active', scopes: ['ACTIVITY:READ', 'WELLNESS:READ', 'CALENDAR:WRITE'],
    })])
    const secret = db.rows('connection_secrets')[0]!
    expect(secret).toMatchObject({ connection_id: result.connectionId, athlete_id: ANA, refresh_token: null, expires_at: null })
    expect(String(secret.access_token)).not.toContain(tokenResponse.access_token)
    await expect(decryptToken(key, String(secret.access_token), secretAad(result.connectionId))).resolves.toBe(tokenResponse.access_token)
  })

  it('re-linking replaces the tokens of the same connection', async () => {
    const first = await completeLink(deps([{ method: 'POST', url: TOKEN_URL, json: tokenResponse }]).deps, ANA, { code: 'a', state: (await stateFor(ANA)).state })
    const second = await completeLink(deps([{ method: 'POST', url: TOKEN_URL, json: { ...tokenResponse, access_token: 'second' } }]).deps, ANA, { code: 'b', state: (await stateFor(ANA)).state })
    expect(second.connectionId).toBe(first.connectionId)
    expect(db.rows('connection_secrets')).toHaveLength(1)
    await expect(decryptToken(key, String(db.rows('connection_secrets')[0]!.access_token), secretAad(first.connectionId))).resolves.toBe('second')
  })

  it('rejects a state minted for another athlete without calling intervals.icu', async () => {
    const { state } = await stateFor(BEA)
    const { deps: d, calls } = deps([{ method: 'POST', url: TOKEN_URL, json: tokenResponse }])
    const error = await completeLink(d, ANA, { code: 'abc', state }).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(LinkError)
    expect(error).toMatchObject({ code: 'state_mismatch' })
    expect(calls).toHaveLength(0)
    expect(db.rows('connections')).toHaveLength(0)
  })

  it('rejects a forged state', async () => {
    const { deps: d } = deps([])
    await expect(completeLink(d, ANA, { code: 'abc', state: 'forged' })).rejects.toMatchObject({ code: 'state_invalid' })
  })

  it('reports a failed exchange', async () => {
    const { state } = await stateFor(ANA)
    const { deps: d } = deps([{ method: 'POST', url: TOKEN_URL, status: 400, json: {} }])
    await expect(completeLink(d, ANA, { code: 'stale', state })).rejects.toMatchObject({ code: 'exchange_failed' })
    expect(db.rows('connections')).toHaveLength(0)
  })

  it('refuses an intervals account already linked to another athlete', async () => {
    db.seed('connections', [{ id: 'c-bea', athlete_id: BEA, provider: 'intervals_icu', external_user_id: '2049151', status: 'active' }])
    const { state } = await stateFor(ANA)
    const { deps: d } = deps([{ method: 'POST', url: TOKEN_URL, json: tokenResponse }])
    await expect(completeLink(d, ANA, { code: 'abc', state })).rejects.toMatchObject({ code: 'already_linked' })
    expect(db.rows('connection_secrets')).toHaveLength(0)
  })
})
