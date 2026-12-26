import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HOLD, useHeld } from './fit'

describe('the room a number is sized for', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  const held = (width: number, of = 'Current A') =>
    renderHook((props: { width: number; of: string }) => useHeld(props.width, props.of), {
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

  it('starts afresh for another value', () => {
    const { result, rerender } = held(3)
    rerender({ width: 2, of: 'Voltage V' })
    expect(result.current).toBe(2)
  })
})
