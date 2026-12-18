import { renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import type { CalendarClient } from '../api/calendarClient'
import type { PlannedSession } from './matching'
import { useCalendar } from './useCalendar'

const session: PlannedSession = {
  id: 's1',
  planId: null,
  planTitle: null,
  planStatus: null,
  date: '2026-12-18',
  sport: 'running',
  title: 'Rodaje suave',
  purpose: 'Base',
  durationMin: 40,
  intensity: 'easy',
  status: 'planned',
  source: 'ai',
  rationale: null,
  completedActivityId: null,
  intervalsEventId: null,
}

const CACHE_KEY = 'tt.calendar.cache.athlete-1'

beforeEach(() => window.localStorage.clear())

describe('useCalendar offline cache', () => {
  it('stores the last loaded range and serves it when the fetch fails', async () => {
    const ok: CalendarClient = {
      async fetchRange() {
        return { sessions: [session], activities: [] }
      },
      async rescheduleSession() {
        throw new Error('not expected')
      },
    }
    const first = renderHook(() => useCalendar({ client: ok, athleteId: 'athlete-1', today: '2026-12-18' }))
    await waitFor(() => expect(first.result.current.state.status).toBe('ready'))
    expect(window.localStorage.getItem(CACHE_KEY)).toContain('Rodaje suave')
    first.unmount()

    const offline: CalendarClient = {
      async fetchRange() {
        throw new Error('network down')
      },
      async rescheduleSession() {
        throw new Error('not expected')
      },
    }
    const second = renderHook(() => useCalendar({ client: offline, athleteId: 'athlete-1', today: '2026-12-18' }))
    await waitFor(() => expect(second.result.current.state.status).toBe('ready'))
    expect(second.result.current.state.sessions.map((s) => s.title)).toEqual(['Rodaje suave'])
  })

  it('reports an error when there is no cache for the range', async () => {
    const offline: CalendarClient = {
      async fetchRange() {
        throw new Error('network down')
      },
      async rescheduleSession() {
        throw new Error('not expected')
      },
    }
    const { result } = renderHook(() => useCalendar({ client: offline, athleteId: 'athlete-1', today: '2026-12-18' }))
    await waitFor(() => expect(result.current.state.status).toBe('error'))
  })
})
