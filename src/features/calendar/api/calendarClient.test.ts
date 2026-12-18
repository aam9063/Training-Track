import { describe, expect, it, vi } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { createCalendarClient, toCalendarDb, type CalendarBuilder, type CalendarDb } from './calendarClient'

vi.mock('../../../lib/supabase', () => ({ supabase: {} }))

function fakeDb(tables: Record<string, unknown>): CalendarDb {
  return {
    from(table) {
      const builder: CalendarBuilder = {
        select: () => builder,
        eq: () => builder,
        gte: () => builder,
        lte: () => builder,
        in: () => builder,
        order: () => builder,
        update: () => builder,
        single: () => Promise.resolve({ data: tables[table] ?? null, error: null }),
        then(resolve, reject) {
          return Promise.resolve({ data: tables[table] ?? [], error: null }).then(resolve, reject)
        },
      }
      return builder
    },
  }
}

describe('toCalendarDb', () => {
  it('accepts the real supabase-js query builder (filters are only chained after select/update)', () => {
    const db = toCalendarDb(createClient('https://example.supabase.co', 'anon-key'))
    expect(() => db.from('planned_sessions')).not.toThrow()
    expect(typeof db.from('planned_sessions').select('id').eq).toBe('function')
  })
})

describe('createCalendarClient', () => {
  it('parses structured steps and the plan start and length of each session', async () => {
    const client = createCalendarClient(
      fakeDb({
        planned_sessions: [
          {
            id: 's1',
            plan_id: 'p1',
            scheduled_date: '2026-12-15',
            sport: 'running',
            title: 'Series',
            duration_min: 55,
            status: 'planned',
            steps: [{ kind: 'work', duration_min: null, distance_m: 1000, repeat: 6, target: { metric: 'threshold_pace_pct', low: 98, high: 102 }, notes: null }],
          },
        ],
        plans: [{ id: 'p1', title: 'Media', status: 'active', start_date: '2026-11-09', end_date: '2027-02-14', weeks: null }],
        activities: [],
      }),
    )
    const { sessions } = await client.fetchRange('athlete-1', '2026-11-30', '2027-01-10')
    expect(sessions[0]).toMatchObject({
      planStartDate: '2026-11-09',
      planWeeks: 14,
      steps: [{ kind: 'work', durationMin: null, distanceM: 1000, repeat: 6, target: { metric: 'threshold_pace_pct', low: 98, high: 102 }, notes: null }],
    })
  })

  it('pushes one session with { session_id } and maps the function errors', async () => {
    const calls: Array<[string, Record<string, unknown>]> = []
    const responses = [
      { status: 200, body: { sessionId: 's1', action: 'created', eventId: 'e1' } },
      { status: 404, body: { error: 'not_connected' } },
      { status: 409, body: { error: 'reauth_required' } },
      { status: 502, body: { error: 'push_failed' } },
    ]
    const client = createCalendarClient(fakeDb({}), {
      async callFunction(name, body) {
        calls.push([name, body])
        return responses[calls.length - 1] ?? { status: 500, body: null }
      },
    })
    expect(await client.pushSession?.('s1')).toEqual({ kind: 'ok', action: 'created' })
    expect(await client.pushSession?.('s1')).toEqual({ kind: 'not_connected' })
    expect(await client.pushSession?.('s1')).toEqual({ kind: 'reauth_required' })
    expect(await client.pushSession?.('s1')).toEqual({ kind: 'error', message: 'push_failed' })
    expect(calls[0]).toEqual(['intervals-push-plan', { session_id: 's1' }])
  })

  it('reads the analysis summary from a JSON narrative and the intervals connection status', async () => {
    const client = createCalendarClient(
      fakeDb({
        analyses: [{ narrative: JSON.stringify({ summary: 'Ritmo estable.' }), created_at: '2026-12-13T10:00:00Z' }],
        connections: [{ provider: 'intervals_icu', status: 'active' }],
      }),
    )
    expect(await client.fetchAnalysisSummary?.('athlete-1', 'a1')).toBe('Ritmo estable.')
    expect(await client.fetchIntervalsConnected?.('athlete-1')).toBe(true)
  })
})
