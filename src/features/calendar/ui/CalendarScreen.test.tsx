import { Suspense } from 'react'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LocaleProvider } from '../../../shared/i18n'
import type { CalendarClient, PushOutcome } from '../api/calendarClient'
import type { ActivitySummary, PlannedSession, SessionStep } from '../model/matching'
import { CalendarScreen } from './CalendarScreen'

vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'athlete-1' }, profile: { id: 'athlete-1' } }),
}))

const step = (overrides: Partial<SessionStep>): SessionStep => ({
  kind: 'work',
  durationMin: null,
  distanceM: null,
  repeat: null,
  target: null,
  notes: null,
  ...overrides,
})

function session(overrides: Partial<PlannedSession> = {}): PlannedSession {
  return {
    id: 's1',
    planId: 'p1',
    planTitle: 'Media de Madrid',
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
    steps: [],
    planStartDate: '2026-11-09',
    planWeeks: 14,
    ...overrides,
  }
}

const sessions: PlannedSession[] = [
  session({ id: 'long', date: '2026-12-13', title: 'Rodaje largo', durationMin: 100, steps: [step({ distanceM: 18000 })] }),
  session({ id: 'strength', date: '2026-12-09', sport: 'strength', title: 'Fuerza', durationMin: 35 }),
  session({
    id: 'series',
    date: '2026-12-18',
    title: 'Series 6×1 km',
    durationMin: 55,
    intensity: 'hard',
    steps: [
      step({ kind: 'warmup', durationMin: 15, notes: 'suave' }),
      step({ kind: 'work', distanceM: 1000, repeat: 6, target: { metric: 'threshold_pace_pct', low: 100, high: 100 } }),
      step({ kind: 'recovery', durationMin: 1.5, notes: 'trote' }),
      step({ kind: 'cooldown', durationMin: 10 }),
    ],
  }),
]

const longRun: ActivitySummary = {
  id: 'a1',
  sport: 'running',
  name: 'Rodaje largo',
  startedAt: '2026-12-13T08:12:00.000Z',
  localDate: '2026-12-13',
  durationS: 5904,
  distanceM: 18400,
  source: 'intervals_icu',
  aiEligible: true,
}

type FakeClient = CalendarClient & { moved: Array<[string, string]>; pushed: string[] }

function fakeClient(options: { fail?: boolean; empty?: boolean; connected?: boolean; push?: PushOutcome } = {}): FakeClient {
  const moved: Array<[string, string]> = []
  const pushed: string[] = []
  let current: PlannedSession[] = options.empty ? [] : sessions
  return {
    moved,
    pushed,
    async fetchRange() {
      if (options.fail) throw new Error('network down')
      return { sessions: current, activities: options.empty ? [] : [longRun] }
    },
    async rescheduleSession(_athleteId, sessionId, newDate) {
      moved.push([sessionId, newDate])
      const found = current.find((s) => s.id === sessionId)
      if (!found) throw new Error('not found')
      const updated = { ...found, date: newDate }
      current = current.map((s) => (s.id === sessionId ? updated : s))
      return updated
    },
    async fetchAnalysisSummary(_athleteId, activityId) {
      return activityId === 'a1' ? 'Ritmo estable, pero la FC subió un 7 % en los últimos 5 km.' : null
    },
    async fetchIntervalsConnected() {
      return options.connected ?? true
    },
    async pushSession(sessionId) {
      pushed.push(sessionId)
      return options.push ?? { kind: 'ok', action: 'created' }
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

const board = () => screen.getByRole('region', { name: 'Calendario' })
const mobileDetail = () => screen.getByRole('region', { name: 'Detalle del viernes 18' })

beforeEach(() => {
  window.localStorage.clear()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('CalendarScreen desktop month', () => {
  it('shows the month title, km of the month and done, planned and missed pills', async () => {
    renderScreen(fakeClient())
    expect(await screen.findByRole('heading', { name: 'Diciembre 2026' })).toBeInTheDocument()
    expect(screen.getByText('18 km')).toBeInTheDocument()
    expect(screen.getByText('de 24 planificados')).toBeInTheDocument()
    const legend = screen.getByRole('list', { name: 'Leyenda' })
    expect(legend).toHaveTextContent('Hecho')
    expect(legend).toHaveTextContent('Planificado')
    expect(legend).toHaveTextContent('No hecho')

    const pills = within(board())
    expect(pills.getByRole('button', { name: 'Rodaje largo · 18,4 km · hecha' })).toHaveAttribute('data-state', 'done')
    expect(pills.getByRole('button', { name: 'Fuerza · 35 min · no hecha' })).toHaveAttribute('data-state', 'missed')
    expect(pills.getByRole('button', { name: 'Series 6×1 km · 6×1 km · planificada' })).toHaveAttribute('data-state', 'planned')
    expect(pills.getByRole('button', { name: '18 vie' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('opens the day card with planned vs done, the analysis readout and the link to the full analysis', async () => {
    renderScreen(fakeClient())
    await screen.findByRole('heading', { name: 'Diciembre 2026' })
    fireEvent.click(within(board()).getByRole('button', { name: '13 dom' }))
    const day = screen.getByRole('region', { name: 'Detalle del 13 de diciembre' })
    expect(day).toHaveTextContent('13 de diciembre · hecha')
    expect(within(day).getByRole('heading', { name: 'Rodaje largo' })).toBeInTheDocument()
    expect(day).toHaveTextContent('Planificado18 km')
    expect(day).toHaveTextContent('Hecho18,4 km')
    expect(await within(day).findByText('Ritmo estable, pero la FC subió un 7 % en los últimos 5 km.')).toBeInTheDocument()
    expect(within(day).getByRole('link', { name: 'Ver análisis completo' })).toHaveAttribute('href', '/athlete/activity/a1')
    expect(day).toHaveTextContent('Arrastra una sesión a otro día para moverla.')
  })

  it('moves to the next month with the square buttons', async () => {
    renderScreen(fakeClient())
    await screen.findByRole('heading', { name: 'Diciembre 2026' })
    fireEvent.click(screen.getByRole('button', { name: 'Mes siguiente' }))
    expect(await screen.findByRole('heading', { name: 'Enero 2027' })).toBeInTheDocument()
  })
})

describe('CalendarScreen mobile', () => {
  it('shows the month name, plan week, week km, the week strip and the day steps', async () => {
    renderScreen(fakeClient())
    expect(await screen.findByRole('heading', { level: 1, name: 'Diciembre' })).toBeInTheDocument()
    expect(screen.getByText('Semana 6 de 14 · 0 de 6 km hechos')).toBeInTheDocument()
    const strip = screen.getByRole('navigation', { name: 'Días de la semana' })
    expect(within(strip).getAllByRole('button')).toHaveLength(7)
    expect(within(strip).getByRole('button', { name: '18 vie · 1 sesiones' })).toHaveAttribute('aria-pressed', 'true')

    const detail = mobileDetail()
    expect(detail).toHaveTextContent('viernes 18 · hoy · planificada')
    const rows = within(detail)
      .getAllByRole('listitem')
      .map((row) => row.textContent)
    expect(rows).toEqual(['Calentamiento15 min · suave', '6 × 1 km100 % ritmo umbral', 'Recuperación90 s · trote', 'Vuelta a la calma10 min'])
    expect(within(detail).getByRole('link', { name: 'Cambiar en el chat' })).toHaveAttribute('href', '/athlete/chat')
    expect(detail).toHaveTextContent('Mantén pulsada una sesión para moverla a otro día.')
  })

  it('sends the selected session to the watch through intervals-push-plan', async () => {
    const client = fakeClient()
    renderScreen(client)
    const button = await within(await screen.findByRole('region', { name: 'Detalle del viernes 18' })).findByRole('button', { name: 'Enviar al reloj' })
    await waitFor(() => expect(button).toBeEnabled())
    fireEvent.click(button)
    expect((await screen.findAllByText('Sesión enviada a intervals.icu. Tu reloj la recibirá al sincronizar.')).length).toBeGreaterThan(0)
    expect(client.pushed).toEqual(['series'])
  })

  it('keeps "Enviar al reloj" disabled with a hint when intervals.icu is not connected', async () => {
    const client = fakeClient({ connected: false })
    renderScreen(client)
    const detail = await screen.findByRole('region', { name: 'Detalle del viernes 18' })
    expect(await within(detail).findByText('Conecta intervals.icu en tu perfil para enviar sesiones al reloj.')).toBeInTheDocument()
    expect(within(detail).getByRole('button', { name: 'Enviar al reloj' })).toBeDisabled()
    expect(client.pushed).toEqual([])
  })

  it('moves a session after a long press and a tap on another day of the strip', async () => {
    const client = fakeClient()
    renderScreen(client)
    const title = within(await screen.findByRole('region', { name: 'Detalle del viernes 18' })).getByRole('heading', { name: 'Series 6×1 km' })
    vi.useFakeTimers()
    fireEvent.pointerDown(title, { clientX: 10, clientY: 10 })
    act(() => {
      vi.advanceTimersByTime(500)
    })
    vi.useRealTimers()
    expect(screen.getByText('Elige el día destino')).toBeInTheDocument()
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Días de la semana' })).getByRole('button', { name: /^19 sáb/ }))
    await waitFor(() => expect(client.moved).toEqual([['series', '2026-12-19']]))
    expect((await screen.findAllByText('Sesión movida al 2026-12-19')).length).toBeGreaterThan(0)
    expect(screen.queryByText('Elige el día destino')).toBeNull()
  })

  it('does not start a move on a short press', async () => {
    const client = fakeClient()
    renderScreen(client)
    const title = within(await screen.findByRole('region', { name: 'Detalle del viernes 18' })).getByRole('heading', { name: 'Series 6×1 km' })
    vi.useFakeTimers()
    fireEvent.pointerDown(title, { clientX: 10, clientY: 10 })
    act(() => {
      vi.advanceTimersByTime(300)
    })
    fireEvent.pointerUp(title)
    act(() => {
      vi.advanceTimersByTime(500)
    })
    vi.useRealTimers()
    expect(screen.queryByText('Elige el día destino')).toBeNull()
  })

  it('switches to the compact month grid', async () => {
    renderScreen(fakeClient())
    await screen.findByRole('heading', { level: 1, name: 'Diciembre' })
    fireEvent.click(screen.getByRole('tab', { name: 'Mes' }))
    expect(screen.getByRole('tab', { name: 'Mes' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.queryByRole('navigation', { name: 'Días de la semana' })).toBeNull()
    expect(screen.getAllByRole('button', { name: '13 dom · 1 sesiones' }).length).toBeGreaterThan(0)
  })
})

describe('CalendarScreen states', () => {
  it('shows an error state with retry when loading fails', async () => {
    renderScreen(fakeClient({ fail: true }))
    expect(await screen.findByText('No pudimos cargar el calendario')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeTruthy()
  })

  it('shows an empty notice with a link to the chat when there are no sessions in range', async () => {
    renderScreen(fakeClient({ empty: true }))
    expect((await screen.findAllByText('Sin sesiones en este periodo')).length).toBeGreaterThan(0)
    expect(screen.getAllByRole('link', { name: 'Ir al chat' }).length).toBeGreaterThan(0)
  })
})
