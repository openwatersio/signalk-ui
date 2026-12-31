// @vitest-environment jsdom
/* Which plugins have failed for long enough is in test/contract/housekeeping.json. */

import { describe, expect, it } from 'vitest'
import type { Status } from '@/server/types'
import { failing, watch, type Watch } from './failing'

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
  it('says which was failing when the page opened, until it recovers', () => {
    let watched = watch(undefined, ERROR, on, 0)
    watched = watch(watched, ERROR, on, 2 * MIN)
    expect(failing(watched)).toEqual([{ id: 'tides', isOld: true }])
    for (const at of [3, 5]) watched = watch(watched, FINE, on, at * MIN)
    for (const at of [6, 8]) watched = watch(watched, ERROR, on, at * MIN)
    expect(failing(watched)).toEqual([{ id: 'tides', isOld: false }])
  })

  it('gives back the same watch when nothing changed', () => {
    const { watched, now } = after([ERROR, 2 * MIN])
    expect(watch(watched, ERROR, on, now + S)).toBe(watched)
  })
})
