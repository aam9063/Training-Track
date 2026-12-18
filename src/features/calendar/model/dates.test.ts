import { describe, expect, it } from 'vitest'
import { addDays, addMonths, monthMatrix, monthRange, startOfMonth, startOfWeek, weekDays, weekRange } from './dates'

describe('calendar dates', () => {
  it('starts weeks on Monday', () => {
    expect(startOfWeek('2026-12-18')).toBe('2026-12-14')
    expect(startOfWeek('2026-12-14')).toBe('2026-12-14')
    expect(startOfWeek('2026-12-20')).toBe('2026-12-14')
  })

  it('adds days across month and year boundaries', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
  })

  it('builds a 6x7 month matrix starting on the Monday of the first week', () => {
    const weeks = monthMatrix('2026-12-18')
    expect(weeks).toHaveLength(6)
    expect(weeks.every((w) => w.length === 7)).toBe(true)
    expect(weeks[0]?.[0]).toBe('2026-11-30')
    expect(weeks[0]?.[6]).toBe('2026-12-06')
    expect(weeks[5]?.[6]).toBe('2027-01-10')
  })

  it('returns the seven days of the week and the visible ranges', () => {
    expect(weekDays('2026-12-18')).toEqual([
      '2026-12-14',
      '2026-12-15',
      '2026-12-16',
      '2026-12-17',
      '2026-12-18',
      '2026-12-19',
      '2026-12-20',
    ])
    expect(weekRange('2026-12-18')).toEqual({ from: '2026-12-14', to: '2026-12-20' })
    expect(monthRange('2026-12-18')).toEqual({ from: '2026-11-30', to: '2027-01-10' })
  })

  it('navigates months from the first day', () => {
    expect(startOfMonth('2026-12-18')).toBe('2026-12-01')
    expect(addMonths('2026-12-18', 1)).toBe('2027-01-01')
    expect(addMonths('2026-01-31', -1)).toBe('2025-12-01')
  })
})
