import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Item } from './model'
import { usePausableData } from './pause'
import { SELF, type Vessel } from './vessels'

const OTHER = 'vessels.urn:mrn:imo:mmsi:244710820'
const vessel = (context: string): Vessel => ({ context, kind: 'vessels', heardAt: 0 })
const item = (path: string, value: unknown, more: Partial<Item> = {}): Item => ({ path, value, values: {}, ...more })

type Data = { items: Item[]; isCurrent: boolean; isPending?: boolean; error?: Error | null }
const server = vi.hoisted(() => ({
  data: {} as Record<string, Data>,
  vessels: {} as { data?: Vessel[]; isCurrent?: boolean }
}))
vi.mock('./useBoatData', () => ({
  useBoatData: (context = 'vessels.self') => ({ isPending: false, error: null, ...server.data[context] })
}))
vi.mock('@/server/connection', () => ({ useVessels: () => ({ isCurrent: true, ...server.vessels }) }))

const own = (items: Item[], isCurrent = true) => (server.data[SELF] = { items, isCurrent })
const other = (items: Item[], isCurrent = true) => (server.data[OTHER] = { items, isCurrent })
const start = (context = SELF) => renderHook(({ context }) => usePausableData(context), { initialProps: { context } })
const values = (items: readonly Item[]) => Object.fromEntries(items.map((i) => [i.path, i.value]))

beforeEach(() => {
  vi.useFakeTimers({ now: 1_000_000 })
  own([item('depth', 9)])
  other([item('speed', 5)])
  server.vessels = { data: [vessel(OTHER)] }
})
afterEach(() => vi.useRealTimers())

it('holds values, what times out, and what comes and goes, until resumed', () => {
  const { result, rerender } = start()
  act(() => result.current.pause())
  own([item('depth', undefined, { timedOut: true }), item('wind', 3)])
  server.vessels = { data: [] }
  rerender({ context: SELF })
  expect(result.current.own.items).toEqual([item('depth', 9)])
  expect(result.current.vessels).toHaveLength(1)
  expect(result.current.isNew('wind')).toBe(true)
  act(() => result.current.resume())
  expect(result.current.own.items).toHaveLength(2)
  expect(result.current.vessels).toEqual([])
  expect(result.current.pausedAt).toBeUndefined()
})

it('shows a name, unit or limit that changes while paused', () => {
  own([item('depth', 9, { meta: { displayName: 'Depth' } })])
  const { result, rerender } = start()
  act(() => result.current.pause())
  own([item('depth', 2, { meta: { displayName: 'Under the keel' } })])
  rerender({ context: SELF })
  expect(result.current.own.items).toEqual([item('depth', 9, { meta: { displayName: 'Under the keel' } })])
})

it('holds a vessel opened while paused from when the server answers, and says when', () => {
  other([item('speed', 5)], false)
  const { result, rerender } = start()
  act(() => result.current.pause())
  vi.advanceTimersByTime(60_000)
  // It still has what it read the last time this vessel was open, which could be from hours ago.
  rerender({ context: OTHER })
  expect(result.current.shown).toMatchObject({ items: [], isPending: true })
  other([item('speed', 7)])
  rerender({ context: OTHER })
  expect(values(result.current.shown.items)).toEqual({ speed: 7 })
  expect(result.current.heldAt).toBe(1_060_000)
  expect(result.current.pausedAt).toBe(1_000_000)
  other([item('speed', 8)])
  rerender({ context: OTHER })
  // Going elsewhere and coming back keeps the same moment.
  rerender({ context: SELF })
  expect(values(result.current.shown.items)).toEqual({ depth: 9 })
  rerender({ context: OTHER })
  expect(values(result.current.shown.items)).toEqual({ speed: 7 })
})

it('keeps a vessel nobody hears empty, and says why one couldn’t be read', () => {
  other([])
  const { result, rerender } = start(OTHER)
  act(() => result.current.pause())
  expect(result.current.shown).toMatchObject({ items: [], isPending: false })
  other([item('speed', 5)])
  rerender({ context: OTHER })
  expect(result.current.shown.items).toEqual([])

  const GONE = 'vessels.gone'
  server.data[GONE] = { items: [], isCurrent: false, error: new Error('Gone') }
  rerender({ context: GONE })
  expect(result.current.shown).toMatchObject({ isPending: false, error: new Error('Gone') })
})

it('never holds notifications', () => {
  const fire = 'notifications.fire'
  own([item('depth', 9), item(fire, { state: 'emergency' })])
  const { result, rerender } = start()
  act(() => result.current.pause())
  own([item('depth', 2), item(fire, null), item('notifications.mob', { state: 'emergency' })])
  rerender({ context: SELF })
  expect(values(result.current.own.items)).toEqual({
    depth: 9,
    [fire]: null,
    'notifications.mob': { state: 'emergency' }
  })
})

it('can’t pause until what is shown is current, which would lose what someone is editing', () => {
  own([item('depth', 9)], false)
  const { result, rerender } = start()
  expect(result.current.canPause).toBe(false)
  own([item('depth', 9)])
  server.vessels = { data: [vessel(OTHER)], isCurrent: false }
  rerender({ context: SELF })
  expect(result.current.canPause).toBe(false)
  server.vessels = { data: [vessel(OTHER)] }
  rerender({ context: SELF })
  expect(result.current.canPause).toBe(true)
})
