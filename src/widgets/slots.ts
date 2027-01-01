import { LEVELS, type Level } from '@/data/meta'
import { itemName, type Item, type Meta, type Zone } from '@/data/model'
import { pathName } from '@/lib/names'
import { shortName } from '@/data/abbreviations'
import {
  angleParts,
  DEGREES,
  hasSides,
  isAngle,
  placeIn,
  turnOf,
  withinTurn,
  type Side,
  type Zero
} from '@/data/angles'
import { withDefaultFormat, withDefaults } from '@/data/metadata'
import { convert, numberParts, unitOf, withUnit, type DisplayUnits } from '@/data/units'
import { newId, type Size, type SlotChoice, type WidgetItem } from '@/home/model'
import type { UnitDefinition } from '@/server/types'
import { MAX_DECIMALS, SPANS, type DeviceDef, type Direction, type Kind, type SlotDef, type WidgetType } from './types'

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
  /** What the boat reports, as it is stored, for a control that sets it. Once the server stopped hearing it, what it last was. */
  raw?: unknown
  /** Where a control writes, and which source's reading it shows. */
  path?: string
  source?: string
  /** Signal K says that something takes a write to it. */
  isWritable: boolean
  /** Made-up readings, oldest first, for a picture of a graph. */
  past?: readonly number[]
  /** The value as people read it, without its unit. */
  text: string
  unit?: string
  /** It is an angle to one side of the boat or the other. */
  isSided?: boolean
  /** The side an angle from the bow is on, or null dead ahead and astern. */
  side?: Side | null
  /** The longest an angle from the bow reads, so it turns without changing size. */
  widest?: string
  /** Which reading it is and what sets how its number is written, so a change of those is told from a change of the value. */
  format?: string
  name: string
  /** What to call it where the name doesn't fit. */
  short?: string
  /** The range a bar or gauge shows, in the unit the value is stored in. */
  scale?: { lower: number; upper: number }
  /** Where zero is on its dial. Only an angle has it. */
  zero?: Zero
  state: State
  /** What the zone the value is in says about it. */
  message?: string
  /** The server stopped hearing it. */
  isStale: boolean
  /** It is what the boat reports now: heard by the server, over a connection that is up. */
  isNow: boolean
  /** Another number in the stored unit, written as the value is, without its unit. */
  textFor: (value: number) => string
  /** A number in the stored unit, as it reads in the shown one. */
  shown: (value: number) => string
  /** The value as people read it with another number of decimal places, for a part of a widget that asks for its own. */
  read: (decimals?: number) => Pick<SlotData, 'text' | 'unit' | 'side' | 'widest' | 'format'>
}

const SIGNS = new Set(['°', 'deg', '%'])

const STORED: Partial<Record<Kind, string>> = { ratio: 'ratio' }

/** Whether a path can fill a slot. */
export const fits = (item: Item, kind: Kind) =>
  kind === 'boolean'
    ? // Something to set: Signal K marks a path that takes a write.
      typeof item.value === 'boolean' && item.meta?.supportsPut === true
    : (typeof item.value === 'number' || (item.value == null && !!item.meta?.units)) &&
      (!STORED[kind] || item.meta?.units === STORED[kind])

const pattern = (suggestion: string) =>
  new RegExp(
    `^${suggestion
      .split('.')
      .map((part) => (part === '*' ? '[^.]+' : part.replace(/[^\w]/g, '\\$&')))
      .join('\\.')}$`
  )

/**
 * The paths that can fill a slot, with the ones its type suggests first. A further line of a graph shares the first
 * one's axis, so `like` is the first one's path and only values stored in its unit are offered.
 */
export function candidates(items: readonly Item[], slot: SlotDef, like?: Item): Item[] {
  const suggested = [slot.suggest ?? []].flat().map(pattern)
  const isSuggested = (item: Item) => suggested.some((each) => each.test(item.path))
  return items
    .filter((item) => fits(item, slot.kind) && (!like || item.meta?.units === like.meta?.units))
    .map((item, index) => ({ item, index }))
    .sort((a, b) => Number(isSuggested(b.item)) - Number(isSuggested(a.item)) || a.index - b.index)
    .map(({ item }) => item)
}

// The server sends an open end as null as well as leaving it out.
const within = (value: number, { lower, upper }: Zone) =>
  (lower == null || value >= lower) && (upper == null || value < upper || (value === upper && lower === upper))

/** The zones a value is in. As in the server's own `zoneIndexOf`, the top of one is in it unless another holds it. */
function zonesAt(value: number, zones: readonly Zone[]) {
  const inside = zones.filter((zone) => within(value, zone))
  return inside.length ? inside : zones.filter(({ upper }) => upper === value)
}

/** What a zone says about a value in it. Signal K also has `normal`, and a state this UI doesn't know still means something is off. */
export const levelOf = (zone: Zone): State =>
  zone.state === 'normal' || LEVELS.includes(zone.state as Level) ? (zone.state as State) : 'alert'

/** How serious a state is, and 0 when nothing is wrong. */
export const severityOf = (state: State = 'normal') => Math.max(0, LEVELS.indexOf(state as Level))

/** The most serious zone the value is in. */
export function zoneOf(value: number | undefined, zones: readonly Zone[]): { state: State; message?: string } {
  if (value === undefined) return { state: 'normal' }
  const inside = zonesAt(value, zones)
  if (!inside.length) return { state: 'normal' }
  const rank = (zone: Zone) => LEVELS.indexOf(levelOf(zone) as Level)
  const worst = inside.reduce((a, b) => (rank(b) > rank(a) ? b : a))
  return { state: levelOf(worst), message: worst.message }
}

const isRange = (scale?: { lower?: number; upper?: number }): scale is { lower: number; upper: number } =>
  typeof scale?.lower === 'number' && typeof scale.upper === 'number' && scale.upper > scale.lower

/** The range to draw: what someone set, then the path's own, then 0 to 1 for a ratio. */
function scaleOf(meta: Meta | undefined, choice: SlotChoice | undefined) {
  if (isRange(choice?.scale)) return choice.scale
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
  const preferred = item?.meta?.displayUnits
  const { formula, inverseFormula, symbol = choice?.unit } = picked ?? {}
  // The unit a value has anyway keeps the decimals stored with it.
  const isPicked = picked && choice?.unit !== preferred?.targetUnit
  const display = isPicked ? { targetUnit: choice?.unit, formula, inverseFormula, symbol } : preferred
  return item && withDefaultFormat(item.path, display)
}

/** Where a value sits in a range, from 0 to 1. */
export const fraction = (value: number, { lower, upper }: { lower: number; upper: number }) =>
  Math.max(0, Math.min(1, (value - lower) / (upper - lower)))

type Drawn = Pick<SlotData, 'value' | 'scale' | 'zero' | 'side'>

/** Where a slot's value is in its range, from 0 to 1. */
export function shareOf({ value, scale, zero, side }: Drawn) {
  if (!scale || value === undefined) return undefined
  if (!zero) return fraction(value, scale)
  const range = withinTurn(scale)
  return fraction(placeIn(value, range, side !== undefined), range)
}

export interface Context {
  byPath: ReadonlyMap<string, Item>
  /** False while what the boat reports isn't arriving, or hasn't all arrived yet. Left out, it is. */
  isCurrent?: boolean
  /** Made-up readings of a value, oldest first, by path. A picture of a graph is drawn with them. */
  past?: ReadonlyMap<string, readonly number[]>
  definitions?: Record<string, UnitDefinition>
}

export function slotData(
  choice: SlotChoice | undefined,
  { byPath, definitions, past, isCurrent }: Context,
  { label, decimals, isDial, isFlag }: { label?: string; decimals?: number; isDial?: boolean; isFlag?: boolean } = {}
): SlotData {
  const item = choice ? byPath.get(choice.path) : undefined
  // One source's reading has its own value and its own silence.
  const reading = choice?.source ? item?.values[choice.source] : item
  const value = typeof reading?.value === 'number' ? reading.value : undefined
  const raw = reading?.timedOut ? reading.lastValue : reading?.value
  const display = displayOf(item, choice, definitions)
  const stored = item?.meta?.units
  const meta = item && withDefaults(item.path, item.meta)
  const isTurn = isAngle(meta)
  const isSided = isTurn && (choice?.sides ?? hasSides(meta))
  const scale = scaleOf(meta, choice) ?? (isTurn && isDial ? turnOf(isSided) : undefined)
  const angle = (n: number, places = decimals) => {
    const { text, unit, side } = angleParts(n, display, places)
    return { text: withUnit(text, unit), side: side ?? null }
  }
  const parts = (n: number, places = decimals) => {
    if (isSided) return { ...angle(n, places), unit: undefined, widest: angle(Math.PI, places).text }
    const { text: given, unit } = numberParts(n, display, stored, places)
    // A value that hovers at zero would otherwise gain and lose a sign.
    const text = given.replace(/^-(?=[^1-9]*0[^1-9]*$)/, '')
    // A degree or percent sign belongs against the number, where a longer unit gets a line of its own.
    return SIGNS.has(unit ?? '') ? { text: withUnit(text, unit), unit: undefined } : { text, unit }
  }
  // A path can be chosen before the boat reports it, and it still has a name.
  const named = item ?? (choice?.path ? { path: choice.path } : undefined)
  const written = (places = decimals) => {
    if (value !== undefined) return parts(value, places)
    // Something that is on or off reads as the word for it, where a widget is about that.
    // What it last was isn't how it stands.
    if (isFlag && typeof raw === 'boolean' && !reading?.timedOut) return { text: raw ? 'On' : 'Off', unit: undefined }
    // An angle with sides is in degrees when nothing else is asked for.
    const unit = unitOf(display, isSided ? DEGREES.symbol : stored)
    if (SIGNS.has(unit ?? '')) return { text: '—', unit: undefined }
    // Where a number would have it: an angle with sides has its unit within its text.
    return isSided ? { text: withUnit('—', unit), unit: undefined } : { text: '—', unit }
  }
  const read = (places = decimals) => ({
    ...written(places),
    format: [
      choice?.path,
      choice?.source,
      isSided,
      places ?? display?.displayFormat,
      display?.targetUnit ?? display?.symbol
    ].join(' ')
  })
  return {
    isSet: !!choice?.path,
    isKnown: !!item,
    value,
    raw,
    path: choice?.path,
    source: choice?.source,
    isWritable: item?.meta?.supportsPut === true,
    isSided,
    past: choice && past?.get(choice.path),
    ...read(),
    read,
    name: label || (named ? itemName(named) : ''),
    // A name someone wrote has no shorter form.
    short: label || !named ? undefined : shortName(named),
    scale,
    zero: isTurn ? (choice?.zero ?? meta?.displayScale?.zero ?? 'top') : undefined,
    ...zoneOf(value, choice?.ignoreZones ? [] : (item?.meta?.zones ?? [])),
    isStale: !!reading?.timedOut,
    isNow: isCurrent !== false && !reading?.timedOut,
    textFor: (n) => parts(n).text,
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
  const { path, source, unit, scale, zero, sides, ignoreZones } = value
  const { lower, upper } = isRecord(scale) ? scale : {}
  return {
    path,
    ...(typeof source === 'string' && { source }),
    ...(typeof unit === 'string' && { unit }),
    ...(typeof lower === 'number' && typeof upper === 'number' && upper > lower && { scale: { lower, upper } }),
    ...((zero === 'top' || zero === 'bottom') && { zero }),
    ...(typeof sides === 'boolean' && { sides }),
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

/** The device a widget is about, where it holds what it should. */
export const rootOf = (item: WidgetItem) => (typeof item.root === 'string' && item.root ? item.root : undefined)

/**
 * What fills one slot: what someone chose for it, or for a widget about a device, the path the slot has under that
 * device. Someone picks the battery and its slots follow.
 */
export function choiceFor(item: WidgetItem, type: WidgetType | undefined, slot: string): SlotChoice | undefined {
  const chosen = choiceOf(item, slot)
  const root = rootOf(item)
  const under = type?.slots[slot]?.under
  return chosen ?? (root && under ? { path: `${root}.${under}` } : undefined)
}

/**
 * Every path a widget shows something of: each slot of its type, and the name its device reports. A widget whose type
 * this version doesn't know shows none.
 */
export function pathsOf(item: WidgetItem, type: WidgetType | undefined): string[] {
  if (!type) return []
  const root = rootOf(item)
  return [
    ...Object.keys(type.slots).flatMap((slot) => choiceFor(item, type, slot)?.path ?? []),
    ...(type.device && root ? [`${root}.name`] : [])
  ]
}

const partsOf = (each: string) => each.split('.')

/** The device a path is part of, when it is under one of the places a kind of device is found. */
export function deviceAt(each: string, path: string): string | undefined {
  const wanted = partsOf(each)
  const given = partsOf(path)
  if (given.length <= wanted.length) return undefined
  return wanted.every((part, index) => part === '*' || part === given[index])
    ? given.slice(0, wanted.length).join('.')
    : undefined
}

/** The devices of a kind the boat has: every one that reports something a widget of the type can show. */
export function devicesOf(
  type: WidgetType,
  items: readonly Item[],
  each: string | string[] = type.device?.each ?? []
): string[] {
  const unders = new Set(Object.values(type.slots).flatMap((slot) => (slot.under ? [slot.under] : [])))
  const found = new Set<string>()
  for (const pattern of [each].flat())
    for (const { path } of items) {
      const root = deviceAt(pattern, path)
      if (root && !found.has(root) && unders.has(path.slice(root.length + 1))) found.add(root)
    }
  return [...found]
}

const sentence = (words: string) => words.charAt(0).toUpperCase() + words.slice(1)

/**
 * What a device is called: the name it reports, or one made from where it is. A battery at `house` is "House
 * battery", and a fuel tank at `0` is "Fuel tank", or "Fuel tank 2" where the boat has more than one.
 */
export const deviceName = (root: string, device: DeviceDef, byPath: ReadonlyMap<string, Item>): string =>
  deviceNames(root, device, byPath).name

/**
 * A device's name, and what to call it where that doesn't fit: the name without what kind of thing it is, which the
 * widget's own shape and the heading above it already say. "Fresh water tank 2" is "Fresh water 2" in a narrow tile.
 */
export function deviceNames(
  root: string,
  device: DeviceDef,
  byPath: ReadonlyMap<string, Item>
): { name: string; short?: string } {
  const reported = byPath.get(`${root}.name`)?.value
  if (typeof reported === 'string' && reported.trim()) return { name: reported.trim() }
  const wanted = partsOf(device.each)
  const given = partsOf(root)
  // The parts of its path that tell it from the others, such as `fuel` and `0` for a tank.
  const own = given.filter((_, index) => wanted[index] === '*')
  const id = own.at(-1) ?? ''
  const kind = own.slice(0, -1).map((part) => pathName(part).toLowerCase())
  const said = (...words: string[]) => sentence(words.filter(Boolean).join(' '))
  if (!/^\d+$/.test(id)) {
    const own = pathName(id).toLowerCase()
    return { name: said(...kind, own, device.noun), short: said(...kind, own) }
  }
  // A number is where it is in a list that starts at 0, and says nothing when the list holds one thing.
  const beside = `${given.slice(0, -1).join('.')}.`
  const others = new Set<string>()
  for (const path of byPath.keys()) if (path.startsWith(beside)) others.add(path.slice(beside.length).split('.')[0]!)
  const number = others.size > 1 ? String(Number(id) + 1) : ''
  return { name: said(...kind, device.noun, number), short: kind.length ? said(...kind, number) : undefined }
}

/** The options every type has, where they hold what they should. */
export function optionsOf(item: WidgetItem): {
  label?: string
  name?: 'short' | 'full'
  decimals?: number
  span?: number
  direction?: Direction
} {
  const { label, name, decimals, span, direction } = isRecord(item.options) ? item.options : {}
  return {
    // How far back a graph goes, when it is one of the choices.
    span: SPANS.includes(span as (typeof SPANS)[number]) ? (span as number) : undefined,
    direction: direction === 'horizontal' || direction === 'vertical' ? direction : undefined,
    name: name === 'short' || name === 'full' ? name : undefined,
    label: typeof label === 'string' && label ? label : undefined,
    // No more than the settings offer. More than a number can be given would stop the tile from drawing at all.
    decimals:
      Number.isInteger(decimals) && Number(decimals) >= 0 && Number(decimals) <= MAX_DECIMALS
        ? Number(decimals)
        : undefined
  }
}

/**
 * Which way a graph's time runs: the way someone chose, or up where that shows more. Port is then on the left for an
 * angle with sides, and a tall tile is too narrow for time to run across it.
 */
export const directionOf = (item: WidgetItem, size: Size, isSided = false): Direction =>
  optionsOf(item).direction ?? (isSided || size === '1x2' ? 'vertical' : 'horizontal')

/** The units a path's value can be shown in, by the server's name for each. */
export const unitsFor = (item: Item | undefined, definitions?: Record<string, UnitDefinition>) =>
  Object.entries((item?.meta?.units && definitions?.[item.meta.units]?.conversions) || {}).map(([name, unit]) => ({
    name,
    label: unit.longName ? `${unit.longName} (${unit.symbol ?? name})` : (unit.symbol ?? name)
  }))

/** A new widget of a type, with nothing chosen yet. */
export const newWidget = (type: WidgetType): WidgetItem => ({
  type: 'widget',
  id: newId(),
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
      options: { label: type.device?.sample ?? samples[0]?.[1].name }
    },
    context: {
      byPath: new Map(
        samples.map(([slot, { value, meta }]) => [pathOf(slot), { path: pathOf(slot), value, meta, values: {} }])
      ),
      past: new Map(samples.flatMap(([slot, { history }]) => (history ? [[pathOf(slot), history]] : [])))
    }
  }
}

/** Whether a widget has what it needs to show something: its device, or a path for every slot its type needs. */
export const isSetUp = (item: WidgetItem, type: WidgetType) =>
  Object.keys(type.slots).some((name) => !!choiceFor(item, type, name)) &&
  Object.entries(type.slots).every(([name, slot]) => !slot.required || !!choiceFor(item, type, name))

/** A slot's value in words. */
export const saidOf = ({ text, unit, side }: Pick<SlotData, 'text' | 'unit' | 'side'>) =>
  [withUnit(text, unit), side].filter(Boolean).join(' ')

/** Everything a widget shows, read once: each slot, what the whole is called, and how it stands. */
export interface Reading {
  slots: Record<string, SlotData>
  /** The slots the widget can do without that the boat doesn't report. */
  absent: Set<string>
  /** The slot the widget is mostly about: the first one the boat reports. A tap opens it. */
  main?: SlotData & { choice: SlotChoice }
  name: string
  short?: string
  isSet: boolean
  /** The most serious state any slot is in, and what its zone says. */
  state: State
  message?: string
  /** Nothing the widget shows has been heard lately. */
  isStale: boolean
}

/** The unit a path's value is stored in, when the boat reports the path. */
const unitAt = ({ byPath }: Context, path: string) =>
  byPath.has(path) ? (byPath.get(path)!.meta?.units ?? '') : undefined

/** Whether two values can be drawn on one axis. One the boat doesn't report can: its unit isn't known to differ. */
export function sharesUnit(context: Context, path: string, other: string) {
  const [one, two] = [unitAt(context, path), unitAt(context, other)]
  return one === undefined || two === undefined || one === two
}

export function readWidget(item: WidgetItem, type: WidgetType | undefined, context: Context): Reading {
  const options = optionsOf(item)
  const slots: Reading['slots'] = {}
  const absent = new Set<string>()
  let main: Reading['main']
  for (const [name, slot] of Object.entries(type?.slots ?? {})) {
    const own = choiceFor(item, type, name)
    // A graph's further lines are on the first one's axis, so they are shown in its unit, with or without zones as it is.
    const first = slot.with ? choiceFor(item, type, slot.with) : undefined
    const choice = own && first ? { ...own, unit: first.unit, ignoreZones: first.ignoreZones } : own
    // A name someone wrote is the widget's, and each slot of a device keeps its own.
    const data = slotData(choice, context, {
      decimals: options.decimals,
      isDial: slot.dial,
      isFlag: slot.kind === 'boolean',
      // A graph's further lines are other values, each with its own name.
      label: type?.device || slot.with ? undefined : options.label
    })
    slots[name] = data
    // A line in another unit than the axis has no place on it.
    const isOffAxis = !!first && !!own && !sharesUnit(context, own.path, first.path)
    if ((!slot.required && !data.isKnown) || isOffAxis) absent.add(name)
    else if (choice && !main) main = { ...data, choice }
  }
  const shown = Object.entries(slots).flatMap(([name, slot]) => (absent.has(name) ? [] : [slot]))
  const worst = shown.reduce<SlotData | undefined>(
    (a, b) => (!a || LEVELS.indexOf(b.state as Level) > LEVELS.indexOf(a.state as Level) ? b : a),
    undefined
  )
  const root = rootOf(item)
  const device = type?.device
  const names = device && root ? deviceNames(root, device, context.byPath) : main
  return {
    slots,
    absent,
    main,
    name: options.label ?? names?.name ?? '',
    // A name someone wrote has no shorter form.
    short: options.label ? undefined : names?.short,
    isSet: !!type && isSetUp(item, type),
    state: worst?.state ?? 'normal',
    message: worst?.message,
    isStale: shown.length > 0 && shown.every((slot) => slot.isStale)
  }
}
