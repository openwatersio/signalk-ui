import {
  defaultPages,
  newId,
  type App,
  type AppItem,
  type FrameItem,
  type LayoutItem,
  type LayoutPage,
  type WidgetItem
} from './model'
import { nameOf } from '@/plugins/model'
import { NEW_SPACING, type Spacing } from './spacing'

/** What one person, or the whole boat, has saved about Home. Every part is optional, and unknown parts are kept. */
export interface Saved {
  /** Missing until someone arranges Home. */
  pages?: LayoutPage[]
  /** When each app was last opened here, in milliseconds. */
  lastUsed?: Record<string, number>
  /** Missing until someone chooses one. */
  background?: Background
  [key: string]: unknown
}

/**
 * What is behind every page: a photo to suit the conditions, nothing, or one photo by its id. An object, because the server
 * stores nothing simpler.
 */
export type Background = { kind: 'auto' | 'none' } | { kind: 'photo'; id: number }

const isBackground = (value: unknown): value is Background => {
  const { kind, id } = (value ?? {}) as { kind?: unknown; id?: unknown }
  return kind === 'auto' || kind === 'none' || (kind === 'photo' && Number.isInteger(id))
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)

/**
 * One item on a page, or nothing when it can't be told apart from the others. It is kept whole, with whatever this
 * version doesn't understand, so a newer version's layout survives being saved by this one. What a widget's fields
 * hold is checked where they are used.
 */
const readItem = (value: unknown): LayoutItem | undefined =>
  isRecord(value) && typeof value.id === 'string' && typeof value.type === 'string'
    ? (value as unknown as LayoutItem)
    : undefined

/** Anything can be in storage, so only what has the right shape gets through. */
export function readSaved(value: unknown): Saved {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  const { pages, lastUsed, background, ...rest } = value as Record<string, unknown>
  const saved: Saved = rest
  if (Array.isArray(pages)) {
    // Everything has an id of its own, except an app's icon. That has the app's, and can be on each page once: the same
    // id twice on a page would also break dragging.
    const seen = new Set<string>()
    saved.pages = pages
      .filter((page: unknown): page is { items: unknown[] } => Array.isArray((page as LayoutPage | null)?.items))
      .map((page) => {
        const here = new Set<string>()
        const items = page.items.flatMap((item) => {
          const read = readItem(item)
          if (!read || here.has(read.id) || (read.type !== 'app' && seen.has(read.id))) return []
          here.add(read.id)
          if (read.type !== 'app') seen.add(read.id)
          return [read]
        })
        return { ...page, items }
      })
  }
  if (lastUsed && typeof lastUsed === 'object' && !Array.isArray(lastUsed))
    saved.lastUsed = Object.fromEntries(
      Object.entries(lastUsed).filter((entry): entry is [string, number] => typeof entry[1] === 'number')
    )
  if (isBackground(background)) saved.background = background
  return saved
}

const EMPTY: LayoutPage[] = [{ items: [] }]

/**
 * The pages to show: this person's, else the boat's, else a few widgets and every app. There is always one, though what
 * was saved can have none.
 */
export const pagesFor = (apps: App[], own: Saved = {}, boat: Saved = {}, starters: string[] = []): LayoutPage[] => {
  const pages = own.pages ?? boat.pages ?? defaultPages(apps, starters)
  return pages.length ? pages : EMPTY
}

/** Something Home shows: an app that is installed, or a widget. */
export type Shown = { item: AppItem | FrameItem; app: App } | { item: WidgetItem; app?: undefined }

/**
 * What one page shows beside its app frames, the first page unless told. An app that was uninstalled keeps its place for
 * when it comes back. Where there is only room for the first frame, the others are here too, each as its app's icon,
 * and one whose app is gone as well, since it still takes one of the page's frames and can be removed.
 */
export const shownOn = (pages: LayoutPage[], apps: App[], on = 0, hasOneFrame = false): Shown[] => {
  const first = framesOn(pages, on)[0]
  const appOf = new Map(apps.map((app) => [app.id, app]))
  return (pages[on]?.items ?? []).flatMap((item): Shown[] => {
    if (item.type === 'widget') return [{ item }]
    if (item.type === 'frame' && typeof item.app === 'string')
      return hasOneFrame && item !== first
        ? [{ item, app: appOf.get(item.app) ?? { id: item.app, name: nameOf(item.app), open: '' } }]
        : []
    const app = item.type === 'app' && appOf.get(item.id)
    return app ? [{ item, app }] : []
  })
}

/** The app frames on a page, in the order they are arranged in. The first is the one a phone shows. */
export const framesOn = (pages: LayoutPage[], on = 0): FrameItem[] =>
  (pages[on]?.items ?? []).filter((item): item is FrameItem => item.type === 'frame' && typeof item.app === 'string')

/** As many as are each still large enough to use. Each is a whole web page, which an old tablet has to keep up with. */
export const MOST_FRAMES = 4

/** An app on Home: running in its place, or its icon. */
export interface AppChoice {
  app: string
  isPane: boolean
}

/**
 * Whether a page has room for an app at a size, in place of `was` when it is on the page already. A page has one icon of
 * each app, and a few apps running.
 */
export function canShow(
  pages: LayoutPage[],
  on: number,
  { app, isPane }: { app?: string; isPane: boolean },
  was?: LayoutItem
): boolean {
  if (isPane) return framesOn(pages, on).filter(({ id }) => id !== was?.id).length < MOST_FRAMES
  const there = pages[on]?.items.find(({ type, id }) => type === 'app' && id === app)
  return !there || there.id === was?.id
}

/** Puts an app on a page, or changes the one that is there as `was`. The first that runs is put before everything else. */
export function putApp(pages: LayoutPage[], on: number, choice: AppChoice, was?: AppItem | FrameItem): LayoutPage[] {
  const { app, isPane } = choice
  if (!canShow(pages, on, choice, was)) return pages
  const next: LayoutItem = !isPane
    ? { type: 'app', id: app }
    : was?.type === 'frame'
      ? { ...was, app }
      : { type: 'frame', id: newId(), app }
  return onPage(pages, on, (page) => {
    if (was && was.type === next.type)
      return { ...page, items: page.items.map((item) => (item.id === was.id ? next : item)) }
    const rest = page.items.filter((item) => item.id !== was?.id)
    if (isPane) return { ...page, items: framesOn(pages, on).length ? [...rest, next] : [next, ...rest] }
    return { ...page, items: was ? page.items.map((item) => (item.id === was.id ? next : item)) : [...rest, next] }
  })
}

/** Whether something is on a page, or on any when none is given. */
export const isOn = (pages: LayoutPage[], id: string, on?: number) =>
  pages.some((page, index) => (on === undefined || index === on) && page.items.some((item) => item.id === id))

/** The pages with one of them changed. A layout with no pages at all gets its first. */
const onPage = (pages: LayoutPage[], on: number, how: (page: LayoutPage) => LayoutPage): LayoutPage[] =>
  (pages.length ? pages : [{ items: [] }]).map((page, index) => (index === on ? how(page) : page))

/**
 * Puts the item at `from` where the one at `to` is, on one page. The first app frame stays the first: a phone doesn't
 * show it among the others, so nobody there could mean to go before it.
 */
export function move(pages: LayoutPage[], from: number, to: number, on = 0): LayoutPage[] {
  const count = pages[on]?.items.length ?? 0
  if (from < 0 || from >= count) return pages
  return onPage(pages, on, (page) => {
    const items = [...page.items]
    const [moved] = items.splice(from, 1)
    items.splice(Math.max(0, Math.min(to, items.length)), 0, moved!)
    const [first] = framesOn(pages, on)
    if (first && moved!.type === 'frame' && moved !== first && items.indexOf(moved!) < items.indexOf(first)) {
      items.splice(items.indexOf(first), 1)
      items.splice(items.indexOf(moved!), 0, first)
    }
    return { ...page, items }
  })
}

/** Takes something off a page. */
export const remove = (pages: LayoutPage[], id: string, on: number): LayoutPage[] =>
  pages.map((page, index) => (index === on ? { ...page, items: page.items.filter((item) => item.id !== id) } : page))

/** Goes at the end of a page. */
export const addItem = (pages: LayoutPage[], item: LayoutItem, on = 0): LayoutPage[] =>
  onPage(pages, on, (page) => ({ ...page, items: [...page.items, item] }))

/**
 * Takes something off one page and puts it at the end of another, or before everything else when it is that page's first
 * app frame. An icon that is there already stays the only one, and a frame stays where it is when the other page has no
 * room for it.
 */
export function moveTo(pages: LayoutPage[], id: string, to: number, from: number): LayoutPage[] {
  const found = pages[from]?.items.find((each) => each.id === id)
  if (!found || !pages[to] || to === from) return pages
  // Its places were on the page it leaves.
  const { place: _, places: __, ...item } = found
  if (item.type === 'frame' && (!canShow(pages, to, { isPane: true }) || isOn(pages, id, to))) return pages
  const rest = remove(pages, id, from)
  if (isOn(rest, id, to)) return rest
  if (item.type === 'frame' && !framesOn(rest, to).length)
    return onPage(rest, to, (page) => ({ ...page, items: [item, ...page.items] }))
  return addItem(rest, item, to)
}

const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : undefined)

/**
 * What each page is known by, in order. A page saved without an id, or with one another page already has, is
 * called by where it is.
 */
export function pageIds(pages: LayoutPage[]): string[] {
  // Every id that was saved is spoken for first, so a page called by its place never takes another page's own.
  const saved = pages.map((page) => text(page.id))
  const seen = new Set<string>()
  const own = saved.map((id) => (id && !seen.has(id) && !!seen.add(id) ? id : undefined))
  return own.map((id, index) => {
    if (id) return id
    const place = `page-${index + 1}`
    let made = index === 0 && !seen.has('home') ? 'home' : place
    for (let more = 2; seen.has(made); more++) made = `${place}-${more}`
    seen.add(made)
    return made
  })
}

/** With an id of its own on every page to be known by, so one is still known when the pages are moved around. */
export function withIds(pages: LayoutPage[]): LayoutPage[] {
  const ids = pageIds(pages)
  return pages.map((page, index) => (page.id === ids[index] ? page : { ...page, id: ids[index] }))
}

/** Whether someone named a page, or what made it did. */
export const hasName = (page: LayoutPage) => text(page.name) !== undefined

/** What a page is called. The first is Home until someone names it. */
export const pageName = (page: LayoutPage | undefined, index: number) =>
  text(page?.name) ?? (index === 0 ? 'Home' : `Dashboard ${index + 1}`)

/** A page with nothing on it, ready to go after the others. */
export function newPage(pages: LayoutPage[], more: Partial<LayoutPage> = {}): LayoutPage {
  const taken = new Set(pages.map(pageName))
  // The next number no page is called by, so adding one after another was removed doesn't repeat a name.
  let number = pages.length + 1
  while (taken.has(`Dashboard ${number}`)) number++
  return {
    // A boat is mostly reached over plain HTTP, where the browser has no randomUUID.
    id: Array.from(crypto.getRandomValues(new Uint8Array(4)), (byte) => byte.toString(16).padStart(2, '0')).join(''),
    name: `Dashboard ${number}`,
    spacing: NEW_SPACING,
    items: [],
    ...more
  }
}

/**
 * `next` with the name and icon a page had by its place written on any that is in another place, so moving one doesn't
 * change what it is called.
 */
const keepNames = (pages: LayoutPage[], next: LayoutPage[]): LayoutPage[] =>
  next.map((page, index) => {
    const was = pages.indexOf(page)
    const hasHouse = !page.id || page.id === 'home'
    if (was === index || (text(page.name) && (was > 0 || text(page.icon) || !hasHouse))) return page
    return { ...page, name: pageName(page, was), ...(was === 0 && !text(page.icon) && hasHouse && { icon: 'home' }) }
  })

/** There is always one page, so the last one left can't be taken away. */
export const removePage = (pages: LayoutPage[], at: number): LayoutPage[] =>
  pages.length > 1
    ? keepNames(
        pages,
        pages.filter((_, index) => index !== at)
      )
    : pages

export function movePage(pages: LayoutPage[], from: number, to: number): LayoutPage[] {
  if (!pages[from] || !pages[to] || from === to) return pages
  const next = [...pages]
  const [moved] = next.splice(from, 1)
  next.splice(to, 0, moved!)
  return keepNames(pages, next)
}

/**
 * A page with its name, icon or spacing changed. One changed to nothing goes back to what it had by default, and one that
 * isn't named in the change stays as it was saved, whatever it holds.
 */
export const changePage = (
  pages: LayoutPage[],
  at: number,
  change: { name?: string; icon?: string; spacing?: Spacing }
): LayoutPage[] =>
  onPage(pages, at, (page) => {
    const next = { ...page }
    for (const key of ['name', 'icon', 'spacing'] as const) {
      if (!(key in change)) continue
      const value = text(change[key])
      if (value) next[key] = value
      else delete next[key]
    }
    return next
  })

/** Puts a changed widget where the one with its id is. */
export const replace = (pages: LayoutPage[], item: WidgetItem): LayoutPage[] =>
  pages.map((page) =>
    // The others stay the same objects, which is how a page nobody changed is told apart.
    isIn(page, item.id) ? { ...page, items: page.items.map((each) => (each.id === item.id ? item : each)) } : page
  )

const isIn = (page: LayoutPage, id: string) => page.items.some((item) => item.id === id)

/** Most recently opened first, then the ones never opened, by name. `apps` is already in name order. */
export const byLastUsed = (apps: App[], lastUsed: Record<string, number> = {}) =>
  apps
    .map((app, index) => ({ app, index }))
    .sort((a, b) => (lastUsed[b.app.id] ?? 0) - (lastUsed[a.app.id] ?? 0) || a.index - b.index)
    .map(({ app }) => app)

/** The apps whose names have every word that was typed. */
export function findApps(apps: App[], query: string): App[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  return apps.filter((app) => words.every((word) => `${app.name} ${app.id}`.toLowerCase().includes(word)))
}
