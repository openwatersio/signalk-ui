import { useSyncExternalStore } from 'react'

/** Settings saved since the last restart that only take effect after one, by name, with when they were saved. */
let waiting: readonly { name: string; at: number }[] = []
const watchers = new Set<() => void>()
const watchWaiting = (notify: () => void) => {
  watchers.add(notify)
  return () => watchers.delete(notify)
}
function setWaiting(next: readonly { name: string; at: number }[]) {
  waiting = next
  for (const notify of watchers) notify()
}
/** Call after saving something that only takes effect when Signal K restarts, such as "Server settings". */
export const needsRestartFor = (name: string) =>
  setWaiting([...waiting.filter((w) => w.name !== name), { name, at: Date.now() }])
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
