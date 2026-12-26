import { describe, expect, it } from 'vitest'
import type { Status } from '@/server/types'
import type { Plugin } from './model'
import { failing, isOver, notYetFailing, recovered, resume, watch, type Watch } from './failing'

const S = 1000
const MIN = 60 * S
const status = (type: string, message = type): Status[] => [{ id: 'tides', statusType: 'plugin', type, message }]
const ERROR = status('error')
const FINE = status('status')
const on = () => true

/** Looks every five seconds while each status lasts, starting from one that works. */
function after(...spans: [Status[], number][]) {
  let now = 0
  let watched: Watch = watch(undefined, FINE, on, now)
  for (const [statuses, ms] of spans)
    for (const end = now + ms; now < end;) watched = watch(watched, statuses, on, (now += 5 * S))
  return { watched, now, ids: failing(watched).map(({ id }) => id) }
}

describe('failing', () => {
  it('counts after a minute, however the message changes', () => {
    expect(after([ERROR, MIN]).ids).toEqual([])
    expect(after([ERROR, MIN + 5 * S]).ids).toEqual(['tides'])
    expect(after([ERROR, 30 * S], [status('error', 'Try 2'), 35 * S]).ids).toEqual(['tides'])
  })

  it('counts through the moments when it tries again', () => {
    expect(after([ERROR, 30 * S], [FINE, 10 * S], [ERROR, 30 * S]).ids).toEqual(['tides'])
    expect(after([ERROR, 2 * MIN], [FINE, 30 * S]).ids).toEqual(['tides'])
  })

  it('is undecided until the minute is over, or it has worked for one', () => {
    const undecided = (...spans: [Status[], number][]) => notYetFailing(after(...spans).watched)
    expect(undecided([ERROR, 5 * S])).toEqual(['tides'])
    expect(undecided([ERROR, 5 * S], [FINE, 30 * S])).toEqual(['tides'])
    expect(undecided([ERROR, MIN + 5 * S])).toEqual([])
    expect(undecided([ERROR, 5 * S], [FINE, MIN + 5 * S])).toEqual([])
    expect(undecided([FINE, 5 * S])).toEqual([])
  })

  it('doesn’t start counting while it works', () => {
    expect(after([ERROR, 10 * S], [FINE, 55 * S]).ids).toEqual([])
  })

  it('ends once it has worked for a minute, and starts over', () => {
    expect(after([ERROR, 2 * MIN], [FINE, MIN + 5 * S]).ids).toEqual([])
    expect(after([ERROR, 2 * MIN], [FINE, 2 * MIN], [ERROR, 30 * S]).ids).toEqual([])
  })

  it('leaves out one that is turned off, and what isn’t a plugin', () => {
    const { watched, now } = after([ERROR, 2 * MIN])
    expect(failing(watch(watched, ERROR, () => false, now))).toEqual([])
    const connection = [{ ...ERROR[0]!, statusType: 'provider' }]
    expect(after([connection, 2 * MIN]).ids).toEqual([])
  })

  it('says which was failing when the page opened, until it recovers', () => {
    let watched = watch(undefined, ERROR, on, 0)
    watched = watch(watched, ERROR, on, 2 * MIN)
    expect(failing(watched)).toEqual([{ id: 'tides', isOld: true }])
    for (const at of [3, 5]) watched = watch(watched, FINE, on, at * MIN)
    for (const at of [6, 8]) watched = watch(watched, ERROR, on, at * MIN)
    expect(failing(watched)).toEqual([{ id: 'tides', isOld: false }])
  })

  it('starts the minute again after the connection was lost, and keeps what was already failing', () => {
    const start = after([ERROR, 55 * S])
    const back = resume(start.watched, start.now + 10 * MIN)
    expect(failing(watch(back, ERROR, on, start.now + 10 * MIN + 5 * S))).toEqual([])
    const long = after([ERROR, 2 * MIN])
    expect(failing(resume(long.watched, long.now + MIN))).toHaveLength(1)
  })

  it('gives back the same watch when nothing changed', () => {
    const { watched, now } = after([ERROR, 2 * MIN])
    expect(watch(watched, ERROR, on, now + S)).toBe(watched)
  })
})

describe('recovered', () => {
  const is = (...spans: [Status[], number][]) => {
    const { watched, now } = after([ERROR, 2 * MIN], ...spans)
    return recovered(watched, now).length > 0
  }
  it('takes ten minutes of working without a failure between', () => {
    expect(is([FINE, 10 * MIN])).toBe(false)
    expect(is([FINE, 10 * MIN + 5 * S])).toBe(true)
    expect(is([FINE, 9 * MIN], [ERROR, 5 * S], [FINE, 9 * MIN])).toBe(false)
  })
})

describe('isOver', () => {
  const plugin = (more: object) => [{ id: 'tides', ...more } as Plugin]
  const installed = { plugin: { id: 'tides-plugin' } }

  it('ends an error when the plugin has recovered or is uninstalled, whatever it says', () => {
    const failed = plugin({ installed: { ...installed, status: { type: 'error', message: 'Try 7' } } })
    expect(isOver('error tides', failed, [], true)).toBe(false)
    expect(isOver('error tides', plugin({ installed }), [], true)).toBe(false)
    expect(isOver('error tides', plugin({ installed }), ['tides-plugin'], true)).toBe(true)
    expect(isOver('error tides', plugin({}), [], true)).toBe(true)
    expect(isOver('error tides', [], [], true)).toBe(true)
  })

  it('keeps one about a plugin that the store can’t speak for yet', () => {
    expect(isOver('change tides', [], [], false)).toBe(false)
    expect(isOver('change tides', plugin({ installed }), [], false)).toBe(false)
    expect(isOver('change tides', [], [], true)).toBe(true)
  })

  it('ends a failed install when another starts, and one that can’t run when it can', () => {
    expect(isOver('change tides', plugin({ change: { step: 'failed', kind: 'install' } }), [], true)).toBe(false)
    expect(isOver('change tides', plugin({ change: { step: 'working', kind: 'install' } }), [], true)).toBe(true)
    expect(isOver('cantRun tides', plugin({ installed: { cantRun: true } }), [], true)).toBe(false)
    expect(isOver('cantRun tides', plugin({ installed: { cantRun: false } }), [], true)).toBe(true)
  })
})
