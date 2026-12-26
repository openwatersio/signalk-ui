import { addressOf, listNames } from '@/plugins/PluginList'
import { nameOf } from '@/plugins/dismissals'
import type { historyOf } from '@/plugins/history'
import { SERVER_PACKAGE, hasUpdate, type Plugin, type Problem } from '@/plugins/model'
import { VERSION_ADDRESS } from '@/settings/pages'

/* What Signal K itself needs an admin for, in words. The phone apps say the same, from the same cases. */

export type Kind = 'installs' | 'failing' | 'updates' | 'history'

export interface Notice {
  id: string
  kind: Kind
  title: string
  line?: string
  /** The page where it is dealt with. */
  to: string
}

export const UPDATES = '/plugins/updates'

const pageOf = (e: Plugin) => (e.id === SERVER_PACKAGE ? VERSION_ADDRESS : addressOf(e))

function wordsFor({ id, name, change, installed }: Plugin, problem: Problem) {
  if (id === SERVER_PACKAGE) return { title: 'Couldn’t update Signal K', line: 'The server log says why' }
  if (problem === 'change') return { title: `Couldn’t ${change!.kind} ${name}`, line: 'Its page says what went wrong' }
  if (problem === 'cantRun') return { title: `${name} can’t run`, line: 'WebAssembly is disabled' }
  const status = installed?.status
  // Between two tries it says something else.
  return { title: `${name} has a problem`, line: status?.type === 'error' ? status.message : status?.lastError }
}

export const failureNotice = (plugin: Plugin, problem: Problem): Notice => ({
  id: nameOf(problem, plugin.id),
  kind: problem === 'change' ? 'installs' : 'failing',
  ...wordsFor(plugin, problem),
  to: pageOf(plugin)
})

export const serverUpdateNotice = (version: string): Notice => ({
  id: 'server',
  kind: 'updates',
  title: 'Signal K has an update',
  line: `Version ${version}`,
  to: VERSION_ADDRESS
})

/** One for all of them, or nothing when everything is up to date. */
export function updatesNotice(plugins: readonly Plugin[]): Notice | undefined {
  const available = plugins.filter((e) => e.installed && hasUpdate(e))
  const count = available.length
  if (!count) return undefined
  return {
    id: 'updates',
    kind: 'updates',
    title: count === 1 ? '1 plugin has an update' : `${count} plugins have updates`,
    line: listNames(available),
    to: UPDATES
  }
}

/** One that was uninstalled isn't coming back, so there is nothing to wait for. */
export const historyNotice = ({
  missing,
  inUse
}: Pick<ReturnType<typeof historyOf>, 'missing' | 'inUse'>): Notice | undefined =>
  missing?.isInstalled
    ? {
        id: 'history',
        kind: 'history',
        title: `${missing.name} isn’t keeping history`,
        line: inUse ? `${inUse.name} is answering for now` : 'Nothing else can answer',
        to: '/settings/history'
      }
    : undefined
