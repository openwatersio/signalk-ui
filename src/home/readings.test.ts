import { describe, expect, it } from 'vitest'
import type { Item } from '@/data/model'
import { status } from './readings'

const item = (path: string, value: unknown): Item => ({ path, value, values: {} })

const AT_REST = [item('navigation.state', 'moored'), item('navigation.speedOverGround', 0.03)]

describe('status', () => {
  it('says nothing for a boat that reports nothing', () => {
    expect(status([])).toBeUndefined()
  })
  it('says what a boat at rest is doing', () => {
    expect(status(AT_REST)).toBe('Moored')
  })
  it('adds speed and course when the boat is under way', () => {
    const sailing = [
      item('navigation.state', 'sailing'),
      item('navigation.speedOverGround', 3.2),
      item('navigation.courseOverGroundTrue', 2.478)
    ]
    expect(status(sailing)).toBe('Sailing · 6.2 kn · 142°')
  })
  it('goes by speed when the boat doesn’t say what it is doing', () => {
    expect(status([item('navigation.speedOverGround', 3.2)])).toBe('Under way · 6.2 kn')
    expect(status([item('navigation.speedOverGround', 0.1)])).toBeUndefined()
  })
  it('uses the units the owner chose', () => {
    const speed = {
      ...item('navigation.speedOverGround', 3.2),
      meta: { units: 'm/s', displayUnits: { formula: 'value * 3.6', symbol: 'km/h' } }
    }
    expect(status([speed as Item])).toMatch(/km\/h$/)
  })
})
