// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { importTokenKey } from '../crypto.ts'
import { tokenResponse } from './fixtures.ts'
import { canReadActivities, deauthorize, exchangeCode, isTokenExpired, openState, parseGrantedScopes, refreshAccessToken, sealState, STRAVA_DEAUTHORIZE_URL, STRAVA_TOKEN_URL, StravaTokenError } from './oauth.ts'
import { fakeFetch } from './testing.ts'

const OAUTH = { clientId: '123', clientSecret: 'shh', redirectUri: 'https://app.example/connect/strava', scope: 'read,activity:read_all' }
const KEY = btoa(String.fromCharCode(...Array.from({ length: 32 }, (_, i) => (i * 9) % 256)))
const NOW = new Date('2024-11-25T12:00:00Z')

describe('state', () => {
  it('round-trips the athlete id and expires after ten minutes', async () => {
    const key = await importTokenKey(KEY)
    const state = await sealState(key, 'athlete-1', NOW)
    expect(await openState(key, state, new Date('2024-11-25T12:09:59Z'))).toBe('athlete-1')
    await expect(openState(key, state, new Date('2024-11-25T12:10:01Z'))).rejects.toThrow('oauth state expired')
    await expect(openState(key, `${state}x`, NOW)).rejects.toThrow('oauth state is invalid')
  })
})

describe('scopes', () => {
  it('parses the granted scope list and requires activity read', () => {
    expect(parseGrantedScopes('read,activity:read_all')).toEqual(['read', 'activity:read_all'])
    expect(parseGrantedScopes(null)).toEqual([])
    expect(canReadActivities(['read', 'activity:read'])).toBe(true)
    expect(canReadActivities(['read'])).toBe(false)
  })
})

describe('token endpoint', () => {
  it('exchanges a code and returns the athlete id', async () => {
    const { fn } = fakeFetch([{ method: 'POST', url: STRAVA_TOKEN_URL, json: tokenResponse({ athlete: { id: 9001 } }) }])
    expect(await exchangeCode(fn, OAUTH, 'c')).toEqual({ accessToken: 'acc-new', refreshToken: 'ref-new', expiresAt: '2024-11-25T16:00:00.000Z', athleteId: '9001' })
  })

  it('rejects a code exchange without athlete or with an incomplete body', async () => {
    const noAthlete = fakeFetch([{ method: 'POST', url: STRAVA_TOKEN_URL, json: tokenResponse() }])
    await expect(exchangeCode(noAthlete.fn, OAUTH, 'c')).rejects.toBeInstanceOf(StravaTokenError)
    const partial = fakeFetch([{ method: 'POST', url: STRAVA_TOKEN_URL, json: { access_token: 'a' } }])
    await expect(refreshAccessToken(partial.fn, OAUTH, 'r')).rejects.toThrow('missing access_token, refresh_token or expires_at')
  })

  it('carries the HTTP status of a failed token request', async () => {
    const { fn } = fakeFetch([{ method: 'POST', url: STRAVA_TOKEN_URL, status: 403, json: {} }])
    await expect(exchangeCode(fn, OAUTH, 'c')).rejects.toMatchObject({ status: 403 })
  })
})

describe('deauthorize', () => {
  it('posts the access token and treats 401 as already revoked', async () => {
    const ok = fakeFetch([{ method: 'POST', url: STRAVA_DEAUTHORIZE_URL, json: {} }])
    expect(await deauthorize(ok.fn, 'tok')).toBe(true)
    expect(ok.calls[0]?.body).toBe('access_token=tok')
    const gone = fakeFetch([{ method: 'POST', url: STRAVA_DEAUTHORIZE_URL, status: 401, json: {} }])
    expect(await deauthorize(gone.fn, 'tok')).toBe(false)
  })
})

describe('isTokenExpired', () => {
  it('refreshes five minutes before expiry and when the timestamp is missing', () => {
    expect(isTokenExpired('2024-11-25T12:05:01Z', NOW)).toBe(false)
    expect(isTokenExpired('2024-11-25T12:05:00Z', NOW)).toBe(true)
    expect(isTokenExpired(null, NOW)).toBe(true)
  })
})
