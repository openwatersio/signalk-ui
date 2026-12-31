import type { Size } from '@/home/model'
import { typeOf } from '@/widgets/catalog'
import { layOut } from '@/widgets/fields'
import { severityOf, type State } from '@/widgets/slots'
import { slotsIn } from '@/widgets/tree'

/** One case of test/contract/widgets.json. */
export interface FieldsCase {
  name: string
  widget: string
  size: Size
  reported: string[]
  states?: Record<string, State>
  shows: string[]
  main?: string
}

/** The first value drawn, unless it is one of several that are all alike. */
function mainOf(part: unknown): string | undefined {
  if (!part || typeof part !== 'object') return undefined
  const { is, show, value, children } = part as { is?: string; show?: string; value?: unknown; children?: unknown[] }
  if (is === 'portion' || show === 'alike') return undefined
  if (typeof value === 'string') return value
  for (const child of children ?? []) {
    const found = mainOf(child)
    if (found) return found
  }
  return undefined
}

/** What this UI draws for a case: the values, in the order they are drawn, and the one that leads. */
export function drawn({
  widget,
  size,
  reported,
  states = {}
}: Pick<FieldsCase, 'widget' | 'size' | 'reported' | 'states'>) {
  const type = typeOf(widget)
  if (!type?.fields) throw new Error(`No built-in widget is called "${widget}".`)
  // As Home has it: a value the widget can't do without is drawn with nothing in it, and any other is left out.
  const absent = new Set(
    Object.entries(type.slots).flatMap(([slot, { required }]) => (required || reported.includes(slot) ? [] : [slot]))
  )
  const body = layOut(type.fields, size, absent, (slot) => severityOf(states[slot]))
  const main = mainOf(body)
  return { shows: slotsIn(body), ...(main && { main }) }
}
