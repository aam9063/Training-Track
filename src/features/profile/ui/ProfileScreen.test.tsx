import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LocaleProvider } from '../../../shared/i18n'
import { ProfileClientError, type AthleteProfileData, type ConnectionRow, type ProfileClient, type ProfilePatch, type RecentAnalysis } from '../api/profileClient'
import { ProfileScreen, type ProfileScreenProps } from './ProfileScreen'

vi.mock('../../../lib/supabase', () => ({ supabase: {} }))

const profile: AthleteProfileData = {
  firstName: 'Ana',
  lastName: 'Ruiz',
  birthDate: '1992-04-10',
  sex: 'female',
  weightKg: 58.5,
  heightCm: 168,
  sports: ['running', 'cycling'],
  primarySport: 'running',
  hrMax: 188,
  restingHr: 48,
  ftpW: 210,
  runThresholdPaceSPerKm: 268,
  units: 'metric',
  locale: 'es',
  timezone: 'Europe/Madrid',
  thresholdHr: 171,
  goalName: 'Media maratón de Madrid',
  goalDate: '2027-03-21',
  goalTimeS: 5699,
}

const analysis: RecentAnalysis = {
  id: 'an1',
  activityId: 'act-1',
  activityName: 'Rodaje largo',
  sport: 'running',
  startedAt: '2026-12-13T08:12:00.000Z',
  createdAt: '2026-12-13T10:00:00.000Z',
  summary: 'Deriva cardiaca alta al final',
}

type FakeClient = ProfileClient & { saved: ProfilePatch[]; deleted: string[]; synced: string[]; disconnected: string[] }

function fakeClient(overrides: Partial<ProfileClient> = {}, connections: ConnectionRow[] = []): FakeClient {
  const saved: ProfilePatch[] = []
  const deleted: string[] = []
  const synced: string[] = []
  const disconnected: string[] = []
  return {
    saved,
    deleted,
    synced,
    disconnected,
    async loadProfile() {
      return profile
    },
    async saveProfile(_athleteId, patch) {
      saved.push(patch)
    },
    async loadConnections() {
      return connections
    },
    async loadRecentAnalyses() {
      return [analysis]
    },
    async exportData() {
      return { exportedAt: 'now' }
    },
    async startConnect() {
      return 'https://intervals.icu/oauth/authorize?x=1'
    },
    async completeConnect() {
      return true
    },
    async disconnect(provider) {
      disconnected.push(provider)
    },
    async syncNow(provider) {
      synced.push(provider)
      return 'ok'
    },
    async deleteAccount(confirmation) {
      deleted.push(confirmation)
    },
    ...overrides,
  }
}

const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000).toISOString()

function renderScreen(client: ProfileClient, props: Partial<ProfileScreenProps> = {}) {
  return render(
    <MemoryRouter>
      <LocaleProvider storage={null}>
        <ProfileScreen client={client} athleteId="athlete-1" {...props} />
      </LocaleProvider>
    </MemoryRouter>,
  )
}

afterEach(() => {
  vi.unstubAllGlobals()
  window.localStorage.clear()
})

describe('ProfileScreen', () => {
  it('renders the header, the data form with threshold HR, the goal, recent analyses and the account links', async () => {
    renderScreen(fakeClient(), { onSignOut: () => {} })
    expect(await screen.findByRole('heading', { level: 1, name: 'Ana Ruiz' })).toBeInTheDocument()
    expect(screen.getByText('AR')).toBeInTheDocument()
    expect(screen.getByText('Running · ciclismo')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Running' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Triatlón' })).toHaveAttribute('aria-pressed', 'false')
    expect((screen.getByLabelText('FC en umbral (ppm)') as HTMLInputElement).value).toBe('171')
    expect((screen.getByLabelText('Ritmo umbral (min/km)') as HTMLInputElement).value).toBe('4:28')
    expect(screen.getByText('Si dejas un campo vacío, lo estimamos con tus actividades y te avisamos en el chat.')).toBeInTheDocument()

    const goal = screen.getByRole('region', { name: 'Objetivo' })
    expect(goal).toHaveTextContent('Media maratón de Madrid')
    expect(goal).toHaveTextContent('21 mar 2027 · objetivo 1:34:59')

    const analyses = screen.getByRole('region', { name: 'Análisis recientes' })
    const row = within(analyses).getByRole('link')
    expect(row).toHaveAttribute('href', '/athlete/activity/act-1')
    expect(row).toHaveTextContent('Rodaje largoDeriva cardiaca alta al final13 dic')

    const account = screen.getByRole('region', { name: 'Cuenta' })
    expect(within(account).getByRole('button', { name: 'Descargar mis datos' })).toBeInTheDocument()
    expect(within(account).getByRole('button', { name: 'Borrar cuenta y revocar accesos' })).toBeInTheDocument()
    expect(within(account).getByRole('button', { name: 'Cerrar sesión' })).toBeInTheDocument()
  })

  it('saves the data form including the threshold HR', async () => {
    const client = fakeClient()
    renderScreen(client)
    fireEvent.change(await screen.findByLabelText('FC en umbral (ppm)'), { target: { value: '175' } })
    fireEvent.change(screen.getByLabelText('Peso (kg)'), { target: { value: '61.2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    await waitFor(() => expect(client.saved).toHaveLength(1))
    expect(client.saved[0]).toMatchObject({ threshold_hr: 175, weight_kg: 61.2, hr_max: 188, run_threshold_pace_s_per_km: 268 })
    expect(await screen.findByText('Cambios guardados')).toBeInTheDocument()
  })

  it('rejects a threshold HR outside 100-220 without saving', async () => {
    const client = fakeClient()
    renderScreen(client)
    fireEvent.change(await screen.findByLabelText('FC en umbral (ppm)'), { target: { value: '230' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByText('Valor fuera de rango')).toBeInTheDocument()
    expect(client.saved).toEqual([])
  })

  it('shows the mobile summary rows and edits them in a sheet', async () => {
    const client = fakeClient()
    renderScreen(client)
    const data = await screen.findByRole('region', { name: 'Tus datos' })
    expect(within(data).getByRole('button', { name: 'Editar Peso' })).toHaveTextContent('Peso58.5 kg')
    expect(within(data).getByRole('button', { name: 'Editar FC en umbral' })).toHaveTextContent('FC en umbral171 ppm')
    expect(within(data).getByRole('button', { name: 'Editar Ritmo umbral' })).toHaveTextContent('Ritmo umbral4:28/km')
    expect(screen.getByText('Lo que no rellenes lo estimamos con tus actividades.')).toBeInTheDocument()

    fireEvent.click(within(data).getByRole('button', { name: 'Editar FC en umbral' }))
    const sheet = screen.getByRole('dialog', { name: 'Tus datos' })
    fireEvent.change(within(sheet).getByLabelText('FC en umbral (ppm)'), { target: { value: '168' } })
    fireEvent.click(within(sheet).getByRole('button', { name: 'Guardar cambios' }))
    await waitFor(() => expect(client.saved).toHaveLength(1))
    expect(client.saved[0]).toMatchObject({ threshold_hr: 168 })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(within(data).getByRole('button', { name: 'Editar FC en umbral' })).toHaveTextContent('168 ppm')
  })

  it('changes the goal from its sheet', async () => {
    const client = fakeClient()
    renderScreen(client)
    const goal = await screen.findByRole('region', { name: 'Objetivo' })
    fireEvent.click(within(goal).getByRole('button', { name: 'Cambiar' }))
    const sheet = screen.getByRole('dialog', { name: 'Objetivo' })
    expect((within(sheet).getByLabelText('Nombre del objetivo') as HTMLInputElement).value).toBe('Media maratón de Madrid')
    fireEvent.change(within(sheet).getByLabelText('Tiempo objetivo'), { target: { value: '1h30' } })
    fireEvent.click(within(sheet).getByRole('button', { name: 'Guardar objetivo' }))
    expect(await within(sheet).findByText('Usa el formato h:mm:ss')).toBeInTheDocument()
    expect(client.saved).toEqual([])

    fireEvent.change(within(sheet).getByLabelText('Nombre del objetivo'), { target: { value: 'Maratón de Valencia' } })
    fireEvent.change(within(sheet).getByLabelText('Fecha'), { target: { value: '2027-12-05' } })
    fireEvent.change(within(sheet).getByLabelText('Tiempo objetivo'), { target: { value: '3:15:00' } })
    fireEvent.click(within(sheet).getByRole('button', { name: 'Guardar objetivo' }))
    await waitFor(() => expect(client.saved).toEqual([{ goal_name: 'Maratón de Valencia', goal_date: '2027-12-05', goal_time_s: 11700 }]))
    await waitFor(() => expect(goal).toHaveTextContent('Maratón de Valencia'))
    expect(goal).toHaveTextContent('5 dic 2027 · objetivo 3:15:00')
  })

  it('requires the confirmation text before deleting the account', async () => {
    const client = fakeClient()
    const onSignOut = vi.fn()
    renderScreen(client, { onSignOut })
    fireEvent.click(await screen.findByRole('button', { name: 'Borrar cuenta y revocar accesos' }))
    const sheet = screen.getByRole('dialog', { name: 'Eliminar cuenta' })
    fireEvent.click(within(sheet).getByRole('button', { name: 'Eliminar mi cuenta' }))
    expect(await within(sheet).findByText('El texto no coincide')).toBeInTheDocument()
    expect(client.deleted).toHaveLength(0)

    fireEvent.change(within(sheet).getByLabelText('Confirmación'), { target: { value: 'ELIMINAR' } })
    fireEvent.click(within(sheet).getByRole('button', { name: 'Eliminar mi cuenta' }))
    await waitFor(() => expect(client.deleted).toEqual(['ELIMINAR']))
    expect(onSignOut).toHaveBeenCalledTimes(1)
  })

  it('shows Strava activity count and sync time, and manages intervals.icu from a sheet', async () => {
    const client = fakeClient({}, [
      { provider: 'strava', status: 'active', lastSyncAt: minutesAgo(3), externalUserId: '1', activityCount: 412 },
      { provider: 'intervals_icu', status: 'active', lastSyncAt: minutesAgo(3), externalUserId: '2049151', activityCount: null },
    ])
    renderScreen(client)
    const connections = await screen.findByRole('region', { name: 'Conexiones' })
    expect(connections).toHaveTextContent('Conectada · 412 actividades')
    expect(connections).toHaveTextContent('Última sincronización hace 3 min')
    expect(connections).toHaveTextContent('Conectada · hace 3 min')
    expect(connections).toHaveTextContent('Garmin, COROS, Suunto, Polar y Wahoo llegan a través de Strava o intervals.icu.')

    fireEvent.click(within(connections).getByRole('button', { name: 'Gestionar' }))
    const sheet = screen.getByRole('dialog', { name: 'intervals.icu' })
    fireEvent.click(within(sheet).getByRole('button', { name: 'Sincronizar ahora' }))
    await waitFor(() => expect(client.synced).toEqual(['intervals_icu']))
    expect(await screen.findByText('Sincronización completada')).toBeInTheDocument()

    const reloaded = await screen.findByRole('region', { name: 'Conexiones' })
    fireEvent.click(within(reloaded).getByRole('button', { name: 'Desconectar' }))
    await waitFor(() => expect(client.disconnected).toEqual(['strava']))
  })

  it('explains when intervals.icu cannot be disconnected by the server', async () => {
    const client = fakeClient(
      {
        async disconnect() {
          throw new ProfileClientError('unknown_action', 'intervals-oauth')
        },
      },
      [{ provider: 'intervals_icu', status: 'active', lastSyncAt: null, externalUserId: '1', activityCount: null }],
    )
    renderScreen(client)
    fireEvent.click(await screen.findByRole('button', { name: 'Gestionar' }))
    const sheet = screen.getByRole('dialog', { name: 'intervals.icu' })
    fireEvent.click(within(sheet).getByRole('button', { name: 'Desconectar' }))
    expect(await within(sheet).findByRole('alert')).toHaveTextContent('intervals.icu todavía no se puede desconectar desde la app.')
  })

  it('offers to connect platforms that are not connected', async () => {
    renderScreen(fakeClient())
    const connections = await screen.findByRole('region', { name: 'Conexiones' })
    expect(within(connections).getAllByRole('button', { name: 'Conectar' })).toHaveLength(2)
    expect(connections).toHaveTextContent('Añade carga, wellness y envío de sesiones al reloj.')
    expect(connections).toHaveTextContent('Sin conectar')
  })

  it('stores the daily reminder preference after the notification permission is granted', async () => {
    const requestPermission = vi.fn(async () => 'granted')
    vi.stubGlobal('Notification', { permission: 'default', requestPermission })
    renderScreen(fakeClient())
    const toggle = await screen.findByRole('switch', { name: 'Aviso con la sesión del día' })
    expect(toggle).toHaveAttribute('aria-checked', 'false')
    fireEvent.click(toggle)
    await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'true'))
    expect(requestPermission).toHaveBeenCalledTimes(1)
    expect(window.localStorage.getItem('tt.push.enabled')).toBe('1')
    expect(screen.getByText(/El aviso diario llegará cuando activemos el envío desde el servidor/)).toBeInTheDocument()
  })

  it('keeps the reminder off and explains when the permission is denied', async () => {
    vi.stubGlobal('Notification', { permission: 'default', requestPermission: async () => 'denied' })
    renderScreen(fakeClient())
    const toggle = await screen.findByRole('switch', { name: 'Aviso con la sesión del día' })
    fireEvent.click(toggle)
    expect(await screen.findByText('El navegador no permite notificaciones. Actívalas en sus ajustes.')).toBeInTheDocument()
    expect(toggle).toHaveAttribute('aria-checked', 'false')
    expect(window.localStorage.getItem('tt.push.enabled')).toBeNull()
  })

  it('opens the install instructions and toggles the theme', async () => {
    const onToggleTheme = vi.fn()
    renderScreen(fakeClient(), { theme: 'light', onToggleTheme })
    fireEvent.click(await screen.findByRole('button', { name: 'Añadir a pantalla de inicio' }))
    const sheet = screen.getByRole('dialog', { name: 'Tenla a mano en tu móvil' })
    expect(sheet).toHaveTextContent('Toca Compartir en Safari')
    fireEvent.click(within(sheet).getByRole('button', { name: 'Entendido' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    const theme = screen.getByRole('button', { name: /^Tema/ })
    expect(theme).toHaveTextContent('TemaClaro')
    fireEvent.click(theme)
    expect(onToggleTheme).toHaveBeenCalledTimes(1)
  })

  it('shows an error state when the profile cannot be loaded', async () => {
    const client = fakeClient({
      async loadProfile() {
        throw new Error('boom')
      },
    })
    renderScreen(client)
    expect(await screen.findByText('No pudimos cargar tu perfil')).toBeInTheDocument()
  })
})
