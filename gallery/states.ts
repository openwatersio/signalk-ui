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

/** The stored value that reads as a number in the unit it is shown in. */
function valueReading(shown: number, meta?: Meta) {
  const formula = meta?.displayUnits?.formula
  const read = (value: number) => (formula ? convert(value, formula) : undefined) ?? value
  return (shown - read(0)) / (read(1) - read(0))
}

/** With its value in its own alarm zone, or in one made to start at the value. */
function inAlarm(item: Item): Item {
  const zones = item.meta?.zones ?? []
  const alarm = zones.find(({ state }) => state === 'alarm')
  if (alarm) return { ...item, value: alarm.lower ?? alarm.upper }
  return { ...item, meta: { ...item.meta, zones: [...zones, { lower: item.value as number, state: 'alarm' }] } }
}

const noValue = (item: Item): Item => ({ ...item, value: null })
// The server sends null for what it stops hearing.
const stale = (item: Item): Item => ({ ...item, value: null, timedOut: true })
/** A level goes to 100% and no further, and a sensor that is off can put it a little below empty. */
const reading = (shown: number, ratio: number) => (item: Item) => ({
  ...item,
  value: valueReading(item.meta?.units === 'ratio' ? ratio : shown, item.meta)
})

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

  const [first] = previewed
  const isMany = previewed.length > 1
  return [
    state('normal', 'Normal'),
    ...(slots.length > previewed.length ? [state('all', 'Every reading', undefined, { reported: slots })] : []),
    ...slots.map((slot) =>
      state(
        `alarm-${slot}`,
        slots.length > 1 ? `Alarm: ${titleOf(slot)}` : 'Alarm',
        (item, each) => (each === slot ? inAlarm(item) : item),
        { reported: slots.filter((each) => each === slot || previewed.includes(each)) }
      )
    ),
    ...(isMany
      ? [
          ...previewed.map((slot) =>
            state(`without-${slot}`, `Without ${titleOf(slot)}`, (item, each) => (each === slot ? undefined : item))
          ),
          state('one', `Only ${titleOf(first!)}`, (item, each) => (each === first ? item : undefined)),
          state('one-value', `No value but ${titleOf(first!)}`, (item, each) => (each === first ? item : noValue(item)))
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
          )
        ]),
    state('long-name', 'Long name', undefined, { widget: { options: { label: LONG_NAME } } }),
    state(
      'short-name',
      'Long name with a short one',
      (item) => ({ ...item, meta: { ...item.meta, displayName: LONG_NAME, shortName: 'Cooling' } }),
      { widget: { options: {}, root: type.device?.each.replace(/\*$/, LONG_ID).replaceAll('*', 'freshWater') } }
    ),
    { id: 'not-set-up', name: 'Not set up', item: newWidget(type), context: { byPath: new Map() } }
  ]
}
