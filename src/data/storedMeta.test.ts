import { expect, it } from 'vitest'
import { applyDelta, asMeta, flatten, itemName, type Delta, type Item } from './model'

// Signal K stores whatever it is given, and a screen would otherwise get a number where it expects a name.
const STORED = { displayName: 23, shortName: ['T'], longName: null, units: 7, description: {}, timeout: 30 }

it('leaves out a name or unit that isn’t text, and keeps the rest', () => {
  expect(asMeta(STORED)).toEqual({ timeout: 30 })
  expect(asMeta({ displayName: 'Cabin', units: 'K', zones: [] })).toEqual({
    displayName: 'Cabin',
    units: 'K',
    zones: []
  })
  expect(asMeta('Cabin')).toBeUndefined()
  expect(asMeta(undefined)).toBeUndefined()
})

it('returns metadata that is all usable as it is', () => {
  const meta = { displayName: 'Cabin', units: 'K' }
  expect(asMeta(meta)).toBe(meta)
})

it('names a value from its path when the name stored for it isn’t text', () => {
  const [item] = flatten({ custom: { temperature: { value: 20, meta: STORED } } })
  expect(item!.meta).toEqual({ timeout: 30 })
  expect(itemName(item!)).toBe(itemName({ path: 'custom.temperature' }))
})

const later = (before: object | undefined, value: object, $source = 'a-plugin') => {
  const tree = { custom: { temperature: { value: 20, ...(before && { meta: before }) } } }
  const items = new Map<string, Item>(flatten(tree).map((i) => [i.path, i]))
  const delta = { updates: [{ $source, meta: [{ path: 'custom.temperature', value }] }] } as unknown as Delta
  applyDelta(items, delta, 0, { newestWins: false })
  return items.get('custom.temperature')!.meta
}

it('does the same for metadata that arrives later', () => {
  expect(later(undefined, STORED)).toEqual({ timeout: 30 })
  expect(later(undefined, STORED, 'defaults')).toEqual({ timeout: 30 })
})

// The server has the new one by then, so the old name would be one it no longer has.
it('drops the name and unit a plugin replaces with ones that aren’t text', () => {
  const before = { displayName: 'Cabin', units: 'K', timeout: 30 }
  expect(later(before, { displayName: 23, units: 7 })).toEqual({ timeout: 30 })
  expect(later(before, { displayName: null })).toEqual({ units: 'K', timeout: 30 })
  expect(later(before, { timeout: 60 })).toEqual({ displayName: 'Cabin', units: 'K', timeout: 60 })
  // Metadata that isn't a set of fields adds nothing.
  expect(later(before, ['a', 'b'])).toEqual(before)
  expect(later(before, 'abc' as unknown as object)).toEqual(before)
})

it('checks the unit and description of each part of a value', () => {
  const properties = { roll: { units: 7, description: 'Roll' }, pitch: { units: 'rad' }, yaw: 'none' }
  expect(asMeta({ units: 'rad', properties })).toEqual({
    units: 'rad',
    properties: { roll: { description: 'Roll' }, pitch: { units: 'rad' } }
  })
})
