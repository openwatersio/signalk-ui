import { describe, expect, it } from 'vitest'
import type { Item } from './model'
import { connectionOf, connectionsOf, deviceLine, deviceName, deviceOf, fromSource, sourceAt } from './sources'

const item = (path: string, values: Item['values'], $source = Object.keys(values)[0]): Item => ({
  path,
  value: values[$source!]?.value,
  $source,
  values
})

describe('sources', () => {
  it('splits a reference into its connection and device', () => {
    expect(connectionOf('venus.com.victronenergy.tank.23')).toBe('venus')
    expect(deviceOf('venus.com.victronenergy.tank.23')).toBe('com.victronenergy.tank.23')
    expect(deviceOf('derived-data')).toBe('')
  })

  it('lists each connection’s devices, in natural order', () => {
    const items = [
      item('a.b', { 'can0.10': { value: 1 }, 'can0.9': { value: 2 } }),
      item('a.c', { 'derived-data': { value: 3 }, 'can0.9': { value: 4 } })
    ]
    expect([...connectionsOf(items)]).toEqual([
      ['can0', ['can0.9', 'can0.10']],
      ['derived-data', ['derived-data']]
    ])
  })

  it('shows only what one source reports, with its own reading', () => {
    const items = [
      item('a.b', { gps1: { value: 1 }, gps2: { value: 2, timedOut: true } }),
      item('a.c', { gps1: { value: 3 } })
    ]
    const found = fromSource(items, 'gps2')
    expect(found).toHaveLength(1)
    expect(found[0]).toMatchObject({ path: 'a.b', value: 2, $source: 'gps2', timedOut: true })
    expect(Object.keys(found[0]!.values)).toEqual(['gps2'])
  })

  it('shows a whole connection’s data, from whichever of its devices Signal K uses', () => {
    const items = [
      item(
        'a.b',
        { 'venus.tank.1': { value: 1, heardAt: 2 }, 'venus.tank.2': { value: 2, heardAt: 1 } },
        'venus.tank.2'
      ),
      item(
        'a.c',
        { 'venus.tank.1': { value: 3, heardAt: 1 }, 'venus.tank.2': { value: 4, heardAt: 2 }, gps1: { value: 5 } },
        'gps1'
      ),
      item('a.d', { 'venusian.x': { value: 6 } })
    ]
    const found = fromSource(items, 'venus')
    expect(found.map((i) => [i.path, i.value, i.$source])).toEqual([
      ['a.b', 2, 'venus.tank.2'],
      ['a.c', 4, 'venus.tank.2']
    ])
    expect(Object.keys(found[1]!.values)).toEqual(['venus.tank.1', 'venus.tank.2'])
  })

  it('takes a device named as its connection is for the device, and not for the whole connection', () => {
    expect(sourceAt('II', 'II', ['II.GP', 'II.II'])).toBe('II.II')
    expect(sourceAt('II', 'GP', ['II.GP', 'II.II'])).toBe('II.GP')
    // A source with no device goes by its connection's name.
    expect(sourceAt('defaults', 'defaults', ['defaults'])).toBe('defaults')
    expect(sourceAt('defaults', 'defaults', [])).toBe('defaults')
  })

  it('names a device by its given name, model, talker or ID', () => {
    expect(deviceName('can0.115', { 'can0.115': 'Mast' })).toBe('Mast')
    expect(deviceName('can0.115', {}, { n2k: { modelId: 'GPS 24xd', manufacturerCode: 'Garmin' } })).toBe('GPS 24xd')
    expect(deviceLine('can0.115', {}, { n2k: { modelId: 'GPS 24xd', manufacturerCode: 'Garmin' } })).toBe(
      'Garmin · 115'
    )
    expect(deviceName('sample.GP')).toBe('GPS')
    expect(deviceLine('sample.GP')).toBe('Talker GP')
    expect(deviceName('venus.com.victronenergy.tank.23')).toBe('com.victronenergy.tank.23')
    expect(deviceLine('venus.com.victronenergy.tank.23')).toBeUndefined()
  })
})
