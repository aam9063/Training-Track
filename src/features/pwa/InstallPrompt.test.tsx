import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LocaleProvider } from '../../shared/i18n'
import InstallPrompt from './InstallPrompt'

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1'
const ANDROID = 'Mozilla/5.0 (Linux; Android 14) Chrome/131 Mobile Safari/537.36'

function renderPrompt(path = '/athlete/chat') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <LocaleProvider storage={null}>
        <InstallPrompt />
      </LocaleProvider>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  window.localStorage.clear()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('InstallPrompt', () => {
  it('shows the iOS bottom sheet with the three numbered steps over a dimmed overlay', () => {
    vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(IPHONE)
    renderPrompt()
    const sheet = screen.getByRole('dialog', { name: 'Tenla a mano en tu iPhone' })
    expect(sheet).toHaveAttribute('aria-modal', 'true')
    expect(within(sheet).getByText('Instalada se abre a pantalla completa y puede avisarte de la sesión del día.')).toBeInTheDocument()
    const steps = within(sheet).getAllByRole('listitem')
    expect(steps).toHaveLength(3)
    expect(steps[0]).toHaveTextContent('1Toca Compartir en Safari')
    expect(within(steps[0]!).getByText('Compartir').tagName).toBe('STRONG')
    expect(steps[1]).toHaveTextContent('2Elige Añadir a pantalla de inicio')
    expect(steps[2]).toHaveTextContent('3Ábrela desde el icono nuevo')
    expect(screen.getByTestId('install-overlay')).toHaveClass('bg-overlay')
    expect(within(sheet).getByRole('button', { name: 'Ahora no' })).toBeInTheDocument()
    expect(within(sheet).getByRole('button', { name: 'Entendido' })).toHaveClass('bg-accent-strong')
  })

  it.each(['Ahora no', 'Entendido'])('hides for good after "%s"', (label) => {
    vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(IPHONE)
    const { unmount } = renderPrompt()
    fireEvent.click(screen.getByRole('button', { name: label }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(window.localStorage.getItem('tt.install.dismissed')).toBe('1')
    unmount()
    renderPrompt()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('closes on Escape', () => {
    vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(IPHONE)
    renderPrompt()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('stays out of the public pages and the onboarding flow', () => {
    vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(IPHONE)
    const { unmount } = renderPrompt('/')
    expect(screen.queryByRole('dialog')).toBeNull()
    unmount()
    renderPrompt('/athlete/welcome')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('uses the native install prompt on Android and hides after installing', async () => {
    vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(ANDROID)
    renderPrompt()
    expect(screen.queryByRole('dialog')).toBeNull()

    const event = new Event('beforeinstallprompt') as Event & { prompt: () => Promise<void> }
    event.prompt = vi.fn(async () => {})
    window.dispatchEvent(event)
    const sheet = await screen.findByRole('dialog', { name: 'Instala TrainingTrack' })
    expect(within(sheet).queryByRole('listitem')).toBeNull()
    fireEvent.click(within(sheet).getByRole('button', { name: 'Instalar' }))
    expect(event.prompt).toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
