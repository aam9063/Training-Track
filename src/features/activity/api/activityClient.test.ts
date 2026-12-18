import { createClient } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'
import { createActivityClient, toActivityDb, type ActivityBuilder, type ActivityDb } from './activityClient'

vi.mock('../../../lib/supabase', () => ({ supabase: {} }))

type Call = [string, string, ...unknown[]]

function fakeDb(tables: Record<string, unknown>, error: string | null = null): ActivityDb & { calls: Call[] } {
  const calls: Call[] = []
  return {
    calls,
    from(table) {
      const result = () => ({ data: tables[table] ?? null, error: error ? { message: error } : null })
      const builder: ActivityBuilder = {
        select: (...args) => (calls.push([table, 'select', ...args]), builder),
        update: (...args) => (calls.push([table, 'update', ...args]), builder),
        eq: (...args) => (calls.push([table, 'eq', ...args]), builder),
        single: () => Promise.resolve(result()),
        maybeSingle: () => Promise.resolve(result()),
        then: (resolve, reject) => Promise.resolve(result()).then(resolve, reject),
      }
      return builder
    },
  }
}

const options = { callAnalysis: async () => ({ status: 200, body: {} }) }

describe('activityClient', () => {
  it('accepts the real supabase-js query builder', () => {
    const db = toActivityDb(createClient('https://example.supabase.co', 'anon-key'))
    expect(() => db.from('activities')).not.toThrow()
  })

  it('reads cadence and RPE with the activity', async () => {
    const db = fakeDb({ activities: { id: 'a1', name: 'Rodaje', sport: 'running', started_at: '2026-12-13T08:12:00Z', cadence: 172, rpe: 7 } })
    expect(await createActivityClient(db, options).fetchActivity('athlete-1', 'a1')).toMatchObject({ cadence: 172, rpe: 7 })
  })

  it('reads the pace/HR streams of the owner and returns null without samples', async () => {
    const db = fakeDb({ activity_streams: { time_s: [0, 1, 2], velocity_mps: [3, 3.1, null], heartrate: [140, 141, 142], distance_m: [0, 3, 6] } })
    const series = await createActivityClient(db, options).fetchStreams?.('athlete-1', 'a1')
    expect(series?.velocityMps).toEqual([3, 3.1, Number.NaN])
    expect(series?.heartrate).toEqual([140, 141, 142])
    expect(db.calls).toContainEqual(['activity_streams', 'select', 'time_s,velocity_mps,heartrate,distance_m'])
    expect(db.calls).toContainEqual(['activity_streams', 'eq', 'athlete_id', 'athlete-1'])
    expect(await createActivityClient(fakeDb({}), options).fetchStreams?.('athlete-1', 'a1')).toBeNull()
  })

  it('updates the RPE scoped by activity and athlete, and surfaces errors', async () => {
    const db = fakeDb({ activities: { id: 'a1' } })
    await createActivityClient(db, options).saveRpe?.('athlete-1', 'a1', 7)
    expect(db.calls).toEqual([
      ['activities', 'update', { rpe: 7 }],
      ['activities', 'eq', 'id', 'a1'],
      ['activities', 'eq', 'athlete_id', 'athlete-1'],
      ['activities', 'select', 'id'],
    ])
    await expect(createActivityClient(fakeDb({}, 'denied'), options).saveRpe?.('athlete-1', 'a1', 7)).rejects.toThrow('denied')
  })
})
