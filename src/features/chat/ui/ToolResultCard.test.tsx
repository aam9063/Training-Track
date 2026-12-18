import { fireEvent, render, screen, within } from '@testing-library/react'
import type { ReactElement } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { ToolResultCard } from './ToolResultCard'
import type { MessagePart, PlanDraft } from '../model/types'

type Part = Extract<MessagePart, { kind: 'tool' | 'proposal' }>

const tool = (name: string, data: unknown): Part => ({ kind: 'tool', toolCallId: 'c1', name, result: { ok: true, data } })

const renderCard = (ui: ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>)

const step = (overrides: Partial<{ kind: string; duration_min: number | null; distance_m: number | null; repeat: number | null }>) => ({
  kind: 'work',
  duration_min: null,
  distance_m: null,
  repeat: null,
  target: null,
  notes: null,
  ...overrides,
})

const plan: PlanDraft = {
  title: 'Media de Madrid',
  sport: 'running',
  goal_type: 'half_marathon',
  goal_date: '2027-03-21',
  start_date: '2026-12-14',
  end_date: '2027-03-21',
  summary: 'Base, específico y puesta a punto.',
  sessions: [
    {
      date: '2026-12-15',
      sport: 'running',
      title: 'Series 6×1 km a 4:20 con 90 s trote',
      purpose: 'umbral',
      duration_min: 55,
      intensity: 'hard',
      library_session_id: 'lib-series',
      steps: [step({ kind: 'warmup', distance_m: 2000 }), step({ distance_m: 1000, repeat: 6 }), step({ kind: 'cooldown', distance_m: 2000 })],
    },
    { date: '2026-12-16', sport: 'strength', title: 'Fuerza para corredores', purpose: 'fuerza', duration_min: 35, intensity: 'moderate', library_session_id: 'lib-strength', steps: [] },
    { date: '2026-12-20', sport: 'running', title: 'Largo progresivo', purpose: 'largo', duration_min: 90, intensity: 'moderate', library_session_id: 'lib-series', steps: [step({ distance_m: 16000 })] },
    { date: '2026-12-22', sport: 'running', title: 'Semana 2', purpose: 'x', duration_min: 40, intensity: 'easy', library_session_id: 'lib-other', steps: [] },
  ],
}

describe('ToolResultCard', () => {
  it('renders an activity as a chip card with name, weekday, distance and time linking to its analysis', () => {
    const { container } = renderCard(
      <ToolResultCard
        part={tool('get_activities', {
          activities: [{ id: 'a1', sport: 'running', name: 'Rodaje largo', started_at: '2026-12-13T08:12:00Z', distance_m: 18400, duration_s: 5904 }],
        })}
      />,
    )
    expect(container.querySelector('[data-card="activity_chip"]')).not.toBeNull()
    const region = screen.getByRole('region', { name: 'Actividades' })
    expect(region).toHaveTextContent('Rodaje largo · dom 13')
    expect(region).toHaveTextContent('18,4 km · 1:38:24')
    expect(within(region).getByRole('link')).toHaveAttribute('href', '/athlete/activity/a1')
  })

  it('renders calendar and library results as session rows', () => {
    const { container, rerender } = renderCard(
      <ToolResultCard
        part={tool('get_calendar', {
          planned_sessions: [{ id: 'p1', title: 'Series 6x800', sport: 'running', scheduled_date: '2026-12-19', duration_min: 50, intensity: 'hard' }],
          activities: [],
        })}
      />,
    )
    expect(container.querySelector('[data-card="session_card"]')).not.toBeNull()
    expect(screen.getByText('Series 6x800')).toBeInTheDocument()
    expect(screen.getByText('Carrera · Dura')).toBeInTheDocument()
    expect(screen.getByText('50 min')).toBeInTheDocument()

    rerender(
      <MemoryRouter>
        <ToolResultCard part={tool('search_library', { sessions: [{ id: 'k1', name: 'Fartlek', sport: 'running', duration_min: 40 }] })} />
      </MemoryRouter>,
    )
    expect(screen.getByRole('region', { name: 'Biblioteca de sesiones' })).toHaveTextContent('Fartlek')
  })

  it('renders the plan draft first week with weekday, title and km or minutes, and the library caption', () => {
    renderCard(
      <ToolResultCard
        part={{ kind: 'proposal', toolCallId: 'c2', name: 'propose_plan', proposal: { type: 'proposal', kind: 'plan_draft', applied: false, plan }, decision: 'pending' }}
        canAcceptPlan
        libraryNames={new Map([['lib-series', 'Series de 1 km'], ['lib-strength', 'Fuerza para corredores A']])}
      />,
    )
    const card = screen.getByRole('region', { name: 'Borrador de plan' })
    expect(card).toHaveAttribute('data-card', 'plan_draft')
    expect(within(card).getByText('Borrador · primera semana')).toBeInTheDocument()
    expect(within(card).getByText('26 km · 3 sesiones')).toBeInTheDocument()
    const rows = within(card).getAllByRole('listitem').map((row) => row.textContent)
    expect(rows).toEqual(['MarSeries 6×1 km a 4:20 con 90 s trote10 km', 'MiéFuerza para corredores35 min', 'DomLargo progresivo16 km'])
    expect(within(card).getByRole('button', { name: 'Añadir las 14 semanas al calendario' })).toBeEnabled()
    expect(within(card).getByRole('button', { name: 'Cambiar algo' })).toBeInTheDocument()
    expect(screen.getByText('Sesiones tomadas de la biblioteca: «Series de 1 km», «Fuerza para corredores A».')).toBeInTheDocument()
  })

  it('reports accept and change requests, and keeps the add button disabled when accepting is not wired', () => {
    const onDecide = vi.fn()
    const onChangeRequest = vi.fn()
    const part: Part = { kind: 'proposal', toolCallId: 'c2', name: 'propose_plan', proposal: { type: 'proposal', kind: 'plan_draft', applied: false, plan }, decision: 'pending' }
    const { rerender } = renderCard(<ToolResultCard part={part} canAcceptPlan onDecide={onDecide} onChangeRequest={onChangeRequest} />)
    fireEvent.click(screen.getByRole('button', { name: 'Añadir las 14 semanas al calendario' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar algo' }))
    expect(onDecide.mock.calls).toEqual([['accepted']])
    expect(onChangeRequest).toHaveBeenCalledTimes(1)

    rerender(
      <MemoryRouter>
        <ToolResultCard part={part} onDecide={onDecide} />
      </MemoryRouter>,
    )
    expect(screen.getByRole('button', { name: 'Añadir las 14 semanas al calendario' })).toBeDisabled()
  })

  it('shows saving, error and accepted states of a plan draft', () => {
    const part: Part = { kind: 'proposal', toolCallId: 'c2', name: 'propose_plan', proposal: { type: 'proposal', kind: 'plan_draft', applied: false, plan }, decision: 'pending' }
    const { rerender } = renderCard(<ToolResultCard part={part} canAcceptPlan acceptStatus={{ kind: 'saving' }} />)
    expect(screen.getByRole('button', { name: 'Añadiendo al calendario…' })).toBeDisabled()

    rerender(
      <MemoryRouter>
        <ToolResultCard part={part} canAcceptPlan acceptStatus={{ kind: 'error', message: 'No se pudo añadir el plan. Inténtalo de nuevo.' }} />
      </MemoryRouter>,
    )
    expect(screen.getByRole('alert')).toHaveTextContent('No se pudo añadir el plan.')

    rerender(
      <MemoryRouter>
        <ToolResultCard part={{ ...part, decision: 'accepted' }} canAcceptPlan />
      </MemoryRouter>,
    )
    expect(screen.getByRole('status')).toHaveTextContent('Añadido al calendario')
    expect(screen.getByRole('link', { name: 'Ver calendario' })).toHaveAttribute('href', '/athlete/calendar')
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('shows the decision instead of the buttons once a day change is decided', () => {
    renderCard(
      <ToolResultCard
        part={{
          kind: 'proposal',
          toolCallId: 'c3',
          name: 'move_session',
          proposal: { type: 'proposal', kind: 'move_session', applied: false, session_id: 's1', title: 'Tirada larga', from_date: '2026-12-19', to_date: '2026-12-20', reason: null },
          decision: 'accepted',
        }}
      />,
    )
    expect(screen.getByRole('region', { name: 'Cambio de día propuesto' })).toHaveTextContent('Tirada larga')
    expect(screen.getByRole('status')).toHaveTextContent('Aceptado')
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('shows a short failure note and hides tools without a card', () => {
    const { container, rerender } = renderCard(
      <ToolResultCard part={{ kind: 'tool', toolCallId: 'c', name: 'get_calendar', result: { ok: false, error: { code: 'internal', message: 'x' } } }} />,
    )
    expect(screen.getByText('No se pudieron leer los datos.')).toBeInTheDocument()
    rerender(
      <MemoryRouter>
        <ToolResultCard part={tool('get_wellness', { profile: null })} />
      </MemoryRouter>,
    )
    expect(container).toBeEmptyDOMElement()
  })
})
