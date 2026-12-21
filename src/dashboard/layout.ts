import { defaultPages, type App, type DashboardItem, type DashboardPage } from './model'

/** What one person, or the whole boat, has saved about the Dashboard. Every part is optional, and unknown parts are kept. */
export interface Saved {
  /** Missing until someone arranges the Dashboard. */
  pages?: DashboardPage[]
  /** When each app was last opened here, in milliseconds. */
  lastUsed?: Record<string, number>
  [key: string]: unknown
}

/** Anything can be in storage, so only what has the right shape gets through. */
export function readSaved(value: unknown): Saved {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  const { pages, lastUsed, ...rest } = value as Record<string, unknown>
  const saved: Saved = rest
  if (Array.isArray(pages)) {
    // An app can be on the Dashboard once. Twice would also break dragging.
    const seen = new Set<string>()
    const isNew = (id: string) => !seen.has(id) && !!seen.add(id)
    saved.pages = pages
      .filter((page: unknown): page is { items: unknown[] } => Array.isArray((page as DashboardPage | null)?.items))
      .map((page) => ({
        ...page,
        items: page.items.filter(
          (item): item is DashboardItem =>
            !!item &&
            typeof item === 'object' &&
            typeof (item as DashboardItem).id === 'string' &&
            'type' in item &&
            isNew((item as DashboardItem).id)
        )
      }))
  }
  if (lastUsed && typeof lastUsed === 'object' && !Array.isArray(lastUsed))
    saved.lastUsed = Object.fromEntries(
      Object.entries(lastUsed).filter((entry): entry is [string, number] => typeof entry[1] === 'number')
    )
  return saved
}

/** The pages to show: this person's, else the boat's, else every app. */
export const pagesFor = (apps: App[], own: Saved = {}, boat: Saved = {}): DashboardPage[] =>
  own.pages ?? boat.pages ?? defaultPages(apps)

export const isOn = (pages: DashboardPage[], id: string) =>
  pages.some((page) => page.items.some((item) => item.id === id))

/** Puts the item at `from` where the one at `to` is, on the first page. */
export function move(pages: DashboardPage[], from: number, to: number): DashboardPage[] {
  const [first = { items: [] }, ...rest] = pages
  const items = [...first.items]
  if (from < 0 || from >= items.length) return pages
  const [moved] = items.splice(from, 1)
  items.splice(Math.max(0, Math.min(to, items.length)), 0, moved!)
  return [{ ...first, items }, ...rest]
}

export const remove = (pages: DashboardPage[], id: string): DashboardPage[] =>
  pages.map((page) => ({ ...page, items: page.items.filter((item) => item.id !== id) }))

/** Goes at the end of the first page. Something already there stays where it is. */
export function add(pages: DashboardPage[], id: string): DashboardPage[] {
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
