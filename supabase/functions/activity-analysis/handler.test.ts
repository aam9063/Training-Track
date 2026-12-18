// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { AiConfig, createAiClient } from '../_shared/ai/client.ts'
import { createLogger } from '../_shared/ai/logger.ts'
import { mockFetch } from '../_shared/ai/test-helpers.ts'
import { ATHLETE, OTHER_RUN_ID, RUN_ID, STRAVA_ID, completionResponse, seededDb, validNarrative, type MemoryDb } from '../_shared/analysis/fixtures.ts'
import { handleActivityAnalysis, type HandlerDeps } from './handler.ts'

const JWT = 'header.payload.signature'

function setup(db: MemoryDb = seededDb()) {
  const mock = mockFetch([completionResponse(JSON.stringify(validNarrative))])
  const client = createAiClient({ config: new AiConfig('https://api.test/v1', 'k'), fetch: mock.fetch, logger: createLogger({ sink: () => {} }) })
  const logError = vi.fn()
  const getUserId = vi.fn(async (jwt: string) => (jwt === JWT ? ATHLETE : null))
  const deps: HandlerDeps = { getUserId, analysisDeps: () => ({ db, client, now: () => new Date('2026-12-14T10:00:00Z') }), logError }
  return { db, deps, calls: mock.calls, logError, getUserId }
}

const post = (body: unknown, auth: string | null = `Bearer ${JWT}`) =>
  new Request('https://fn.test/activity-analysis', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(auth ? { authorization: auth } : {}) },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })

describe('activity-analysis handler', () => {
  it('answers the CORS preflight and rejects other methods', async () => {
    const { deps } = setup()
    const pre = await handleActivityAnalysis(new Request('https://fn.test', { method: 'OPTIONS' }), deps)
    expect(pre.status).toBe(204)
    expect(pre.headers.get('access-control-allow-origin')).toBe('*')
    expect(pre.headers.get('access-control-allow-headers')).toContain('authorization')
    const get = await handleActivityAnalysis(new Request('https://fn.test', { method: 'GET' }), deps)
    expect(get.status).toBe(405)
    expect(await get.json()).toEqual({ error: 'method_not_allowed' })
  })

  it('401 without a bearer token or with a JWT the service client rejects', async () => {
    const { deps, getUserId } = setup()
    for (const auth of [null, 'Bearer nope', 'Basic abc']) {
      const res = await handleActivityAnalysis(post({ action: 'get', activityId: RUN_ID }, auth), deps)
      expect(res.status).toBe(401)
      expect(await res.json()).toEqual({ error: 'unauthorized' })
    }
    getUserId.mockRejectedValueOnce(new Error('auth down'))
    expect((await handleActivityAnalysis(post({ action: 'get', activityId: RUN_ID }), deps)).status).toBe(401)
  })

  it('400 for an invalid body', async () => {
    const { deps, calls } = setup()
    for (const body of ['not json', {}, { action: 'get', activityId: 'nope' }, { action: 'delete', activityId: RUN_ID }, { action: 'get', activityId: RUN_ID, athleteId: ATHLETE }]) {
      const res = await handleActivityAnalysis(post(body), deps)
      expect(res.status).toBe(400)
      expect(await res.json()).toEqual({ error: 'invalid_request' })
    }
    expect(calls).toHaveLength(0)
  })

  it('get computes on a miss and serves the cache afterwards, scoped to the JWT athlete', async () => {
    const { deps, calls } = setup()
    const first = await handleActivityAnalysis(post({ action: 'get', activityId: RUN_ID }), deps)
    expect(first.status).toBe(200)
    expect(first.headers.get('content-type')).toBe('application/json')
    const body = (await first.json()) as Record<string, unknown>
    expect(body).toMatchObject({ cached: false, narrative_error: null, quota: { used: 1 }, analysis: { athleteId: ATHLETE, activityId: RUN_ID, narrative: validNarrative } })
    const second = (await (await handleActivityAnalysis(post({ action: 'get', activityId: RUN_ID }), deps)).json()) as Record<string, unknown>
    expect(second).toMatchObject({ cached: true, quota: null })
    expect(calls).toHaveLength(1)
  })

  it('recompute forces a new computation', async () => {
    const { deps, calls } = setup()
    await handleActivityAnalysis(post({ action: 'get', activityId: RUN_ID }), deps)
    const res = await handleActivityAnalysis(post({ action: 'recompute', activityId: RUN_ID }), deps)
    expect(await res.json()).toMatchObject({ cached: false, quota: { used: 2 } })
    expect(calls).toHaveLength(2)
  })

  it('422 not_eligible for a Strava activity, 404 for one of another athlete', async () => {
    const { deps, calls } = setup()
    const strava = await handleActivityAnalysis(post({ action: 'get', activityId: STRAVA_ID }), deps)
    expect(strava.status).toBe(422)
    expect(await strava.json()).toEqual({ error: 'not_eligible' })
    const other = await handleActivityAnalysis(post({ action: 'get', activityId: OTHER_RUN_ID }), deps)
    expect(other.status).toBe(404)
    expect(await other.json()).toEqual({ error: 'not_found' })
    expect(calls).toHaveLength(0)
  })

  it('429 when the daily analysis quota is used up', async () => {
    const db = seededDb()
    db.tables.ai_usage?.push({ id: 'u1', athlete_id: ATHLETE, day: '2026-12-14', feature: 'analysis', count: 10, tokens_in: 0, tokens_out: 0 })
    const { deps } = setup(db)
    const res = await handleActivityAnalysis(post({ action: 'recompute', activityId: RUN_ID }), deps)
    expect(res.status).toBe(429)
    expect(await res.json()).toEqual({ error: 'quota_exceeded', limit: 10, used: 10, resets_on: '2026-12-15' })
  })

  it('500 analysis_failed on an unexpected error, logged without leaking details to the client', async () => {
    const { deps, logError } = setup()
    deps.analysisDeps = () => {
      throw new Error('NAN_API_KEY is not set')
    }
    const res = await handleActivityAnalysis(post({ action: 'get', activityId: RUN_ID }), deps)
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'analysis_failed' })
    expect(logError).toHaveBeenCalledWith('activity_analysis.failed', { name: 'Error', message: 'NAN_API_KEY is not set' })
  })
})
