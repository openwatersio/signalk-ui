import type { RJSFSchema } from '@rjsf/utils'
import type { Priorities, ServerSettings, SourceGroup } from '@/server/types'

/* Data timeouts */

export const timeoutsSchema: RJSFSchema = {
  type: 'object',
  properties: {
    enforceDataTimeouts: {
      type: 'boolean',
      title: 'Clear values that stop arriving',
      description: 'So a lost instrument shows as missing, rather than its last reading.'
    },
    useDefaultTimeouts: {
      type: 'boolean',
      title: 'Time out everything',
      description: 'Including values that don’t have a timeout of their own.',
      default: true
    },
    defaultTimeout: {
      type: 'number',
      title: 'Timeout (seconds)',
      description: 'For values without one of their own.',
      minimum: 0,
      maximum: 86400,
      default: 60
    }
  }
}

export const timeoutsToForm = ({ staleness = {} }: ServerSettings) => staleness

/** Saving server settings needs `options`; an empty one changes none of them. */
export const timeoutsToServer = (form: Record<string, unknown>): Partial<ServerSettings> => ({
  options: {},
  staleness: form as ServerSettings['staleness']
})

/* Source priority */

/** The last part of a path, as words: navigation.speedOverGround is "Speed over ground". */
export function pathName(path: string) {
  const last = path.split('.').at(-1) ?? path
  const words = last.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

export function groupTitle(paths: string[], shown = 2) {
  const names = [...new Set(paths.map(pathName))]
  if (names.length <= shown + 1) return new Intl.ListFormat('en').format(names) || 'No values yet'
  return `${names.slice(0, shown).join(', ')} and ${names.length - shown} more`
}

export function move<T>(list: T[], from: number, by: number) {
  const to = from + by
  if (to < 0 || to >= list.length) return list
  const next = [...list]
  next.splice(to, 0, ...next.splice(from, 1))
  return next
}

/**
 * Groups already saved, and the ones changed here, go to the server. One Signal K found by itself but nobody has
 * ordered stays unsaved, so it keeps working the way it does now.
 */
export function prioritiesToServer(
  current: Priorities,
  groups: SourceGroup[],
  changed: Set<string>,
  fallbackMs: number | undefined
): Priorities {
  return {
    groups: groups
      .filter((g) => g.matchedSavedId || changed.has(g.id))
      .map((g) => ({ id: g.matchedSavedId ?? g.id, sources: g.sources, ...(g.inactive && { inactive: true }) })),
    overrides: current.overrides,
    defaults: { ...current.defaults, ...(fallbackMs !== undefined && { fallbackMs }) }
  }
}
