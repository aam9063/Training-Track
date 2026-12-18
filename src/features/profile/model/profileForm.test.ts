import { describe, expect, it } from 'vitest'
import type { AthleteProfileData } from '../api/profileClient'
import {
  formatGoalTime,
  formatPaceSeconds,
  parseGoalTime,
  parsePace,
  toFormValues,
  toGoalPatch,
  toGoalValues,
  toPatch,
  toggleSport,
  validateForm,
  validateGoal,
} from './profileForm'

const profile: AthleteProfileData = {
  firstName: 'Ana',
  lastName: 'Ruiz',
  birthDate: '1992-04-10',
  sex: 'female',
  weightKg: 58.5,
  heightCm: 168,
  sports: ['running', 'cycling'],
  primarySport: 'running',
  hrMax: 188,
  restingHr: 48,
  ftpW: 210,
  runThresholdPaceSPerKm: 270,
  units: 'metric',
  locale: 'es',
  timezone: 'Europe/Madrid',
  thresholdHr: 171,
  goalName: 'Media maratón de Madrid',
  goalDate: '2027-03-21',
  goalTimeS: 5699,
}

describe('pace helpers', () => {
  it('parses mm:ss and rejects bad formats', () => {
    expect(parsePace('4:30')).toBe(270)
    expect(parsePace(' 5:05 ')).toBe(305)
    expect(parsePace('')).toBeNull()
    expect(parsePace('4.30')).toBeNull()
    expect(parsePace('4:75')).toBeNull()
  })
  it('formats seconds per km back to mm:ss', () => {
    expect(formatPaceSeconds(270)).toBe('4:30')
    expect(formatPaceSeconds(305)).toBe('5:05')
    expect(formatPaceSeconds(null)).toBe('')
  })
})

describe('form model', () => {
  it('round-trips a profile through the form and back to a patch', () => {
    const form = toFormValues(profile)
    expect(form.thresholdPace).toBe('4:30')
    expect(form.weightKg).toBe('58.5')
    expect(validateForm(form)).toEqual({})
    const patch = toPatch(form)
    expect(patch).toMatchObject({
      first_name: 'Ana',
      last_name: 'Ruiz',
      weight_kg: 58.5,
      hr_max: 188,
      resting_hr: 48,
      ftp_w: 210,
      run_threshold_pace_s_per_km: 270,
      sports: ['running', 'cycling'],
      primary_sport: 'running',
      locale: 'es',
      units: 'metric',
      threshold_hr: 171,
    })
  })

  it('accepts an empty threshold HR as null and rejects values outside 100-220', () => {
    expect(toPatch({ ...toFormValues(profile), thresholdHr: '' }).threshold_hr).toBeNull()
    expect(validateForm({ ...toFormValues(profile), thresholdHr: '99' }).thresholdHr).toBe('range')
    expect(validateForm({ ...toFormValues(profile), thresholdHr: '221' }).thresholdHr).toBe('range')
    expect(validateForm({ ...toFormValues(profile), thresholdHr: '171.5' }).thresholdHr).toBe('range')
    expect(validateForm({ ...toFormValues(profile), thresholdHr: '220' }).thresholdHr).toBeUndefined()
  })

  it('flags values out of range and a bad pace', () => {
    const form = { ...toFormValues(profile), hrMax: '90', weightKg: '999', thresholdPace: '4:30x' }
    const errors = validateForm(form)
    expect(errors.hrMax).toBe('range')
    expect(errors.weightKg).toBe('range')
    expect(errors.thresholdPace).toBe('pace')
  })

  it('requires the primary sport to be one of the selected sports', () => {
    const form = { ...toFormValues(profile), sports: ['cycling' as const], primarySport: 'running' }
    expect(validateForm(form).primarySport).toBe('not_in_sports')
  })

  it('toggles a sport in and out', () => {
    expect(toggleSport(['running'], 'cycling')).toEqual(['running', 'cycling'])
    expect(toggleSport(['running', 'cycling'], 'running')).toEqual(['cycling'])
  })
})

describe('goal model', () => {
  it('parses and formats goal times', () => {
    expect(parseGoalTime('1:34:59')).toBe(5699)
    expect(parseGoalTime('34:59')).toBe(2099)
    expect(parseGoalTime('')).toBeNull()
    expect(parseGoalTime('1:34')).toBe(94)
    expect(parseGoalTime('1:75:00')).toBeNull()
    expect(parseGoalTime('24:00:00')).toBeNull()
    expect(formatGoalTime(5699)).toBe('1:34:59')
    expect(formatGoalTime(2099)).toBe('34:59')
    expect(formatGoalTime(null)).toBe('')
  })

  it('round-trips the goal and clears it when the name is empty', () => {
    const values = toGoalValues(profile)
    expect(values).toEqual({ name: 'Media maratón de Madrid', date: '2027-03-21', time: '1:34:59' })
    expect(toGoalPatch(values)).toEqual({ goal_name: 'Media maratón de Madrid', goal_date: '2027-03-21', goal_time_s: 5699 })
    expect(toGoalPatch({ name: ' ', date: '', time: '' })).toEqual({ goal_name: null, goal_date: null, goal_time_s: null })
  })

  it('requires a name when a date or time is given and a valid time format', () => {
    expect(validateGoal({ name: '', date: '2027-03-21', time: '' })).toEqual({ name: 'required' })
    expect(validateGoal({ name: 'Media', date: '', time: '1h35' })).toEqual({ time: 'time' })
    expect(validateGoal({ name: '', date: '', time: '' })).toEqual({})
  })
})
