import { pathName } from '@/lib/names'
import type { Size } from '@/home/model'
import type { Part } from './tree'
import type { Direction, Kind, SlotDef } from './types'

/** One more line on a graph. Like a field, it has a path of its own or the person picks one. */
export interface GraphLine {
  id: string
  path?: string
  title?: string
  suggest?: string | string[]
}

/**
 * One thing a widget shows. A widget lists its fields, most important first, and says nothing about how they are laid
 * out. See "Fields" in docs/specs/widgets.md.
 */
export interface Field {
  id: string
  /**
   * How it is shown: its value as text, as text over a bar that fills, on a dial, as a switch that sets it, or as a
   * line over time. A bar, a dial, a switch and a graph are drawn for the main field, and any other is text.
   */
  show: 'number' | 'level' | 'gauge' | 'switch' | 'graph'
  /** Where its value is, below the widget's device. Without one the person picks it. */
  path?: string
  /** What to call it, where a name made from its path won't do. */
  title?: string
  /**
   * What its value is, such as "Oil", where the unit doesn't say. When one reading of a widget needs it, they all have
   * one. A bar and a dial are what the widget is about, so there it is only said to a screen reader.
   */
  label?: string
  kind?: Kind
  /** Paths offered first, where `*` stands for one part of a path. */
  suggest?: string | string[]
  /** Without it the widget shows as not set up. */
  required?: boolean
  /** The one thing to see at a glance. Without one, numbers matter alike, and any other widget leads with its first. */
  main?: boolean
  /** For a graph, how far back it goes, in seconds. */
  span?: number
  /** For a graph, the lines it draws besides its own, on the same axis. */
  lines?: GraphLine[]
}

/** How far back a graph goes when neither it nor the person says: an hour. */
export const DEFAULT_SPAN = 3600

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
        title,
        kind = show === 'switch' ? 'boolean' : 'number',
        suggest,
        required,
        span,
        lines
      }): [string, SlotDef][] => {
        const own: SlotDef = {
          title: title ?? pathName(path ?? id),
          kind,
          ...(path && { under: path }),
          ...(suggest && { suggest }),
          ...(required && { required }),
          ...((show === 'level' || show === 'gauge') && { scaled: true }),
          ...(show === 'gauge' && { dial: true }),
          ...(show === 'graph' && { span: span ?? DEFAULT_SPAN })
        }
        if (show === 'graph')
          return [
            [id, own],
            ...(lines ?? []).map((line): [string, SlotDef] => [
              line.id,
              {
                title: line.title ?? own.title,
                kind,
                with: id,
                ...(line.path && { under: line.path }),
                ...(line.suggest && { suggest: line.suggest })
              }
            ])
          ]
        return [[id, own]]
      }
    )
  )

const column = (grow: number, ...children: Part[]): Part => ({ is: 'stack', grow, children })

/** A widget's numbers, which are placed together. What `show` says is how the first is drawn, or that they are all alike. */
const figures = (show: Field['show'] | 'alike', numbers: readonly Field[]): Part => ({
  is: 'figures',
  show,
  children: numbers.map(({ id, label }) => ({ is: 'value', value: id, ...(label && { label }) }))
})

/** How many fields besides the main one stay readable at each size. */
const ROOM: Record<Size, number> = { '1x1': 1, '1x2': 1, '2x1': 2, '2x2': 4 }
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
  severity: (slot: string) => number = () => 0,
  /** For a graph, which way its time runs. */
  direction: Direction = 'horizontal'
): Part | undefined {
  const reported = fields.filter(({ id }) => !absent.has(id))
  const main = reported.find((field) => field.main) ?? reported[0]
  if (!main) return undefined
  if (main.show === 'graph') return graphed(main, size, absent, direction)
  const mostSerious = (from: Field[], count: number) => {
    const kept = [...from].sort((a, b) => severity(b.id) - severity(a.id)).slice(0, count)
    return from.filter((field) => kept.includes(field))
  }

  if (reported.length > 1 && fields.every((field) => field.show === 'number' && !field.main))
    return figures('alike', mostSerious(reported, ALIKE[size]))

  // A graph is drawn only where it leads.
  const others = reported.filter((field) => field !== main && field.show !== 'graph')
  const rest = mostSerious(others, ROOM[size])
  if (main.show === 'switch')
    return column(1, { is: 'switch', value: main.id, grow: 1 }, ...(rest.length ? [figures('alike', rest)] : []))
  return figures(main.show, [main, ...rest])
}

/**
 * A graph: its newest value as a number, a key to the other lines the boat reports, and the lines. One cell has no
 * room for the key, and the largest size has the lines' names where they end instead, unless they run up and would end
 * side by side.
 */
function graphed({ id, lines = [], span }: Field, size: Size, absent: ReadonlySet<string>, direction: Direction): Part {
  const shown = lines.flatMap((line) => (absent.has(line.id) ? [] : [line.id]))
  return {
    is: 'figures',
    show: 'graph',
    value: id,
    lines: shown,
    span,
    direction,
    hasKeys: shown.length > 0 && size !== '1x1' && (size !== '2x2' || direction === 'vertical'),
    children: [{ is: 'value', value: id }]
  }
}
