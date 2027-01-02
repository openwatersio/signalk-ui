import { useCallback } from 'react'
import { toast } from 'sonner'
import { listVersions, type Packument } from '@/plugins/versions'
import { SELF } from '@/data/vessels'
import { asMeta, type Meta } from '@/data/model'
import type { SourcesTree } from '@/data/sources'
import {
  QueryClient,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
  type MutateOptions,
  type QueryKey,
  type UseQueryOptions
} from '@tanstack/react-query'
import { hasUnsaved } from '@/lib/unsaved'
import {
  isNothing,
  isOk,
  NOT_AN_ANSWER,
  packagePath,
  plainly,
  request,
  savePluginOptions,
  says,
  ServerError
} from './http'
import type {
  AccessRequest,
  Connection,
  Statistics,
  Priorities,
  SourceGroup,
  DebugSettings,
  RestoreStatus,
  ServerSettings,
  Device,
  GnssSettings,
  HistoryProviders,
  Permission,
  SecurityConfig,
  User,
  PathValue,
  Vessel,
  LoginStatus,
  ServerPlugin,
  PluginOptions,
  Status,
  Store,
  StoreDetail,
  UnitDefinition,
  UnitPreference,
  Webapp
} from './types'
import { toForm } from '@/settings/connections'
import {
  addressOf,
  answerOf,
  moveAsked,
  remoteOf,
  saveAsked,
  type AccessReply,
  type Remote,
  type RemoteRequest
} from '@/settings/remoteAccess'

/** Where one of your own boat's values keeps its metadata. */
export const metaUrl = (path: string) =>
  `/signalk/v1/api/vessels/self/${path.split('.').map(encodeURIComponent).join('/')}/meta`

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        // The server is on the boat, so it can be reachable with no internet.
        networkMode: 'always',
        retry: (count, error) =>
          count < 2 && !(error instanceof ServerError && error.status >= 400 && error.status < 500)
      },
      mutations: { networkMode: 'always' }
    }
  })
}

/* Reading */

const readLogin = () => request<LoginStatus>('/skServer/loginStatus')

async function readBackup() {
  try {
    return (await request<{ hasBackup: boolean }>('/skServer/security/hasBackup')).hasBackup
  } catch (error) {
    if (error instanceof ServerError && error.status === 404) return null
    throw error
  }
}

export const queries = {
  login: queryOptions({
    queryKey: ['login'],
    queryFn: async ({ client }): Promise<LoginStatus> => {
      const login = await readLogin()
      const before = client.getQueryData<LoginStatus>(['login'])
      // Showing the sign-in page in place of theirs would throw away what they were changing.
      return login.authenticationRequired &&
        login.status !== 'loggedIn' &&
        before?.status === 'loggedIn' &&
        hasUnsaved()
        ? { ...before, readOnlyAccess: login.readOnlyAccess, hasEnded: true }
        : login
    }
  }),
  plugins: queryOptions({ queryKey: ['plugins'], queryFn: () => request<ServerPlugin[]>('/skServer/plugins') }),
  vessel: queryOptions({ queryKey: ['vessel'], queryFn: () => request<Vessel>('/skServer/vessel') }),
  /** What the boat is called, or nothing. By itself, for a page that needs none of the boat's live data. */
  boatName: queryOptions({
    queryKey: ['boatName'],
    queryFn: () =>
      request<unknown>('/signalk/v1/api/vessels/self/name')
        .then((name) => (typeof name === 'string' ? name : ''))
        .catch((error: unknown) => {
          if (error instanceof ServerError && error.status === 404) return ''
          throw error
        })
  }),
  antennas: queryOptions({
    queryKey: ['antennas'],
    queryFn: () => request<GnssSettings>('/signalk/v2/api/vessels/self/sensors/gnss')
  }),
  /** Every source that reports the boat's position. */
  positionSources: queryOptions({
    queryKey: ['positionSources'],
    queryFn: async () => {
      const position = await request<PathValue>('/signalk/v1/api/vessels/self/navigation/position').catch(
        (): PathValue => ({})
      )
      return [...new Set([...Object.keys(position.values ?? {}), ...(position.$source ? [position.$source] : [])])]
    }
  }),
  /** Whether the server kept the users and devices from before security was turned off. Null from one older than 2.25, which can't turn it off. */
  securityBackup: queryOptions({ queryKey: ['securityBackup'], queryFn: readBackup }),
  users: queryOptions({ queryKey: ['users'], queryFn: () => request<User[]>('/skServer/security/users') }),
  devices: queryOptions({ queryKey: ['devices'], queryFn: () => request<Device[]>('/skServer/security/devices') }),
  /** Kept current by server events once read. */
  accessRequests: queryOptions({
    queryKey: ['accessRequests'],
    queryFn: () => request<AccessRequest[]>('/skServer/security/access/requests')
  }),
  security: queryOptions({
    queryKey: ['security'],
    queryFn: () => request<SecurityConfig>('/skServer/security/config')
  }),
  serverSettings: queryOptions({
    queryKey: ['serverSettings'],
    queryFn: () => request<ServerSettings>('/skServer/settings')
  }),
  version: queryOptions({
    queryKey: ['version'],
    staleTime: Infinity,
    queryFn: async () => (await request<{ server?: { version?: string } }>('/signalk')).server?.version ?? ''
  }),
  debugKeys: queryOptions({ queryKey: ['debugKeys'], queryFn: () => request<string[]>('/skServer/debugKeys') }),
  dataLogs: queryOptions({ queryKey: ['dataLogs'], queryFn: () => request<string[]>('/skServer/logfiles/') }),
  /** Filled by server events, never fetched. */
  debug: queryOptions({
    queryKey: ['debug'],
    queryFn: (): DebugSettings | null => null,
    staleTime: Infinity,
    enabled: false
  }),
  restore: queryOptions({
    queryKey: ['restore'],
    queryFn: (): RestoreStatus | null => null,
    staleTime: Infinity,
    enabled: false
  }),
  /** What Signal K has found on the network. It only comes as events, and the last one comes again on connecting. */
  discovered: queryOptions({
    queryKey: ['discovered'],
    queryFn: (): Connection[] => [],
    staleTime: Infinity,
    enabled: false
  }),
  priorities: queryOptions({ queryKey: ['priorities'], queryFn: () => request<Priorities>('/skServer/priorities') }),
  sourceGroups: queryOptions({
    queryKey: ['sourceGroups'],
    queryFn: () => request<SourceGroup[]>('/skServer/reconciledGroups')
  }),
  sourceAliases: queryOptions({
    queryKey: ['sourceAliases'],
    queryFn: () => request<Record<string, string>>('/skServer/sourceAliases')
  }),
  /** What the server knows about each connection and the devices behind it. */
  sources: queryOptions({ queryKey: ['sources'], queryFn: () => request<SourcesTree>('/signalk/v1/api/sources') }),
  connections: queryOptions({ queryKey: ['connections'], queryFn: () => request<Connection[]>('/skServer/providers') }),
  /** Whether canboat's `analyzer` is on Signal K's computer. The server looks for none of its other programs. */
  hasCanboat: queryOptions({ queryKey: ['hasCanboat'], queryFn: () => request<boolean>('/skServer/hasAnalyzer') }),
  serialPorts: queryOptions({
    queryKey: ['serialPorts'],
    staleTime: 0,
    queryFn: async () => {
      const found = await request<{
        byId?: string[]
        byPath?: string[]
        byOpenPlotter?: string[]
        serialports?: { path: string }[]
      }>('/skServer/serialports')
      return [
        ...new Set([
          ...(found.byOpenPlotter ?? []),
          ...(found.byId ?? []),
          ...(found.byPath ?? []),
          ...(found.serialports ?? []).map((p) => p.path)
        ])
      ]
    }
  }),
  /** Filled by server events, never fetched. */
  statistics: queryOptions({
    queryKey: ['statistics'],
    queryFn: (): Statistics | null => null,
    staleTime: Infinity,
    enabled: false
  }),
  /**
   * A vessel's whole data tree, with descriptions and units, by its context. Live updates come from the connection. Any
   * other vessel the server no longer hears has no data.
   */
  vesselData: (context: string) => ({
    queryKey: ['vesselData', context],
    staleTime: Infinity,
    // The connection tells a tree it has loaded by its identity.
    structuralSharing: false,
    // The server compares the ID as it arrives, so its colons can't be escaped.
    read: () =>
      request<Record<string, unknown>>(
        `/signalk/v1/api/${encodeURI(context.replaceAll('.', '/'))}?displayUnitsOverride=true`
      ).catch((error: unknown): Record<string, unknown> => {
        if (context !== SELF && error instanceof ServerError && error.status === 404) return {}
        throw error
      })
  }),
  /** What Signal K has stored for a value, with the units to show it in. Null for a path without a value. */
  valueMeta: (path: string) =>
    queryOptions({
      queryKey: ['valueMeta', path],
      queryFn: () =>
        request<Meta | null>(`${metaUrl(path)}?displayUnitsOverride=true`).then(
          (stored) => asMeta(stored) ?? null,
          (error: unknown) => {
            // A notification can be about something with no value, such as an anchor alarm.
            if (error instanceof ServerError && error.status === 404) return null
            throw error
          }
        )
    }),
  /** For each unit Signal K stores in, the units it can be shown in, with how to convert both ways. */
  unitDefinitions: queryOptions({
    queryKey: ['unitDefinitions'],
    staleTime: Infinity,
    queryFn: () => request<Record<string, UnitDefinition>>('/signalk/v1/unitpreferences/definitions')
  }),
  /** The units the server's preferences show each category in, such as knots for speed. */
  activeUnits: queryOptions({
    queryKey: ['activeUnits'],
    queryFn: () => request<{ categories?: Record<string, UnitPreference> }>('/signalk/v1/unitpreferences/active')
  }),
  unitCategories: queryOptions({
    queryKey: ['unitCategories'],
    staleTime: Infinity,
    queryFn: () => request<{ categoryToBaseUnit?: Record<string, string> }>('/signalk/v1/unitpreferences/categories')
  }),
  /** Which kind of value a stored unit is taken for where several share it. Servers without it use the first. */
  primaryCategories: queryOptions({
    queryKey: ['primaryCategories'],
    queryFn: () =>
      request<{ effectivePrimary?: Record<string, string> }>('/signalk/v1/unitpreferences/primary-categories')
  }),
  defaultCategory: (path: string) =>
    queryOptions({
      queryKey: ['defaultCategory', path],
      staleTime: Infinity,
      queryFn: () =>
        request<{ category?: string }>(`/signalk/v1/unitpreferences/default-category/${encodeURIComponent(path)}`)
    }),
  /**
   * What this UI keeps on the server: one copy for the person signed in, and one for the whole boat. Empty until
   * something is saved. `who` keeps one person's copy from being shown to, or saved for, the next.
   */
  appData: (scope: AppDataScope, who?: string) =>
    queryOptions({
      queryKey: ['appData', scope, who],
      retry: false,
      queryFn: () => request<Record<string, unknown>>(appData(scope))
    }),
  /** The problems with plugins that admins have dismissed. See dismissals.ts for their names. */
  dismissedPlugins: queryOptions({
    queryKey: ['dismissedPlugins'],
    queryFn: () => request<Record<string, unknown>>(DISMISSED)
  }),
  webapps: queryOptions({ queryKey: ['webapps'], queryFn: () => request<Webapp[]>('/skServer/webapps') }),
  store: queryOptions({
    queryKey: ['store'],
    staleTime: 10 * 60_000,
    queryFn: () => request<Store>('/skServer/appstore/available/')
  }),
  detail: (name: string) =>
    queryOptions({
      queryKey: ['store', 'detail', name],
      staleTime: 10 * 60_000,
      retry: false,
      queryFn: () => request<StoreDetail>(`/skServer/appstore/plugin/${packagePath(name)}`)
    }),
  dataSize: (name: string) =>
    queryOptions({
      queryKey: ['dataSize', name],
      staleTime: 0,
      queryFn: () =>
        request<{ totalBytes: number; hasData: boolean }>(`/skServer/appstore/datasize/${packagePath(name)}`)
    }),
  /** What npm printed the last time this was installed or removed. The server forgets it when it restarts. */
  installLog: (name: string) =>
    queryOptions({
      queryKey: ['installLog', name],
      staleTime: 0,
      retry: false,
      queryFn: () => request<{ log: string; code?: number }>(`/skServer/appstore/installLog/${packagePath(name)}`)
    }),
  /** Straight from npm, because the server doesn't list them. */
  versions: (name: string) =>
    queryOptions({
      queryKey: ['versions', name],
      staleTime: 10 * 60_000,
      retry: false,
      queryFn: async () => {
        const response = await fetch(`https://registry.npmjs.org/${name.replace('/', '%2f')}`, {
          // The short form leaves out each version's readme and files.
          headers: { Accept: 'application/vnd.npm.install-v1+json' },
          // A boat with no way out can leave the request hanging for minutes.
          signal: AbortSignal.timeout(15_000)
        })
        if (response.status === 404) return listVersions({})
        if (!response.ok) throw new Error(`npm answered ${response.status}`)
        return listVersions((await response.json()) as Packument)
      }
    }),
  /** Filled by server events, never fetched. */
  statuses: queryOptions({ queryKey: ['statuses'], queryFn: (): Status[] => [], staleTime: Infinity, enabled: false }),
  /** Filled by server events, never fetched. */
  history: queryOptions({
    queryKey: ['history'],
    queryFn: (): HistoryProviders => ({ ids: [], configuredAvailable: true }),
    staleTime: Infinity,
    enabled: false
  })
}

export type AppDataScope = 'user' | 'global'
// The server only has this with security on. People who can write save their own, and admins save the boat's.
const appData = (scope: AppDataScope) => `/signalk/v1/applicationData/${scope}/signalk-ui/1.0.0`

/** Replaces one part, such as `home/pages`, and leaves the others as they are. */
export const saveAppData = (scope: AppDataScope, part: string, value: unknown) =>
  request(`${appData(scope)}/${part}`, { method: 'POST', body: value })

/**
 * A file of its own, with nothing but dismissals at the top, so saving one needs nothing else to be there first. Servers
 * have it under this name, so it stays.
 */
const DISMISSED = '/signalk/v1/applicationData/global/signalk-ui-failing-addons/1.0.0'

/**
 * Sent as a patch, which changes these entries and leaves what another admin saves at the same moment. A path in the
 * address would be split at the dots that a package's name can have.
 */
export const saveDismissals = (names: readonly string[], isDismissed: boolean) =>
  request(DISMISSED, {
    method: 'POST',
    body: names.flatMap((name) => {
      const path = `/${name.replaceAll('~', '~0').replaceAll('/', '~1')}`
      const add = { op: 'add', path, value: { at: new Date().toISOString() } }
      // Removing one that another admin's screen has just removed fails the whole patch, so it is put there first.
      return isDismissed ? [add] : [add, { op: 'remove', path }]
    })
  })

export const useLogin = () => useQuery(queries.login)

/** With security off, everyone is an admin. */
export function useIsAdmin() {
  const { data: login } = useLogin()
  return !!login && (!login.authenticationRequired || login.userLevel === 'admin')
}

/** Whether the server lets this person change anything on the boat, such as answering a notification. */
export function useCanWrite() {
  const { data: login } = useLogin()
  return !!login && (!login.authenticationRequired || login.userLevel === 'admin' || login.userLevel === 'readwrite')
}

/**
 * A query the server answers for admins alone, such as plugins, connections and the names given to sources. Anyone
 * else gets no data and makes no request, so pages they can open fall back to what the boat's data says.
 */
export function useAdminQuery<T, K extends QueryKey>(options: UseQueryOptions<T, Error, T, K>) {
  const isAdmin = useIsAdmin()
  const query = useQuery({ ...options, enabled: isAdmin })
  // What an admin loaded stays cached under the same key, and isn't for whoever uses this browser next.
  return { data: isAdmin ? query.data : undefined, isPending: isAdmin && query.isPending }
}

/* Changing */

interface SecretChange<Input, Output> {
  mutationFn: (input: Input) => Promise<Output>
  onSuccess?: () => unknown
  onSettled?: () => unknown
}

/**
 * For a change that is given a password, a token or a code. What a change is given is kept for as long as its page is open
 * and for minutes after, so this one lets go of it as it is sent. It can't be tried again by itself, with nothing left
 * to send. What it answers is kept, so that can't hold a secret either.
 */
function useSecretMutation<Input, Output>({ mutationFn, ...rest }: SecretChange<Input, Output>) {
  type Given = { input?: Input }
  const { variables: _, ...mutation } = useMutation({
    mutationFn: (given: Given) => {
      const input = given.input!
      delete given.input
      return mutationFn(input)
    },
    ...rest
  })
  const { mutate, mutateAsync } = mutation
  type Options = MutateOptions<Output, Error, Given>
  return {
    ...mutation,
    mutate: useCallback((input: Input, options?: Options) => mutate({ input }, options), [mutate]),
    mutateAsync: useCallback((input: Input, options?: Options) => mutateAsync({ input }, options), [mutateAsync])
  }
}

/** The answer holds the session's token, which a change would keep. The cookie that comes with it is all that's needed. */
async function signIn(body: { username: string; password: string; rememberMe: boolean }) {
  await request('/signalk/v1/auth/login', { method: 'POST', body })
}

export function useSignIn() {
  const client = useQueryClient()
  return useSecretMutation({
    mutationFn: signIn,
    onSuccess: () => client.invalidateQueries()
  })
}

type Answer = 'pending' | 'approved' | 'denied' | 'expired'

/** How a request for an account stands, asked every few seconds, since the server tells nobody who isn't signed in. */
export const accountRequest = (id: string) =>
  queryOptions({
    queryKey: ['accountRequest', id],
    queryFn: async (): Promise<Answer> => {
      try {
        const { state, accessRequest } = await request<{ state: string; accessRequest?: { permission?: string } }>(
          `/signalk/v1/requests/${encodeURIComponent(id)}`
        )
        if (state !== 'COMPLETED') return 'pending'
        if (accessRequest?.permission === 'APPROVED') return 'approved'
        return accessRequest?.permission === 'DENIED' ? 'denied' : 'expired'
      } catch (error) {
        // It forgets a request after an hour or more, and when it restarts. See docs/server-issues.md for why the text counts.
        if (error instanceof ServerError && (error.status === 404 || error.message.endsWith('not found')))
          return 'expired'
        throw error
      }
    },
    retry: false,
    refetchInterval: ({ state }) => (!state.data || state.data === 'pending' ? 3000 : false)
  })

/** Asks the admins for an account. Whoever answers picks its permission. */
export function useRequestAccount() {
  const client = useQueryClient()
  return useSecretMutation({
    /** `before` is an earlier request for the same username. */
    mutationFn: async ({ before, ...body }: { userId: string; password: string; before?: string }) => {
      // A second one would wait forever, since the server answers the first.
      if (before) {
        const answer = await client.fetchQuery({ ...accountRequest(before), staleTime: 0 })
        if (answer === 'pending') throw new Error('You already asked for that username with another password.')
      }
      const { requestId } = await request<{ requestId?: string }>('/signalk/v1/access/requests', {
        method: 'POST',
        body
      })
      if (!requestId) throw new Error('Couldn’t send the request.')
      return requestId
    }
  })
}

/* Another Signal K server. This one passes each request on, and answers with an error in place of a status. */

/** How a request for access stands, asked every few seconds, since only the other server knows. */
export const remoteAnswer = (remote: Remote, asked: RemoteRequest) =>
  queryOptions({
    queryKey: ['remoteAnswer', asked.id],
    queryFn: async () =>
      answerOf(
        await request<AccessReply>('/skServer/checkAccessRequest', {
          method: 'POST',
          body: { ...remote, requestId: asked.id }
        }).catch(() => ({ state: 'ERROR' })),
        asked
      ),
    // An answer holds a token, which isn't to be kept around.
    gcTime: 0,
    retry: false,
    // An approved one too, until its token is saved.
    refetchInterval: 5000
  })

interface RemoteLogin {
  success: boolean
  /** Whether the server was there, though it refused the token. */
  connected?: boolean
  userLevel?: string
}

/** What a token lets someone do on another server. */
export const remoteLogin = (remote?: Remote, token?: string) =>
  queryOptions({
    queryKey: ['remoteLogin', remote, token],
    queryFn: () =>
      request<RemoteLogin>('/skServer/testSignalKConnection', { method: 'POST', body: { ...remote, token } }),
    gcTime: 0,
    retry: false
  })

/** Asks an admin of another server to let this one in. */
export function useRequestRemoteAccess() {
  return useMutation({
    mutationFn: async ({ remote, name }: { remote: Remote; name: string }): Promise<RemoteRequest> => {
      const { state, requestId, error } = await request<AccessReply>('/skServer/requestAccess', {
        method: 'POST',
        // It refuses a second request from the same ID, even once the first is forgotten here, and its admin UI can't answer one with other characters.
        body: {
          ...remote,
          clientId: `${name.replace(/[^\w.-]/g, '-')}-${Date.now()}`,
          description: `Signal K Server connection: ${name}`
        }
      })
      if (state !== 'PENDING' || !requestId) throw new Error(error)
      const asked = { id: requestId, at: Date.now() }
      // Here, so that it isn't lost when someone leaves the page first.
      saveAsked(name, remote, asked)
      return asked
    }
  })
}

export function useSignOut() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: () => request('/signalk/v1/auth/logout', { method: 'PUT' }),
    onSuccess: async () => {
      // Messages can name people and devices, and the next person to sign in isn't the one they were for.
      toast.dismiss()
      await forgetPerson(client)
    }
  })
}

/** Shows what someone without an account sees, whatever the person before them had left unsaved. */
export async function forgetPerson(client: QueryClient) {
  const { queryKey } = queries.login
  await client.cancelQueries({ queryKey })
  const login = await readLogin().catch(() => undefined)
  client.setQueryData(
    queryKey,
    // Without an answer, what the server allows a stranger is as it was.
    (before) =>
      login ??
      (before && {
        ...before,
        status: 'notLoggedIn' as const,
        username: undefined,
        userLevel: undefined,
        hasEnded: undefined
      })
  )
  client.removeQueries({ predicate: (q) => q.queryKey[0] !== 'login' })
}

/** Saves the whole options file, and the server restarts the plugin with it. Start from the plugin's own `data` so nothing is lost. */
export function useSavePlugin(id: string) {
  const client = useQueryClient()
  return useMutation({
    mutationKey: ['savePlugin', id],
    mutationFn: (options: PluginOptions) => savePluginOptions(id, options),
    onSuccess: (_result, options) => {
      client.setQueryData(queries.plugins.queryKey, (plugins) =>
        plugins?.map((p) => (p.id === id ? { ...p, data: options } : p))
      )
      // Turning a plugin on or off changes which webapps the server lists.
      void client.invalidateQueries({ queryKey: queries.webapps.queryKey })
    }
  })
}

/** Saves every field at once: the server clears any it isn't sent. */
export function useSaveVessel() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (vessel: Vessel) =>
      request('/skServer/vessel', { method: 'PUT', body: vessel, isAnswer: says('Vessel changed') }),
    onSuccess: async () => {
      // An answer still on its way has the name from before.
      await client.cancelQueries({ queryKey: queries.boatName.queryKey })
      void client.invalidateQueries({ queryKey: queries.boatName.queryKey })
      return client.invalidateQueries({ queryKey: queries.vessel.queryKey })
    }
  })
}

export function useSaveAntennas() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ correction, sensors }: GnssSettings) =>
      request<{ restartRequired?: boolean }>('/signalk/v2/api/vessels/self/sensors/gnss', {
        method: 'PUT',
        body: { correction, sensors },
        isAnswer: isOk
      }),
    onSuccess: () => client.invalidateQueries({ queryKey: queries.antennas.queryKey })
  })
}

const user = (id: string) => `/skServer/security/users/${encodeURIComponent(id)}`
const device = (id: string) => `/skServer/security/devices/${encodeURIComponent(id)}`

/**
 * Throws when security was turned off and Signal K has yet to restart, which a page that was already open may not know.
 * A change to security would then stop Signal K from answering anyone. See docs/server-issues.md.
 */
async function checkStillOn(client: QueryClient) {
  // Not the query, which could give an answer to something asked before.
  const users = await request<User[]>('/skServer/security/users')
  if (users.length || !(await readBackup())) return
  client.setQueryData(queries.users.queryKey, users)
  client.setQueryData(queries.securityBackup.queryKey, true)
  throw new Error('Signal K has to restart first.')
}

/** Every change to security comes back as plain text, and the lists are read again. */
function useSecurityChange<T>(key: readonly unknown[], change: (input: T) => Promise<unknown>) {
  const client = useQueryClient()
  return useSecretMutation({
    mutationFn: async (input: T) => {
      await checkStillOn(client)
      return change(input)
    },
    onSuccess: () => client.invalidateQueries({ queryKey: key })
  })
}

export const useAddUser = () =>
  useSecurityChange(
    queries.users.queryKey,
    ({ userId, ...body }: { userId: string; type: Permission; password: string }) =>
      request(user(userId), { method: 'POST', body, isAnswer: says('User added') })
  )

/** A blank password leaves it as it is. */
export const useUpdateUser = () =>
  useSecurityChange(
    queries.users.queryKey,
    ({ userId, ...body }: { userId: string; type: Permission; password?: string }) =>
      request(user(userId), { method: 'PUT', body, isAnswer: says('User updated') })
  )

export const useDeleteUser = () =>
  useSecurityChange(queries.users.queryKey, (userId: string) =>
    request(user(userId), { method: 'DELETE', isAnswer: says('User deleted') })
  )

export const useUpdateDevice = () =>
  useSecurityChange(
    queries.devices.queryKey,
    ({ clientId, ...body }: { clientId: string; permissions: Permission; description?: string }) =>
      request(device(clientId), { method: 'PUT', body, isAnswer: says('Device updated') })
  )

export const useDeleteDevice = () =>
  useSecurityChange(queries.devices.queryKey, (clientId: string) =>
    request(device(clientId), { method: 'DELETE', isAnswer: says('Device deleted') })
  )

/** What tells one request from another. The whole of it can carry a password, and what a change is given is kept for a while. */
type Asked = Pick<AccessRequest, 'requestId' | 'accessIdentifier'>

/** Those waiting under a name now, read from the server because it says nothing when one ends by itself. */
async function waitingAs(name: string) {
  const all = await request<unknown>('/skServer/security/access/requests')
  if (!Array.isArray(all)) throw new Error(NOT_AN_ANSWER)
  return (all as AccessRequest[]).filter((r) => r.accessIdentifier === name)
}

/**
 * Refuses to approve a request that the server might take for another. It goes by the name alone and answers the first
 * one with it, so a stranger's device asking under someone's name would get what they were given.
 */
async function checkStillAlone({ requestId, accessIdentifier }: Asked) {
  const [first, ...others] = await waitingAs(accessIdentifier)
  if (others.length) throw new Error('Another request uses the same name. Deny both, and they can ask again.')
  if (first?.requestId !== requestId) throw new Error('It has ended, or was answered somewhere else.')
}

export function useAnswerRequest() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async ({
      asked: { requestId, accessIdentifier },
      approve,
      ...body
    }: {
      asked: Asked
      approve: boolean
      permissions: Permission
      expiration: string
    }) => {
      await checkStillOn(client)
      const answer = (status: string) =>
        request(`/skServer/security/access/requests/${encodeURIComponent(accessIdentifier)}/${status}`, {
          method: 'PUT',
          body,
          isAnswer: says('Request updated')
        })
      if (approve) {
        await checkStillAlone({ requestId, accessIdentifier })
        return answer('approved')
      }
      // A denial goes to the first with the name too. All of them are denied, or the one meant could be the one left.
      // When the list can't be read, that is as many as the page shows. One that arrives meanwhile is answered last, so
      // it stays.
      const isSame = (r: AccessRequest) => r.accessIdentifier === accessIdentifier
      const same = await waitingAs(accessIdentifier).then(
        (waiting) => waiting.length,
        () => client.getQueryData(queries.accessRequests.queryKey)?.filter(isSame).length ?? 1
      )
      await answer('denied')
      try {
        for (let left = same - 1; left > 0; left--) await answer('denied')
      } catch (problem) {
        // Someone else can answer one in the meantime. Signal K answers with a 500 when none is left.
        if (!(problem instanceof ServerError && problem.status === 500)) throw problem
      }
    },
    // One that was refused may be gone from the server's list, and nothing else says so. Not waited for, so the reason
    // shows at once.
    onError: () => void client.invalidateQueries({ queryKey: queries.accessRequests.queryKey }),
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: queries.accessRequests.queryKey }),
        client.invalidateQueries({ queryKey: queries.devices.queryKey }),
        client.invalidateQueries({ queryKey: queries.users.queryKey })
      ])
  })
}

/** The server replaces the whole file with what it is sent, so start from all of what it gave. */
export const useSaveSecurity = () =>
  useSecurityChange(queries.security.queryKey, (config: SecurityConfig) =>
    request('/skServer/security/config', { method: 'PUT', body: config, isAnswer: says('security config saved') })
  )

type FirstAdmin = { userId: string; password: string; allow_readonly?: boolean; setupCode?: string }
/** Brings back everyone there was before security was turned off, for one of the admins among them. */
type EarlierAdmin = { restore: true; username: string; password: string }

/** Only offered while there are no users. It takes effect when Signal K next starts. */
export function useEnableSecurity() {
  const client = useQueryClient()
  return useSecretMutation({
    mutationFn: (body: FirstAdmin | EarlierAdmin) =>
      request('/skServer/enableSecurity', {
        method: 'POST',
        body,
        isAnswer: says('restore' in body ? 'Security restored, please restart the server' : 'Security enabled')
      }),
    // Also after an error, which can be about a setup code it didn't ask for before.
    onSettled: () => client.invalidateQueries({ queryKey: queries.login.queryKey })
  })
}

/** Makes the first admin on a server that already has security on, which takes effect right away, and signs them in. */
export function useCreateFirstAdmin() {
  const client = useQueryClient()
  return useSecretMutation({
    mutationFn: async ({ userId, password, setupCode }: FirstAdmin) => {
      // With security disabled since the page opened, the same request would enable it for everyone.
      if (!(await readLogin()).authenticationRequired) throw new Error('Security is disabled')
      await request('/skServer/enableSecurity', {
        method: 'POST',
        body: { userId, password, setupCode },
        isAnswer: says('Security enabled')
      })
      return signIn({ username: userId, password, rememberMe: true })
    },
    // Also after an error. The account may be there by now, and then they can sign in themselves.
    onSettled: () => client.invalidateQueries()
  })
}

/** For an admin with a password. It takes effect when Signal K restarts, and until then nobody can turn it back on. */
export function useDisableSecurity() {
  const client = useQueryClient()
  return useSecretMutation({
    mutationFn: async (body: { username: string; password: string }) => {
      await checkStillOn(client)
      return request('/skServer/disableSecurity', {
        method: 'POST',
        body,
        isAnswer: says('Security disabled, please restart the server')
      })
    },
    onSuccess: () => {
      // What it has done by now, so that no page offers a change while the lists are read again.
      client.setQueryData(queries.users.queryKey, [])
      client.setQueryData(queries.securityBackup.queryKey, true)
      return Promise.all(
        [queries.users, queries.devices, queries.security, queries.securityBackup].map(({ queryKey }) =>
          client.invalidateQueries({ queryKey })
        )
      )
    }
  })
}

/**
 * Whether security was turned off and Signal K has yet to restart. The server says so only by having put its users away,
 * and saving a security setting then would stop it from answering anyone. Undefined until it's known.
 */
export function useIsTurningOff() {
  const { data: login } = useLogin()
  const isAdmin = useIsAdmin()
  const canAsk = isAdmin && !!login?.authenticationRequired
  const users = useQuery({ ...queries.users, enabled: canAsk })
  const isEmpty = users.data?.length === 0
  const backup = useQuery({ ...queries.securityBackup, enabled: isEmpty })
  if (!canAsk) return false
  if (users.isPending || (isEmpty && backup.isPending)) return undefined
  return isEmpty && !!backup.data
}

/** Takes effect when Signal K restarts. */
export function useSaveServerSettings() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (settings: Partial<ServerSettings>) =>
      request('/skServer/settings', { method: 'PUT', body: settings, isAnswer: says('Settings changed') }),
    onSuccess: () => {
      // The folder they're in may have changed.
      void client.invalidateQueries({ queryKey: queries.dataLogs.queryKey })
      return client.invalidateQueries({ queryKey: queries.serverSettings.queryKey })
    }
  })
}

/** Whether only apps can set the course. Takes effect right away, and turning it on clears an instrument's course. */
export function useSaveCourseSource() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (apiOnly: boolean) =>
      request('/signalk/v2/api/vessels/self/navigation/course/_config/apiOnly', {
        method: apiOnly ? 'POST' : 'DELETE'
      }),
    onSuccess: () => client.invalidateQueries({ queryKey: queries.serverSettings.queryKey })
  })
}

/** Names people gave sources. The server keeps them all in one setting, so saving one sends the rest along. */
export function useRenameSource() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async ({ ref, name }: { ref: string; name: string }) => {
      const aliases = { ...(await client.fetchQuery({ ...queries.sourceAliases, staleTime: 0 })) }
      if (name.trim()) aliases[ref] = name.trim()
      else delete aliases[ref]
      await request('/skServer/sourceAliases', { method: 'PUT', body: aliases, isAnswer: isOk })
      return aliases
    },
    onSuccess: (aliases) => client.setQueryData(queries.sourceAliases.queryKey, aliases)
  })
}

const putConnection = (id: string, body: Connection) =>
  request(`/skServer/providers/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body,
    isAnswer: says('Connection updated')
  })

/** The server restarts just that connection. A new one is added; one with `originalId` replaces it. */
export function useSaveConnection() {
  const client = useQueryClient()
  return useSecretMutation({
    mutationFn: async (c: Connection) => {
      const { id, originalId } = c
      if (!originalId)
        return request('/skServer/providers', { method: 'POST', body: c, isAnswer: says('Connection added') })
      const before = client.getQueryData(queries.connections.queryKey)?.find((each) => each.id === originalId)
      await putConnection(originalId, c)
      // Here, so that it isn't lost when someone leaves the page first.
      if (before && id !== originalId) moveAsked(originalId, id, remoteOf(toForm(before)))
    },
    onSuccess: () => client.invalidateQueries({ queryKey: queries.connections.queryKey })
  })
}

/**
 * Enables or disables a connection as it is when asked. Signal K takes the whole connection with it, and the list on
 * screen can be older than a change made on another screen, which sending the list's copy would undo. A change that
 * lands between this read and the save is still lost: Signal K doesn't check what a save was based on
 * (docs/server-issues.md).
 */
export function useEnableConnection() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, enabled }: { id: string; enabled: boolean }) => {
      // Asked for here, and not through the list's query, which would hand over a read that was already on its way.
      const now = (await request<Connection[]>('/skServer/providers')).find((c) => c.id === id)
      // One that was given a pipeline of its own since has nothing here to send back.
      if (!now || now.editable === false) throw new Error('The connection has changed.')
      await putConnection(id, { ...now, enabled, originalId: id })
    },
    onSettled: () => client.invalidateQueries({ queryKey: queries.connections.queryKey })
  })
}

/** Adds the token another server gave to what the connection is by now, since that can be long after it was asked for. */
export function useSaveToken() {
  const client = useQueryClient()
  return useSecretMutation({
    mutationFn: async ({ id, remote, token }: { id: string; remote: Remote; token: string }) => {
      // A read that was already on its way could be older than the approval, so it is dropped and asked again. The
      // list is read through its query, since the page shows what this finds.
      await client.cancelQueries({ queryKey: queries.connections.queryKey })
      const now = (await client.fetchQuery({ ...queries.connections, staleTime: 0 })).find((c) => c.id === id)
      const there = now && remoteOf(toForm(now))
      if (!there || addressOf(there) !== addressOf(remote)) throw new Error('The connection has changed.')
      await putConnection(id, { ...now, options: { ...now.options, token }, originalId: id })
    },
    onSuccess: () => client.invalidateQueries({ queryKey: queries.connections.queryKey })
  })
}

/** Everything found comes as an event, so this only starts it. The server drops what it found before. */
export function useDiscover() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: () => {
      client.setQueryData(queries.discovered.queryKey, [])
      return request('/skServer/runDiscovery', { method: 'PUT', isAnswer: says('Discovery started') })
    }
  })
}

export function useDeleteConnection() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: string) =>
      request(`/skServer/providers/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        isAnswer: says('Connection deleted')
      }),
    onSuccess: () => client.invalidateQueries({ queryKey: queries.connections.queryKey })
  })
}

/** Takes effect right away. */
export function useSavePriorities() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (priorities: Priorities) =>
      request('/skServer/priorities', { method: 'PUT', body: priorities, isAnswer: isOk }),
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: queries.priorities.queryKey }),
        client.invalidateQueries({ queryKey: queries.sourceGroups.queryKey })
      ])
  })
}

/** Replaces the whole list. The server answers with an event, which updates `queries.debug`. */
export const useSetDebug = () =>
  useMutation({
    mutationFn: (keys: string[]) =>
      request('/skServer/debug', { method: 'POST', body: { value: keys.join(',') }, isAnswer: isNothing })
  })

export const useRememberDebug = () =>
  useMutation({
    mutationFn: (value: boolean) =>
      request('/skServer/rememberDebug', { method: 'POST', body: { value }, isAnswer: isNothing })
  })

export const useClearLog = () =>
  useMutation({ mutationFn: () => request('/skServer/log', { method: 'DELETE', isAnswer: isNothing }) })

/** Unpacks a backup on the server and lists what's in it. The server remembers it for 15 minutes. */
export const useCheckBackup = () =>
  useMutation({
    mutationFn: async (file: File) => {
      const form = new FormData()
      form.append('file', file)
      const response = await fetch('/skServer/validateBackup', {
        method: 'POST',
        body: form,
        credentials: 'same-origin'
      })
      const text = await response.text()
      if (!response.ok) throw new ServerError(response.status, plainly(text || response.statusText))
      // Sent as plain text, but it's JSON.
      let names: unknown
      try {
        names = JSON.parse(text)
      } catch {
        // Something other than Signal K answered.
      }
      if (!Array.isArray(names) || !names.every((name): name is string => typeof name === 'string'))
        throw new ServerError(response.status, NOT_AN_ANSWER)
      return names
    }
  })

/** Whether the server is copying a backup or installing its plugins. */
export const isRestoring = (status?: RestoreStatus | null) =>
  !!status && status.state !== 'Complete' && status.state !== 'error'

/** Copies what was chosen from the checked backup. Progress arrives in `queries.restore`. */
export function useRestore() {
  const client = useQueryClient()
  return useMutation({
    // The server keeps the last restore's status, and sends it to each page that connects.
    onMutate: () => client.setQueryData(queries.restore.queryKey, null),
    mutationFn: (names: string[]) =>
      request('/skServer/restore', {
        method: 'POST',
        body: Object.fromEntries(names.map((n) => [n, true])),
        isAnswer: isNothing
      })
  })
}

/** Every request that has npm install, update or uninstall something, which a restart would cut off. */
export const USES_NPM = ['usesNpm']

export function useUpdateServer() {
  const client = useQueryClient()
  return useMutation({
    mutationKey: [...USES_NPM, 'server'],
    mutationFn: (version: string) =>
      request(`/skServer/appstore/install/signalk-server/${encodeURIComponent(version)}`, { method: 'POST' }),
    onSuccess: () => refreshStore(client)
  })
}

const refreshStore = (client: QueryClient) =>
  client.invalidateQueries({ queryKey: queries.store.queryKey, exact: true })

/** Installs a version, and whatever it requires. The same call updates. */
export function useInstall() {
  const client = useQueryClient()
  return useMutation({
    mutationKey: [...USES_NPM, 'install'],
    mutationFn: (body: { name: string; version: string }) =>
      request('/skServer/appstore/install-with-deps', { method: 'POST', body }),
    onSuccess: () => refreshStore(client)
  })
}

export function useUninstall() {
  const client = useQueryClient()
  return useMutation({
    mutationKey: [...USES_NPM, 'uninstall'],
    mutationFn: ({ name, deleteData }: { name: string; deleteData: boolean }) =>
      request(`/skServer/appstore/remove/${packagePath(name)}`, { method: 'POST', body: { deleteData } }),
    onSuccess: () => refreshStore(client)
  })
}

export function useCheckForUpdates() {
  const client = useQueryClient()
  return useMutation({
    // Signal K agrees to look again before it has. What it then says of the store tells whether it could reach it. The
    // store is asked here, apart from what the pages have asked, so that another check can't end this one's request.
    mutationFn: async () => {
      await request('/skServer/appstore/refresh', { method: 'POST' })
      const store = await request<Store>('/skServer/appstore/available/')
      // A page's own request that is still on its way may have been asked before the refresh, and would put its answer back.
      await client.cancelQueries({ queryKey: queries.store.queryKey, exact: true })
      client.setQueryData(queries.store.queryKey, store)
      if (store.storeAvailable === false) throw new StoreUnreachable()
    },
    // What was known of each plugin is as old as the list was.
    onSuccess: () =>
      client.invalidateQueries({ queryKey: queries.store.queryKey, predicate: (query) => query.queryKey.length > 1 })
  })
}

/** Signal K answered, but couldn't reach the plugin store, which needs the internet. */
export class StoreUnreachable extends Error {}

/** The server answers with an event, which is what updates the page. */
export const useChooseHistoryProvider = () =>
  useMutation({
    mutationFn: (id: string) =>
      request(`/signalk/v2/api/history/_providers/_default/${encodeURIComponent(id)}`, { method: 'POST' })
  })

export const restartServer = () =>
  request('/skServer/restart', {
    method: 'PUT',
    signal: AbortSignal.timeout(10_000),
    isAnswer: says('Restarting...')
  })
