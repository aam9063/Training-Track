import { describe, expect, it } from 'vitest'
import type { PlanDraft, PlanSessionDraft } from '../ai/validate.ts'
import { dayDiff, validatePlanDraft, weekKey } from './validate.ts'

const LIB_A = 'e0000000-0000-4000-8000-000000000101'
const LIB_B = 'e0000000-0000-4000-8000-000000000102'
const KNOWN = new Set([LIB_A, LIB_B])

function session(date: string, duration_min: number, intensity: PlanSessionDraft['intensity'] = 'easy', library = LIB_A): PlanSessionDraft {
  return {
    date,
    sport: 'running',
    title: 'Run',
    purpose: 'Aerobic',
    duration_min,
    intensity,
    library_session_id: library,
    steps: [{ kind: 'work', duration_min, distance_m: null, repeat: null, target: null, notes: null }],
    rationale: 'base',
  }
}

function draft(sessions: PlanSessionDraft[], extra: Partial<PlanDraft> = {}): PlanDraft {
  return {
    title: 'Plan',
    sport: 'running',
    goal_type: null,
    goal_date: null,
    start_date: '2026-01-05',
    end_date: '2026-01-25',
    summary: 'summary',
    sessions,
    ...extra,
  }
}

// Week 1: Mon 2026-01-05 .. Sun 11, week 2: 12 .. 18, week 3: 19 .. 25
const week1 = [session('2026-01-05', 30), session('2026-01-07', 30), session('2026-01-09', 30)]

describe('week helpers', () => {
  it('maps dates to their Monday week key', () => {
    expect(weekKey('2026-01-05')).toBe('2026-01-05')
    expect(weekKey('2026-01-11')).toBe('2026-01-05')
    expect(weekKey('2026-01-12')).toBe('2026-01-12')
  })
  it('measures day distance', () => {
    expect(dayDiff('2026-01-05', '2026-01-06')).toBe(1)
    expect(dayDiff('2026-01-05', '2026-01-05')).toBe(0)
  })
})

describe('validatePlanDraft', () => {
  it('accepts a progressive two-week plan', () => {
    const plan = draft([...week1, session('2026-01-12', 30), session('2026-01-14', 30), session('2026-01-16', 33)])
    const result = validatePlanDraft(plan, KNOWN)
    expect(result.hard).toEqual([])
    expect(result.ok).toBe(true)
  })

  it('rejects a week that grows more than 10%', () => {
    const plan = draft([...week1, session('2026-01-12', 40), session('2026-01-14', 40), session('2026-01-16', 40)])
    const result = validatePlanDraft(plan, KNOWN)
    expect(result.ok).toBe(false)
    expect(result.hard.map((i) => i.code)).toContain('weekly_ramp')
  })

  it('rejects a single session taking more than 40% of the week', () => {
    const plan = draft([session('2026-01-05', 20), session('2026-01-07', 20), session('2026-01-09', 60)])
    const result = validatePlanDraft(plan, KNOWN)
    expect(result.hard.map((i) => i.code)).toContain('long_session_share')
  })

  it('rejects two hard days back to back', () => {
    const plan = draft([
      session('2026-01-05', 30, 'hard'),
      session('2026-01-06', 30, 'hard'),
      session('2026-01-09', 30),
    ])
    const result = validatePlanDraft(plan, KNOWN)
    expect(result.ok).toBe(false)
    expect(result.hard.map((i) => i.code)).toContain('hard_day_adjacent')
  })

  it('rejects a week with no rest day', () => {
    const week = ['05', '06', '07', '08', '09', '10', '11'].map((d) => session(`2026-01-${d}`, 15))
    const result = validatePlanDraft(draft(week), KNOWN)
    expect(result.ok).toBe(false)
    expect(result.hard.map((i) => i.code)).toContain('missing_rest_day')
  })

  it('rejects a plan without a taper when there is a goal date', () => {
    const plan = draft(
      [
        ...week1,
        session('2026-01-12', 33),
        session('2026-01-14', 33),
        session('2026-01-16', 33),
        session('2026-01-19', 32),
        session('2026-01-21', 32),
        session('2026-01-23', 32),
      ],
      { goal_date: '2026-01-25' },
    )
    const result = validatePlanDraft(plan, KNOWN)
    expect(result.ok).toBe(false)
    expect(result.hard.map((i) => i.code)).toContain('taper_missing')
  })

  it('rejects a session citing an unknown library session', () => {
    const plan = draft([session('2026-01-05', 30, 'easy', 'e0000000-0000-4000-8000-000000000999')])
    const result = validatePlanDraft(plan, KNOWN)
    expect(result.ok).toBe(false)
    expect(result.hard.map((i) => i.code)).toContain('missing_library_session')
  })

  it('reports exceeded weekly hours as a soft issue', () => {
    const result = validatePlanDraft(draft(week1), KNOWN, { weeklyHours: 1 })
    expect(result.ok).toBe(true)
    expect(result.soft.map((i) => i.code)).toContain('weekly_hours_exceeded')
  })
})
