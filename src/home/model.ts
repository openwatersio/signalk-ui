import { iconOf, nameOf, openAddress } from '@/addons/model'
import { STARTER_ENTRIES } from '@/addons/starterSet'
import type { Webapp } from '@/server/types'

/** Something installed that has a page of its own to open. */
export interface App {
  /** Package name. */
  id: string
  name: string
  icon?: string
  category?: number
  /** The address of its page. */
  open: string
}

export interface AppItem {
  type: 'app'
  /** Package name. */
  id: string
}

/** What someone chose for one slot of a widget. Everything but the path follows the path's metadata when left out. */
export interface SlotChoice {
  path: string
  /** One `$source`, or the one the server prefers. */
  source?: string
  /** One of the server's unit names for what the path is stored in. */
  unit?: string
  /** The range a bar or gauge shows, in the unit the value is stored in. */
  scale?: { lower: number; upper: number }
  ignoreZones?: boolean
}

export type Size = '1x1' | '2x1' | '1x2' | '2x2'

/**
 * A widget on Home, holding only what someone chose. Its type supplies the rest. See docs/specs/widgets.md.
 *
 * It is read from storage as it was saved, so any field can hold something else: a newer version's, or nonsense. Read
 * them through `choiceOf`, `sizeOf` and `optionsOf` in widgets/slots.
 */
export interface WidgetItem {
  type: 'widget'
  /** Unique on the boat. */
  id: string
  /** The widget type's id. */
  widget: string
  size?: Size
  /** The device a widget is about, as the path every slot's own path is under: `electrical.batteries.house`. */
  root?: string
  paths?: Record<string, SlotChoice>
  options?: Record<string, unknown>
}

/** One thing on Home. */
export type LayoutItem = AppItem | WidgetItem

/**
 * One page of Home. Like an item it is read from storage as it was saved, so `id`, `name` and `icon` can be missing
 * or hold something else. Read them through `pageIds` and `pageName` in home/layout, and `PageIcon` in home/Pages.
 */
export interface LayoutPage {
  /** Unique among the pages, and what the address holds. A page saved before pages had ids has none. */
  id?: string
  name?: string
  /** One of the names in `PAGE_ICONS`. */
  icon?: string
  items: LayoutItem[]
  /**
   * The ready-made page this is, which shows what it finds on the boat in place of `items`. The three after it are
   * what someone changed about what it found, each known by the path it was found at. Read them through
   * `presetOf` and `changesOf` in home/presets.
   */
  preset?: string
  hidden?: unknown
  order?: unknown
  sizes?: unknown
}

/** This UI and the stock admin UI are apps to the server, but opening either from here leads nowhere new. */
const HIDDEN = new Set(['signalk-ui', '@signalk/server-admin-ui'])

/** Built from the server's app list alone, which needs no internet and no admin rights. */
export function buildApps(webapps: Webapp[] = []): App[] {
  return webapps
    .filter((webapp) => !HIDDEN.has(webapp.name))
    .map((webapp) => ({
      id: webapp.name,
      name: nameOf(webapp.name, webapp.signalk?.displayName),
      icon: iconOf(webapp) || undefined,
      category: STARTER_ENTRIES.get(webapp.name)?.category,
      open: openAddress(webapp)
    }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
}

/** The layout nobody has arranged: every app, in one page. */
export const defaultPages = (apps: App[]): LayoutPage[] => [{ items: apps.map(({ id }) => ({ type: 'app', id })) }]

/** Where an app shows inside this UI. */
export const appPath = (id: string) => `/apps/${encodeURIComponent(id)}`
