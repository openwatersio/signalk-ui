import { useSyncExternalStore } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { Problem } from './model'
import { queries, saveDismissals, useLogin } from '@/server/queries'

/**
 * The problems with plugins that someone has dismissed from Notifications, by the names `nameOf` gives them. This is
 * all the rest of the UI knows of how they are kept.
 */
export interface Dismissals {
  /** False until it is known what was dismissed. */
  isKnown: boolean
  names: readonly string[]
  add: (names: readonly string[]) => Promise<void>
  remove: (names: readonly string[]) => Promise<void>
}

/** A package's name has no spaces, so the plugin is whatever comes after the first one. */
export const nameOf = (problem: Problem, pluginId: string) => `${problem} ${pluginId}`
export function readName(name: string) {
  const space = name.indexOf(' ')
  return { problem: name.slice(0, space) as Problem, pluginId: name.slice(space + 1) }
}

/** How soon a dismissal on one admin's screen reaches another's. The server doesn't tell anyone that it changed. */
const REFRESH_MS = 60_000

/**
 * On the server they count for every admin on every device. With security off the server keeps nothing for apps, so
 * each browser keeps its own. `isWaiting` says there is a failing plugin to look again for. For admins only.
 */
export function useDismissals(isWaiting: boolean): Dismissals {
  const isShared = !!useLogin().data?.authenticationRequired
  const shared = useShared(isShared, isWaiting)
  const own = useOwn()
  return isShared ? shared : own
}

function useShared(isOn: boolean, isWaiting: boolean): Dismissals {
  const client = useQueryClient()
  const { queryKey } = queries.dismissedPlugins
  const { data, isError } = useQuery({
    ...queries.dismissedPlugins,
    enabled: isOn,
    refetchInterval: isWaiting && REFRESH_MS
  })
  const show = (names: readonly string[], isDismissed: boolean) =>
    client.setQueryData(queryKey, (before = {}) => {
      const rest = Object.entries(before).filter(([name]) => !names.includes(name))
      return Object.fromEntries(isDismissed ? [...rest, ...names.map((name) => [name, {}])] : rest)
    })
  const save = async (names: readonly string[], isDismissed: boolean) => {
    // An answer already on its way would put back what this changes.
    await client.cancelQueries({ queryKey })
    show(names, isDismissed)
    try {
      await saveDismissals(names, isDismissed)
    } catch (error) {
      // Reading it again can fail too, and would leave a failure hidden that nobody dismissed.
      show(names, !isDismissed)
      throw error
    } finally {
      await client.invalidateQueries({ queryKey })
    }
  }
  return {
    // When it can't be read, a failure that was dismissed is better shown again than one that wasn't left out.
    isKnown: !!data || isError,
    names: Object.keys(data ?? {}),
    add: (names) => save(names, true),
    remove: (names) => save(names, false)
  }
}

/* In this browser */

/** Saved under this name in browsers since 0.1.0, so it stays. */
const KEY = 'signalk-ui.dismissed-addons'
const listeners = new Set<() => void>()
let local = readLocal()

function readLocal(): readonly string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(saved) ? saved.filter((name) => typeof name === 'string') : []
  } catch {
    return []
  }
}

function show(names: readonly string[]) {
  local = names
  for (const listener of listeners) listener()
}

function saveLocal(change: (names: readonly string[]) => readonly string[]) {
  const names = change(local)
  try {
    localStorage.setItem(KEY, JSON.stringify(names))
  } catch {
    // A browser that won't store anything still keeps it until the page closes.
  }
  show(names)
}

addEventListener('storage', (event) => {
  if (event.key === KEY) show(readLocal())
})

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function useOwn(): Dismissals {
  return {
    isKnown: true,
    names: useSyncExternalStore(subscribe, () => local),
    add: async (names) => saveLocal((before) => [...new Set([...before, ...names])]),
    remove: async (names) => saveLocal((before) => before.filter((name) => !names.includes(name)))
  }
}
