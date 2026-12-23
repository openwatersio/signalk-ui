import { defaultPages, type App, type LayoutItem, type LayoutPage, type WidgetItem } from './model'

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
 * What is behind Home: a photo to suit the conditions, nothing, or one photo by its id. An object, because the server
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
    // An app can be on Home once. Twice would also break dragging.
    const seen = new Set<string>()
    const isNew = (id: string) => !seen.has(id) && !!seen.add(id)
    saved.pages = pages
      .filter((page: unknown): page is { items: unknown[] } => Array.isArray((page as LayoutPage | null)?.items))
      .map((page) => ({
        ...page,
        items: page.items.flatMap((item) => {
          const read = readItem(item)
          return read && isNew(read.id) ? [read] : []
        })
      }))
  }
  if (lastUsed && typeof lastUsed === 'object' && !Array.isArray(lastUsed))
    saved.lastUsed = Object.fromEntries(
      Object.entries(lastUsed).filter((entry): entry is [string, number] => typeof entry[1] === 'number')
    )
  if (isBackground(background)) saved.background = background
  return saved
}

/** The pages to show: this person's, else the boat's, else every app. */
export const pagesFor = (apps: App[], own: Saved = {}, boat: Saved = {}): LayoutPage[] =>
  own.pages ?? boat.pages ?? defaultPages(apps)

/** Something Home shows: an app that is installed, or a widget. */
export type Shown = { item: LayoutItem; app: App } | { item: WidgetItem; app?: undefined }

/** What one page shows, the first unless told. An app that was uninstalled keeps its place for when it comes back. */
export const shownOn = (pages: LayoutPage[], apps: App[], on = 0): Shown[] => {
  const appOf = new Map(apps.map((app) => [app.id, app]))
  return (pages[on]?.items ?? []).flatMap((item): Shown[] => {
    if (item.type === 'widget') return [{ item }]
    const app = item.type === 'app' && appOf.get(item.id)
    return app ? [{ item, app }] : []
  })
}

export const isOn = (pages: LayoutPage[], id: string) => pages.some((page) => page.items.some((item) => item.id === id))

/** The pages with one of them changed. A layout with no pages at all gets its first. */
const onPage = (pages: LayoutPage[], on: number, how: (page: LayoutPage) => LayoutPage): LayoutPage[] =>
  (pages.length ? pages : [{ items: [] }]).map((page, index) => (index === on ? how(page) : page))

/** Puts the item at `from` where the one at `to` is, on one page. */
export function move(pages: LayoutPage[], from: number, to: number, on = 0): LayoutPage[] {
  const count = pages[on]?.items.length ?? 0
  if (from < 0 || from >= count) return pages
  return onPage(pages, on, (page) => {
    const items = [...page.items]
    const [moved] = items.splice(from, 1)
    items.splice(Math.max(0, Math.min(to, items.length)), 0, moved!)
    return { ...page, items }
  })
}

export const remove = (pages: LayoutPage[], id: string): LayoutPage[] =>
  pages.map((page) => ({ ...page, items: page.items.filter((item) => item.id !== id) }))

/** Goes at the end of a page. An app already on Home stays where it is, whichever page that is. */
export const add = (pages: LayoutPage[], id: string, on = 0): LayoutPage[] =>
  isOn(pages, id) ? pages : addItem(pages, { type: 'app', id }, on)

/** Goes at the end of a page, or where things added from that page land. */
export function addItem(pages: LayoutPage[], item: LayoutItem, on = 0): LayoutPage[] {
  const to = landing(pages, on)
  return onPage(to.pages, to.on, (page) => ({ ...page, items: [...page.items, item] }))
}

/** Takes something off the page it is on and puts it at the end of another. */
export function moveTo(pages: LayoutPage[], id: string, to: number): LayoutPage[] {
  const item = pages.flatMap((page) => page.items).find((each) => each.id === id)
  // A ready-made page holds nothing of its own, so nothing is carried to one.
  return item && pages[to] && !fillsItself(pages[to]) ? addItem(remove(pages, id), item, to) : pages
}

const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : undefined)

/**
 * What the address calls each page, in order. A page saved without an id, or with one another page already has, is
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

/** What a page is called. The first is Home until someone names it. */
export const pageName = (page: LayoutPage | undefined, index: number) =>
  text(page?.name) ?? (index === 0 ? 'Home' : `Page ${index + 1}`)

/** A page with nothing on it, ready to go after the others. */
export function newPage(pages: LayoutPage[], more: Partial<LayoutPage> = {}): LayoutPage {
  const taken = new Set(pages.map(pageName))
  // The next number no page is called by, so adding one after another was removed doesn't repeat a name.
  let number = pages.length + 1
  while (taken.has(`Page ${number}`)) number++
  return {
    // A boat is mostly reached over plain HTTP, where the browser has no randomUUID.
    id: Array.from(crypto.getRandomValues(new Uint8Array(4)), (byte) => byte.toString(16).padStart(2, '0')).join(''),
    name: `Page ${number}`,
    items: [],
    ...more
  }
}

/** Home keeps its first page, so the last one left can't be taken away. */
export const removePage = (pages: LayoutPage[], at: number): LayoutPage[] =>
  pages.length > 1 ? pages.filter((_, index) => index !== at) : pages

export function movePage(pages: LayoutPage[], from: number, to: number): LayoutPage[] {
  if (!pages[from] || !pages[to] || from === to) return pages
  const next = [...pages]
  const [moved] = next.splice(from, 1)
  next.splice(to, 0, moved!)
  return next
}

/**
 * Whether a page is a ready-made one, which shows what it finds and holds nothing put there by hand. One of a kind
 * this version doesn't know counts too: a newer version shows what that page finds, and anything put in its `items`
 * here would show nowhere there.
 */
export const fillsItself = (page: LayoutPage | undefined) => !!text(page?.preset)

/** The pages with one of them replaced. */
export const setPage = (pages: LayoutPage[], at: number, page: LayoutPage): LayoutPage[] =>
  pages.map((each, index) => (index === at ? page : each))

/**
 * Where something added from a page lands. A ready-made page shows what it finds and holds nothing of its own, so
 * what is added from one goes to the first page that does, and to a new page when there is none.
 */
export function landing(pages: LayoutPage[], on: number): { pages: LayoutPage[]; on: number } {
  if (!fillsItself(pages[on])) return { pages, on }
  const first = pages.findIndex((page) => !fillsItself(page))
  return first < 0 ? { pages: [...pages, newPage(pages)], on: pages.length } : { pages, on: first }
}

/**
 * A page with its name or icon changed. One changed to nothing goes back to what it had by default, and one that
 * isn't named in the change stays as it was saved, whatever it holds.
 */
export const changePage = (pages: LayoutPage[], at: number, change: { name?: string; icon?: string }): LayoutPage[] =>
  onPage(pages, at, (page) => {
    const next = { ...page }
    for (const key of ['name', 'icon'] as const) {
      if (!(key in change)) continue
      const value = text(change[key])
      if (value) next[key] = value
      else delete next[key]
    }
    return next
  })

/** Puts a changed widget where the one with its id is. */
export const replace = (pages: LayoutPage[], item: WidgetItem): LayoutPage[] =>
  pages.map((page) => ({ ...page, items: page.items.map((each) => (each.id === item.id ? item : each)) }))

/** Most recently opened first, then the ones never opened, by name. `apps` is already in name order. */
export const byLastUsed = (apps: App[], lastUsed: Record<string, number> = {}) =>
  apps
    .map((app, index) => ({ app, index }))
    .sort((a, b) => (lastUsed[b.app.id] ?? 0) - (lastUsed[a.app.id] ?? 0) || a.index - b.index)
    .map(({ app }) => app)
