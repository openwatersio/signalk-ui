import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { PassingMessages } from './PassingMessages'

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  render(<PassingMessages />)
})
afterEach(async () => {
  act(() => void toast.dismiss())
  await wait(100)
  vi.useRealTimers()
})

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
const says = () => screen.getByRole('region', { name: 'Messages' }).textContent
/** Says something, and lets it be drawn. */
const say = async (what: () => unknown) => {
  act(() => void what())
  await wait(50)
}

it('keeps an error in view when something else turns out well', async () => {
  await say(() => toast.error('Couldn’t save', { description: 'npm is busy' }))
  await say(() => toast.success('Saved'))
  expect(says()).toBe('Couldn’t savenpm is busyand 1 more')
  // Then the rest, one at a time.
  await wait(4100)
  expect(says()).toBe('Saved')
  await wait(4100)
  expect(says()).toBe('')
})

it('says the same thing once', async () => {
  await say(() => toast.success('Saved'))
  await say(() => toast.success('Saved'))
  expect(says()).toBe('Saved')
  await wait(4100)
  expect(says()).toBe('')
})

it('stays while something is going on, and says how it turned out', async () => {
  let finish = () => {}
  await say(() =>
    toast.promise(new Promise<void>((resolve) => (finish = resolve)), { loading: 'Checking…', success: 'Checked' })
  )
  await wait(10_000)
  expect(says()).toBe('Checking…')
  await say(() => finish())
  expect(says()).toBe('Checked')
  await wait(4100)
  expect(says()).toBe('')
})

it('can be closed', async () => {
  await say(() => toast.success('Saved'))
  await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(screen.getByRole('button', { name: 'Close' }))
  await wait(100)
  expect(says()).toBe('')
})

it('can be closed while something is going on, and still says how it turned out', async () => {
  let finish = () => {}
  await say(() =>
    toast.promise(new Promise<void>((resolve) => (finish = resolve)), { loading: 'Checking…', success: 'Checked' })
  )
  await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(screen.getByRole('button', { name: 'Close' }))
  await wait(100)
  expect(says()).toBe('')
  await say(() => finish())
  expect(says()).toBe('Checked')
})
