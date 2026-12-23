import { pathName } from '@/lib/names'
import type { Item } from './model'

/**
 * What instruments call the common values, by path, where `*` stands for one part of it. Only names a sailor knows
 * on sight are here: a code nobody recognizes says less than a name cut short. The server names these only in the
 * prose of a description.
 */
const ABBREVIATIONS: Record<string, string> = {
  'navigation.speedOverGround': 'SOG',
  'navigation.speedThroughWater': 'STW',
  'navigation.courseOverGroundTrue': 'COG',
  'navigation.courseOverGroundMagnetic': 'COG M',
  'navigation.headingTrue': 'HDG',
  'navigation.headingMagnetic': 'HDM',
  'navigation.magneticVariation': 'VAR',
  'navigation.magneticDeviation': 'DEV',
  'navigation.rateOfTurn': 'ROT',
  'navigation.log': 'LOG',
  'navigation.trip.log': 'TRIP',
  'navigation.gnss.horizontalDilution': 'HDOP',
  'navigation.course.calcValues.crossTrackError': 'XTE',
  'navigation.course.calcValues.distance': 'DTW',
  'navigation.course.calcValues.bearingTrue': 'BRG',
  'navigation.course.calcValues.bearingMagnetic': 'BRG M',
  'navigation.course.calcValues.velocityMadeGood': 'VMC',
  'navigation.course.calcValues.timeToGo': 'TTG',
  'navigation.course.calcValues.estimatedTimeOfArrival': 'ETA',
  'performance.velocityMadeGood': 'VMG',
  'performance.velocityMadeGoodToWaypoint': 'VMC',
  'environment.wind.angleApparent': 'AWA',
  'environment.wind.speedApparent': 'AWS',
  'environment.wind.angleTrueWater': 'TWA',
  'environment.wind.speedTrue': 'TWS',
  'environment.wind.directionTrue': 'TWD',
  'environment.wind.directionMagnetic': 'TWD M',
  'environment.wind.gust': 'GUST',
  'environment.depth.belowTransducer': 'DBT',
  'environment.depth.belowKeel': 'DBK',
  'environment.depth.belowSurface': 'DBS',
  'environment.current.setTrue': 'SET',
  'environment.current.drift': 'DRIFT',
  'environment.outside.pressure': 'BARO',
  'design.length': 'LOA',
  'propulsion.*.revolutions': 'RPM',
  'propulsion.*.exhaustTemperature': 'EGT',
  'electrical.batteries.*.capacity.stateOfCharge': 'SOC'
}

const PATTERNS = Object.entries(ABBREVIATIONS)
  .filter(([path]) => path.includes('*'))
  .map(([path, short]) => [new RegExp(`^${path.replaceAll('.', '\\.').replaceAll('*', '([^.]+)')}$`), short] as const)

/** Which of several the value belongs to goes with its short name, so two engines aren't both "RPM". */
function ofInstance(path: string) {
  for (const [pattern, short] of PATTERNS) {
    const instance = pattern.exec(path)?.[1]
    if (instance) return `${pathName(instance)} ${short}`
  }
}

/** A value's short name: the one set for it, then the usual one for its path, then one its description gives. */
export function shortName(item: Pick<Item, 'path' | 'meta'>): string | undefined {
  return (
    item.meta?.shortName ||
    ABBREVIATIONS[item.path] ||
    ofInstance(item.path) ||
    item.meta?.description?.match(/Commonly abbreviated ([A-Z]{2,5})\b/)?.[1]
  )
}
