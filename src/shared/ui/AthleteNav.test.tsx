import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'
import AthleteBottomNav from '../../components/athlete/AthleteBottomNav'
import AthleteSidebar from '../../components/athlete/AthleteSidebar'
import { ThemeProvider } from '../../contexts/ThemeContext'
import { LocaleProvider } from '../i18n'

function renderShell(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ThemeProvider>
        <LocaleProvider storage={null}>
          <AthleteSidebar />
          <AthleteBottomNav />
        </LocaleProvider>
      </ThemeProvider>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  window.localStorage.setItem('theme', 'light')
})

describe('athlete shell navigation', () => {
  it('has exactly Chat, Calendario and Perfil in both the rail and the bottom bar', () => {
    renderShell('/athlete/chat')
    const navs = screen.getAllByRole('navigation', { name: 'Navegación principal' })
    expect(navs).toHaveLength(2)
    for (const nav of navs) {
      const links = within(nav).getAllByRole('link')
      expect(links.map((l) => [l.textContent, l.getAttribute('href')])).toEqual([
        ['Chat', '/athlete/chat'],
        ['Calendario', '/athlete/calendar'],
        ['Perfil', '/athlete/profile'],
      ])
    }
  })

  it('marks the current tab as active', () => {
    renderShell('/athlete/profile')
    for (const nav of screen.getAllByRole('navigation', { name: 'Navegación principal' })) {
      const active = within(nav).getByRole('link', { name: 'Perfil' })
      expect(active).toHaveAttribute('aria-current', 'page')
      expect(active).toHaveClass('bg-accent-surface', 'text-ink')
      expect(within(nav).getByRole('link', { name: 'Chat' })).not.toHaveAttribute('aria-current')
    }
  })

  it('links the green logo to the calendar and never uses a blue logo file', () => {
    const { container } = renderShell('/athlete/chat')
    expect(screen.getByRole('link', { name: 'TrainingTrack, ir al calendario' })).toHaveAttribute('href', '/athlete/calendar')
    const sources = Array.from(container.querySelectorAll('img')).map((img) => img.getAttribute('src'))
    expect(sources).toEqual(['/img/logo-user.png', '/img/logo-user-dark.png'])
  })

  it('toggles the theme from the rail footer', () => {
    renderShell('/athlete/chat')
    fireEvent.click(screen.getByRole('button', { name: 'Activar modo oscuro' }))
    expect(document.documentElement).toHaveClass('dark')
    expect(screen.getByRole('button', { name: 'Activar modo claro' })).toBeInTheDocument()
  })
})
