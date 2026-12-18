// intervals.icu REST client over an injected fetch.
// Reference: OpenAPI spec https://intervals.icu/api/v1/docs (rendered at https://intervals.icu/api-docs.html),
// API Integration Cookbook https://forum.intervals.icu/t/intervals-icu-api-integration-cookbook/80090.
import type { FetchLike } from './types.ts'

// "API base": every path in the OpenAPI spec is under https://intervals.icu/api/v1.
export const INTERVALS_API_BASE = 'https://intervals.icu/api/v1'
// "you can use '0' for the athlete id for endpoints that accept an athlete id in the path. This will use the
// athlete for the bearer token" (forum 2759 and 609).
const ME = 'athlete/0'
// Stream types listed for ActivityStream (forum https://forum.intervals.icu/t/32420/3 and the OpenAPI spec).
export const STREAM_TYPES = ['time', 'distance', 'heartrate', 'cadence', 'watts', 'velocity_smooth', 'altitude', 'latlng']

export interface TokenProvider {
  /** Current access token (refreshing first if it is known to be expired). */
  get(): Promise<string>
  /** Called once after a 401. Returns a new token, or null when the athlete must re-authorize. */
  refresh(): Promise<string | null>
}

export class IntervalsHttpError extends Error {
  constructor(message: string, readonly status: number, readonly retryAfterSeconds: number | null) {
    super(message)
    this.name = 'IntervalsHttpError'
  }
}

export class IntervalsAuthError extends Error {
  constructor(message = 'intervals.icu rejected the access token; the athlete must reconnect') {
    super(message)
    this.name = 'IntervalsAuthError'
  }
}

export type EventBody = Record<string, unknown>

export interface IntervalsClient {
  listActivities(oldest: string, newest: string): Promise<unknown[]>
  getActivity(id: string): Promise<unknown>
  getStreams(id: string): Promise<unknown[]>
  listWellness(oldest: string, newest: string): Promise<unknown[]>
  createEvent(body: EventBody): Promise<unknown>
  updateEvent(eventId: string, body: EventBody): Promise<unknown>
  /** Returns false when the event no longer exists. */
  deleteEvent(eventId: string): Promise<boolean>
}

interface RequestOptions {
  method?: string
  query?: Record<string, string>
  body?: unknown
  allow404?: boolean
}

export function createIntervalsClient(fetchFn: FetchLike, tokens: TokenProvider): IntervalsClient {
  async function send(path: string, options: RequestOptions, token: string): Promise<Response> {
    const url = new URL(`${INTERVALS_API_BASE}/${path}`)
    for (const [name, value] of Object.entries(options.query ?? {})) url.searchParams.set(name, value)
    const headers: Record<string, string> = { authorization: `Bearer ${token}`, accept: 'application/json' }
    if (options.body !== undefined) headers['content-type'] = 'application/json'
    return fetchFn(url.toString(), {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    })
  }

  async function request(path: string, options: RequestOptions = {}): Promise<unknown> {
    let response = await send(path, options, await tokens.get())
    if (response.status === 401) {
      await response.body?.cancel()
      const fresh = await tokens.refresh()
      if (!fresh) throw new IntervalsAuthError()
      response = await send(path, options, fresh)
      if (response.status === 401) {
        await response.body?.cancel()
        throw new IntervalsAuthError()
      }
    }
    if (response.status === 404 && options.allow404) {
      await response.body?.cancel()
      return undefined
    }
    if (!response.ok) {
      await response.body?.cancel()
      // Rate limits: "Over rate limit requests receive a 429 status code and a Retry-After http header" (forum 609).
      const retryAfter = Number(response.headers.get('retry-after'))
      throw new IntervalsHttpError(
        `intervals.icu ${options.method ?? 'GET'} /${path} failed (${response.status})`,
        response.status,
        Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : null,
      )
    }
    const text = await response.text()
    return text === '' ? null : JSON.parse(text)
  }

  const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])

  return {
    // GET /api/v1/athlete/{id}/activities?oldest=&newest= (listActivities; "oldest" required, "newest" defaults to now).
    listActivities: async (oldest, newest) => list(await request(`${ME}/activities`, { query: { oldest, newest } })),
    // GET /api/v1/activity/{id} (getActivity; "An empty stub object is returned for Strava activities").
    getActivity: (id) => request(`activity/${encodeURIComponent(id)}`),
    // GET /api/v1/activity/{id}/streams{ext} (getActivityStreams; .json per forum 133365, types = comma list).
    getStreams: async (id) => list(await request(`activity/${encodeURIComponent(id)}/streams.json`, { query: { types: STREAM_TYPES.join(',') } })),
    // GET /api/v1/athlete/{id}/wellness?oldest=&newest= (listWellnessRecords; cookbook example without ext, newest inclusive).
    listWellness: async (oldest, newest) => list(await request(`${ME}/wellness`, { query: { oldest, newest } })),
    // POST /api/v1/athlete/{id}/events (createEvent; the spec marks query upsertOnUid as required).
    createEvent: (body) => request(`${ME}/events`, { method: 'POST', query: { upsertOnUid: 'false' }, body }),
    // PUT /api/v1/athlete/{id}/events/{eventId} (updateEvent).
    updateEvent: (eventId, body) => request(`${ME}/events/${encodeURIComponent(eventId)}`, { method: 'PUT', body, allow404: true }),
    // DELETE /api/v1/athlete/{id}/events/{eventId} (deleteEvent).
    deleteEvent: async (eventId) => (await request(`${ME}/events/${encodeURIComponent(eventId)}`, { method: 'DELETE', allow404: true })) !== undefined,
  }
}
