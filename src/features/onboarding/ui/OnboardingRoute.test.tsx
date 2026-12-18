import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LocaleProvider } from '../../../shared/i18n'

const auth = vi.hoisted(() => ({ value: { profile: null as unknown, updateAthleteProfile: async () => ({ error: null }) } }))

vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => auth.value }))
vi.mock('../../profile', () => ({ supabaseProfileClient: () => ({ startConnect: async () => 'https://example.test' }) }))

const { default: OnboardingRoute } = await import('./OnboardingRoute')

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <LocaleProvider storage={null}>
        <Routes>
          <Route path="/athlete/welcome" element={<OnboardingRoute />} />
          <Route path="/athlete/calendar" element={<p>calendario</p>} />
        </Routes>
      </LocaleProvider>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  auth.value = { profile: null, updateAthleteProfile: async () => ({ error: null }) }
})

describe('OnboardingRoute', () => {
  it('redirects athletes who already completed onboarding to the calendar', () => {
    auth.value = { ...auth.value, profile: { athlete: { onboarding_completed: true } } }
    renderAt('/athlete/welcome')
    expect(screen.getByText('calendario')).toBeInTheDocument()
  })

  it('shows step 1 to athletes who have not completed it', () => {
    auth.value = { ...auth.value, profile: { athlete: { onboarding_completed: false } } }
    renderAt('/athlete/welcome')
    expect(screen.getByText('Paso 1 de 3')).toBeInTheDocument()
  })

  it('resumes at the step in ?step=', () => {
    renderAt('/athlete/welcome?step=2')
    expect(screen.getByText('Paso 2 de 3')).toBeInTheDocument()
  })
})
