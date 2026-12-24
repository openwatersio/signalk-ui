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

export const isAngle = (meta?: Pick<Meta, 'units'>) => meta?.units === 'rad'

/** Whether an angle is to one side of the boat or the other, which its range says by running either side of zero. */
export const hasSides = (meta?: Pick<Meta, 'units' | 'displayScale'>) =>
  isAngle(meta) && (meta?.displayScale?.lower ?? 0) < 0 && (meta?.displayScale?.upper ?? 0) > 0

/** The range of an angle that has none: all the way around. */
export const turnOf = (isSided: boolean): Range =>
  isSided ? { lower: -Math.PI, upper: Math.PI } : { lower: 0, upper: TURN }

/** A range no wider than a full turn, since a dial can't show more. */
export const withinTurn = ({ lower, upper }: Range): Range => ({ lower, upper: Math.min(upper, lower + TURN) })

/** The same angle within half a turn either way. Some devices report 350° for 10° to port. */
const signed = (angle: number) => (Math.abs(angle) > Math.PI ? Math.atan2(Math.sin(angle), Math.cos(angle)) : angle)

/**
 * Where an angle is in a range no wider than a turn, however the device counts. Outside it, that is the end on the
 * angle's own side of the boat, or for an angle without sides the nearest one.
 */
export function placeIn(angle: number, { lower, upper }: Range, isSided: boolean) {
  if (angle >= lower && angle <= upper) return angle
  const turned = angle - TURN * Math.floor((angle - lower) / TURN)
  if (turned <= upper) return turned
  if (isSided) return Math.max(lower, Math.min(upper, signed(angle)))
  return turned - upper < lower + TURN - turned ? upper : lower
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
  const angle = signed(value)
  const parts = read(Math.abs(angle))
  const hasSide = Number(parts.text) !== 0 && parts.text !== read(Math.PI).text
  return { ...parts, side: hasSide ? (angle > 0 ? 'starboard' : 'port') : undefined }
}
