import { useSyncExternalStore } from 'react'

type Waiting = readonly { name: string; at: number }[]

const KEY = 'signalk-ui.waiting'

/** Undefined when the browser won't say. */
function readSaved(): Waiting | undefined {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(saved) ? saved.filter((w) => typeof w?.name === 'string' && typeof w?.at === 'number') : []
  } catch {
    return undefined
  }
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
function setWaiting(next: Waiting) {
  waiting = next
  try {
    if (next.length) localStorage.setItem(KEY, JSON.stringify(next))
    else localStorage.removeItem(KEY)
  } catch {
    // A browser that won't store anything still keeps it until the page closes.
  }
  for (const notify of watchers) notify()
}
// Another tab saving or restarting changes the same notice.
window.addEventListener('storage', (event) => {
  if (event.key !== KEY && event.key !== null) return
  waiting = readSaved() ?? []
  for (const notify of watchers) notify()
})
/** Call after saving something that only takes effect when Signal K restarts, such as "Server settings". */
export function needsRestartFor(name: string) {
  // Read again in case another tab saved one just now, before its storage event arrives here.
  const current = readSaved() ?? waiting
  setWaiting([...current.filter((w) => w.name !== name), { name, at: Date.now() }])
}
let lastUptime: number | undefined
/** The next uptime is the first since the page connected, or connected again. */
let isFresh = true
/** Call when the connection drops: Signal K may restart before it is back. */
export const wentAway = () => {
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
  if (!restarted) return
  const started = now - uptime * 1000
  if (waiting.some((w) => w.at < started)) setWaiting(waiting.filter((w) => w.at >= started))
}
export const useWaiting = () => useSyncExternalStore(watchWaiting, () => waiting)
