import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { LocaleProvider } from '../../../shared/i18n'
import type { ChatClient } from '../api/chatClient'
import type { ChatContext, ChatContextClient } from '../api/contextClient'
import { PlanAcceptError } from '../api/planAcceptClient'
import type { PlanDraft } from '../model/types'
import { ChatScreen } from './ChatScreen'

const plan: PlanDraft = {
  title: 'Media de Madrid',
  sport: 'running',
  goal_type: null,
  goal_date: null,
  start_date: '2026-12-14',
  end_date: '2026-12-27',
  summary: 'Dos semanas.',
  sessions: [
    { date: '2026-12-15', sport: 'running', title: 'Rodaje suave', purpose: 'base', duration_min: 40, intensity: 'easy', library_session_id: 'lib-1', steps: [] },
  ],
}

function chatClient(): ChatClient {
  return {
    async listThreads() {
      return []
    },
    async createThread() {
      throw new Error('not used')
    },
    async getThread() {
      throw new Error('not used')
    },
    async deleteThread() {},
    async transcribe() {
      return ''
    },
    async send(_input, { onEvent }) {
      onEvent({ type: 'thread', threadId: 't1', title: 'Preparación media de Madrid' })
      onEvent({ type: 'delta', text: 'Te propongo dos semanas.' })
      onEvent({ type: 'proposal', toolCallId: 'p1', name: 'propose_plan', proposal: { type: 'proposal', kind: 'plan_draft', applied: false, plan } })
      onEvent({ type: 'done', messageId: 'm1', threadId: 't1' })
    },
  }
}

const context: ChatContext = {
  last7: { distanceKm: 41.2, runs: 4, strength: 1, count: 5 },
  goal: { name: 'Media de Madrid', date: '2027-03-21' },
  thresholdHr: 171,
  hrMax: 189,
  hasWellness: false,
  intervalsConnected: false,
  lastSyncAt: null,
  nextSession: { id: 's1', date: '2026-12-15', title: 'Series 6×1 km a 4:20', purpose: '90 s de trote entre series', durationMin: 55, distanceM: 10000 },
}

function contextClient(data: ChatContext = context): ChatContextClient & { calls: string[] } {
  const calls: string[] = []
  return {
    calls,
    async load(athleteId, today) {
      calls.push(`${athleteId}:${today}`)
      return data
    },
  }
}

function renderChat(props: Partial<Parameters<typeof ChatScreen>[0]> = {}) {
  return render(
    <MemoryRouter>
      <LocaleProvider storage={null}>
        <ChatScreen client={chatClient()} today="2026-12-15" {...props} />
      </LocaleProvider>
    </MemoryRouter>,
  )
}

async function askForPlan() {
  fireEvent.change(screen.getByRole('textbox', { name: 'Mensaje para el asistente' }), { target: { value: 'Quiero bajar de 1:35' } })
  fireEvent.click(screen.getByRole('button', { name: 'Enviar' }))
  return await screen.findByRole('region', { name: 'Borrador de plan' })
}

describe('ChatScreen', () => {
  it('shows what the assistant is reading and the next session tile', async () => {
    const client = contextClient()
    renderChat({ contextClient: client, athleteId: 'athlete-1' })
    const panel = await screen.findByRole('complementary', { name: 'Lo que el asistente está leyendo' })
    await waitFor(() => expect(panel).toHaveTextContent('41,2 km'))
    expect(panel).toHaveTextContent('4 carreras · 1 sesión de fuerza')
    expect(panel).toHaveTextContent('Media de Madrid')
    expect(panel).toHaveTextContent('21 mar · faltan 14 semanas')
    expect(panel).toHaveTextContent('Umbral 171 ppm · máx. 189')
    expect(panel).toHaveTextContent('Sin datos de sueño ni de VFC. Conecta intervals.icu para que el asistente los tenga en cuenta.')
    expect(within(panel).getByRole('link', { name: 'Conectar intervals.icu' })).toHaveAttribute('href', '/athlete/profile')
    expect(client.calls).toEqual(['athlete-1:2026-12-15'])

    const tile = screen.getByRole('link', { name: /Series 6×1 km a 4:20/ })
    expect(tile).toHaveAttribute('href', '/athlete/calendar')
    expect(tile).toHaveTextContent('Hoy · martes 15')
    expect(tile).toHaveTextContent('10 km · 90 s de trote entre series')
  })

  it('shows the intervals sync time and hides the connect link when wellness exists', async () => {
    const lastSyncAt = new Date(Date.now() - 3 * 60_000).toISOString()
    renderChat({ contextClient: contextClient({ ...context, hasWellness: true, intervalsConnected: true, lastSyncAt }), athleteId: 'athlete-1' })
    expect(await screen.findByText('Sincronizado hace 3 min')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Conectar intervals.icu' })).toBeNull()
  })

  it('does not render the side panel without a context client', () => {
    renderChat()
    expect(screen.queryByRole('complementary')).toBeNull()
  })

  it('adds an accepted plan draft to the calendar through acceptPlan', async () => {
    const acceptPlan = vi.fn(async () => ({ planId: 'plan-1' }))
    renderChat({ acceptPlan })
    const card = await askForPlan()
    fireEvent.click(within(card).getByRole('button', { name: 'Añadir las 2 semanas al calendario' }))
    await waitFor(() => expect(within(card).getByRole('status')).toHaveTextContent('Añadido al calendario'))
    expect(acceptPlan).toHaveBeenCalledTimes(1)
    expect(acceptPlan).toHaveBeenCalledWith(plan)
  })

  it('keeps the draft pending and shows the reason when the plan is rejected', async () => {
    const acceptPlan = vi.fn(async () => {
      throw new PlanAcceptError('invalid_plan', 'invalid plan')
    })
    renderChat({ acceptPlan })
    const card = await askForPlan()
    fireEvent.click(within(card).getByRole('button', { name: 'Añadir las 2 semanas al calendario' }))
    expect(await within(card).findByRole('alert')).toHaveTextContent('El plan no pasó las comprobaciones de seguridad.')
    expect(within(card).getByRole('button', { name: 'Añadir las 2 semanas al calendario' })).toBeEnabled()
  })

  it('disables adding a plan when accepting is not wired', async () => {
    renderChat()
    const card = await askForPlan()
    expect(within(card).getByRole('button', { name: 'Añadir las 2 semanas al calendario' })).toBeDisabled()
  })
})
