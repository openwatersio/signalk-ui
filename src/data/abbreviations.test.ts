import { describe, expect, it } from 'vitest'
import { shortName } from './abbreviations'

describe('shortName', () => {
  it('uses the name set for the value before any other', () => {
    expect(shortName({ path: 'navigation.speedOverGround', meta: { shortName: 'Speed' } })).toBe('Speed')
  })

  it('knows the usual instrument names', () => {
    expect(shortName({ path: 'navigation.speedOverGround' })).toBe('SOG')
    expect(shortName({ path: 'environment.wind.angleApparent' })).toBe('AWA')
  })

  it('matches a path with a part that varies, and only that part', () => {
    // Which engine it is stays with the name, so two of them aren't told apart by guessing.
    expect(shortName({ path: 'propulsion.port.revolutions' })).toBe('Port RPM')
    expect(shortName({ path: 'propulsion.port.drive.revolutions' })).toBeUndefined()
  })

  it('reads one from the description when the path isn’t listed', () => {
    const meta = { description: 'Something measured. Commonly abbreviated XYZ.' }
    expect(shortName({ path: 'environment.something', meta })).toBe('XYZ')
  })

  it('agrees with the abbreviation a description gives', () => {
    // Where the server names one, the table says the same, so a listed path and an unlisted one read alike.
    expect(shortName({ path: 'navigation.headingMagnetic' })).toBe('HDM')
    expect(shortName({ path: 'navigation.course.calcValues.bearingTrue' })).toBe('BRG')
    expect(shortName({ path: 'x.y', meta: { description: 'Commonly abbreviated HDG or HDT.' } })).toBe('HDG')
  })

  it('has none for a value nobody abbreviates', () => {
    expect(shortName({ path: 'tanks.fuel.0.currentLevel', meta: { description: 'Humidity' } })).toBeUndefined()
  })
})
