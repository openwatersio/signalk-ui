import type { RJSFSchema, UiSchema } from '@rjsf/utils'

/* Shapes of the server's admin API, as of signalk-server 2.38. It is undocumented, so everything we don't need to exist is optional. */

export interface LoginStatus {
  status: 'loggedIn' | 'notLoggedIn'
  authenticationRequired?: boolean
  readOnlyAccess?: boolean
  username?: string
  userLevel?: 'readonly' | 'readwrite' | 'admin' | string
  noUsers?: boolean
  oidcEnabled?: boolean
  oidcLoginUrl?: string
  oidcProviderName?: string
}

/** The file the server keeps for a plugin. Unknown keys have to survive a save. */
export interface PluginOptions {
  enabled?: boolean
  enableDebug?: boolean
  enableLogging?: boolean
  configuration?: Record<string, unknown>
  [key: string]: unknown
}

export interface Plugin {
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
  isWebapp?: boolean
  isEmbeddableWebapp?: boolean
  installedVersion?: string
  indicators?: {
    checks?: { id: string; status: string }[]
    rawMetrics?: { stars?: number; downloadsPerWeek?: number }
  }
  updateDisabled?: boolean
  /** Present while something is being installed or removed, and after it until the server restarts. */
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
}

export interface StoreDetail {
  name: string
  version: string
  readme?: string
  screenshots?: string[]
  githubUrl?: string
}

export interface Status {
  id: string
  message: string
  type?: 'status' | 'error' | 'warning' | string
  statusType?: 'plugin' | 'provider' | string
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
