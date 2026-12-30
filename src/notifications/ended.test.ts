import { expect, it } from 'vitest'
import { addEnded, stillKept, without } from './ended'
import { readNotification } from './model'

const anchor = { state: 'alarm', message: 'The anchor is dragging' }
const raised = (path: string, value: object = anchor) => readNotification(`notifications.${path}`, value)!
const pathsOf = (all: readonly { path: string }[]) => all.map(({ path }) => path.slice('notifications.'.length))

it('keeps what ended before anyone acknowledged it, newest first', () => {
  const first = addEnded([], [raised('a')], 1000, 1000)
  const both = addEnded(first, [raised('b'), raised('c', { ...anchor, status: { acknowledged: true } })], 2000, 2000)
  expect(pathsOf(both)).toEqual(['b', 'a'])
  expect(addEnded(both, [], 3000)).toBe(both)
})

it('has one row for a value that hovers at its limit, for the last time it ended', () => {
  const twice = addEnded(addEnded([], [raised('a')], 1000, 1000), [raised('a')], 2000, 2000)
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

it('forgets one after a day', () => {
  const ended = addEnded([], [raised('a')], 0)
  expect(stillKept(ended, 86_399_000)).toBe(ended)
  expect(stillKept(ended, 86_400_000)).toEqual([])
})
