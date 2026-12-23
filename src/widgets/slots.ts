import { LEVELS, type Level } from '@/data/meta'
import { itemName, type Item, type Zone } from '@/data/model'
import { shortName } from '@/data/abbreviations'
import { convert, numberParts, withUnit, type DisplayUnits } from '@/data/units'
import type { Size, SlotChoice, WidgetItem } from '@/home/model'
import type { UnitDefinition } from '@/server/types'
import { MAX_DECIMALS, type Kind, type SlotDef, type WidgetType } from './types'

/** Where a value stands against its zones. Outside every zone it is normal. */
export type State = 'normal' | Level

/** Everything a widget needs to draw one slot. The host works it out, so every widget shows a path the same way. */
export interface SlotData {
  /** Nobody has chosen a path. */
  isSet: boolean
  /** The boat reports the path. */
  isKnown: boolean
  /** In the unit it is stored in. Missing when there is no number to show. */
  value?: number
  /** The value as people read it, without its unit. */
  text: string
  unit?: string
  name: string
  /** What to call it where the name doesn't fit. */
  short?: string
  /** The range a bar or gauge shows, in the unit the value is stored in. */
  scale?: { lower: number; upper: number }
  /** Empty when the widget ignores them. */
  zones: Zone[]
  state: State
  /** What the zone the value is in says about it. */
  message?: string
  /** The server stopped hearing it. */
  isStale: boolean
  /** A number in the stored unit, as it reads in the shown one. */
  shown: (value: number) => string
}

const SIGNS = new Set(['°', 'deg', '%'])

const STORED: Partial<Record<Kind, string>> = { ratio: 'ratio' }

/** Whether a path can fill a slot. */
export const fits = (item: Item, kind: Kind) =>
  (typeof item.value === 'number' || (item.value == null && !!item.meta?.units)) &&
  (!STORED[kind] || item.meta?.units === STORED[kind])

const pattern = (suggestion: string) =>
  new RegExp(
    `^${suggestion
      .split('.')
      .map((part) => (part === '*' ? '[^.]+' : part.replace(/[^\w]/g, '\\$&')))
      .join('\\.')}$`
  )

/** The paths that can fill a slot, with the ones its type suggests first. */
export function candidates(items: readonly Item[], slot: SlotDef): Item[] {
  const suggested = [slot.suggest ?? []].flat().map(pattern)
  const isSuggested = (item: Item) => suggested.some((each) => each.test(item.path))
  return items
    .filter((item) => fits(item, slot.kind))
    .map((item, index) => ({ item, index }))
    .sort((a, b) => Number(isSuggested(b.item)) - Number(isSuggested(a.item)) || a.index - b.index)
    .map(({ item }) => item)
}

// The server sends an open end as null as well as leaving it out.
const within = (value: number, zone: Zone) =>
  (zone.lower == null || value >= zone.lower) && (zone.upper == null || value < zone.upper)

/** What a zone says about a value in it. Signal K also has `normal`, and a state this UI doesn't know still means something is off. */
export const levelOf = (zone: Zone): State =>
  zone.state === 'normal' || LEVELS.includes(zone.state as Level) ? (zone.state as State) : 'alert'

/** The most serious zone the value is in. */
export function zoneOf(value: number | undefined, zones: readonly Zone[]): { state: State; message?: string } {
  if (value === undefined) return { state: 'normal' }
  const inside = zones.filter((zone) => within(value, zone))
  if (!inside.length) return { state: 'normal' }
  const rank = (zone: Zone) => LEVELS.indexOf(levelOf(zone) as Level)
  const worst = inside.reduce((a, b) => (rank(b) > rank(a) ? b : a))
  return { state: levelOf(worst), message: worst.message }
}

const isRange = (scale?: { lower?: number; upper?: number }): scale is { lower: number; upper: number } =>
  typeof scale?.lower === 'number' && typeof scale.upper === 'number' && scale.upper > scale.lower

/** The range to draw: what someone set, then the path's own, then 0 to 1 for a ratio. */
function scaleOf(item: Item | undefined, choice: SlotChoice | undefined) {
  if (isRange(choice?.scale)) return choice.scale
  const meta = item?.meta
  if (isRange(meta?.displayScale)) return { lower: meta.displayScale.lower, upper: meta.displayScale.upper }
  // Zones aren't a range: they mark the bad ends, and a healthy value sits outside all of them.
  return meta?.units === 'ratio' ? { lower: 0, upper: 1 } : undefined
}

/** How a slot's value is shown: in the unit someone picked for it, or the one the server's preferences give. */
export function displayOf(
  item: Item | undefined,
  choice?: SlotChoice,
  definitions?: Record<string, UnitDefinition>
): DisplayUnits | undefined {
  const stored = item?.meta?.units
  const picked = choice?.unit && stored ? definitions?.[stored]?.conversions[choice.unit] : undefined
  if (!picked) return item?.meta?.displayUnits
  return { formula: picked.formula, inverseFormula: picked.inverseFormula, symbol: picked.symbol ?? choice?.unit }
}

/** Where a value sits in a range, from 0 to 1. */
export const fraction = (value: number, { lower, upper }: { lower: number; upper: number }) =>
  Math.max(0, Math.min(1, (value - lower) / (upper - lower)))

export interface Context {
  byPath: ReadonlyMap<string, Item>
  definitions?: Record<string, UnitDefinition>
}

export function slotData(
  choice: SlotChoice | undefined,
  { byPath, definitions }: Context,
  { label, decimals }: { label?: string; decimals?: number } = {}
): SlotData {
  const item = choice ? byPath.get(choice.path) : undefined
  // One source's reading has its own value and its own silence.
  const reading = choice?.source ? item?.values[choice.source] : item
  const value = typeof reading?.value === 'number' ? reading.value : undefined
  const display = displayOf(item, choice, definitions)
  const stored = item?.meta?.units
  const parts = (n: number) => {
    const { text, unit } = numberParts(n, display, stored, decimals)
    // A degree or percent sign belongs against the number, where a longer unit gets a line of its own.
    return SIGNS.has(unit ?? '') ? { text: withUnit(text, unit), unit: undefined } : { text, unit }
  }
  // A path can be chosen before the boat reports it, and it still has a name.
  const named = item ?? (choice?.path ? { path: choice.path } : undefined)
  const zones = choice?.ignoreZones ? [] : (item?.meta?.zones ?? [])
  return {
    isSet: !!choice?.path,
    isKnown: !!item,
    value,
    text: value === undefined ? '—' : parts(value).text,
    unit: value === undefined ? (SIGNS.has(display?.symbol ?? '') ? undefined : display?.symbol) : parts(value).unit,
    name: label || (named ? itemName(named) : ''),
    // A name someone wrote has no shorter form.
    short: label || !named ? undefined : shortName(named),
    scale: scaleOf(item, choice),
    zones,
    ...zoneOf(value, zones),
    isStale: !!reading?.timedOut,
    shown: (n) => {
      const converted = display?.formula ? convert(n, display.formula) : undefined
      return String(Number((converted ?? n).toPrecision(3)))
    }
  }
}

const SIZES: readonly unknown[] = ['1x1', '2x1', '1x2', '2x2'] satisfies Size[]

/** The size a widget shows at: the one chosen, if this version and its type have it. */
export const sizeOf = (item: WidgetItem, type?: WidgetType): Size =>
  SIZES.includes(item.size) && (!type || type.sizes.includes(item.size!)) ? item.size! : (type?.defaultSize ?? '1x1')

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)

/** What was chosen for one slot, without whatever isn't the shape it should be. A slot without a path has no choice. */
export function choiceOf(item: WidgetItem, slot: string): SlotChoice | undefined {
  const value: unknown = isRecord(item.paths) ? item.paths[slot] : undefined
  if (!isRecord(value) || typeof value.path !== 'string' || !value.path) return undefined
  const { path, source, unit, scale, ignoreZones } = value
  const { lower, upper } = isRecord(scale) ? scale : {}
  return {
    path,
    ...(typeof source === 'string' && { source }),
    ...(typeof unit === 'string' && { unit }),
    ...(typeof lower === 'number' && typeof upper === 'number' && upper > lower && { scale: { lower, upper } }),
    ...(ignoreZones === true && { ignoreZones })
  }
}

/**
 * A widget with part of one slot's choice changed. Everything else saved for the slot stays, including what this
 * version doesn't understand, and a part changed to undefined is taken out.
 */
export function changeChoice(item: WidgetItem, slot: string, change: Partial<SlotChoice>): WidgetItem {
  const paths: Record<string, unknown> = isRecord(item.paths) ? item.paths : {}
  const next: Record<string, unknown> = { ...(isRecord(paths[slot]) ? paths[slot] : {}), ...change }
  for (const key of Object.keys(change)) if (next[key] === undefined) delete next[key]
  // A range is two of the things a scale can hold, so the others stay with it too.
  const saved = isRecord(paths[slot]) ? paths[slot].scale : undefined
  if (change.scale && isRecord(saved)) next.scale = { ...saved, ...change.scale }
  return { ...item, paths: { ...paths, [slot]: next } as WidgetItem['paths'] }
}

/** The options every type has, where they hold what they should. */
export function optionsOf(item: WidgetItem): { label?: string; name?: 'short' | 'full'; decimals?: number } {
  const { label, name, decimals } = isRecord(item.options) ? item.options : {}
  return {
    name: name === 'short' || name === 'full' ? name : undefined,
    label: typeof label === 'string' && label ? label : undefined,
    // No more than the settings offer. More than a number can be given would stop the tile from drawing at all.
    decimals:
      Number.isInteger(decimals) && Number(decimals) >= 0 && Number(decimals) <= MAX_DECIMALS
        ? Number(decimals)
        : undefined
  }
}

/** The units a path's value can be shown in, by the server's name for each. */
export const unitsFor = (item: Item | undefined, definitions?: Record<string, UnitDefinition>) =>
  Object.entries((item?.meta?.units && definitions?.[item.meta.units]?.conversions) || {}).map(([name, unit]) => ({
    name,
    label: unit.longName ? `${unit.longName} (${unit.symbol ?? name})` : (unit.symbol ?? name)
  }))

/** A new widget of a type, with nothing chosen yet. */
export const newWidget = (type: WidgetType): WidgetItem => ({
  type: 'widget',
  // A boat is mostly reached over plain HTTP, where the browser has no randomUUID.
  id: Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) => byte.toString(16).padStart(2, '0')).join(''),
  widget: type.id
})

/** A type as it could look on a boat: a widget of it, and made-up data for it to show. */
export function sampleOf(type: WidgetType, size?: Size): { item: WidgetItem; context: Context } {
  const samples = Object.entries(type.preview)
  const pathOf = (slot: string) => `sample.${slot}`
  return {
    item: {
      type: 'widget',
      id: `sample-${type.id}`,
      widget: type.id,
      size,
      paths: Object.fromEntries(samples.map(([slot]) => [slot, { path: pathOf(slot) }])),
      options: { label: samples[0]?.[1].name }
    },
    context: {
      byPath: new Map(
        samples.map(([slot, { value, meta }]) => [pathOf(slot), { path: pathOf(slot), value, meta, values: {} }])
      )
    }
  }
}

/** Whether every slot a type needs has a path. */
export const isSetUp = (item: WidgetItem, type: WidgetType) =>
  Object.entries(type.slots).every(([name, slot]) => !slot.required || !!choiceOf(item, name))
