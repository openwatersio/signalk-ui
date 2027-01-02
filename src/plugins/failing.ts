import type { Status } from '@/server/types'
import { readName } from './dismissals'
import { problemsOf, type Plugin, type Problem } from './model'

/* Works out which plugins have been failing long enough to tell someone, from what the server says now and then. */

/** Starting up and a dropped connection both look like a failure for a moment. */
export const FAILING_MS = 60_000
/** How long it has to work before failing again is news to someone who dismissed it. */
export const RECOVERED_MS = 10 * 60_000

/** One plugin that is failing or has been. */
interface Watched {
  /** When it was first seen failing. Undefined once it has worked for a while. */
  failingSince?: number
  /** Failing for long enough to say so. */
  isFailing: boolean
  /** When it was first seen working since it last failed. */
  workingSince?: number
  /** It was already failing at the first look, so it isn't news. */
  isOld?: boolean
}

/** By plugin id. */
export type Watch = ReadonlyMap<string, Watched>

/**
 * Brings the watch up to date. The server doesn't say when a failure began, and the time it gives moves with every
 * repeat, so both are timed from when this UI first saw them. `isOn` says whether a plugin is turned on: one that is
 * off is neither failing nor working. There is no watch before the first look.
 */
export function watch(
  before: Watch | undefined,
  statuses: readonly Status[],
  isOn: (id: string) => boolean,
  now: number
): Watch {
  const next = new Map<string, Watched>()
  for (const { id, type, statusType } of statuses) {
    if (statusType !== 'plugin' || !isOn(id)) continue
    const last = before?.get(id)
    if (type === 'error') {
      const failingSince = last?.failingSince ?? now
      next.set(id, {
        failingSince,
        isFailing: !!last?.isFailing || now - failingSince >= FAILING_MS,
        isOld: !before || last?.isOld
      })
      continue
    }
    const workingSince = last?.workingSince ?? now
    // One that keeps trying says it is connecting between failures.
    const isBrief = now - workingSince < FAILING_MS
    next.set(id, {
      workingSince,
      failingSince: isBrief ? last?.failingSince : undefined,
      isFailing: isBrief && !!last?.isFailing,
      isOld: isBrief && last?.isOld
    })
  }
  const isSame = !!before && next.size === before.size && [...next].every(([id, w]) => matches(w, before.get(id)))
  return isSame ? before : next
}

const matches = (a: Watched, b?: Watched) =>
  !!b &&
  a.failingSince === b.failingSince &&
  a.workingSince === b.workingSince &&
  a.isFailing === b.isFailing &&
  !a.isOld === !b.isOld

/** After the connection was lost: nobody was watching, so the times start again. What was failing still counts. */
export const resume = (before: Watch, now: number): Watch =>
  new Map(
    [...before].map(([id, w]) => [
      id,
      {
        ...w,
        failingSince: w.failingSince === undefined ? undefined : now,
        workingSince: w.workingSince === undefined ? undefined : now
      }
    ])
  )

export const failing = (watched: Watch) =>
  [...watched].filter(([, w]) => w.isFailing).map(([id, { isOld }]) => ({ id, isOld: !!isOld }))

export interface Failure {
  plugin: Plugin
  problem: Problem
  /** It was failing before this page opened. */
  isOld?: boolean
}

/** Everything wrong with plugins, whoever dismissed it. An error counts once it is among the `reported`, for one that is on. */
export const failuresOf = (plugins: readonly Plugin[], reported: ReturnType<typeof failing>): Failure[] =>
  plugins.flatMap((plugin) => {
    const failures: Failure[] = problemsOf(plugin)
      .filter((problem) => problem !== 'error')
      .map((problem) => ({ plugin, problem }))
    const { state, plugin: running } = plugin.installed ?? {}
    const error = state === 'on' && reported.find(({ id }) => id === running!.id)
    if (error) failures.push({ plugin, problem: 'error', isOld: error.isOld })
    return failures
  })

/** Those that reported an error too recently to say whether it lasts, or whether it is over. */
export const notYetFailing = (watched: Watch) =>
  [...watched].filter(([, w]) => !w.isFailing && w.failingSince !== undefined).map(([id]) => id)

/** Those that have worked for long enough that failing again is news. */
export const recovered = (watched: Watch, now: number) =>
  [...watched].filter(([, w]) => w.workingSince !== undefined && now - w.workingSince >= RECOVERED_MS).map(([id]) => id)

/**
 * Whether what was dismissed is over, so that the next time is news. `working` has the plugin ids of those that
 * `recovered`. Trying an install again ends the failure before it, whatever comes of it. Only the store knows of
 * installs, and `hasStore` is false until it has loaded and while it is offline, when it can leave them out.
 */
export function isOver(dismissed: string, plugins: readonly Plugin[], working: readonly string[], hasStore: boolean) {
  const { problem, pluginId } = readName(dismissed)
  const plugin = plugins.find((e) => e.id === pluginId)
  if (problem !== 'error') {
    const isKnown = problem === 'cantRun' || hasStore
    return isKnown && (!plugin || !problemsOf(plugin).includes(problem))
  }
  const id = plugin?.installed?.plugin?.id
  return !plugin?.installed || (id !== undefined && working.includes(id))
}
