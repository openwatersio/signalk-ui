import { describe, expect, it } from 'vitest'
import type { SlotData } from './slots'
import { partFor, resolve, roleFor, slotsIn, textOf, type Scope } from './tree'

const slot = (more: Partial<SlotData>): SlotData => ({
  isSet: true,
  isKnown: true,
  isWritable: false,
  text: '—',
  name: '',
  zones: [],
  state: 'normal',
  isStale: false,
  isNow: true,
  textFor: String,
  shown: String,
  read: () => ({ text: '—' }),
  ...more
})
const scope: Scope = {
  slots: {
    level: slot({ value: 0.62, text: '62%', scale: { lower: 0, upper: 1 } }),
    speed: slot({ value: 3.1, text: '6.0', unit: 'kn', state: 'warn' }),
    silent: slot({})
  },
  options: { label: 'Port tank', count: 3, nested: { no: true } }
}

describe('partFor', () => {
  const small = { is: 'value', sizes: ['1x1'] }
  const rest = { is: 'stack' }

  it('draws a body that is one part at every size', () => {
    expect(partFor(rest, '2x2')).toBe(rest)
  })

  it('draws the first alternative made for the size', () => {
    expect(partFor([small, rest], '1x1')).toBe(small)
    expect(partFor([small, rest], '2x1')).toBe(rest)
    expect(partFor([small], '2x1')).toBeUndefined()
  })

  it('passes over what isn’t a part', () => {
    expect(partFor([null, 'stack', rest], '1x1')).toBe(rest)
    expect(partFor('stack', '1x1')).toBeUndefined()
  })
})

describe('resolve', () => {
  it('leaves a literal as it is', () => {
    expect(resolve('Fuel', scope)).toBe('Fuel')
    expect(resolve(4, scope)).toBe(4)
    expect(resolve(false, scope)).toBe(false)
  })

  it('reads a slot as its text with its unit, or raw', () => {
    expect(resolve({ slot: 'speed' }, scope)).toBe('6.0 kn')
    expect(resolve({ slot: 'level' }, scope)).toBe('62%')
    expect(resolve({ slot: 'speed', raw: true }, scope)).toBe(3.1)
    expect(resolve({ slot: 'silent' }, scope)).toBe('—')
    expect(resolve({ slot: 'silent', raw: true }, scope)).toBeUndefined()
    expect(resolve({ slot: 'nope' }, scope)).toBeUndefined()
  })

  it('reads an option, when it is something that can be shown', () => {
    expect(resolve({ option: 'label' }, scope)).toBe('Port tank')
    expect(resolve({ option: 'nested' }, scope)).toBeUndefined()
    expect(resolve({ option: 'nope' }, scope)).toBeUndefined()
  })

  it('maps a value from one range to another, held to its ends', () => {
    expect(resolve({ slot: 'level', from: [0, 1], to: [0, 100] }, scope)).toBe(62)
    expect(resolve({ slot: 'speed', from: [0, 2], to: [-35, 35] }, scope)).toBe(35)
    expect(resolve({ slot: 'level', map: 'scale', to: [0, 270] }, scope)).toBeCloseTo(167.4)
    expect(resolve({ slot: 'silent', from: [0, 1], to: [0, 100] }, scope)).toBeUndefined()
    expect(resolve({ slot: 'level', from: [1, 1], to: [0, 100] }, scope)).toBeUndefined()
  })

  it('gives the color role of the zone a value is in', () => {
    expect(resolve({ slot: 'speed', map: 'zone' }, scope)).toBe('warn')
    expect(resolve({ slot: 'level', map: 'zone' }, scope)).toBe('text')
    expect(roleFor({ slot: 'speed', map: 'zone' }, scope)).toBe('warn')
    expect(roleFor('#ff0000', scope)).toBeUndefined()
  })

  it('compares a value', () => {
    expect(resolve({ slot: 'speed', above: 3 }, scope)).toBe(true)
    expect(resolve({ slot: 'speed', below: 3 }, scope)).toBe(false)
    expect(resolve({ slot: 'level', equals: 0.62 }, scope)).toBe(true)
    expect(resolve({ slot: 'silent', below: 3 }, scope)).toBe(false)
  })

  it('chooses between two values, and joins text', () => {
    const low = { when: { slot: 'level', below: 0.25 }, then: 'Low', else: { slot: 'level' } }
    expect(resolve(low, scope)).toBe('62%')
    expect(resolve({ join: [{ option: 'label' }, ': ', low] }, scope)).toBe('Port tank: 62%')
    expect(textOf({ join: [{ slot: 'nope' }, 'x'] }, scope)).toBe('x')
  })

  it('comes to nothing for what it doesn’t know', () => {
    expect(resolve({ compute: '1 + 1' }, scope)).toBeUndefined()
    expect(resolve(null, scope)).toBeUndefined()
    expect(textOf({ slot: 'speed', above: 1 }, scope)).toBe('')
  })
})

describe('slotsIn', () => {
  it('finds every slot a body draws from', () => {
    const body = [
      { sizes: ['1x1'], is: 'value', value: 'level' },
      {
        is: 'stack',
        children: [
          { is: 'bar', value: 'level' },
          { is: 'label', text: { join: [{ slot: 'capacity' }, ' left'] } },
          { is: 'icon', name: 'fuel', color: { slot: 'temperature', map: 'zone' } }
        ]
      }
    ]
    expect(slotsIn(body).sort()).toEqual(['capacity', 'level', 'temperature'])
  })
})
