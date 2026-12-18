import { useState } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { Tabs } from './Tabs'

const items = [
  { id: 'week', label: 'Semana' },
  { id: 'month', label: 'Mes' },
  { id: 'list', label: 'Lista' },
]

function Harness() {
  const [value, setValue] = useState('week')
  return <Tabs label="Vista del calendario" items={items} value={value} onChange={setValue} />
}

describe('Tabs', () => {
  it('exposes a named tablist with the active tab selected on the accent tile', () => {
    render(<Harness />)
    expect(screen.getByRole('tablist', { name: 'Vista del calendario' })).toBeInTheDocument()
    const week = screen.getByRole('tab', { name: 'Semana' })
    expect(week).toHaveAttribute('aria-selected', 'true')
    expect(week).toHaveAttribute('tabindex', '0')
    expect(week).toHaveClass('bg-accent-surface', 'text-accent-strong')
    expect(screen.getByRole('tab', { name: 'Mes' })).toHaveAttribute('tabindex', '-1')
  })

  it('selects on click', () => {
    render(<Harness />)
    fireEvent.click(screen.getByRole('tab', { name: 'Mes' }))
    expect(screen.getByRole('tab', { name: 'Mes' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'Semana' })).toHaveAttribute('aria-selected', 'false')
  })

  it('moves focus and selection with arrows, Home and End (wrapping)', () => {
    render(<Harness />)
    screen.getByRole('tab', { name: 'Semana' }).focus()
    expect(screen.getByRole('tab', { name: 'Semana' })).toHaveFocus()
    fireEvent.keyDown(document.activeElement as Element, { key: 'ArrowRight' })
    expect(screen.getByRole('tab', { name: 'Mes' })).toHaveFocus()
    expect(screen.getByRole('tab', { name: 'Mes' })).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(document.activeElement as Element, { key: 'End' })
    expect(screen.getByRole('tab', { name: 'Lista' })).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(document.activeElement as Element, { key: 'ArrowRight' })
    expect(screen.getByRole('tab', { name: 'Semana' })).toHaveFocus()
    fireEvent.keyDown(document.activeElement as Element, { key: 'ArrowLeft' })
    expect(screen.getByRole('tab', { name: 'Lista' })).toHaveFocus()
    fireEvent.keyDown(document.activeElement as Element, { key: 'Home' })
    expect(screen.getByRole('tab', { name: 'Semana' })).toHaveAttribute('aria-selected', 'true')
  })
})
