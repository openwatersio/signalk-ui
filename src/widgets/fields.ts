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
  /** Where its value is, below the widget's device. */
  path: string
  /** What to call it, where a name made from its path won't do. */
  title?: string
  /**
   * A word beside its value, such as "Oil", where the unit doesn't say what it is. A bar and a dial have no room for
   * one, so there it is only said to a screen reader.
   */
  label?: string
  kind?: Kind
  /** The one thing to see at a glance. Without one it is the first. */
  main?: boolean
}

/**
 * What the fields need from the boat, which is what someone can set in the widget's settings. The main one is first,
 * since a tap opens the first slot the boat reports.
 */
export const slotsOf = (fields: readonly Field[]): Record<string, SlotDef> =>
  Object.fromEntries(
    [...fields.filter(({ main }) => main), ...fields.filter(({ main }) => !main)].map(
      ({ id, show, path, title, kind = 'number' }) => [
        id,
        {
          title: title ?? pathName(path),
          kind,
          under: path,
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

/** A lesser field: its number, after its word when it has one. */
const reading = (field: Field, align: Align): Part =>
  field.label ? row(1, { is: 'label', text: field.label }, number(field, 'end')) : number(field, align)

/** The main field: a dial, a number over its bar, or a number over its word and unit. */
function lead({ id, show, label }: Field, align: Align, grow = 1): Part[] {
  if (show === 'gauge') return [{ is: 'gauge', value: id, grow }]
  if (show === 'number') return [{ is: 'value', value: id, grow, ...(label && { label }) }]
  return [
    { is: 'value', value: id, unit: 'inline', align, grow },
    { is: 'bar', value: id }
  ]
}

/** How many fields besides the main one stay readable at each size. */
const ROOM: Record<Size, number> = { '1x1': 1, '1x2': 2, '2x1': 2, '2x2': 4 }

/**
 * Lays a widget's fields out for a size: the main one with the most room, then as many of the rest as stay readable,
 * in their order. A field the boat doesn't report leaves no gap, and the next takes its place, the main one's too.
 * Where they don't all fit, the ones in the most serious state are kept.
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
  const others = reported.filter((field) => field !== main)
  const kept = [...others].sort((a, b) => severity(b.id) - severity(a.id)).slice(0, ROOM[size])
  const rest = others.filter((field) => kept.includes(field))

  if (!rest.length) return column(1, ...lead(main, size === '2x1' ? 'start' : 'center'))

  // One cell holds two numbers, or one number and its bar or dial. The second number says more.
  if (size === '1x1')
    return column(
      1,
      ...(main.show === 'number' && main.label ? lead(main, 'center', 3) : [number(main, 'center', 3)]),
      column(2, reading(rest[0]!, 'center'))
    )

  if (size === '2x1')
    return row(
      1,
      column(3, ...lead(main, 'start')),
      column(rest.some((field) => field.label) ? 3 : 2, ...rest.map((field) => reading(field, 'end')))
    )

  // One cell is too narrow for two numbers side by side.
  if (size === '1x2') return column(1, ...lead(main, 'center', 2), ...rest.map((field) => reading(field, 'center')))

  const isDial = main.show === 'gauge'
  // A word and a number need the width, so up to three have a line each.
  if (rest.length < 4 && rest.some((field) => field.label))
    return column(1, ...lead(main, 'center', isDial ? 5 : 3), ...rest.map((field) => reading(field, 'end')))

  // Two columns.
  const pairs = rest.flatMap((_, index) => (index % 2 ? [] : [rest.slice(index, index + 2)]))
  return column(
    1,
    ...lead(main, 'center', isDial ? 5 : 3),
    ...pairs.map(([left, right]) =>
      // One on its own sits under the main field, and an odd one at the end keeps to its column.
      row(1, reading(left!, rest.length > 1 ? 'start' : 'center'), ...(right ? [reading(right, 'end')] : []))
    )
  )
}
