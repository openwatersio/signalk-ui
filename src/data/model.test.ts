import { describe, expect, it } from 'vitest'
import contract from '../../test/contract/data.json'
import {
  ago,
  applyDelta,
  asMeta,
  flatten,
  formatValue,
  heardAt,
  itemName,
  leafName,
  levelName,
  levelOf,
  matches,
  timeoutText,
  trailTo,
  type Delta,
  type Item,
  type Meta,
  type Reading
} from './model'

interface Step {
  now: number
  delta: Delta
  newestWins?: boolean
  meta?: Record<string, Meta>
}
/** JSON has no undefined, so the cases give a missing time or a missing piece of metadata as null. */
const withTimes = <T extends Reading>(reading: T) => ({
  ...reading,
  heardAt: reading.heardAt ?? null,
  lastTimestamp: reading.lastTimestamp ?? null
})
/** Matches the fields given, and the sources exactly: toMatchObject passes over any extra ones. */
function expectItem(item: Item | undefined, expected: object) {
  expect(item).toBeDefined()
  const keys = 'meta' in expected ? Object.keys(expected.meta as object) : []
  const meta = Object.fromEntries(keys.map((key) => [key, item!.meta?.[key] ?? null]))
  const values = Object.fromEntries(Object.entries(item!.values).map(([source, r]) => [source, withTimes(r)]))
  expect({ ...withTimes(item!), meta, values }).toMatchObject(expected)
  if ('values' in expected)
    expect(Object.keys(item!.values).sort()).toEqual(Object.keys(expected.values as object).sort())
}
const itemsAt = (paths: string[]): Item[] => paths.map((path) => ({ path, value: 1, values: {} }))

describe('flatten', () => {
  it.each(contract.flatten)('$name', ({ tree, expected }) => {
    const items = flatten(structuredClone(tree))
    expect(items.map((i) => i.path)).toEqual(expected.map((i) => i.path))
    expected.forEach((item, index) => expectItem(items[index], item))
  })
})

describe('applyDelta', () => {
  it.each(contract.applyDelta)('$name', ({ tree, steps, expected }) => {
    const items = new Map(flatten(structuredClone(tree)).map((i) => [i.path, i] as [string, Item]))
    for (const { now, delta, newestWins, meta } of steps as Step[])
      expect(applyDelta(items, delta, now, { newestWins, meta: new Map(Object.entries(meta ?? {})) })).toBe(true)
    for (const [path, item] of Object.entries(expected)) {
      if (item === null) expect(items.has(path)).toBe(false)
      else expectItem(items.get(path), item)
    }
  })

  it('says when a value was last heard from its own timestamp until one arrives', () => {
    expect(heardAt({ timestamp: '1970-01-01T00:00:01Z' })).toBe(1000)
    expect(heardAt({ timestamp: '1970-01-01T00:00:01Z', heardAt: 5000 })).toBe(5000)
    expect(heardAt({})).toBeUndefined()
    // The server's own time for a timeout is when it gave up.
    const timedOut = { timestamp: '1970-01-01T00:00:09Z', timedOut: true }
    expect(heardAt({ ...timedOut, lastTimestamp: '1970-01-01T00:00:01Z' })).toBe(1000)
    expect(heardAt(timedOut)).toBeUndefined()
    expect(timeoutText({ ...timedOut, lastTimestamp: '1970-01-01T00:00:01Z' }, 61_000)).toBe(
      'Timed out · last heard 1 min ago'
    )
    expect(timeoutText(timedOut)).toBe('Timed out')
  })
})

describe('names and values', () => {
  it.each(contract.names)('names "$path"', ({ path, displayName, ...expected }) => {
    // As a screen gets it: a name that isn't text is no name.
    const item = { path, meta: asMeta({ displayName }) }
    expect({ itemName: itemName(item), leafName: leafName(item), levelName: levelName(path) }).toEqual(expected)
  })

  it.each(contract.values)('shows $name', ({ value, meta, expected }) => {
    expect(formatValue(value, meta as Meta, '')).toBe(expected)
  })

  it.each(contract.sides)('shows $name', ({ path, value, meta, expected }) => {
    expect(formatValue(value, meta, path)).toBe(expected)
  })

  it.each(contract.matches)('searches for "$query"', ({ query, path, tree, expected }) => {
    expect(
      matches(
        flatten(structuredClone(tree)).find((i) => i.path === path)!,
        query
      )
    ).toBe(expected)
  })

  it.each(contract.ago)('says $seconds seconds as "$expected"', ({ seconds, expected }) => {
    const now = Date.parse('2026-06-01T00:10:00Z')
    expect(ago(now - seconds * 1000, now)).toBe(expected)
    expect(ago(new Date(now - seconds * 1000).toISOString(), now)).toBe(expected)
  })
})

describe('the tree', () => {
  it.each(contract.levels)('$name', ({ paths, path, expected }) => {
    const { own, values, levels } = levelOf(itemsAt(paths), path)
    expect({ own: own?.path, values: values.map((i) => i.path), levels }).toEqual({ own: undefined, ...expected })
  })

  it.each(contract.trails)('$name', ({ paths, path, expected }) => {
    const { levels, value = null } = trailTo(itemsAt(paths), path)
    expect({ levels, value }).toEqual(expected)
  })
})
