// intervals.icu OAuth2 (authorization code + PKCE S256), server side only.
// Reference: "Intervals.icu OAuth support", https://forum.intervals.icu/t/intervals-icu-oauth-support/2759
import { base64UrlToBytes, bytesToBase64Url, decryptToken, encryptToken } from '../crypto.ts'
import { type FetchLike, isRecord } from './types.ts'

// Consent page: "Send the user to: https://intervals.icu/oauth/authorize?client_id=...&redirect_uri=...&scope=...&state=..." (forum 2759).
export const INTERVALS_AUTHORIZE_URL = 'https://intervals.icu/oauth/authorize'
// Code exchange: "POSTing form data including your client_id and client_secret: curl -X POST https://intervals.icu/api/oauth/token" (forum 2759).
export const INTERVALS_TOKEN_URL = 'https://intervals.icu/api/oauth/token'
// Scopes: "ACTIVITY ... WELLNESS ... CALENDAR ... For each scope specify READ or WRITE" (forum 2759).
export const INTERVALS_SCOPES = 'ACTIVITY:READ,WELLNESS:READ,CALENDAR:WRITE'

const STATE_AAD = 'intervals_icu:oauth_state'
const STATE_MAX_AGE_S = 600
const EXPIRY_SKEW_S = 60

export interface OAuthConfig {
  clientId: string
  clientSecret: string
  redirectUri: string
}

export interface TokenSet {
  accessToken: string
  /** Not part of the documented intervals.icu response; kept only if the server sends one. */
  refreshToken: string | null
  /** Not part of the documented response (no expires_in); null means the token does not expire. */
  expiresAt: string | null
  scopes: string[]
  athleteId: string
  athleteName: string | null
}

export class OAuthTokenError extends Error {
  constructor(message: string, readonly status: number | null) {
    super(message)
    this.name = 'OAuthTokenError'
  }
}

/** PKCE: "code_verifier (43-128 chars ...) ... code_challenge=BASE64URL(SHA256(code_verifier)) ... only S256 is supported" (forum 2759). */
export async function createPkcePair(): Promise<{ verifier: string; challenge: string }> {
  const verifier = bytesToBase64Url(crypto.getRandomValues(new Uint8Array(48)))
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
  return { verifier, challenge: bytesToBase64Url(new Uint8Array(digest)) }
}

export function buildAuthorizeUrl(config: OAuthConfig, params: { state: string; codeChallenge: string; scope?: string }): string {
  const url = new URL(INTERVALS_AUTHORIZE_URL)
  url.searchParams.set('client_id', config.clientId)
  url.searchParams.set('redirect_uri', config.redirectUri)
  url.searchParams.set('scope', params.scope ?? INTERVALS_SCOPES)
  url.searchParams.set('state', params.state)
  url.searchParams.set('code_challenge', params.codeChallenge)
  url.searchParams.set('code_challenge_method', 'S256')
  return url.toString()
}

/**
 * Opaque state: AES-GCM sealed {athleteId, codeVerifier, issuedAt}. Keeps the PKCE verifier server-side
 * without a state table and lets the callback check the state was minted for the same signed-in athlete.
 */
export async function sealState(key: CryptoKey, value: { athleteId: string; codeVerifier: string }, now: Date = new Date()): Promise<string> {
  const json = JSON.stringify({ a: value.athleteId, v: value.codeVerifier, t: Math.floor(now.getTime() / 1000) })
  const sealed = await encryptToken(key, json, STATE_AAD)
  return bytesToBase64Url(new TextEncoder().encode(sealed))
}

export async function openState(key: CryptoKey, state: string, now: Date = new Date(), maxAgeSeconds = STATE_MAX_AGE_S): Promise<{ athleteId: string; codeVerifier: string }> {
  let parsed: unknown
  try {
    const sealed = new TextDecoder().decode(base64UrlToBytes(state))
    parsed = JSON.parse(await decryptToken(key, sealed, STATE_AAD))
  } catch {
    throw new Error('oauth state is invalid')
  }
  if (!isRecord(parsed) || typeof parsed.a !== 'string' || typeof parsed.v !== 'string' || typeof parsed.t !== 'number') {
    throw new Error('oauth state is invalid')
  }
  if (Math.floor(now.getTime() / 1000) - parsed.t > maxAgeSeconds) throw new Error('oauth state expired')
  return { athleteId: parsed.a, codeVerifier: parsed.v }
}

function parseTokenResponse(json: unknown, now: Date, previousRefreshToken: string | null): TokenSet {
  // Documented response: { token_type, access_token, scope: "ACTIVITY:WRITE,WELLNESS:WRITE", athlete: { id, name } } (forum 2759).
  const athlete = isRecord(json) && isRecord(json.athlete) ? json.athlete : null
  if (!isRecord(json) || typeof json.access_token !== 'string' || !athlete || athlete.id === undefined || athlete.id === null) {
    throw new OAuthTokenError('intervals.icu token response is missing access_token or athlete.id', null)
  }
  const expiresIn = typeof json.expires_in === 'number' && json.expires_in > 0 ? json.expires_in : null
  return {
    accessToken: json.access_token,
    refreshToken: typeof json.refresh_token === 'string' ? json.refresh_token : previousRefreshToken,
    expiresAt: expiresIn === null ? null : new Date(now.getTime() + expiresIn * 1000).toISOString(),
    scopes: typeof json.scope === 'string' ? json.scope.split(',').map((s) => s.trim()).filter(Boolean) : [],
    athleteId: String(athlete.id),
    athleteName: typeof athlete.name === 'string' ? athlete.name : null,
  }
}

async function postToken(fetchFn: FetchLike, form: Record<string, string>): Promise<unknown> {
  const response = await fetchFn(INTERVALS_TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    body: new URLSearchParams(form).toString(),
  })
  if (!response.ok) {
    await response.body?.cancel()
    throw new OAuthTokenError(`intervals.icu token request failed (${response.status})`, response.status)
  }
  return response.json()
}

/** Exchanges the authorization code (must happen within 2 minutes of the redirect, forum 2759). */
export async function exchangeCode(fetchFn: FetchLike, config: OAuthConfig, params: { code: string; codeVerifier: string }, now: Date = new Date()): Promise<TokenSet> {
  const json = await postToken(fetchFn, {
    client_id: config.clientId,
    client_secret: config.clientSecret,
    code: params.code,
    // "include -d redirect_uri=... with exactly the same value you used on the authorize URL" (forum 2759).
    redirect_uri: config.redirectUri,
    // "include -d code_verifier=... when exchanging the code" (forum 2759).
    code_verifier: params.codeVerifier,
  })
  return parseTokenResponse(json, now, null)
}

/**
 * ASSUMED, not documented: intervals.icu documents no refresh_token or expiry (forum 2759 shows neither).
 * This standard RFC 6749 refresh is only used if a token response ever includes a refresh_token.
 */
export async function refreshAccessToken(fetchFn: FetchLike, config: OAuthConfig, refreshToken: string, now: Date = new Date()): Promise<TokenSet> {
  const json = await postToken(fetchFn, {
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
    client_id: config.clientId,
    client_secret: config.clientSecret,
  })
  return parseTokenResponse(json, now, refreshToken)
}

/** True when the token expires within the clock-skew margin; tokens without expiry never expire. */
export function isTokenExpired(expiresAt: string | null, now: Date = new Date(), skewSeconds = EXPIRY_SKEW_S): boolean {
  if (!expiresAt) return false
  const time = Date.parse(expiresAt)
  if (Number.isNaN(time)) return true
  return time - now.getTime() <= skewSeconds * 1000
}
