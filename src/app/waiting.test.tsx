import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { isWaitingFor, needsNoRestartFor, needsRestartFor, sawUptime, useWaiting, wentAway } from './waiting'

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
      expect(localStorage.getItem('signalk-ui.waiting.Server options')).toBeNull()
    })
  })

  it('follows another tab', () => {
    const { result } = renderHook(useWaiting)
    act(() => {
      localStorage.setItem('signalk-ui.waiting.Backup', String(Date.now()))
      window.dispatchEvent(new StorageEvent('storage', { key: 'signalk-ui.waiting.Backup' }))
    })
    expect(result.current.map((w) => w.name)).toEqual(['Backup'])
  })

  it('keeps what another tab saved just before, while its storage event is on the way', () => {
    const { result } = renderHook(useWaiting)
    localStorage.setItem('signalk-ui.waiting.Backup', String(Date.now()))
    act(() => needsRestartFor('Security'))
    expect(result.current.map((w) => w.name).sort()).toEqual(['Backup', 'Security'])
    expect(localStorage.getItem('signalk-ui.waiting.Backup')).not.toBeNull()
  })

  it('keeps a newer one another tab saved when this tab sees the restart', () => {
    vi.useFakeTimers({ now: 100_000 })
    const { result } = renderHook(useWaiting)
    act(() => needsRestartFor('Security'))
    // Signal K restarted at 150 s, and another tab saved Security again at 190 s.
    localStorage.setItem('signalk-ui.waiting.Security', '190000')
    vi.setSystemTime(200_000)
    act(() => sawUptime(50))
    expect(result.current).toEqual([])
    expect(localStorage.getItem('signalk-ui.waiting.Security')).toBe('190000')
    localStorage.removeItem('signalk-ui.waiting.Security')
  })

  it('keeps one the browser would not store when another tab changes storage', () => {
    const { result } = renderHook(useWaiting)
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    act(() => needsRestartFor('Security'))
    setItem.mockRestore()
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'signalk-ui.waiting.Other' }))
    })
    expect(result.current.map((w) => w.name)).toEqual(['Security'])
  })

  it('withdraws one that turned out not to be needed, and leaves the others', () => {
    vi.useFakeTimers({ now: 100_000 })
    const { result } = renderHook(useWaiting)
    act(() => void needsRestartFor('Security'))
    let asked = 0
    act(() => void (asked = needsRestartFor('Restored backup')))
    expect(isWaitingFor('Restored backup')).toBe(true)
    act(() => needsNoRestartFor('Restored backup', asked))
    expect(isWaitingFor('Restored backup')).toBe(false)
    expect(result.current.map((w) => w.name)).toEqual(['Security'])
    expect(localStorage.getItem('signalk-ui.waiting.Restored backup')).toBeNull()
  })

  it('leaves one that was asked for again since', () => {
    vi.useFakeTimers({ now: 100_000 })
    const { result } = renderHook(useWaiting)
    let asked = 0
    act(() => void (asked = needsRestartFor('Restored backup')))
    // Another restore, here or in another tab, asks for the same restart later.
    vi.setSystemTime(200_000)
    act(() => void needsRestartFor('Restored backup'))
    act(() => needsNoRestartFor('Restored backup', asked))
    expect(result.current.map((w) => w.name)).toEqual(['Restored backup'])
    expect(localStorage.getItem('signalk-ui.waiting.Restored backup')).toBe('200000')
  })
})
