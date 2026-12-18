import { describe, expect, it } from 'vitest'
import type { PlanDraft } from '../ai/validate.ts'
import type { PushReport } from '../intervals/planPush.ts'
import { acceptPlanDraft, PlanValidationError, type PlanWriter, type PlanInsert, type PlannedSessionInsert } from './accept.ts'

const LIB = 'e0000000-0000-4000-8000-000000000101'

function session(date: string, duration = 30) {
  return {
    date,
    sport: 'running' as const,
    title: 'Easy run',
    purpose: 'Aerobic base',
    duration_min: duration,
    intensity: 'easy' as const,
    library_session_id: LIB,
    steps: [{ kind: 'work' as const, duration_min: duration, distance_m: null, repeat: null, target: null, notes: null }],
    rationale: 'base',
  }
}

const validDraft: PlanDraft = {
  title: 'Plan 5K',
  sport: 'running',
  goal_type: null,
  goal_date: null,
  start_date: '2026-01-05',
  end_date: '2026-01-11',
  summary: 'One week',
  sessions: [session('2026-01-05'), session('2026-01-07'), session('2026-01-09')],
}

class FakeWriter implements PlanWriter {
  plans: PlanInsert[] = []
  sessions: PlannedSessionInsert[][] = []
  async knownLibraryIds(ids: readonly string[]): Promise<Set<string>> {
    return new Set(ids.filter((id) => id === LIB))
  }
  async createPlan(row: PlanInsert) {
    this.plans.push(row)
    return { id: 'plan-1' }
  }
  async createSessions(rows: PlannedSessionInsert[]) {
    this.sessions.push(rows)
    return { ids: rows.map((_, i) => `session-${i + 1}`) }
  }
}

describe('acceptPlanDraft', () => {
  it('persists an active plan and its sessions scoped to the athlete', async () => {
    const writer = new FakeWriter()
    const result = await acceptPlanDraft({ writer, locale: 'es' }, { athleteId: 'athlete-1', draft: validDraft, model: 'deepseek-v4-flash' })

    expect(result.planId).toBe('plan-1')
    expect(result.sessionIds).toEqual(['session-1', 'session-2', 'session-3'])
    expect(writer.plans[0]).toMatchObject({ athlete_id: 'athlete-1', status: 'active', weeks: 1, ai_model: 'deepseek-v4-flash' })
    const rows = writer.sessions[0] ?? []
    expect(rows).toHaveLength(3)
    expect(rows.every((r) => r.athlete_id === 'athlete-1' && r.plan_id === 'plan-1' && r.source === 'ai' && r.status === 'planned')).toBe(true)
    expect(rows.map((r) => r.scheduled_date)).toEqual(['2026-01-05', '2026-01-07', '2026-01-09'])
    expect(result.push).toBeNull()
  })

  it('refuses a draft with hard validation errors and writes nothing', async () => {
    const writer = new FakeWriter()
    const bad: PlanDraft = { ...validDraft, sessions: [{ ...session('2026-01-05'), library_session_id: 'e0000000-0000-4000-8000-000000000999' }] }
    await expect(acceptPlanDraft({ writer }, { athleteId: 'athlete-1', draft: bad })).rejects.toBeInstanceOf(PlanValidationError)
    expect(writer.plans).toHaveLength(0)
  })

  it('pushes to intervals when wired and never fails the accept on a push error', async () => {
    const writer = new FakeWriter()
    const okReport: PushReport = { status: 'ok', results: [] }
    const withPush = await acceptPlanDraft({ writer, push: async () => okReport }, { athleteId: 'a', draft: validDraft })
    expect(withPush.push).toEqual(okReport)

    const failed = await acceptPlanDraft({ writer, push: async () => { throw new Error('intervals down') } }, { athleteId: 'a', draft: validDraft })
    expect(failed.push).toEqual({ status: 'failed', error: 'intervals down' })
    expect(failed.planId).toBe('plan-1')
  })
})
