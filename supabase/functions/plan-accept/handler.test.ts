import { describe, expect, it } from 'vitest'
import { PlanValidationError } from '../_shared/planner/accept.ts'
import { handlePlanAccept, type PlanAcceptDeps } from './handler.ts'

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

function req(body: unknown, auth?: string): Request {
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  if (auth) headers.authorization = auth
  return new Request('http://localhost/plan-accept', { method: 'POST', headers, body: JSON.stringify(body) })
}

function deps(overrides: Partial<PlanAcceptDeps> = {}): PlanAcceptDeps {
  return {
    async getUserId(jwt) {
      return jwt === 'good' ? 'athlete-1' : null
    },
    async accept() {
      return { planId: 'plan-1', sessionIds: ['s1'], validation: { soft: [] }, push: null }
    },
    ...overrides,
  }
}

describe('handlePlanAccept', () => {
  it('rejects requests without a verified user', async () => {
    const res = await handlePlanAccept(req({ draft }), deps())
    expect(res.status).toBe(401)
  })

  it('rejects an invalid body', async () => {
    const res = await handlePlanAccept(req({ draft: { title: 'x' } }, 'Bearer good'), deps())
    expect(res.status).toBe(400)
  })

  it('accepts a valid draft', async () => {
    const res = await handlePlanAccept(req({ draft }, 'Bearer good'), deps())
    expect(res.status).toBe(200)
    const body = (await res.json()) as { planId: string }
    expect(body.planId).toBe('plan-1')
  })

  it('returns 422 with validator issues when the plan is rejected', async () => {
    const res = await handlePlanAccept(
      req({ draft }, 'Bearer good'),
      deps({
        async accept() {
          throw new PlanValidationError([{ code: 'weekly_ramp', message: 'too much' }])
        },
      }),
    )
    expect(res.status).toBe(422)
    const body = (await res.json()) as { error: string; issues: Array<{ code: string }> }
    expect(body.error).toBe('invalid_plan')
    expect(body.issues[0]?.code).toBe('weekly_ramp')
  })
})
