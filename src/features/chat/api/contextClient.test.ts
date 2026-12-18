import { createClient } from '@supabase/supabase-js'
import { createChatContextClient, toContextDb, type ContextBuilder, type ContextDb } from './contextClient'

type Call = [string, ...unknown[]]

function fakeDb(tables: Record<string, unknown[] | Error>): ContextDb & { calls: Record<string, Call[]> } {
  const calls: Record<string, Call[]> = {}
  return {
    calls,
    from(table) {
      const log: Call[] = (calls[table] = [])
      const builder: ContextBuilder = {
        select: (...args) => (log.push(['select', ...args]), builder),
        eq: (...args) => (log.push(['eq', ...args]), builder),
        gte: (...args) => (log.push(['gte', ...args]), builder),
        order: (...args) => (log.push(['order', ...args]), builder),
        limit: (...args) => (log.push(['limit', ...args]), builder),
        then(resolve, reject) {
          const data = tables[table]
          const result = data instanceof Error ? { data: null, error: { message: data.message } } : { data: data ?? [], error: null }
          return Promise.resolve(result).then(resolve, reject)
        },
      }
      return builder
    },
  }
}

const now = new Date('2026-12-15T10:00:00.000Z')

describe('createChatContextClient', () => {
  it('accepts the real supabase-js query builder', () => {
    expect(() => toContextDb(createClient('https://example.supabase.co', 'anon-key')).from('activities')).not.toThrow()
  })

  it('aggregates the last 7 days of AI-eligible activities, goal, thresholds, wellness and the next session', async () => {
    const db = fakeDb({
      activities: [
        { sport: 'running', distance_m: 18400 },
        { sport: 'running', distance_m: 10000 },
        { sport: 'strength', distance_m: null },
      ],
      athletes: [{ hr_max: 189, threshold_hr: 171, goal_name: null, goal_date: null }],
      plans: [{ title: 'Media de Madrid', goal_date: '2027-03-21' }],
      wellness: [],
      connections: [{ provider: 'intervals_icu', status: 'active', last_sync_at: '2026-12-15T09:57:00.000Z' }],
      planned_sessions: [
        { id: 's1', scheduled_date: '2026-12-15', title: 'Series', purpose: 'umbral', duration_min: 55, steps: [{ distance_m: 1000, repeat: 6 }, { distance_m: 4000 }] },
      ],
    })
    const context = await createChatContextClient(db).load('athlete-1', '2026-12-15', now)
    expect(context).toEqual({
      last7: { distanceKm: 28.4, runs: 2, strength: 1, count: 3 },
      goal: { name: 'Media de Madrid', date: '2027-03-21' },
      thresholdHr: 171,
      hrMax: 189,
      hasWellness: false,
      intervalsConnected: true,
      lastSyncAt: '2026-12-15T09:57:00.000Z',
      nextSession: { id: 's1', date: '2026-12-15', title: 'Series', purpose: 'umbral', durationMin: 55, distanceM: 10000 },
    })
    expect(db.calls.activities).toContainEqual(['eq', 'ai_eligible', true])
    expect(db.calls.activities).toContainEqual(['gte', 'started_at', '2026-12-08T10:00:00.000Z'])
    expect(db.calls.wellness).toContainEqual(['gte', 'date', '2026-12-01'])
    expect(db.calls.planned_sessions).toContainEqual(['gte', 'scheduled_date', '2026-12-15'])
  })

  it('prefers the athlete goal over the active plan and survives a failing table', async () => {
    const db = fakeDb({
      activities: new Error('boom'),
      athletes: [{ hr_max: null, threshold_hr: null, goal_name: 'Maratón de Valencia', goal_date: '2027-12-05' }],
      plans: [{ title: 'Plan', goal_date: '2027-03-21' }],
      wellness: [{ date: '2026-12-14' }],
      connections: [],
      planned_sessions: [],
    })
    const context = await createChatContextClient(db).load('athlete-1', '2026-12-15', now)
    expect(context.goal).toEqual({ name: 'Maratón de Valencia', date: '2027-12-05' })
    expect(context.last7).toEqual({ distanceKm: 0, runs: 0, strength: 0, count: 0 })
    expect(context.hasWellness).toBe(true)
    expect(context.intervalsConnected).toBe(false)
    expect(context.nextSession).toBeNull()
  })
})
