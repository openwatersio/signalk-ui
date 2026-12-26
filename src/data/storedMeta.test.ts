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

it('does the same for metadata that arrives later', () => {
  const items = new Map<string, Item>(flatten({ custom: { temperature: { value: 20 } } }).map((i) => [i.path, i]))
  const meta = [{ path: 'custom.temperature', value: STORED }]
  const delta = { updates: [{ $source: 'a-plugin', meta }] } as unknown as Delta
  applyDelta(items, delta, 0, { newestWins: false })
  expect(items.get('custom.temperature')!.meta).toEqual({ timeout: 30 })
})
