import type { Meta } from './model'
import { convert, numberParts, type DisplayUnits } from './units'

/* Angles measured from the bow or the centerline, which people read as a size and a side: "5° port". */

export type Side = 'port' | 'starboard'

const SIGNED = String.raw`\+ve\b|-ve\b|\bpositive\b|\bnegative\b`
const SIDE = String.raw`\b(port|starboard)\b`
/** The few words between a sign and its side, as in "+ve is rudder to starboard". Others start another statement. */
const BETWEEN = String.raw`(?:\s+(?!(?:and|or|but|change|positive|negative|port|starboard)\b)[a-z]+){0,4}\s+`
/** "negative to port", "+port -starboard". */
const SIGN_FIRST = new RegExp(String.raw`(?:(${SIGNED})${BETWEEN}|((?<!\w)[+-]))${SIDE}`, 'gi')
/** "starboard is positive". */
const SIDE_FIRST = new RegExp(String.raw`${SIDE}(?:\s+(?:is|side|being)){0,2}\s+(${SIGNED})`, 'gi')
/** "positive to port or starboard, depending on how it is fitted". */
const EITHER_SIDE = /\b(port|starboard)\s*(and|or|and\/or|&|\/)\s*(port|starboard)\b/i
/** A direction over the ground has no side, whatever else its description mentions. */
const COMPASS = /\b(north|bearing|heading|compass)\b/i

const isMinus = (sign: string) => /^(-|neg)/i.test(sign)
const other = (side: Side): Side => (side === 'port' ? 'starboard' : 'port')

/** The side a description says positive is on, or undefined when it doesn't say. */
function sideIn(description: string): Side | 'unclear' | undefined {
  if (EITHER_SIDE.test(description)) return 'unclear'
  const said = new Set<Side>()
  const add = (sign: string, side: string) => {
    const at = side.toLowerCase() as Side
    said.add(isMinus(sign) ? other(at) : at)
  }
  for (const [, word, mark, side] of description.matchAll(SIGN_FIRST)) add(word ?? mark!, side!)
  for (const [, side, sign] of description.matchAll(SIDE_FIRST)) add(sign!, side!)
  return said.size > 1 || (said.size && COMPASS.test(description)) ? 'unclear' : [...said][0]
}

/**
 * The angles Signal K defines as positive to starboard, for a boat where someone rewrote the description. Anything else
 * needs a description that says so, since the wrong side is worse than none.
 */
const TO_STARBOARD = [
  /^environment\.wind\.angle(Apparent|True\w*)$/,
  /^steering\.rudderAngle(Target)?$/,
  /^navigation\.attitude\.roll$/,
  /^propulsion\.[^.]+\.drive\.thrustAngle$/,
  /^design\.keel\.angle$/
]

/** Autopilots report this one positive to starboard, but older versions of Signal K describe it the other way around. */
const DISPUTED = /^steering\.autopilot\.target\.windAngle\w+$/

/** The side positive is on, for an angle that has sides. Undefined when that isn't known, or its path and description disagree. */
export function positiveSide(path: string, meta?: Pick<Meta, 'units' | 'description'>): Side | undefined {
  if (meta?.units !== 'rad') return undefined
  // Anything can send metadata, so a description may not be text.
  const described = typeof meta.description === 'string' ? sideIn(meta.description) : undefined
  if (described === 'unclear' || (described === 'port' && DISPUTED.test(path))) return undefined
  if (!TO_STARBOARD.some((known) => known.test(path))) return described
  return described === 'port' ? undefined : 'starboard'
}

/** For an angle that Signal K has no preferred unit for. */
export const DEGREES: DisplayUnits = { formula: 'value * 180 / 3.141592653589793', symbol: '°', displayFormat: '0' }

/** An angle within half a turn either way. Some devices report 350° for 10° to port. */
export const turned = (angle: number) =>
  Math.abs(angle) > Math.PI ? Math.atan2(Math.sin(angle), Math.cos(angle)) : angle

/**
 * An angle as its size and its side. Dead ahead and dead astern have no side. One decimal is what Signal K uses for all
 * angles, bearings too, and reads as whole degrees here. Any other number of decimals is one somebody chose.
 */
export function angleParts(
  value: number,
  positive: Side,
  display?: DisplayUnits,
  decimals?: number
): { text: string; unit?: string; side?: Side } {
  const inUnits = display?.formula && convert(value, display.formula) !== undefined ? display : DEGREES
  const isUsual = /^(°|deg)$/.test(inUnits.symbol ?? '') && /^0?\.0$/.test(inUnits.displayFormat ?? '0.0')
  const read = (angle: number) => numberParts(angle, inUnits, 'rad', decimals ?? (isUsual ? 0 : undefined))
  const angle = turned(value)
  const parts = read(Math.abs(angle))
  const hasSide = Number(parts.text) !== 0 && parts.text !== read(Math.PI).text
  return { ...parts, side: hasSide ? (angle > 0 ? positive : other(positive)) : undefined }
}
