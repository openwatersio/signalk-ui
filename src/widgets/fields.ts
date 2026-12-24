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
  /** How it is shown: its value as text, or as text over a bar that fills when it is the main field. */
  show: 'number' | 'level'
  /** Where its value is, below the widget's device. */
  path: string
  /** What to call it, where a name made from its path won't do. */
  title?: string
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
        { title: title ?? pathName(path), kind, under: path, ...(show === 'level' && { scaled: true }) }
      ]
    )
  )

const column = (grow: number, ...children: Part[]): Part => ({ is: 'stack', grow, children })
const row = (grow: number, ...children: Part[]): Part => ({ is: 'stack', direction: 'row', grow, children })
const reading = ({ id }: Field, align: 'start' | 'center' | 'end', grow = 1): Part => ({
  is: 'value',
  value: id,
  unit: 'inline',
  align,
  grow
})

/** How many fields besides the main one stay readable at each size. */
const ROOM: Record<Size, number> = { '1x1': 1, '1x2': 2, '2x1': 2, '2x2': 4 }

/**
 * Lays a widget's fields out for a size: the main one with the most room, then as many of the rest as stay readable,
 * in their order. A field the boat doesn't report leaves no gap, and the next takes its place, the main one's too.
 */
export function layOut(fields: readonly Field[], size: Size, absent: ReadonlySet<string>): Part | undefined {
  const reported = fields.filter(({ id }) => !absent.has(id))
  const main = reported.find((field) => field.main) ?? reported[0]
  if (!main) return undefined
  const rest = reported.filter((field) => field !== main).slice(0, ROOM[size])
  const bar: Part[] = main.show === 'level' ? [{ is: 'bar', value: main.id }] : []

  // Alone it has the whole tile, and a unit has a line of its own.
  if (!rest.length)
    return bar.length
      ? column(1, reading(main, size === '2x1' ? 'start' : 'center'), ...bar)
      : { is: 'value', value: main.id }

  // One cell holds two numbers or a number and its bar. The second number says more.
  if (size === '1x1') return column(1, reading(main, 'center', 3), reading(rest[0]!, 'center', 2))

  if (size === '2x1')
    return row(1, column(3, reading(main, 'start'), ...bar), column(2, ...rest.map((field) => reading(field, 'end'))))

  // One cell is too narrow for two numbers side by side.
  if (size === '1x2')
    return column(1, reading(main, 'center', 2), ...bar, ...rest.map((field) => reading(field, 'center')))

  // In two columns. One that is on its own sits under the main field, and an odd one at the end keeps to its column.
  const pairs = rest.flatMap((_, index) => (index % 2 ? [] : [rest.slice(index, index + 2)]))
  return column(
    1,
    reading(main, 'center', 3),
    ...bar,
    ...pairs.map(([left, right]) =>
      row(1, reading(left!, rest.length > 1 ? 'start' : 'center'), ...(right ? [reading(right, 'end')] : []))
    )
  )
}
