import { describe, expect, it } from 'vitest'
import {
  ago,
  applyDelta,
  flatten,
  formatValue,
  heardAt,
  itemName,
  leafName,
  levelName,
  levelOf,
  matches,
  trailTo,
  type Item
} from './model'

const tree = {
  uuid: 'urn:mrn:signalk:uuid:x',
  name: 'Wren',
  navigation: {
    speedOverGround: {
      meta: { units: 'm/s', description: 'Speed over ground' },
      value: 2,
      $source: 'gps.GP',
      timestamp: '2026-06-01T00:00:00Z',
      values: {
        'gps.GP': { value: 2, timestamp: '2026-06-01T00:00:00Z' },
        'plotter.GP': { value: 2.1, timestamp: '2026-06-01T00:00:00Z' }
      }
    },
    position: { value: { latitude: 52.5, longitude: -4.25 }, $source: 'gps.GP' }
  },
  environment: { depth: { belowTransducer: { value: 3.4, $source: 'sounder.II', meta: { units: 'm' } } } }
}

describe('flatten', () => {
  it('finds every piece of data, with its sources', () => {
    const items = flatten(tree)
    expect(items.map((i) => i.path)).toEqual([
      'name',
      'navigation.speedOverGround',
      'navigation.position',
      'environment.depth.belowTransducer'
    ])
    expect(Object.keys(items[1]!.values)).toEqual(['gps.GP', 'plotter.GP'])
    expect(items[3]!.values).toEqual({ 'sounder.II': { value: 3.4, timestamp: undefined } })
  })
})

it('finds the call sign and registrations, which are plain values below a group', () => {
  const items = flatten({ communication: { callsignVhf: '7JDP' }, registrations: { imo: 'IMO 1' } })
  expect(items.map((i) => [i.path, i.value])).toEqual([
    ['communication.callsignVhf', '7JDP'],
    ['registrations.imo', 'IMO 1']
  ])
})

describe('applyDelta', () => {
  const start = () => new Map(flatten(tree).map((i) => [i.path, i] as [string, Item]))

  it('updates the value in use, and every source’s own reading', () => {
    const items = start()
    applyDelta(items, {
      updates: [{ $source: 'plotter.GP', timestamp: 'T1', values: [{ path: 'navigation.speedOverGround', value: 9 }] }]
    })
    const sog = items.get('navigation.speedOverGround')!
    expect(sog.value).toBe(2)
    expect(sog.values['plotter.GP']).toMatchObject({ value: 9, timestamp: 'T1' })

    applyDelta(items, {
      updates: [{ $source: 'gps.GP', timestamp: 'T2', values: [{ path: 'navigation.speedOverGround', value: 3 }] }]
    })
    expect(items.get('navigation.speedOverGround')).toMatchObject({ value: 3, timestamp: 'T2' })
  })

  it('remembers when each value arrived, whatever its own timestamp says', () => {
    const items = start()
    applyDelta(
      items,
      {
        updates: [
          { $source: 'gps.GP', timestamp: '2001-01-01T00:00:00Z', values: [{ path: 'navigation.position', value: {} }] }
        ]
      },
      1000
    )
    const position = items.get('navigation.position')!
    expect(heardAt(position)).toBe(1000)
    expect(heardAt(position.values['gps.GP']!)).toBe(1000)
    expect(heardAt(items.get('environment.depth.belowTransducer')!)).toBeUndefined()
  })

  it('uses the newest reading when Signal K ranks no sources, but not another source’s timeout', () => {
    const items = start()
    const hear = (update: object) =>
      applyDelta(
        items,
        { updates: [{ $source: 'plotter.GP', values: [{ path: 'navigation.speedOverGround', value: 9, ...update }] }] },
        1000,
        { newestWins: true }
      )
    hear({})
    expect(items.get('navigation.speedOverGround')).toMatchObject({ value: 9, $source: 'plotter.GP' })
    const timeout = { path: 'navigation.speedOverGround', value: null, state: { timedOut: true } }
    applyDelta(items, { updates: [{ $source: 'gps.GP', values: [timeout] }] }, 2000, { newestWins: true })
    expect(items.get('navigation.speedOverGround')).toMatchObject({ value: 9, timedOut: false })
  })

  it('reads a name and call sign, which come without a path', () => {
    const items = start()
    const value = { name: 'Heron', communication: { callsignVhf: '7JDP' }, uuid: 'x' }
    expect(applyDelta(items, { updates: [{ $source: 'ais.AI', values: [{ path: '', value }] }] })).toBe(true)
    expect(items.get('name')).toMatchObject({ value: 'Heron', values: {} })
    expect(items.get('communication.callsignVhf')?.value).toBe('7JDP')
    expect(items.has('uuid')).toBe(false)
  })

  it('gives a new value the metadata that came before it', () => {
    const items = start()
    const meta = new Map([['design.beam', { units: 'm' }]])
    applyDelta(items, { updates: [{ $source: 'ais.AI', values: [{ path: 'design.beam', value: 9 }] }] }, 1, { meta })
    expect(items.get('design.beam')?.meta).toEqual({ units: 'm' })
  })

  it('adds data it hasn’t seen, and names sources the older way', () => {
    const items = start()
    applyDelta(items, {
      updates: [{ source: { label: 'n2k', src: '115' }, values: [{ path: 'tanks.fuel.0.currentLevel', value: 0.5 }] }]
    })
    expect(items.get('tanks.fuel.0.currentLevel')).toMatchObject({ value: 0.5, $source: 'n2k.115' })
  })
})

describe('names and values', () => {
  it('names a path in words below its group', () => {
    expect(itemName({ path: 'environment.depth.belowTransducer' })).toBe('Depth below transducer')
    // A qualifier is said before the noun it follows in the path.
    expect(itemName({ path: 'environment.wind.speedApparent' })).toBe('Apparent wind speed')
    expect(itemName({ path: 'environment.wind.directionTrue' })).toBe('True wind direction')
    expect(itemName({ path: 'navigation.headingMagnetic' })).toBe('Magnetic heading')
    expect(itemName({ path: 'navigation.speedOverGround' })).toBe('Speed over ground')
    // Which of several it is stays, and what only holds it goes.
    expect(itemName({ path: 'propulsion.port.oilPressure' })).toBe('Port oil pressure')
    expect(itemName({ path: 'electrical.batteries.house.voltage' })).toBe('House voltage')
    expect(itemName({ path: 'electrical.batteries.house.capacity.stateOfCharge' })).toBe('House state of charge')
    // Two devices never share a name, and a name always says what it measures.
    expect(itemName({ path: 'electrical.batteries.0.voltage' })).toBe('Batteries 0 voltage')
    expect(itemName({ path: 'electrical.solar.0.voltage' })).toBe('Solar 0 voltage')
    expect(itemName({ path: 'electrical.chargers.house.voltage' })).toBe('Chargers house voltage')
    expect(itemName({ path: 'electrical.batteries.house.capacity.nominal' })).toBe('House capacity nominal')
    expect(itemName({ path: 'navigation.course.calcValues.crossTrackError' })).toBe('Course cross track error')
    expect(itemName({ path: 'tanks.fuel.0.currentLevel' })).toBe('Fuel 0 current level')
    expect(itemName({ path: 'environment.depth.depthBelowKeel' })).toBe('Depth below keel')
    expect(itemName({ path: 'mmsi' })).toBe('Mmsi')
    expect(itemName({ path: 'x.y', meta: { displayName: 'Mine' } })).toBe('Mine')
  })

  it('shows positions in degrees and minutes', () => {
    expect(formatValue({ latitude: 52.5, longitude: -4.25 })).toBe('52°30.000′ N  4°15.000′ W')
    expect(formatValue(null)).toBe('—')
    expect(formatValue(true)).toBe('Yes')
  })

  it('searches names, paths and sources', () => {
    const sog = flatten(tree)[1]!
    expect(matches(sog, 'speed plotter')).toBe(true)
    expect(matches(sog, 'navigation.speed')).toBe(true)
    expect(matches(sog, 'depth')).toBe(false)
  })

  it('says how long ago', () => {
    const now = Date.parse('2026-06-01T00:10:00Z')
    expect(ago('2026-06-01T00:09:58Z', now)).toBe('just now')
    expect(ago('2026-06-01T00:00:00Z', now)).toBe('10 min ago')
  })
})

describe('the tree', () => {
  const at = (path: string): Item => ({ path, value: 1, values: {} })
  const items = [
    at('name'),
    at('electrical.batteries.house.voltage'),
    at('electrical.batteries.house.current'),
    at('electrical.batteries.start.voltage'),
    at('navigation.speedOverGround'),
    at('navigation.position'),
    at('notifications.mob'),
    at('notifications.mob.extra')
  ]

  it('lists the values at a level and the levels below', () => {
    const top = levelOf(items, '')
    expect(top.values.map((i) => i.path)).toEqual(['name'])
    expect(top.levels).toEqual(['navigation', 'electrical', 'notifications'])
    const batteries = levelOf(items, 'electrical.batteries')
    expect(batteries.values).toEqual([])
    expect(batteries.levels).toEqual(['electrical.batteries.house', 'electrical.batteries.start'])
    expect(levelOf(items, 'electrical.batteries.house').values.map(leafName)).toEqual(['Current', 'Voltage'])
  })

  it('keeps a value that also has values below it at the top of its own level', () => {
    const mob = levelOf(items, 'notifications.mob')
    expect(mob.own?.path).toBe('notifications.mob')
    expect(mob.values.map((i) => i.path)).toEqual(['notifications.mob.extra'])
    expect(levelOf(items, 'notifications')).toMatchObject({
      values: [],
      levels: ['notifications.mob']
    })
  })

  it('finds the levels down to a value', () => {
    expect(trailTo(items, 'electrical.batteries.house.voltage')).toEqual({
      levels: ['', 'electrical', 'electrical.batteries', 'electrical.batteries.house'],
      value: 'electrical.batteries.house.voltage'
    })
    expect(trailTo(items, 'electrical.batteries')).toEqual({
      levels: ['', 'electrical', 'electrical.batteries'],
      value: undefined
    })
    expect(trailTo(items, 'notifications.mob').value).toBeUndefined()
    expect(trailTo(items, 'navigation.nothingHere')).toEqual({
      levels: ['', 'navigation'],
      value: 'navigation.nothingHere'
    })
  })

  it('names levels', () => {
    expect(levelName('')).toBe('Data')
    expect(levelName('propulsion')).toBe('Engines')
    expect(levelName('electrical.batteries')).toBe('Batteries')
  })
})

describe('timeouts', () => {
  it('marks a value the server stopped hearing, without counting it as heard', () => {
    const items = new Map<string, Item>()
    applyDelta(
      items,
      { updates: [{ $source: 'gps', values: [{ path: 'navigation.speedOverGround', value: 3 }] }] },
      1000
    )
    applyDelta(
      items,
      {
        updates: [
          { $source: 'gps', values: [{ path: 'navigation.speedOverGround', value: null, state: { timedOut: true } }] }
        ]
      },
      9000
    )
    const item = items.get('navigation.speedOverGround')!
    expect(item).toMatchObject({ value: null, timedOut: true, heardAt: 1000 })
    expect(item.values.gps).toMatchObject({ timedOut: true, heardAt: 1000 })
    applyDelta(
      items,
      { updates: [{ $source: 'gps', values: [{ path: 'navigation.speedOverGround', value: 4 }] }] },
      9500
    )
    expect(items.get('navigation.speedOverGround')).toMatchObject({ value: 4, timedOut: false })
  })

  it('reads a timeout from the full tree', () => {
    const [item] = flatten({ navigation: { speedOverGround: { value: null, state: { timedOut: true } } } })
    expect(item!.timedOut).toBe(true)
  })
})
