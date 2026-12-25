/* Sounds for the boat's notifications while the page is open, and keeps this device's own sound settings. */
import { useSyncExternalStore } from 'react'
import { connection } from '@/server/connection'
import { keepTime, SNOOZE_MS, UNSTARTED } from './ladder'
import { URGENT_LEVELS, type BoatNotification, type UrgentLevel } from './model'
import { Player } from './player'
import { hear, snoozeOf, stillSnoozed, type Hearing, type Heard, type Snooze, type Snoozes } from './sound'
import { ANSWER_MS, Tabs } from './tabs'

export interface SoundSettings {
  isOn: boolean
  /** From 0 to 100. */
  volume: number
}

const SETTINGS = 'signalk-ui.sound'
const SNOOZED = 'signalk-ui.snoozed'
/** The switch turns sound off, so the slider never does. */
export const LOWEST_VOLUME = 10
const DEFAULTS: SoundSettings = { isOn: true, volume: 75 }
const TICK_MS = 1000
const ECHO_MS = 2000
/** Long enough to hear that it builds. */
const TEST_MS = 13_000

/** What the page says about sound on this device. */
export type SoundState =
  /** The browser won't play any until someone touches the page. */
  { is: 'blocked' } | { is: 'sounding'; level: UrgentLevel } | undefined

function saved(key: string): Record<string, unknown> {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? 'null') as Record<string, unknown> | null) ?? {}
  } catch {
    return {}
  }
}

function readSettings(): SoundSettings {
  const { isOn, volume } = saved(SETTINGS)
  return {
    isOn: typeof isOn === 'boolean' ? isOn : DEFAULTS.isOn,
    volume: typeof volume === 'number' ? Math.min(100, Math.max(LOWEST_VOLUME, volume)) : DEFAULTS.volume
  }
}

function readSnoozes(): Snoozes {
  const isSnooze = (s: unknown): s is Snooze => {
    const { at, until, level } = (s ?? {}) as Partial<Snooze>
    return (
      typeof at === 'number' && ['number', 'undefined'].includes(typeof until) && URGENT_LEVELS.some((l) => l === level)
    )
  }
  return new Map(Object.entries(saved(SNOOZED)).filter((one): one is [string, Snooze] => isSnooze(one[1])))
}

/** From 1 for an alert, and 0 for nothing. */
const urgencyOf = (one?: { level: UrgentLevel }) => (one ? URGENT_LEVELS.indexOf(one.level) + 1 : 0)

class Sounder {
  settings = readSettings()
  state: SoundState
  isTesting = false
  snoozes = readSnoozes()
  /** What has climbed as far as an alarm sound on this device, snoozed or not. */
  alarming: readonly string[] = []
  private listeners = new Set<() => void>()
  private player = new Player(() => this.update())
  private tabs = new Tabs(
    () => this.update(),
    (key) => this.chimedElsewhere(key)
  )
  private listed: readonly BoatNotification[] = []
  private clock = UNSTARTED
  private heard?: Heard
  /** When the alarm sound started on this device, whichever tab makes it. */
  private loudSince?: number
  private chime?: Hearing['chime']
  /** When the boat went out of reach. What it raised gets no louder until it is heard from again. */
  private awaySince?: number
  /** When the other tabs have had time to say where they stand, by a clock nobody sets. */
  private answeredAt?: number
  private echo?: { key: string; at: number }
  private ticking?: ReturnType<typeof setInterval>
  private testing?: ReturnType<typeof setTimeout>
  private isOpen = false

  /** Listens to the boat until the page of whoever is signed in goes away. */
  start() {
    // Another tab may have changed them while nobody was listening here.
    this.settings = readSettings()
    this.snoozes = readSnoozes()
    this.listed = []
    this.clock = UNSTARTED
    this.heard = undefined
    this.awaySince = undefined
    this.player.open()
    this.tabs.open()
    this.isOpen = true
    const stopListening = connection.subscribe(() => this.update())
    const touched = () => this.player.resume()
    const looked = () => {
      // An iPhone takes the sound away while the page is out of view.
      if (!document.hidden) this.resumeIfTouched()
      this.update()
    }
    const left = () => this.tabs.close()
    const returned = ({ persisted }: PageTransitionEvent) => persisted && this.tabs.open()
    const changed = ({ key }: StorageEvent) => {
      if (key !== null && key !== SETTINGS && key !== SNOOZED) return
      this.settings = readSettings()
      if (!this.settings.isOn) this.test(false)
      this.snoozes = readSnoozes()
      this.update()
      this.notify()
    }
    addEventListener('click', touched, true)
    // An iPhone sends no click for a touch on anything that isn't a link or a button. Not when the finger goes down,
    // which Safari doesn't count.
    addEventListener('touchend', touched, true)
    addEventListener('keydown', touched, true)
    document.addEventListener('visibilitychange', looked)
    addEventListener('pagehide', left)
    addEventListener('pageshow', returned)
    addEventListener('storage', changed)
    this.update()
    return () => {
      this.isOpen = false
      stopListening()
      removeEventListener('click', touched, true)
      removeEventListener('touchend', touched, true)
      removeEventListener('keydown', touched, true)
      document.removeEventListener('visibilitychange', looked)
      removeEventListener('pagehide', left)
      removeEventListener('pageshow', returned)
      removeEventListener('storage', changed)
      this.test(false)
      clearInterval(this.ticking)
      this.ticking = undefined
      this.loudSince = undefined
      this.chime = undefined
      this.player.close()
      this.tabs.close()
      this.setAlarming([])
      this.setState(undefined)
    }
  }

  change(settings: Partial<SoundSettings>) {
    this.settings = { ...this.settings, ...settings }
    if (!this.settings.isOn) this.test(false)
    this.update()
    this.notify()
    // Last, since a browser can refuse to keep it.
    localStorage.setItem(SETTINGS, JSON.stringify(this.settings))
  }

  /** Hides one on this device and stops its sound here, until it gets more urgent. Nobody else is told. */
  snooze({ key, level }: BoatNotification, ms: number | 'untilItEnds' = SNOOZE_MS[level]) {
    const at = Date.now()
    this.setSnoozes(this.allSnoozes().set(key, { at, level, ...(ms !== 'untilItEnds' && { until: at + ms }) }))
  }

  wake({ key }: Pick<BoatNotification, 'key'>) {
    const snoozes = this.allSnoozes()
    snoozes.delete(key)
    this.setSnoozes(snoozes)
  }

  /** Plays an alarm on this device, as it builds. */
  test(isTesting: boolean) {
    clearTimeout(this.testing)
    if (isTesting) this.testing = setTimeout(() => this.test(false), TEST_MS)
    if (this.isTesting === isTesting) return
    this.isTesting = isTesting
    this.update()
    this.notify()
  }

  readonly subscribe = (notify: () => void) => {
    this.listeners.add(notify)
    return () => this.listeners.delete(notify)
  }

  /** With any that another tab has just kept, so that keeping this tab's doesn't lose them. */
  private allSnoozes = () => new Map([...this.snoozes, ...readSnoozes()])

  private setSnoozes(snoozes: Snoozes) {
    this.snoozes = snoozes
    this.keepSnoozes()
    this.update()
    this.notify()
  }

  private keepSnoozes() {
    try {
      localStorage.setItem(SNOOZED, JSON.stringify(Object.fromEntries(this.snoozes)))
    } catch {
      // A browser can refuse to. They still count on this page, and sound matters more.
    }
  }

  /** Someone can touch an app inside the page, which the page isn't told about but the browser counts. */
  private resumeIfTouched() {
    if (navigator.userActivation?.hasBeenActive) this.player.resume()
  }

  /** Whether another tab has just chimed for this one, which it can hear of before this tab does. */
  private isEcho = (key: string) => this.echo?.key === key && performance.now() - this.echo.at < ECHO_MS

  private chimedElsewhere(key: string) {
    this.echo = { key, at: performance.now() }
    if (this.chime?.key === key) this.chime = undefined
    const last = this.heard?.get(key)
    if (last) this.heard = new Map(this.heard).set(key, { ...last, at: Date.now() })
  }

  private tick() {
    this.resumeIfTouched()
    this.tabs.say(true)
    this.update()
  }

  private update() {
    if (!this.isOpen) return
    const now = Date.now()
    this.keepUp(now)
    const { isOn, volume } = this.settings
    const hearing = hear(this.heard, this.listed, this.clock, this.snoozes, now, this.awaySince)
    const loudest = isOn ? hearing.loudest : undefined
    this.setAlarming(isOn ? hearing.alarming : [])
    if (connection.hasNotifications && !this.awaySince) {
      this.heard = hearing.heard
      if (hearing.chime && urgencyOf(hearing.chime) > urgencyOf(this.chime) && !this.isEcho(hearing.chime.key))
        this.chime = hearing.chime
    }
    // It can end, be answered or be quieted while the other tabs are asked.
    const cause = this.chime && this.listed.find(({ key }) => key === this.chime!.key)
    const isOver = !cause?.hasSound || cause.isSilenced || cause.isAcknowledged || !!this.awaySince
    if (!isOn || loudest || isOver || snoozeOf(this.snoozes, cause, now)) this.chime = undefined

    const wants = urgencyOf(loudest) || urgencyOf(this.chime)
    const clock = performance.now()
    if (!wants) this.answeredAt = undefined
    else if (this.answeredAt === undefined) {
      this.answeredAt = clock + ANSWER_MS
      setTimeout(() => this.update(), ANSWER_MS + 1)
    }
    const isAnswered = this.answeredAt !== undefined && clock >= this.answeredAt
    // The earliest of any tab's, so one that takes over doesn't start building again.
    if (!loudest && !this.isTesting) this.loudSince = undefined
    else this.loudSince = Math.min(this.loudSince ?? now, loudest ? this.tabs.loudSince() : now)
    this.tabs.stand({
      wants,
      loudSince: loudest && this.loudSince,
      canPlay: this.player.canPlay,
      isVisible: !document.hidden
    })
    const isFirst = isAnswered && this.tabs.isFirst()

    const alarm = loudest ? (isFirst ? loudest.alarm : undefined) : this.isTesting ? 'alarm' : undefined
    this.player.setVolume(volume / 100)
    this.player.play(alarm, (now - (this.loudSince ?? now)) / 1000)
    if (this.chime && isAnswered) {
      if (isFirst && this.player.chime(this.chime.chime)) this.tabs.chimed(this.chime.key)
      this.chime = undefined
      this.answeredAt = undefined
    }

    const isBlocked = isOn && this.player.isBlocked && !this.tabs.canAnotherPlay()
    this.setState(isBlocked ? { is: 'blocked' } : loudest ? { is: 'sounding', level: loudest.level } : undefined)
    const needsTicks = isBlocked || this.isTesting || this.listed.some((n) => !n.isAcknowledged)
    if (needsTicks) this.ticking ??= setInterval(() => this.tick(), TICK_MS)
    else {
      clearInterval(this.ticking)
      this.ticking = undefined
    }
  }

  /** Follows what the boat raises. While a connection that just opened is sending it all again, what was there stays. */
  private keepUp(now: number) {
    const { hasNotifications, isUpToDate, opens, boatAhead, notifications } = connection
    if (!hasNotifications) {
      this.listed = []
      this.heard = undefined
      this.awaySince = undefined
      return
    }
    this.awaySince = connection.state === 'open' && isUpToDate ? undefined : (this.awaySince ?? now)
    const at = { now, opens, boatAhead }
    const before = this.clock
    // The clock has to see the list start over, to tell what was raised again from what never ended.
    if (opens !== this.clock.opens && this.heard) this.clock = keepTime(this.clock, [], at)
    if (!isUpToDate) return
    this.listed = notifications
    this.clock = keepTime(this.clock, notifications, at)
    // A page that has lost the boat doesn't know what another tab snoozed.
    if (this.awaySince || stillSnoozed(this.snoozes, before, this.clock, now) === this.snoozes) return
    this.snoozes = stillSnoozed(this.allSnoozes(), before, this.clock, now)
    this.keepSnoozes()
    this.notify()
  }

  private setAlarming(alarming: readonly string[]) {
    if (alarming.join('\n') === this.alarming.join('\n')) return
    this.alarming = alarming
    this.notify()
  }

  private setState(state: SoundState) {
    if (JSON.stringify(state) === JSON.stringify(this.state)) return
    this.state = state
    this.notify()
  }

  private notify() {
    for (const listener of this.listeners) listener()
  }
}

export const sounder = new Sounder()
export const useSound = () => useSyncExternalStore(sounder.subscribe, () => sounder.state)
export const useSnoozes = () => useSyncExternalStore(sounder.subscribe, () => sounder.snoozes)
export const useAlarming = () => useSyncExternalStore(sounder.subscribe, () => sounder.alarming)
export const useSoundSettings = () => useSyncExternalStore(sounder.subscribe, () => sounder.settings)
export const useIsTestingSound = () => useSyncExternalStore(sounder.subscribe, () => sounder.isTesting)
