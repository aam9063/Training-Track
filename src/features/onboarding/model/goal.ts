// Goal step of the onboarding: parse the optional target time and build the athletes patch.

const DAY_S = 86400

/**
 * Seconds for `h:mm:ss` or `mm:ss`; `null` when empty; `'invalid'` when malformed, zero or 24 h
 * or longer (`athletes.goal_time_s` must be > 0 and < 86400).
 */
export function parseGoalTime(text: string): number | null | 'invalid' {
  const value = text.trim()
  if (value === '') return null
  const match = /^(\d{1,4}):([0-5]\d)(?::([0-5]\d))?$/.exec(value)
  if (!match) return 'invalid'
  const [, first = '0', second = '0', third] = match
  const seconds = third === undefined ? Number(first) * 60 + Number(second) : Number(first) * 3600 + Number(second) * 60 + Number(third)
  return seconds > 0 && seconds < DAY_S ? seconds : 'invalid'
}

export interface GoalInput {
  name: string
  date: string
  time: string
}

export interface GoalPatch {
  goal_name: string | null
  goal_date: string | null
  goal_time_s: number | null
  onboarding_completed: true
}

export type GoalPatchResult = { ok: true; patch: GoalPatch } | { ok: false; error: 'time' }

export function buildGoalPatch(input: GoalInput): GoalPatchResult {
  const time = parseGoalTime(input.time)
  if (time === 'invalid') return { ok: false, error: 'time' }
  const name = input.name.trim()
  return {
    ok: true,
    patch: {
      goal_name: name === '' ? null : name,
      goal_date: input.date === '' ? null : input.date,
      goal_time_s: time,
      onboarding_completed: true,
    },
  }
}
