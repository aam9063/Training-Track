import { fireEvent, render, screen, within } from '@testing-library/react'
import { ToolResultCard } from './ToolResultCard'
import type { MessagePart, PlanDraft } from '../model/types'

type Part = Extract<MessagePart, { kind: 'tool' | 'proposal' }>

const tool = (name: string, data: unknown): Part => ({ kind: 'tool', toolCallId: 'c1', name, result: { ok: true, data } })

const plan: PlanDraft = {
  title: 'Media maratón 8 semanas',
  sport: 'running',
  start_date: '2027-01-04',
  end_date: '2027-02-28',
  summary: 'Base aeróbica y ritmo de carrera.',
  sessions: Array.from({ length: 7 }, (_, i) => ({
    date: `2027-01-0${i + 4}`,
    sport: 'running',
    title: `Sesión ${i + 1}`,
    purpose: 'aeróbico',
    duration_min: 45,
    intensity: 'easy',
    library_session_id: `lib-${i}`,
  })),
}

describe('ToolResultCard', () => {
  it('renders activities as activity chips with distance', () => {
    const { container } = render(
      <ToolResultCard
        part={tool('get_activities', {
          activities: [{ id: 'a1', sport: 'running', name: 'Rodaje', started_at: '2026-12-17T07:00:00Z', distance_m: 10250 }],
        })}
      />,
    )
    expect(container.querySelector('[data-card="activity_chip"]')).not.toBeNull()
    expect(screen.getByRole('region', { name: 'Actividades' })).toHaveTextContent('Rodaje')
    expect(screen.getByText(/10,3 km/)).toBeInTheDocument()
  })

  it('renders calendar and library results as session cards', () => {
    const { container, rerender } = render(
      <ToolResultCard
        part={tool('get_calendar', {
          planned_sessions: [{ id: 'p1', title: 'Series 6x800', sport: 'running', scheduled_date: '2026-12-19', duration_min: 50, intensity: 'hard' }],
          activities: [],
        })}
      />,
    )
    expect(container.querySelector('[data-card="session_card"]')).not.toBeNull()
    expect(screen.getByText('Series 6x800')).toBeInTheDocument()
    expect(screen.getByText(/50 min · Dura/)).toBeInTheDocument()

    rerender(<ToolResultCard part={tool('search_library', { sessions: [{ id: 'k1', name: 'Fartlek', sport: 'running', duration_min: 40 }] })} />)
    expect(screen.getByRole('region', { name: 'Biblioteca de sesiones' })).toHaveTextContent('Fartlek')
  })

  it('renders a plan draft proposal and reports Accept/Dismiss to the callback only', () => {
    const onDecide = vi.fn()
    render(
      <ToolResultCard part={{ kind: 'proposal', toolCallId: 'c2', name: 'propose_plan', proposal: { type: 'proposal', kind: 'plan_draft', applied: false, plan }, decision: 'pending' }} onDecide={onDecide} />,
    )
    const card = screen.getByRole('region', { name: 'Borrador de plan' })
    expect(card).toHaveAttribute('data-card', 'plan_draft')
    expect(within(card).getByText('Media maratón 8 semanas')).toBeInTheDocument()
    expect(within(card).getByText(/7 sesiones/)).toBeInTheDocument()
    expect(within(card).getByText('y 2 más')).toBeInTheDocument()
    fireEvent.click(within(card).getByRole('button', { name: 'Aceptar' }))
    fireEvent.click(within(card).getByRole('button', { name: 'Descartar' }))
    expect(onDecide.mock.calls).toEqual([['accepted'], ['dismissed']])
  })

  it('shows the decision instead of the buttons once decided', () => {
    render(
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
    const { container, rerender } = render(
      <ToolResultCard part={{ kind: 'tool', toolCallId: 'c', name: 'get_calendar', result: { ok: false, error: { code: 'internal', message: 'x' } } }} />,
    )
    expect(screen.getByText('No se pudieron leer los datos.')).toBeInTheDocument()
    rerender(<ToolResultCard part={tool('get_wellness', { profile: null })} />)
    expect(container).toBeEmptyDOMElement()
  })
})
