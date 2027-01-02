import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { expect, it } from 'vitest'
import { Row } from './Card'

const row = (action?: string) => (
  <MemoryRouter>
    <Row title="Electrical" to="/electrical" action={action && <button>{action}</button>} chevron />
  </MemoryRouter>
)
const chevrons = () => document.querySelectorAll('.lucide-chevron-right').length

it('keeps one chevron and the same link when an action comes and goes', () => {
  const { rerender } = render(row())
  const link = screen.getByRole('link')
  expect(chevrons()).toBe(1)
  rerender(row('Warning'))
  expect(screen.getByRole('button')).toBeTruthy()
  expect(chevrons()).toBe(1)
  expect(screen.getByRole('link')).toBe(link)
  rerender(row())
  expect(chevrons()).toBe(1)
  expect(screen.getByRole('link')).toBe(link)
})

it('shows the chevron after a button of its own', () => {
  render(
    <MemoryRouter>
      <Row title="NMEA 2000" to="/settings/connections/n2k" action={<button>Enabled</button>} />
    </MemoryRouter>
  )
  const chevron = document.querySelector('.lucide-chevron-right')!
  expect(chevrons()).toBe(1)
  expect(screen.getByRole('button').compareDocumentPosition(chevron) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
})
