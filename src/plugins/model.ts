import type { ServerPlugin, Status, Store, StoreEntry, Webapp } from '@/server/types'
import { STARTER_ENTRIES } from './starterSet'
import { compareVersions } from './versions'

/** What is happening to a plugin's package. Everything after `done` needs a restart to take effect. */
export interface Change {
  step: 'waiting' | 'working' | 'done' | 'failed'
  kind: 'install' | 'update' | 'uninstall'
  /** What is being installed or was, from servers that say. */
  version?: string
}

/** One installable package, put together from everything the server knows about it: a plugin, a webapp or both. */
export interface Plugin {
  /** Package name. */
  id: string
  name: string
  line: string
  category?: number
  inStarterSet: boolean
  icon?: string
  version: string
  author: string
  about: string
  keywords: string[]
  updated?: string
  screenshots: string[]
  website?: string
  /** Its page on npm. */
  npm?: string
  /** The catalog's own categories, which are not the ones this UI browses by. */
  categories: string[]
  kind?: 'plugin' | 'app' | 'both'
  /** A plugin built as WebAssembly. */
  isWasm: boolean
  deprecated?: string | true
  /** False for one the server's store doesn't list, such as one installed by hand. */
  isListed: boolean
  /** Other plugins it can't work without. Installing it installs them. */
  requires: string[]
  recommends: string[]
  downloads: number
  stars: number
  /** From the registry's own tests: whether it installs, loads and starts. Undefined when not checked. */
  starts?: boolean
  installed?: {
    version: string
    bundled: boolean
    plugin?: ServerPlugin
    /** Where its own page is, when it has one and is on. */
    open?: string
    /** Only plugins turn on and off. `setup` is one with settings that has never been set up or turned on. */
    state?: 'on' | 'off' | 'setup'
    /** A WebAssembly plugin on a server with WebAssembly turned off. */
    cantRun: boolean
    status?: Pick<Status, 'message' | 'type' | 'lastError' | 'lastErrorTimeStamp'>
    update?: string
    /** A newer version the server has been told not to offer. */
    blockedUpdate?: string
  }
  change?: Change
}

interface Sources {
  plugins?: ServerPlugin[]
  webapps?: Webapp[]
  store?: Store
  statuses?: Status[]
  /** Signal K's own version, once it is known. */
  server?: string
}

/** The store lists Signal K's own update among the plugins while it installs, and when that failed. */
export const SERVER_PACKAGE = 'signalk-server'

/** Signal K's own update is a change to restart for and to say failed, but not a plugin to list. */
export const isPlugin = (e: Plugin) => e.id !== SERVER_PACKAGE

const HIDDEN = new Set(['@signalk/server-admin-ui'])
// The server reports which plugins it comes with, but not webapps.
const BUNDLED_WEBAPPS = new Set(['@signalk/instrumentpanel'])

// Only the catalog's specific categories match one of ours. The rest, such as "Utility", say nothing useful.
const CATALOG_CATEGORIES: Record<string, number> = {
  'Chart Plotters': 0,
  'Plotter Extensions': 0,
  AIS: 2,
  Weather: 3,
  Instruments: 4,
  Cloud: 7,
  Notifications: 8,
  'Digital Switching': 8,
  'NMEA 2000': 9,
  'NMEA 0183': 9,
  'Database & History': 9
}

// One for the whole list, since localeCompare sets the language's rules up again for each pair of names.
const byName = new Intl.Collator(undefined, { sensitivity: 'base' })

export const buildPlugins = ({ statuses, ...sources }: Sources): Plugin[] =>
  withStatuses(listPlugins(sources), statuses)

/**
 * Every package, with what each plugin said when it was fetched. The store has thousands, so this is kept apart from the
 * statuses, which can change every second.
 */
export function listPlugins({ plugins = [], webapps = [], store, server }: Omit<Sources, 'statuses'>): Plugin[] {
  const entries = new Map<string, StoreEntry>()
  for (const list of [store?.available, store?.installed, store?.installing]) {
    for (const entry of list ?? []) entries.set(entry.name, { ...entries.get(entry.name), ...entry })
  }
  const updates = new Map(store?.updates.map((e) => [e.name, e]))
  const changing = new Map(store?.installing.map((e) => [e.name, e]))
  const onServer = new Map(store?.installed.map((e) => [e.name, e]))
  const pluginOf = new Map(plugins.map((p) => [p.packageName, p]))
  const webappOf = new Map(webapps.map((w) => [w.name, w]))

  const names = new Set([...pluginOf.keys(), ...webappOf.keys(), ...entries.keys()])
  return [...names]
    .filter((id) => !HIDDEN.has(id))
    .map((id): Plugin => {
      const entry = entries.get(id)
      const plugin = pluginOf.get(id)
      const webapp = webappOf.get(id)
      const starter = STARTER_ENTRIES.get(id)
      const about = entry?.description || plugin?.description || webapp?.description || ''
      const given = entry?.displayName || webapp?.signalk?.displayName
      const checks = ['compatible', 'loads', 'activates'].map(
        (check) => entry?.indicators?.checks?.find((c) => c.id === check)?.status
      )
      const changed = changing.get(id)
      // One that is being changed is no longer listed as installed, and says itself which version is.
      const installedVersion =
        plugin?.version ?? webapp?.version ?? onServer.get(id)?.installedVersion ?? changed?.installedVersion
      const isOpenable = webapp && id !== THIS_UI && (!plugin || plugin.data?.enabled)
      const listed = updates.get(id)
      // Signal K lists one whose update failed as being changed, and no longer among the updates, until another try
      // works or it restarts. The update is then the version still on offer, when it is the newer of two plain versions.
      // Not after a removal failed: whether updates of it are disabled is said only among the updates, so the update
      // can't be told to be allowed.
      const isFailedUpdate = !!changed?.installFailed && !changed.isRemove && id !== SERVER_PACKAGE
      // Without the internet the store offers nothing, and what failed still names the version it was putting in.
      // With the internet only what the store offers is an update: the version that failed may be one someone chose.
      // A test version is only ever someone's choice, so it isn't offered again as an update either way.
      const failedAt = changed?.pendingVersion?.split('+')[0]!.includes('-') ? undefined : changed?.pendingVersion
      const again = store?.storeAvailable === false ? failedAt : entry?.version
      const offered = isFailedUpdate && isNewer(again, installedVersion) ? again : undefined
      const update = listed?.version ?? offered
      return {
        id,
        name: nameOf(id, given, plugin?.name),
        line: starter?.line ?? lineOf(about, nameOf(id, given, plugin?.name)),
        category:
          starter?.category ?? entry?.categories?.map((c) => CATALOG_CATEGORIES[c]).find((c) => c !== undefined),
        inStarterSet: !!starter,
        // The server only serves a plugin's own files once it has started with it.
        icon: (installedVersion && entry?.installedIconUrl) || iconOf(webapp) || entry?.appIcon,
        version: entry?.version ?? installedVersion ?? '',
        author: (entry?.author ?? '').replace(/\s*[<(].*$/, ''),
        about,
        keywords: (entry?.keywords ?? []).filter((k) => !k.startsWith('signalk-')),
        updated: entry?.updated,
        screenshots: entry?.screenshots ?? [],
        website: webAddress(entry?.githubUrl) ?? webAddress(entry?.npmUrl),
        npm: webAddress(entry?.npmUrl),
        categories: entry?.categories ?? [],
        kind: kindOf(!!plugin || !!entry?.isPlugin, !!webapp || !!entry?.isWebapp),
        isWasm: plugin?.type === 'wasm' || !!entry?.isWasm,
        deprecated: entry?.deprecated ? entry.deprecationMessage || true : undefined,
        isListed: !!entry,
        requires: entry?.requires ?? [],
        recommends: entry?.recommends ?? [],
        downloads: entry?.indicators?.rawMetrics?.downloadsPerWeek ?? 0,
        stars: entry?.indicators?.rawMetrics?.stars ?? 0,
        starts: checks.every((c) => c === 'ok') ? true : checks.includes('fail') ? false : undefined,
        installed: installedVersion
          ? {
              version: installedVersion,
              bundled: plugin?.bundled ?? BUNDLED_WEBAPPS.has(id),
              plugin,
              open: isOpenable ? openAddress(webapp) : undefined,
              state: plugin && stateOf(plugin),
              cantRun: plugin?.type === 'wasm' && plugin.state === 'disabled',
              status: plugin?.statusMessage ? { message: plugin.statusMessage } : undefined,
              update: listed?.updateDisabled ? undefined : update,
              blockedUpdate: listed?.updateDisabled ? listed.version : undefined
            }
          : undefined,
        change: changeOf(changed, !!installedVersion, namesWhatWaits(server))
      }
    })
    .sort((a, b) => byName.compare(a.name, b.name))
}

const VERSION = /^\d+\.\d+\.\d+(?:[-+]|$)/

/** Whether both are versions and the first is the newer. One that isn't a version can't be compared. */
const isNewer = (version?: string, than?: string) =>
  !!version && !!than && VERSION.test(version) && VERSION.test(than) && compareVersions(version, than) > 0

/** The same packages with what each plugin says now. One that has said nothing is the same object as before. */
export function withStatuses(all: Plugin[], statuses: Status[] = []): Plugin[] {
  const statusOf = new Map(statuses.filter((s) => s.statusType === 'plugin').map((s) => [s.id, s]))
  return all.map((e) => {
    const status = e.installed?.plugin && statusOf.get(e.installed.plugin.id)
    return status ? { ...e, installed: { ...e.installed!, status } } : e
  })
}

/** A newer version that isn't on its way yet. One that failed can be tried again. */
export const hasUpdate = (e: Plugin) => !!e.installed?.update && (!e.change || e.change.step === 'failed')

/** An install, update or removal that failed, a plugin that can't run here, or an error that it reports. */
export type Problem = 'change' | 'cantRun' | 'error'

/** What is wrong with a plugin that someone can do something about. */
export const problemsOf = (e: Plugin): Problem[] => {
  const problems: Problem[] = []
  if (e.change?.step === 'failed') problems.push('change')
  if (e.installed?.cantRun) problems.push('cantRun')
  if (e.installed?.status?.type === 'error') problems.push('error')
  return problems
}

export const needsAttention = (e: Plugin) => problemsOf(e).length > 0

/** Being given up on by its author counts: it is something to know before installing or keeping a plugin. */
export const hasProblem = (e: Plugin) => needsAttention(e) || !!e.deprecated

/** Addresses come from package authors, so only ones a browser opens as a web page become links. */
export function webAddress(url?: string | null) {
  if (!url || !/^https?:\/\//i.test(url)) return undefined
  try {
    void new URL(url)
    return url
  } catch {
    return undefined
  }
}

const kindOf = (isPlugin: boolean, isApp: boolean) =>
  isPlugin && isApp ? 'both' : isPlugin ? 'plugin' : isApp ? 'app' : undefined

function stateOf(plugin: ServerPlugin) {
  if (plugin.data?.enabled) return 'on'
  const hasSettings = Object.keys(plugin.schema?.properties ?? {}).length > 0
  // What comes with the server is there whether or not anyone means to use it.
  return hasSettings && !plugin.bundled && plugin.data?.configuration == null ? 'setup' : 'off'
}

/** The first Signal K that names the version an install or update waits to put in, test versions of it included. */
const NAMES_SINCE = '2.31.0-0'

/** False for a server too old to name it, and until its version is known. */
const namesWhatWaits = (server?: string) => !!server && compareVersions(server, NAMES_SINCE) >= 0

function changeOf(entry: StoreEntry | undefined, installed: boolean, namesVersion: boolean): Change | undefined {
  if (!entry) return undefined
  // Signal K doesn't say what a change that waits its turn is. One that installs a version names it, and a removal
  // names none, so what is installed and waits for no version waits to be removed. An older Signal K names no version
  // for either, and there it goes as an update.
  const waitsToGo = namesVersion && !!entry.isWaiting && installed && !entry.pendingVersion
  const kind = entry.isRemove || entry.isRemoving || waitsToGo ? 'uninstall' : installed ? 'update' : 'install'
  const version = entry.pendingVersion
  if (entry.isWaiting) return { step: 'waiting', kind, version }
  if (entry.isInstalling || entry.isRemoving) return { step: 'working', kind, version }
  return { step: entry.installFailed ? 'failed' : 'done', kind, version }
}

export const iconOf = (webapp?: Webapp) =>
  webapp?.signalk?.appIcon && `/${webapp.name}/${webapp.signalk.appIcon.replace(/^\.?\//, '')}`

/** The server lists this UI as an app too, but opening it from itself leads nowhere new. */
export const THIS_UI = 'signalk-ui'

/** Webapps made to live inside the stock UI have no page of their own, so they open there. */
export const openAddress = (webapp: Webapp) =>
  webapp.keywords?.includes('signalk-webapp') ? `/${webapp.name}/` : `/admin/#/e/${webapp.name.replace(/[-@/]/g, '_')}`

/* Making the best of names and descriptions nobody has cleaned up. */

const tidy = (s: string) => s.replace(/\s+/g, ' ').trim()
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** "Signal K Tides" becomes "Tides". "SignalK to SeaTalk" stays, since "to SeaTalk" isn't a name. */
export const withoutPrefix = (name: string) =>
  tidy(name).replace(/^signal ?k[- ]+(?=[A-Z0-9])/i, (prefix, at: number, all: string) =>
    /[A-Z0-9]/.test(all.charAt(at + prefix.length)) ? '' : prefix
  )

/** What a package is called: the name we wrote, then its own, then one made from the package name. */
export const nameOf = (id: string, given?: string, fallback?: string) =>
  STARTER_ENTRIES.get(id)?.name ?? (given ? withoutPrefix(given) : fallback || nameFromPackage(id))

export const nameFromPackage = (id: string) =>
  capital(
    id
      .replace(/^@[^/]+\//, '')
      .replace(/^signalk-/, '')
      .replace(/-(plugin|signalk)$/, '')
      .replace(/[-_]+/g, ' ')
  )

/** "Signal K plugin that logs trips" becomes "Logs trips". Anything that wouldn't read as a sentence is left alone. */
export const shorten = (about: string) =>
  capital(
    withoutPrefix(
      tidy(about).replace(/^(an? |the )?(signal ?k )?(node )?(server )?(plugin|webapp)( (that|to|which))[:\s-]+/i, '')
    )
  )

/** Without case, accents, spaces or punctuation, so that "Node-RED" and "Node red." are the same. */
const bare = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[^\p{L}\p{N}]/gu, '')
    .toLowerCase()
const sameWords = (a: string, b: string) => bare(a) === bare(b)

/** What a plugin does, in a line under its name. One that only says the name again says nothing. */
const lineOf = (about: string, name: string) => {
  const line = shorten(about)
  return sameWords(line, name) ? '' : line
}

export const addressOf = (e: Pick<Plugin, 'id'>, page?: 'about' | 'log' | 'versions' | 'changes' | 'checks') =>
  `/plugins/${encodeURIComponent(e.id)}${page ? `/${page}` : ''}`

/** Whether a plugin brings a settings screen of its own, which is shown in place of a form made from its schema. */
export const hasOwnScreen = (plugin?: Pick<ServerPlugin, 'keywords'>) =>
  !!plugin?.keywords?.includes('signalk-plugin-configurator')
