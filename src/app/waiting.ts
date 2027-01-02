import { useSyncExternalStore } from 'react'

type Waiting = readonly { name: string; at: number }[]

/** Each notice is kept under its own key, so two tabs saving different ones at once can't overwrite each other. */
const PREFIX = 'signalk-ui.waiting.'

/**
 * What was saved up to this time is in use once Signal K runs without live data, since it has restarted by then. Kept for
 * after a reload.
 */
const SETTLES = 'signalk-ui.settles'

/** Undefined when the browser won't say. */
function readSaved(): Waiting | undefined {
  try {
    const saved: { name: string; at: number }[] = []
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      const at = Number(key?.startsWith(PREFIX) && localStorage.getItem(key))
      if (key?.startsWith(PREFIX) && at) saved.push({ name: key.slice(PREFIX.length), at })
    }
    return saved.sort((a, b) => a.at - b.at)
  } catch {
    return undefined
  }
}

/** Notices the browser wouldn't store, kept here until the page closes. */
const unsaved = new Map<string, number>()

function save(name: string, at: number) {
  try {
    localStorage.setItem(PREFIX + name, String(at))
    unsaved.delete(name)
  } catch {
    unsaved.set(name, at)
  }
}

/** Forgets one, unless another tab has saved it again since. */
function forget({ name, at }: { name: string; at: number }) {
  unsaved.delete(name)
  try {
    if (localStorage.getItem(PREFIX + name) === String(at)) localStorage.removeItem(PREFIX + name)
  } catch {
    // Nothing was stored.
  }
}

/** What is stored, with what couldn't be. */
function current(): Waiting | undefined {
  const saved = readSaved()
  if (!saved) return undefined
  const stored = new Set(saved.map((w) => w.name))
  return [...saved, ...[...unsaved].filter(([name]) => !stored.has(name)).map(([name, at]) => ({ name, at }))]
}

/**
 * Settings saved since the last restart that only take effect after one, by name, with when they were saved. Kept
 * through a reload: the first uptime after connecting drops any saved before Signal K last started.
 */
let waiting: Waiting = readSaved() ?? []
const watchers = new Set<() => void>()
const watchWaiting = (notify: () => void) => {
  watchers.add(notify)
  return () => watchers.delete(notify)
}
const notifyAll = () => {
  for (const notify of watchers) notify()
}
// Another tab saving or restarting changes the same notice.
window.addEventListener('storage', (event) => {
  if (event.key !== null && !event.key.startsWith(PREFIX)) return
  waiting = current() ?? waiting
  notifyAll()
})
/** Call after saving something that only takes effect when Signal K restarts, such as "Server settings". */
export function needsRestartFor(name: string) {
  const at = Date.now()
  if (isLive) settleUpTo(at)
  save(name, at)
  waiting = [...(current() ?? waiting).filter((w) => w.name !== name), { name, at }]
  notifyAll()
  return at
}
/** Whether something saved under this name waits for a restart. */
export const isWaitingFor = (name: string) => (current() ?? waiting).some((w) => w.name === name)
/**
 * Call to take back what `needsRestartFor` asked for at the time it gave, such as for a restore that turned out to have
 * failed. One asked for again since, here or in another tab, stays.
 */
export function needsNoRestartFor(name: string, at: number) {
  const asked = (current() ?? waiting).find((w) => w.name === name && w.at === at)
  if (!asked) return
  forget(asked)
  waiting = (current() ?? waiting).filter((w) => w !== asked && !(w.name === name && w.at === at))
  notifyAll()
}
/** Drops what was saved before a time when Signal K has started since. */
function dropSavedBefore(time: number) {
  const old = waiting.filter((w) => w.at < time)
  if (!old.length) return
  for (const w of old) forget(w)
  waiting = waiting.filter((w) => w.at >= time)
  notifyAll()
}
let isLive = false
let settles = 0
function settleUpTo(at: number) {
  settles = at
  try {
    localStorage.setItem(SETTLES, String(at))
  } catch {
    // It is still known until the page closes.
  }
}
/** Call when live data starts to arrive. */
export const cameLive = () => {
  isLive = true
}
/** Call when Signal K has agreed to a restart, with when it was asked. */
export const willRestart = (asked: number) => settleUpTo(asked)
/**
 * Call when Signal K has come back and has no live data to tell its uptime. It only stops offering live data by
 * restarting, so it has restarted since anything that was saved while there was some, or before it was asked to.
 */
export function cameBackWithoutLive() {
  let saved = 0
  try {
    saved = Number(localStorage.getItem(SETTLES))
    localStorage.removeItem(SETTLES)
  } catch {
    // Only what this page saw counts.
  }
  dropSavedBefore(Math.max(settles, saved) + 1)
  settles = 0
}

let lastUptime: number | undefined
/** The next uptime is the first since the page connected, or connected again. */
let isFresh = true
/** Call when the connection drops: Signal K may restart before it is back. */
export const wentAway = () => {
  isLive = false
  isFresh = true
}
/**
 * Takes how long Signal K has been running, in seconds, and drops what was saved before it last started. The first one
 * after connecting is sent then, so the start time it gives can be trusted. After that only a drop in uptime counts,
 * because a message held up while the tablet slept would otherwise look like a restart.
 */
export function sawUptime(uptime: number, now = Date.now()) {
  const restarted = isFresh || (lastUptime !== undefined && uptime < lastUptime)
  isFresh = false
  lastUptime = uptime
  if (restarted) dropSavedBefore(now - uptime * 1000)
}
export const useWaiting = () => useSyncExternalStore(watchWaiting, () => waiting)
