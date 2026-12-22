import { describe, expect, it } from 'vitest'
import {
  addressOf,
  asPosition,
  byDistance,
  distanceBetween,
  forgetSilent,
  holdOrder,
  matchesVessel,
  placeAt,
  SELF,
  updateVessels,
  vesselName,
  type Vessel
} from './vessels'

const ID = 'urn:mrn:imo:mmsi:244710820'
const vessel = (context: string, rest: Partial<Vessel> = {}): Vessel => ({
  context,
  kind: 'vessels',
  heardAt: 0,
  ...rest
})

describe('the list of other vessels', () => {
  it('gathers what each update says, whatever order it comes in', () => {
    const vessels = new Map<string, Vessel>()
    const hear = (path: string, value: unknown) =>
      updateVessels(vessels, { context: `vessels.${ID}`, updates: [{ values: [{ path, value }] }] }, 5)
    hear('navigation.position', { latitude: 1, longitude: 2 })
    expect(vesselName(vessels.get(`vessels.${ID}`)!)).toBe('MMSI 244710820')
    hear('name', 'ANNA')
    hear('design.aisShipType', { id: 70, name: 'Cargo ship' })
    hear('communication.callsignVhf', 'PA1234')
    expect(vessels.get(`vessels.${ID}`)).toEqual({
      context: `vessels.${ID}`,
      kind: 'vessels',
      mmsi: '244710820',
      name: 'ANNA',
      type: 'Cargo ship',
      callSign: 'PA1234',
      position: { latitude: 1, longitude: 2 },
      heardAt: 5
    })
  })

  it('ignores metadata alone, and contexts it has no name for', () => {
    const vessels = new Map<string, Vessel>()
    expect(updateVessels(vessels, { context: `vessels.${ID}`, updates: [{ meta: [] }] })).toBe(false)
    expect(
      updateVessels(vessels, { context: 'resources.x', updates: [{ values: [{ path: 'name', value: 'x' }] }] })
    ).toBe(false)
    expect(vessels.size).toBe(0)
  })

  it('forgets what has been silent for as long as the server keeps it', () => {
    const vessels = new Map([
      ['vessels.a', vessel('vessels.a', { heardAt: 0 })],
      ['vessels.b', vessel('vessels.b', { heardAt: 3_000_000 })]
    ])
    forgetSilent(vessels, 3_700_000)
    expect([...vessels.keys()]).toEqual(['vessels.b'])
  })

  it('finds by name, MMSI, call sign or type', () => {
    const anna = vessel('vessels.x', { name: 'ANNA', mmsi: '244710820', type: 'Cargo ship', callSign: 'PA1234' })
    for (const query of ['anna', '2447', 'pa12', 'cargo anna', '']) expect(matchesVessel(anna, query)).toBe(true)
    expect(matchesVessel(anna, 'anna tanker')).toBe(false)
  })

  it('finds one that has only an ID by what the list calls it', () => {
    expect(matchesVessel(vessel('vessels.urn:mrn:signalk:uuid:5d2e'), '5d2e')).toBe(true)
  })

  it('takes a position AIS doesn’t know as none', () => {
    expect(asPosition({ latitude: 91, longitude: 181 })).toBeUndefined()
    expect(asPosition({ latitude: null, longitude: 4 })).toBeUndefined()
    expect(asPosition({ latitude: '', longitude: '' })).toBeUndefined()
    expect(asPosition({ latitude: -90, longitude: 180 })).toEqual({ latitude: -90, longitude: 180 })
  })

  it('sorts nearest first, then by name', () => {
    const at = (latitude: number) => ({ position: { latitude, longitude: 0 } })
    const list = [
      vessel('vessels.nowhere', { mmsi: '1' }),
      vessel('vessels.far', at(3)),
      vessel('vessels.b', { name: 'Bee' }),
      vessel('vessels.near', at(1))
    ]
    const order = (from?: { latitude: number; longitude: number }) =>
      byDistance(list, from).map((v) => v.context.slice(8))
    expect(order({ latitude: 0, longitude: 0 })).toEqual(['near', 'far', 'b', 'nowhere'])
    expect(order()).toEqual(['b', 'far', 'nowhere', 'near'])
  })

  it('measures along a great circle, across the date line too', () => {
    const minute = distanceBetween({ latitude: 0, longitude: 0 }, { latitude: 1 / 60, longitude: 0 })
    expect(minute).toBeCloseTo(1853, 0)
    const across = distanceBetween({ latitude: 0, longitude: 179.5 }, { latitude: 0, longitude: -179.5 })
    expect(across / minute).toBeCloseTo(60, 5)
  })

  it('keeps rows where they are, with new ones at the end', () => {
    expect(holdOrder(['a', 'b', 'c'], ['d', 'c', 'a'])).toEqual(['a', 'c', 'd'])
  })
})

describe('addresses', () => {
  it('goes to a path and back, in any vessel', () => {
    for (const [context, path] of [
      [SELF, ''],
      [SELF, 'environment.wind.speedApparent'],
      [`vessels.${ID}`, ''],
      [`vessels.${ID}`, 'navigation.position'],
      [`shore.basestations.${ID}`, 'navigation.position']
    ] as const) {
      const steps = addressOf(context, path).split('/').slice(2).map(decodeURIComponent)
      expect(placeAt(steps)).toEqual({ isList: false, context, path })
    }
    expect(placeAt(['vessels'])).toEqual({ isList: true })
  })
})
