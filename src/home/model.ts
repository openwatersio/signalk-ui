import { NEW_SPACING } from './spacing'
import { iconOf, nameOf, openAddress, THIS_UI } from '@/plugins/model'
import { STARTER_ENTRIES } from '@/plugins/starterSet'
import type { Zero } from '@/data/angles'
import type { Item } from '@/data/model'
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

interface Placed {
  /**
   * Its top left column and row, and its width and height, on each grid in home/places, by the grid's id. Missing until
   * its dashboard is arranged on a screen that shows it as it was arranged. Read it through `placeIn`.
   */
  places?: unknown
  /** Where versions 0.3 and older saved it, on a grid of 24 by 16. Read it through `olderPlaceOf`. */
  place?: unknown
}

export interface AppItem extends Placed {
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
  /** Where an angle's dial has its zero. */
  zero?: Zero
  /** Whether an angle is shown as port and starboard. */
  sides?: boolean
  ignoreZones?: boolean
}

export type Size = '1x1' | '2x1' | '1x2' | '2x2'

/**
 * A widget on Home, holding only what someone chose. Its type supplies the rest. See docs/specs/widgets.md.
 *
 * It is read from storage as it was saved, so any field can hold something else: a newer version's, or nonsense. Read
 * them through `choiceOf`, `sizeOf` and `optionsOf` in widgets/slots.
 */
export interface WidgetItem extends Placed {
  type: 'widget'
  /** Unique on the boat. */
  id: string
  /** The widget type's id. */
  widget: string
  /** How large it is on a phone, and before it has a place. */
  size?: Size
  /** The device a widget is about, as the path every slot's own path is under: `electrical.batteries.house`. */
  root?: string
  paths?: Record<string, SlotChoice>
  options?: Record<string, unknown>
}

/** An app running in its place on a page. */
export interface FrameItem extends Placed {
  type: 'frame'
  /** Unique on the boat, so one app can have several frames. */
  id: string
  /** Package name. */
  app: string
}

/** One thing on Home. */
export type LayoutItem = AppItem | WidgetItem | FrameItem

/** An id for something new on Home. A boat is mostly reached over plain HTTP, where the browser has no randomUUID. */
export const newId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) => byte.toString(16).padStart(2, '0')).join('')

/**
 * One page of Home. Like an item it is read from storage as it was saved, so `id`, `name` and `icon` can be missing
 * or hold something else. Read them through `pageIds` and `pageName` in home/layout, and `PageIcon` in home/PageIcon.
 */
export interface LayoutPage {
  /** Unique among the pages, and what `?page=` holds in an address from an earlier version. A page saved before pages had ids has none. */
  id?: string
  name?: string
  /** One of the names in `PAGE_ICONS`. */
  icon?: string
  /** One of `SPACINGS`. Read it through `spacingOf` in home/spacing. */
  spacing?: string
  items: LayoutItem[]
  /**
   * How 0.1 and 0.2 saved a page made from a template: by the template's `id`, with `items` holding only what was added
   * to it. The three after it are what someone changed about what it found, each known by the path it was found at. Read such a
   * page through `asOrdinary` in home/templates. It is saved as an ordinary page the next time it is changed itself.
   */
  preset?: string
  hidden?: unknown
  order?: unknown
  sizes?: unknown
}

/** This UI and the stock admin UI are apps to the server, but opening either from here leads nowhere new. */
const HIDDEN = new Set([THIS_UI, '@signalk/server-admin-ui'])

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

/**
 * What most boats report and most people look for first. Each is one widget, from one of its paths, the most wanted
 * first. See `pathFor`.
 */
export const ESSENTIALS = {
  speed: ['navigation.speedOverGround', 'navigation.speedThroughWater'],
  course: ['navigation.courseOverGroundTrue', 'navigation.headingTrue', 'navigation.headingMagnetic'],
  wind: ['environment.wind.speedApparent', 'environment.wind.speedTrue'],
  depth: ['environment.depth.belowTransducer', 'environment.depth.belowKeel', 'environment.depth.belowSurface']
}

/**
 * Which of several paths for one thing to show it from: the first with a value. A sensor that went quiet leaves its path
 * behind without one, so that is shown only when none of the others has a value either.
 */
export const pathFor = (paths: string[], byPath: ReadonlyMap<string, Pick<Item, 'value'>>): string | undefined =>
  paths.find((path) => byPath.get(path)?.value != null) ?? paths.find((path) => byPath.has(path))

/** The paths of the widgets a new Home starts with, from what the boat reports. */
export const starterPaths = (byPath: ReadonlyMap<string, Pick<Item, 'value'>>): string[] =>
  Object.values(ESSENTIALS).flatMap((paths) => pathFor(paths, byPath) ?? [])

/**
 * The layout nobody has arranged: a few widgets for what the boat reports, so Home shows something of the boat and
 * shows that it can be changed, then every app, in one page.
 */
export const defaultPages = (apps: App[], starters: string[] = []): LayoutPage[] => [
  {
    spacing: NEW_SPACING,
    items: [
      // Known by its path, so it is the same widget each time this is worked out.
      ...starters.map((path): WidgetItem => ({
        type: 'widget',
        id: `start:${path}`,
        widget: 'number',
        paths: { value: { path } }
      })),
      ...apps.map(({ id }): LayoutItem => ({ type: 'app', id }))
    ]
  }
]

/** Where an app shows inside this UI. */
export const appPath = (id: string) => `/apps/${encodeURIComponent(id)}`
