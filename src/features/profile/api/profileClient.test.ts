import { createClient } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'
import { createProfileClient, toProfileDb, type ProfileBuilder, type ProfileDb } from './profileClient'

vi.mock('../../../lib/supabase', () => ({ supabase: {} }))

type Call = [string, string, ...unknown[]]

function fakeDb(tables: Record<string, { data: unknown; count?: number }>): ProfileDb & { calls: Call[] } {
  const calls: Call[] = []
  return {
    calls,
    from(table) {
      const result = () => ({ data: tables[table]?.data ?? [], error: null, count: tables[table]?.count ?? null })
      const builder: ProfileBuilder = {
        select: (...args) => (calls.push([table, 'select', ...args]), builder),
        update: (...args) => (calls.push([table, 'update', ...args]), builder),
        eq: (...args) => (calls.push([table, 'eq', ...args]), builder),
        in: (...args) => (calls.push([table, 'in', ...args]), builder),
        order: () => builder,
        limit: () => builder,
        single: () => Promise.resolve(result()),
        maybeSingle: () => Promise.resolve(result()),
        then: (resolve, reject) => Promise.resolve(result()).then(resolve, reject),
      }
      return builder
    },
  }
}

const noFunctions = { callFunction: async () => ({ status: 200, body: {} }) }

describe('profileClient', () => {
  it('accepts the real supabase-js query builder', () => {
    const db = toProfileDb(createClient('https://example.supabase.co', 'anon-key'))
    expect(() => db.from('athletes')).not.toThrow()
  })

  it('loads threshold HR and the goal with the profile', async () => {
    const db = fakeDb({ athletes: { data: { first_name: 'Ana', threshold_hr: 171, goal_name: 'Media', goal_date: '2027-03-21', goal_time_s: 5699 } } })
    const profile = await createProfileClient(db, noFunctions).loadProfile('athlete-1')
    expect(profile).toMatchObject({ thresholdHr: 171, goalName: 'Media', goalDate: '2027-03-21', goalTimeS: 5699 })
    expect(String(db.calls.find((c) => c[1] === 'select')?.[2])).toContain('threshold_hr,goal_name,goal_date,goal_time_s')
  })

  it('counts Strava display-only activities for an active Strava connection', async () => {
    const db = fakeDb({
      connections: { data: [{ provider: 'strava', status: 'active', last_sync_at: '2026-12-18T10:00:00Z', external_user_id: '1' }] },
      activities: { data: null, count: 412 },
    })
    const [strava] = await createProfileClient(db, noFunctions).loadConnections('athlete-1')
    expect(strava?.activityCount).toBe(412)
    expect(db.calls).toContainEqual(['activities', 'select', 'id', { count: 'exact', head: true }])
    expect(db.calls).toContainEqual(['activities', 'eq', 'source', 'strava_display'])
  })

  it('names recent analyses after their activity', async () => {
    const db = fakeDb({
      analyses: { data: [{ id: 'an1', activity_id: 'a1', created_at: '2026-12-13T10:00:00Z', narrative: JSON.stringify({ summary: 'Deriva alta' }) }] },
      activities: { data: [{ id: 'a1', name: 'Rodaje largo', sport: 'running', started_at: '2026-12-13T08:12:00Z' }] },
    })
    const [analysis] = await createProfileClient(db, noFunctions).loadRecentAnalyses('athlete-1')
    expect(analysis).toMatchObject({ activityName: 'Rodaje largo', sport: 'running', startedAt: '2026-12-13T08:12:00Z', summary: 'Deriva alta' })
    expect(db.calls).toContainEqual(['activities', 'in', 'id', ['a1']])
  })
})
