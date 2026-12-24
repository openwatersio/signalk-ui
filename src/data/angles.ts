import type { Meta } from './model'
import { convert, numberParts, type DisplayUnits } from './units'

/* Angles measured from the bow or the centerline, which people read as a size and a side. Negative is to port. */

export type Side = 'port' | 'starboard'

export interface Range {
  lower: number
  upper: number
}

const TURN = 2 * Math.PI

/** Where zero is on an angle's dial. */
export type Zero = 'top' | 'bottom'

/** What this UI needs to know about an angle that its metadata doesn't say. */
interface AngleFacts {
  /** It is to one side of the boat or the other, with negative to port. */
  hasSide?: boolean
  range?: Range
  zero?: Zero
}

const RUDDER: AngleFacts = {
  hasSide: true,
  range: { lower: (-35 * Math.PI) / 180, upper: (35 * Math.PI) / 180 },
  zero: 'bottom'
}

/**
 * HACK: paths don't belong in code. These stand in for metadata the server doesn't have, and a path that isn't here
 * has only its range to go by. Remove both lists once metadata says which way an angle is positive. What it needs is in
 * docs/server-issues.md, under "Nothing says which angles have a side".
 */
const FACTS_BY_PATH: [RegExp, AngleFacts][] = [
  [/^steering\.rudderAngle(Target)?$/, RUDDER],
  [/^environment\.wind\.angle(Apparent|True\w*)$/, { hasSide: true }],
  [/^steering\.autopilot\.target\.windAngle\w+$/, { hasSide: true }],
  [/^navigation\.attitude\.roll$/, { hasSide: true }],
  [/^propulsion\.[^.]+\.drive\.thrustAngle$/, { hasSide: true }],
  [/^design\.keel\.angle$/, { hasSide: true }]
]
/** HACK: as above. A sign means something else for these: up and down, a compass direction, or a side left open. */
const SIDELESS_NAMES = /pitch|trim|yaw|leeway|heading|course|bearing|direction|variation|deviation/i

const factsAbout = (path: string): AngleFacts => {
  const known = FACTS_BY_PATH.find(([pattern]) => pattern.test(path))
  return known ? known[1] : SIDELESS_NAMES.test(path) ? { hasSide: false } : {}
}

const isAngle = (meta?: Pick<Meta, 'units'>) => meta?.units === 'rad'

const spansZero = (range?: { lower?: number; upper?: number }) => (range?.lower ?? 0) < 0 && (range?.upper ?? 0) > 0

/** Whether an angle is to one side of the boat or the other. When nothing says, a range either side of zero does. */
export const isRelative = (path: string, meta?: Pick<Meta, 'units' | 'displayScale'>, range?: Range) =>
  isAngle(meta) && (factsAbout(path).hasSide ?? spansZero(range ?? meta?.displayScale))

/** The range of an angle whose metadata has none, which is a full turn when nothing says otherwise. */
export function angleRange(path: string, meta?: Pick<Meta, 'units' | 'displayScale'>): Range | undefined {
  if (!isAngle(meta)) return undefined
  return (
    factsAbout(path).range ?? (isRelative(path, meta) ? { lower: -Math.PI, upper: Math.PI } : { lower: 0, upper: TURN })
  )
}

export const zeroOf = (path: string): Zero => factsAbout(path).zero ?? 'top'

/** The same angle, within half a turn of the middle of a range. Some devices report 350° for 10° to port. */
export function turnedInto(angle: number, { lower, upper }: Range) {
  const start = (lower + upper) / 2 - Math.PI
  // Left alone where it can be, since the sum isn't exact.
  return angle >= start && angle <= start + TURN ? angle : angle - TURN * Math.floor((angle - start) / TURN)
}

/** For an angle that Signal K has no preferred unit for. */
export const DEGREES: DisplayUnits = { formula: 'value * 180 / 3.141592653589793', symbol: '°', displayFormat: '0' }

/**
 * An angle as its size and its side. Dead ahead and dead astern have no side. One decimal is what Signal K uses for all
 * angles, bearings too, and reads as whole degrees here. Any other number of decimals is one somebody chose.
 */
export function angleParts(
  value: number,
  display?: DisplayUnits,
  decimals?: number
): { text: string; unit?: string; side?: Side } {
  const inUnits = display?.formula && convert(value, display.formula) !== undefined ? display : DEGREES
  const isUsual = /^(°|deg)$/.test(inUnits.symbol ?? '') && /^0?\.0$/.test(inUnits.displayFormat ?? '0.0')
  const read = (angle: number) => numberParts(angle, inUnits, 'rad', decimals ?? (isUsual ? 0 : undefined))
  const angle = turnedInto(value, { lower: -Math.PI, upper: Math.PI })
  const parts = read(Math.abs(angle))
  const hasSide = Number(parts.text) !== 0 && parts.text !== read(Math.PI).text
  return { ...parts, side: hasSide ? (angle > 0 ? 'starboard' : 'port') : undefined }
}
