// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { createIntervalsClient, IntervalsAuthError, IntervalsHttpError } from './api.ts'
import { createdEvent, runActivity, runStreams, wellnessDay } from './fixtures.ts'
import { fakeFetch } from './testing.ts'

const BASE = 'https://intervals.icu/api/v1'

function staticTokens(token = 'tok', refreshed: string | null = null) {
  let refreshes = 0
  return {
    provider: {
      get: () => Promise.resolve(token),
      refresh: () => { refreshes += 1; return Promise.resolve(refreshed) },
    },
    refreshes: () => refreshes,
  }
}

describe('createIntervalsClient', () => {
  it('lists activities for athlete 0 with oldest/newest and a bearer token', async () => {
    const fetch = fakeFetch([{ method: 'GET', url: `${BASE}/athlete/0/activities`, json: [runActivity] }])
    const client = createIntervalsClient(fetch.fn, staticTokens().provider)
    await expect(client.listActivities('2024-11-01', '2024-11-30T23:59:59')).resolves.toEqual([runActivity])
    const url = new URL(fetch.calls[0]!.url)
    expect(url.searchParams.get('oldest')).toBe('2024-11-01')
    expect(url.searchParams.get('newest')).toBe('2024-11-30T23:59:59')
    expect(fetch.calls[0]!.headers.authorization).toBe('Bearer tok')
  })

  it('gets an activity, its streams and wellness', async () => {
    const fetch = fakeFetch([
      { method: 'GET', url: `${BASE}/activity/i55751783`, json: runActivity },
      { method: 'GET', url: `${BASE}/activity/i55751783/streams.json`, json: runStreams },
      { method: 'GET', url: `${BASE}/athlete/0/wellness`, json: [wellnessDay] },
    ])
    const client = createIntervalsClient(fetch.fn, staticTokens().provider)
    await expect(client.getActivity('i55751783')).resolves.toEqual(runActivity)
    await expect(client.getStreams('i55751783')).resolves.toEqual(runStreams)
    await expect(client.listWellness('2024-11-20', '2024-11-21')).resolves.toEqual([wellnessDay])
    expect(new URL(fetch.calls[1]!.url).searchParams.get('types')).toBe('time,distance,heartrate,cadence,watts,velocity_smooth,altitude,latlng')
    expect(new URL(fetch.calls[2]!.url).search).toBe('?oldest=2024-11-20&newest=2024-11-21')
  })

  it('creates, updates and deletes calendar events', async () => {
    const fetch = fakeFetch([
      { method: 'POST', url: `${BASE}/athlete/0/events`, json: createdEvent },
      { method: 'PUT', url: `${BASE}/athlete/0/events/33375903`, json: createdEvent },
      { method: 'DELETE', url: `${BASE}/athlete/0/events/33375903`, json: {} },
    ])
    const client = createIntervalsClient(fetch.fn, staticTokens().provider)
    const body = { category: 'WORKOUT', start_date_local: '2024-03-30T00:00:00', type: 'Run', name: 'Easy' }
    await expect(client.createEvent(body)).resolves.toEqual(createdEvent)
    await expect(client.updateEvent('33375903', body)).resolves.toEqual(createdEvent)
    await expect(client.deleteEvent('33375903')).resolves.toBe(true)
    expect(fetch.calls[0]!.url).toBe(`${BASE}/athlete/0/events?upsertOnUid=false`)
    expect(JSON.parse(fetch.calls[0]!.body)).toEqual(body)
    expect(fetch.calls[0]!.headers['content-type']).toBe('application/json')
  })

  it('reports a missing event on delete as false instead of throwing', async () => {
    const fetch = fakeFetch([{ method: 'DELETE', url: `${BASE}/athlete/0/events/1`, status: 404, json: { error: 'not found' } }])
    await expect(createIntervalsClient(fetch.fn, staticTokens().provider).deleteEvent('1')).resolves.toBe(false)
  })

  it('refreshes once on 401 and retries with the new token', async () => {
    const fetch = fakeFetch([
      { method: 'GET', url: `${BASE}/activity/i1`, status: 401, json: { error: 'unauthorized' }, once: true },
      { method: 'GET', url: `${BASE}/activity/i1`, json: runActivity },
    ])
    const tokens = staticTokens('old', 'new')
    await expect(createIntervalsClient(fetch.fn, tokens.provider).getActivity('i1')).resolves.toEqual(runActivity)
    expect(tokens.refreshes()).toBe(1)
    expect(fetch.calls.map((c) => c.headers.authorization)).toEqual(['Bearer old', 'Bearer new'])
  })

  it('throws IntervalsAuthError on 401 when no refresh is possible', async () => {
    const fetch = fakeFetch([{ method: 'GET', url: `${BASE}/activity/i1`, status: 401, json: {} }])
    const error = await createIntervalsClient(fetch.fn, staticTokens('old', null).provider).getActivity('i1').catch((e: unknown) => e)
    expect(error).toBeInstanceOf(IntervalsAuthError)
    expect(fetch.calls).toHaveLength(1)
  })

  it('throws IntervalsHttpError with Retry-After on 429', async () => {
    const fetch = fakeFetch([{ method: 'GET', url: `${BASE}/athlete/0/activities`, status: 429, json: {}, headers: { 'retry-after': '370' } }])
    const error = await createIntervalsClient(fetch.fn, staticTokens().provider).listActivities('2024-01-01', '2024-01-02').catch((e: unknown) => e)
    expect(error).toBeInstanceOf(IntervalsHttpError)
    expect(error).toMatchObject({ status: 429, retryAfterSeconds: 370, message: 'intervals.icu GET /athlete/0/activities failed (429)' })
  })
})
