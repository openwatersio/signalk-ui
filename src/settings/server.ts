import type { RJSFSchema } from '@rjsf/utils'
import type { ServerSettings } from '@/server/types'

/*
 * The server keeps its settings in one list. Here each page has the ones people look for on it. The server merges what
 * it's sent into what it has, so a page sends only its own. It needs `options` even when none of them are.
 */

type Form = Record<string, unknown>

/** One page's part of the server's settings. */
export interface ServerForm {
  schema: (settings: ServerSettings) => RJSFSchema
  toForm: (settings: ServerSettings) => Form
  toServer: (form: Form) => Partial<ServerSettings>
}

const on = (title: string, description?: string): RJSFSchema => ({
  type: 'boolean',
  title,
  ...(description && { description })
})

/* Network */

/** The server can also be started with the proxies to trust, which a switch would overwrite. */
const isSwitch = (trustProxy: unknown) => trustProxy === undefined || typeof trustProxy === 'boolean'

export const network: ServerForm = {
  schema: ({ runFromSystemd, options }) => ({
    type: 'object',
    properties: {
      ...(!runFromSystemd && {
        port: { type: 'integer', title: 'Port', minimum: 1, maximum: 65535 },
        ssl: on('Use HTTPS', 'Needs a certificate in the settings folder.'),
        sslport: { type: 'integer', title: 'HTTPS port', minimum: 1, maximum: 65535 }
      }),
      mdns: on('Network discovery', 'Announces Signal K on the network, so apps and devices can find it.'),
      advanced: {
        type: 'object',
        title: 'Advanced',
        properties: {
          wsCompression: on('Compress live data', 'Uses less of a slow connection, and more of the computer.'),
          ...(isSwitch(options.trustProxy) && {
            trustProxy: on('Trust a reverse proxy', 'Uses the addresses it reports. Only for a server behind one.')
          })
        }
      }
    }
  }),
  toForm: ({ runFromSystemd, port, sslport, options: { ssl, mdns, wsCompression, trustProxy } }) => ({
    ...(!runFromSystemd && { port, ssl, sslport }),
    mdns,
    advanced: { wsCompression, ...(isSwitch(trustProxy) && { trustProxy }) }
  }),
  // A service manager's ports aren't in the form, so they aren't sent either.
  toServer: ({ port, sslport, advanced, ...options }) => ({
    options: { ...options, ...(advanced as object) },
    ...({ port, sslport } as Partial<ServerSettings>)
  })
}

/* Data logs */

/** The form drops a setting it hides, so the default brings back the saved number. */
const whenDeleting = (saved?: number): RJSFSchema => ({
  properties: {
    keepMostRecentLogsOnly: { const: true },
    logCountToKeep: {
      type: 'integer',
      title: 'Files to keep',
      description: 'Each holds an hour.',
      minimum: 1,
      default: saved
    }
  }
})

export const dataLogs: ServerForm = {
  schema: ({ logCountToKeep }) => ({
    type: 'object',
    properties: {
      enablePluginLogging: on('Allow plugins to keep data logs', 'Each plugin’s data log is enabled on its log page.'),
      loggingDirectory: {
        type: 'string',
        title: 'Folder',
        description: 'Leave it empty for the settings folder.'
      },
      keepMostRecentLogsOnly: on('Delete old data logs', 'Keeps only the newest files.')
    },
    dependencies: {
      keepMostRecentLogsOnly: {
        oneOf: [whenDeleting(logCountToKeep), { properties: { keepMostRecentLogsOnly: { const: false } } }]
      }
    }
  }),
  toForm: ({ options, loggingDirectory, keepMostRecentLogsOnly, logCountToKeep }) => ({
    enablePluginLogging: options.enablePluginLogging,
    loggingDirectory,
    keepMostRecentLogsOnly,
    logCountToKeep
  }),
  toServer: ({ enablePluginLogging, loggingDirectory = '', ...rest }) => ({
    options: { enablePluginLogging: enablePluginLogging as boolean },
    loggingDirectory: loggingDirectory as string,
    ...rest
  })
}

/* Server features */

interface Feature {
  title: string
  line?: string
  /** What stops here when it's turned off, for the ones this UI needs. */
  loss?: string
}

const FEATURES: { name: string; title: string; features: Record<string, Feature> }[] = [
  {
    name: 'sharing',
    title: 'Sharing data',
    features: {
      rest: { title: 'Data over HTTP', loss: 'The boat’s data can’t be read here, or by many apps.' },
      ws: { title: 'Live data over WebSocket', loss: 'Live data and notifications stop, here and in most apps.' },
      tcp: { title: 'Signal K over TCP' },
      'nmea-tcp': { title: 'NMEA 0183 over TCP', line: 'On port 10110, unless it was started with another.' },
      mfd_webapp: { title: 'Show apps on chart plotters' }
    }
  },
  {
    name: 'plugins',
    title: 'Plugins and apps',
    features: {
      appstore: {
        title: 'Plugin store',
        loss: 'Plugins can’t be found, installed, updated or uninstalled, and Signal K can’t be updated.'
      },
      plugins: { title: 'Plugins', loss: 'Every plugin stops, including the one this interface runs on.' },
      wasm: { title: 'WebAssembly plugins' },
      webapps: { title: 'Web apps', loss: 'Web apps stop opening, and so does the standard admin UI.' },
      applicationData: {
        title: 'App data storage',
        loss: 'Apps, this one included, can’t read or save what they keep.'
      }
    }
  },
  {
    name: 'tools',
    title: 'Tools',
    features: {
      providers: {
        title: 'Manage connections',
        line: 'Connections keep working without it.',
        loss: 'Connections can’t be seen or changed. They keep working.'
      },
      'n2k-discovery': { title: 'Find NMEA 2000 devices' },
      logfiles: { title: 'Download data logs', loss: 'Data logs can’t be listed or downloaded. They’re still kept.' },
      'unitpreferences-api': { title: 'Unit preferences', loss: 'Nobody can choose the units values are shown in.' },
      playground: { title: 'Playground', line: 'Tries out data by hand.' }
    }
  }
]

/** The server's features by group. Any this UI doesn't know are tools, under the server's own name for them. */
const groupsOf = ({ interfaces = {} }: ServerSettings) => {
  const known = new Set(FEATURES.flatMap((g) => Object.keys(g.features)))
  return FEATURES.map((g) => ({
    ...g,
    names: [
      ...Object.keys(g.features).filter((name) => name in interfaces),
      ...(g.name === 'tools' ? Object.keys(interfaces).filter((name) => !known.has(name)) : [])
    ]
  })).filter((g) => g.names.length)
}

const flat = (form: Form): Record<string, boolean> => Object.assign({}, ...Object.values(form))

export const features: ServerForm = {
  schema: (settings) => ({
    type: 'object',
    properties: Object.fromEntries(
      groupsOf(settings).map((g) => [
        g.name,
        {
          type: 'object',
          title: g.title,
          properties: Object.fromEntries(
            g.names.map((name) => [name, on(g.features[name]?.title ?? name, g.features[name]?.line)])
          )
        }
      ])
    )
  }),
  toForm: (settings) =>
    Object.fromEntries(
      groupsOf(settings).map((g) => [
        g.name,
        Object.fromEntries(g.names.map((name) => [name, settings.interfaces![name]]))
      ])
    ),
  toServer: (form) => ({ options: {}, interfaces: flat(form) })
}

/** What someone should know before turning features off, and how to get this UI back if it goes. */
export function lossesFrom({ interfaces = {} }: ServerSettings, form: Form) {
  const next = flat(form)
  const losses = FEATURES.flatMap((g) => Object.entries(g.features)).flatMap(([name, { title, loss }]) =>
    loss && interfaces[name] && !next[name] ? [{ title, loss }] : []
  )
  const isGoing = (name: string) => !!interfaces[name] && !next[name]
  const wayBack =
    !next.plugins && !next.webapps && (isGoing('plugins') || isGoing('webapps'))
      ? 'Neither this interface nor the standard admin UI will open after a restart. The only way back is to edit settings.json on the computer Signal K runs on.'
      : isGoing('plugins')
        ? 'This interface won’t open after a restart. To get it back, enable Plugins in the standard admin UI, at /admin/.'
        : isGoing('webapps')
          ? 'This interface still opens, so you can enable Web apps again here.'
          : undefined
  return { losses, wayBack }
}

/* Settings that apply one at a time, on pages that aren't forms */

export const ACCESS_LOGGING = {
  name: 'accessLogging',
  title: 'Log each request',
  line: 'From every page and app'
}
export const COURSE_API_ONLY = {
  name: 'apiOnly',
  title: 'Ignore courses from instruments',
  line: 'Only apps can set one, not a chart plotter'
}

/** So search finds it on its page. */
export const singleSchema = ({ name, title, line }: typeof ACCESS_LOGGING): RJSFSchema => ({
  type: 'object',
  properties: { [name]: on(title, line) }
})
