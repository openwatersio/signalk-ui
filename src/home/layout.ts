import { defaultPages, type App, type LayoutItem, type LayoutPage } from './model'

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
        items: page.items.filter(
          (item): item is LayoutItem =>
            !!item &&
            typeof item === 'object' &&
            typeof (item as LayoutItem).id === 'string' &&
            'type' in item &&
            isNew((item as LayoutItem).id)
        )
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

/** The first page's apps that are installed. One that was uninstalled keeps its place for when it comes back. */
export const appsOn = (pages: LayoutPage[], apps: App[]): App[] => {
  const appOf = new Map(apps.map((app) => [app.id, app]))
  return (pages[0]?.items ?? []).flatMap((item) => (item.type === 'app' ? (appOf.get(item.id) ?? []) : []))
}

export const isOn = (pages: LayoutPage[], id: string) => pages.some((page) => page.items.some((item) => item.id === id))

/** Puts the item at `from` where the one at `to` is, on the first page. */
export function move(pages: LayoutPage[], from: number, to: number): LayoutPage[] {
  const [first = { items: [] }, ...rest] = pages
  const items = [...first.items]
  if (from < 0 || from >= items.length) return pages
  const [moved] = items.splice(from, 1)
  items.splice(Math.max(0, Math.min(to, items.length)), 0, moved!)
  return [{ ...first, items }, ...rest]
}

export const remove = (pages: LayoutPage[], id: string): LayoutPage[] =>
  pages.map((page) => ({ ...page, items: page.items.filter((item) => item.id !== id) }))

/** Goes at the end of the first page. Something already there stays where it is. */
export function add(pages: LayoutPage[], id: string): LayoutPage[] {
  if (isOn(pages, id)) return pages
  const [first = { items: [] }, ...rest] = pages
  return [{ ...first, items: [...first.items, { type: 'app', id }] }, ...rest]
}

/** Most recently opened first, then the ones never opened, by name. `apps` is already in name order. */
export const byLastUsed = (apps: App[], lastUsed: Record<string, number> = {}) =>
  apps
    .map((app, index) => ({ app, index }))
    .sort((a, b) => (lastUsed[b.app.id] ?? 0) - (lastUsed[a.app.id] ?? 0) || a.index - b.index)
    .map(({ app }) => app)
