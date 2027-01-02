import { DEGREES } from '@/data/angles'
import type { Item, Meta } from '@/data/model'
import { convert } from '@/data/units'
import type { WidgetItem } from '@/home/model'
import { TYPES } from '@/widgets/catalog'
import { newWidget, sampleOf, type Context } from '@/widgets/slots'
import type { Sample, WidgetType } from '@/widgets/types'

/** One situation a widget can be in, with what the real component needs to draw it. */
export interface State {
  /** Stays the same from one version to the next, for links and scripts. */
  id: string
  name: string
  item: WidgetItem
  context: Context
}

const LONG_NAME = 'Starboard forward auxiliary generator cooling water'
/** Made into a name the way a device's is: "Starboard forward auxiliary battery". */
const LONG_ID = 'starboardForwardAuxiliary'

/** A sample for every slot, taken from another type that has the slot when the type's own preview leaves it out. */
function samplesOf(type: WidgetType): Record<string, Sample> {
  return Object.fromEntries(
    Object.keys(type.slots).flatMap((slot) => {
      const sample = type.preview[slot] ?? TYPES.find(({ preview }) => preview[slot])?.preview[slot]
      return sample ? [[slot, sample]] : []
    })
  )
}

/** The stored value that reads as a number in the unit it is shown in, for a unit that is a straight line from the stored one. */
function valueReading(shown: number, meta?: Meta) {
  const formula = meta?.displayUnits?.formula
  const read = (value: number) => (formula ? convert(value, formula) : undefined) ?? value
  return (shown - read(0)) / (read(1) - read(0))
}

/** With its value where its own zone of a state starts, or in one made to start at the value. */
function inZone(item: Item, state: 'warn' | 'alarm'): Item {
  const own = item.meta?.zones?.find((zone) => zone.state === state)
  if (own?.lower !== undefined) return { ...item, value: own.lower }
  return { ...item, meta: { ...item.meta, zones: [{ lower: item.value as number, state }] } }
}

const noValue = (item: Item): Item => ({ ...item, value: null })
// The server sends null for what it stops hearing.
const stale = (item: Item): Item => ({ ...item, value: null, timedOut: true })
/** A level goes to 100% and no further, and a sensor that is off can put it a little below empty. */
const reading = (shown: number, ratio: number) => (item: Item) => ({
  ...item,
  value: valueReading(item.meta?.units === 'ratio' ? ratio : shown, item.meta)
})

const rudder: Meta = {
  units: 'rad',
  displayScale: { lower: -0.6, upper: 0.6, zero: 'bottom' }
}

/** Every state a type can be in, worked out from its slots and its preview. */
export function statesOf(type: WidgetType): State[] {
  const samples = samplesOf(type)
  const slots = Object.keys(samples)
  const previewed = slots.filter((slot) => type.preview[slot])
  const { item, context } = sampleOf({ ...type, preview: samples })
  const titleOf = (slot: string) => type.slots[slot]!.title.toLowerCase()

  const state = (
    id: string,
    name: string,
    /** What becomes of each reading. One left undefined isn't reported. */
    change: (item: Item, slot: string) => Item | undefined = (item) => item,
    { reported = previewed, widget = {} }: { reported?: string[]; widget?: Partial<WidgetItem> } = {}
  ): State => {
    const items = reported.flatMap((slot) => {
      const changed = change(context.byPath.get(item.paths![slot]!.path)!, slot)
      return changed ? [changed] : []
    })
    return { id, name, item: { ...item, ...widget }, context: { byPath: new Map(items.map((one) => [one.path, one])) } }
  }

  if (type.fields?.some(({ show }) => show === 'graph')) return graphStates(type)
  const [first] = previewed
  const isMany = previewed.length > 1
  const notSetUp = { id: 'not-set-up', name: 'Not set up', item: newWidget(type), context: { byPath: new Map() } }
  // Something that is on or off has no numbers, ranges or zones to be in.
  if (slots.every((slot) => type.slots[slot]!.kind === 'boolean'))
    return [
      state('normal', 'On'),
      state('off', 'Off', (item) => ({ ...item, value: false })),
      state('no-value', 'No value', noValue),
      state('stale', 'Not heard lately', stale),
      state('not-reported', 'Not reported', () => undefined),
      state('long-name', 'Long name', undefined, { widget: { options: { label: LONG_NAME } } }),
      notSetUp
    ]
  return [
    state('normal', 'Normal'),
    ...(slots.length > previewed.length ? [state('all', 'Every reading', undefined, { reported: slots })] : []),
    ...slots.map((slot) =>
      state(
        `alarm-${slot}`,
        slots.length > 1 ? `Alarm: ${titleOf(slot)}` : 'Alarm',
        (item, each) => (each === slot ? inZone(item, 'alarm') : item),
        { reported: slots.filter((each) => each === slot || previewed.includes(each)) }
      )
    ),
    state('warning', isMany ? `Warning: ${titleOf(first!)}` : 'Warning', (item, each) =>
      each === first ? inZone(item, 'warn') : item
    ),
    ...(isMany
      ? [
          ...previewed.map((slot) =>
            state(`without-${slot}`, `Without ${titleOf(slot)}`, (item, each) => (each === slot ? undefined : item))
          ),
          ...slots.map((slot) => state(`only-${slot}`, `Only ${titleOf(slot)}`, undefined, { reported: [slot] })),
          state('one-value', `No value but ${titleOf(first!)}`, (item, each) => (each === first ? item : noValue(item)))
        ]
      : []),
    ...(slots.some((slot) => type.slots[slot]!.scaled)
      ? [
          state('no-range', 'No range', (item, slot) =>
            type.slots[slot]!.scaled
              ? { ...item, meta: { ...item.meta, units: undefined, displayScale: undefined } }
              : item
          )
        ]
      : []),
    state('no-value', 'No value', noValue),
    state('stale', 'Not heard lately', stale),
    state('not-reported', 'Not reported', () => undefined),
    state('long', 'Long numbers', reading(12345.6, 100)),
    state('negative', 'Long negative numbers', reading(-12345.6, -12)),
    // A type drawn for any number, but not as a level, also draws angles, which have a side and a dial of their own.
    ...(type.device || Object.values(type.slots).some(({ kind, scaled, dial }) => kind === 'ratio' || (scaled && !dial))
      ? []
      : [
          state(
            'angle',
            'Angle from the bow',
            (item) => ({
              ...item,
              value: -2.2,
              meta: { units: 'rad', displayScale: { lower: -Math.PI, upper: Math.PI } }
            }),
            { widget: { options: { label: 'Wind angle' } } }
          ),
          state('rudder', 'Angle from the stern', (item) => ({ ...item, value: 0.3, meta: rudder }), {
            widget: { options: { label: 'Rudder' } }
          })
        ]),
    state('long-name', 'Long name', undefined, { widget: { options: { label: LONG_NAME } } }),
    state(
      'short-name',
      'Long name with a short one',
      (item) => ({ ...item, meta: { ...item.meta, displayName: LONG_NAME, shortName: 'Cooling' } }),
      { widget: { options: {}, root: type.device?.each.replace(/\*$/, LONG_ID).replaceAll('*', 'freshWater') } }
    ),
    notSetUp
  ]
}

/** A past that follows another, a little off it. */
const beside = (past: readonly number[], by: (value: number, index: number) => number) => past.map(by)

const degrees = (value: number) => (value * Math.PI) / 180

/** A graph's states: how many lines it has, whether anything is known of their past, and angles that go around. */
function graphStates(type: WidgetType): State[] {
  const { item, context } = sampleOf(type)
  const path = item.paths!.value!.path
  const own = context.byPath.get(path)!
  const past = context.past!.get(path)!
  const apparent = {
    ...own,
    path: 'sample.other',
    value: 6.7,
    meta: { ...own.meta, displayName: 'Apparent wind speed', shortName: 'AWS' }
  }
  const boat = { ...own, path: 'sample.boat', value: 5.1, meta: { ...own.meta, displayName: 'Speed over ground' } }
  const wave = (middle: number, size: number, slow: number, start: number, value: number) => [
    ...beside(past, (each, index) => middle + Math.sin(index / slow + start) * size + (each - 8.6) * 0.15).slice(0, -1),
    value
  ]
  const byPath = new Map([...context.byPath, [apparent.path, apparent], [boat.path, boat]])
  const all = new Map([
    [path, past],
    [apparent.path, wave(7.5, 2.1, 31, 2.5, apparent.value)],
    [boat.path, wave(4.7, 0.6, 36, 1, boat.value)]
  ])
  const lines = { value2: { path: apparent.path }, value3: { path: boat.path } }
  const state = (id: string, name: string, count: number, change: Partial<State['context']> = {}): State => ({
    id,
    name,
    item: { ...item, paths: { ...item.paths, ...Object.fromEntries(Object.entries(lines).slice(0, count - 1)) } },
    context: { byPath, past: all, ...change }
  })
  const directed = (each: State, direction: string): State => ({
    ...each,
    item: { ...each.item, options: { ...each.item.options, direction } }
  })
  /** An angle whose past is around `before`, in degrees, and then around `after`, however it is counted. */
  const angle = (id: string, name: string, before: number, after: number, isSided = true): State => {
    const turned = beside(past, (value, index) => {
      const share = Math.max(0, Math.min(1, (index - 90) / 12))
      return degrees(before + (after - before) * share + (value - 8.6) * 7)
    }).map((each) => (isSided ? Math.atan2(Math.sin(each), Math.cos(each)) : (each + 4 * Math.PI) % (2 * Math.PI)))
    const meta = {
      units: 'rad',
      displayUnits: DEGREES,
      ...(isSided && { displayScale: { lower: -Math.PI, upper: Math.PI } })
    }
    return {
      id,
      name,
      item: { ...item, options: { label: isSided ? 'True wind angle' : 'Heading' } },
      context: {
        byPath: new Map([[path, { ...own, value: turned.at(-1)!, meta }]]),
        past: new Map([[path, turned]])
      }
    }
  }
  const zoned: Item = { ...own, meta: { ...own.meta, zones: [{ lower: 9.5, state: 'warn' }] } }
  return [
    state('normal', 'One line', 1),
    state('two', 'Two lines', 2),
    state('three', 'Three lines', 3),
    directed(state('vertical', 'Vertical', 1), 'vertical'),
    directed(state('vertical-three', 'Vertical, three lines', 3), 'vertical'),
    directed(state('horizontal', 'Horizontal, three lines', 3), 'horizontal'),
    angle('gybe', 'An angle through astern', -152, -210),
    angle('tack', 'An angle through ahead', -38, 42),
    angle('one-side', 'An angle on one side', 60, 95),
    directed(angle('gybe-horizontal', 'An angle, horizontal', -152, -210), 'horizontal'),
    angle('heading', 'A heading through north', 350, 372, false),
    state('no-history', 'Without history', 1, { past: undefined }),
    state('two-no-history', 'Two lines without history', 2, { past: undefined }),
    state('zones', 'In an alarm zone', 2, { byPath: new Map([...byPath, [path, zoned]]) }),
    state('stale', 'Not heard lately', 1, { byPath: new Map([[path, { ...own, value: null, timedOut: true }]]) }),
    state('not-reported', 'Not reported', 1, { byPath: new Map(), past: undefined }),
    {
      ...state('long-name', 'Long name', 2),
      item: { ...state('long-name', '', 2).item, options: { label: LONG_NAME } }
    },
    { id: 'not-set-up', name: 'Not set up', item: newWidget(type), context: { byPath: new Map() } }
  ]
}
