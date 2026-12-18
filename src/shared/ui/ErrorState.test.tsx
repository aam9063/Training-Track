import { fireEvent, render, screen } from '@testing-library/react'
import { ErrorState } from './ErrorState'

describe('ErrorState', () => {
  it('is announced as an alert with the problem and the recovery', () => {
    render(<ErrorState title="No se pudo cargar el calendario" description="Revisa la conexión y vuelve a intentarlo." />)
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('No se pudo cargar el calendario')
    expect(alert).toHaveTextContent('Revisa la conexión y vuelve a intentarlo.')
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('calls onRetry from the retry button', () => {
    const onRetry = vi.fn()
    render(<ErrorState title="Error" onRetry={onRetry} />)
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(onRetry).toHaveBeenCalledTimes(1)
  })

  it('disables the retry button while retrying', () => {
    render(<ErrorState title="Error" onRetry={() => {}} retrying retryLabel="Volver a cargar" />)
    expect(screen.getByRole('button', { name: 'Volver a cargar' })).toBeDisabled()
  })
})
