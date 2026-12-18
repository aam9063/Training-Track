import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LocaleProvider } from '../../shared/i18n'
import InstallPrompt from './InstallPrompt'

function renderPrompt() {
  return render(
    <LocaleProvider storage={null}>
      <InstallPrompt />
    </LocaleProvider>,
  )
}

beforeEach(() => {
  window.localStorage.clear()
})

describe('InstallPrompt', () => {
  it('explains Share -> Add to Home Screen on iOS Safari', () => {
    vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1')
    renderPrompt()
    expect(screen.getByText('Instala TrainingTrack')).toBeTruthy()
    expect(screen.getByText(/Añadir a pantalla de inicio/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(screen.queryByText('Instala TrainingTrack')).toBeNull()
    vi.restoreAllMocks()
  })

  it('uses the native install prompt on Android and hides after installing', () => {
    vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Linux; Android 14) Chrome/131 Mobile Safari/537.36')
    renderPrompt()
    expect(screen.queryByText('Instala TrainingTrack')).toBeNull()

    const event = new Event('beforeinstallprompt') as Event & { prompt: () => Promise<void> }
    event.prompt = vi.fn(async () => {})
    window.dispatchEvent(event)
    return screen.findByText('Instala TrainingTrack').then(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Instalar' }))
      expect(event.prompt).toHaveBeenCalled()
      expect(screen.queryByText('Instala TrainingTrack')).toBeNull()
      vi.restoreAllMocks()
    })
  })
})
