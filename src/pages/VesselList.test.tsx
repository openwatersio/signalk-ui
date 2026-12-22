import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { expect, it, vi } from 'vitest'
import type { Position, Vessel } from '@/data/vessels'
import { VesselList } from './VesselList'

vi.mock('@/data/useBoatData', () => ({ useDistance: () => (meters: number) => `${meters} m` }))

const many = Array.from({ length: 450 }, (_, i): Vessel => {
  const number = String(i).padStart(3, '0')
  return { context: `vessels.${number}`, kind: 'vessels', name: `Boat ${number}`, heardAt: 0 }
})
const list = (query: string, vessels = many, from?: Position) => (
  <QueryClientProvider client={new QueryClient()}>
    <MemoryRouter>
      <VesselList vessels={vessels} from={from} query={query} />
    </MemoryRouter>
  </QueryClientProvider>
)

/** Looking them up by role takes seconds with this many. */
const links = () => [...document.querySelectorAll('a')]

it('shows a long list a part at a time, and searches all of it', async () => {
  const { rerender } = render(list(''))
  expect(links()).toHaveLength(200)
  await userEvent.click(screen.getByText('Show more'))
  expect(links()).toHaveLength(400)
  expect(screen.getByText(/^50 more/)).toBeTruthy()
  rerender(list('boat 449'))
  expect(links()).toHaveLength(1)
  expect(screen.queryByText('Show more')).toBeNull()
})

it('holds the order once settled, and still shows a close one heard later', () => {
  vi.useFakeTimers()
  const at = (vessel: Vessel, latitude: number) => ({ ...vessel, position: { latitude, longitude: 0 } })
  const here = { latitude: 0, longitude: 0 }
  const spread = many.map((vessel, i) => at(vessel, 1 + i / 100))
  const names = () => links().map((link) => link.textContent.slice(0, 8))
  const { rerender } = render(list('', spread, here))
  act(() => vi.advanceTimersByTime(4000))
  // Another comes closest, and a new one is closer still.
  const later = [
    ...spread.with(5, at(many[5]!, 0.5)),
    at({ ...many[0]!, context: 'vessels.new', name: 'Boat new' }, 0.1)
  ]
  rerender(list('', later, here))
  expect(names().slice(0, 6)).toEqual(['Boat 000', 'Boat 001', 'Boat 002', 'Boat 003', 'Boat 004', 'Boat 005'])
  // Nothing already on screen makes way for it.
  expect(names()).toHaveLength(201)
  expect(names().at(-1)).toBe('Boat new')
  // Losing your own position moves nothing either.
  rerender(list('', later))
  expect(names()).toHaveLength(200)
  expect(names().at(-1)).toBe('Boat 199')
  vi.useRealTimers()
})
