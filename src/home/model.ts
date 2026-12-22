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

/** One thing on Home. */
export interface LayoutItem {
  type: 'app'
  id: string
}

export interface LayoutPage {
  items: LayoutItem[]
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
