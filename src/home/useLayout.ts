import { useCallback, useMemo, useSyncExternalStore } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { queries, saveAppData, useLogin } from '@/server/queries'
import { pagesFor, readSaved, type Background, type Saved } from './layout'
import type { App, LayoutPage } from './model'

const PART = 'home'

/* A layout that can't be saved on the server stays in this browser. */

const KEY = 'signalk-ui.home'
const listeners = new Set<() => void>()
let local = readLocal()

function readLocal(): Saved {
  try {
    return readSaved(JSON.parse(localStorage.getItem(KEY) ?? 'null'))
  } catch {
    return {}
  }
}

function saveLocal(saved: Saved) {
  local = saved
  try {
    localStorage.setItem(KEY, JSON.stringify(saved))
  } catch {
    // A browser that won't store anything still keeps it until the page closes.
  }
  for (const listener of listeners) listener()
}

addEventListener('storage', (event) => {
  if (event.key !== KEY) return
  local = readLocal()
  for (const listener of listeners) listener()
})

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/* Saves reach the server one at a time, in the order they were made. */

let saving: Promise<unknown> = Promise.resolve()
let waiting = 0

/** `isLast` says nothing newer is on its way, so the server's copy can be read again. */
function inTurn(save: () => Promise<unknown>, onFail: (error: Error, isLast: boolean) => void) {
  waiting++
  saving = saving
    .then(save)
    .catch((error: Error) => onFail(error, waiting === 1))
    .finally(() => waiting--)
}

/**
 * Home’s layout, and the ways to change it. Each person's layout sits over the boat's, which sits over
 * a few widgets, for the paths in `starters`, and every app. See docs/specs/home.md for who can save what, and where.
 */
export function useLayout(apps: App[] = [], starters = '') {
  const { data: login } = useLogin()
  const client = useQueryClient()
  // With security off the server keeps nothing for apps.
  const hasServerCopy = !!login?.authenticationRequired
  const isSignedIn = hasServerCopy && login.status === 'loggedIn'
  const savesOnServer = isSignedIn && (login.userLevel === 'admin' || login.userLevel === 'readwrite')
  const canSaveBoat = isSignedIn && login.userLevel === 'admin'

  const who = login?.username
  const ownQuery = useQuery({ ...queries.appData('user', who), enabled: savesOnServer })
  const boatQuery = useQuery({ ...queries.appData('global'), enabled: hasServerCopy })
  const inBrowser = useSyncExternalStore(subscribe, () => local)

  const onServer = useMemo(() => readSaved(ownQuery.data?.[PART]), [ownQuery.data])
  const boat = useMemo(() => readSaved(boatQuery.data?.[PART]), [boatQuery.data])
  const own = savesOnServer ? onServer : inBrowser
  const pages = useMemo(
    () => pagesFor(apps, own, boat, starters ? starters.split(' ') : []),
    [apps, own, boat, starters]
  )

  const change = useCallback(
    <Part extends 'pages' | 'lastUsed' | 'background'>(
      part: Part,
      how: (saved: Saved) => Saved[Part],
      { quietly = false } = {}
    ) => {
      const put = (saved: Saved, value: Saved[Part]) => {
        const next = { ...saved, [part]: value }
        if (value === undefined) delete next[part]
        return next
      }
      if (!savesOnServer) return saveLocal(put(local, how(local)))
      const { queryKey } = queries.appData('user', who)
      const all = client.getQueryData(queryKey)
      // Changing a layout that never loaded would be changing the wrong one.
      if (!all) {
        if (!quietly) toast.error('Couldn’t save', { description: 'Home hasn’t loaded yet.' })
        return
      }
      const saved = readSaved(all[PART])
      const value = how(saved)
      // An answer already on its way would put back what this replaces.
      void client.cancelQueries({ queryKey })
      client.setQueryData(queryKey, { ...all, [PART]: put(saved, value) })
      // Only this part is sent, so a layout arranged on another device survives an app being opened on this one.
      const path = `${PART}/${part}`
      inTurn(
        () =>
          // A save still waiting when someone else signs in would land in their copy.
          client.getQueryData(queries.login.queryKey)?.username !== who
            ? Promise.resolve()
            : // Taking a part away fails on the server when it's already gone, as after Undo on another device, so
              // it's replaced with something that doesn't read as that part.
              saveAppData('user', path, value ?? {}),
        (error, isLast) => {
          if (!quietly) toast.error('Couldn’t save Home', { description: error.message })
          if (isLast) void client.invalidateQueries({ queryKey })
        }
      )
    },
    [client, savesOnServer, who]
  )

  /** Still finding out what was saved. Showing every app meanwhile would make Home jump. */
  const isPending = (savesOnServer && ownQuery.isPending) || (hasServerCopy && boatQuery.isPending)
  /**
   * This person's layout couldn't be read, so there is nothing right to show or to change. The boat's failing only
   * falls back to every app, which still opens them all.
   */
  const error = savesOnServer && !ownQuery.data ? ownQuery.error : null

  return {
    pages,
    lastUsed: own.lastUsed,
    isPending,
    /** Nobody has arranged Home, for this person or for the boat, as far as could be read. */
    isDefault: !isPending && !error && !own.pages && !boat.pages,
    /** Whether this person has their own arrangement. */
    isArranged: !!own.pages,
    error,
    retry: () => void Promise.all([ownQuery.refetch(), !!boatQuery.error && boatQuery.refetch()]),
    /**
     * The last read of a layout failed, so what shows may be old, or every app standing in for a boat layout that
     * couldn't be read. Saving it could replace something newer. The next read that works clears this.
     */
    isUnsure: (savesOnServer && !!ownQuery.error) || (hasServerCopy && !!boatQuery.error && !own.pages),
    setPages: useCallback((next: LayoutPage[]) => change('pages', () => next), [change]),
    /** Back to the boat's layout, or to every app. */
    reset: useCallback(() => change('pages', () => undefined), [change]),
    /** Nobody asked for this to be saved, so it fails without a word. */
    markUsed: useCallback(
      (id: string) => change('lastUsed', (saved) => ({ ...saved.lastUsed, [id]: Date.now() }), { quietly: true }),
      [change]
    ),
    /** What this person chose to have behind every page, and what the boat has for everyone who hasn't chosen. */
    background: useMemo(
      () => ({ own: own.background, boat: boat.background, isBoatKnown: !hasServerCopy || !!boatQuery.data }),
      [own.background, boat.background, hasServerCopy, boatQuery.data]
    ),
    /** With nothing, back to the boat's background. */
    setBackground: useCallback((next?: Background) => change('background', () => next), [change]),
    /** For admins: makes this the background for everyone who hasn't chosen their own. */
    saveBackgroundForBoat: canSaveBoat
      ? async (next: Background) => {
          const { queryKey } = queries.appData('global')
          await saveAppData('global', `${PART}/background`, next)
          await client.invalidateQueries({ queryKey })
        }
      : undefined,
    /** For admins: makes these pages what everyone starts from. */
    saveForBoat: canSaveBoat
      ? async (next: LayoutPage[]) => {
          const { queryKey } = queries.appData('global')
          await saveAppData('global', `${PART}/pages`, next)
          await client.invalidateQueries({ queryKey })
        }
      : undefined
  }
}
