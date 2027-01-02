import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useLocation, type Location } from 'react-router'
import { rememberDashboard } from '@/app/lastDashboard'
import { useBoatData } from '@/data/useBoatData'
import { chartFor } from './chart'
import { hasName, pageIds, pageName } from './layout'
import type { LayoutPage } from './model'
import { startPages } from './templates'
import { useApps } from './useApps'
import { useLayout } from './useLayout'

/* The dashboards as places in the main menu, which is there on every page. */

/** One dashboard as the menu has it. */
export interface DashboardPlace {
  id: string
  name: string
  icon?: string
  /** What its address calls it. */
  address: string
}

/** A name as an address has it: its letters and numbers in lower case, with a hyphen for whatever is between them. */
const inAddress = (name: string) =>
  (
    name
      .normalize('NFKD')
      // In other scripts a mark can be part of the letter.
      .replace(/(\p{Script=Latin})\p{M}+/gu, '$1')
      .normalize('NFC')
      .toLowerCase()
      // What makes an emoji of a character counts as a mark too.
      .replace(/['’]|\u{20e3}|[\u{fe00}-\u{fe0f}]/gu, '')
      .match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}]*/gu) ?? []
  ).join('-')

/** What each dashboard's address calls it, given their ids. */
function addressesOf(pages: LayoutPage[], ids: string[]): string[] {
  let made = pages.map((page, index) => {
    // One without a name of its own goes by its id. What the menu calls it goes by its place, which can change with what
    // the boat reports.
    const name = index === 0 || hasName(page) ? inAddress(pageName(page, index)) : ''
    return name || inAddress(ids[index]!) || `dashboard-${index + 1}`
  })
  // Those that are the same have their ids added. A number would lead to another one once they are moved around. What
  // comes of it can be the name of yet another.
  for (let round = 0; round < pages.length && new Set(made).size < made.length; round++) {
    const counts = new Map<string, number>()
    for (const each of made) counts.set(each, (counts.get(each) ?? 0) + 1)
    made = made.map((each, index) => (counts.get(each)! > 1 ? `${each}-${inAddress(ids[index]!)}` : each))
  }
  return made
}

export function dashboardPlaces(pages: LayoutPage[]): DashboardPlace[] {
  const ids = pageIds(pages)
  const addresses = addressesOf(pages, ids)
  return pages.map((page, index) => ({
    id: ids[index]!,
    name: pageName(page, index),
    ...(typeof page.icon === 'string' && { icon: page.icon }),
    address: addresses[index]!
  }))
}

/** Where a link leads. The id goes along in the history, so an entry keeps its dashboard when that is renamed. */
export interface DashboardLink {
  to: string
  state?: { dashboard: string }
}

/** A dashboard's own address. The rest of `params` stays, such as a scene to try out. */
export function ownLink({ id, address }: DashboardPlace, params = new URLSearchParams()): DashboardLink {
  return { to: withParams(`/dashboard/${encodeURIComponent(address)}`, params), state: { dashboard: id } }
}

/** What the menu links to: the first dashboard is at `/`, and the others at their own addresses. */
export const dashboardLink = (places: DashboardPlace[], index: number, params = new URLSearchParams()) =>
  index === 0 ? { to: withParams('/', params) } : ownLink(places[index]!, params)

function withParams(path: string, params: URLSearchParams) {
  const rest = new URLSearchParams(params)
  rest.delete('page')
  return rest.size ? `${path}?${rest.toString()}` : path
}

const NAMED = /^\/dashboard\/([^/]+)\/*$/i

/** Whether an address is a dashboard's. */
export const isDashboard = (pathname: string) => pathname === '/' || NAMED.test(pathname)

/** What an address says about which dashboard it is for. With nothing, it is for the first. */
export interface Asked {
  /** From the history. */
  known?: string
  /** From `?page=`, which releases 0.1.0 to 0.3.1 have. */
  id?: string
  name?: string
}

export function askedBy({ pathname, search, state }: Pick<Location, 'pathname' | 'search' | 'state'>): Asked {
  const name = NAMED.exec(pathname)?.[1]
  if (name === undefined) {
    const id = new URLSearchParams(search).get('page')
    return id === null ? {} : { id }
  }
  const known = (state as Partial<DashboardLink['state']> | null)?.dashboard
  return { name: decoded(name), ...(typeof known === 'string' && { known }) }
}

function decoded(text: string) {
  try {
    return decodeURIComponent(text)
  } catch {
    return text
  }
}

/** Which of the dashboards an address is for, or -1 when it is none of them. */
export function dashboardAt(places: DashboardPlace[], { known, id, name }: Asked): number {
  const withId = (its?: string) => places.findIndex((place) => place.id === its)
  if (id !== undefined) return withId(id)
  if (name === undefined) return 0
  const wanted = inAddress(name)
  const found = [
    withId(known),
    places.findIndex(({ address }) => address === name || address === wanted),
    // Several have the name, and each has its id in its address.
    places.findIndex((place) => wanted && inAddress(place.name) === wanted),
    withId(name)
  ]
  return found.find((at) => at >= 0) ?? -1
}

/** What the menu can do with the dashboards while one is open. */
interface Actions {
  /** Moves one to where another is, while they are being edited. */
  arrange?: (id: string, to: string) => void
  /** Starts adding one, while they are being edited. */
  add?: () => void
  /** Opens the search, while they aren't. */
  find?: () => void
}

interface Shared extends Actions {
  /** What Home shows while it is open, with changes that aren't saved yet. */
  shown?: DashboardPlace[]
  /** What a Home nobody has arranged was last found to have. */
  found?: DashboardPlace[]
  setShown: (pages?: LayoutPage[]) => void
  setFound: (pages: LayoutPage[]) => void
  setActions: (actions?: Actions) => void
}

const DashboardsContext = createContext<Shared>({
  setShown: () => {},
  setFound: () => {},
  setActions: () => {}
})
export const useSharedDashboards = () => useContext(DashboardsContext)

const isSame = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

export function DashboardsProvider({ children }: { children: ReactNode }) {
  const [shown, keepShown] = useState<DashboardPlace[]>()
  const [found, keepFound] = useState<DashboardPlace[]>()
  const [actions, setActions] = useState<Actions>()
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
    () => ({ shown, found, setShown, setFound, ...actions, setActions }),
    [shown, found, setShown, setFound, actions]
  )
  return <DashboardsContext value={value}>{children}</DashboardsContext>
}

const FIRST = dashboardPlaces([{ items: [] }])

/** The dashboards in the menu, and which of them is open. Until it is known what was saved, there is only the first. */
export function useDashboardPlaces() {
  const { shown, found } = useSharedDashboards()
  const location = useLocation()
  const isHome = isDashboard(location.pathname)
  const apps = useApps()
  const layout = useLayout(apps.data)
  const saved = useMemo(() => dashboardPlaces(layout.pages), [layout.pages])
  const places =
    (isHome && shown) || (layout.isDefault ? found : !layout.isPending && !layout.error ? saved : undefined) || FIRST
  // An app is opened from a dashboard, which stays the place someone is in.
  const [last, setLast] = useState<Asked>({})
  const asked = askedBy(location)
  // The one that was first when `/` was open, also once another is.
  if (asked.id === undefined && asked.name === undefined) asked.id = places[0]!.id
  if (isHome && !isSame(asked, last)) setLast(asked)
  useEffect(() => {
    if (isHome) rememberDashboard(location)
  }, [isHome, location])
  const isHere = isHome || location.pathname.startsWith('/apps/')
  const at = dashboardAt(places, isHome ? asked : last)
  const params = isHome ? new URLSearchParams(location.search) : undefined
  return {
    places: places.map((place, index) => ({ ...place, ...dashboardLink(places, index, params) })),
    /** The one that is open, if any is. An address for one that is gone shows the first. */
    current: isHere ? places[Math.max(0, at)]!.id : undefined,
    /** Nobody has arranged Home, so what the boat reports says which dashboards there are. Home finds that out itself. */
    isMissing: !isHome && layout.isDefault && !found && !!apps.data
  }
}

const NOTHING: string[] = []

/** Finds the dashboards of a Home nobody has arranged, from a page that isn't Home. */
export function FindDashboards() {
  const { setFound } = useSharedDashboards()
  // Which values the boat has is in the whole that is read once, so nothing is kept current for it.
  const { items, isRead, error } = useBoatData(undefined, NOTHING)
  const apps = useApps()
  const { pages, lastUsed } = useLayout(apps.data)
  useEffect(() => {
    // Without the boat's data it would miss dashboards, and nothing would look for them again.
    if (isRead && !error && apps.data) setFound([...pages, ...startPages(items, chartFor(apps.data, lastUsed))])
  }, [isRead, error, items, apps.data, pages, lastUsed, setFound])
  return null
}
