import { QueryClient, queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { packagePath, request, ServerError } from './http'
import type { Vessel, LoginStatus, Plugin, PluginOptions, Status, Store, StoreDetail, Webapp } from './types'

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

export const queries = {
  login: queryOptions({ queryKey: ['login'], queryFn: () => request<LoginStatus>('/skServer/loginStatus') }),
  plugins: queryOptions({ queryKey: ['plugins'], queryFn: () => request<Plugin[]>('/skServer/plugins') }),
  vessel: queryOptions({ queryKey: ['vessel'], queryFn: () => request<Vessel>('/skServer/vessel') }),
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
  installLog: (name: string) =>
    queryOptions({
      queryKey: ['installLog', name],
      staleTime: 0,
      queryFn: () => request<{ log: string }>(`/skServer/appstore/installLog/${packagePath(name)}`)
    }),
  /** Filled by server events, never fetched. */
  statuses: queryOptions({ queryKey: ['statuses'], queryFn: (): Status[] => [], staleTime: Infinity, enabled: false })
}

export const useLogin = () => useQuery(queries.login)

/* Changing */

export function useSignIn() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: { username: string; password: string; rememberMe: boolean }) =>
      request('/signalk/v1/auth/login', { method: 'POST', body }),
    onSuccess: () => client.invalidateQueries()
  })
}

export function useSignOut() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: () => request('/signalk/v1/auth/logout', { method: 'PUT' }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: queries.login.queryKey })
      client.removeQueries({ predicate: (q) => q.queryKey[0] !== 'login' })
    }
  })
}

/** Saves the whole options file, and the server restarts the plugin with it. Start from the plugin's own `data` so nothing is lost. */
export function useSavePlugin(id: string) {
  const client = useQueryClient()
  return useMutation({
    mutationKey: ['savePlugin', id],
    mutationFn: (options: PluginOptions) =>
      request(`/skServer/plugins/${encodeURIComponent(id)}/config`, { method: 'POST', body: options }),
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
    mutationFn: (vessel: Vessel) => request('/skServer/vessel', { method: 'PUT', body: vessel }),
    onSuccess: () => client.invalidateQueries({ queryKey: queries.vessel.queryKey })
  })
}

const refreshStore = (client: QueryClient) =>
  client.invalidateQueries({ queryKey: queries.store.queryKey, exact: true })

/** Installs a version, and whatever it requires. The same call updates. */
export function useInstall() {
  const client = useQueryClient()
  return useMutation({
    mutationKey: ['install'],
    mutationFn: (body: { name: string; version: string }) =>
      request('/skServer/appstore/install-with-deps', { method: 'POST', body }),
    onSuccess: () => refreshStore(client)
  })
}

export function useUninstall() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ name, deleteData }: { name: string; deleteData: boolean }) =>
      request(`/skServer/appstore/remove/${packagePath(name)}`, { method: 'POST', body: { deleteData } }),
    onSuccess: () => refreshStore(client)
  })
}

export function useCheckForUpdates() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: () => request('/skServer/appstore/refresh', { method: 'POST' }),
    onSuccess: () => client.invalidateQueries({ queryKey: queries.store.queryKey })
  })
}

export const restartServer = () => request('/skServer/restart', { method: 'PUT' })
