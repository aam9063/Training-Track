import { createRef } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { Button } from './Button'

describe('Button', () => {
  it('renders a non-submitting button with its label and variant tokens', () => {
    render(<Button variant="danger">Eliminar</Button>)
    const button = screen.getByRole('button', { name: 'Eliminar' })
    expect(button).toHaveAttribute('type', 'button')
    expect(button).toHaveClass('bg-danger', 'text-on-danger', 'rounded-control')
  })

  it('uses the accent-strong token for primary', () => {
    render(<Button>Guardar</Button>)
    expect(screen.getByRole('button', { name: 'Guardar' })).toHaveClass('bg-accent-strong', 'text-on-accent')
  })

  it('blocks clicks and announces busy while loading', () => {
    const onClick = vi.fn()
    render(<Button loading onClick={onClick}>Guardar</Button>)
    const button = screen.getByRole('button', { name: 'Guardar' })
    expect(button).toBeDisabled()
    expect(button).toHaveAttribute('aria-busy', 'true')
    expect(screen.getByTestId('button-spinner')).toBeInTheDocument()
    fireEvent.click(button)
    expect(onClick).not.toHaveBeenCalled()
  })

  it('forwards its ref to the native button', () => {
    const ref = createRef<HTMLButtonElement>()
    render(<Button ref={ref}>Ir</Button>)
    expect(ref.current).toBeInstanceOf(HTMLButtonElement)
  })
})
