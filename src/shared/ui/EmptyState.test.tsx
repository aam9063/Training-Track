import { render, screen } from '@testing-library/react'
import { FiCalendar } from 'react-icons/fi'
import { Button } from './Button'
import { EmptyState } from './EmptyState'

describe('EmptyState', () => {
  it('renders title, description, decorative icon and action', () => {
    const { container } = render(
      <EmptyState
        icon={FiCalendar}
        title="Aún no hay sesiones esta semana"
        description="Pide un plan en el chat o añade una sesión."
        action={<Button>Crear plan</Button>}
      />,
    )
    expect(screen.getByRole('heading', { level: 2, name: 'Aún no hay sesiones esta semana' })).toBeInTheDocument()
    expect(screen.getByText('Pide un plan en el chat o añade una sesión.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Crear plan' })).toBeInTheDocument()
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
  })

  it('supports an h3 title', () => {
    render(<EmptyState title="Sin análisis" headingLevel={3} />)
    expect(screen.getByRole('heading', { level: 3, name: 'Sin análisis' })).toBeInTheDocument()
  })
})
