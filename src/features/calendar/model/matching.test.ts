import { describe, expect, it } from 'vitest'
import { activityMatches, localDateOf, matchSessions, type ActivitySummary, type PlannedSession } from './matching'

function session(overrides: Partial<PlannedSession> = {}): PlannedSession {
  return {
    id: 's1',
    planId: 'p1',
    planTitle: 'Plan 5K',
    planStatus: 'active',
    date: '2026-12-18',
    sport: 'running',
    title: 'Easy run',
    purpose: 'Aerobic base',
    durationMin: 40,
    intensity: 'easy',
    status: 'planned',
    source: 'ai',
    rationale: null,
    completedActivityId: null,
    intervalsEventId: null,
    ...overrides,
  }
}

function activity(overrides: Partial<ActivitySummary> = {}): ActivitySummary {
  return {
    id: 'a1',
    sport: 'running',
    name: 'Morning run',
    startedAt: '2026-12-18T07:00:00.000Z',
    localDate: '2026-12-18',
    durationS: 45 * 60,
    distanceM: 8000,
    source: 'intervals_icu',
    aiEligible: true,
    ...overrides,
  }
}

describe('localDateOf', () => {
  it('uses the local calendar day of the activity start', () => {
    const date = new Date(2026, 11, 18, 23, 30)
    expect(localDateOf(date.toISOString())).toBe('2026-12-18')
  })
})

describe('activityMatches', () => {
  it('matches same day, sport and duration within tolerance', () => {
    expect(activityMatches(session(), activity({ durationS: 44 * 60 }))).toBe(true)
  })
  it('rejects another day, another sport or a duration far off', () => {
    expect(activityMatches(session(), activity({ localDate: '2026-12-19' }))).toBe(false)
    expect(activityMatches(session(), activity({ sport: 'strength' }))).toBe(false)
    expect(activityMatches(session(), activity({ durationS: 90 * 60 }))).toBe(false)
  })
})

describe('matchSessions', () => {
  it('links a completed activity to the planned session of the day', () => {
    const result = matchSessions([session()], [activity()], '2026-12-18')
    expect(result.sessions[0]).toMatchObject({ state: 'done', matchedActivityId: 'a1' })
    expect(result.byDate.get('2026-12-18')).toHaveLength(1)
  })

  it('marks a past session without activity as missed and a future one as planned', () => {
    const result = matchSessions(
      [session({ id: 'past', date: '2026-12-16' }), session({ id: 'future', date: '2026-12-20' })],
      [],
      '2026-12-18',
    )
    expect(result.sessions.find((s) => s.id === 'past')?.state).toBe('missed')
    expect(result.sessions.find((s) => s.id === 'future')?.state).toBe('planned')
  })

  it('prefers the explicit completed_activity_id link', () => {
    const linked = activity({ id: 'linked', localDate: '2026-12-20', sport: 'cycling', durationS: 3000 })
    const result = matchSessions([session({ completedActivityId: 'linked' })], [linked], '2026-12-18')
    expect(result.sessions[0]).toMatchObject({ state: 'done', matchedActivityId: 'linked' })
  })

  it('keeps cancelled sessions cancelled', () => {
    const result = matchSessions([session({ status: 'cancelled' })], [activity()], '2026-12-18')
    expect(result.sessions[0]?.state).toBe('cancelled')
  })
})
