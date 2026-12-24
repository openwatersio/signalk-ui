import type { Meta } from './model'
import { convert, numberParts, type DisplayUnits } from './units'

/* Angles measured from the bow or the centerline, which people read as a size and a side. Negative is to port. */

export type Side = 'port' | 'starboard'

export interface Range {
  lower: number
  upper: number
}

const TURN = 2 * Math.PI

/** The angles Signal K measures from the bow or the centerline, with negative to port. */
const RELATIVE = [
  /^environment\.wind\.angle(Apparent|True\w*)$/,
  /^steering\.rudderAngle(Target)?$/,
  /^steering\.autopilot\.target\.windAngle\w+$/,
  /^navigation\.attitude\.roll$/,
  /^propulsion\.[^.]+\.drive\.thrustAngle$/,
  /^design\.keel\.angle$/
]

/** What a sign means something else for, whatever its range: up and down, a compass direction, or a side Signal K leaves open. */
const NOT_SIDES = /pitch|trim|yaw|leeway|heading|course|bearing|direction|variation|deviation/i

const isAngle = (meta?: Pick<Meta, 'units'>) => meta?.units === 'rad'

const spansZero = (range?: { lower?: number; upper?: number }) => (range?.lower ?? 0) < 0 && (range?.upper ?? 0) > 0

/** Whether an angle is to one side or the other of the boat: one Signal K defines so, or one with a range either side of zero. */
export const isRelative = (path: string, meta?: Pick<Meta, 'units' | 'displayScale'>, range?: Range) =>
  isAngle(meta) &&
  (RELATIVE.some((known) => known.test(path)) || (spansZero(range ?? meta?.displayScale) && !NOT_SIDES.test(path)))

/** As far as most rudders turn. Signal K has no range for one. */
const RUDDER: Range = { lower: (-35 * Math.PI) / 180, upper: (35 * Math.PI) / 180 }
const isRudder = (path: string) => /^steering\.rudderAngle(Target)?$/.test(path)

/** The range of an angle that comes with none: a full turn, except for a rudder. */
export function angleRange(path: string, meta?: Pick<Meta, 'units' | 'displayScale'>): Range | undefined {
  if (!isAngle(meta)) return undefined
  if (isRudder(path)) return RUDDER
  return isRelative(path, meta) ? { lower: -Math.PI, upper: Math.PI } : { lower: 0, upper: TURN }
}

/** Where zero is on an angle's dial. A rudder is at the stern, so its zero is at the bottom. */
export type Zero = 'top' | 'bottom'
export const zeroOf = (path: string): Zero => (isRudder(path) ? 'bottom' : 'top')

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
