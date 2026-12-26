import { expect, it } from 'vitest'
import { readNotification, type BoatNotification } from '@/notifications/model'
import { matches, type Item } from './model'
import { markAt, missingFrom, placedIn, placesOf, withMissing } from './notified'

const itemsAt = (...paths: string[]): Item[] => paths.map((path) => ({ path, value: 1, values: {} }))
const about = (...subjects: string[]) =>
  subjects.map((subject): BoatNotification => readNotification(`notifications.${subject}`, { state: 'warn' })!)

it.each([
  ['beside a group’s data', ['electrical.batteries.house.voltage'], ['electrical.vecan'], ['electrical.vecan']],
  ['several levels down', ['electrical.batteries.house.voltage'], ['electrical.a.b.c'], ['electrical.a.b.c']],
  ['in a group with no data', ['name'], ['electrical.vecan'], ['electrical.vecan']],
  ['at the top', ['name'], ['mob'], ['mob']],
  ['not for a value that is there', ['electrical.vecan'], ['electrical.vecan'], []],
  ['not for a level, which shows it', ['electrical.batteries.house.voltage'], ['electrical.batteries'], []],
  ['not for part of a value, which shows it', ['navigation.position'], ['navigation.position.lost.fix'], []],
  ['below a value that is a level too', ['a.b', 'a.b.c'], ['a.b.d'], ['a.b.d']],
  ['once for one that leads to another', ['name'], ['a.b', 'a.b.c', 'a.b.c'], ['a.b.c']],
  ['not where its address is another vessel’s or none', ['name'], ['sar', 'vessels.pump', 'a..b', 'a/b.c', 'a.'], []]
])('adds a place for a notification %s', (_, paths, subjects, expected) => {
  expect(missingFrom(itemsAt(...paths), about(...subjects))).toEqual(expected)
})

it('names one by what is stored for it, and one at the top in words', () => {
  const [pump, mob] = withMissing(
    [],
    ['tanks.pump', 'mob'],
    [{ displayName: 'Bilge pump', description: 'Under the sole' }, null]
  )
  expect(pump!.meta?.displayName).toBe('Bilge pump')
  expect(matches(pump!, 'sole')).toBe(true)
  expect(mob!.meta?.displayName).toBe('Man overboard')
})

it('puts one about part of a value on that value', () => {
  const placed = placesOf(itemsAt('a.b.c'), about('a.b.c', 'a.b.c.part', 'a.b', 'a.x'))
  expect(placed.map((p) => p.path)).toEqual(['a.b.c', 'a.b.c', 'a.b'])
})

it('marks nothing for what a search or a source has hidden', () => {
  const placed = placesOf(itemsAt('a.b', 'a.b.c', 'a.d'), about('a.b.c'))
  expect(markAt(placed, 'a', true)).toBeDefined()
  expect(markAt(placed, 'a.b')).toBeUndefined()
  // Without the value below it, a.b looks like a value alone, and the notification still isn't about it.
  expect(placedIn(itemsAt('a.b'), placed)).toEqual([])
  expect(placedIn(itemsAt('a.b.c'), placed)).toEqual(placed)
})
