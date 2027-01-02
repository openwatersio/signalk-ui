import type { ServerPlugin, Store, StoreEntry } from '@/server/types'

export const entry = (name: string, more: Partial<StoreEntry> = {}): StoreEntry => ({ name, version: '1.0.0', ...more })
export const store = (more: Partial<Store> = {}): Store => ({
  available: [],
  installed: [],
  updates: [],
  installing: [],
  ...more
})
export const plugin = (packageName: string, more: Partial<ServerPlugin> = {}): ServerPlugin => ({
  id: packageName,
  packageName,
  name: packageName,
  version: '1.0.0',
  data: { enabled: true },
  ...more
})
