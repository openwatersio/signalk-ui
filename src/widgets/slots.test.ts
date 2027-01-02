import { describe, expect, it } from 'vitest'
import type { Item } from '@/data/model'
import type { WidgetItem } from '@/home/model'
import { TYPES, typeOf } from './catalog'
import {
  candidates,
  changeChoice,
  choiceFor,
  choiceOf,
  deviceAt,
  deviceName,
  deviceNames,
  devicesOf,
  fits,
  fraction,
  isSetUp,
  newWidget,
  optionsOf,
  pathsOf,
  readWidget,
  sampleOf,
  shareOf,
  sizeOf,
  slotData,
  type Context,
  unitsFor,
  zoneOf
} from './slots'

const item = (path: string, value: unknown, meta: Item['meta'] = {}, rest: Partial<Item> = {}): Item => ({
  path,
  value,
  meta,
  values: {},
  ...rest
})

const knots = { formula: 'value * 1.94384', inverseFormula: 'value / 1.94384', symbol: 'kn', displayFormat: '0.0' }
const definitions = {
  'm/s': {
    conversions: { kn: knots, 'km/h': { formula: 'value * 3.6', inverseFormula: 'value / 3.6', symbol: 'km/h' } }
  }
}
const contextOf = (...items: Item[]): Context => ({
  byPath: new Map(items.map((each) => [each.path, each])),
  definitions
})

describe('slotData', () => {
  const speed = item('navigation.speedOverGround', 3.2, { units: 'm/s', displayUnits: knots })

  it('shows a value in the units the server prefers, apart from its unit', () => {
    const slot = slotData({ path: speed.path }, contextOf(speed))
    expect(slot).toMatchObject({ isSet: true, isKnown: true, value: 3.2, text: '6.2', unit: 'kn', state: 'normal' })
    expect(slot.name).toBe('Speed over ground')
  })

  it('shows it in the unit chosen for the slot', () => {
    expect(slotData({ path: speed.path, unit: 'km/h' }, contextOf(speed))).toMatchObject({ text: '11.5', unit: 'km/h' })
  })

  it('follows the preferred unit when the chosen one isn’t one the server has', () => {
    expect(slotData({ path: speed.path, unit: 'furlongs' }, contextOf(speed))).toMatchObject({
      text: '6.2',
      unit: 'kn'
    })
  })

  it('uses the number of decimals asked for', () => {
    expect(slotData({ path: speed.path }, contextOf(speed), { decimals: 2 }).text).toBe('6.22')
    expect(slotData({ path: speed.path }, contextOf(speed), { decimals: 0 }).text).toBe('6')
  })

  it('puts a degree or percent sign against the number', () => {
    const course = item('navigation.courseOverGroundTrue', Math.PI, {
      units: 'rad',
      displayUnits: { formula: 'value * 57.2958', symbol: '°', displayFormat: '0' }
    })
    expect(slotData({ path: course.path }, contextOf(course))).toMatchObject({ text: '180°', unit: undefined })
  })

  it('has no sign on what reads as zero', () => {
    const read = (value: number, displayUnits: object) => {
      const it = item('a.b', value, { units: 's', displayUnits })
      return slotData({ path: it.path }, contextOf(it)).text
    }
    const plain = { formula: 'value', symbol: 's', displayFormat: '0.0' }
    expect(read(-0.04, plain)).toBe('0.0')
    expect(read(-0.06, plain)).toBe('-0.1')
    const clock = { formula: 'formatDurationHMS(value)', symbol: 's' }
    expect(read(-0.3, clock)).toBe('00:00:00')
    expect(read(-61, clock)).toBe('-00:01:01')
  })

  it('gives a heading whole degrees unless something was chosen for it', () => {
    const degree = { formula: 'value * 57.2958', symbol: '°' }
    const definitions = { rad: { conversions: { degree, turn: { formula: 'value / 6.283185', symbol: 'turn' } } } }
    const read = (override: object, choice = {}, more = {}) => {
      const heading = item('navigation.headingTrue', 3.7856, {
        units: 'rad',
        displayUnits: { ...degree, targetUnit: 'degree', displayFormat: '0.0', override }
      })
      const context = { ...contextOf(heading), definitions } as unknown as Parameters<typeof slotData>[1]
      return slotData({ path: heading.path, ...choice }, context, more).text
    }
    expect(read({})).toBe('217°')
    expect(read({}, { unit: 'degree' })).toBe('217°')
    expect(read({}, { unit: 'turn' })).toBe('0.60')
    expect(read({}, {}, { decimals: 1 })).toBe('216.9°')
    expect(read({ displayFormat: '0.0' })).toBe('216.9°')
    expect(read({ displayFormat: '0.0' }, { unit: 'degree' })).toBe('216.9°')
  })

  describe('an angle from the bow', () => {
    const read = (value: number, more?: { decimals: number }) => {
      const wind = item('environment.wind.angleApparent', value, {
        units: 'rad',
        displayUnits: { formula: 'value * 57.2958', symbol: '°', displayFormat: '0.0', override: {} }
      })
      return slotData({ path: wind.path }, contextOf(wind), more)
    }

    it('has its side apart from its number', () => {
      expect(read(-0.0873)).toMatchObject({ value: -0.0873, text: '5°', side: 'port', unit: undefined })
      expect(read(0.0873)).toMatchObject({ text: '5°', side: 'starboard' })
      expect(read(0)).toMatchObject({ text: '0°', side: null })
    })

    it('is sized for the longest it reads, whatever it reads now', () => {
      for (const value of [0, 0.0873, -3.1416]) {
        expect(read(value).widest).toBe('180°')
        expect(read(value, { decimals: 1 }).widest).toBe('180.0°')
      }
    })
  })

  describe('an angle’s dial', () => {
    const RAD = Math.PI / 180
    const dial = (path: string, degrees: number, choice = {}, meta = {}) => {
      const angle = item(path, degrees * RAD, { units: 'rad', ...meta })
      return slotData({ path, ...choice }, contextOf(angle), { isDial: true })
    }
    const WIND = 'environment.wind.angleApparent'

    it('is a full turn, with the value in it however the device counts', () => {
      const wind = dial(WIND, 350)
      expect(wind).toMatchObject({ scale: { lower: -Math.PI, upper: Math.PI }, zero: 'top', side: 'port' })
      expect(shareOf(wind)).toBeCloseTo(170 / 360)
      expect(shareOf(dial('navigation.headingTrue', -90))).toBeCloseTo(0.75)
    })

    it('keeps the value as the boat reports it', () => {
      expect(dial(WIND, 350).value).toBeCloseTo(350 * RAD)
      expect(dial('navigation.leewayAngle', -5).value).toBeCloseTo(-5 * RAD)
    })

    it('has a rudder’s zero at the bottom, until someone moves it', () => {
      expect(dial('steering.rudderAngle', 5)).toMatchObject({ zero: 'bottom' })
      expect(dial('steering.rudderAngle', 5, { zero: 'top' })).toMatchObject({ zero: 'top' })
    })

    it('stays on the side its text says when the range stops short', () => {
      const wind = dial(WIND, -150, { scale: { lower: -30 * RAD, upper: 120 * RAD } })
      expect(wind.side).toBe('port')
      expect(shareOf(wind)).toBe(0)
    })

    it('puts a value where it points on a range of more than a turn', () => {
      const wind = dial(WIND, 90, { scale: { lower: -2 * Math.PI, upper: 2 * Math.PI } })
      expect(shareOf(wind)).toBeCloseTo(0.25)
    })

    it('has sides or not as someone chose', () => {
      expect(dial(WIND, -5, { sides: false })).toMatchObject({ text: '-0.0872665', unit: 'rad' })
      expect(dial('sensors.boom.angle', -5, { sides: true })).toMatchObject({ text: '5°', side: 'port' })
      expect(dial('sensors.boom.angle', -5).side).toBeUndefined()
      // A range chosen for one widget is what it draws, and doesn't change what the value is.
      expect(dial('sensors.boom.angle', -5, { scale: { lower: -1, upper: 1 } }).side).toBeUndefined()
    })

    it('is only for a dial, since a level can’t go around', () => {
      const leeway = item('navigation.leewayAngle', -0.0873, { units: 'rad' })
      expect(slotData({ path: leeway.path }, contextOf(leeway)).scale).toBeUndefined()
    })

    it('isn’t what any other value has', () => {
      expect(slotData({ path: speed.path }, contextOf(speed)).zero).toBeUndefined()
    })
  })

  it('takes the name someone gave it', () => {
    expect(slotData({ path: speed.path }, contextOf(speed), { label: 'Boat speed' }).name).toBe('Boat speed')
  })

  it('has no number for a path the boat doesn’t report, and still names it', () => {
    const slot = slotData({ path: 'tanks.fuel.0.currentLevel' }, contextOf())
    expect(slot).toMatchObject({ isSet: true, isKnown: false, value: undefined, text: '—', state: 'normal' })
    expect(slot.name).toBe('Fuel 0 current level')
  })

  it('has no number for a value that isn’t one', () => {
    const state = item('propulsion.port.state', 'started')
    expect(slotData({ path: state.path }, contextOf(state))).toMatchObject({
      isKnown: true,
      value: undefined,
      text: '—'
    })
  })

  it.each([
    ['one with no formula', { units: 'V' }, false, 'V'],
    [
      'one that can’t show zero',
      { units: 'W', displayUnits: { formula: '10 * log10(value)', symbol: 'dBW' } },
      false,
      'dBW'
    ],
    ['one whose formula can’t be read', { units: 'W', displayUnits: { formula: 'nope(', symbol: 'x' } }, false, 'W'],
    [
      'a duration',
      { units: 's', displayUnits: { formula: 'formatDurationHMS(value)', symbol: 's' } },
      false,
      undefined
    ],
    ['an angle with sides', { units: 'rad' }, true, undefined],
    [
      'an angle with sides in radians',
      { units: 'rad', displayUnits: { formula: 'value', symbol: 'rad' } },
      true,
      undefined,
      '— rad'
    ]
  ])('keeps the unit when there is no number, for %s', (_, meta, sides, unit, text = '—') => {
    const it = item('a.b', null, meta)
    expect(slotData({ path: it.path, sides }, contextOf(it))).toMatchObject({ text, unit })
  })

  it('says nothing is chosen', () => {
    expect(slotData(undefined, contextOf(speed))).toMatchObject({ isSet: false, isKnown: false, text: '—' })
  })

  it('reads one source when one is chosen', () => {
    const both = item(
      'navigation.speedOverGround',
      3.2,
      { units: 'm/s' },
      {
        values: { gps: { value: 3.2 }, log: { value: 2, timedOut: true } }
      }
    )
    expect(slotData({ path: both.path, source: 'log' }, contextOf(both))).toMatchObject({ value: 2, isStale: true })
    expect(slotData({ path: both.path }, contextOf(both))).toMatchObject({ value: 3.2, isStale: false })
    // A source that has gone has nothing to show, which is not the same as the preferred one's value.
    expect(slotData({ path: both.path, source: 'gone' }, contextOf(both))).toMatchObject({
      value: undefined,
      text: '—'
    })
  })

  it('is stale when the server stopped hearing it', () => {
    const quiet = item('navigation.speedOverGround', null, { units: 'm/s' }, { timedOut: true })
    expect(slotData({ path: quiet.path }, contextOf(quiet))).toMatchObject({ isStale: true, value: undefined })
  })

  describe('scale', () => {
    const scaleOf = (meta: Item['meta'], choice = {}) => {
      const one = item('x.y', 1, meta)
      return slotData({ path: one.path, ...choice }, contextOf(one)).scale
    }

    it('is what someone set, before anything the path says', () => {
      expect(scaleOf({ displayScale: { lower: 0, upper: 10 } }, { scale: { lower: 2, upper: 4 } })).toEqual({
        lower: 2,
        upper: 4
      })
    })

    it('is the path’s own, then what a ratio implies', () => {
      expect(scaleOf({ displayScale: { lower: 0, upper: 10, type: 'linear' } })).toEqual({ lower: 0, upper: 10 })
      expect(scaleOf({ units: 'ratio' })).toEqual({ lower: 0, upper: 1 })
    })

    it('isn’t taken from zones, which mark only the bad ends', () => {
      const zones = [
        { upper: 11.5, state: 'alarm' },
        { lower: 11.5, upper: 12, state: 'warn' }
      ]
      expect(scaleOf({ zones })).toBeUndefined()
    })

    it('is missing when nothing gives both ends', () => {
      expect(scaleOf({ units: 'm/s' })).toBeUndefined()
      expect(scaleOf({ displayScale: { lower: 5 } })).toBeUndefined()
      expect(scaleOf({ displayScale: { lower: 5, upper: 5 } })).toBeUndefined()
      expect(scaleOf({ zones: [{ lower: 3, state: 'warn' }] })).toBeUndefined()
    })
  })

  describe('zones', () => {
    const zones = [
      { upper: 11.5, state: 'alarm', message: 'Battery low' },
      { lower: 11.5, upper: 12, state: 'warn' }
    ]
    const battery = item('electrical.batteries.0.voltage', 11, { units: 'V', zones })

    it('gives the state and message of the zone the value is in', () => {
      expect(slotData({ path: battery.path }, contextOf(battery))).toMatchObject({
        state: 'alarm',
        message: 'Battery low'
      })
    })

    it('ignores them when asked to', () => {
      const ignoring = slotData({ path: battery.path, ignoreZones: true }, contextOf(battery))
      expect(ignoring.state).toBe('normal')
      expect(ignoring.message).toBeUndefined()
    })
  })
})

describe('something on or off', () => {
  const read = (item: object) => {
    const path = 'electrical.switches.anchorLight.state'
    type Context = Parameters<typeof slotData>[1]
    const byPath = new Map([[path, { path, values: {}, ...item }]]) as unknown as Context['byPath']
    return slotData({ path }, { byPath }, { isFlag: true })
  }

  it('reads as the word for it', () => {
    expect(read({ value: true }).text).toBe('On')
    expect(read({ value: false }).text).toBe('Off')
  })

  it('has no word once the server stopped hearing it, and keeps what it last was', () => {
    const data = read({ value: null, timedOut: true, lastValue: true })
    expect(data.text).not.toBe('On')
    expect(data.raw).toBe(true)
  })
})

describe('zoneOf', () => {
  it('counts a zone from its lower bound through its upper', () => {
    const zones = [{ lower: 10, upper: 20, state: 'warn' }]
    expect(zoneOf(9.99, zones).state).toBe('normal')
    expect(zoneOf(10, zones).state).toBe('warn')
    expect(zoneOf(20, zones).state).toBe('warn')
    expect(zoneOf(20.01, zones).state).toBe('normal')
    expect(zoneOf(5, [{ lower: 5, upper: 5, state: 'alarm' }]).state).toBe('alarm')
  })

  it('gives a value two zones share to the one that starts there', () => {
    const zones = [
      { lower: 0, upper: 20, state: 'alarm' },
      { lower: 20, upper: 80, state: 'normal' }
    ]
    expect(zoneOf(19.9, zones).state).toBe('alarm')
    expect(zoneOf(20, zones).state).toBe('normal')
  })

  it('takes the most serious of overlapping zones', () => {
    const zones = [
      { lower: 0, state: 'warn' },
      { lower: 5, state: 'emergency' },
      { lower: 5, state: 'alarm' }
    ]
    expect(zoneOf(6, zones).state).toBe('emergency')
    expect(zoneOf(1, zones).state).toBe('warn')
  })

  it('takes a null end as open, as the server sends it', () => {
    const high = [{ lower: 15, upper: null, state: 'alarm' }] as unknown as Parameters<typeof zoneOf>[1]
    const low = [{ lower: null, upper: -5, state: 'alarm' }] as unknown as Parameters<typeof zoneOf>[1]
    expect(zoneOf(15.4, high).state).toBe('alarm')
    expect(zoneOf(-10, low).state).toBe('alarm')
    expect(zoneOf(0, low).state).toBe('normal')
  })

  it('is normal in a zone marked normal, and a worse zone over it still wins', () => {
    const zones = [
      { lower: 12, upper: 14.6, state: 'normal' },
      { lower: 14, state: 'warn' }
    ]
    expect(zoneOf(13.1, zones).state).toBe('normal')
    expect(zoneOf(14.2, zones).state).toBe('warn')
  })

  it('treats a state it doesn’t know as an alert, and no value as normal', () => {
    expect(zoneOf(1, [{ state: 'odd' }]).state).toBe('alert')
    expect(zoneOf(undefined, [{ state: 'alarm' }]).state).toBe('normal')
  })
})

describe('fraction', () => {
  it('keeps to the ends of the range', () => {
    const scale = { lower: 10, upper: 20 }
    expect(fraction(15, scale)).toBe(0.5)
    expect(fraction(5, scale)).toBe(0)
    expect(fraction(25, scale)).toBe(1)
  })
})

describe('candidates', () => {
  it('offers a switch only what is on or off and takes a write', () => {
    const item = (path: string, value: unknown, meta?: Item['meta']): Item => ({ path, value, meta, values: {} })
    const items = [
      item('a.on', true, { supportsPut: true }),
      item('a.readOnly', true),
      item('a.level', 0.4, { supportsPut: true }),
      item('electrical.switches.bilge.state', false, { supportsPut: true }),
      item('a.withdrawn', false, { supportsPut: false })
    ]
    const slot = { title: 'Value', kind: 'boolean', suggest: 'electrical.switches.*.state' } as const
    expect(candidates(items, slot).map(({ path }) => path)).toEqual(['electrical.switches.bilge.state', 'a.on'])
  })

  const items = [
    item('name', 'Cerulean'),
    item('navigation.position', { latitude: 1, longitude: 2 }),
    item('navigation.speedOverGround', 3, { units: 'm/s' }),
    item('tanks.fuel.0.currentLevel', 0.5, { units: 'ratio' }),
    item('tanks.fuel.0.capacity', 0.2, { units: 'm3' }),
    item('environment.outside.temperature', null, { units: 'K' })
  ]

  it('offers numbers, and values that would be numbers if they were heard', () => {
    expect(candidates(items, { title: 'Value', kind: 'number' }).map((each) => each.path)).toEqual([
      'navigation.speedOverGround',
      'tanks.fuel.0.currentLevel',
      'tanks.fuel.0.capacity',
      'environment.outside.temperature'
    ])
  })

  it('puts what the type suggests first, and keeps the rest in order', () => {
    const slot = { title: 'Value', kind: 'number', suggest: 'tanks.*.*.currentLevel' } as const
    expect(candidates(items, slot)[0]!.path).toBe('tanks.fuel.0.currentLevel')
    expect(candidates(items, slot)[1]!.path).toBe('navigation.speedOverGround')
  })

  it('matches a suggestion part for part', () => {
    const slot = { title: 'Value', kind: 'number', suggest: 'tanks.*.currentLevel' } as const
    expect(candidates(items, slot)[0]!.path).toBe('navigation.speedOverGround')
  })

  it('narrows to what a kind is stored in', () => {
    expect(items.filter((each) => fits(each, 'ratio')).map((each) => each.path)).toEqual(['tanks.fuel.0.currentLevel'])
  })
})

describe('types', () => {
  const widget = (rest: Partial<WidgetItem> = {}): WidgetItem => ({ type: 'widget', id: 'w', widget: 'gauge', ...rest })

  it('offer only sizes they list, starting from their default', () => {
    for (const type of TYPES) expect(type.sizes).toContain(type.defaultSize)
  })

  it('show at the chosen size, or the default when the type doesn’t have it', () => {
    const gauge = typeOf('gauge')!
    expect(sizeOf(widget(), gauge)).toBe('2x2')
    expect(sizeOf(widget({ size: '1x1' }), gauge)).toBe('1x1')
    expect(sizeOf(widget({ size: '1x2' }), gauge)).toBe('2x2')
    expect(sizeOf(widget({ size: '2x1' }), undefined)).toBe('2x1')
  })

  it('get an id where the browser has no randomUUID, as over plain HTTP', () => {
    const { randomUUID } = crypto
    Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true })
    try {
      const made = [newWidget(typeOf('gauge')!), newWidget(typeOf('gauge')!)]
      expect(made[0]!.id).toMatch(/^[0-9a-f]{12}$/)
      expect(made[0]!.id).not.toBe(made[1]!.id)
    } finally {
      Object.defineProperty(crypto, 'randomUUID', { value: randomUUID, configurable: true })
    }
  })

  it('read only what is the right shape from what was saved', () => {
    const saved = widget({
      size: '9x9',
      paths: {
        value: { path: 'a.b', source: 3, unit: 'kn', scale: { lower: 5, upper: 1 }, ignoreZones: 'yes' },
        other: { source: 'gps' },
        third: 'a.b'
      },
      options: { label: 7, decimals: 101 }
    } as unknown as Partial<WidgetItem>)
    expect(choiceOf(saved, 'value')).toEqual({ path: 'a.b', unit: 'kn' })
    expect(choiceOf(saved, 'other')).toBeUndefined()
    expect(choiceOf(saved, 'third')).toBeUndefined()
    expect(choiceOf(widget({ paths: ['a'] } as unknown as Partial<WidgetItem>), 'value')).toBeUndefined()
    expect(optionsOf(saved)).toEqual({ label: undefined, decimals: undefined })
    expect(optionsOf(widget({ options: { label: 'Speed', decimals: 1 } }))).toEqual({ label: 'Speed', decimals: 1 })
    expect(optionsOf(widget({ options: { decimals: -1 } })).decimals).toBeUndefined()
    expect(sizeOf(saved, typeOf('gauge')!)).toBe('2x2')
    expect(sizeOf(saved, undefined)).toBe('1x1')
  })

  it('change part of a slot’s choice and keep the rest, known or not', () => {
    const saved = widget({
      paths: {
        value: { path: 'a.b', unit: 'kn', smoothing: 5, scale: { lower: 0, upper: 1, type: 'log' } },
        tanks: { paths: ['x'] }
      }
    } as unknown as Partial<WidgetItem>)
    expect(changeChoice(saved, 'value', { unit: undefined, source: 'gps' }).paths).toEqual({
      value: { path: 'a.b', source: 'gps', smoothing: 5, scale: { lower: 0, upper: 1, type: 'log' } },
      tanks: { paths: ['x'] }
    })
    expect(changeChoice(saved, 'value', { scale: { lower: 2, upper: 3 } }).paths!.value).toEqual({
      path: 'a.b',
      unit: 'kn',
      smoothing: 5,
      scale: { lower: 2, upper: 3, type: 'log' }
    })
    expect(changeChoice(widget(), 'value', { path: 'a.b' }).paths).toEqual({ value: { path: 'a.b' } })
  })

  it('each come with a sample that fills every slot they need, at every size', () => {
    for (const type of TYPES) {
      const { item, context } = sampleOf(type)
      expect(isSetUp(item, type)).toBe(true)
      // A device's sample leaves out what a device may not report, and still draws.
      for (const slot of Object.keys(type.preview)) {
        expect(type.slots).toHaveProperty(slot)
        const data = slotData(choiceOf(item, slot), context)
        expect(data).toMatchObject({ isKnown: true, state: 'normal' })
        if (type.slots[slot]!.kind === 'boolean') expect(data.raw).toBeTypeOf('boolean')
        else expect(data.value).toBeTypeOf('number')
      }
      expect(sizeOf(sampleOf(type, type.sizes[0]).item, type)).toBe(type.sizes[0])
    }
  })

  it('are set up once every slot they need has a path', () => {
    const gauge = typeOf('gauge')!
    expect(isSetUp(widget(), gauge)).toBe(false)
    expect(isSetUp(widget({ paths: { value: { path: 'a.b' } } }), gauge)).toBe(true)
  })

  it('list the units a path can be shown in', () => {
    expect(unitsFor(item('a.b', 1, { units: 'm/s' }), definitions).map((unit) => unit.name)).toEqual(['kn', 'km/h'])
    expect(unitsFor(item('a.b', 1, { units: 'V' }), definitions)).toEqual([])
    expect(unitsFor(undefined, definitions)).toEqual([])
  })
})

describe('devices', () => {
  const battery = typeOf('battery')!
  const tank = typeOf('tank')!
  const boat = [
    item('electrical.batteries.house.voltage', 12.8, { units: 'V' }),
    item('electrical.batteries.house.capacity.stateOfCharge', 0.82, { units: 'ratio' }),
    item('electrical.batteries.0.voltage', 12.6, { units: 'V' }),
    item('electrical.batteries.spare.chemistry', 'LiFePO4'),
    item('tanks.fuel.0.currentLevel', 0.6, { units: 'ratio' }),
    item('tanks.freshWater.0.currentLevel', 0.6, { units: 'ratio' }),
    item('tanks.freshWater.1.currentLevel', 0.2, {
      units: 'ratio',
      zones: [{ upper: 0.25, state: 'warn', message: 'Low' }]
    }),
    item('tanks.blackWater.aft.name', 'Aft holding'),
    item('tanks.blackWater.aft.currentLevel', 0.1, { units: 'ratio' })
  ]
  const context: Context = { byPath: new Map(boat.map((each) => [each.path, each])) }
  const on = (widget: string, root?: string, more: Partial<WidgetItem> = {}): WidgetItem => ({
    type: 'widget',
    id: 'w',
    widget,
    root,
    ...more
  })

  it('are found where their kind is kept, when they report something the widget shows', () => {
    expect(deviceAt('tanks.*.*', 'tanks.fuel.0.currentLevel')).toBe('tanks.fuel.0')
    expect(deviceAt('tanks.*.*', 'tanks.fuel.0')).toBeUndefined()
    expect(deviceAt('tanks.*.*', 'electrical.batteries.house.voltage')).toBeUndefined()
    expect(devicesOf(battery, boat)).toEqual(['electrical.batteries.house', 'electrical.batteries.0'])
    expect(devicesOf(tank, boat, 'tanks.freshWater.*')).toEqual(['tanks.freshWater.0', 'tanks.freshWater.1'])
  })

  it('are called what they report, or by where they are', () => {
    const name = (type: typeof battery, root: string) => deviceName(root, type.device!, context.byPath)
    expect(name(battery, 'electrical.batteries.house')).toBe('House battery')
    // A number says nothing while it is the only one of its kind, and counts from one when it isn't.
    expect(name(tank, 'tanks.fuel.0')).toBe('Fuel tank')
    expect(name(tank, 'tanks.freshWater.1')).toBe('Fresh water tank 2')
    expect(name(tank, 'tanks.blackWater.aft')).toBe('Aft holding')
    expect(name(battery, 'electrical.batteries.0')).toBe('Battery 1')
    // Where the name doesn't fit, what kind of thing it is goes first.
    expect(deviceNames('tanks.freshWater.1', tank.device!, context.byPath).short).toBe('Fresh water 2')
    expect(deviceNames('electrical.batteries.house', battery.device!, context.byPath).short).toBe('House')
    expect(deviceNames('electrical.batteries.0', battery.device!, context.byPath).short).toBeUndefined()
  })

  it('fill a widget’s slots from under the one chosen', () => {
    const house = on('battery', 'electrical.batteries.house')
    expect(choiceFor(house, battery, 'charge')).toEqual({ path: 'electrical.batteries.house.capacity.stateOfCharge' })
    expect(isSetUp(house, battery)).toBe(true)
    expect(isSetUp(on('battery'), battery)).toBe(false)
    // What someone set for one slot is kept over where the device would put it.
    const pinned = on('battery', 'electrical.batteries.house', { paths: { voltage: { path: 'a.b', unit: 'mV' } } })
    expect(choiceFor(pinned, battery, 'voltage')).toEqual({ path: 'a.b', unit: 'mV' })
  })

  it('read as one widget: its name, what it can’t show, and its worst state', () => {
    const house = readWidget(on('battery', 'electrical.batteries.house'), battery, context)
    expect(house.name).toBe('House battery')
    expect([...house.absent].sort()).toEqual(['current', 'power', 'temperature'])
    expect(house.main?.choice.path).toBe('electrical.batteries.house.capacity.stateOfCharge')
    expect(house.state).toBe('normal')
    const water = readWidget(on('tank', 'tanks.freshWater.1'), tank, context)
    expect(water).toMatchObject({ state: 'warn', message: 'Low', isSet: true })
    const named = readWidget(on('tank', 'tanks.fuel.0', { options: { label: 'Diesel' } }), tank, context)
    expect(named.name).toBe('Diesel')
    // A device that is gone leaves a widget with nothing to show, which the tile says.
    const gone = readWidget(on('tank', 'tanks.fuel.9'), tank, context)
    expect(gone.absent.size).toBe(Object.keys(tank.slots).length)
    expect(gone.main).toBeUndefined()
    // A battery that reports only its voltage is about its voltage, which is what a touch opens.
    const starter = readWidget(on('battery', 'electrical.batteries.0'), battery, context)
    expect(starter.main?.choice.path).toBe('electrical.batteries.0.voltage')
  })

  it('give a value another number of decimal places where a part asks', () => {
    const volts = slotData({ path: 'electrical.batteries.house.voltage' }, context)
    expect(volts.read(0)).toMatchObject({ text: '13', unit: 'V' })
    expect(volts.read(2).text).toBe('12.80')
  })

  it('mark which reading a number is of and how it is written, and nothing of its value', () => {
    const path = 'electrical.batteries.house.voltage'
    const volts = slotData({ path }, context)
    const again = slotData({ path }, contextOf(item(path, 9.1, { units: 'V' })))
    expect(again.format).toBe(volts.format)
    for (const other of [
      volts.read(0),
      slotData({ path, source: 'shunt' }, context),
      slotData({ path: 'electrical.batteries.starter.voltage' }, context)
    ])
      expect(other.format).not.toBe(volts.format)
  })
})

describe('pathsOf', () => {
  /** A boat's data that notes which paths were looked up. */
  const watched = () => {
    const looked = new Set<string>()
    const byPath = new Map<string, Item>()
    const get = byPath.get.bind(byPath)
    const has = byPath.has.bind(byPath)
    byPath.get = (path) => (looked.add(path), get(path))
    byPath.has = (path) => (looked.add(path), has(path))
    return { looked, context: { byPath } satisfies Context }
  }

  it.each(TYPES)('names every path a $id widget reads, so each one is asked for', (type) => {
    const slots = Object.keys(type.slots)
    const widgets: WidgetItem[] = [
      {
        type: 'widget',
        id: 'chosen',
        widget: type.id,
        paths: Object.fromEntries(slots.map((slot) => [slot, { path: `chosen.${slot}` }]))
      },
      ...(type.device ? [{ type: 'widget' as const, id: 'device', widget: type.id, root: 'some.device.0' }] : [])
    ]
    for (const widget of widgets) {
      const named = pathsOf(widget, type)
      // With nothing reported, and with every path reporting, since some are only read beside another's value.
      for (const reported of [[], named]) {
        const { looked, context } = watched()
        for (const path of reported) context.byPath.set(path, item(path, 1, { units: 'V' }))
        readWidget(widget, type, context)
        expect(looked.size).toBeGreaterThan(0)
        expect([...looked].filter((path) => !named.includes(path))).toEqual([])
      }
    }
  })

  it('leaves out what the widget doesn’t draw: a slot its type no longer has, and a name where no device is shown', () => {
    const number = typeOf('number')!
    const widget: WidgetItem = {
      type: 'widget',
      id: 'w',
      widget: 'number',
      root: 'some.device.0',
      paths: { value: { path: 'a.b' }, gone: { path: 'c.d' } }
    }
    expect(pathsOf(widget, number)).toEqual(['a.b'])
  })

  it('has nothing for a widget of a type this version doesn’t know, which draws no value', () => {
    const widget: WidgetItem = { type: 'widget', id: 'w', widget: 'from-later', paths: { value: { path: 'a.b' } } }
    expect(pathsOf(widget, undefined)).toEqual([])
  })

  it('has nothing for a widget nobody has set up', () => {
    expect(pathsOf(newWidget(typeOf('number')!), typeOf('number'))).toEqual([])
  })
})
