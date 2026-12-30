import { getUiOptions, type RJSFSchema, type UiSchema } from '@rjsf/utils'
import { createSearch } from '@/lib/search'
import { addressOf, hasOwnScreen, type Plugin } from '@/plugins/model'
import type { SecurityConfig, ServerSettings } from '@/server/types'
import { antennaSchema } from './antennas'
import { boatSchema } from './boat'
import { timeoutsSchema } from './data'
import { settingAddress } from './find'
import { isGroup, titleOf } from './schema'
import { securitySchema } from './security'
import { ACCESS_LOGGING, COURSE_API_ONLY, dataLogs, features, network, singleSchema } from './server'

export interface SettingsPage {
  to: string
  title: string
  line: string
  /** Other words people look for it by. */
  keywords?: string
  /** The page's form, when it has one, so each of its settings can be found. */
  schema?: RJSFSchema
  /** How the page's form is drawn, when a plugin says. */
  uiSchema?: UiSchema
  /** The plugin whose page it is. */
  plugin?: Plugin
}

export interface SettingsGroup {
  title?: string
  /** Starts with Signal K's version and its update. */
  hasVersion?: boolean
  pages: SettingsPage[]
  /** What search finds in it that isn't a page. */
  found?: SettingsPage[]
}

/** Without settings that don't show until another is turned on, unless it is. */
const searchable = (schema: RJSFSchema, isOn: boolean): RJSFSchema =>
  isOn ? schema : { ...schema, dependencies: undefined }

/** The boat's page, with who is signed in and the list of the boat's settings. */
export const BOAT_ADDRESS = '/settings/server'

/** What the rows for the version and for restarting are called in an address, as a setting is. */
export const VERSION = 'version'
export const VERSION_ADDRESS = settingAddress(BOAT_ADDRESS, [VERSION])
export const RESTART = 'restart'

/** Pages about the server itself. Their settings are only known once it has answered. */
const serverPages = (server?: ServerSettings): SettingsPage[] => [
  {
    to: '/settings/network',
    title: 'Network',
    line: 'Ports, HTTPS and discovery',
    schema: server && network.schema(server)
  },
  {
    to: '/settings/server-log',
    title: 'Server log',
    line: 'What Signal K is doing, and its problems',
    keywords: 'debug logging errors record more detail',
    schema: singleSchema(ACCESS_LOGGING)
  },
  {
    to: '/settings/data-logs',
    title: 'Data logs',
    line: 'What connections receive, saved to files',
    keywords: 'download',
    schema: server && searchable(dataLogs.schema(server), server.keepMostRecentLogsOnly !== false)
  },
  {
    to: '/settings/backups',
    title: 'Backups',
    line: 'Save the settings, or restore them',
    keywords: 'restore export import'
  },
  {
    to: '/settings/features',
    title: 'Server features',
    line: 'What runs, such as plugins and apps',
    keywords: 'interfaces options',
    schema: server && features.schema(server)
  }
]

/** What the parts of the first page are called in an address. */
export const OWN = { colors: 'colors', units: 'units', sound: 'sound', background: 'background' }

const own = (id: string, title: string, line: string, keywords: string): SettingsPage => ({
  to: settingAddress('/settings', [id]),
  title,
  line,
  keywords
})

const FOUND_ONLY: SettingsPage[] = [
  {
    to: VERSION_ADDRESS,
    title: 'Signal K version',
    line: 'Which one is running, and its update',
    keywords: 'server upgrade'
  },
  own(
    OWN.colors,
    'Colors',
    'The colors on this device',
    'preferences appearance theme automatic light dark night mode red'
  ),
  own(
    OWN.units,
    'Preferred units',
    'How values are shown to you',
    'preferences metric imperial nautical knots feet meters fahrenheit celsius'
  ),
  own(OWN.sound, 'Sound', 'Chimes and alarms on this device', 'preferences volume mute test alarm')
]

interface Situation {
  isSecure: boolean
  canChooseHistory: boolean
  /** Whether there are photos to put behind Home. Without any, the first page has no choice of one. */
  hasPhotos: boolean
  /** Not known until the server has answered. */
  security?: SecurityConfig
  server?: ServerSettings
  /** The installed plugins, once the server has said which. */
  plugins?: Plugin[]
}

/** A plugin's own page. A settings screen that the plugin brings can't be searched, so that plugin is found by name. */
const pluginPage = (plugin: Plugin): SettingsPage => {
  const { id, name, schema, uiSchema } = plugin.installed?.plugin ?? {}
  return {
    to: addressOf(plugin),
    title: plugin.name,
    line: plugin.line,
    // What the server and npm call it, for people who know it by those.
    keywords: [name, id, plugin.id].filter(Boolean).join(' '),
    plugin,
    ...(schema && !hasOwnScreen(plugin.installed?.plugin) && { schema: { ...schema, type: 'object' }, uiSchema })
  }
}

/** What Settings lists, which depends on how the server is set up. */
export function settingsGroups({
  isSecure,
  canChooseHistory,
  hasPhotos,
  security,
  server,
  plugins = []
}: Situation): SettingsGroup[] {
  const groups: SettingsGroup[] = [
    {
      pages: [
        { to: '/settings/boat', title: 'Boat', line: 'Name, MMSI, size and type', schema: boatSchema },
        {
          to: '/settings/antennas',
          title: 'GPS antennas',
          line: 'Where each antenna is on the boat',
          keywords: 'gnss position offset bow centerline',
          schema: antennaSchema([])
        },
        // Without security, Signal K keeps nothing for the boat's apps, so there is no default to choose.
        ...(hasPhotos && isSecure
          ? [
              {
                to: '/settings/background',
                title: 'Home background',
                line: 'The default',
                keywords: 'photo picture everyone'
              }
            ]
          : [])
      ],
      found: hasPhotos
        ? [own(OWN.background, 'Home background', 'What shows behind Home', 'preferences photo picture')]
        : []
    },
    {
      title: 'People and devices',
      pages: isSecure
        ? [
            {
              to: '/settings/users',
              title: 'Users',
              line: 'Who can sign in, and what they can do',
              keywords: 'accounts people password permission admin'
            },
            {
              to: '/settings/devices',
              title: 'Devices',
              line: 'Displays and apps with access',
              keywords: 'tokens permission access requests approve deny'
            },
            {
              to: '/settings/security',
              title: 'Security',
              line: 'Signing in, and what others can see',
              // Fixed settings aren't on the page.
              schema: security && !security.immutableConfig ? securitySchema(security) : undefined
            }
          ]
        : [
            {
              to: '/settings/security',
              title: 'Security',
              line: 'Disabled, so anyone can change anything',
              keywords: 'off users accounts password devices access sign in login'
            }
          ]
    },
    {
      title: 'Data',
      pages: [
        {
          to: '/settings/connections',
          title: 'Connections',
          line: 'How instruments reach Signal K',
          keywords: 'status NMEA 2000 0183 N2K CAN bus gateway serial USB TCP UDP providers'
        },
        {
          to: '/settings/priority',
          title: 'Source priority',
          line: 'Which source to prefer',
          keywords: 'order switching delay wait several report same fallback',
          schema: server?.courseApi && singleSchema(COURSE_API_ONLY)
        },
        {
          to: '/settings/timeouts',
          title: 'Data timeouts',
          line: 'When old data is cleared',
          keywords: 'stale old forget boats',
          schema: timeoutsSchema
        },
        {
          to: '/settings/units',
          title: 'Units',
          line: 'The default, and the presets',
          keywords: 'presets import export metric imperial nautical knots feet meters fahrenheit celsius'
        },
        ...(canChooseHistory
          ? [
              {
                to: '/settings/history',
                title: 'History',
                line: 'Which plugin to use for past data',
                keywords: 'trends trips'
              }
            ]
          : [])
      ]
    },
    {
      title: 'Server',
      hasVersion: true,
      pages: serverPages(server),
      // Signal K only restarts itself while security is enabled.
      found: isSecure
        ? [{ to: settingAddress(BOAT_ADDRESS, [RESTART]), title: 'Restart Signal K', line: 'Server' }]
        : []
    }
  ]
  const installed = plugins.filter((e) => e.installed?.plugin)
  // Last, so that a long list of them keeps nothing else far down the page.
  if (installed.length) groups.push({ title: 'Plugins', pages: installed.map(pluginPage) })
  return groups
}

interface Found {
  to: string
  title: string
  line: string
  keywords?: string
  /** The page a setting is on. Searching for the page finds it alone, not everything on it. */
  page?: string
}

/** Finds pages, and single settings on them. */
export function createSettingsSearch(groups: SettingsGroup[]) {
  const pages = [...groups.flatMap((g) => [...g.pages, ...(g.found ?? [])]), ...FOUND_ONLY]
  const all: Found[] = [...pages, ...pages.flatMap(settingsOn)]
  return createSearch(all, ({ title, line, keywords, page }) =>
    page ? { name: title, other: keywords, context: page } : { name: title, line, other: keywords }
  )
}

function settingsOn(page: SettingsPage): Found[] {
  if (!page.schema) return []
  if (!page.plugin) return settingsIn(page, page.schema)
  // Signal K passes on whatever a plugin calls its schema. One that can't be read leaves the plugin found by its name.
  try {
    return pluginSettingsIn(
      page,
      page.schema,
      page.schema,
      page.uiSchema,
      page.plugin.installed?.plugin?.data?.configuration
    )
  } catch {
    return []
  }
}

/** With the ones that only show when another setting asks for them. */
const propertiesOf = ({ properties, dependencies = {} }: RJSFSchema): NonNullable<RJSFSchema['properties']> =>
  Object.assign(
    {},
    ...Object.values(dependencies).flatMap((d) =>
      typeof d === 'object' && 'oneOf' in d
        ? (d.oneOf ?? []).map((o) => (typeof o === 'object' ? o.properties : {}))
        : []
    ),
    properties
  )

function settingsIn(page: SettingsPage, schema: RJSFSchema, path: string[] = [], section?: string): Found[] {
  return Object.entries(propertiesOf(schema)).flatMap(([name, child]) => {
    if (typeof child !== 'object') return []
    const at = [...path, name]
    if (child.properties) return settingsIn(page, child, at, child.title)
    // A list is empty until something is added to it, so there's nothing in it to go to. Its page is found instead.
    if (child.type === 'array') return []
    return found(page, at, child, child.title ?? name, section, child.description)
  })
}

const found = (
  page: SettingsPage,
  at: string[],
  setting: RJSFSchema,
  title: string,
  section?: string,
  description?: string
): Found => ({
  to: settingAddress(page.to, at),
  title,
  line: [page.title, section].filter(Boolean).join(' · '),
  keywords: [
    // The server's own name for it, as separate words, for people who know it from settings.json.
    at.at(-1)!.replace(/([a-z])([A-Z])/g, '$1 $2'),
    description,
    section,
    ...(Array.isArray(setting.oneOf) ? setting.oneOf : []).map((c) => (isRecord(c) ? c.title : ''))
  ]
    .filter((word) => typeof word === 'string' && word)
    .join(' '),
  page: page.title
})

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)

const LINK = /https?:\/\/\S+/g
/** Deeper than any form goes. A schema that refers to itself stops here. */
const DEEPEST = 8

/** A setting's schema with what it refers to elsewhere in the plugin's. Nothing, when that isn't there. */
function referred(schema: RJSFSchema, root: RJSFSchema, hops = 0): RJSFSchema | undefined {
  if (typeof schema.$ref !== 'string') return schema
  const [, where, name] = /^#\/(definitions|\$defs)\/([^/]+)$/.exec(schema.$ref) ?? []
  const target = where && isRecord(root[where]) ? (root[where] as Record<string, unknown>)[name!] : undefined
  if (!isRecord(target) || hops === DEEPEST) return undefined
  const { $ref: _, ...own } = schema
  return referred({ ...target, ...own }, root, hops + 1)
}

/** Whether a setting's saved value is the one that this choice of it stands for. */
const stands = (choice: unknown, value: unknown) =>
  isRecord(choice) &&
  ('const' in choice ? choice.const === value : Array.isArray(choice.enum) && choice.enum.includes(value))

/** A plugin's settings as its form shows them now: those that depend on another are there only when its value asks. */
function shownProperties(schema: RJSFSchema, value: unknown): Record<string, unknown> {
  const own = isRecord(schema.properties) ? schema.properties : {}
  // What is saved, or the default that the form fills in where nothing is.
  const saved = (name: string) =>
    isRecord(value) && value[name] !== undefined ? value[name] : isRecord(own[name]) ? own[name].default : undefined
  const asked = Object.entries(isRecord(schema.dependencies) ? schema.dependencies : {}).map(([name, depends]) => {
    if (!isRecord(depends)) return {}
    if (!Array.isArray(depends.oneOf)) return saved(name) === undefined ? {} : depends.properties
    const branch = depends.oneOf.find(
      (o) => isRecord(o) && isRecord(o.properties) && stands(o.properties[name], saved(name))
    )
    return isRecord(branch) ? branch.properties : {}
  })
  return Object.assign({}, ...asked.filter(isRecord), own)
}

/**
 * The single settings of a plugin that its form has a row for. A list has none until something is added to it, and a
 * group that says nothing of what is in it has none either, so the plugin is found for those instead.
 */
function pluginSettingsIn(
  page: SettingsPage,
  root: RJSFSchema,
  schema: RJSFSchema,
  uiSchema: UiSchema | undefined,
  value: unknown,
  path: string[] = [],
  section?: string
): Found[] {
  if (path.length === DEEPEST) return []
  return Object.entries(shownProperties(schema, value)).flatMap(([name, given]) => {
    const child = isRecord(given) ? referred(given, root) : undefined
    if (!child) return []
    const ui = isRecord(uiSchema?.[name]) ? (uiSchema[name] as UiSchema) : undefined
    // Plugins make headings from a setting that is always null, and hide some.
    if (child.type === 'null' || getUiOptions(ui).widget === 'hidden') return []
    const at = [...path, name]
    const title = String(titleOf(name, child, ui))
    if (isGroup(child))
      return isRecord(child.properties)
        ? pluginSettingsIn(page, root, child, ui, isRecord(value) ? value[name] : undefined, at, title)
        : []
    // A link's address in a description isn't something people look for, and "https" would find it.
    const description = typeof child.description === 'string' ? child.description.replace(LINK, ' ') : undefined
    return found(page, at, child, title, section, description)
  })
}
