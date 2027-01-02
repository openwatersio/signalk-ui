import { describe, expect, it } from 'vitest'
import { sourcesFor, toForm, toServer } from './antennas'

describe('the antennas form', () => {
  const settings = {
    correction: 'replace' as const,
    sensors: [
      { sensorId: 'gnss1', $source: 'n2k.115', fromBow: 4, fromCenter: -0.5 },
      { sensorId: 'gnss2', $source: 'serial.GP', fromBow: null, fromCenter: null }
    ]
  }

  it('asks for a side and a distance instead of a signed number', () => {
    expect(toForm(settings).antennas[0]).toEqual({
      id: 'gnss1',
      source: 'n2k.115',
      fromBow: 4,
      side: 'port',
      fromCenter: 0.5
    })
  })

  it('gives back what it was given', () => {
    expect(toServer(toForm(settings) as unknown as Record<string, unknown>)).toEqual(settings)
  })

  it('names a new antenna without taking a name in use', () => {
    const form = {
      correction: 'off',
      antennas: [
        { id: 'gnss1', source: 'a' },
        { source: 'b', fromCenter: 1, side: 'port' }
      ]
    }
    expect(toServer(form).sensors[1]).toEqual({ sensorId: 'gnss2', $source: 'b', fromBow: null, fromCenter: -1 })
  })

  it('offers sources that report a position, and quiet ones already set up', () => {
    expect(sourcesFor(['n2k.115', 'n2k.3'], settings)).toEqual(['n2k.115', 'n2k.3', 'serial.GP'])
  })

  it('leaves out the positions that Signal K corrected', () => {
    expect(sourcesFor(['gnss1.ccrp', 'n2k.115'], settings)).toEqual(['n2k.115', 'serial.GP'])
  })
})
