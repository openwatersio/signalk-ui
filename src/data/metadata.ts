import defaults from './metadata.json'
import type { Meta } from './model'
import { isFormatChosen, type DisplayUnits } from './units'

const isWild = (path: string) => path.includes('*')
const entries = Object.entries(defaults as Record<string, Meta>)
const exact = new Map(entries.filter(([path]) => !isWild(path)))
const wild = entries.filter(([path]) => isWild(path)).map(([path, meta]) => ({ parts: path.split('.'), meta }))

/** What this UI says about a value where Signal K says nothing. A `*` in metadata.json stands for one part of a path. */
export function defaultMeta(path: string): Meta | undefined {
  const parts = path.split('.')
  return (
    exact.get(path) ??
    wild.find(
      (each) => each.parts.length === parts.length && each.parts.every((part, i) => part === '*' || part === parts[i])
    )?.meta
  )
}

/** The server sends an open end as null, which says no more than leaving it out. */
const said = (fields?: object | null) =>
  Object.fromEntries(Object.entries(fields ?? {}).filter(([, value]) => value != null))

/** A default number of decimals is for one unit, and only for a value whose decimals nobody chose. */
export function withDefaultFormat(path: string, display: DisplayUnits | undefined): DisplayUnits | undefined {
  const base = defaultMeta(path)?.displayUnits
  if (!display || !base || display.targetUnit !== base.targetUnit || isFormatChosen(display)) return display
  return { ...display, displayFormat: base.displayFormat }
}

/** A value's metadata with the gaps filled from the defaults. Whatever Signal K says wins. */
export function withDefaults<T extends Partial<Meta>>(path: string, meta: T | undefined): T | undefined {
  const base = defaultMeta(path)
  if (!base) return meta
  return {
    ...base,
    ...said(meta),
    displayUnits: withDefaultFormat(path, meta?.displayUnits),
    displayScale: { ...base.displayScale, ...said(meta?.displayScale) }
  } as unknown as T
}
