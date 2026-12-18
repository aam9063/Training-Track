import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { FiCalendar, FiMessageCircle, FiUser } from 'react-icons/fi'
import { AppBottomBar, AppRail, AppShell } from './AppShell'

const items = [
  { to: '/athlete/chat', label: 'Chat', icon: FiMessageCircle },
  { to: '/athlete/calendar', label: 'Calendario', icon: FiCalendar },
  { to: '/athlete/profile', label: 'Perfil', icon: FiUser },
]

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppShell
        rail={<AppRail label="Navegación principal" brand={<a href="/">TrainingTrack</a>} items={items} footer={<button type="button">Modo oscuro</button>} />}
        bottomBar={<AppBottomBar items={items} label="Pestañas" />}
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

  it('marks the active route (prefix match) with aria-current and the mint rounded-16 tile in ink', () => {
    renderAt('/athlete/calendar/week')
    for (const nav of screen.getAllByRole('navigation')) {
      const active = within(nav).getByRole('link', { name: 'Calendario' })
      expect(active).toHaveAttribute('aria-current', 'page')
      expect(active).toHaveClass('bg-accent-surface', 'text-ink', 'rounded-tile')
      const idle = within(nav).getByRole('link', { name: 'Perfil' })
      expect(idle).not.toHaveAttribute('aria-current')
      expect(idle).toHaveClass('text-ink-muted')
      expect(idle).not.toHaveClass('bg-accent-surface')
    }
  })

  it('floats a white 84 px rail inset 12 px and a fully rounded bottom bar inset 16 px above the safe area', () => {
    renderAt('/athlete/chat')
    const rail = screen.getByRole('complementary')
    expect(rail).toHaveClass('w-[84px]', 'inset-y-3', 'left-3', 'rounded-panel', 'shadow-scene', 'bg-surface')
    const bar = screen.getByRole('navigation', { name: 'Pestañas' })
    expect(bar).toHaveClass('inset-x-4', 'bottom-[calc(16px+env(safe-area-inset-bottom))]', 'rounded-full', 'bg-surface', 'shadow-scene')
  })

  it('renders brand and rail footer, and the content in the main landmark without a top bar', () => {
    renderAt('/athlete/chat')
    expect(screen.getByRole('link', { name: 'TrainingTrack' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Modo oscuro' })).toBeInTheDocument()
    expect(screen.queryByRole('banner')).toBeNull()
    expect(within(screen.getByRole('main')).getByRole('heading', { name: 'Contenido' })).toBeInTheDocument()
  })

  it('matches exactly when end is set', () => {
    render(
      <MemoryRouter initialEntries={['/athlete/chat/x']}>
        <AppBottomBar label="Pestañas" items={[{ to: '/athlete/chat', label: 'Chat', icon: FiUser, end: true }]} />
      </MemoryRouter>,
    )
    expect(screen.getByRole('link', { name: 'Chat' })).not.toHaveAttribute('aria-current')
  })
})
