import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { Item } from '@/data/model'
import { Widget } from './Widget'

const CHARGE = 'electrical.batteries.house.capacity.stateOfCharge'
const contextOf = (...items: object[]) => ({
  byPath: new Map(items.map((item) => [(item as Item).path, { values: {}, ...item } as Item]))
})
const draw = (...items: object[]) =>
  render(
    <Widget
      item={{ type: 'widget', id: 'b', widget: 'battery', root: 'electrical.batteries.house', size: '1x1' }}
      context={contextOf(...items)}
    />
  )

describe('a battery that reports only its charge', () => {
  it('has a bar', () => {
    draw({ path: CHARGE, value: 0.82, meta: { units: 'ratio' } })
    const fill = screen.getByRole('presentation').firstElementChild as HTMLElement
    expect(fill.style.width).toBe('82%')
  })

  it('has no bar without a range, since an empty one would read as an empty battery', () => {
    draw({ path: CHARGE, value: 0.82 })
    screen.getByText('0.82')
    expect(screen.queryByRole('presentation')).toBeNull()
  })

  it('has no bar without a range when the charge is unknown either', () => {
    draw({ path: CHARGE, value: null })
    screen.getByText('—')
    expect(screen.queryByRole('presentation')).toBeNull()
  })

  it('keeps an empty bar beside a charge the boat stopped sending', () => {
    draw({ path: CHARGE, value: null, meta: { units: 'ratio' }, timedOut: true })
    expect(screen.getByRole('presentation').childElementCount).toBe(0)
  })
})

it('says so when the boat reports nothing about the battery', () => {
  draw()
  screen.getByText('Not reported right now')
})

it('names the unit and the reading under a number that takes the main one’s place', () => {
  const COOLANT = 'propulsion.port.coolantTemperature'
  render(
    <Widget
      item={{ type: 'widget', id: 'e', widget: 'engine', root: 'propulsion.port', size: '2x2' }}
      context={contextOf({ path: COOLANT, value: 355, meta: { units: 'K' } })}
    />
  )
  screen.getByText('355')
  screen.getByText('Coolant K')
})
