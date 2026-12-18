// Pure profile form model: conversions between the stored athlete row and the form strings,
// validation, and formatting of the run threshold pace (stored in seconds per km, edited as mm:ss).

import type { MessageKey } from '../../../shared/i18n'
import type { AthleteProfileData, ProfilePatch, SportOption } from '../api/profileClient'

export const PROFILE_SPORTS: readonly SportOption[] = ['running', 'cycling', 'strength', 'triathlon']

export const SPORT_LABEL: Record<SportOption, MessageKey> = {
  running: 'profile.sportRunning',
  cycling: 'profile.sportCycling',
  strength: 'profile.sportStrength',
  triathlon: 'profile.sportTriathlon',
}

const SPORT_LABELS = new Map<string, MessageKey>(Object.entries(SPORT_LABEL))

/** Label key of any stored sport string, or null for sports without a profile label. */
export function sportLabelKey(sport: string | null): MessageKey | null {
  return sport ? (SPORT_LABELS.get(sport) ?? null) : null
}
export const SEX_OPTIONS = ['female', 'male', 'other'] as const

export interface ProfileFormValues {
  firstName: string
  lastName: string
  birthDate: string
  sex: string
  weightKg: string
  heightCm: string
  hrMax: string
  restingHr: string
  ftpW: string
  thresholdPace: string
  units: 'metric' | 'imperial'
  locale: 'es' | 'en'
  sports: SportOption[]
  primarySport: string
  thresholdHr: string
}

export type ProfileFormErrors = Partial<Record<keyof ProfileFormValues, string>>

export function formatPaceSeconds(seconds: number | null): string {
  if (seconds === null || seconds <= 0) return ''
  const total = Math.round(seconds)
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

export function parsePace(text: string): number | null {
  const trimmed = text.trim()
  if (trimmed === '') return null
  const match = trimmed.match(/^(\d{1,2}):([0-5]\d)$/)
  if (!match) return null
  const minutes = Number(match[1])
  const seconds = Number(match[2])
  return minutes * 60 + seconds
}

function numberOrNull(text: string): number | null {
  const trimmed = text.trim().replace(',', '.')
  if (trimmed === '') return null
  const value = Number(trimmed)
  return Number.isFinite(value) ? value : null
}

export function toFormValues(data: AthleteProfileData): ProfileFormValues {
  return {
    firstName: data.firstName,
    lastName: data.lastName,
    birthDate: data.birthDate ?? '',
    sex: data.sex ?? '',
    weightKg: data.weightKg === null ? '' : String(data.weightKg),
    heightCm: data.heightCm === null ? '' : String(data.heightCm),
    hrMax: data.hrMax === null ? '' : String(data.hrMax),
    restingHr: data.restingHr === null ? '' : String(data.restingHr),
    ftpW: data.ftpW === null ? '' : String(data.ftpW),
    thresholdPace: formatPaceSeconds(data.runThresholdPaceSPerKm),
    units: data.units,
    locale: data.locale,
    sports: data.sports,
    primarySport: data.primarySport ?? '',
    thresholdHr: data.thresholdHr === null ? '' : String(data.thresholdHr),
  }
}

export function validateForm(form: ProfileFormValues): ProfileFormErrors {
  const errors: ProfileFormErrors = {}
  const weight = numberOrNull(form.weightKg)
  if (form.weightKg.trim() !== '' && (weight === null || weight <= 0 || weight >= 400)) errors.weightKg = 'range'
  const height = numberOrNull(form.heightCm)
  if (form.heightCm.trim() !== '' && (height === null || height <= 0 || height >= 300)) errors.heightCm = 'range'
  const hrMax = numberOrNull(form.hrMax)
  if (form.hrMax.trim() !== '' && (hrMax === null || hrMax < 100 || hrMax > 250)) errors.hrMax = 'range'
  const thresholdHr = numberOrNull(form.thresholdHr)
  if (form.thresholdHr.trim() !== '' && (thresholdHr === null || !Number.isInteger(thresholdHr) || thresholdHr < 100 || thresholdHr > 220)) {
    errors.thresholdHr = 'range'
  }
  const restingHr = numberOrNull(form.restingHr)
  if (form.restingHr.trim() !== '' && (restingHr === null || restingHr < 20 || restingHr > 120)) errors.restingHr = 'range'
  const ftp = numberOrNull(form.ftpW)
  if (form.ftpW.trim() !== '' && (ftp === null || ftp < 30 || ftp > 2000)) errors.ftpW = 'range'
  if (form.thresholdPace.trim() !== '') {
    const pace = parsePace(form.thresholdPace)
    if (pace === null || pace < 120 || pace > 1200) errors.thresholdPace = 'pace'
  }
  if (form.primarySport && !form.sports.includes(form.primarySport as SportOption)) errors.primarySport = 'not_in_sports'
  return errors
}

export function toPatch(form: ProfileFormValues): ProfilePatch {
  return {
    first_name: form.firstName.trim(),
    last_name: form.lastName.trim(),
    birth_date: form.birthDate.trim() ? form.birthDate.trim() : null,
    sex: form.sex ? form.sex : null,
    weight_kg: numberOrNull(form.weightKg),
    height_cm: numberOrNull(form.heightCm),
    hr_max: numberOrNull(form.hrMax),
    resting_hr: numberOrNull(form.restingHr),
    ftp_w: numberOrNull(form.ftpW),
    run_threshold_pace_s_per_km: parsePace(form.thresholdPace),
    units: form.units,
    locale: form.locale,
    sports: form.sports,
    primary_sport: form.primarySport ? (form.primarySport as SportOption) : null,
    threshold_hr: numberOrNull(form.thresholdHr),
  }
}

// ─── Goal ───────────────────────────────────────────────────────────────────

export interface GoalFormValues {
  name: string
  date: string
  time: string
}

export type GoalFormErrors = Partial<Record<keyof GoalFormValues, 'required' | 'time'>>

/** `1:34:59`, `34:59` or `5:12:00` to seconds; null when empty or malformed. */
export function parseGoalTime(text: string): number | null {
  const trimmed = text.trim()
  if (trimmed === '') return null
  const match = trimmed.match(/^(?:(\d{1,2}):)?([0-5]?\d):([0-5]\d)$/)
  if (!match) return null
  const seconds = Number(match[1] ?? 0) * 3600 + Number(match[2]) * 60 + Number(match[3])
  return seconds > 0 && seconds < 86_400 ? seconds : null
}

/** Seconds to `h:mm:ss` (or `mm:ss` under an hour). */
export function formatGoalTime(seconds: number | null): string {
  if (seconds === null || seconds <= 0) return ''
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = seconds % 60
  const ss = String(s).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`
}

export function toGoalValues(data: Pick<AthleteProfileData, 'goalName' | 'goalDate' | 'goalTimeS'>): GoalFormValues {
  return { name: data.goalName ?? '', date: data.goalDate ?? '', time: formatGoalTime(data.goalTimeS) }
}

export function validateGoal(goal: GoalFormValues): GoalFormErrors {
  const errors: GoalFormErrors = {}
  if (goal.name.trim() === '' && (goal.date.trim() !== '' || goal.time.trim() !== '')) errors.name = 'required'
  if (goal.time.trim() !== '' && parseGoalTime(goal.time) === null) errors.time = 'time'
  return errors
}

/** Empty name clears the whole goal. */
export function toGoalPatch(goal: GoalFormValues): ProfilePatch {
  const name = goal.name.trim().slice(0, 120)
  if (!name) return { goal_name: null, goal_date: null, goal_time_s: null }
  return { goal_name: name, goal_date: goal.date.trim() || null, goal_time_s: parseGoalTime(goal.time) }
}

export function toggleSport(sports: readonly SportOption[], sport: SportOption): SportOption[] {
  return sports.includes(sport) ? sports.filter((s) => s !== sport) : [...sports, sport]
}
