import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HOLD, useLately } from './fit'

describe('the room a number is sized for', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  const held = (width: number, of = 'Current A') =>
    renderHook((props: { width: number; of: string }) => useLately([props.width], props.of)[0], {
      initialProps: { width, of }
    })
  const pass = (ms: number) => act(() => void vi.advanceTimersByTime(ms))

  it('is a longer number’s at once', () => {
    const { result, rerender } = held(2)
    rerender({ width: 3, of: 'Current A' })
    expect(result.current).toBe(3)
  })

  it('stays a longer number’s for the hold after it gets shorter', () => {
    const { result, rerender } = held(3)
    rerender({ width: 2, of: 'Current A' })
    expect(result.current).toBe(3)
    pass(HOLD - 1)
    expect(result.current).toBe(3)
    pass(1)
    expect(result.current).toBe(2)
  })

  it('counts the hold from when the number last was that long', () => {
    const { result, rerender } = held(3)
    rerender({ width: 2, of: 'Current A' })
    pass(HOLD - 1)
    rerender({ width: 3, of: 'Current A' })
    rerender({ width: 2, of: 'Current A' })
    pass(HOLD - 1)
    expect(result.current).toBe(3)
    pass(1)
    expect(result.current).toBe(2)
  })

  it('lets go after the hold though the number changes between shorter lengths', () => {
    const { result, rerender } = held(3)
    rerender({ width: 2, of: 'Current A' })
    pass(HOLD / 2)
    rerender({ width: 2.5, of: 'Current A' })
    pass(HOLD / 2)
    expect(result.current).toBe(2.5)
  })

  it('holds a length in between in its turn', () => {
    const { result, rerender } = held(3)
    rerender({ width: 2.5, of: 'Current A' })
    pass(HOLD - 1)
    rerender({ width: 2, of: 'Current A' })
    pass(1)
    expect(result.current).toBe(2.5)
    pass(HOLD)
    expect(result.current).toBe(2)
  })

  it('passes over a length that is much more than the number is now, and still has it when it is needed', () => {
    const { result, rerender } = renderHook(
      (props: { width: number }) => useLately([props.width], 'Current A', 0.6)[0],
      {
        initialProps: { width: 3 }
      }
    )
    rerender({ width: 2 })
    expect(result.current).toBe(2)
    rerender({ width: 2.5 })
    expect(result.current).toBe(3)
  })

  it('holds each of several numbers by itself', () => {
    const { result, rerender } = renderHook((props: { widths: number[] }) => useLately(props.widths, 'Both'), {
      initialProps: { widths: [3, 1] }
    })
    rerender({ widths: [2, 2] })
    expect(result.current).toEqual([3, 2])
    pass(HOLD)
    expect(result.current).toEqual([2, 2])
  })

  it('never has less room than a number needs, however many numbers there are from one moment to the next', () => {
    const { result, rerender } = renderHook((props: { widths: number[] }) => useLately(props.widths, 'Both'), {
      initialProps: { widths: [3, 1] }
    })
    const steps = [[2, 3], [2], [3], [2, 1], [3, 2], [1], [2, 3]]
    for (let round = 0; round < 60; round++)
      for (const widths of steps) {
        rerender({ widths })
        pass((HOLD / 7) * ((round % 5) + 1))
        expect(result.current).toHaveLength(widths.length)
        widths.forEach((width, index) => {
          expect(result.current[index]).toBeGreaterThanOrEqual(width)
          expect(result.current[index]).toBeLessThanOrEqual(3)
        })
      }
  })

  it('starts afresh for another value', () => {
    const { result, rerender } = held(3)
    rerender({ width: 2, of: 'Voltage V' })
    expect(result.current).toBe(2)
  })
})
