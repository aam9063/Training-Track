// Strava OAuth2 (authorization code), server side only. The browser receives the authorize URL and posts
// back ?code&state&scope; it never sees an access or refresh token.
// Reference: https://developers.strava.com/docs/authentication/
import { base64UrlToBytes, bytesToBase64Url, decryptToken, encryptToken } from '../crypto.ts'
import { type FetchLike, isRecord, type StravaOAuthConfig } from './types.ts'

export const STRAVA_AUTHORIZE_URL = 'https://www.strava.com/oauth/authorize'
export const STRAVA_TOKEN_URL = 'https://www.strava.com/oauth/token'
export const STRAVA_DEAUTHORIZE_URL = 'https://www.strava.com/oauth/deauthorize'
/** Display-only import of the athlete's own activities (including private ones they choose to show). */
export const STRAVA_DEFAULT_SCOPE = 'read,activity:read_all'

const STATE_AAD = 'strava:oauth_state'
const STATE_MAX_AGE_S = 600
const EXPIRY_SKEW_S = 300

export interface StravaTokenSet {
  accessToken: string
  refreshToken: string
  /** ISO timestamp. Strava access tokens expire after six hours. */
  expiresAt: string
  /** Strava athlete id; only present on the authorization_code exchange. */
  athleteId: string | null
}

export class StravaTokenError extends Error {
  constructor(message: string, readonly status: number | null) {
    super(message)
    this.name = 'StravaTokenError'
  }
}

export function buildAuthorizeUrl(config: StravaOAuthConfig, state: string): string {
  const url = new URL(STRAVA_AUTHORIZE_URL)
  url.searchParams.set('client_id', config.clientId)
  url.searchParams.set('redirect_uri', config.redirectUri)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('approval_prompt', 'auto')
  url.searchParams.set('scope', config.scope)
  url.searchParams.set('state', state)
  return url.toString()
}

/** Opaque state: AES-GCM sealed {athleteId, issuedAt}, so the callback can prove it was minted for the same signed-in athlete. */
export async function sealState(key: CryptoKey, athleteId: string, now: Date = new Date()): Promise<string> {
  const sealed = await encryptToken(key, JSON.stringify({ a: athleteId, t: Math.floor(now.getTime() / 1000) }), STATE_AAD)
  return bytesToBase64Url(new TextEncoder().encode(sealed))
}

export async function openState(key: CryptoKey, state: string, now: Date = new Date(), maxAgeSeconds = STATE_MAX_AGE_S): Promise<string> {
  let parsed: unknown
  try {
    parsed = JSON.parse(await decryptToken(key, new TextDecoder().decode(base64UrlToBytes(state)), STATE_AAD))
  } catch {
    throw new Error('oauth state is invalid')
  }
  if (!isRecord(parsed) || typeof parsed.a !== 'string' || typeof parsed.t !== 'number') throw new Error('oauth state is invalid')
  if (Math.floor(now.getTime() / 1000) - parsed.t > maxAgeSeconds) throw new Error('oauth state expired')
  return parsed.a
}

/** Scopes granted by the athlete, as returned in the redirect's `scope` query parameter. */
export function parseGrantedScopes(scope: string | null | undefined): string[] {
  return (scope ?? '').split(/[,\s]+/).map((s) => s.trim()).filter(Boolean)
}

/** True when the grant lets us list the athlete's activities. */
export function canReadActivities(scopes: string[]): boolean {
  return scopes.includes('activity:read') || scopes.includes('activity:read_all')
}

function parseTokenResponse(json: unknown): StravaTokenSet {
  if (!isRecord(json) || typeof json.access_token !== 'string' || typeof json.refresh_token !== 'string' || typeof json.expires_at !== 'number') {
    throw new StravaTokenError('Strava token response is missing access_token, refresh_token or expires_at', null)
  }
  const athlete = isRecord(json.athlete) ? json.athlete : null
  const athleteId = athlete && (typeof athlete.id === 'number' || typeof athlete.id === 'string') ? String(athlete.id) : null
  return {
    accessToken: json.access_token,
    refreshToken: json.refresh_token,
    expiresAt: new Date(json.expires_at * 1000).toISOString(),
    athleteId,
  }
}

async function postForm(fetchFn: FetchLike, url: string, form: Record<string, string>): Promise<Response> {
  return fetchFn(url, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    body: new URLSearchParams(form).toString(),
  })
}

async function postToken(fetchFn: FetchLike, form: Record<string, string>): Promise<StravaTokenSet> {
  const response = await postForm(fetchFn, STRAVA_TOKEN_URL, form)
  if (!response.ok) {
    await response.body?.cancel()
    throw new StravaTokenError(`Strava token request failed (${response.status})`, response.status)
  }
  return parseTokenResponse(await response.json())
}

export async function exchangeCode(fetchFn: FetchLike, config: StravaOAuthConfig, code: string): Promise<StravaTokenSet> {
  const tokens = await postToken(fetchFn, {
    client_id: config.clientId,
    client_secret: config.clientSecret,
    code,
    grant_type: 'authorization_code',
  })
  if (!tokens.athleteId) throw new StravaTokenError('Strava token response is missing athlete.id', null)
  return tokens
}

/** Strava rotates refresh tokens: always store the refresh_token of the response. */
export async function refreshAccessToken(fetchFn: FetchLike, config: StravaOAuthConfig, refreshToken: string): Promise<StravaTokenSet> {
  return postToken(fetchFn, {
    client_id: config.clientId,
    client_secret: config.clientSecret,
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
  })
}

/** Revokes the app's access on Strava. Returns false when Strava rejects the token (already revoked). */
export async function deauthorize(fetchFn: FetchLike, accessToken: string): Promise<boolean> {
  const response = await postForm(fetchFn, STRAVA_DEAUTHORIZE_URL, { access_token: accessToken })
  await response.body?.cancel()
  if (response.ok) return true
  if (response.status === 401 || response.status === 403) return false
  throw new StravaTokenError(`Strava deauthorize failed (${response.status})`, response.status)
}

/** True when the token expires within the five-minute margin (or the timestamp is unreadable). */
export function isTokenExpired(expiresAt: string | null, now: Date = new Date(), skewSeconds = EXPIRY_SKEW_S): boolean {
  if (!expiresAt) return true
  const time = Date.parse(expiresAt)
  if (Number.isNaN(time)) return true
  return time - now.getTime() <= skewSeconds * 1000
}
