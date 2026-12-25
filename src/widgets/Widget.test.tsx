import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { Item } from '@/data/model'
import { describe as say, Widget } from './Widget'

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

describe('a charger', () => {
  const at = 'electrical.chargers.shore'
  const charger = (size: '1x1' | '2x1', ...items: object[]) =>
    render(
      <Widget item={{ type: 'widget', id: 'c', widget: 'charger', root: at, size }} context={contextOf(...items)} />
    )
  const VOLTAGE = { path: `${at}.voltage`, value: 14.4, meta: { units: 'V' } }
  const CURRENT = { path: `${at}.current`, value: -112.4, meta: { units: 'A' } }
  const HOT = {
    path: `${at}.temperature`,
    value: 370,
    meta: { units: 'K', zones: [{ lower: 360, state: 'alarm' }] }
  }

  it('shows voltage and current in numbers of one size, whatever their lengths', () => {
    for (const size of ['1x1', '2x1'] as const) {
      const { unmount } = charger(size, VOLTAGE, CURRENT)
      const sizeOf = (text: string) => screen.getByText(text).style.fontSize
      expect(sizeOf('14.4')).not.toBe('')
      expect(sizeOf('14.4')).toBe(sizeOf('-112.4'))
      unmount()
    }
  })

  it('shows a temperature in an alarm zone', () => {
    charger('2x1', VOLTAGE, CURRENT, HOT)
    screen.getByText('14.4')
    screen.getByText('370')
    expect(screen.queryByText('-112.4')).toBeNull()
  })
})

describe('a solar charger that reports more than fits', () => {
  const solar = {
    type: 'widget',
    id: 's',
    widget: 'solar-charger',
    root: 'electrical.solar.main',
    size: '2x1'
  } as const
  const context = contextOf(
    { path: 'electrical.solar.main.panelPower', value: 186, meta: { units: 'W' } },
    { path: 'electrical.solar.main.current', value: 13, meta: { units: 'A' } },
    { path: 'electrical.solar.main.voltage', value: 14, meta: { units: 'V' } },
    {
      path: 'electrical.solar.main.panelVoltage',
      value: 60,
      meta: { units: 'V', zones: [{ lower: 50, state: 'alarm' }] }
    }
  )

  it('shows the reading in an alarm zone', () => {
    render(<Widget item={solar} context={context} />)
    screen.getByText('60')
    screen.getByText('Panel')
    expect(screen.queryByText('Battery')).toBeNull()
  })

  it('says which voltage is which', () => {
    expect(say(solar, context).text).toBe('186 W, 13 A, Battery 14 V, Panel 60 V, alarm')
  })
})
