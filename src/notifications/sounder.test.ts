import { afterEach, beforeEach, expect, it, vi, type MockInstance } from 'vitest'
import { connection } from '@/server/connection'
import { readNotification } from './model'
import { Player } from './player'
import { sounder } from './sounder'

const START = Date.parse('2026-01-01T00:00:00Z')

/** What the connection would do on hearing from the boat. */
let tell: () => void
const raised = (state: string, method = ['visual', 'sound']) =>
  readNotification('notifications.navigation.anchor', { state, message: 'Dragging', method }, undefined, 'anchor')!

function hears(change: Partial<typeof connection>) {
  Object.assign(connection, change)
  tell()
}

let stop: () => void
let chime: MockInstance<Player['chime']>
beforeEach(() => {
  vi.useFakeTimers({ now: START })
  vi.spyOn(connection, 'subscribe').mockImplementation((notify) => {
    tell = notify
    return () => true
  })
  Object.assign(connection, {
    hasNotifications: false,
    isUpToDate: false,
    opens: 1,
    state: 'open',
    boatAhead: 0,
    notifications: []
  })
  chime = vi.spyOn(Player.prototype, 'chime').mockReturnValue(true)
  stop = sounder.start()
})
afterEach(() => {
  stop()
  sounder.soundAgain()
  sounder.change({ isOn: true })
  Object.assign(connection, { state: 'connecting' })
  localStorage.clear()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

it('sounds for an alarm until someone answers', () => {
  hears({ hasNotifications: true, isUpToDate: true, notifications: [raised('alarm')] })
  expect(sounder.state).toEqual({ is: 'sounding', level: 'alarm' })
  hears({ notifications: [{ ...raised('alarm'), isAcknowledged: true }] })
  expect(sounder.state).toBeUndefined()
})

it('goes on while a connection that came back is sending everything again', () => {
  hears({ hasNotifications: true, isUpToDate: true, notifications: [raised('alarm')] })
  hears({ opens: 2, isUpToDate: false, notifications: [] })
  expect(sounder.state).toEqual({ is: 'sounding', level: 'alarm' })
  hears({ isUpToDate: true })
  expect(sounder.state).toBeUndefined()
})

it('is quiet for a minute in an emergency, and then sounds by itself', () => {
  hears({ hasNotifications: true, isUpToDate: true, notifications: [raised('emergency', [])] })
  sounder.quietDevice()
  expect(sounder.state).toEqual({ is: 'quiet', until: START + 60_000 })
  vi.advanceTimersByTime(59_000)
  expect(sounder.state?.is).toBe('quiet')
  vi.advanceTimersByTime(2000)
  expect(sounder.state).toEqual({ is: 'sounding', level: 'emergency' })
})

it('sounds by itself for a warning nobody has answered for five minutes', () => {
  hears({ hasNotifications: true, isUpToDate: true, notifications: [raised('warn')] })
  vi.advanceTimersByTime(299_000)
  expect(sounder.state).toBeUndefined()
  vi.advanceTimersByTime(2000)
  expect(sounder.state).toEqual({ is: 'sounding', level: 'warn' })
})

it('makes no sound at all with sound turned off, and remembers it', () => {
  hears({ hasNotifications: true, isUpToDate: true, notifications: [raised('emergency')] })
  sounder.change({ isOn: false, volume: 80 })
  expect(sounder.state).toBeUndefined()
  expect(JSON.parse(localStorage.getItem('signalk-ui.sound')!)).toEqual({ isOn: false, volume: 80 })
})

const listens = () => hears({ hasNotifications: true, isUpToDate: true })

it('chimes for a warning a moment after it arrives, unless it has ended or sound was turned off', () => {
  listens()
  hears({ notifications: [raised('warn')] })
  vi.advanceTimersByTime(500)
  expect(chime.mock.calls).toEqual([['warning']])
  hears({ notifications: [] })
  vi.advanceTimersByTime(90_000)
  hears({ notifications: [raised('warn')] })
  hears({ notifications: [] })
  vi.advanceTimersByTime(90_000)
  hears({ notifications: [raised('warn')] })
  sounder.change({ isOn: false })
  vi.advanceTimersByTime(500)
  expect(chime).toHaveBeenCalledTimes(1)
})

it('chimes for the more urgent of two that arrive together', () => {
  listens()
  const warning = raised('warn')
  hears({ notifications: [warning] })
  hears({ notifications: [warning, { ...raised('alert'), key: 'another' }] })
  vi.advanceTimersByTime(500)
  expect(chime.mock.calls).toEqual([['warning']])
})

it('gets no louder while the boat is out of reach', () => {
  listens()
  hears({ notifications: [raised('warn')] })
  vi.advanceTimersByTime(500)
  hears({ state: 'lost' })
  vi.advanceTimersByTime(400_000)
  expect(sounder.state).toBeUndefined()
  expect(chime).toHaveBeenCalledTimes(1)
  hears({ state: 'open' })
  expect(sounder.state).toEqual({ is: 'sounding', level: 'warn' })
})

it('still says that it is quiet once what was quieted is answered', () => {
  hears({ hasNotifications: true, isUpToDate: true, notifications: [raised('alarm')] })
  sounder.quietDevice()
  hears({ notifications: [] })
  expect(sounder.state).toEqual({ is: 'quiet', until: START + 300_000 })
  vi.advanceTimersByTime(301_000)
  expect(sounder.state).toBeUndefined()
})

it('leaves a chime to the tab that has just made it', async () => {
  vi.useRealTimers()
  listens()
  const other = new BroadcastChannel('signalk-ui.sound')
  const warning = raised('warn')
  other.postMessage({ id: 'other', says: 'chimed', key: warning.key })
  await new Promise((resolve) => setTimeout(resolve, 100))
  other.close()
  hears({ notifications: [warning] })
  await new Promise((resolve) => setTimeout(resolve, 500))
  expect(chime).not.toHaveBeenCalled()
})

it('is quiet for five minutes for anything but an emergency, after one is answered', () => {
  hears({ hasNotifications: true, isUpToDate: true, notifications: [raised('emergency')] })
  sounder.quietDevice()
  hears({ notifications: [] })
  expect(sounder.state).toEqual({ is: 'quiet', until: START + 300_000 })
})

it('starts from the settings another tab saved meanwhile', () => {
  stop()
  localStorage.setItem('signalk-ui.sound', JSON.stringify({ isOn: false, volume: 30 }))
  stop = sounder.start()
  expect(sounder.settings).toEqual({ isOn: false, volume: 30 })
})
