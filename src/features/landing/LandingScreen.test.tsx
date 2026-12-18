import { render, screen, within } from '@testing-library/react'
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
  it('shows the v2 headline', () => {
    renderLanding()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Tu entrenador cabe en un chat.')
  })

  it('makes account creation the primary hero action (terracotta, to /register) and login the outlined one', () => {
    renderLanding()
    const main = screen.getByRole('main')
    const primary = within(main).getByRole('link', { name: 'Crear cuenta' })
    expect(primary).toHaveAttribute('href', '/register')
    expect(primary).toHaveClass('bg-terracotta', 'text-on-terracotta')
    const secondary = within(main).getByRole('link', { name: 'Ya tengo cuenta' })
    expect(secondary).toHaveAttribute('href', '/login')
    expect(secondary).toHaveClass('border-ink')
    expect(screen.getByText('Gratis con límites de uso. Para corredores, ciclistas y triatletas.')).toBeInTheDocument()
  })

  it('never offers Strava as a call to action', () => {
    renderLanding()
    for (const link of screen.getAllByRole('link')) {
      expect(link.textContent ?? '').not.toMatch(/strava/i)
    }
  })

  it('states in the dark sources band that Strava is display only and never sent to the AI', () => {
    renderLanding()
    const band = screen.getByRole('region', { name: 'Tus datos ya están en algún sitio' })
    expect(band).toHaveClass('bg-forest', 'text-on-forest')
    expect(within(band).getByText('Strava')).toBeInTheDocument()
    expect(within(band).getByText(/Solo se muestra: nunca se envía a la IA\./)).toBeInTheDocument()
    expect(within(band).getByText('intervals.icu')).toBeInTheDocument()
    expect(within(band).getByText('No tenemos conexión directa con Garmin Connect ni con COROS.')).toBeInTheDocument()
  })

  it('lists what the assistant does and does not do', () => {
    renderLanding()
    const scope = screen.getByRole('region', { name: 'Lo que hace el asistente, y lo que no' })
    expect(within(scope).getAllByRole('listitem')).toHaveLength(8)
    expect(within(scope).getByText('Publicar nada en tu Strava.')).toBeInTheDocument()
  })

  it('renders the five-question FAQ accordion', () => {
    renderLanding()
    const faq = screen.getByRole('region', { name: 'Preguntas' })
    expect(faq.querySelectorAll('details')).toHaveLength(5)
    expect(within(faq).getByText('¿Cuánto cuesta?')).toBeInTheDocument()
    expect(within(faq).getByText('¿Puedo borrar mi cuenta?')).toBeInTheDocument()
  })

  it('closes with the CTA band to /register and the footer line', () => {
    renderLanding()
    const cta = screen.getByRole('region', { name: 'Conecta tu cuenta y pregunta por tu último entreno.' })
    expect(within(cta).getByRole('link', { name: 'Empezar gratis' })).toHaveAttribute('href', '/register')
    expect(screen.getByText('© 2026 TrainingTrack · Compatible con Strava e intervals.icu')).toBeInTheDocument()
    const footer = screen.getByRole('navigation', { name: 'Pie de página' })
    expect(within(footer).getByRole('link', { name: 'Privacidad' })).toHaveAttribute('href', '/privacidad')
    expect(within(footer).getByRole('link', { name: 'Términos' })).toHaveAttribute('href', '/terminos-y-condiciones')
  })

  it('uses the green logo, never a blue logo file', () => {
    const { container } = renderLanding()
    const sources = Array.from(container.querySelectorAll('img')).map((img) => img.getAttribute('src'))
    expect(sources).toContain('/img/logo-user.png')
    expect(sources.every((src) => src === '/img/logo-user.png' || src === '/img/logo-user-dark.png')).toBe(true)
  })
})
