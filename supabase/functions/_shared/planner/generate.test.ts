import { describe, expect, it } from 'vitest'
import type { AiClient, ChatCompletionResult, ChatRequest } from '../ai/client.ts'
import type { LibrarySearchFn } from '../ai/tools.ts'
import type { PlanDraft, PlanSessionDraft } from '../ai/validate.ts'
import { generatePlanDraft } from './generate.ts'

const LIB = 'e0000000-0000-4000-8000-000000000101'

function session(date: string, duration: number): PlanSessionDraft {
  return {
    date,
    sport: 'running',
    title: 'Easy run',
    purpose: 'Aerobic base',
    duration_min: duration,
    intensity: 'easy',
    library_session_id: LIB,
    steps: [{ kind: 'work', duration_min: duration, distance_m: null, repeat: null, target: null, notes: null }],
    rationale: 'base',
  }
}

function planJson(sessions: ReturnType<typeof session>[]): PlanDraft {
  return {
    title: 'Plan 5K',
    sport: 'running',
    goal_type: null,
    goal_date: null,
    start_date: '2026-01-05',
    end_date: '2026-01-25',
    summary: 'Progressive plan',
    sessions,
  }
}

const goodDraft = planJson([
  session('2026-01-05', 30),
  session('2026-01-07', 30),
  session('2026-01-09', 30),
  session('2026-01-12', 30),
  session('2026-01-14', 30),
  session('2026-01-16', 33),
])

const rampDraft = planJson([
  session('2026-01-05', 30),
  session('2026-01-07', 30),
  session('2026-01-09', 30),
  session('2026-01-12', 40),
  session('2026-01-14', 40),
  session('2026-01-16', 40),
])

function fakeClient(responses: string[]): { client: AiClient; requests: ChatRequest[] } {
  const requests: ChatRequest[] = []
  let index = 0
  const client = {
    async chatCompletion(req: ChatRequest): Promise<ChatCompletionResult> {
      requests.push(req)
      const content = responses[Math.min(index, responses.length - 1)] ?? ''
      index++
      return {
        id: 'c1',
        model: 'deepseek-v4-flash',
        content,
        reasoningContent: null,
        toolCalls: [],
        finishReason: 'stop',
        usage: { promptTokens: 100, completionTokens: 200, reasoningTokens: 0 },
        truncatedInReasoning: false,
      }
    },
  } as unknown as AiClient
  return { client, requests }
}

const searchLibrary: LibrarySearchFn = async () => [
  {
    id: LIB,
    slug: 'running-easy-40',
    sport: 'running',
    phase: 'base',
    purpose: 'Aerobic base',
    name: 'Easy run 40',
    summary: 'Easy aerobic run',
    duration_min: 40,
    intensity: 'easy',
    equipment: ['running-shoes'],
    steps: [],
  },
]

const input = {
  athlete: null,
  locale: 'es' as const,
  goal: { sport: 'running', startDate: '2026-01-05', weeks: 3 },
  today: '2026-01-01',
}

describe('generatePlanDraft', () => {
  it('returns a validated draft in one attempt', async () => {
    const { client, requests } = fakeClient([JSON.stringify(goodDraft)])
    const result = await generatePlanDraft({ client, searchLibrary }, input)
    expect(result.validation.ok).toBe(true)
    expect(result.attempts).toBe(1)
    expect(result.candidates).toHaveLength(1)
    expect(requests).toHaveLength(1)
    expect(requests[0]?.responseFormat?.type).toBe('json_schema')
  })

  it('feeds validator hard failures back to the model once and accepts the corrected draft', async () => {
    const { client, requests } = fakeClient([JSON.stringify(rampDraft), JSON.stringify(goodDraft)])
    const result = await generatePlanDraft({ client, searchLibrary }, input)
    expect(result.validation.ok).toBe(true)
    expect(requests).toHaveLength(2)
    const secondUser = requests[1]?.messages.filter((m) => m.role === 'user').at(-1)
    expect(secondUser?.content).toContain('weekly_ramp')
  })

  it('returns the still-invalid draft after the second round', async () => {
    const { client, requests } = fakeClient([JSON.stringify(rampDraft), JSON.stringify(rampDraft)])
    const result = await generatePlanDraft({ client, searchLibrary }, input)
    expect(result.validation.ok).toBe(false)
    expect(result.validation.hard.map((i) => i.code)).toContain('weekly_ramp')
    expect(requests).toHaveLength(2)
  })
})
