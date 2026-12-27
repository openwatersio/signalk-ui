import { pathName } from '@/lib/names'
import type { Size } from '@/home/model'
import type { Part } from './tree'
import type { Kind, SlotDef } from './types'

/**
 * One thing a widget shows. A widget lists its fields, most important first, and says nothing about how they are laid
 * out. See "Fields" in docs/specs/widgets.md.
 */
export interface Field {
  id: string
  /**
   * How it is shown: its value as text, as text over a bar that fills, on a dial, or as a switch that sets it. A bar, a
   * dial and a switch are drawn for the main field, and any other is text.
   */
  show: 'number' | 'level' | 'gauge' | 'switch'
  /** Where its value is, below the widget's device. Without one the person picks it. */
  path?: string
  /**
   * For a number that is part of something, where the whole is: a tank's capacity, for "124 L of 200 L". What someone
   * chooses for it is saved under this path, as the field's own is under its `id`.
   */
  of?: string
  /** What to call it, where a name made from its path won't do. */
  title?: string
  /**
   * A word beside its value, such as "Oil", where the unit doesn't say what it is. A bar and a dial have no room for
   * one, so there it is only said to a screen reader.
   */
  label?: string
  kind?: Kind
  /** Paths offered first, where `*` stands for one part of a path. */
  suggest?: string | string[]
  /** Without it the widget shows as not set up. */
  required?: boolean
  /** The one thing to see at a glance. Without one, numbers matter alike, and any other widget leads with its first. */
  main?: boolean
  /** For a switch, what it writes when it is off and when it is on. Left out, they are `false` and `true`. */
  values?: [off: unknown, on: unknown]
}

/**
 * What the fields need from the boat, which is what someone can set in the widget's settings. The main one is first,
 * since a tap opens the first slot the boat reports.
 */
export const slotsOf = (fields: readonly Field[]): Record<string, SlotDef> =>
  Object.fromEntries(
    [...fields.filter(({ main }) => main), ...fields.filter(({ main }) => !main)].flatMap(
      ({
        id,
        show,
        path,
        of,
        title,
        kind = show === 'switch' ? 'boolean' : 'number',
        suggest,
        required
      }): [string, SlotDef][] => {
        const own: SlotDef = {
          title: title ?? pathName(path ?? id),
          kind,
          ...(path && { under: path }),
          ...(suggest && { suggest }),
          ...(required && { required }),
          ...((show === 'level' || show === 'gauge') && { scaled: true }),
          ...(show === 'gauge' && { dial: true })
        }
        return of
          ? [
              [id, own],
              [of, { title: pathName(of), kind, under: of }]
            ]
          : [[id, own]]
      }
    )
  )

type Align = 'start' | 'center' | 'end'

const column = (grow: number, ...children: Part[]): Part => ({ is: 'stack', grow, children })
const row = (grow: number, ...children: Part[]): Part => ({ is: 'stack', direction: 'row', grow, children })
const number = ({ id }: Field, align: Align, grow = 1): Part => ({
  is: 'value',
  value: id,
  unit: 'inline',
  align,
  grow
})

/** The lesser fields, all in numbers of one size: the largest that fits every one of them beside its word. */
const readings = (fields: readonly Field[], align: Align, grow = 1, columns = 1): Part => ({
  is: 'readings',
  columns,
  grow,
  children: fields.map((field, index) => ({
    // A second column ends at the tile's edge.
    ...number(field, columns > 1 ? (index % columns ? 'end' : 'start') : align),
    ...(field.label && { label: field.label })
  }))
})

/** The main field: a dial, a number over its bar, or a number over its word and unit. */
function lead({ id, show, label, of, values }: Field, align: Align, grow = 1): Part[] {
  if (show === 'gauge') return [{ is: 'gauge', value: id, grow }]
  if (show === 'switch') return [{ is: 'switch', value: id, grow, ...(values && { values }) }]
  if (show === 'number') return [{ is: 'value', value: id, grow, ...(label && { label }), ...(of && { of }) }]
  return [
    { is: 'value', value: id, unit: 'inline', align, grow },
    { is: 'bar', value: id }
  ]
}

/** Fields that matter alike, in numbers of one size: side by side where the tile is wide, and under each other where it isn't. */
function alike(fields: readonly Field[], size: Size): Part {
  if (size === '1x1' || size === '1x2') return column(1, readings(fields, 'center'))
  const columns = size === '2x1' ? fields.length : fields.length > 2 ? 2 : 1
  return column(1, { ...readings(fields, 'center', 1, columns), is: 'equals' })
}

/** The main field in a tall tile, where a level stands up with its number under it. */
const leadTall = (field: Field, grow = 1): Part[] =>
  field.show === 'level'
    ? [{ is: 'bar', value: field.id, direction: 'up', grow: 4 }, number(field, 'center', grow)]
    : lead(field, 'center', grow)

/** A field with only what the boat reports of a part and its whole. A whole on its own says what it is. */
function reportedOf(field: Field, absent: ReadonlySet<string>): Field[] {
  const { id, of } = field
  if (!of || absent.has(of)) return absent.has(id) ? [] : [{ ...field, of: undefined }]
  return [absent.has(id) ? { ...field, id: of, of: undefined, label: pathName(of) } : field]
}

/** How many fields besides the main one stay readable at each size. */
const ROOM: Record<Size, number> = { '1x1': 1, '1x2': 2, '2x1': 2, '2x2': 4 }
/** How many stay large at each size when none is the main one. */
const ALIKE: Record<Size, number> = { '1x1': 2, '1x2': 3, '2x1': 2, '2x2': 4 }

/**
 * Lays a widget's fields out for a size: the main one with at least as much room as any other, then as many of the
 * rest as stay readable, in their order. A field the boat doesn't report leaves no gap, and the next takes its place, the main one's too.
 * Where they don't all fit, the ones in the most serious state are kept. Numbers with no main one among them share the
 * room equally.
 */
export function layOut(
  fields: readonly Field[],
  size: Size,
  absent: ReadonlySet<string>,
  /** How serious a slot's state is, and 0 when nothing is wrong. */
  severity: (slot: string) => number = () => 0
): Part | undefined {
  const reported = fields.flatMap((field) => reportedOf(field, absent))
  const main = reported.find((field) => field.main) ?? reported[0]
  if (!main) return undefined
  const wholes = new Set(fields.flatMap(({ of }) => of ?? []))
  const portions = new Set([...wholes, ...fields.filter(({ of }) => of).map(({ id }) => id)])
  const severityOf = ({ id, of }: Field) => Math.max(severity(id), of ? severity(of) : 0)
  const mostSerious = (from: Field[], count: number) => {
    const kept = [...from].sort((a, b) => severityOf(b) - severityOf(a)).slice(0, count)
    return from.filter((field) => kept.includes(field))
  }

  if (reported.length > 1 && fields.every((field) => field.show === 'number' && !field.main && !field.of))
    return alike(mostSerious(reported, ALIKE[size]), size)

  const others = reported.filter(
    // One cell has no room for a line of words as well as a number and its bar, unless something is wrong.
    (field) => field !== main && !(size === '1x1' && portions.has(field.id) && !severityOf(field))
  )
  const rest = mostSerious(others, ROOM[size])
  const numbers = rest.filter(({ id }) => !portions.has(id))
  const lines = rest.filter(({ id }) => portions.has(id))
  const body = arrange(main, numbers, size)
  if (!lines.length) return body
  return column(
    1,
    body,
    ...lines.map(({ id, of, label }): Part => ({
      is: 'portion',
      ...(wholes.has(id) ? { of: id } : { value: id, ...(of && { of }) }),
      ...(label && { label }),
      align: size === '2x1' ? 'start' : 'center'
    }))
  )
}

/** The main field, and the numbers beside it or under it. */
function arrange(main: Field, rest: readonly Field[], size: Size): Part {
  if (!rest.length)
    return column(1, ...(size === '1x2' ? leadTall(main) : lead(main, size === '2x1' ? 'start' : 'center')))

  // One cell holds two numbers, or one number and its bar or dial. The second number says more.
  if (size === '1x1')
    return column(
      1,
      ...(main.show === 'number' && (main.label || main.of) ? lead(main, 'center', 3) : [number(main, 'center', 3)]),
      // A word can go under its number, which then needs as much height as the main one.
      readings(rest, 'center', rest.some(({ label }) => label) ? 3 : 2)
    )

  const hasWords = rest.some((field) => field.label)
  if (size === '2x1') {
    // A dial is as wide as it is tall, so more of the width goes to words.
    const [first, second] = main.show === 'gauge' ? [2, 3] : hasWords ? [1, 1] : [3, 2]
    return row(1, column(first, ...lead(main, 'start')), column(second, readings(rest, 'end')))
  }

  // One cell is too narrow for two numbers side by side.
  if (size === '1x2') return column(1, ...leadTall(main, 2), readings(rest, 'center', rest.length))

  // A word and a number need the width, so up to three have a line each. One on its own sits under the main field.
  const columns = rest.length === 1 || (hasWords && rest.length < 4) ? 1 : 2
  return column(
    1,
    ...lead(main, 'center', main.show === 'gauge' ? 5 : 3),
    readings(rest, hasWords ? 'end' : 'center', Math.ceil(rest.length / columns), columns)
  )
}
