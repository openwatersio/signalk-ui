import { describe, expect, it } from 'vitest'
import type { Size } from '@/home/model'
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

describe('layOut', () => {
  it('draws a switch as the control it is, at every size', () => {
    for (const size of ['1x1', '2x1', '1x2', '2x2'] as const)
      expect(layOut([{ id: 'value', show: 'switch' }], size, new Set())).toMatchObject({
        children: [{ is: 'switch', value: 'value' }]
      })
  })

  it('keeps the numbers a switch has with it', () => {
    const fields: Field[] = [
      { id: 'pump', show: 'switch', main: true },
      { id: 'current', show: 'number', path: 'current' }
    ]
    expect(slotsIn(layOut(fields, '2x1', all))).toEqual(['pump', 'current'])
  })

  it('puts the main field first, then as many of the rest as there is room for, in their order', () => {
    expect(slotsIn(layOut(FIELDS, '1x1', all))).toEqual(['charge', 'voltage'])
    expect(slotsIn(layOut(FIELDS, '2x1', all))).toEqual(['charge', 'voltage', 'current'])
    expect(slotsIn(layOut(FIELDS, '2x2', all))).toEqual(['charge', 'voltage', 'current', 'power', 'temperature'])
  })

  it('gives the place of what the boat doesn’t report to the next field', () => {
    expect(slotsIn(layOut(FIELDS, '2x1', without('voltage')))).toEqual(['charge', 'current', 'power'])
  })

  it('gives a reading in an alarm zone the place of one that is fine, and keeps their order', () => {
    const states: Record<string, number> = { power: 1, temperature: 3, health: 2 }
    const severity = (id: string) => states[id] ?? 0
    expect(slotsIn(layOut(FIELDS, '1x1', all, severity))).toEqual(['charge', 'temperature'])
    expect(slotsIn(layOut(FIELDS, '2x1', all, severity))).toEqual(['charge', 'temperature', 'health'])
    expect(slotsIn(layOut(FIELDS, '2x2', all, severity))).toEqual([
      'charge',
      'voltage',
      'power',
      'temperature',
      'health'
    ])
  })

  it('leads with the first field when none is the main one, or the boat doesn’t report it', () => {
    expect(slotsIn(layOut(FIELDS, '2x1', without('charge')))).toEqual(['voltage', 'current', 'power'])
    const unmarked = FIELDS.map((field) => ({ ...field, main: undefined }))
    expect(slotsIn(layOut(unmarked, '1x1', all))).toEqual(['voltage', 'charge'])
  })

  it('has numbers that are all alike when none is the main one', () => {
    const { fields } = typeOf('charger')!
    const drawn = (size: Size, absent = all) => layOut(fields!, size, absent)
    for (const size of ['1x1', '2x1', '2x2'] as const) expect(drawn(size)).toMatchObject({ show: 'alike' })
    expect(slotsIn(drawn('2x1'))).toEqual(['voltage', 'current'])
    expect(slotsIn(drawn('2x1', without('voltage')))).toEqual(['current', 'temperature'])
    expect(slotsIn(drawn('2x2'))).toEqual(['voltage', 'current', 'temperature'])
    expect(drawn('2x1', without('voltage', 'temperature'))).toMatchObject({ show: 'number' })
  })

  it('gives an equal in an alarm zone the place of one that is fine', () => {
    const { fields } = typeOf('charger')!
    const severity = (id: string) => (id === 'temperature' ? 3 : 0)
    for (const size of ['1x1', '2x1'] as const)
      expect(slotsIn(layOut(fields!, size, all, severity))).toEqual(['voltage', 'temperature'])
  })

  it('has equals only where no field is the main one, whatever the boat reports', () => {
    const { fields } = typeOf('solar-charger')!
    expect(layOut(fields!, '2x1', without('power'))).toMatchObject({ show: 'number' })
  })

  it('draws the main one as its field says', () => {
    for (const [id, show] of [
      ['gauge', 'gauge'],
      ['number', 'number'],
      ['bar', 'level'],
      ['engine', 'gauge'],
      ['battery', 'level']
    ])
      for (const size of typeOf(id!)!.sizes)
        expect(layOut(typeOf(id!)!.fields!, size, all), `${id} at ${size}`).toMatchObject({ is: 'figures', show })
  })

  it('shows as many in a tall tile as in a wide one', () => {
    expect(slotsIn(layOut(FIELDS, '1x2', all))).toEqual(['charge', 'voltage', 'current'])
    expect(slotsIn(layOut(typeOf('engine')!.fields!, '2x1', all))).toEqual(['revolutions', 'coolant', 'oil'])
  })

  it('keeps a reading’s word with it wherever it goes', () => {
    for (const type of ['engine', 'solar-charger'])
      for (const size of ['1x1', '1x2', '2x1', '2x2'] as const)
        for (const absent of [
          all,
          without('revolutions', 'power'),
          without('revolutions', 'oil', 'power', 'current')
        ]) {
          const { fields } = typeOf(type)!
          const drawn = layOut(fields!, size, absent)
          const text = JSON.stringify(drawn)
          for (const { id, label } of fields!)
            if (label) expect(text.includes(`"${label}"`), `${id} at ${size}`).toBe(slotsIn(drawn).includes(id))
        }
  })

  it('has nothing to draw when the boat reports none of them', () => {
    expect(layOut(FIELDS, '1x1', only())).toBeUndefined()
  })
})

describe('layOut with a part of a whole', () => {
  const TANK = typeOf('tank')!.fields!
  const last = (part: Part | undefined) => (part!.children as Part[]).at(-1)

  it('puts both on a line under the level', () => {
    for (const size of ['1x2', '2x1'] as const) {
      expect(slotsIn(layOut(TANK, size, all))).toEqual(['level', 'volume', 'capacity'])
      expect(last(layOut(TANK, size, all))).toMatchObject({ is: 'portion', value: 'volume', of: 'capacity' })
    }
  })

  it('keeps the line for the one the boat reports, and drops it with neither', () => {
    expect(slotsIn(layOut(TANK, '2x1', without('capacity')))).toEqual(['level', 'volume'])
    expect(last(layOut(TANK, '2x1', without('volume')))).toMatchObject({ of: 'capacity', label: 'Capacity' })
    expect(JSON.stringify(layOut(TANK, '2x1', without('volume', 'capacity')))).not.toContain('portion')
  })

  it('leaves the line out of the smallest tile, unless one of them is in an alarm zone', () => {
    expect(slotsIn(layOut(TANK, '1x1', all))).toEqual(['level'])
    const severity = (slot: string) => (slot === 'capacity' ? 2 : 0)
    expect(slotsIn(layOut(TANK, '1x1', all, severity))).toEqual(['level', 'volume', 'capacity'])
  })

  it('gives them the tile when the boat reports no level', () => {
    for (const size of ['1x1', '1x2', '2x1'] as const) {
      expect(layOut(TANK, size, without('level'))!.children).toEqual([{ is: 'value', value: 'volume', of: 'capacity' }])
      expect(layOut(TANK, size, without('level', 'volume'))!.children).toEqual([
        { is: 'value', value: 'capacity', label: 'Capacity' }
      ])
    }
  })

  it('has room for other numbers as well', () => {
    const fields: Field[] = [...TANK, { id: 'temperature', show: 'number', path: 'temperature' }]
    expect(slotsIn(layOut(fields, '1x1', all))).toEqual(['level', 'temperature'])
    expect(slotsIn(layOut(fields, '2x1', all))).toEqual(['level', 'temperature', 'volume', 'capacity'])
  })
})

describe('slotsOf', () => {
  it('has a switch need something that is on or off, with no range to draw against', () => {
    expect(slotsOf([{ id: 'value', show: 'switch', required: true }])).toEqual({
      value: { title: 'Value', kind: 'boolean', required: true }
    })
  })

  it('names each field from its path, unless it has a title', () => {
    const slots = slotsOf(FIELDS)
    expect(slots.charge).toEqual({ title: 'Charge', kind: 'ratio', under: 'capacity.stateOfCharge', scaled: true })
    expect(slots.voltage).toEqual({ title: 'Voltage', kind: 'number', under: 'voltage' })
  })

  it('puts the main field first, so a tap opens what the widget leads with', () => {
    expect(Object.keys(slotsOf(FIELDS)).slice(0, 3)).toEqual(['charge', 'voltage', 'current'])
  })

  it('has a slot for a whole, after the part of it', () => {
    expect(typeOf('tank')!.slots).toEqual({
      level: { title: 'Level', kind: 'ratio', scaled: true, under: 'currentLevel' },
      volume: { title: 'Volume', kind: 'number', under: 'currentVolume' },
      capacity: { title: 'Capacity', kind: 'number', under: 'capacity' }
    })
    expect(Object.keys(typeOf('tank')!.slots)).toEqual(['level', 'volume', 'capacity'])
  })

  it('leaves the path of a field without one to the person', () => {
    expect(typeOf('number')!.slots).toEqual({ value: { title: 'Value', kind: 'number', required: true } })
    expect(typeOf('gauge')!.slots).toEqual({
      value: { title: 'Value', kind: 'number', required: true, scaled: true, dial: true }
    })
    expect(typeOf('bar')!.slots).toEqual({
      value: {
        title: 'Value',
        kind: 'number',
        required: true,
        scaled: true,
        suggest: ['tanks.*.*.currentLevel', 'electrical.batteries.*.capacity.stateOfCharge']
      }
    })
  })

  it('keeps the names and paths that saved widgets use', () => {
    const pathsOf = (id: string) =>
      Object.fromEntries(Object.entries(typeOf(id)!.slots).map(([slot, { under }]) => [slot, under]))
    expect(Object.keys(pathsOf('battery'))).toEqual(['charge', 'voltage', 'current', 'power', 'temperature'])
    expect(pathsOf('engine')).toEqual({
      revolutions: 'revolutions',
      coolant: 'coolantTemperature',
      temperature: 'temperature',
      oil: 'oilPressure',
      alternator: 'alternatorVoltage'
    })
    for (const id of ['charger', 'alternator'])
      expect(pathsOf(id)).toEqual({ voltage: 'voltage', current: 'current', temperature: 'temperature' })
    expect(pathsOf('solar-charger')).toEqual({
      power: 'panelPower',
      panel: 'panelVoltage',
      voltage: 'voltage',
      current: 'current'
    })
  })
})
