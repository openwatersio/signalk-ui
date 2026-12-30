import { expect, it } from 'vitest'
import { addEnded, without } from './ended'
import { readNotification } from './model'

const anchor = { state: 'alarm', message: 'The anchor is dragging' }
const raised = (path: string, value: object = anchor, source?: string) =>
  readNotification(`notifications.${path}`, value, undefined, source)!
const pathsOf = (all: readonly { path: string }[]) => all.map(({ path }) => path.slice('notifications.'.length))

it('keeps what ended before anyone acknowledged it, newest first', () => {
  const first = addEnded([], [raised('a')], 1000)
  const both = addEnded(first, [raised('b'), raised('c', { ...anchor, status: { acknowledged: true } })], 2000)
  expect(pathsOf(both)).toEqual(['b', 'a'])
  expect(addEnded(both, [])).toBe(both)
})

it('has one row for a value that hovers at its limit, for the last time it ended', () => {
  const twice = addEnded(addEnded([], [raised('a')], 1000), [raised('a')], 2000)
  expect(twice.map(({ endedAt }) => endedAt)).toEqual([2000])
})

it('takes one off when it is raised again, under a new id too', () => {
  const byId = (id: string, message = anchor.message) => raised(`navigation.anchor.${id}`, { ...anchor, message, id })
  const ended = addEnded([], [raised('a'), byId('1')], 1000)
  expect(pathsOf(without(ended, [raised('a')]))).toEqual(['navigation.anchor.1'])
  expect(pathsOf(without(ended, [byId('2')]))).toEqual(['a'])
  // Another ship is another danger.
  expect(without(ended, [byId('2', 'Something else')])).toBe(ended)
})

it('keeps two apart that Signal K has at the same path, and joins two that say the same', () => {
  const ship = (id: string, message: string) =>
    raised('navigation.collision', { state: 'alarm', message, id }, 'notificationsApi')
  const first = addEnded([], [ship('1', 'Nordic Star')], 1000)
  expect(without(first, [ship('2', 'Ever Given')])).toBe(first)
  const both = addEnded(first, [ship('2', 'Ever Given'), ship('3', 'Ever Given')])
  expect(both.map(({ id }) => id)).toEqual(['3', '1'])
})

it('knows one by its path when its message and its id are new, as after Signal K restarts', () => {
  const battery = (id: string, percent: number) =>
    raised('electrical.batteries.house', { state: 'warn', message: `House battery is at ${percent}%`, id }, 'monitor')
  expect(without([battery('1', 20)], [battery('2', 19)])).toEqual([])
})
