import { describe, expect, it } from 'vitest'
import { buildGoalPatch, parseGoalTime } from './goal'

describe('parseGoalTime', () => {
  it('reads h:mm:ss and mm:ss into seconds', () => {
    expect(parseGoalTime('1:34:59')).toBe(5699)
    expect(parseGoalTime('01:34:59')).toBe(5699)
    expect(parseGoalTime('45:30')).toBe(2730)
    expect(parseGoalTime(' 3:05:00 ')).toBe(11100)
  })

  it('returns null for an empty value', () => {
    expect(parseGoalTime('')).toBeNull()
    expect(parseGoalTime('   ')).toBeNull()
  })

  it('rejects malformed, zero and 24 h or longer times', () => {
    for (const bad of ['99:99', '1:5:00', 'abc', '1:00:60', '0:00', '0:00:00', '24:00:00', '1440:00']) {
      expect(parseGoalTime(bad)).toBe('invalid')
    }
  })
})

describe('buildGoalPatch', () => {
  it('saves name, date and time and completes onboarding', () => {
    expect(buildGoalPatch({ name: ' Media de Valencia ', date: '2027-03-21', time: '1:34:59' })).toEqual({
      ok: true,
      patch: { goal_name: 'Media de Valencia', goal_date: '2027-03-21', goal_time_s: 5699, onboarding_completed: true },
    })
  })

  it('stores empty fields as null', () => {
    expect(buildGoalPatch({ name: '', date: '', time: '' })).toEqual({
      ok: true,
      patch: { goal_name: null, goal_date: null, goal_time_s: null, onboarding_completed: true },
    })
  })

  it('refuses an invalid target time', () => {
    expect(buildGoalPatch({ name: 'Maratón', date: '', time: '99:99' })).toEqual({ ok: false, error: 'time' })
  })
})
