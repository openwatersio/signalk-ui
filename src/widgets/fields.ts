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
   * How it is shown: its value as text, as text over a bar that fills, or on a dial. A bar and a dial are drawn for the
   * main field, and any other is text.
   */
  show: 'number' | 'level' | 'gauge'
  /** Where its value is, below the widget's device. Left out, the person picks it. */
  path?: string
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
}

/**
 * What the fields need from the boat, which is what someone can set in the widget's settings. The main one is first,
 * since a tap opens the first slot the boat reports.
 */
export const slotsOf = (fields: readonly Field[]): Record<string, SlotDef> =>
  Object.fromEntries(
    [...fields.filter(({ main }) => main), ...fields.filter(({ main }) => !main)].map(
      ({ id, show, path, title, kind = 'number', suggest, required }) => [
        id,
        {
          title: title ?? pathName(path ?? id),
          kind,
          ...(path && { under: path }),
          ...(suggest && { suggest }),
          ...(required && { required }),
          ...(show !== 'number' && { scaled: true }),
          ...(show === 'gauge' && { dial: true })
        }
      ]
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
    // A second column ends at the tile's edge, as a number after a word does.
    ...number(field, field.label || (columns > 1 && index % columns) ? 'end' : align),
    ...(field.label && { label: field.label })
  }))
})

/** The main field: a dial, a number over its bar, or a number over its word and unit. */
function lead({ id, show, label }: Field, align: Align, grow = 1): Part[] {
  if (show === 'gauge') return [{ is: 'gauge', value: id, grow }]
  if (show === 'number') return [{ is: 'value', value: id, grow, ...(label && { label }) }]
  return [
    { is: 'value', value: id, unit: 'inline', align, grow },
    { is: 'bar', value: id }
  ]
}

/** Fields that matter alike, in numbers of one size: side by side where the tile is wide, and under each other where it isn't. */
function alike(fields: readonly Field[], size: Size): Part {
  if (size === '1x1' || size === '1x2') return column(1, readings(fields, 'center'))
  const columns = size === '2x1' ? fields.length : fields.length > 2 ? 2 : 1
  return column(1, { ...readings(fields, 'center', 1, columns), unit: 'below' })
}

/** How many fields besides the main one stay readable at each size. */
const ROOM: Record<Size, number> = { '1x1': 1, '1x2': 2, '2x1': 2, '2x2': 4 }
/** How many stay large at each size when none is the main one. */
const ALIKE: Record<Size, number> = { '1x1': 2, '1x2': 3, '2x1': 2, '2x2': 4 }

/**
 * Lays a widget's fields out for a size: the main one with the most room, then as many of the rest as stay readable,
 * in their order. A field the boat doesn't report leaves no gap, and the next takes its place, the main one's too.
 * Where they don't all fit, the ones in the most serious state are kept. Numbers with no main one among them share the
 * room equally.
 */
export function layOut(
  fields: readonly Field[],
  size: Size,
  absent: ReadonlySet<string>,
  /** How serious a field's state is, and 0 when nothing is wrong. */
  severity: (id: string) => number = () => 0
): Part | undefined {
  const reported = fields.filter(({ id }) => !absent.has(id))
  const main = reported.find((field) => field.main) ?? reported[0]
  if (!main) return undefined
  const mostSerious = (from: Field[], count: number) => {
    const kept = [...from].sort((a, b) => severity(b.id) - severity(a.id)).slice(0, count)
    return from.filter((field) => kept.includes(field))
  }

  if (reported.length > 1 && fields.every((field) => field.show === 'number' && !field.main))
    return alike(mostSerious(reported, ALIKE[size]), size)

  const rest = mostSerious(
    reported.filter((field) => field !== main),
    ROOM[size]
  )
  if (!rest.length) return column(1, ...lead(main, size === '2x1' ? 'start' : 'center'))

  // One cell holds two numbers, or one number and its bar or dial. The second number says more.
  if (size === '1x1')
    return column(
      1,
      ...(main.show === 'number' && main.label ? lead(main, 'center', 3) : [number(main, 'center', 3)]),
      readings(rest, 'center', 2)
    )

  const hasWords = rest.some((field) => field.label)
  if (size === '2x1') {
    // A dial is as wide as it is tall, so more of the width goes to words.
    const [first, second] = main.show === 'gauge' ? [2, 3] : hasWords ? [1, 1] : [3, 2]
    return row(1, column(first, ...lead(main, 'start')), readings(rest, 'end', second))
  }

  // One cell is too narrow for two numbers side by side.
  if (size === '1x2') return column(1, ...lead(main, 'center', 2), readings(rest, 'center', rest.length))

  // A word and a number need the width, so up to three have a line each. One on its own sits under the main field.
  const columns = rest.length === 1 || (hasWords && rest.length < 4) ? 1 : 2
  return column(
    1,
    ...lead(main, 'center', main.show === 'gauge' ? 5 : 3),
    readings(rest, columns > 1 ? 'start' : hasWords ? 'end' : 'center', Math.ceil(rest.length / columns), columns)
  )
}
