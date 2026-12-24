import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Leaving } from './Leaving'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

const onLeave = vi.fn()
const toast = (names: string) => (
  <Leaving names={names} onLeave={onLeave}>
    <button>Close</button>
  </Leaving>
)
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms))

it('counts again when what it shows changes', () => {
  const { rerender } = render(toast('fuel 0'))
  wait(7000)
  rerender(toast('fuel 1'))
  wait(7000)
  expect(onLeave).not.toHaveBeenCalled()
  wait(1000)
  expect(onLeave).toHaveBeenCalledOnce()
})

it('waits for both the pointer and the focus to go', () => {
  onLeave.mockClear()
  render(toast('fuel 0'))
  const button = screen.getByRole('button')
  // jsdom's pointer events carry no pointer type.
  const over = Object.assign(new MouseEvent('pointerover', { bubbles: true }), { pointerType: 'mouse' })
  act(() => button.focus())
  fireEvent(button, over)
  fireEvent.pointerOut(button)
  wait(20_000)
  expect(onLeave).not.toHaveBeenCalled()
  act(() => button.blur())
  wait(8000)
  expect(onLeave).toHaveBeenCalledOnce()
})
