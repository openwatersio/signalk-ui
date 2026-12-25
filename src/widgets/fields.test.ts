import { describe, expect, it } from 'vitest'
import { typeOf } from './catalog'
import { layOut, slotsOf, type Field } from './fields'
import { slotsIn, type Part } from './tree'

const FIELDS: Field[] = [
  { id: 'voltage', show: 'number', path: 'voltage' },
  { id: 'charge', show: 'level', path: 'capacity.stateOfCharge', title: 'Charge', kind: 'ratio', main: true },
  { id: 'current', show: 'number', path: 'current' },
  { id: 'power', show: 'number', path: 'power' },
  { id: 'temperature', show: 'number', path: 'temperature' },
  { id: 'health', show: 'number', path: 'capacity.stateOfHealth' }
]
const all = new Set<string>()
const without = (...ids: string[]) => new Set(ids)
const only = (...ids: string[]) => new Set(FIELDS.map(({ id }) => id).filter((id) => !ids.includes(id)))
const hasBar = (part: Part | undefined) => JSON.stringify(part).includes('"is":"bar"')

describe('layOut', () => {
  it('puts the main field first, then as many of the rest as there is room for, in their order', () => {
    expect(slotsIn(layOut(FIELDS, '1x1', all))).toEqual(['charge', 'voltage'])
    expect(slotsIn(layOut(FIELDS, '2x1', all))).toEqual(['charge', 'voltage', 'current'])
    expect(slotsIn(layOut(FIELDS, '2x2', all))).toEqual(['charge', 'voltage', 'current', 'power', 'temperature'])
  })

  it('gives the place of what the boat doesn’t report to the next field', () => {
    expect(slotsIn(layOut(FIELDS, '2x1', without('voltage')))).toEqual(['charge', 'current', 'power'])
  })

  it('leads with the first field when none is the main one, or the boat doesn’t report it', () => {
    expect(slotsIn(layOut(FIELDS, '2x1', without('charge')))).toEqual(['voltage', 'current', 'power'])
    const unmarked = FIELDS.map((field) => ({ ...field, main: undefined }))
    expect(slotsIn(layOut(unmarked, '1x1', all))).toEqual(['voltage', 'charge'])
  })

  it('draws a level’s bar where there is room beside the numbers', () => {
    expect(hasBar(layOut(FIELDS, '2x1', all))).toBe(true)
    expect(hasBar(layOut(FIELDS, '2x2', all))).toBe(true)
    expect(hasBar(layOut(FIELDS, '1x1', all))).toBe(false)
    expect(hasBar(layOut(FIELDS, '1x1', only('charge')))).toBe(true)
  })

  it('puts numbers under each other in a tile one cell wide', () => {
    const tall = layOut(FIELDS, '1x2', all)
    expect(slotsIn(tall)).toEqual(['charge', 'voltage', 'current'])
    expect(JSON.stringify(tall)).not.toContain('"direction":"row"')
  })

  it('gives one number the whole tile', () => {
    expect(layOut(FIELDS, '2x2', only('voltage'))).toEqual({ is: 'value', value: 'voltage' })
  })

  it('has nothing to draw when the boat reports none of them', () => {
    expect(layOut(FIELDS, '1x1', only())).toBeUndefined()
  })
})

describe('slotsOf', () => {
  it('names each field from its path, unless it has a title', () => {
    const slots = slotsOf(FIELDS)
    expect(slots.charge).toEqual({ title: 'Charge', kind: 'ratio', under: 'capacity.stateOfCharge', scaled: true })
    expect(slots.voltage).toEqual({ title: 'Voltage', kind: 'number', under: 'voltage' })
  })

  it('puts the main field first, so a tap opens what the widget leads with', () => {
    expect(Object.keys(slotsOf(FIELDS)).slice(0, 3)).toEqual(['charge', 'voltage', 'current'])
  })

  it('keeps the names that saved battery widgets use', () => {
    expect(Object.keys(typeOf('battery')!.slots)).toEqual(['charge', 'voltage', 'current', 'power', 'temperature'])
  })
})
