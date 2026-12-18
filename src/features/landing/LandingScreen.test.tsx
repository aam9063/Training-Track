import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { LocaleProvider } from '../../shared/i18n'
import { LandingScreen } from './LandingScreen'

function renderLanding() {
  return render(
    <MemoryRouter>
      <LocaleProvider storage={null}>
        <LandingScreen />
      </LocaleProvider>
    </MemoryRouter>,
  )
}

describe('LandingScreen', () => {
  it('shows the headline and both entry actions', () => {
    renderLanding()
    const heading = screen.getByRole('heading', { level: 1 })
    expect(heading.textContent).toContain('Entrena con datos')
    const links = screen.getAllByRole('link').map((link) => link.getAttribute('href'))
    expect(links.filter((href) => href === '/register').length).toBeGreaterThan(0)
    expect(links).toContain('/login')
  })

  it('states the product is free with usage limits and never mentions pricing tiers', () => {
    renderLanding()
    expect(screen.getByText('Gratis, con límites de uso')).toBeTruthy()
    expect(screen.queryByText(/premium/i)).toBeNull()
    expect(screen.queryByText(/#pricing/)).toBeNull()
  })

  it('explains that Strava is display only and never sent to the AI', () => {
    renderLanding()
    expect(screen.getByText(/Strava es solo visualización/i)).toBeTruthy()
  })
})
