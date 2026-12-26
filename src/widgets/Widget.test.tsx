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

  it('opens a reading it draws when an alarm takes the first one’s place', () => {
    const high = { ...CURRENT, meta: { units: 'A', zones: [{ upper: -100, state: 'warn' }] } }
    const item = { type: 'widget', id: 'c', widget: 'charger', root: at, size: '2x1' } as const
    expect(say(item, contextOf(VOLTAGE, CURRENT)).opens?.path).toBe(VOLTAGE.path)
    expect(say(item, contextOf(VOLTAGE, high, HOT)).opens?.path).toBe(CURRENT.path)
  })
})

describe('the mark of an alarm zone', () => {
  const marksFor = (state: string) => {
    const { container, unmount } = draw({
      path: CHARGE,
      value: 0.1,
      meta: { units: 'ratio', zones: [{ upper: 0.2, state }] }
    })
    const marks = [...container.querySelectorAll('[data-mark]')].map((mark) => mark.innerHTML)
    unmount()
    return marks
  }

  it('is one shape for each level, so none is told by its color alone', () => {
    const shapes = ['alert', 'warn', 'alarm', 'emergency'].map(marksFor)
    for (const marks of shapes) expect(marks).toHaveLength(1)
    expect(new Set(shapes.flat()).size).toBe(4)
  })

  it('is one for the whole widget, for the most serious of its values', () => {
    const { container } = draw(
      { path: CHARGE, value: 0.1, meta: { units: 'ratio', zones: [{ upper: 0.2, state: 'warn' }] } },
      {
        path: 'electrical.batteries.house.voltage',
        value: 10,
        meta: { units: 'V', zones: [{ upper: 11, state: 'alarm' }] }
      }
    )
    const marks = [...container.querySelectorAll('[data-mark]')]
    expect(marks.map((mark) => mark.getAttribute('data-mark'))).toEqual(['alarm'])
  })

  it('is said in words, with what the zone says', () => {
    const item = {
      type: 'widget',
      id: 'n',
      widget: 'number',
      paths: { value: { path: 'depth' } }
    } as const
    const depth = (state: string, message?: string) =>
      say(item, contextOf({ path: 'depth', value: 2, meta: { units: 'm', zones: [{ upper: 3, state, message }] } }))
        .text
    expect(depth('warn')).toBe('2 m, Warning')
    expect(depth('emergency', 'Shallow')).toBe('2 m, Emergency, Shallow')
    expect(depth('normal', 'Deep enough')).toBe('2 m')
  })

  it('is not on a value that is fine', () => {
    for (const state of ['normal', 'nominal']) expect(marksFor(state)).toEqual([])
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
    expect(say(solar, context).text).toBe('186 W, 13 A, Battery 14 V, Panel 60 V, Alarm')
  })
})

describe('a widget with nothing to show', () => {
  it.each([
    ['engine', 'Choose an engine'],
    ['alternator', 'Choose an alternator'],
    ['solar-charger', 'Choose a solar charger'],
    ['number', 'Choose a value']
  ])('says what to choose for %s', (widget, said) => {
    render(<Widget item={{ type: 'widget', id: 'w', widget, size: '2x1' }} context={contextOf()} />)
    screen.getByText(said)
  })

  it('keeps the unit beside a dash, whether the boat chose one to show or not', () => {
    const at = 'electrical.chargers.shore'
    const item = { type: 'widget', id: 'c', widget: 'charger', root: at, size: '2x1' } as const
    const context = contextOf(
      { path: `${at}.voltage`, value: null, meta: { units: 'V' } },
      { path: `${at}.current`, value: null, meta: { units: 'A', displayUnits: { formula: 'value', symbol: 'amp' } } }
    )
    render(<Widget item={item} context={context} />)
    screen.getByText('V')
    screen.getByText('amp')
  })
})

describe('a tank', () => {
  const tank = { type: 'widget', id: 't', widget: 'tank', root: 'tanks.fuel.0', size: '2x1' } as const
  const liters = (path: string, value: number, more: object = {}) => ({
    path: `tanks.fuel.0.${path}`,
    value,
    meta: { units: 'm3', displayUnits: { formula: 'value * 1000', symbol: 'L', displayFormat: '0' }, ...more }
  })
  const level = {
    path: 'tanks.fuel.0.currentLevel',
    value: 0.62,
    meta: { units: 'ratio', displayUnits: { formula: 'value * 100', symbol: '%', displayFormat: '0' } }
  }
  const volume = liters('currentVolume', 0.124)
  const capacity = liters('capacity', 0.2)

  it.each([
    ['both', [level, volume, capacity], '124 L of 200 L', '62%, 124 L of 200 L'],
    ['only its volume', [level, volume], '124 L', '62%, 124 L'],
    ['only its capacity', [level, capacity], 'Capacity 200 L', '62%, Capacity 200 L'],
    ['no level', [volume, capacity], 'of 200 L', '124 L of 200 L']
  ])('says how much it holds with %s', (_, items, drawn, said) => {
    const context = contextOf(...items)
    render(<Widget item={tank} context={context} />)
    screen.getByText(drawn)
    expect(say(tank, context).text).toBe(said)
  })

  it('names both units where someone chose different ones', () => {
    const gallons = liters('capacity', 0.2, {
      displayUnits: { formula: 'value * 264.172', symbol: 'gal', displayFormat: '0' }
    })
    render(<Widget item={tank} context={contextOf(volume, gallons)} />)
    screen.getByText('L of 53 gal')
  })

  it('colors its volume in an alarm zone', () => {
    const low = liters('currentVolume', 0.024, { zones: [{ upper: 0.03, state: 'alarm' }] })
    render(<Widget item={tank} context={contextOf(level, low, capacity)} />)
    expect(screen.getByText('24 L of 200 L').style.color).toBe('var(--destructive)')
  })

  it('colors its capacity in an alarm zone, under a volume that is fine', () => {
    const wrong = liters('capacity', 0.2, { zones: [{ lower: 0.19, state: 'alarm' }] })
    render(<Widget item={tank} context={contextOf(volume, wrong)} />)
    expect(screen.getByText('of 200 L').style.color).toBe('var(--destructive)')
    expect(screen.getByText('124').style.color).not.toBe('var(--destructive)')
  })
})
