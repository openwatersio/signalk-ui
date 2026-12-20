import { describe, expect, it } from 'vitest'
import validator from '@rjsf/validator-ajv8'
import { boatSchema, toForm, toServer } from './boat'

describe('the boat form', () => {
  it('shows numbers as numbers, and nothing for what is not set', () => {
    expect(toForm({ name: 'Wren', length: '12.5', beam: '', aisShipType: '36', mmsi: '' })).toMatchObject({
      name: 'Wren',
      length: 12.5,
      beam: undefined,
      aisShipType: 36,
      mmsi: undefined
    })
  })

  it('sends everything back, including what the form does not show', () => {
    const vessel = { name: 'Wren', uuid: 'urn:mrn:signalk:uuid:1', gpsFromBow: 2, gpsFromCenter: null, length: 12 }
    expect(toServer(toForm(vessel))).toEqual(vessel)
  })

  it('leaves out empty numbers, which the server would save as zero', () => {
    expect(toServer({ name: 'Wren', draft: undefined, beam: null, length: '' })).toEqual({ name: 'Wren' })
  })

  it.each([
    ['nine digits', '366123456', true],
    ['too few digits', '36612345', false],
    ['letters', '36612345a', false]
  ])('checks an MMSI with %s', (_case, mmsi, valid) => {
    expect(validator.isValid(boatSchema, { mmsi }, boatSchema)).toBe(valid)
  })
})
