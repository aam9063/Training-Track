// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { AiConfig, createAiClient, type FetchLike } from '../ai/client.ts'
import { createLogger } from '../ai/logger.ts'
import { ACTIVITY_ANALYSIS_PROMPT_VERSION, activityAnalysisSystemPrompt } from '../ai/prompts/index.ts'
import { QuotaExceededError } from '../ai/quota.ts'
import { bodyOf, jsonResponse, mockFetch, type MockStep } from '../ai/test-helpers.ts'
import { getActivityAnalysis, type AnalysisDeps } from './getAnalysis.ts'
import { METRICS_VERSION } from './metrics.ts'
import { ActivityNotFoundError, NotEligibleError } from './persist.ts'
import { ATHLETE, OTHER_RUN_ID, RIDE_ID, RUN_ID, STRAVA_ID, completionResponse, seededDb, validNarrative, type MemoryDb } from './fixtures.ts'

const NOW = new Date('2026-12-14T10:00:00Z')

function setup(steps: MockStep[] = [completionResponse(JSON.stringify(validNarrative))], db: MemoryDb = seededDb()) {
  const mock = mockFetch(steps)
  const client = createAiClient({
    config: new AiConfig('https://api.test/v1', 'k'),
    fetch: mock.fetch as FetchLike,
    sleep: async () => {},
    logger: createLogger({ sink: () => {} }),
  })
  const deps: AnalysisDeps = { db, client, now: () => NOW }
  return { db, deps, calls: mock.calls }
}

const usage = (db: MemoryDb) => db.tables.ai_usage?.find((r) => r.athlete_id === ATHLETE && r.feature === 'analysis')

describe('getActivityAnalysis', () => {
  it('cache miss: computes metrics, asks for the narrative once, persists, consumes one analysis unit', async () => {
    const { db, deps, calls } = setup()
    const result = await getActivityAnalysis(deps, { athleteId: ATHLETE, activityId: RUN_ID })
    expect(result.cached).toBe(false)
    expect(result.narrativeError).toBeNull()
    expect(result.quota).toMatchObject({ feature: 'analysis', day: '2026-12-14', used: 1, remaining: 9 })
    expect(result.analysis).toMatchObject({
      activityId: RUN_ID,
      narrative: validNarrative,
      model: 'deepseek-v4-flash',
      promptVersion: ACTIVITY_ANALYSIS_PROMPT_VERSION,
      metrics: { version: METRICS_VERSION, distance_m: 12000, flags: ['decoupling_high', 'hr_drift'] },
    })
    expect(calls).toHaveLength(1)
    expect(db.tables.analyses).toHaveLength(1)
    expect(usage(db)).toMatchObject({ count: 1, tokens_in: 900, tokens_out: 120 })
  })

  it('cache hit: returns the stored row without calling the model or consuming quota', async () => {
    const { db, deps, calls } = setup()
    const first = await getActivityAnalysis(deps, { athleteId: ATHLETE, activityId: RUN_ID })
    const second = await getActivityAnalysis(deps, { athleteId: ATHLETE, activityId: RUN_ID })
    expect(second).toEqual({ analysis: first.analysis, cached: true, narrativeError: null, quota: null })
    expect(calls).toHaveLength(1)
    expect(usage(db)?.count).toBe(1)
  })

  it('recompute (force) calls the model again and consumes quota', async () => {
    const { db, deps, calls } = setup()
    await getActivityAnalysis(deps, { athleteId: ATHLETE, activityId: RUN_ID })
    const again = await getActivityAnalysis(deps, { athleteId: ATHLETE, activityId: RUN_ID, force: true })
    expect(again.cached).toBe(false)
    expect(calls).toHaveLength(2)
    expect(usage(db)?.count).toBe(2)
    expect(db.tables.analyses).toHaveLength(1)
  })

  it('a cached row from an older prompt or metrics version is recomputed', async () => {
    for (const stale of [{ prompt_version: 'activity_analysis@old' }, { metrics: { version: 'activity_metrics@old' } }]) {
      const { db, deps, calls } = setup()
      await getActivityAnalysis(deps, { athleteId: ATHLETE, activityId: RUN_ID })
      Object.assign(db.tables.analyses?.[0] ?? {}, stale)
      const result = await getActivityAnalysis(deps, { athleteId: ATHLETE, activityId: RUN_ID })
      expect(result.cached).toBe(false)
      expect(calls).toHaveLength(2)
    }
  })

  it('Strava activity: not_eligible, no model call, no quota, nothing stored', async () => {
    const { db, deps, calls } = setup()
    await expect(getActivityAnalysis(deps, { athleteId: ATHLETE, activityId: STRAVA_ID })).rejects.toBeInstanceOf(NotEligibleError)
    expect(calls).toHaveLength(0)
    expect(db.tables.ai_usage).toEqual([])
    expect(db.tables.analyses).toEqual([])
    expect(db.specs.some((s) => s.table === 'activity_streams_for_ai' || s.table === 'activity_streams')).toBe(false)
  })

  it("another athlete's activity is not_found", async () => {
    const { deps, calls } = setup()
    await expect(getActivityAnalysis(deps, { athleteId: ATHLETE, activityId: OTHER_RUN_ID })).rejects.toBeInstanceOf(ActivityNotFoundError)
    expect(calls).toHaveLength(0)
  })

  it('quota exhausted: QuotaExceededError before any model call; the counter is unchanged', async () => {
    const db = seededDb()
    db.tables.ai_usage?.push({ id: 'u1', athlete_id: ATHLETE, day: '2026-12-14', feature: 'analysis', count: 10, tokens_in: 0, tokens_out: 0 })
    const { deps, calls } = setup(undefined, db)
    const error = await getActivityAnalysis(deps, { athleteId: ATHLETE, activityId: RUN_ID }).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(QuotaExceededError)
    expect(error).toMatchObject({ resetsOn: '2026-12-15' })
    expect(calls).toHaveLength(0)
    expect(usage(db)?.count).toBe(10)
    expect(db.tables.analyses).toEqual([])
  })

  it('provider down: stores and returns the metrics with narrative null; the next get retries the narrative', async () => {
    const { db, deps, calls } = setup([jsonResponse({ error: { message: 'down' } }, 503)])
    const result = await getActivityAnalysis(deps, { athleteId: ATHLETE, activityId: RUN_ID })
    expect(result.narrativeError).toBe('ai_unavailable')
    expect(result.analysis.narrative).toBeNull()
    expect(result.analysis.metrics.version).toBe(METRICS_VERSION)
    expect(calls).toHaveLength(3)
    const callsBefore = calls.length
    await getActivityAnalysis(deps, { athleteId: ATHLETE, activityId: RUN_ID }).catch(() => null)
    expect(calls.length).toBeGreaterThan(callsBefore)
    expect(db.tables.analyses).toHaveLength(1)
  })

  it('invalid model output on recompute keeps the previous narrative and reports invalid_output', async () => {
    const valid = completionResponse(JSON.stringify(validNarrative))
    const invalid = completionResponse('{"summary": 1}')
    let n = 0
    const steps = [async () => (n++ === 0 ? valid.clone() : invalid.clone())]
    const { deps } = setup(steps)
    await getActivityAnalysis(deps, { athleteId: ATHLETE, activityId: RUN_ID })
    const result = await getActivityAnalysis(deps, { athleteId: ATHLETE, activityId: RUN_ID, force: true })
    expect(result.narrativeError).toBe('invalid_output')
    expect(result.analysis.narrative).toEqual(validNarrative)
    expect(result.analysis.promptVersion).toBe(ACTIVITY_ANALYSIS_PROMPT_VERSION)
  })

  it("uses the athlete's locale and thresholds (English prompt, power zones for a ride)", async () => {
    const db = seededDb()
    Object.assign(db.tables.athletes?.[0] ?? {}, { locale: 'en' })
    const { deps, calls } = setup(undefined, db)
    const result = await getActivityAnalysis(deps, { athleteId: ATHLETE, activityId: RIDE_ID })
    const messages = bodyOf(calls[0]).messages as Array<{ content: string }>
    expect(messages[0]?.content).toBe(activityAnalysisSystemPrompt('en').text)
    expect(result.analysis.metrics).toMatchObject({ sport: 'cycling', training_load: { method: 'power_tss', value: 78 } })
  })
})
