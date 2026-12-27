import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useLocation, useSearchParams } from 'react-router'
import { useBoatData } from '@/data/useBoatData'
import { chartFor } from './chart'
import { pageIds, pageName } from './layout'
import type { LayoutPage } from './model'
import { startPages } from './presets'
import { useApps } from './useApps'
import { useLayout } from './useLayout'

/* The dashboards as places in the main menu, which is there on every page. */

/** One dashboard as the menu has it. */
export interface DashboardPlace {
  id: string
  name: string
  icon?: string
  to: string
}

/** Home's address with a dashboard named in it, or with none. The rest of `params` stays, such as a scene to try out. */
export function homePath(params: URLSearchParams, id?: string) {
  const next = new URLSearchParams(params)
  if (id === undefined) next.delete('page')
  else next.set('page', id)
  return next.size ? `/?${next.toString()}` : '/'
}

/** The first dashboard is at Home's own address, and the others are named in it. */
export const dashboardPath = (id: string, index: number, params = new URLSearchParams()) =>
  homePath(params, index === 0 ? undefined : id)

const EMPTY: LayoutPage[] = [{ items: [] }]

export function dashboardPlaces(saved: LayoutPage[]): DashboardPlace[] {
  // What was saved can have no dashboards at all, and the menu always leads to one.
  const pages = saved.length ? saved : EMPTY
  const ids = pageIds(pages)
  return pages.map((page, index) => ({
    id: ids[index]!,
    name: pageName(page, index),
    ...(typeof page.icon === 'string' && { icon: page.icon }),
    to: dashboardPath(ids[index]!, index)
  }))
}

interface Shared {
  /** What Home shows while it is open, with changes that aren't saved yet. */
  shown?: DashboardPlace[]
  /** What a Home nobody has arranged was last found to have. */
  found?: DashboardPlace[]
  setShown: (pages?: LayoutPage[]) => void
  setFound: (pages: LayoutPage[]) => void
  /** The part of the screen beside the menu, for what leaves the menu in view. */
  room: HTMLElement | null
  setRoom: (room: HTMLElement | null) => void
}

const DashboardsContext = createContext<Shared>({
  setShown: () => {},
  setFound: () => {},
  room: null,
  setRoom: () => {}
})
export const useSharedDashboards = () => useContext(DashboardsContext)

const isSame = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

export function DashboardsProvider({ children }: { children: ReactNode }) {
  const [shown, keepShown] = useState<DashboardPlace[]>()
  const [found, keepFound] = useState<DashboardPlace[]>()
  const [room, setRoom] = useState<HTMLElement | null>(null)
  // Home works its dashboards out again with every value the boat sends, and mostly to the same names.
  const setShown = useCallback((pages?: LayoutPage[]) => {
    const next = pages && dashboardPlaces(pages)
    keepShown((now) => (isSame(now, next) ? now : next))
  }, [])
  const setFound = useCallback((pages: LayoutPage[]) => {
    const next = dashboardPlaces(pages)
    keepFound((now) => (isSame(now, next) ? now : next))
  }, [])
  const value = useMemo(
    () => ({ shown, found, setShown, setFound, room, setRoom }),
    [shown, found, setShown, setFound, room]
  )
  return <DashboardsContext value={value}>{children}</DashboardsContext>
}

const FIRST = dashboardPlaces(EMPTY)

/** The dashboards in the menu, and which of them is open. Until it is known what was saved, there is only the first. */
export function useDashboardPlaces() {
  const { shown, found } = useSharedDashboards()
  const { pathname } = useLocation()
  const [params] = useSearchParams()
  const apps = useApps()
  const layout = useLayout(apps.data)
  const saved = useMemo(() => dashboardPlaces(layout.pages), [layout.pages])
  const places =
    (pathname === '/' && shown) ||
    (layout.isDefault ? found : !layout.isPending && !layout.error ? saved : undefined) ||
    FIRST
  // An app is opened from a dashboard, which stays the place someone is in.
  const [last, setLast] = useState<string>()
  const asked = params.get('page') ?? places[0]!.id
  if (pathname === '/' && asked !== last) setLast(asked)
  const isHere = pathname === '/' || pathname.startsWith('/apps/')
  const at = places.findIndex(({ id }) => id === (pathname === '/' ? asked : last))
  return {
    places:
      pathname === '/'
        ? places.map((place, index) => ({ ...place, to: dashboardPath(place.id, index, params) }))
        : places,
    /** The one that is open, if any is. An address for one that is gone shows the first. */
    current: isHere ? places[Math.max(0, at)]!.id : undefined,
    /** Nobody has arranged Home, so what the boat reports says which dashboards there are. Home finds that out itself. */
    isMissing: pathname !== '/' && layout.isDefault && !found && !!apps.data
  }
}

/** Finds the dashboards of a Home nobody has arranged, from a page that isn't Home. */
export function FindDashboards() {
  const { setFound } = useSharedDashboards()
  const { items, isRead, error } = useBoatData()
  const apps = useApps()
  const { pages, lastUsed } = useLayout(apps.data)
  useEffect(() => {
    // Without the boat's data it would miss dashboards, and nothing would look for them again.
    if (isRead && !error && apps.data) setFound([...pages, ...startPages(items, chartFor(apps.data, lastUsed))])
  }, [isRead, error, items, apps.data, pages, lastUsed, setFound])
  return null
}
