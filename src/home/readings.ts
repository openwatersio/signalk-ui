import { withDefaults } from '@/data/metadata'
import type { Item } from '@/data/model'
import { formatNumber } from '@/data/units'

type Data = ReadonlyMap<string, Item>

const number = (data: Data, path: string) => {
  const value = data.get(path)?.value
  return typeof value === 'number' ? value : undefined
}
const text = (data: Data, path: string) => {
  const value = data.get(path)?.value
  return typeof value === 'string' && value ? value : undefined
}

/**
 * A number in the units the boat's owner chose for it, or in a sailor's usual ones where none is chosen: Signal K
 * stores meters a second, kelvin and radians, which nobody reads.
 */
function show(data: Data, path: string, usual: (value: number) => string) {
  const item = data.get(path)
  const value = number(data, path)
  if (value === undefined) return undefined
  const meta = withDefaults(path, item?.meta)
  return meta?.displayUnits?.formula ? formatNumber(value, meta.displayUnits, meta.units) : usual(value)
}

const knots = (value: number) => `${(value * 1.943844).toFixed(1)} kn`
const bearing = (value: number) => `${String(Math.round((value * 180) / Math.PI + 360) % 360).padStart(3, '0')}°`

const NOT_UNDERWAY = new Set(['anchored', 'moored', 'aground', 'not-under-way'])
const STATES: Record<string, string> = {
  anchored: 'At anchor',
  moored: 'Moored',
  sailing: 'Sailing',
  motoring: 'Motoring',
  aground: 'Aground',
  'not-under-way': 'Not under way',
  fishing: 'Fishing'
}

/** Under way, by what the boat says it is doing, or by its speed when it doesn't say. */
export function isUnderway(data: Data) {
  const state = text(data, 'navigation.state')?.toLowerCase()
  if (state && STATES[state]) return !NOT_UNDERWAY.has(state)
  return (number(data, 'navigation.speedOverGround') ?? 0) > 0.5
}

/** What the boat is doing, in a few words, with its speed and course when it is moving. */
export function statusOf(data: Data) {
  const state = STATES[text(data, 'navigation.state')?.toLowerCase() ?? '']
  if (!isUnderway(data)) return state
  const speed = show(data, 'navigation.speedOverGround', knots)
  // A course is said with three digits.
  const course = show(data, 'navigation.courseOverGroundTrue', bearing)?.replace(/^\d{1,2}(?=°$)/, (n) =>
    n.padStart(3, '0')
  )
  return [state ?? 'Under way', speed, course].filter(Boolean).join(' · ')
}

/** The status line for Home. */
export const status = (items: readonly Item[]) => statusOf(new Map(items.map((item) => [item.path, item])))
