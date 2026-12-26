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

/**
 * Decimals for a unit, whatever value it is for. Every preset that comes with Signal K shows volts, amps and watts with
 * two, which is more than their instruments read to. See docs/server-issues.md.
 */
const BY_UNIT: Record<string, { stock: RegExp; displayFormat: string }> = {
  V: { stock: /^0?\.00$/, displayFormat: '0.0' },
  A: { stock: /^0?\.00$/, displayFormat: '0.0' },
  W: { stock: /^0?\.00$/, displayFormat: '0' }
}

/** A default number of decimals is for one unit, and only for a value whose decimals nobody chose. */
export function withDefaultFormat(path: string, display: DisplayUnits | undefined): DisplayUnits | undefined {
  if (!display) return display
  const base = defaultMeta(path)?.displayUnits
  if (base && display.targetUnit === base.targetUnit)
    return isFormatChosen(display) ? display : { ...display, displayFormat: base.displayFormat }
  const unit = display.targetUnit === undefined ? undefined : BY_UNIT[display.targetUnit]
  return !unit || isFormatChosen(display, unit.stock) ? display : { ...display, displayFormat: unit.displayFormat }
}

/** A value's metadata with the gaps filled from the defaults. Whatever Signal K says wins. */
export function withDefaults<T extends Partial<Meta>>(path: string, meta: T | undefined): T | undefined {
  const base = defaultMeta(path)
  if (!base) {
    const displayUnits = withDefaultFormat(path, meta?.displayUnits)
    return displayUnits === meta?.displayUnits ? meta : ({ ...meta, displayUnits } as T)
  }
  return {
    ...base,
    ...said(meta),
    displayUnits: withDefaultFormat(path, meta?.displayUnits),
    displayScale: { ...base.displayScale, ...said(meta?.displayScale) }
  } as unknown as T
}
