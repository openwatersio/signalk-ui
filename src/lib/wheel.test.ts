// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createWheelSteps } from './wheel'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

const { DOM_DELTA_LINE, DOM_DELTA_PIXEL } = WheelEvent

it('steps once for each scroll, however long it coasts', () => {
  const wheel = createWheelSteps()
  const scroll = (delta: number) => wheel.step(delta, DOM_DELTA_PIXEL)
  expect([20, 20, 20, 60, 60].map(scroll)).toEqual([0, 0, 1, 0, 0])
  vi.advanceTimersByTime(200)
  expect(scroll(-60)).toBe(-1)
})

it('counts a wheel that scrolls by lines', () => {
  expect(createWheelSteps().step(3, DOM_DELTA_LINE)).toBe(1)
})
