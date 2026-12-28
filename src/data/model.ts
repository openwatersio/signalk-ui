import { inCodeOrder, pathName } from '@/lib/names'
import { angleParts, DEGREES, hasSides, type Side, type Zero } from './angles'
import { withDefaults } from './metadata'
import { formatNumber, withUnit, type DisplayUnits } from './units'

/** A range of values with an alarm level. Bounds are in the units the value is stored in, and either can be open. */
export interface Zone {
  lower?: number
  upper?: number
  state?: string
  message?: string
  /** Seconds to wait before alerting. */
  delay?: number
}

export interface Meta {
  description?: string
  units?: string
  displayName?: string
  shortName?: string
  longName?: string
  displayUnits?: DisplayUnits
  zones?: Zone[]
  /** What each part of a value with several parts is, such as the roll in an attitude. */
  properties?: Record<string, Pick<Meta, 'units' | 'description' | 'displayUnits'>>
  /** The range a gauge shows, in the units the value is stored in. */
  displayScale?: { lower?: number; upper?: number; type?: string; power?: number; zero?: Zero }
  /** Whether it updates regularly and so can time out (periodic), or only when something changes (event). */
  updateContract?: string
  /** Seconds without an update before the server says it timed out: 0 is never, and auto learns from how often it arrives. */
  timeout?: number | 'auto'
  [key: string]: unknown
}

const TEXTS = ['description', 'units', 'displayName', 'shortName', 'longName'] as const
const isText = (stored: Tree) => TEXTS.every((key) => stored[key] === undefined || typeof stored[key] === 'string')
const onlyText = (stored: Tree) =>
  Object.fromEntries(
    Object.entries(stored).filter(
      ([key, value]) => !TEXTS.includes(key as (typeof TEXTS)[number]) || typeof value === 'string'
    )
  )

/**
 * Metadata as Signal K has it, without a name, description or unit that isn't text, for the value or for a part of it.
 * Signal K stores whatever it is given there, so one can be a number or a list, and every screen expects text.
 */
export function asMeta(stored: unknown): Meta | undefined {
  if (!isObject(stored)) return undefined
  const parts = isObject(stored.properties) ? Object.entries(stored.properties) : []
  if (isText(stored) && parts.every(([, part]) => isObject(part) && isText(part))) return stored as Meta
  return {
    ...onlyText(stored),
    ...(parts.length > 0 && {
      properties: Object.fromEntries(parts.flatMap(([key, part]) => (isObject(part) ? [[key, onlyText(part)]] : [])))
    })
  }
}

/** One reading from one source. */
export interface Reading {
  value: unknown
  timestamp?: string
  heardAt?: number
  /** The server stopped hearing it for longer than its timeout. */
  timedOut?: boolean
  /** For one that timed out, the time of its last reading. Its timestamp is when the server gave up on it. */
  lastTimestamp?: string
  /** For one that timed out, what it last was, where the server says. */
  lastValue?: unknown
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
  /** The server stopped hearing the source in use for longer than the value's timeout. */
  timedOut?: boolean
  /** For one that timed out, the time of its last reading. */
  lastTimestamp?: string
  /** For one that timed out, what it last was, where the server says. */
  lastValue?: unknown
}

type Tree = Record<string, unknown>
const isObject = (v: unknown): v is Tree => typeof v === 'object' && v !== null && !Array.isArray(v)

/** What a vessel is, which Signal K keeps as plain values: no source, time or units. */
const isIdentity = (path: string) => /^(name$|mmsi$|communication\.callsignVhf$|registrations\.)/.test(path)

/** The server marks a value it stopped hearing with a state, and sends null for it. */
const isTimedOut = (node: unknown) => isObject(node) && isObject(node.state) && node.state.timedOut === true

/** The server says with it when the last reading was, and sometimes what it was. */
const timeoutOf = (node: unknown) => {
  if (!isTimedOut(node)) return undefined
  const { lastValue } = (node as { state: Tree }).state
  const last = isObject(lastValue) ? lastValue.timestamp : undefined
  return {
    timedOut: true,
    ...(typeof last === 'string' && { lastTimestamp: last }),
    ...(isObject(lastValue) && lastValue.value !== undefined && { lastValue: lastValue.value })
  }
}

/** A node in the server's tree is a piece of data when it holds a value; otherwise its keys lead further down. */
export function flatten(tree: Tree, prefix = ''): Item[] {
  const items: Item[] = []
  for (const [key, node] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key
    if (!isObject(node)) {
      // Such as the boat's name and MMSI at the top, or its call sign.
      if ((!prefix && key !== 'uuid') || isIdentity(path)) items.push({ path, value: node, values: {} })
      continue
    }
    if ('value' in node || 'values' in node) {
      const values: Record<string, Reading> = Object.fromEntries(
        Object.entries(isObject(node.values) ? (node.values as Record<string, Reading>) : {}).map(
          ([source, reading]) => [source, { ...reading, ...timeoutOf(reading) }]
        )
      )
      const $source = typeof node.$source === 'string' ? node.$source : undefined
      if ($source && !values[$source])
        values[$source] = { value: node.value, timestamp: node.timestamp as string, ...timeoutOf(node) }
      items.push({
        path,
        value: node.value,
        $source,
        timestamp: node.timestamp as string | undefined,
        meta: asMeta(node.meta),
        values,
        ...timeoutOf(node)
      })
    } else if (key !== 'meta') items.push(...flatten(node, path))
  }
  return items
}

export interface Delta {
  context?: string
  updates?: {
    $source?: string
    source?: { label?: string; type?: string; src?: string; talker?: string }
    timestamp?: string
    values?: { path: string; value: unknown; state?: unknown }[]
    meta?: { path: string; value: Meta }[]
  }[]
}

/** The `$source` the server would give an update that names its source the older way. */
export const sourceOf = (u: Pick<NonNullable<Delta['updates']>[number], '$source' | 'source'>) =>
  u.$source ?? [u.source?.label, u.source?.src ?? u.source?.talker].filter(Boolean).join('.')

/**
 * Metadata brought up to date with what an update says. The server's own updates hold all of it, so what they leave out
 * has been removed. A plugin's holds only what it sets.
 */
export function updateMeta(current: Meta | undefined, given: Meta, update: Parameters<typeof sourceOf>[0]): Meta {
  const source = sourceOf(update)
  // Checked after it is added, so a name that isn't text takes the place of the one before it, as it has on the server.
  if (source && source !== 'defaults') return asMeta({ ...current, ...(isObject(given) && given) }) ?? {}
  const value = asMeta(given) ?? {}
  // Servers before 2.36 leave out units that come from the preset. Any stored for the value itself have been removed.
  const units = current?.displayUnits
  const isFromPreset = !!units && !units.override?.targetUnit && !units.override?.displayFormat
  return !value.displayUnits && isFromPreset && current?.units === value.units
    ? { ...value, displayUnits: units }
    : value
}

/** The plain values inside an update with an empty path, such as { communication: { callsignVhf: '7JDP' } }. */
function identityIn(value: unknown, prefix = ''): { path: string; value: unknown }[] {
  if (!isObject(value)) return []
  return Object.entries(value).flatMap(([key, inner]) => {
    const path = prefix ? `${prefix}.${key}` : key
    return isObject(inner) ? identityIn(inner, path) : isIdentity(path) ? [{ path, value: inner }] : []
  })
}

interface DeltaOptions {
  /** Signal K ranks the sources of your own boat only, so for any other vessel the newest reading is the value. */
  newestWins?: boolean
  /** Metadata by path. The server sends it just before the first value, when there is no item to keep it. */
  meta?: ReadonlyMap<string, Meta>
}

/**
 * Brings items up to date with a delta. The newest reading becomes the value; which source the server prefers isn't in a
 * delta, so the one in use only changes when it is the one reporting.
 */
export function applyDelta(
  items: Map<string, Item>,
  delta: Delta,
  now = Date.now(),
  options: DeltaOptions = {}
): boolean {
  let changed = false
  for (const u of delta.updates ?? []) {
    const source = sourceOf(u)
    for (const update of u.values ?? []) {
      const { path, value } = update
      const identity = !path ? identityIn(value) : isIdentity(path) ? [update] : []
      for (const { path, value } of identity) {
        items.set(path, { ...items.get(path), path, value, values: {} })
        changed = true
      }
      if (!path || identity.length) continue
      const item = items.get(path) ?? { path, value, meta: options.meta?.get(path), values: {} }
      const timedOut = isTimedOut(update)
      const isInUse = !item.$source || item.$source === source || (!!options.newestWins && !timedOut)
      const next = (last?: Reading) => {
        // The server sends what it has when asked to follow it, which can be the hour-old reading already here. A timeout
        // isn't a reading either, so neither counts as hearing from the source.
        const isSame =
          !!u.timestamp && last?.timestamp === u.timestamp && JSON.stringify(last.value) === JSON.stringify(value)
        const heard = timedOut || isSame ? {} : { heardAt: now }
        const { lastTimestamp, lastValue } = timeoutOf(update) ?? {}
        return { value, timestamp: u.timestamp, timedOut, lastTimestamp, lastValue, ...heard }
      }
      const reading: Reading = { ...item.values[source], ...next(item.values[source]) }
      items.set(path, {
        ...item,
        ...(isInUse && { ...next(items.get(path)), $source: source || item.$source }),
        values: source ? { ...item.values, [source]: reading } : item.values
      })
      changed = true
    }
    for (const { path, value } of u.meta ?? []) {
      const item = items.get(path)
      if (item) items.set(path, { ...item, meta: updateMeta(item.meta, value, u) })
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
  notifications: 'Notifications',
  providers: 'Connections'
}

/** The first part of a path. Paths at the top, such as name and mmsi, describe the boat. */
export const groupOf = (path: string) => (path.includes('.') ? path.split('.')[0]! : 'design')

export const groupName = (group: string) => GROUPS[group] ?? pathName(group)

const wordsOf = (part: string) =>
  part
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(' ')

/** Words a path puts after its noun and people say before it: speedApparent is "apparent speed". */
const QUALIFIERS = new Set(['apparent', 'true', 'magnetic', 'compass'])

/** Parts of a path that only hold other values, and say nothing a name needs. */
const HOLDERS = new Set(['calcValues'])

/** What a battery's capacity holds that is named well enough alone: "House state of charge". */
const OF_CAPACITY = new Set(['stateOfCharge', 'stateOfHealth', 'timeRemaining'])

/**
 * A value's name as someone would say it, made from its path: environment.wind.speedApparent is "Apparent wind
 * speed", and electrical.batteries.house.voltage is "House voltage". The path's order is kept but for a qualifier,
 * which goes first, so a path this has never seen still reads well.
 */
export function itemName(item: Pick<Item, 'path' | 'meta'>) {
  if (item.meta?.displayName) return item.meta.displayName
  const parts = item.path.split('.')
  if (parts.length === 1) return pathName(item.path)
  // The group is a heading elsewhere. A battery with a name of its own is known by it, where a numbered one, or any
  // other kind of device, needs its kind said: "House voltage", "Batteries 0 voltage", "Chargers house voltage".
  const isNamedBattery =
    parts[0] === 'electrical' && parts[1] === 'batteries' && parts.length > 3 && !/^\d/.test(parts[2]!)
  const between = parts
    .slice(isNamedBattery ? 2 : 1, -1)
    .filter((part) => !HOLDERS.has(part) && !(part === 'capacity' && OF_CAPACITY.has(parts.at(-1)!)))
  const leaf = wordsOf(parts.at(-1)!)
  const words = [
    ...leaf.filter((word) => QUALIFIERS.has(word)),
    ...between.flatMap(wordsOf),
    ...leaf.filter((word) => !QUALIFIERS.has(word))
  ]
  // A leaf often starts with the word above it, as in depth.depthBelowKeel.
  const said = words.filter((word, index) => word !== words[index - 1]).join(' ')
  return said.charAt(0).toUpperCase() + said.slice(1)
}

/* The tree */

/** One level of the tree: the value at it, the values right under it, and the paths of the levels below. */
export interface Level {
  path: string
  own?: Item
  values: Item[]
  levels: string[]
}

/** Where each top-level group goes. Groups people look at most come first. */
const ORDER = ['navigation', 'environment', 'electrical', 'propulsion', 'tanks', 'steering', 'performance']
export const rank = (path: string) => (ORDER.includes(path) ? ORDER.indexOf(path) : ORDER.length)

/** The level at `path` ('' is the top). */
export function levelOf(items: Iterable<Item>, path: string): Level {
  const level: Level = { path, values: [], levels: [] }
  const below = new Set<string>()
  const start = path ? `${path}.` : ''
  for (const item of items) {
    if (item.path === path) level.own = item
    if (!item.path.startsWith(start) || item.path === path) continue
    const rest = item.path.slice(start.length)
    const dot = rest.indexOf('.')
    if (dot === -1) level.values.push(item)
    else below.add(start + rest.slice(0, dot))
  }
  // A value with more below it is listed as a level, and shows at the top of that level.
  level.values = level.values.filter((item) => !below.has(item.path))
  level.values.sort((a, b) => leafName(a).localeCompare(leafName(b)) || inCodeOrder(a.path, b.path))
  level.levels = [...below].sort(
    (a, b) => rank(a) - rank(b) || levelName(a).localeCompare(levelName(b)) || inCodeOrder(a, b)
  )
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

/**
 * A value's name within its level, which says the rest: electrical.batteries.house.voltage is "Voltage". A name with a
 * qualifier reads as speech only with its noun, so environment.wind.speedApparent is "Apparent wind speed" here too.
 * Deeper down that would repeat the whole way there, and it is "True bearing".
 */
export function leafName(item: Pick<Item, 'path' | 'meta'>) {
  const parts = item.path.split('.')
  const leaf = parts.at(-1)!
  if (item.meta?.displayName || !wordsOf(leaf).some((word) => QUALIFIERS.has(word)))
    return item.meta?.displayName || pathName(leaf)
  return itemName({ path: parts.length > 3 ? `${parts[0]}.${leaf}` : item.path })
}

/* Values */

function degrees(value: number, positive: string, negative: string) {
  const abs = Math.abs(value)
  let whole = Math.floor(abs)
  let minutes = ((abs - whole) * 60).toFixed(3)
  if (minutes === '60.000') {
    whole += 1
    minutes = '0.000'
  }
  return `${whole}°${minutes.padStart(6, '0')}′ ${value < 0 ? negative : positive}`
}

/** Part of a value as people read it. One about an angle from the bow has the side it is on, or null when it is on neither. */
export interface ValuePart {
  name?: string
  text: string
  side?: Side | null
}

/** A value in words: in the units people prefer, a position in degrees and minutes, an angle from the bow with its side. */
export const formatValue = (value: unknown, meta: Meta | undefined, path: string): string =>
  valueParts(value, meta, path)
    .map(({ name, text, side }) => [name, text, side].filter(Boolean).join(' '))
    .join(', ')

/** The sign of a number that rounds to zero. A duration that starts with a zero, such as -0d 01:00:00, keeps its own. */
const ROUNDED_ZERO = /^-(?=0(\.0+)?(?![\d.:]|d .*[1-9]))/

/** What a stored unit is shown in, for a part of a value, which the server gives no display units. */
export type PreferredUnits = (units: string) => DisplayUnits | undefined

/** A value for showing, in as many parts as it has. */
export function valueParts(
  value: unknown,
  meta: Meta | undefined,
  path: string,
  preferred?: PreferredUnits
): ValuePart[] {
  const known = withDefaults(path, meta)
  if (typeof value === 'number' && hasSides(known)) {
    const { text, unit, side } = angleParts(value, known?.displayUnits)
    return [{ text: withUnit(text, unit), side: side ?? null }]
  }
  if (isObject(value) && !isPosition(value) && typeof value.message !== 'string') {
    const entries = Object.entries(value).filter(([, v]) => v !== null && typeof v !== 'object')
    if (entries.length && entries.length <= 3)
      return entries.map(([key, part]) => {
        const about = meta?.properties?.[key]
        if (typeof part !== 'number' || !about?.units) return { name: pathName(key), text: String(part) }
        const displayUnits =
          about.displayUnits ?? preferred?.(about.units) ?? (about.units === 'rad' ? DEGREES : undefined)
        const [read] = valueParts(part, { ...about, displayUnits }, `${path}.${key}`)
        return { ...read!, name: pathName(key), text: read!.text.replace(ROUNDED_ZERO, '') }
      })
  }
  return [{ text: plainText(value, known) }]
}

const isPosition = (value: Record<string, unknown>): value is { latitude: number; longitude: number } =>
  typeof value.latitude === 'number' &&
  typeof value.longitude === 'number' &&
  Math.abs(value.latitude) <= 90 &&
  Math.abs(value.longitude) <= 180

function plainText(value: unknown, meta: Meta | undefined): string {
  if (value === null || value === undefined) return '—'
  if (typeof value === 'number') return formatNumber(value, meta?.displayUnits, meta?.units)
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (typeof value === 'string') return value
  if (isObject(value)) {
    if (isPosition(value)) return `${degrees(value.latitude, 'N', 'S')}  ${degrees(value.longitude, 'E', 'W')}`
    if (typeof value.message === 'string') return value.message
  }
  return JSON.stringify(value)
}

/** When it was last heard from: when it arrived here, or else the time of its last reading. */
export const heardAt = (item: Pick<Reading, 'heardAt' | 'timestamp' | 'timedOut' | 'lastTimestamp'>) => {
  const last = item.timedOut ? item.lastTimestamp : item.timestamp
  return item.heardAt ?? (last ? Date.parse(last) : undefined)
}

/** What to say about one that timed out. */
export const timeoutText = (item: Parameters<typeof heardAt>[0], now?: number) =>
  ['Timed out', heardAt(item) !== undefined && `last heard ${ago(heardAt(item), now)}`].filter(Boolean).join(' · ')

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
    item.meta?.shortName,
    item.meta?.longName,
    item.meta?.description,
    ...Object.keys(item.values)
  ]
    .join(' ')
    .toLowerCase()
  return words.every((w) => text.includes(w))
}
