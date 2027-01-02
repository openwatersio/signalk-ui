import type { RJSFSchema, UiSchema } from '@rjsf/utils'

/* Shapes of the server's admin API, as of signalk-server 2.38. It is undocumented, so everything we don't need to exist is optional. */

export interface LoginStatus {
  status: 'loggedIn' | 'notLoggedIn'
  authenticationRequired?: boolean
  readOnlyAccess?: boolean
  username?: string
  userLevel?: 'readonly' | 'readwrite' | 'admin' | string
  /** Security is on and nobody has an account, as when Signal K's Docker image first starts. Whoever comes makes the first admin. */
  noUsers?: boolean
  /** Making the first admin takes the code Signal K printed when it started, as it does from an internet address. */
  securitySetupCodeRequired?: boolean
  /** Security was turned on since Signal K started, and starts when it next does. */
  securityWasEnabled?: boolean
  /** Whether someone without an account can ask an admin for one. */
  allowNewUserRegistration?: boolean
  oidcEnabled?: boolean
  oidcLoginUrl?: string
  oidcProviderName?: string
  /** Not from the server. Their session ended with changes on screen that aren't saved, so the pages stay theirs until they sign in again. */
  hasEnded?: boolean
}

/** The file the server keeps for a plugin. Unknown keys have to survive a save. */
export interface PluginOptions {
  enabled?: boolean
  enableDebug?: boolean
  enableLogging?: boolean
  /** The server keeps what it is sent, and a plugin can save null. That is the same as none. */
  configuration?: Record<string, unknown> | null
  [key: string]: unknown
}

export interface ServerPlugin {
  id: string
  packageName: string
  name: string
  version?: string
  description?: string
  keywords?: string[]
  schema?: RJSFSchema
  uiSchema?: UiSchema
  statusMessage?: string
  data: PluginOptions | null
  bundled?: boolean
  /** `wasm` for a WebAssembly plugin. */
  type?: string
  /** `disabled` for one the server found but didn't load. */
  state?: string
}

export interface Webapp {
  name: string
  version?: string
  description?: string
  keywords?: string[]
  signalk?: { displayName?: string; appIcon?: string }
}

export interface StoreEntry {
  name: string
  version: string
  description?: string
  author?: string
  categories?: string[]
  keywords?: string[]
  updated?: string
  displayName?: string
  appIcon?: string
  installedIconUrl?: string
  screenshots?: string[]
  deprecated?: boolean
  deprecationMessage?: string
  githubUrl?: string
  npmUrl?: string | null
  requires?: string[]
  recommends?: string[]
  isPlugin?: boolean
  isWasm?: boolean
  isWebapp?: boolean
  isEmbeddableWebapp?: boolean
  installedVersion?: string
  indicators?: {
    checks?: { id: string; status: string }[]
    rawMetrics?: { stars?: number; downloadsPerWeek?: number }
  }
  updateDisabled?: boolean
  /** The version an install or update puts in: present while it waits or runs, and after it until the server restarts. A removal has none. Signal K names it since 2.31. */
  pendingVersion?: string
  isWaiting?: boolean
  isInstalling?: boolean
  isRemoving?: boolean
  isRemove?: boolean
  installFailed?: boolean
}

export interface Store {
  available: StoreEntry[]
  installed: StoreEntry[]
  updates: StoreEntry[]
  installing: StoreEntry[]
  storeAvailable?: boolean
  /** False when Signal K was installed in a way it can't update itself, such as in Docker. */
  canUpdateServer?: boolean
  /** A newer version of Signal K, when there is one. */
  serverUpdate?: string | null
  isInDocker?: boolean
}

export interface StoreDetail {
  name: string
  version: string
  readme?: string
  screenshots?: string[]
  githubUrl?: string
  /** The author's release notes. `synthesized` is only a list of version numbers. */
  changelog?: string
  changelogFormat?: 'markdown' | 'synthesized'
  /**
   * Other plugins this one names. Always there, and what an install goes by: the list of all plugins has them only now
   * and then. Empty too when the server couldn't ask npm, and then the install brings nothing along either.
   */
  requires?: Named[]
  recommends?: Named[]
  indicators?: {
    checks?: Check[]
    rawMetrics?: { stars?: number; downloadsPerWeek?: number; openIssues?: number; contributors?: number }
  }
  pluginCi?: TestRun
  /** Both set when the server couldn't reach the catalog and answered from what it last saved, at `fetchedAt`. */
  fromCache?: boolean
  storeAvailable?: boolean
  fetchedAt?: number
}

/** A plugin that another names: by its package in the list of all plugins, and with more in one plugin's details. */
export type Named = string | { name: string; installed?: boolean }

/** One automatic check of a plugin, by the plugin registry or by the server itself. */
export interface Check {
  id: string
  status: 'ok' | 'warn' | 'fail'
  title: string
  subtitle: string
  /** Nothing to judge by. `status` means nothing then. */
  unknown?: boolean
}

/** The author's own tests of the published version, when they use the registry's shared workflow. */
export type TestRun =
  | { status: 'no-githead' | 'no-run' | 'no-plugin-ci' }
  | { status: 'in-progress'; workflow_run_url: string }
  | { status: 'ok'; commit_url: string; workflow_run_url: string; tested_at: string; jobs: TestJob[] }

export interface TestJob {
  platform: string
  node: number
  conclusion: 'success' | 'failure' | 'skipped' | 'cancelled' | 'in_progress' | null
  server_version?: string
  job_url?: string
}

export interface Status {
  id: string
  message: string
  type?: 'status' | 'error' | 'warning' | string
  statusType?: 'plugin' | 'provider' | string
  /** The error before the current message, and when it was reported. */
  lastError?: string
  lastErrorTimeStamp?: string
}

/** Which plugins can answer the History API. Ids are plugin ids. */
export interface HistoryProviders {
  ids: string[]
  /** The one answering now. */
  defaultId?: string
  /** The one chosen, which may not be running. */
  configuredId?: string
  configuredAvailable: boolean
}

export interface LogLine {
  ts: string
  row: string
  isError?: boolean
}

/** The boat as the server describes it at /skServer/vessel. Lengths are in meters. */
export interface Vessel {
  name?: string
  mmsi?: string
  uuid?: string
  callsignVhf?: string
  aisShipType?: number | string
  hullType?: string
  length?: number | string
  beam?: number | string
  draft?: number | string
  height?: number | string
  gpsFromBow?: number | null
  gpsFromCenter?: number | null
}

/** One GPS antenna's place on the boat, in meters. A positive `fromCenter` is to starboard. */
export interface GnssSensor {
  sensorId: string
  $source: string
  fromBow: number | null
  fromCenter: number | null
}

export interface GnssSettings {
  /** Whether the server moves the reported position to the middle of the boat. */
  correction: 'off' | 'replace' | 'both'
  sensors: GnssSensor[]
}

/** The latest value at a path, with every source that reports it. */
export interface PathValue {
  value?: unknown
  $source?: string
  values?: Record<string, unknown>
}

export type Permission = 'readonly' | 'readwrite' | 'admin'

export interface User {
  userId: string
  type: Permission | string
  isOIDC?: boolean
}

export interface Device {
  clientId: string
  permissions: Permission | string
  /** Read it with `descriptionOf`: a device can send anything, and the server keeps it. */
  description?: unknown
  /** When its access ends, in seconds since 1970. */
  tokenExpiry?: number
}

/** Someone or something asking for access. It lasts until it is answered, for about an hour, or until the server restarts. */
export interface AccessRequest {
  requestId: string
  accessIdentifier: string
  accessDescription?: string
  /** True when a device has named the permission it wants. */
  requestedPermissions?: boolean
  permissions?: Permission
  ip?: string
  date?: string
  /** For a person asking for an account, this carries their password: never show it. */
  clientRequest?: { accessRequest?: { clientId?: string; userId?: string; description?: string } }
}

/** Everything the server keeps about security, except users and its secret key. Saving replaces it, so send it all back. */
export interface SecurityConfig {
  allow_readonly?: boolean
  expiration?: string
  allowNewUserRegistration?: boolean
  allowDeviceAccessRequests?: boolean
  allowedCorsOrigins?: string
  immutableConfig?: boolean
  [key: string]: unknown
}

/** The server's own settings. Saving merges, but `options` has to be sent. Changes take effect after a restart. */
export interface ServerSettings {
  interfaces?: Record<string, boolean>
  options: {
    mdns?: boolean
    wsCompression?: boolean
    accessLogging?: boolean
    enablePluginLogging?: boolean
    trustProxy?: boolean
    ssl?: boolean
    [key: string]: unknown
  }
  port?: number
  sslport?: number
  loggingDirectory?: string
  pruneContextsMinutes?: number
  keepMostRecentLogsOnly?: boolean
  logCountToKeep?: number
  /** A service manager starts it, which also sets the ports. */
  runFromSystemd?: boolean
  courseApi?: { apiOnly?: boolean }
  notifications?: { manageNotifications?: boolean }
  staleness?: {
    enforceDataTimeouts?: boolean
    useDefaultTimeouts?: boolean
    /** Seconds. */
    defaultTimeout?: number
  }
}

export interface DebugSettings {
  /** Comma-separated. */
  debugEnabled: string
  rememberDebug: boolean
}

export interface RestoreStatus {
  state: 'Copying Files' | 'Installing Plugins' | 'Complete' | 'error' | string
  message?: string
  /** 0 to 100, or "-" before there is any. */
  percentComplete?: number | string | null
}

/** Which source wins when several report the same thing. Saving replaces all three parts. */
export interface Priorities {
  groups: { id: string; sources: string[]; inactive?: boolean }[]
  /** Per path, in order. A timeout in milliseconds; negative turns a source off for that path. */
  overrides: Record<string, { sourceRef: string; timeout: number | string }[]>
  defaults: { fallbackMs?: number }
}

/** Sources that report the same things, as Signal K currently sees them, merged with the saved groups. */
export interface SourceGroup {
  id: string
  matchedSavedId: string | null
  sources: string[]
  paths: string[]
  inactive?: boolean
}

/** A connection to instruments, as the server lists it. One it can't show as a simple form has `json` instead of options. */
export interface Connection {
  id: string
  type: 'NMEA2000' | 'NMEA0183' | 'SignalK' | 'Seatalk' | 'FileStream' | string
  enabled?: boolean
  logging?: boolean
  options?: Record<string, unknown>
  editable?: boolean
  json?: string
  /** Sent when saving under a new name. */
  originalId?: string
}

export interface Statistics {
  deltaRate: number
  /** Updates a second from each connection or plugin, by id. */
  providerStatistics?: Record<string, { deltaRate?: number; writeRate?: number }>
  /** Seconds since Signal K started. */
  uptime?: number
}

/** One unit a value can be shown in. */
export interface UnitConversion {
  symbol?: string
  longName?: string
  formula: string
  inverseFormula: string
}

/** A unit Signal K stores values in, and the units they can be shown in, keyed by name. */
export interface UnitDefinition {
  longName?: string
  conversions: Record<string, UnitConversion>
}

/** How the server's unit preferences show one category. */
export interface UnitPreference {
  baseUnit?: string
  targetUnit?: string
  displayFormat?: string
  symbol?: string
}
