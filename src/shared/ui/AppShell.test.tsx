import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { FiCalendar, FiMessageSquare, FiUser } from 'react-icons/fi'
import { AppBottomBar, AppRail, AppShell } from './AppShell'

const items = [
  { to: '/athlete/chat', label: 'Chat', icon: FiMessageSquare, badge: 3 },
  { to: '/athlete/calendar', label: 'Calendario', icon: FiCalendar },
  { to: '/athlete/profile', label: 'Perfil', icon: FiUser },
]

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppShell
        rail={<AppRail brand={<a href="/">TrainingTrack</a>} items={items} footer={<button type="button">Modo oscuro</button>} />}
        bottomBar={<AppBottomBar items={items} label="Pestañas" />}
        mobileHeader={<header>Cabecera móvil</header>}
        topBar={<div>Barra superior</div>}
      >
        <h1>Contenido</h1>
      </AppShell>
    </MemoryRouter>,
  )
}

describe('AppShell', () => {
  it('renders the rail and the bottom bar as named navigation landmarks with icon + label links', () => {
    renderAt('/athlete/chat')
    const rail = screen.getByRole('navigation', { name: 'Navegación principal' })
    const bar = screen.getByRole('navigation', { name: 'Pestañas' })
    for (const nav of [rail, bar]) {
      expect(within(nav).getAllByRole('link')).toHaveLength(3)
      const link = within(nav).getByRole('link', { name: 'Calendario' })
      expect(link).toHaveAttribute('href', '/athlete/calendar')
      expect(link.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
    }
  })

  it('marks the active route (prefix match) with aria-current and the accent-surface tile', () => {
    renderAt('/athlete/calendar/week')
    for (const nav of screen.getAllByRole('navigation')) {
      const active = within(nav).getByRole('link', { name: 'Calendario' })
      expect(active).toHaveAttribute('aria-current', 'page')
      expect(active).toHaveClass('bg-accent-surface', 'text-accent-strong', 'rounded-nav')
      const idle = within(nav).getByRole('link', { name: 'Perfil' })
      expect(idle).not.toHaveAttribute('aria-current')
      expect(idle).toHaveClass('text-ink-muted')
    }
  })

  it('announces unread badges in the link name', () => {
    renderAt('/athlete/profile')
    const rail = screen.getByRole('navigation', { name: 'Navegación principal' })
    expect(within(rail).getByRole('link', { name: 'Chat, 3 sin leer' })).toBeInTheDocument()
  })

  it('floats the rail and bar with the scene shadow and the safe-area inset', () => {
    renderAt('/athlete/chat')
    const rail = screen.getByRole('complementary')
    expect(rail).toHaveClass('w-[84px]', 'rounded-panel', 'shadow-scene', 'bg-surface')
    const bar = screen.getByRole('navigation', { name: 'Pestañas' })
    expect(bar).toHaveClass('inset-x-[14px]', 'bottom-[calc(14px+env(safe-area-inset-bottom))]', 'rounded-panel', 'shadow-scene')
  })

  it('renders brand, rail footer, headers and the content in the main landmark', () => {
    renderAt('/athlete/chat')
    expect(screen.getByRole('link', { name: 'TrainingTrack' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Modo oscuro' })).toBeInTheDocument()
    expect(screen.getByText('Barra superior')).toBeInTheDocument()
    expect(screen.getByText('Cabecera móvil')).toBeInTheDocument()
    expect(within(screen.getByRole('main')).getByRole('heading', { name: 'Contenido' })).toBeInTheDocument()
  })

  it('matches exactly when end is set', () => {
    render(
      <MemoryRouter initialEntries={['/athlete/dashboard/x']}>
        <AppBottomBar items={[{ to: '/athlete/dashboard', label: 'Inicio', icon: FiUser, end: true }]} />
      </MemoryRouter>,
    )
    expect(screen.getByRole('link', { name: 'Inicio' })).not.toHaveAttribute('aria-current')
  })
})
