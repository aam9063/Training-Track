import { Suspense } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LocaleProvider } from '../../../shared/i18n'
import type { CalendarClient } from '../api/calendarClient'
import type { ActivitySummary, PlannedSession } from '../model/matching'
import { CalendarScreen } from './CalendarScreen'

vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'athlete-1' }, profile: { id: 'athlete-1' } }),
}))

function session(overrides: Partial<PlannedSession> = {}): PlannedSession {
  return {
    id: 's1',
    planId: 'p1',
    planTitle: 'Plan 5K',
    planStatus: 'active',
    date: '2026-12-18',
    sport: 'running',
    title: 'Rodaje suave',
    purpose: 'Base aeróbica',
    durationMin: 40,
    intensity: 'easy',
    status: 'planned',
    source: 'ai',
    rationale: null,
    completedActivityId: null,
    intervalsEventId: null,
    ...overrides,
  }
}

const activity: ActivitySummary = {
  id: 'a1',
  sport: 'running',
  name: 'Morning run',
  startedAt: '2026-12-18T07:00:00.000Z',
  localDate: '2026-12-18',
  durationS: 45 * 60,
  distanceM: 8000,
  source: 'intervals_icu',
  aiEligible: true,
}

function fakeClient(options: { fail?: boolean } = {}): CalendarClient & { moved: Array<[string, string]> } {
  const moved: Array<[string, string]> = []
  let sessions: PlannedSession[] = [session()]
  return {
    moved,
    async fetchRange() {
      if (options.fail) throw new Error('network down')
      return { sessions, activities: [activity] }
    },
    async rescheduleSession(_athleteId, sessionId, newDate) {
      moved.push([sessionId, newDate])
      const current = sessions.find((s) => s.id === sessionId)
      if (!current) throw new Error('not found')
      const updated = { ...current, date: newDate }
      sessions = sessions.map((s) => (s.id === sessionId ? updated : s))
      return updated
    },
  }
}

function renderScreen(client: CalendarClient, options: { today?: string; initialView?: 'week' | 'month' } = {}) {
  return render(
    <Suspense fallback={null}>
      <MemoryRouter>
        <LocaleProvider storage={null}>
          <CalendarScreen client={client} athleteId="athlete-1" today={options.today ?? '2026-12-18'} initialView={options.initialView} />
        </LocaleProvider>
      </MemoryRouter>
    </Suspense>,
  )
}

beforeEach(() => {
  window.localStorage.clear()
})

describe('CalendarScreen', () => {
  it('shows the selected day sessions and completed activity', async () => {
    renderScreen(fakeClient())
    expect((await screen.findAllByText('Rodaje suave')).length).toBeGreaterThan(0)
    expect(screen.getAllByText('Morning run').length).toBeGreaterThan(0)
    expect(screen.getAllByRole('link', { name: 'Ver análisis' }).length).toBeGreaterThan(0)
  })

  it('switches to the month view', async () => {
    renderScreen(fakeClient())
    await screen.findAllByText('Rodaje suave')
    fireEvent.click(screen.getByRole('tab', { name: 'Mes' }))
    expect(await screen.findByRole('button', { name: /18/ })).toBeTruthy()
  })

  it('reschedules a session from the day panel date input', async () => {
    const client = fakeClient()
    renderScreen(client)
    await screen.findAllByText('Rodaje suave')
    const input = screen.getAllByLabelText('Mover a')[0]
    if (!input) throw new Error('missing move input')
    fireEvent.change(input, { target: { value: '2026-12-20' } })
    await waitFor(() => expect(client.moved).toEqual([['s1', '2026-12-20']]))
    expect(await screen.findByText('Sesión movida al 2026-12-20')).toBeTruthy()
  })

  it('shows an error state with retry when loading fails', async () => {
    renderScreen(fakeClient({ fail: true }))
    expect(await screen.findByText('No pudimos cargar el calendario')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeTruthy()
  })

  it('shows an empty state when there are no sessions in range', async () => {
    const empty: CalendarClient = {
      async fetchRange() {
        return { sessions: [], activities: [] }
      },
      async rescheduleSession() {
        throw new Error('not expected')
      },
    }
    renderScreen(empty)
    expect(await screen.findByText('Sin sesiones en este periodo')).toBeTruthy()
  })
})
