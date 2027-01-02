import order from './builtin/index.json'
import { slotsOf } from './fields'
import type { WidgetType } from './types'

/** A type as its file has it. What it needs from the boat follows from its fields. */
type Definition = Omit<WidgetType, 'slots'> & Required<Pick<WidgetType, 'fields'>>

// The files are checked against widget.schema.json by a test, which is what makes them the types they are read as.
const files = import.meta.glob<Definition>('./builtin/*.json', { eager: true, import: 'default' })

/**
 * The widget types built into this UI, in the order they are offered. Each is a file in the format a plugin's would be,
 * which the iOS and Android apps read too. See "On the web, iOS and Android" in docs/specs/widgets.md.
 */
export const TYPES: WidgetType[] = order.map((id) => {
  const type = files[`./builtin/${id}.json`]
  if (!type) throw new Error(`builtin/index.json lists "${id}", which has no file.`)
  return { ...type, slots: slotsOf(type.fields) }
})

export const typeOf = (id: string) => TYPES.find((type) => type.id === id)
