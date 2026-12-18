// Strava REST client over an injected fetch, plus the token provider backed by connection_secrets.
// Reference: https://developers.strava.com/docs/reference/ and https://developers.strava.com/docs/rate-limits/
import { decryptToken } from '../crypto.ts'
import { type StravaConnection, secretAad, storeTokens, updateConnection } from './connection.ts'
import { isTokenExpired, refreshAccessToken, StravaTokenError } from './oauth.ts'
import { type FetchLike, isRecord, type StravaDeps, unwrap } from './types.ts'

export const STRAVA_API_BASE = 'https://www.strava.com/api/v3'
/** Streams the display needs: route, elevation, pace, heart rate, cadence, power. */
export const STREAM_KEYS = ['time', 'distance', 'latlng', 'altitude', 'velocity_smooth', 'heartrate', 'cadence', 'watts']
const RATE_WINDOW_S = 900

export interface TokenProvider {
  /** Current access token, refreshed first when it is expired. */
  get(): Promise<string>
  /** Called once after a 401. Returns a new token, or null when the athlete must re-authorize. */
  refresh(): Promise<string | null>
}

export class StravaHttpError extends Error {
  constructor(message: string, readonly status: number, readonly retryAfterSeconds: number | null) {
    super(message)
    this.name = 'StravaHttpError'
  }
}

export class StravaAuthError extends Error {
  constructor(message = 'Strava rejected the access token; the athlete must reconnect') {
    super(message)
    this.name = 'StravaAuthError'
  }
}

export interface ListParams {
  /** Epoch seconds: only activities that started after this moment. */
  after?: number
  before?: number
  page?: number
  perPage?: number
}

export interface StravaClient {
  listActivities(params: ListParams): Promise<unknown[]>
  /** Detailed activity (full polyline), or null when Strava answers 404 (deleted or no longer visible). */
  getActivity(id: string): Promise<unknown | null>
  /** Streams keyed by type, or null on 404. */
  getStreams(id: string): Promise<unknown | null>
}

/**
 * Seconds to wait after a 429. Strava's limits reset at natural 15-minute boundaries; a Retry-After header,
 * when present, wins.
 */
export function retryAfterSeconds(headers: Headers, now: Date = new Date()): number {
  const header = Number(headers.get('retry-after'))
  if (Number.isFinite(header) && header > 0) return header
  const epoch = Math.floor(now.getTime() / 1000)
  return RATE_WINDOW_S - (epoch % RATE_WINDOW_S)
}

export function createStravaClient(fetchFn: FetchLike, tokens: TokenProvider, now: () => Date = () => new Date()): StravaClient {
  async function send(url: string, token: string): Promise<Response> {
    return fetchFn(url, { method: 'GET', headers: { authorization: `Bearer ${token}`, accept: 'application/json' } })
  }

  async function request(path: string, query: Record<string, string> = {}, allow404 = false): Promise<unknown> {
    const url = new URL(`${STRAVA_API_BASE}/${path}`)
    for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value)
    let response = await send(url.toString(), await tokens.get())
    if (response.status === 401) {
      await response.body?.cancel()
      const fresh = await tokens.refresh()
      if (!fresh) throw new StravaAuthError()
      response = await send(url.toString(), fresh)
      if (response.status === 401) {
        await response.body?.cancel()
        throw new StravaAuthError()
      }
    }
    if (response.status === 404 && allow404) {
      await response.body?.cancel()
      return null
    }
    if (!response.ok) {
      await response.body?.cancel()
      throw new StravaHttpError(
        `Strava GET /${path} failed (${response.status})`,
        response.status,
        response.status === 429 ? retryAfterSeconds(response.headers, now()) : null,
      )
    }
    return response.json()
  }

  return {
    async listActivities(params) {
      const query: Record<string, string> = {
        page: String(params.page ?? 1),
        per_page: String(Math.min(Math.max(params.perPage ?? 100, 1), 200)),
      }
      if (params.after !== undefined) query.after = String(Math.floor(params.after))
      if (params.before !== undefined) query.before = String(Math.floor(params.before))
      const data = await request('athlete/activities', query)
      return Array.isArray(data) ? data : []
    },
    getActivity: (id) => request(`activities/${encodeURIComponent(id)}`, {}, true),
    getStreams: (id) => request(`activities/${encodeURIComponent(id)}/streams`, { keys: STREAM_KEYS.join(','), key_by_type: 'true' }, true),
  }
}

/** Token provider backed by connection_secrets: decrypts, refreshes when expired or on 401, re-encrypts the new pair. */
export function connectionTokens(deps: StravaDeps, connection: StravaConnection): TokenProvider {
  const now = () => deps.now?.() ?? new Date()
  let current: string | null = null
  let refreshToken: string | null = null

  async function loadSecret(): Promise<{ access: string; expiresAt: string | null }> {
    const secret = unwrap('load strava tokens', await deps.db.from('connection_secrets')
      .select('access_token, refresh_token, expires_at')
      .eq('connection_id', connection.id)
      .eq('athlete_id', connection.athleteId)
      .maybeSingle())
    if (!isRecord(secret) || typeof secret.access_token !== 'string') {
      await updateConnection(deps.db, connection, { status: 'expired' })
      throw new StravaAuthError('no stored Strava token for this connection')
    }
    const aad = secretAad(connection.id)
    refreshToken = typeof secret.refresh_token === 'string' ? await decryptToken(deps.key, secret.refresh_token, aad) : null
    return { access: secret.access_token, expiresAt: typeof secret.expires_at === 'string' ? secret.expires_at : null }
  }

  async function refresh(): Promise<string | null> {
    if (!refreshToken) {
      await updateConnection(deps.db, connection, { status: 'expired' })
      return null
    }
    try {
      const tokens = await refreshAccessToken(deps.fetch, deps.oauth, refreshToken)
      await storeTokens(deps, connection.id, connection.athleteId, tokens)
      current = tokens.accessToken
      refreshToken = tokens.refreshToken
      return current
    } catch (error) {
      if (error instanceof StravaTokenError && error.status !== null && error.status < 500) {
        await updateConnection(deps.db, connection, { status: 'expired' })
        return null
      }
      throw error
    }
  }

  return {
    async get() {
      if (current) return current
      const stored = await loadSecret()
      if (isTokenExpired(stored.expiresAt, now())) {
        const fresh = await refresh()
        if (!fresh) throw new StravaAuthError()
        return fresh
      }
      current = await decryptToken(deps.key, stored.access, secretAad(connection.id))
      return current
    },
    refresh,
  }
}
