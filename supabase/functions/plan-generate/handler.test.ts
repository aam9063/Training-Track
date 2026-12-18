import { describe, expect, it } from 'vitest'
import { QuotaExceededError } from '../_shared/ai/quota.ts'
import { StructuredOutputError } from '../_shared/ai/validate.ts'
import { handlePlanGenerate, type PlanGenerateDeps } from './handler.ts'

const draft = {
  title: 'Plan',
  sport: 'running',
  goal_type: null,
  goal_date: null,
  start_date: '2026-03-02',
  end_date: '2026-03-08',
  summary: 'One week',
  sessions: [
    {
      date: '2026-03-02',
      sport: 'running',
      title: 'Easy run',
      purpose: 'Base',
      duration_min: 30,
      intensity: 'easy',
      library_session_id: 'e0000000-0000-4000-8000-000000000101',
      steps: [{ kind: 'work', duration_min: 30, distance_m: null, repeat: null, target: null, notes: null }],
      rationale: 'base',
    },
  ],
}

const goal = { sport: 'running', startDate: '2026-03-02', weeks: 4 }

function req(body: unknown, init: { method?: string; auth?: string } = {}): Request {
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  if (init.auth) headers.authorization = init.auth
  return new Request('http://localhost/plan-generate', {
    method: init.method ?? 'POST',
    headers,
    body: init.method === 'GET' ? undefined : JSON.stringify(body),
  })
}

function deps(overrides: Partial<PlanGenerateDeps> = {}): PlanGenerateDeps {
  return {
    async getUserId(jwt) {
      return jwt === 'good' ? 'athlete-1' : null
    },
    async generate() {
      return {
        draft: draft as never,
        validation: { ok: true, hard: [], soft: [] },
        quota: { used: 1, limit: 3 },
        library_sessions_used: ['e0000000-0000-4000-8000-000000000101'],
      }
    },
    async validate() {
      return { validation: { ok: true, hard: [], soft: [] } }
    },
    ...overrides,
  }
}

describe('handlePlanGenerate', () => {
  it('rejects requests without a verified user', async () => {
    const res = await handlePlanGenerate(req({ action: 'generate', goal }), deps())
    expect(res.status).toBe(401)
  })

  it('rejects other methods', async () => {
    const res = await handlePlanGenerate(req(null, { method: 'GET', auth: 'Bearer good' }), deps())
    expect(res.status).toBe(405)
  })

  it('rejects an invalid body', async () => {
    const res = await handlePlanGenerate(req({ action: 'generate', goal: { sport: 'running' } }, { auth: 'Bearer good' }), deps())
    expect(res.status).toBe(400)
  })

  it('returns the draft and validation', async () => {
    const res = await handlePlanGenerate(req({ action: 'generate', goal }, { auth: 'Bearer good' }), deps())
    expect(res.status).toBe(200)
    const body = (await res.json()) as { draft: unknown; library_sessions_used: string[] }
    expect(body.draft).toEqual(draft)
    expect(body.library_sessions_used).toHaveLength(1)
  })

  it('maps quota exhaustion to 429', async () => {
    const res = await handlePlanGenerate(
      req({ action: 'generate', goal }, { auth: 'Bearer good' }),
      deps({
        async generate() {
          throw new QuotaExceededError('plan', 3, 3, 'week', '2026-03-09')
        },
      }),
    )
    expect(res.status).toBe(429)
  })

  it('maps invalid model output to 502', async () => {
    const res = await handlePlanGenerate(
      req({ action: 'generate', goal }, { auth: 'Bearer good' }),
      deps({
        async generate() {
          throw new StructuredOutputError('plan_draft', ['bad json'], 'raw', 1)
        },
      }),
    )
    expect(res.status).toBe(502)
  })

  it('validates a draft without generating', async () => {
    const res = await handlePlanGenerate(req({ action: 'validate', draft }, { auth: 'Bearer good' }), deps())
    expect(res.status).toBe(200)
  })
})
