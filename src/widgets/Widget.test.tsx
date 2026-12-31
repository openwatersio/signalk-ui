import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Item } from '@/data/model'
import { HOLD } from './fit'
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
    // All but 18% of it is in the track.
    expect(fill.style.translate).toBe('-18%')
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

describe('a value with alarm zones', () => {
  const zones = [{ upper: 0.2, state: 'alarm' }]
  const show = (widget: string, value: number) => {
    const { container } = render(
      <Widget
        item={{
          type: 'widget',
          id: 'v',
          widget,
          size: widget === 'bar' ? '2x1' : '2x2',
          paths: { value: { path: CHARGE } }
        }}
        context={contextOf({ path: CHARGE, value, meta: { units: 'ratio', zones } })}
      />
    )
    return container
  }

  it('is a bar in the color of the zone it is in, with no sign of where the zones are', () => {
    const fillOf = (value: number) => {
      const container = show('bar', value)
      const tracks = container.querySelectorAll('[role="presentation"]')
      expect(tracks).toHaveLength(1)
      return (tracks[0]!.firstElementChild as HTMLElement).style.background
    }
    expect(fillOf(0.21)).toBe('var(--primary)')
    expect(fillOf(0.19)).toBe('var(--destructive)')
  })

  it('is a dial in the color of the zone it is in, with no sign of where the zones are', () => {
    const strokesOf = (value: number) =>
      [...show('gauge', value).querySelectorAll('svg[viewBox="0 0 100 92"] path')].map((path) =>
        path.getAttribute('stroke')
      )
    expect(strokesOf(0.21)).toEqual(['var(--muted)', 'var(--primary)'])
    expect(strokesOf(0.19)).toEqual(['var(--muted)', 'var(--destructive)'])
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
      // The size reads the room, so both are what sets it.
      const sizeOf = (text: string) => {
        const { fontSize } = screen.getByText(text).parentElement!.style
        return (
          fontSize && `${fontSize} ${screen.getByText(text).parentElement!.style.getPropertyValue('--figure-room')}`
        )
      }
      expect(sizeOf('14.4')).not.toBe('')
      expect(sizeOf('14.4')).toBe(sizeOf('-112.4'))
      unmount()
    }
  })

  describe('held', () => {
    beforeEach(() => vi.useFakeTimers())
    afterEach(() => vi.useRealTimers())
    const roomOf = (text: string) => screen.getByText(text).parentElement!.style.getPropertyValue('--figure-room')

    it('keeps the room of a longer number when an alarm puts a shorter one in its place', () => {
      for (const size of ['1x1', '2x1'] as const) {
        const cool = { ...HOT, value: 300 }
        const { rerender, unmount } = charger(size, VOLTAGE, CURRENT, cool)
        const long = roomOf('14.4')
        expect(long).not.toBe('')
        const show = (...items: object[]) =>
          rerender(
            <Widget
              item={{ type: 'widget', id: 'c', widget: 'charger', root: at, size }}
              context={contextOf(...items)}
            />
          )
        show(VOLTAGE, CURRENT, HOT)
        expect([roomOf('14.4'), roomOf('370')]).toEqual([long, long])
        show(VOLTAGE, CURRENT, cool)
        expect(roomOf('14.4')).toBe(long)
        unmount()
      }
    })

    it('sizes a number by itself afresh in a tile of another size', () => {
      const number = (size: '1x1' | '2x1', value: number) => (
        <Widget
          item={{ type: 'widget', id: 'n', widget: 'number', size, paths: { value: { path: CURRENT.path } } }}
          context={contextOf({ ...CURRENT, value })}
        />
      )
      const { rerender } = render(number('1x1', -112.4))
      const long = roomOf('-112.4')
      rerender(number('1x1', -8.2))
      expect(roomOf('-8.2')).toBe(long)
      rerender(number('2x1', -8.2))
      expect(Number(roomOf('-8.2'))).toBeLessThan(Number(long))
    })

    it('lets numbers sized together grow after one hold and not two', () => {
      const short = { ...CURRENT, value: -12.4 }
      const { rerender } = charger('2x1', VOLTAGE, CURRENT)
      const long = roomOf('14.4')
      rerender(
        <Widget
          item={{ type: 'widget', id: 'c', widget: 'charger', root: at, size: '2x1' }}
          context={contextOf(VOLTAGE, short)}
        />
      )
      act(() => void vi.advanceTimersByTime(HOLD - 1))
      expect(roomOf('-12.4')).toBe(long)
      act(() => void vi.advanceTimersByTime(1))
      expect(Number(roomOf('-12.4'))).toBeLessThan(Number(long))
      expect(roomOf('14.4')).toBe(roomOf('-12.4'))
    })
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
    expect(screen.getByText('124').parentElement!.style.color).not.toBe('var(--destructive)')
  })
})
