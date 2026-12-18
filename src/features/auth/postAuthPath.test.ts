import { describe, expect, it, vi } from 'vitest'
import { HOME_PATH, WELCOME_PATH, postAuthPath, resolvePostAuthPath } from './postAuthPath'

describe('postAuthPath', () => {
  it('sends athletes who have not finished onboarding to the welcome flow', () => {
    expect(postAuthPath(false)).toBe('/athlete/welcome')
    expect(WELCOME_PATH).toBe('/athlete/welcome')
  })

  it('sends athletes who finished onboarding to the calendar', () => {
    expect(postAuthPath(true)).toBe('/athlete/calendar')
    expect(HOME_PATH).toBe('/athlete/calendar')
  })

  it('treats an unknown flag as not onboarded only right after signup', () => {
    expect(postAuthPath(undefined)).toBe('/athlete/calendar')
    expect(postAuthPath(null)).toBe('/athlete/calendar')
    expect(postAuthPath(undefined, { justSignedUp: true })).toBe('/athlete/welcome')
    expect(postAuthPath(true, { justSignedUp: true })).toBe('/athlete/calendar')
  })
})

function fakeDb(result: { data: unknown; error: { message: string } | null }) {
  const calls: string[] = []
  const builder = {
    select(columns: string) {
      calls.push(`select:${columns}`)
      return builder
    },
    eq(column: string, value: string) {
      calls.push(`eq:${column}=${value}`)
      return builder
    },
    maybeSingle: vi.fn(async () => result),
  }
  return {
    calls,
    db: {
      from(table: string) {
        calls.push(`from:${table}`)
        return builder
      },
    },
  }
}

describe('resolvePostAuthPath', () => {
  it('reads athletes.onboarding_completed for the signed-in user', async () => {
    const { db, calls } = fakeDb({ data: { onboarding_completed: false }, error: null })
    await expect(resolvePostAuthPath(db, 'user-1')).resolves.toBe('/athlete/welcome')
    expect(calls).toEqual(['from:athletes', 'select:onboarding_completed', 'eq:id=user-1'])
  })

  it('goes to the calendar when onboarding is completed', async () => {
    const { db } = fakeDb({ data: { onboarding_completed: true }, error: null })
    await expect(resolvePostAuthPath(db, 'user-1')).resolves.toBe('/athlete/calendar')
  })

  it('falls back to the calendar when the row is missing or the read fails', async () => {
    await expect(resolvePostAuthPath(fakeDb({ data: null, error: null }).db, 'u')).resolves.toBe('/athlete/calendar')
    await expect(resolvePostAuthPath(fakeDb({ data: null, error: { message: 'boom' } }).db, 'u')).resolves.toBe('/athlete/calendar')
    await expect(resolvePostAuthPath(fakeDb({ data: null, error: null }).db, null)).resolves.toBe('/athlete/calendar')
  })
})
