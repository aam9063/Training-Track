import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { LocaleProvider } from '../../../shared/i18n'
import type { AthleteProfileData, ConnectionRow, ProfileClient, ProfilePatch, RecentAnalysis } from '../api/profileClient'
import { ProfileScreen } from './ProfileScreen'

const profile: AthleteProfileData = {
  firstName: 'Ana',
  lastName: 'Ruiz',
  birthDate: '1992-04-10',
  sex: 'female',
  weightKg: 58.5,
  heightCm: 168,
  sports: ['running'],
  primarySport: 'running',
  hrMax: 188,
  restingHr: 48,
  ftpW: 210,
  runThresholdPaceSPerKm: 270,
  units: 'metric',
  locale: 'es',
  timezone: 'Europe/Madrid',
}

const analysis: RecentAnalysis = {
  id: 'an1',
  activityId: 'act-1',
  activityName: null,
  sport: null,
  startedAt: null,
  createdAt: '2026-12-18T10:00:00.000Z',
  summary: 'Sesión aeróbica sólida.',
}

function fakeClient(overrides: Partial<ProfileClient> = {}, connections: ConnectionRow[] = []): ProfileClient & { saved: ProfilePatch[]; deleted: string[] } {
  const saved: ProfilePatch[] = []
  const deleted: string[] = []
  return {
    saved,
    deleted,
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
    async disconnect() {},
    async syncNow() {
      return 'ok'
    },
    async deleteAccount(confirmation) {
      deleted.push(confirmation)
    },
    ...overrides,
  }
}

function renderScreen(client: ProfileClient) {
  return render(
    <MemoryRouter>
      <LocaleProvider storage={null}>
        <ProfileScreen client={client} athleteId="athlete-1" />
      </LocaleProvider>
    </MemoryRouter>,
  )
}

describe('ProfileScreen', () => {
  it('renders athlete data, connections, recent analyses and account actions', async () => {
    renderScreen(fakeClient())
    expect(((await screen.findByLabelText('Nombre')) as HTMLInputElement).value).toBe('Ana')
    expect(screen.getByText('intervals.icu')).toBeTruthy()
    expect(screen.getByText('Strava')).toBeTruthy()
    expect(screen.getByText('Ver análisis')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Exportar mis datos' })).toBeTruthy()
  })

  it('saves changed athlete data', async () => {
    const client = fakeClient()
    renderScreen(client)
    const weight = await screen.findByLabelText('Peso (kg)')
    fireEvent.change(weight, { target: { value: '61.2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    await waitFor(() => expect(client.saved).toHaveLength(1))
    expect(client.saved[0]).toMatchObject({ weight_kg: 61.2 })
    expect(await screen.findByText('Cambios guardados')).toBeTruthy()
  })

  it('requires the confirmation text before deleting the account', async () => {
    const client = fakeClient()
    renderScreen(client)
    const deleteButton = await screen.findByRole('button', { name: 'Eliminar mi cuenta' })
    fireEvent.click(deleteButton)
    expect(await screen.findByText('El texto no coincide')).toBeTruthy()
    expect(client.deleted).toHaveLength(0)

    fireEvent.change(screen.getByLabelText('Confirmación'), { target: { value: 'ELIMINAR' } })
    fireEvent.click(deleteButton)
    await waitFor(() => expect(client.deleted).toEqual(['ELIMINAR']))
  })

  it('shows the connected state and allows syncing', async () => {
    const client = fakeClient({}, [{ provider: 'intervals_icu', status: 'active', lastSyncAt: '2026-12-18T08:00:00.000Z', externalUserId: '2049151' }])
    renderScreen(client)
    expect(await screen.findByRole('button', { name: 'Sincronizar ahora' })).toBeTruthy()
    expect(screen.getByText('Conectada')).toBeTruthy()
  })

  it('shows an error state when the profile cannot be loaded', async () => {
    const client = fakeClient({
      async loadProfile() {
        throw new Error('boom')
      },
    })
    renderScreen(client)
    expect(await screen.findByText('No pudimos cargar tu perfil')).toBeTruthy()
  })
})
