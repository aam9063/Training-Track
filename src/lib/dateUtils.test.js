import { describe, expect, it } from 'vitest'
import { inferTrainingType, toLocalDateStr } from './dateUtils'

describe('toLocalDateStr', () => {
  it('formats a local date as YYYY-MM-DD with zero padding', () => {
    expect(toLocalDateStr(new Date(2024, 0, 5))).toBe('2024-01-05')
  })

  it('keeps the local calendar day near midnight instead of shifting to UTC', () => {
    expect(toLocalDateStr(new Date(2024, 11, 31, 23, 59, 59))).toBe('2024-12-31')
    expect(toLocalDateStr(new Date(2024, 2, 1, 0, 0, 1))).toBe('2024-03-01')
  })
})

describe('inferTrainingType', () => {
  it('returns gym and rest types unchanged', () => {
    expect(inferTrainingType({ type: 'gym', title: 'Rodillo' })).toBe('gym')
    expect(inferTrainingType({ type: 'rest' })).toBe('rest')
  })

  it('detects bike sessions logged as running or cross training', () => {
    expect(inferTrainingType({ type: 'running', title: 'Rodillo 1h Z2' })).toBe('bike')
    expect(inferTrainingType({ type: 'cross_training', description: 'Ciclismo suave' })).toBe('bike')
    expect(inferTrainingType({ type: 'cross_training', title: 'Natación' })).toBe('cross_training')
  })

  it('maps strength content in a running session to cross training', () => {
    expect(inferTrainingType({ training_type: 'running', title: 'Fuerza tren inferior' })).toBe('cross_training')
  })

  it('keeps ambiguous bike + strength sessions as their declared type', () => {
    expect(inferTrainingType({ type: 'running', title: 'Bici + gym' })).toBe('running')
  })

  it('defaults to running when no type is given', () => {
    expect(inferTrainingType({ title: 'Rodaje 10 km' })).toBe('running')
  })
})
