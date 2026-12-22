import { describe, expect, it } from 'vitest'
import type { Item } from '@/data/model'
import { compassPoint, glances, status } from './readings'

const item = (path: string, value: unknown): Item => ({ path, value, values: {} })
const NOW = Date.parse('2026-12-22T05:00:00Z')

const AT_REST = [
  item('navigation.state', 'moored'),
  item('navigation.position', { latitude: 24.0981823, longitude: -76.4043453 }),
  item('navigation.speedOverGround', 0.03),
  item('environment.wind.speedTrue', 7.2),
  item('environment.wind.directionTrue', 1.3218),
  item('environment.wind.speedApparent', 7.49),
  item('environment.depth.belowSurface', 2.554),
  item('environment.depth.belowTransducer', 2.25),
  item('environment.tide.state', 'falling'),
  item('environment.tide.timeLow', '2026-12-22T04:20:24Z'),
  item('environment.tide.timeHigh', '2026-12-22T11:12:59Z'),
  item('environment.forecast.temperature', 298.97),
  item('environment.forecast.description', 'overcast clouds'),
  item('electrical.batteries.starter.capacity.stateOfCharge', 0.99),
  item('electrical.batteries.house.capacity.stateOfCharge', 0.602),
  item('electrical.batteries.house.capacity.timeRemaining', 77_940),
  item('tanks.freshWater.port.currentLevel', 0.35),
  item('tanks.freshWater.starboard.currentLevel', 0.38),
  item('tanks.fuel.port.currentLevel', 0.76)
]

const byKey = (items: Item[]) => Object.fromEntries(glances(items, NOW).map((glance) => [glance.key, glance]))

describe('glances', () => {
  it('shows nothing for a boat that reports nothing', () => {
    expect(glances([], NOW)).toEqual([])
    expect(status([])).toBeUndefined()
  })
  it('leads with where the boat is and what is around it when it is at rest', () => {
    expect(glances(AT_REST, NOW).map((glance) => glance.key)).toEqual([
      'position',
      'wind',
      'depth',
      'tide',
      'weather',
      'battery',
      'water',
      'fuel'
    ])
    expect(status(AT_REST)).toBe('Moored')
  })
  it('reads each in a sailor’s units', () => {
    const shown = byKey(AT_REST)
    expect(shown.position).toMatchObject({ value: '24°05.89′ N', detail: '076°24.26′ W' })
    expect(shown.wind).toMatchObject({ label: 'Wind', value: '14.0 kn', detail: 'ENE' })
    expect(shown.depth).toMatchObject({ value: '2.6 m', path: 'environment.depth.belowSurface' })
    expect(shown.weather).toMatchObject({ value: '26°', detail: 'overcast clouds' })
    expect(shown.water).toMatchObject({ value: '37%', detail: '2 tanks', path: 'tanks.freshWater' })
    expect(shown.fuel).toMatchObject({ value: '76%', detail: undefined })
  })
  it('never reads sixty minutes', () => {
    const shown = byKey([item('navigation.position', { latitude: 45.99999, longitude: -0.99999 })])
    expect(shown.position).toMatchObject({ value: '46°00.00′ N', detail: '001°00.00′ W' })
  })
  it('takes the house bank over another battery, with how long it will last', () => {
    expect(byKey(AT_REST).battery).toMatchObject({ value: '60%', detail: '22 h left' })
  })
  it('tells the tide by its next turn, not one that has passed', () => {
    expect(byKey(AT_REST).tide).toMatchObject({ value: 'Falling' })
    expect(byKey(AT_REST).tide!.detail).toMatch(/^high /)
  })
  it('names apparent wind for what it is, without a compass point', () => {
    const shown = byKey([item('environment.wind.speedApparent', 5), item('environment.wind.directionTrue', 1)])
    expect(shown.wind).toMatchObject({ label: 'Apparent wind', detail: undefined })
  })
  it('leads with how the boat is moving when it is under way', () => {
    const sailing = [
      ...AT_REST.filter((each) => !/state|speedOverGround/.test(each.path)),
      item('navigation.state', 'sailing'),
      item('navigation.speedOverGround', 3.2),
      item('navigation.courseOverGroundTrue', 2.478),
      item('navigation.headingTrue', 2.6)
    ]
    expect(
      glances(sailing, NOW)
        .map((glance) => glance.key)
        .slice(0, 4)
    ).toEqual(['speed', 'course', 'wind', 'depth'])
    expect(byKey(sailing).course).toMatchObject({ value: '142°', detail: 'heading 149°' })
    expect(status(sailing)).toBe('Sailing · 6.2 kn · 142°')
  })
  it('goes by speed when the boat doesn’t say what it is doing', () => {
    expect(status([item('navigation.speedOverGround', 3.2)])).toBe('Under way · 6.2 kn')
    expect(status([item('navigation.speedOverGround', 0.1)])).toBeUndefined()
  })
  it('puts an alarm first, and a warning when there is no alarm', () => {
    const warned = [...AT_REST, item('notifications.electrical.bus', { state: 'warn', message: 'Same name used' })]
    expect(glances(warned, NOW)[0]).toMatchObject({ key: 'alert', label: 'Warning', value: 'Same name used' })
    const alarmed = [...warned, item('notifications.navigation.anchor', { state: 'alarm', message: 'Anchor dragging' })]
    expect(glances(alarmed, NOW)[0]).toMatchObject({ label: 'Alarm', value: 'Anchor dragging', isUrgent: true })
    expect(glances([item('notifications.server.newVersion', { state: 'normal', message: 'New' })], NOW)).toEqual([])
  })
  it('uses the units the owner chose', () => {
    const feet = {
      ...item('environment.depth.belowSurface', 2.554),
      meta: { units: 'm', displayUnits: { formula: 'value * 3.28084', symbol: 'ft' } }
    }
    expect(byKey([feet as Item]).depth!.value).toMatch(/ft$/)
  })
})

describe('compassPoint', () => {
  it('names the nearest of sixteen points', () => {
    expect(compassPoint(0)).toBe('N')
    expect(compassPoint(Math.PI / 2)).toBe('E')
    expect(compassPoint(1.3218)).toBe('ENE')
    expect(compassPoint(2 * Math.PI - 0.01)).toBe('N')
  })
})
