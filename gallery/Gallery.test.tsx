import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { TYPES } from '@/widgets/catalog'
import { Gallery } from './Gallery'
import { statesOf } from './states'

it.each(TYPES.map((type) => [type.id, type] as const))('draws a value in the %s widget at every size', (id, type) => {
  const { container } = render(<Gallery only={id} filter={(state) => state.id === 'normal'} />)
  expect(screen.queryByRole('alert')).toBeNull()
  const tiles = [...container.querySelectorAll('[data-tile]')]
  // On a tablet, on a phone and at twice the size, then one of them at four times the size.
  expect(tiles).toHaveLength(3 * type.sizes.length + (type.sizes.some((size) => size.endsWith('x1')) ? 1 : 0))
  // A switch has a word where the others have a number.
  for (const tile of tiles) expect(tile.textContent).toMatch(id === 'switch' ? /On$/ : /\d/)
})

it.each(TYPES.map((type) => [type.id, type] as const))('shows %s in every state it says it is in', (id, type) => {
  const { container } = render(<Gallery only={id} />)
  expect(screen.queryByRole('alert')).toBeNull()
  const statesIn = (row: string) =>
    [...container.querySelectorAll(`#${row} [data-state]`)].map((tile) => (tile as HTMLElement).dataset.state)
  for (const state of statesOf(type)) {
    const shown = state.id.startsWith('alarm') ? 'alarm' : state.id === 'warning' ? 'warn' : undefined
    if (shown) expect(new Set(statesIn(`${id}-${state.id}`)), state.name).toEqual(new Set([shown]))
  }
})

it('has a state of its own for each reading in an alarm zone', () => {
  const battery = TYPES.find(({ id }) => id === 'battery')!
  const alarms = statesOf(battery).filter(({ id }) => id.startsWith('alarm-'))
  expect(alarms.map(({ id }) => id)).toEqual(Object.keys(battery.slots).map((slot) => `alarm-${slot}`))
})
