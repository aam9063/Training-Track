// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { cacheCutoff, isExpired, purgeExpired, STRAVA_CACHE_MAX_AGE_DAYS } from './retention.ts'
import { newStravaDb } from './testing.ts'

const NOW = new Date('2024-11-25T12:00:00Z')
const ANA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const BEA = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'

describe('7-day cache rule', () => {
  it('caps the cache at seven days', () => {
    expect(STRAVA_CACHE_MAX_AGE_DAYS).toBe(7)
    expect(cacheCutoff(NOW).toISOString()).toBe('2024-11-18T12:00:00.000Z')
  })

  it('serves rows fetched up to exactly seven days ago and refuses anything older', () => {
    expect(isExpired('2024-11-25T11:00:00Z', NOW)).toBe(false)
    expect(isExpired('2024-11-18T12:00:00.000Z', NOW)).toBe(false)
    expect(isExpired('2024-11-18T11:59:59.999Z', NOW)).toBe(true)
  })

  it('treats a missing or unreadable fetched_at as expired', () => {
    expect(isExpired(null, NOW)).toBe(true)
    expect(isExpired(undefined, NOW)).toBe(true)
    expect(isExpired('yesterday', NOW)).toBe(true)
  })
})

describe('purgeExpired', () => {
  it('calls the database purge for one athlete and returns the counts', async () => {
    const db = newStravaDb(() => NOW)
    db.seed('activities', [
      { id: 'a-old', athlete_id: ANA, provider: 'strava', fetched_at: '2024-11-17T12:00:00Z' },
      { id: 'a-new', athlete_id: ANA, provider: 'strava', fetched_at: '2024-11-24T12:00:00Z' },
      { id: 'a-int', athlete_id: ANA, provider: 'intervals_icu', fetched_at: null },
      { id: 'b-old', athlete_id: BEA, provider: 'strava', fetched_at: '2024-11-01T12:00:00Z' },
    ])
    db.seed('activity_streams', [
      { activity_id: 'a-old', athlete_id: ANA, fetched_at: '2024-11-17T12:00:00Z' },
      { activity_id: 'a-new', athlete_id: ANA, fetched_at: '2024-11-24T12:00:00Z' },
      { activity_id: 'a-int', athlete_id: ANA, fetched_at: null },
    ])

    expect(await purgeExpired(db, ANA)).toEqual({ activities: 1, streams: 1 })
    expect(db.rpcCalls).toEqual([{ fn: 'purge_expired_strava_cache', args: { p_athlete_id: ANA } }])
    expect(db.rows('activities').map((r) => r.id)).toEqual(['a-new', 'a-int', 'b-old'])
    expect(db.rows('activity_streams').map((r) => r.activity_id)).toEqual(['a-new', 'a-int'])

    expect(await purgeExpired(db)).toEqual({ activities: 1, streams: 0 })
    expect(db.rpcCalls[1]).toEqual({ fn: 'purge_expired_strava_cache', args: { p_athlete_id: null } })
  })

  it('throws when the database rejects the purge', async () => {
    const db = newStravaDb(() => NOW)
    db.rpc = () => Promise.resolve({ data: null, error: { message: 'permission denied', code: '42501' } })
    await expect(purgeExpired(db, ANA)).rejects.toThrow('purge expired strava cache: permission denied')
  })
})
