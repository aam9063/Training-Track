// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { AiConfig, createAiClient, type FetchLike } from '../ai/client.ts'
import { createLogger } from '../ai/logger.ts'
import { ACTIVITY_ANALYSIS_PROMPT_VERSION, activityAnalysisSystemPrompt } from '../ai/prompts/index.ts'
import { StructuredOutputError } from '../ai/validate.ts'
import { bodyOf, mockFetch } from '../ai/test-helpers.ts'
import { computeActivityMetrics } from './metrics.ts'
import { NARRATIVE_PROMPT_VERSION, buildNarrativeMessages, generateNarrative, type NarrativeInput } from './narrative.ts'
import { completionResponse, runActivity, steadyRunStreams, validNarrative } from './fixtures.ts'

const metrics = computeActivityMetrics(runActivity, steadyRunStreams(), { hrMax: 190, ftpW: 250, runThresholdPaceSPerKm: 270 })

const input = (overrides: Partial<NarrativeInput> = {}): NarrativeInput => ({
  locale: 'es',
  athlete: {
    sports: ['running'],
    primarySport: 'running',
    hrMax: 190,
    restingHr: 50,
    ftpW: null,
    runThresholdPaceSPerKm: 270,
    weightKg: 68.5,
    units: 'metric',
  },
  activity: { sport: 'running', started_at: '2026-12-14T08:00:00Z' },
  metrics,
  plannedSession: { title: 'Rodaje Z2', duration_min: 60 },
  ...overrides,
})

const clientWith = (fetch: FetchLike) =>
  createAiClient({
    config: new AiConfig('https://api.test/v1', 'test-key'),
    fetch,
    sleep: async () => {},
    logger: createLogger({ sink: () => {} }),
  })

/** The JSON block the prompt embeds between its header and its closing instruction. */
function embeddedJson(userMessage: string): Record<string, unknown> {
  const start = userMessage.indexOf('{')
  const end = userMessage.lastIndexOf('}')
  return JSON.parse(userMessage.slice(start, end + 1)) as Record<string, unknown>
}

describe('buildNarrativeMessages', () => {
  it('passes the computed metrics verbatim (every number, no recomputation) with the activity and plan', () => {
    const [system, user] = buildNarrativeMessages(input())
    expect(system).toEqual({ role: 'system', content: activityAnalysisSystemPrompt('es').text })
    expect(user?.role).toBe('user')
    const data = embeddedJson(String(user?.content))
    expect(data.metrics).toEqual(JSON.parse(JSON.stringify(metrics)))
    expect(data.activity).toEqual({ sport: 'running', started_at: '2026-12-14T08:00:00Z' })
    expect(data.planned_session).toEqual({ title: 'Rodaje Z2', duration_min: 60 })
    expect(String(user?.content)).toContain('- FC máxima: 190 ppm')
  })

  it('switches the system prompt and the user message to English', () => {
    const [system, user] = buildNarrativeMessages(input({ locale: 'en' }))
    expect(system?.content).toBe(activityAnalysisSystemPrompt('en').text)
    expect(String(user?.content)).toMatch(/^Athlete facts:/)
    expect(String(user?.content)).toContain('- Max HR: 190 bpm')
  })

  it('never includes the activity name or ids', () => {
    const [, user] = buildNarrativeMessages(input())
    expect(String(user?.content)).not.toContain(runActivity.id)
  })
})

describe('generateNarrative', () => {
  it('returns the validated narrative and calls the analysis model without reasoning and with a JSON schema', async () => {
    const mock = mockFetch([completionResponse(JSON.stringify(validNarrative), { model: 'deepseek-v4.1-flash' })])
    const result = await generateNarrative({ client: clientWith(mock.fetch) }, input())
    expect(result).toEqual({
      narrative: validNarrative,
      model: 'deepseek-v4.1-flash',
      promptVersion: ACTIVITY_ANALYSIS_PROMPT_VERSION,
      usage: { promptTokens: 900, completionTokens: 120, reasoningTokens: 0 },
      attempts: 1,
    })
    expect(NARRATIVE_PROMPT_VERSION).toBe(ACTIVITY_ANALYSIS_PROMPT_VERSION)
    expect(mock.calls).toHaveLength(1)
    expect(mock.calls[0]?.url).toBe('https://api.test/v1/chat/completions')
    const body = bodyOf(mock.calls[0])
    expect(body).toMatchObject({ model: 'deepseek-v4-flash', reasoning_effort: 'none', temperature: 0.3, max_tokens: 1500, stream: false })
    expect(body.response_format).toMatchObject({ type: 'json_schema', json_schema: { name: 'activity_analysis', strict: true } })
    const messages = body.messages as Array<{ role: string; content: string }>
    expect(embeddedJson(messages[1]?.content ?? '').metrics).toEqual(JSON.parse(JSON.stringify(metrics)))
  })

  it('retries once with the validation issues when the first answer does not match the schema', async () => {
    const mock = mockFetch([
      completionResponse(JSON.stringify({ summary: 'ok', highlights: [] })),
      completionResponse('```json\n' + JSON.stringify(validNarrative) + '\n```'),
    ])
    const result = await generateNarrative({ client: clientWith(mock.fetch) }, input({ locale: 'en' }))
    expect(result.narrative).toEqual(validNarrative)
    expect(result.attempts).toBe(2)
    const retry = bodyOf(mock.calls[1]).messages as Array<{ role: string; content: string }>
    expect(retry.at(-1)?.content).toMatch(/^Your previous answer does not match the requested JSON schema:/)
    expect(retry.at(-1)?.content).toContain('cautions')
  })

  it('throws StructuredOutputError after two invalid answers (extra keys, too many highlights)', async () => {
    const mock = mockFetch([
      completionResponse(JSON.stringify({ ...validNarrative, score: 9 })),
      completionResponse(JSON.stringify({ ...validNarrative, highlights: ['a', 'b', 'c', 'd', 'e', 'f'] })),
    ])
    const error = await generateNarrative({ client: clientWith(mock.fetch) }, input()).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(StructuredOutputError)
    expect(error).toMatchObject({ schemaName: 'activity_analysis', attempts: 2, retryable: false })
  })

  it('builds its own client from an injected fetch and env', async () => {
    const mock = mockFetch([completionResponse(JSON.stringify(validNarrative))])
    const env = { get: (name: string) => (name === 'NAN_API_KEY' ? 'k' : name === 'NAN_API_BASE' ? 'https://nan.test/v1' : undefined) }
    const result = await generateNarrative({ fetch: mock.fetch, env }, input())
    expect(result.narrative.summary).toBe(validNarrative.summary)
    expect(mock.calls[0]?.url).toBe('https://nan.test/v1/chat/completions')
  })
})
