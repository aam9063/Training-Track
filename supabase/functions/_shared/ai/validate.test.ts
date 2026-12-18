// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { createAiClient } from './client.ts'
import { createLogger } from './logger.ts'
import { bodyOf, jsonResponse, mockFetch } from './test-helpers.ts'
import {
  AnalysisNarrativeSchema,
  PlanDraftSchema,
  StructuredOutputError,
  generateStructured,
  parseStructuredOutput,
  toModelJsonSchema,
} from './validate.ts'

const LIB = '55555555-5555-4555-8555-555555555555'

const validPlan = {
  title: 'Base 10K',
  sport: 'running',
  goal_type: null,
  goal_date: null,
  start_date: '2026-12-14',
  end_date: '2026-12-27',
  summary: 'Dos semanas de base',
  sessions: [
    {
      date: '2026-12-15',
      sport: 'running',
      title: 'Rodaje',
      purpose: 'Aeróbico',
      duration_min: 45,
      intensity: 'easy',
      library_session_id: LIB,
      steps: [
        { kind: 'work', duration_min: 45, distance_m: null, repeat: null, target: { metric: 'hr_max_pct', low: 65, high: 75 }, notes: null },
      ],
      rationale: 'Base aeróbica',
    },
  ],
}

const validNarrative = { summary: 'Buen rodaje.', highlights: ['Ritmo estable'], cautions: [], next_step: null }

describe('parseStructuredOutput', () => {
  it('accepts a valid plan draft, also inside ```json fences', () => {
    expect(parseStructuredOutput(PlanDraftSchema, 'plan_draft', JSON.stringify(validPlan))).toEqual(validPlan)
    expect(parseStructuredOutput(PlanDraftSchema, 'plan_draft', '```json\n' + JSON.stringify(validPlan) + '\n```')).toEqual(validPlan)
  })

  it('reports schema issues with paths', () => {
    const bad = { ...validPlan, sessions: [{ ...validPlan.sessions[0], date: '2027-02-01', library_session_id: 'nope' }] }
    const error = (() => {
      try {
        parseStructuredOutput(PlanDraftSchema, 'plan_draft', JSON.stringify(bad))
      } catch (e) {
        return e
      }
    })()
    expect(error).toBeInstanceOf(StructuredOutputError)
    const issues = (error as StructuredOutputError).issues
    expect(issues).toContain('sessions.0.library_session_id: Invalid UUID')
    expect(issues).toContain('sessions.0.date: session date outside the plan range')
    expect(error).toMatchObject({ schemaName: 'plan_draft', retryable: true, attempts: 1 })
  })

  it('rejects non-JSON and impossible dates', () => {
    expect(() => parseStructuredOutput(AnalysisNarrativeSchema, 'analysis', 'Claro, aquí tienes')).toThrow(StructuredOutputError)
    expect(() => parseStructuredOutput(PlanDraftSchema, 'plan', { ...validPlan, start_date: '2026-02-30' })).toThrow(StructuredOutputError)
  })

  it('validates the analysis envelope', () => {
    expect(parseStructuredOutput(AnalysisNarrativeSchema, 'analysis', validNarrative)).toEqual(validNarrative)
    expect(() => parseStructuredOutput(AnalysisNarrativeSchema, 'analysis', { ...validNarrative, extra: 1 })).toThrow(StructuredOutputError)
  })
})

describe('toModelJsonSchema', () => {
  it('produces a gateway-friendly schema (no $schema, no $ref, under 16 KB)', () => {
    for (const schema of [PlanDraftSchema, AnalysisNarrativeSchema]) {
      const json = toModelJsonSchema(schema)
      const text = JSON.stringify(json)
      expect(json).not.toHaveProperty('$schema')
      expect(text).not.toContain('$ref')
      expect(text.length).toBeLessThan(16 * 1024)
      expect(json).toMatchObject({ type: 'object', additionalProperties: false })
    }
  })
})

describe('generateStructured', () => {
  const completion = (content: string | null, finish = 'stop') =>
    jsonResponse({
      model: 'deepseek-v4-flash',
      choices: [{ message: { content }, finish_reason: finish }],
      usage: { prompt_tokens: 10, completion_tokens: 5 },
    })

  function clientWith(steps: Response[]) {
    const { fetch, calls } = mockFetch(steps)
    const client = createAiClient({
      env: { get: (n) => (n === 'NAN_API_KEY' ? 'sk-test-0123456789' : undefined) },
      fetch,
      sleep: async () => {},
      logger: createLogger({ sink: () => {} }),
    })
    return { client, calls }
  }

  const base = { schema: AnalysisNarrativeSchema, schemaName: 'analysis_narrative', locale: 'es' as const }

  it('sends json_schema without tools and returns validated data', async () => {
    const { client, calls } = clientWith([completion(JSON.stringify(validNarrative))])
    const result = await generateStructured({ ...base, client, messages: [{ role: 'user', content: 'analiza' }] })
    expect(result).toMatchObject({ data: validNarrative, attempts: 1, usage: { promptTokens: 10, completionTokens: 5 } })
    const body = bodyOf(calls[0])
    expect(body.tools).toBeUndefined()
    expect(body.response_format).toMatchObject({ type: 'json_schema', json_schema: { name: 'analysis_narrative', strict: true } })
  })

  it('retries once with the validation issues, then succeeds', async () => {
    const { client, calls } = clientWith([completion('{"summary":""}'), completion(JSON.stringify(validNarrative))])
    const result = await generateStructured({ ...base, client, messages: [{ role: 'user', content: 'analiza' }] })
    expect(result.attempts).toBe(2)
    expect(result.usage.promptTokens).toBe(20)
    const retryMessages = bodyOf(calls[1]).messages as Array<{ role: string; content: string }>
    expect(retryMessages).toHaveLength(3)
    expect(retryMessages[1]).toEqual({ role: 'assistant', content: '{"summary":""}' })
    expect(retryMessages[2]?.role).toBe('user')
    expect(retryMessages[2]?.content).toContain('summary')
  })

  it('fails with a non-retryable StructuredOutputError after the second invalid answer', async () => {
    const { client, calls } = clientWith([completion('nope'), completion('still nope')])
    const error = await generateStructured({ ...base, client, messages: [{ role: 'user', content: 'x' }] }).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(StructuredOutputError)
    expect(error).toMatchObject({ attempts: 2, retryable: false, schemaName: 'analysis_narrative' })
    expect(calls).toHaveLength(2)
  })

  it('surfaces a reasoning-truncated empty answer as AiError truncated', async () => {
    const { client } = clientWith([completion(null, 'length')])
    await expect(generateStructured({ ...base, client, messages: [{ role: 'user', content: 'x' }] })).rejects.toMatchObject({
      name: 'AiError',
      kind: 'truncated',
    })
  })
})
