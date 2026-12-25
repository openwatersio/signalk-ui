import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { TYPES } from '@/widgets/catalog'
import { Gallery } from './Gallery'
import { statesOf } from './states'

it.each(TYPES.map((type) => [type.id, type] as const))('draws a value in the %s widget at every size', (id, type) => {
  const { container } = render(<Gallery only={id} filter={(state) => state.id === 'normal'} />)
  expect(screen.queryByRole('alert')).toBeNull()
  const tiles = [...container.querySelectorAll('[data-tile]')]
  expect(tiles).toHaveLength(2 * type.sizes.length)
  for (const tile of tiles) expect(tile.textContent).toMatch(/\d/)
})

it('has a state of its own for each reading in an alarm zone', () => {
  const battery = TYPES.find(({ id }) => id === 'battery')!
  const alarms = statesOf(battery).filter(({ id }) => id.startsWith('alarm-'))
  expect(alarms.map(({ id }) => id)).toEqual(Object.keys(battery.slots).map((slot) => `alarm-${slot}`))
})
