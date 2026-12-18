// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { importTokenKey } from '../crypto.ts'
import {
  buildAuthorizeUrl,
  createPkcePair,
  exchangeCode,
  INTERVALS_SCOPES,
  isTokenExpired,
  openState,
  refreshAccessToken,
  sealState,
} from './oauth.ts'
import { tokenResponse } from './fixtures.ts'
import { fakeFetch } from './testing.ts'

const CONFIG = { clientId: '123', clientSecret: 'shh', redirectUri: 'https://app.example/connect/intervals' }
const KEY = btoa(String.fromCharCode(...Array.from({ length: 32 }, (_, i) => i + 1)))
const ATHLETE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'

describe('createPkcePair', () => {
  it('creates a 43+ char verifier and its S256 challenge', async () => {
    const { verifier, challenge } = await createPkcePair()
    expect(verifier).toMatch(/^[A-Za-z0-9_-]{43,128}$/)
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)))
    const expected = btoa(String.fromCharCode(...digest)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
    expect(challenge).toBe(expected)
  })
})

describe('buildAuthorizeUrl', () => {
  it('builds the intervals.icu consent URL with state and PKCE', () => {
    const url = new URL(buildAuthorizeUrl(CONFIG, { state: 'st', codeChallenge: 'ch' }))
    expect(url.origin + url.pathname).toBe('https://intervals.icu/oauth/authorize')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: '123',
      redirect_uri: 'https://app.example/connect/intervals',
      scope: INTERVALS_SCOPES,
      state: 'st',
      code_challenge: 'ch',
      code_challenge_method: 'S256',
    })
    expect(INTERVALS_SCOPES).toBe('ACTIVITY:READ,WELLNESS:READ,CALENDAR:WRITE')
  })
})

describe('state', () => {
  it('round-trips the athlete and verifier and rejects another key or an old state', async () => {
    const key = await importTokenKey(KEY)
    const now = new Date('2026-12-18T10:00:00Z')
    const state = await sealState(key, { athleteId: ATHLETE, codeVerifier: 'v'.repeat(43) }, now)
    expect(state).not.toContain(ATHLETE)
    await expect(openState(key, state, new Date('2026-12-18T10:05:00Z'))).resolves.toEqual({ athleteId: ATHLETE, codeVerifier: 'v'.repeat(43) })
    await expect(openState(key, state, new Date('2026-12-18T10:11:00Z'))).rejects.toThrow('oauth state expired')
    const other = await importTokenKey(btoa(String.fromCharCode(...Array.from({ length: 32 }, () => 7))))
    await expect(openState(other, state, now)).rejects.toThrow('oauth state is invalid')
    await expect(openState(key, 'garbage', now)).rejects.toThrow('oauth state is invalid')
  })
})

describe('exchangeCode', () => {
  it('POSTs form data to the token endpoint and parses the token set', async () => {
    const fetch = fakeFetch([{ method: 'POST', url: 'https://intervals.icu/api/oauth/token', json: tokenResponse }])
    const tokens = await exchangeCode(fetch.fn, CONFIG, { code: 'abc', codeVerifier: 'ver' }, new Date('2026-12-18T10:00:00Z'))
    expect(tokens).toEqual({
      accessToken: 'd842c1fc25f241e5ae440d09756448a9',
      refreshToken: null,
      expiresAt: null,
      scopes: ['ACTIVITY:READ', 'WELLNESS:READ', 'CALENDAR:WRITE'],
      athleteId: '2049151',
      athleteName: 'David (intervals.icu)',
    })
    const call = fetch.calls[0]!
    expect(call.headers['content-type']).toBe('application/x-www-form-urlencoded')
    expect(Object.fromEntries(new URLSearchParams(call.body))).toEqual({
      client_id: '123', client_secret: 'shh', code: 'abc', redirect_uri: CONFIG.redirectUri, code_verifier: 'ver',
    })
  })

  it('keeps refresh_token and expires_in when the server sends them', async () => {
    const fetch = fakeFetch([{ method: 'POST', url: 'https://intervals.icu/api/oauth/token', json: { ...tokenResponse, refresh_token: 'r1', expires_in: 3600 } }])
    const tokens = await exchangeCode(fetch.fn, CONFIG, { code: 'abc', codeVerifier: 'ver' }, new Date('2026-12-18T10:00:00Z'))
    expect(tokens.refreshToken).toBe('r1')
    expect(tokens.expiresAt).toBe('2026-12-18T11:00:00.000Z')
  })

  it('throws with the status when the exchange is rejected', async () => {
    const fetch = fakeFetch([{ method: 'POST', url: 'https://intervals.icu/api/oauth/token', status: 400, json: { error: 'invalid_grant' } }])
    await expect(exchangeCode(fetch.fn, CONFIG, { code: 'old', codeVerifier: 'v' })).rejects.toThrow('intervals.icu token request failed (400)')
  })

  it('throws when the response has no access token or athlete', async () => {
    const fetch = fakeFetch([{ method: 'POST', url: 'https://intervals.icu/api/oauth/token', json: { token_type: 'Bearer' } }])
    await expect(exchangeCode(fetch.fn, CONFIG, { code: 'c', codeVerifier: 'v' })).rejects.toThrow('intervals.icu token response is missing access_token or athlete.id')
  })
})

describe('refreshAccessToken', () => {
  it('POSTs grant_type=refresh_token and keeps the old refresh token when none is returned', async () => {
    const fetch = fakeFetch([{ method: 'POST', url: 'https://intervals.icu/api/oauth/token', json: { ...tokenResponse, access_token: 'new', expires_in: 60 } }])
    const tokens = await refreshAccessToken(fetch.fn, CONFIG, 'r1', new Date('2026-12-18T10:00:00Z'))
    expect(tokens).toMatchObject({ accessToken: 'new', refreshToken: 'r1', expiresAt: '2026-12-18T10:01:00.000Z' })
    expect(Object.fromEntries(new URLSearchParams(fetch.calls[0]!.body))).toEqual({
      grant_type: 'refresh_token', refresh_token: 'r1', client_id: '123', client_secret: 'shh',
    })
  })
})

describe('isTokenExpired', () => {
  const now = new Date('2026-12-18T10:00:00Z')
  it('treats tokens without an expiry as non-expiring (intervals.icu does not document expiry)', () => {
    expect(isTokenExpired(null, now)).toBe(false)
  })
  it('expires 60 s early to absorb clock skew', () => {
    expect(isTokenExpired('2026-12-18T10:00:59Z', now)).toBe(true)
    expect(isTokenExpired('2026-12-18T10:01:01Z', now)).toBe(false)
    expect(isTokenExpired('2026-12-18T09:00:00Z', now)).toBe(true)
  })
})
