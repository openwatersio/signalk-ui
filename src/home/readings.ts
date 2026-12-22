import type { Item } from '@/data/model'
import { formatNumber } from '@/data/units'

/** One thing worth a glance on Home: what it is, what it reads, and where on the Data page it comes from. */
export interface Glance {
  key: 'alert' | 'position' | 'speed' | 'course' | 'wind' | 'depth' | 'battery' | 'tide' | 'weather' | 'water' | 'fuel'
  label: string
  value: string
  /** A few more words, shown smaller. */
  detail?: string
  /** The Signal K path it is read from. */
  path?: string
  isUrgent?: boolean
}

type Data = ReadonlyMap<string, Item>

const number = (data: Data, path: string) => {
  const value = data.get(path)?.value
  return typeof value === 'number' ? value : undefined
}
const text = (data: Data, path: string) => {
  const value = data.get(path)?.value
  return typeof value === 'string' && value ? value : undefined
}
/** The first of the paths the boat reports a number for. */
const first = (data: Data, ...paths: string[]) => paths.find((path) => number(data, path) !== undefined)

/**
 * A number in the units the boat's owner chose for it, or in a sailor's usual ones where none is chosen: Signal K
 * stores meters a second, kelvin and radians, which nobody reads.
 */
function show(data: Data, path: string, usual: (value: number) => string) {
  const item = data.get(path)
  const value = number(data, path)
  if (value === undefined) return undefined
  return item?.meta?.displayUnits?.formula ? formatNumber(value, item.meta.displayUnits, item.meta.units) : usual(value)
}

const knots = (value: number) => `${(value * 1.943844).toFixed(1)} kn`
const meters = (value: number) => `${value.toFixed(1)} m`
const celsius = (value: number) => `${Math.round(value - 273.15)}°`
const percent = (value: number) => `${Math.round(value * 100)}%`
const bearing = (value: number) => `${String(Math.round((value * 180) / Math.PI + 360) % 360).padStart(3, '0')}°`

const POINTS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW']
/** The compass point a direction in radians is nearest to. */
export const compassPoint = (radians: number) =>
  POINTS[Math.round((((radians * 180) / Math.PI + 360) % 360) / 22.5) % 16]!

function degrees(value: number, positive: string, negative: string, width: number) {
  // Rounded as hundredths of a minute first, so 59.996′ carries into the next degree and never reads as 60.00′.
  const hundredths = Math.round(Math.abs(value) * 6000)
  const whole = Math.floor(hundredths / 6000)
  const minutes = ((hundredths % 6000) / 100).toFixed(2).padStart(5, '0')
  return `${String(whole).padStart(width, '0')}°${minutes}′ ${value < 0 ? negative : positive}`
}

const clock = (time: number) => new Date(time).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

function hours(seconds: number) {
  const value = seconds / 3600
  return value >= 48
    ? `${Math.round(value / 24)} days left`
    : value >= 1
      ? `${Math.round(value)} h left`
      : 'under 1 h left'
}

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
  const course = number(data, 'navigation.courseOverGroundTrue')
  return [state ?? 'Under way', speed, course === undefined ? undefined : bearing(course)].filter(Boolean).join(' · ')
}

function alert(data: Data): Glance | undefined {
  for (const state of ['emergency', 'alarm', 'warn', 'alert']) {
    for (const item of data.values()) {
      const value = item.value as { state?: unknown; message?: unknown } | null
      if (item.path.startsWith('notifications.') && value?.state === state)
        return {
          key: 'alert',
          label: state === 'warn' || state === 'alert' ? 'Warning' : 'Alarm',
          value: typeof value.message === 'string' && value.message ? value.message : item.path.slice(14),
          path: item.path,
          isUrgent: true
        }
    }
  }
  return undefined
}

function position(data: Data): Glance | undefined {
  const value = data.get('navigation.position')?.value as { latitude?: unknown; longitude?: unknown } | null
  if (typeof value?.latitude !== 'number' || typeof value.longitude !== 'number') return undefined
  return {
    key: 'position',
    label: 'Position',
    value: degrees(value.latitude, 'N', 'S', 2),
    detail: degrees(value.longitude, 'E', 'W', 3),
    path: 'navigation.position'
  }
}

function wind(data: Data): Glance | undefined {
  const WIND = 'environment.wind'
  const path = first(data, `${WIND}.speedTrue`, `${WIND}.speedOverGround`, `${WIND}.speedApparent`)
  if (!path) return undefined
  const from = number(data, `${WIND}.directionTrue`)
  // Apparent wind has no compass direction, and is named for what it is so it isn't read as the true wind.
  const isApparent = path.endsWith('Apparent')
  return {
    key: 'wind',
    label: isApparent ? 'Apparent wind' : 'Wind',
    value: show(data, path, knots)!,
    detail: isApparent || from === undefined ? undefined : compassPoint(from),
    path
  }
}

function depth(data: Data): Glance | undefined {
  const DEPTH = 'environment.depth'
  const path = first(data, `${DEPTH}.belowSurface`, `${DEPTH}.belowTransducer`, `${DEPTH}.belowKeel`)
  if (!path) return undefined
  const detail = path.endsWith('Keel') ? 'below keel' : path.endsWith('Transducer') ? 'below transducer' : undefined
  return { key: 'depth', label: 'Depth', value: show(data, path, meters)!, detail, path }
}

function battery(data: Data): Glance | undefined {
  const charged = [...data.keys()].filter((path) =>
    /^electrical\.batteries\.[^.]+\.capacity\.stateOfCharge$/.test(path)
  )
  // The house bank is the one a boat lives on. Without one by that name, the first is as good as any.
  const path =
    charged.find((each) => /\.house\./i.test(each) && number(data, each) !== undefined) ?? first(data, ...charged)
  if (!path) return undefined
  const left = number(data, path.replace('stateOfCharge', 'timeRemaining'))
  return {
    key: 'battery',
    label: 'Battery',
    value: percent(number(data, path)!),
    detail: left === undefined ? undefined : hours(left),
    path
  }
}

function tide(data: Data, now: number): Glance | undefined {
  const state = text(data, 'environment.tide.state')
  const turns = (['High', 'Low'] as const)
    .map((turn) => ({ turn, time: Date.parse(text(data, `environment.tide.time${turn}`) ?? '') }))
    .filter(({ time }) => time > now)
    .sort((a, b) => a.time - b.time)
  const next = turns[0]
  if (!state && !next) return undefined
  return {
    key: 'tide',
    label: 'Tide',
    value: state ? state[0]!.toUpperCase() + state.slice(1) : `${next!.turn} ${clock(next!.time)}`,
    detail: state && next ? `${next.turn.toLowerCase()} ${clock(next.time)}` : undefined,
    path: 'environment.tide.state'
  }
}

function weather(data: Data): Glance | undefined {
  const path = first(data, 'environment.outside.temperature', 'environment.forecast.temperature')
  const sky = text(data, 'environment.forecast.description')
  if (!path && !sky) return undefined
  const temperature = path && show(data, path, celsius)
  return {
    key: 'weather',
    label: 'Weather',
    value: temperature ?? sky![0]!.toUpperCase() + sky!.slice(1),
    detail: temperature ? sky : undefined,
    path: path ?? 'environment.forecast.description'
  }
}

/** How full the tanks of one kind are, taken together. */
function tanks(data: Data, kind: 'freshWater' | 'fuel', key: 'water' | 'fuel', label: string): Glance | undefined {
  const levels = [...data.keys()].filter((path) => path.startsWith(`tanks.${kind}.`) && path.endsWith('.currentLevel'))
  const values = levels.map((path) => number(data, path)).filter((value) => value !== undefined)
  if (!values.length) return undefined
  return {
    key,
    label,
    value: percent(values.reduce((sum, value) => sum + value, 0) / values.length),
    detail: values.length > 1 ? `${values.length} tanks` : undefined,
    path: levels[0]!.slice(0, levels[0]!.lastIndexOf('.', levels[0]!.lastIndexOf('.') - 1))
  }
}

function underway(data: Data): Glance[] {
  const speed = show(data, 'navigation.speedOverGround', knots)
  const course = number(data, 'navigation.courseOverGroundTrue')
  const heading = number(data, 'navigation.headingTrue') ?? number(data, 'navigation.headingMagnetic')
  return [
    speed && {
      key: 'speed' as const,
      label: 'Speed',
      value: speed,
      detail: 'over ground',
      path: 'navigation.speedOverGround'
    },
    course !== undefined && {
      key: 'course' as const,
      label: 'Course',
      value: bearing(course),
      detail: heading === undefined ? undefined : `heading ${bearing(heading)}`,
      path: 'navigation.courseOverGroundTrue'
    }
  ].filter((glance) => !!glance)
}

const MOST = 8

/**
 * What to show on Home, most pressing first, from whatever the boat reports. Under way it leads with how the boat is
 * moving, and at rest with where it is and what is around it.
 */
export function glances(items: readonly Item[], now = Date.now()): Glance[] {
  const data = new Map(items.map((item) => [item.path, item]))
  const around = [wind(data), depth(data)]
  const aboard = [battery(data), tanks(data, 'freshWater', 'water', 'Water'), tanks(data, 'fuel', 'fuel', 'Fuel')]
  const all = isUnderway(data)
    ? [alert(data), ...underway(data), ...around, position(data), ...aboard, tide(data, now), weather(data)]
    : [alert(data), position(data), ...around, tide(data, now), weather(data), ...aboard]
  return all.filter((glance) => !!glance).slice(0, MOST)
}

/** The status line for Home, from the same data. */
export const status = (items: readonly Item[]) => statusOf(new Map(items.map((item) => [item.path, item])))
