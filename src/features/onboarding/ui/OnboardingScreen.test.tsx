import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LocaleProvider } from '../../../shared/i18n'
import type { OnboardingClient } from '../api/onboardingClient'
import { OnboardingScreen } from './OnboardingScreen'

function setup(overrides: Partial<OnboardingClient> = {}, initialStep?: 1 | 2 | 3) {
  const client: OnboardingClient = {
    startConnect: vi.fn(async () => 'https://intervals.icu/oauth/authorize?x=1'),
    complete: vi.fn(async () => {}),
    ...overrides,
  }
  const onFinished = vi.fn()
  const navigateTo = vi.fn()
  render(
    <MemoryRouter>
      <LocaleProvider storage={null}>
        <OnboardingScreen client={client} onFinished={onFinished} navigateTo={navigateTo} initialStep={initialStep} />
      </LocaleProvider>
    </MemoryRouter>,
  )
  return { client, onFinished, navigateTo }
}

function progressNow() {
  return screen.getByRole('progressbar', { name: 'Progreso' }).getAttribute('aria-valuenow')
}

beforeEach(() => {
  window.sessionStorage.clear()
})

describe('OnboardingScreen', () => {
  it('starts on step 1 with the brand, the step counter, the progress segments and both sources', () => {
    setup()
    expect(screen.getByText('TrainingTrack')).toBeInTheDocument()
    expect(screen.getByText('Paso 1 de 3')).toBeInTheDocument()
    expect(progressNow()).toBe('1')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('¿De dónde salen tus entrenos?')
    const intervals = screen.getByRole('button', { name: /intervals\.icu/ })
    expect(intervals).toHaveClass('border-2', 'border-ink')
    expect(screen.getByRole('button', { name: /Strava/ })).toHaveClass('border-line')
    expect(screen.getByText(/¿Grabas con Garmin, COROS, Suunto, Polar o Wahoo\?/)).toBeInTheDocument()
  })

  it('starts the provider connect, remembers the provider and leaves for the authorize url', async () => {
    const { client, navigateTo } = setup()
    fireEvent.click(screen.getByRole('button', { name: /intervals\.icu/ }))
    await waitFor(() => expect(navigateTo).toHaveBeenCalledWith('https://intervals.icu/oauth/authorize?x=1'))
    expect(client.startConnect).toHaveBeenCalledWith('intervals_icu')
    expect(window.sessionStorage.getItem('tt.connect.provider')).toBe('intervals_icu')
  })

  it('connects Strava through the same flow', async () => {
    const { client } = setup()
    fireEvent.click(screen.getByRole('button', { name: /Strava/ }))
    await waitFor(() => expect(client.startConnect).toHaveBeenCalledWith('strava'))
    expect(window.sessionStorage.getItem('tt.connect.provider')).toBe('strava')
  })

  it('shows an error and stays when the connect cannot start', async () => {
    const { navigateTo } = setup({ startConnect: vi.fn(async () => Promise.reject(new Error('down'))) })
    fireEvent.click(screen.getByRole('button', { name: /intervals\.icu/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo abrir la conexión')
    expect(navigateTo).not.toHaveBeenCalled()
    expect(progressNow()).toBe('1')
  })

  it('moves 1 → 2 → 3 with "Lo haré después" and "Continuar"', () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Lo haré después' }))
    expect(screen.getByText('Paso 2 de 3')).toBeInTheDocument()
    expect(progressNow()).toBe('2')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Tenla a mano en el móvil')
    expect(screen.getByRole('heading', { name: 'iPhone' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Android' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(screen.getByText('Paso 3 de 3')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('¿Qué estás preparando?')
  })

  it('skips the install step with "Lo haré después"', () => {
    setup({}, 2)
    fireEvent.click(screen.getByRole('button', { name: 'Lo haré después' }))
    expect(screen.getByText('Paso 3 de 3')).toBeInTheDocument()
  })

  it('"Lo haré después" on the goal step only marks onboarding completed, then leaves', async () => {
    const { client, onFinished } = setup({}, 3)
    fireEvent.click(screen.getByRole('button', { name: 'Lo haré después' }))
    await waitFor(() => expect(onFinished).toHaveBeenCalledTimes(1))
    expect(client.complete).toHaveBeenCalledWith({ onboarding_completed: true })
  })

  it('"Empezar" saves goal name, date and target time and completes onboarding', async () => {
    const { client, onFinished } = setup({}, 3)
    fireEvent.change(screen.getByLabelText('Objetivo'), { target: { value: 'Media de Valencia' } })
    fireEvent.change(screen.getByLabelText('Fecha'), { target: { value: '2027-03-21' } })
    fireEvent.change(screen.getByLabelText('Tiempo objetivo (opcional)'), { target: { value: '1:34:59' } })
    fireEvent.click(screen.getByRole('button', { name: 'Empezar' }))
    await waitFor(() => expect(onFinished).toHaveBeenCalledTimes(1))
    expect(client.complete).toHaveBeenCalledWith({
      goal_name: 'Media de Valencia',
      goal_date: '2027-03-21',
      goal_time_s: 5699,
      onboarding_completed: true,
    })
  })

  it('blocks "Empezar" on an invalid target time', () => {
    const { client, onFinished } = setup({}, 3)
    const time = screen.getByLabelText('Tiempo objetivo (opcional)')
    fireEvent.change(time, { target: { value: '99:99' } })
    fireEvent.click(screen.getByRole('button', { name: 'Empezar' }))
    expect(time).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByText('Usa h:mm:ss o mm:ss, menos de 24 horas.')).toBeInTheDocument()
    expect(client.complete).not.toHaveBeenCalled()
    expect(onFinished).not.toHaveBeenCalled()
  })

  it('keeps the athlete on the goal step when saving fails', async () => {
    const { onFinished } = setup({ complete: vi.fn(async () => Promise.reject(new Error('rls'))) }, 3)
    fireEvent.click(screen.getByRole('button', { name: 'Empezar' }))
    const alert = await screen.findByRole('alert')
    expect(within(alert).getByText('No se pudo guardar. Inténtalo de nuevo.')).toBeInTheDocument()
    expect(onFinished).not.toHaveBeenCalled()
  })
})
