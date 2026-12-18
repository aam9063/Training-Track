import { render, screen } from '@testing-library/react'
import { Field } from './Field'

describe('Field', () => {
  it('links the label to an input and describes it with the hint', () => {
    render(<Field label="Peso (kg)" hint="Solo para calcular la carga" type="number" />)
    const input = screen.getByLabelText('Peso (kg)')
    expect(input.tagName).toBe('INPUT')
    expect(input).toHaveAccessibleDescription('Solo para calcular la carga')
    expect(input).not.toHaveAttribute('aria-invalid')
  })

  it('wires the error text through aria-describedby and marks the control invalid', () => {
    render(<Field label="FTP" hint="Vatios" error="Introduce un número entre 50 y 600" />)
    const input = screen.getByLabelText('FTP')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveAccessibleDescription('Introduce un número entre 50 y 600')
    expect(screen.queryByText('Vatios')).not.toBeInTheDocument()
  })

  it('renders a textarea', () => {
    render(<Field as="textarea" label="Notas" />)
    expect(screen.getByRole('textbox', { name: 'Notas' }).tagName).toBe('TEXTAREA')
  })

  it('renders a select with its options', () => {
    render(
      <Field as="select" label="Deporte" defaultValue="run">
        <option value="run">Carrera</option>
        <option value="ride">Ciclismo</option>
      </Field>,
    )
    const select = screen.getByRole('combobox', { name: 'Deporte' })
    expect(select).toHaveValue('run')
    expect(screen.getAllByRole('option')).toHaveLength(2)
  })
})
