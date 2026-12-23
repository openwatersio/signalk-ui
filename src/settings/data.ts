import type { RJSFSchema } from '@rjsf/utils'
import { pathName } from '@/lib/names'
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
      description: 'For values without one of their own. Leave it empty for Signal K’s default.',
      minimum: 0,
      maximum: 86400
    },
    otherBoats: {
      type: 'object',
      title: 'Other vessels',
      properties: {
        pruneContextsMinutes: {
          type: 'integer',
          title: 'Timeout (minutes)',
          description: 'Clears vessels that haven’t been heard from for this long.',
          minimum: 1
        }
      }
    }
  }
}

/**
 * What happens to a value without a timeout of its own. Nothing times out until the server is told to clear values. With
 * no time set, the server picks one that depends on its version, so this doesn't name it.
 */
export function describeDefaultTimeout(settings: ServerSettings | undefined) {
  if (!settings) return 'Signal K’s default'
  const { enforceDataTimeouts, useDefaultTimeouts, defaultTimeout } = settings.staleness ?? {}
  const never = !enforceDataTimeouts || useDefaultTimeouts === false || defaultTimeout === 0
  if (never) return 'Never times out (default)'
  return defaultTimeout === undefined ? 'Signal K’s default' : `Times out after ${defaultTimeout} s (default)`
}

export const timeoutsToForm = ({ staleness, pruneContextsMinutes }: ServerSettings) => ({
  ...staleness,
  otherBoats: { pruneContextsMinutes }
})

/** Saving server settings needs `options`; an empty one changes none of them. */
export const timeoutsToServer = ({ otherBoats, ...staleness }: Record<string, unknown>): Partial<ServerSettings> => ({
  options: {},
  staleness,
  ...(otherBoats as Pick<ServerSettings, 'pruneContextsMinutes'>)
})

/* Source priority */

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
 * ordered stays unsaved, so it keeps working the way it does now. Saving replaces the list, so a saved group missing
 * from what was shown, as when Signal K has no data yet, goes back as it was.
 */
export function prioritiesToServer(
  current: Priorities,
  groups: SourceGroup[],
  changed: Set<string>,
  fallbackMs: number | undefined
): Priorities {
  const shown = groups
    .filter((g) => g.matchedSavedId || changed.has(g.id))
    .map((g) => ({ id: g.matchedSavedId ?? g.id, sources: g.sources, ...(g.inactive && { inactive: true }) }))
  const ids = new Set(shown.map((g) => g.id))
  return {
    groups: [...shown, ...current.groups.filter((g) => !ids.has(g.id))],
    overrides: current.overrides,
    defaults: { ...current.defaults, ...(fallbackMs !== undefined && { fallbackMs }) }
  }
}
