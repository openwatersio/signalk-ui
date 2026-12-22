import type { Delta } from './model'

/** Your own boat, whatever its ID. */
export const SELF = 'vessels.self'

/** What Signal K hears about besides your own boat. Each is the first part of a context and of its address in Data. */
export const KINDS = {
  vessels: 'Vessels',
  atons: 'Navigation aids',
  aircraft: 'Aircraft',
  sar: 'Search and rescue',
  shore: 'Shore stations'
} as const
export type Kind = keyof typeof KINDS
const isKind = (text: string | undefined): text is Kind => text !== undefined && Object.hasOwn(KINDS, text)

export interface Position {
  latitude: number
  longitude: number
}

/** What the list says about one vessel, or anything else that sends AIS. */
export interface Vessel {
  /** What Signal K calls it, such as vessels.urn:mrn:imo:mmsi:244710820. */
  context: string
  kind: Kind
  name?: string
  mmsi?: string
  callSign?: string
  /** Such as "Cargo ship", or a navigation aid's "Lighthouse". */
  type?: string
  position?: Position
  heardAt: number
}

/** The paths that fill a Vessel. */
export const LISTED_PATHS = [
  'name',
  'mmsi',
  'communication.callsignVhf',
  'design.aisShipType',
  'atonType',
  'navigation.position'
]

/** How long the server keeps something it no longer hears, unless an admin changes it. */
const KEPT_MS = 60 * 60_000

const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : undefined)
const nameIn = (value: unknown) => text((value as { name?: unknown } | null)?.name)

export function asPosition(value: unknown): Position | undefined {
  const { latitude, longitude } = (value ?? {}) as Partial<Position>
  if (typeof latitude !== 'number' || typeof longitude !== 'number') return undefined
  // AIS says 91 and 181 when it doesn't know.
  return Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 ? { latitude, longitude } : undefined
}

/** Brings the list up to date with a delta about something other than your own boat. */
export function updateVessels(vessels: Map<string, Vessel>, delta: Delta, now = Date.now()): boolean {
  const { context } = delta
  const kind = context?.split('.')[0]
  if (!context || !isKind(kind)) return false
  const values = (delta.updates ?? []).flatMap((update) => update.values ?? [])
  if (!values.length) return false
  const vessel: Vessel = {
    mmsi: context.match(/:mmsi:(\d+)$/)?.[1],
    ...vessels.get(context),
    context,
    kind,
    heardAt: now
  }
  for (const { path, value } of values) {
    if (path === 'name') vessel.name = text(value) ?? vessel.name
    else if (path === 'mmsi') vessel.mmsi = text(value) ?? vessel.mmsi
    else if (path === 'communication.callsignVhf') vessel.callSign = text(value) ?? vessel.callSign
    else if (path === 'design.aisShipType' || path === 'atonType') vessel.type = nameIn(value) ?? vessel.type
    else if (path === 'navigation.position') vessel.position = asPosition(value)
  }
  vessels.set(context, vessel)
  return true
}

/** Leaves out what hasn't been heard for as long as the server keeps it, because the server doesn't say when it lets go. */
export function forgetSilent(vessels: Map<string, Vessel>, now = Date.now()) {
  for (const [context, { heardAt }] of vessels) if (now - heardAt > KEPT_MS) vessels.delete(context)
}

export const vesselName = ({ name, mmsi, context }: Pick<Vessel, 'name' | 'mmsi' | 'context'>) =>
  name ?? (mmsi ? `MMSI ${mmsi}` : context.slice(context.indexOf('.') + 1))

/** Search across names, MMSIs, call signs and types. Every word has to match somewhere. */
export function matchesVessel(vessel: Vessel, query: string) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const all = [vesselName(vessel), vessel.mmsi, vessel.callSign, vessel.type].join(' ').toLowerCase()
  return words.every((word) => all.includes(word))
}

const EARTH_RADIUS_M = 6_371_008
const radians = (degrees: number) => (degrees * Math.PI) / 180

/** Meters between two positions along a great circle. */
export function distanceBetween(a: Position, b: Position) {
  const latitude = Math.sin(radians(b.latitude - a.latitude) / 2)
  const longitude = Math.sin(radians(b.longitude - a.longitude) / 2)
  const h = latitude ** 2 + Math.cos(radians(a.latitude)) * Math.cos(radians(b.latitude)) * longitude ** 2
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)))
}

/** Nearest first, then those with no known distance, by name. */
export function byDistance(vessels: readonly Vessel[], from?: Position): Vessel[] {
  const distance = (v: Vessel) => (from && v.position ? distanceBetween(from, v.position) : Infinity)
  return vessels
    .map((vessel) => ({ vessel, distance: distance(vessel) }))
    .sort((a, b) =>
      a.distance === b.distance
        ? // Names before bare numbers.
          Number(!a.vessel.name) - Number(!b.vessel.name) || vesselName(a.vessel).localeCompare(vesselName(b.vessel))
        : a.distance - b.distance
    )
    .map(({ vessel }) => vessel)
}

/** The order already on screen, without what has gone and with what is new at the end. */
export function holdOrder(shown: readonly string[], sorted: readonly string[]) {
  const present = new Set(sorted)
  const kept = shown.filter((context) => present.has(context))
  const known = new Set(kept)
  return [...kept, ...sorted.filter((context) => !known.has(context))]
}

/* Addresses */

/** Where someone is in Data: the list of other vessels, or a path in one vessel's data. */
export type Place = { isList: true } | { isList: false; context: string; path: string }

/** Reads the steps of an address after /data. */
export function placeAt(steps: readonly string[]): Place {
  const [kind, id, ...rest] = steps
  if (!isKind(kind)) return { isList: false, context: SELF, path: steps.join('.') }
  return id ? { isList: false, context: `${kind}.${id}`, path: rest.join('.') } : { isList: true }
}

export const LIST_ADDRESS = '/data/vessels'

/** The address of a path in a vessel's data, one step for each part of the path. Its ID is one step, dots and all. */
export function addressOf(context: string, path: string) {
  const dot = context.indexOf('.')
  const steps = context === SELF ? [] : [context.slice(0, dot), context.slice(dot + 1)]
  if (path) steps.push(...path.split('.'))
  return ['/data', ...steps.map((step) => encodeURIComponent(step).replaceAll('%3A', ':'))].join('/')
}
