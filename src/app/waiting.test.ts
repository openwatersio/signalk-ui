import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { needsRestartFor, sawUptime, useWaiting, wentAway } from './waiting'

describe('settings waiting for a restart', () => {
  afterEach(() => {
    // Connecting to a server started after everything, to start each test empty and fresh.
    act(() => {
      wentAway()
      sawUptime(0, Infinity)
      wentAway()
    })
    vi.useRealTimers()
  })

  it('stays while Signal K keeps running, and goes when it starts again', () => {
    vi.useFakeTimers({ now: 100_000 })
    const { result } = renderHook(useWaiting)
    act(() => sawUptime(50))
    act(() => needsRestartFor('Server options'))
    // A message held up while the tablet slept.
    vi.setSystemTime(700_000)
    act(() => sawUptime(60))
    expect(result.current.map((w) => w.name)).toEqual(['Server options'])
    act(() => sawUptime(5))
    expect(result.current).toEqual([])
  })

  it('stays after connecting again to a server that kept running', () => {
    vi.useFakeTimers({ now: 100_000 })
    const { result } = renderHook(useWaiting)
    act(() => sawUptime(50))
    act(() => needsRestartFor('Server options'))
    act(() => wentAway())
    vi.setSystemTime(700_000)
    act(() => sawUptime(650))
    expect(result.current.map((w) => w.name)).toEqual(['Server options'])
  })

  it('goes when it restarted while the page was away, even if it has been up longer since', () => {
    vi.useFakeTimers({ now: 100_000 })
    const { result } = renderHook(useWaiting)
    act(() => sawUptime(45))
    act(() => needsRestartFor('Security'))
    act(() => wentAway())
    vi.setSystemTime(700_000)
    act(() => sawUptime(120))
    expect(result.current).toEqual([])
  })

  it('goes when saved before the first message, and it restarted since', () => {
    vi.useFakeTimers({ now: 100_000 })
    const { result } = renderHook(useWaiting)
    act(() => needsRestartFor('Security'))
    vi.setSystemTime(200_000)
    act(() => sawUptime(30))
    expect(result.current).toEqual([])
  })

  it('keeps one saved after the restart, before its first message', () => {
    vi.useFakeTimers({ now: 100_000 })
    const { result } = renderHook(useWaiting)
    act(() => sawUptime(50))
    act(() => needsRestartFor('Security'))
    vi.setSystemTime(110_000)
    act(() => needsRestartFor('Security'))
    act(() => sawUptime(5))
    expect(result.current.map((w) => w.name)).toEqual(['Security'])
  })

  describe('after a reload', () => {
    const reload = async () => {
      vi.resetModules()
      return import('./waiting')
    }

    it('stays while Signal K keeps running', async () => {
      vi.useFakeTimers({ now: 100_000 })
      act(() => sawUptime(50))
      act(() => needsRestartFor('Server options'))
      const page = await reload()
      const { result } = renderHook(page.useWaiting)
      expect(result.current.map((w) => w.name)).toEqual(['Server options'])
      vi.setSystemTime(700_000)
      act(() => page.sawUptime(650))
      expect(result.current.map((w) => w.name)).toEqual(['Server options'])
    })

    it('goes if Signal K restarted before the page came back', async () => {
      vi.useFakeTimers({ now: 100_000 })
      act(() => sawUptime(50))
      act(() => needsRestartFor('Server options'))
      const page = await reload()
      const { result } = renderHook(page.useWaiting)
      vi.setSystemTime(700_000)
      act(() => page.sawUptime(30))
      expect(result.current).toEqual([])
      expect(localStorage.getItem('signalk-ui.waiting')).toBeNull()
    })
  })

  it('follows another tab', () => {
    const { result } = renderHook(useWaiting)
    const saved = JSON.stringify([{ name: 'Backup', at: Date.now() }])
    act(() => {
      localStorage.setItem('signalk-ui.waiting', saved)
      window.dispatchEvent(new StorageEvent('storage', { key: 'signalk-ui.waiting', newValue: saved }))
    })
    expect(result.current.map((w) => w.name)).toEqual(['Backup'])
  })
})
