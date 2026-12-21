import { pathName } from '@/lib/names'
import { formatNumber, type DisplayUnits } from './units'

export interface Meta {
  description?: string
  units?: string
  displayName?: string
  displayUnits?: DisplayUnits
  zones?: { lower?: number; upper?: number; state?: string; message?: string }[]
  [key: string]: unknown
}

/** One reading from one source. */
export interface Reading {
  value: unknown
  timestamp?: string
  heardAt?: number
}

/** A piece of the boat's data, with every source that reports it. */
export interface Item {
  path: string
  value: unknown
  /** The source whose value is in use. */
  $source?: string
  timestamp?: string
  meta?: Meta
  /** Every source that reports it, including the one in use. */
  values: Record<string, Reading>
  /** When an update for it last arrived here, in milliseconds. Its timestamp can't say: a replayed log carries old ones. */
  heardAt?: number
}

type Tree = Record<string, unknown>
const isObject = (v: unknown): v is Tree => typeof v === 'object' && v !== null && !Array.isArray(v)

/** A node in the server's tree is a piece of data when it holds a value; otherwise its keys lead further down. */
export function flatten(tree: Tree, prefix = ''): Item[] {
  const items: Item[] = []
  for (const [key, node] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key
    if (!isObject(node)) {
      // Such as the boat's name and MMSI at the top.
      if (!prefix && key !== 'uuid') items.push({ path, value: node, values: {} })
      continue
    }
    if ('value' in node || 'values' in node) {
      const values = isObject(node.values) ? (node.values as Record<string, Reading>) : {}
      const $source = typeof node.$source === 'string' ? node.$source : undefined
      if ($source && !values[$source]) values[$source] = { value: node.value, timestamp: node.timestamp as string }
      items.push({
        path,
        value: node.value,
        $source,
        timestamp: node.timestamp as string | undefined,
        meta: node.meta as Meta | undefined,
        values
      })
    } else if (key !== 'meta') items.push(...flatten(node, path))
  }
  return items
}

interface Delta {
  context?: string
  updates?: {
    $source?: string
    source?: { label?: string; type?: string; src?: string; talker?: string }
    timestamp?: string
    values?: { path: string; value: unknown }[]
    meta?: { path: string; value: Meta }[]
  }[]
}

/** The `$source` the server would give an update that names its source the older way. */
const sourceOf = (u: NonNullable<Delta['updates']>[number]) =>
  u.$source ?? [u.source?.label, u.source?.src ?? u.source?.talker].filter(Boolean).join('.')

/**
 * Brings items up to date with a delta. The newest reading becomes the value; which source the server prefers isn't in a
 * delta, so the one in use only changes when it is the one reporting.
 */
export function applyDelta(items: Map<string, Item>, delta: Delta, now = Date.now()): boolean {
  let changed = false
  for (const u of delta.updates ?? []) {
    const source = sourceOf(u)
    for (const { path, value } of u.values ?? []) {
      // An empty path carries a whole object, such as the boat's name.
      if (!path) continue
      const item = items.get(path) ?? { path, value, values: {} }
      const isInUse = !item.$source || item.$source === source
      items.set(path, {
        ...item,
        ...(isInUse && { value, timestamp: u.timestamp, $source: source || item.$source, heardAt: now }),
        values: source ? { ...item.values, [source]: { value, timestamp: u.timestamp, heardAt: now } } : item.values
      })
      changed = true
    }
    for (const { path, value } of u.meta ?? []) {
      const item = items.get(path)
      if (item) items.set(path, { ...item, meta: { ...item.meta, ...value } })
      changed = true
    }
  }
  return changed
}

/* Names */

const GROUPS: Record<string, string> = {
  navigation: 'Navigation',
  environment: 'Environment',
  electrical: 'Electrical',
  propulsion: 'Engines',
  tanks: 'Tanks',
  steering: 'Steering',
  performance: 'Performance',
  communication: 'Communication',
  design: 'Boat',
  sensors: 'Sensors',
  notifications: 'Alerts',
  providers: 'Connections'
}

/** The first part of a path. Paths at the top, such as name and mmsi, describe the boat. */
export const groupOf = (path: string) => (path.includes('.') ? path.split('.')[0]! : 'design')

export const groupName = (group: string) => GROUPS[group] ?? pathName(group)

/** The path below its group, in words: environment.depth.belowTransducer is "Depth › Below transducer". */
export function itemName(item: Pick<Item, 'path' | 'meta'>) {
  if (item.meta?.displayName) return item.meta.displayName
  const parts = item.path.split('.').slice(1)
  return parts.length ? parts.map(pathName).join(' › ') : pathName(item.path)
}

/* The tree */

/** One level of the tree: the value at it, the values right under it, and the levels below. */
export interface Level {
  path: string
  own?: Item
  values: Item[]
  levels: { path: string; count: number }[]
}

/** Where each top-level group goes. Groups people look at most come first. */
const ORDER = ['navigation', 'environment', 'electrical', 'propulsion', 'tanks', 'steering', 'performance']
export const rank = (path: string) => (ORDER.includes(path) ? ORDER.indexOf(path) : ORDER.length)

/** The level at `path` ('' is the top). Each level below counts the values it holds, however deep. */
export function levelOf(items: Iterable<Item>, path: string): Level {
  const level: Level = { path, values: [], levels: [] }
  const counts = new Map<string, number>()
  const start = path ? `${path}.` : ''
  for (const item of items) {
    if (item.path === path) level.own = item
    if (!item.path.startsWith(start) || item.path === path) continue
    const rest = item.path.slice(start.length)
    const dot = rest.indexOf('.')
    if (dot === -1) level.values.push(item)
    else {
      const below = start + rest.slice(0, dot)
      counts.set(below, (counts.get(below) ?? 0) + 1)
    }
  }
  // A value with more below it is listed as a level, and shows at the top of that level.
  level.values = level.values.filter((item) => {
    const count = counts.get(item.path)
    if (count !== undefined) counts.set(item.path, count + 1)
    return count === undefined
  })
  level.values.sort((a, b) => leafName(a).localeCompare(leafName(b)))
  level.levels = [...counts]
    .map(([below, count]) => ({ path: below, count }))
    .sort((a, b) => rank(a.path) - rank(b.path) || levelName(a.path).localeCompare(levelName(b.path)))
  return level
}

/** Whether anything sits below the path, which makes it a level to open and not only a value. */
export const hasLevels = (items: Iterable<Item>, path: string) => {
  for (const item of items) if (item.path.startsWith(`${path}.`)) return true
  return false
}

/** The levels from the top down to the path, and whether the path itself is a value at the end. */
export function trailTo(items: readonly Item[], path: string) {
  const levels = ['']
  const parts = path ? path.split('.') : []
  for (let i = 1; i <= parts.length; i++) {
    const at = parts.slice(0, i).join('.')
    if (hasLevels(items, at)) levels.push(at)
    else if (i < parts.length) break
  }
  const isValue = !!path && levels.at(-1) !== path
  return { levels, value: isValue ? path : undefined }
}

/** A level's name: Data at the top, a group's name, or the last part of its path in words. */
export function levelName(path: string) {
  if (!path) return 'Data'
  if (!path.includes('.')) return GROUPS[path] ?? pathName(path)
  return pathName(path.slice(path.lastIndexOf('.') + 1))
}

/** A value's name within its level: environment.wind.speedApparent is "Speed apparent". */
export const leafName = (item: Pick<Item, 'path' | 'meta'>) =>
  item.meta?.displayName ?? pathName(item.path.slice(item.path.lastIndexOf('.') + 1))

/* Values */

function degrees(value: number, positive: string, negative: string) {
  const abs = Math.abs(value)
  const whole = Math.floor(abs)
  const minutes = (abs - whole) * 60
  return `${whole}°${minutes.toFixed(3).padStart(6, '0')}′ ${value < 0 ? negative : positive}`
}

/** A value as people read it: in the units they prefer, a position in degrees and minutes. */
export function formatValue(value: unknown, meta?: Meta): string {
  if (value === null || value === undefined) return '—'
  if (typeof value === 'number') return formatNumber(value, meta?.displayUnits, meta?.units)
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (typeof value === 'string') return value
  if (isObject(value)) {
    if (typeof value.latitude === 'number' && typeof value.longitude === 'number')
      return `${degrees(value.latitude, 'N', 'S')}  ${degrees(value.longitude, 'E', 'W')}`
    if (typeof value.message === 'string') return value.message
    const entries = Object.entries(value).filter(([, v]) => v !== null && typeof v !== 'object')
    if (entries.length && entries.length <= 3) return entries.map(([k, v]) => `${pathName(k)} ${String(v)}`).join(', ')
  }
  return JSON.stringify(value)
}

/** When it was last heard from: when it arrived here, or else its own timestamp. */
export const heardAt = (item: Pick<Item | Reading, 'heardAt' | 'timestamp'>) =>
  item.heardAt ?? (item.timestamp ? Date.parse(item.timestamp) : undefined)

/** How long ago, in a few words. */
export function ago(time: string | number | undefined, now = Date.now()) {
  if (time === undefined) return undefined
  const seconds = Math.max(0, Math.round((now - (typeof time === 'number' ? time : Date.parse(time))) / 1000))
  if (Number.isNaN(seconds)) return undefined
  if (seconds < 5) return 'just now'
  if (seconds < 60) return `${seconds} s ago`
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} h ago`
  return `${Math.floor(seconds / 86400)} d ago`
}

/** Search across names, paths, descriptions and sources. Every word has to match somewhere. */
export function matches(item: Item, query: string) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return true
  const text = [
    item.path,
    itemName(item),
    groupName(groupOf(item.path)),
    item.meta?.description,
    ...Object.keys(item.values)
  ]
    .join(' ')
    .toLowerCase()
  return words.every((w) => text.includes(w))
}
