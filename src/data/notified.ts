import { subjectName, subjectOf, type BoatNotification } from '@/notifications/model'
import type { Item, Meta } from './model'
import { placeAt } from './vessels'

/** A notification, and the path of the value or level in Data whose page shows it. */
export interface Placed {
  notification: BoatNotification
  path: string
}

/** The paths with a value, and the levels above them. */
function treeOf(paths: Iterable<string>) {
  const values = new Set<string>()
  const levels = new Set<string>()
  for (const path of paths) {
    values.add(path)
    for (let dot = path.lastIndexOf('.'); dot > 0; dot = path.lastIndexOf('.', dot - 1)) {
      const level = path.slice(0, dot)
      // Those above it are there already.
      if (levels.has(level)) break
      levels.add(level)
    }
  }
  return { values, levels }
}

const pathsOf = (items: readonly Item[]) => items.map((item) => item.path)

/** Where the tree shows what is about `subject`: at its own path, or at that of the value it's part of. */
function placeIn({ values, levels }: ReturnType<typeof treeOf>, subject: string) {
  if (values.has(subject) || levels.has(subject)) return subject
  for (let dot = subject.lastIndexOf('.'); dot > 0; dot = subject.lastIndexOf('.', dot - 1)) {
    const above = subject.slice(0, dot)
    if (levels.has(above)) return undefined
    if (values.has(above)) return above
  }
  return undefined
}

/** Whether a path has an address of its own in Data. One that starts like another vessel's, such as sar, doesn't. */
function hasAddress(path: string) {
  const steps = path.split('.')
  const place = placeAt(steps)
  return steps.every((step) => step && !step.includes('/')) && !place.isList && place.path === path
}

/** What the notifications are about that the items have no place for. */
export function missingFrom(items: readonly Item[], notifications: readonly BoatNotification[]) {
  if (!notifications.length) return []
  const tree = treeOf(pathsOf(items))
  const missing = new Set(notifications.map(subjectOf).filter((path) => hasAddress(path) && !placeIn(tree, path)))
  // One with another below it is a level, and shows at the top of that.
  const { levels } = treeOf(missing)
  return [...missing].filter((path) => !levels.has(path))
}

/** The items, with one that has no value at each of the paths. `metas` is what Signal K has stored for each. */
export function withMissing(
  items: readonly Item[],
  paths: readonly string[],
  metas: readonly (Meta | null | undefined)[]
): readonly Item[] {
  if (!paths.length) return items
  const added = paths.map((path, index): Item => {
    const meta = metas[index] ?? undefined
    // Only a name at the top, such as mob, has words of its own.
    const isKnown = !meta?.displayName && !path.includes('.')
    return {
      path,
      value: undefined,
      values: {},
      meta: isKnown ? { ...meta, displayName: subjectName({ path: `notifications.${path}` }) } : meta
    }
  })
  return [...items, ...added]
}

/** Each notification with its place among the items, leaving out any without one. */
export function placesOf(items: readonly Item[], notifications: readonly BoatNotification[]): readonly Placed[] {
  if (!notifications.length) return []
  const tree = treeOf(pathsOf(items))
  return notifications.flatMap((notification) => {
    const path = placeIn(tree, subjectOf(notification))
    return path ? [{ notification, path }] : []
  })
}

/** Those whose place is still among the items, after a search or a source has hidden the rest. */
export function placedIn(items: readonly Item[], placed: readonly Placed[]) {
  if (!placed.length) return placed
  const { values, levels } = treeOf(pathsOf(items))
  return placed.filter(({ path }) => values.has(path) || levels.has(path))
}

/** The first one whose place is `path`, or below it. */
export const markAt = (placed: readonly Placed[], path: string, andBelow = false) =>
  placed.find((p) => p.path === path || (andBelow && p.path.startsWith(`${path}.`)))?.notification
