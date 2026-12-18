import { describe, expect, it } from 'vitest'
import type { AthleteProfileData } from '../api/profileClient'
import { formatPaceSeconds, parsePace, toFormValues, toPatch, toggleSport, validateForm } from './profileForm'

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
    })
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
