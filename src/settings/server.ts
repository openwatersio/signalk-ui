import type { RJSFSchema } from '@rjsf/utils'
import type { ServerSettings } from '@/server/types'

const on = (title: string, description?: string): RJSFSchema => ({
  type: 'boolean',
  title,
  ...(description && { description })
})

/** What each interface does, for the ones people might turn off. Any others show their own name. */
const INTERFACES: Record<string, string> = {
  rest: 'Data over HTTP',
  ws: 'Live data over WebSocket',
  tcp: 'Signal K over TCP',
  'nmea-tcp': 'NMEA 0183 over TCP, on port 10110',
  'n2k-discovery': 'Find NMEA 2000 devices',
  mfd_webapp: 'Show apps on chart plotters',
  appstore: 'Extension store',
  plugins: 'Plugins',
  webapps: 'Web apps',
  providers: 'Connections',
  logfiles: 'Data logs',
  applicationData: 'App data storage',
  playground: 'Playground',
  'unitpreferences-api': 'Unit preferences',
  wasm: 'WebAssembly plugins'
}

export function serverSchema(settings: ServerSettings): RJSFSchema {
  const interfaces = Object.keys(settings.interfaces ?? {})
  return {
    type: 'object',
    properties: {
      network: {
        type: 'object',
        title: 'Network',
        properties: {
          ...(!settings.runFromSystemd && {
            port: { type: 'integer', title: 'Port', minimum: 1, maximum: 65535 },
            ssl: on('Use HTTPS', 'Needs a certificate in the settings folder.'),
            sslport: { type: 'integer', title: 'HTTPS port', minimum: 1, maximum: 65535 }
          }),
          mdns: on('Let devices find Signal K', 'Announces it on the network, so apps can find it by themselves.'),
          wsCompression: on('Compress live data', 'Uses less of a slow connection, and more of the computer.'),
          trustProxy: on('Behind a proxy', 'Trust the addresses a reverse proxy reports.')
        }
      },
      data: {
        type: 'object',
        title: 'Data',
        properties: {
          pruneContextsMinutes: {
            type: 'integer',
            title: 'Forget other boats after (minutes)',
            description: 'Boats and other targets that haven’t been heard from for this long.',
            minimum: 1
          },
          apiOnly: on('Take courses only from apps', 'Ignore courses that instruments send, such as a chart plotter.')
        }
      },
      logging: {
        type: 'object',
        title: 'Logging',
        properties: {
          accessLogging: on('Log each request', 'Every page and app that uses Signal K.'),
          enablePluginLogging: on('Let extensions log'),
          loggingDirectory: {
            type: 'string',
            title: 'Data log folder',
            description: 'Leave it empty for the settings folder.'
          },
          keepMostRecentLogsOnly: on('Delete old data logs'),
          logCountToKeep: { type: 'integer', title: 'Data log files to keep', minimum: 1 }
        }
      },
      ...(interfaces.length && {
        interfaces: {
          type: 'object',
          title: 'Parts of Signal K',
          description: 'Turning one off can stop apps and extensions that use it.',
          properties: Object.fromEntries(interfaces.map((name) => [name, on(INTERFACES[name] ?? name)]))
        }
      })
    }
  }
}

type Form = {
  network?: {
    port?: number
    ssl?: boolean
    sslport?: number
    mdns?: boolean
    wsCompression?: boolean
    trustProxy?: boolean
  }
  data?: { pruneContextsMinutes?: number; apiOnly?: boolean }
  logging?: {
    accessLogging?: boolean
    enablePluginLogging?: boolean
    loggingDirectory?: string
    keepMostRecentLogsOnly?: boolean
    logCountToKeep?: number
  }
  interfaces?: Record<string, boolean>
}

/** Grouped the way people look for them, rather than the way the server keeps them. */
export function toForm(s: ServerSettings): Form {
  return {
    network: {
      ...(!s.runFromSystemd && { port: s.port, ssl: s.options.ssl, sslport: s.sslport }),
      mdns: s.options.mdns,
      wsCompression: s.options.wsCompression,
      trustProxy: s.options.trustProxy
    },
    data: { pruneContextsMinutes: s.pruneContextsMinutes, apiOnly: s.courseApi?.apiOnly },
    logging: {
      accessLogging: s.options.accessLogging,
      enablePluginLogging: s.options.enablePluginLogging,
      loggingDirectory: s.loggingDirectory,
      keepMostRecentLogsOnly: s.keepMostRecentLogsOnly,
      logCountToKeep: s.logCountToKeep
    },
    interfaces: s.interfaces
  }
}

/** The server merges what it's sent into what it has, so only what the form shows goes back. */
export function toServer(s: ServerSettings, form: Record<string, unknown>): Partial<ServerSettings> {
  const { network = {}, data = {}, logging = {}, interfaces } = form as Form
  const { port, ssl, sslport, ...options } = network
  return {
    options: {
      ...s.options,
      ...options,
      accessLogging: logging.accessLogging,
      enablePluginLogging: logging.enablePluginLogging,
      ...(!s.runFromSystemd && { ssl })
    },
    ...(!s.runFromSystemd && { port, sslport }),
    pruneContextsMinutes: data.pruneContextsMinutes,
    courseApi: { ...s.courseApi, apiOnly: data.apiOnly },
    loggingDirectory: logging.loggingDirectory ?? '',
    keepMostRecentLogsOnly: logging.keepMostRecentLogsOnly,
    logCountToKeep: logging.logCountToKeep,
    ...(interfaces && { interfaces })
  }
}
