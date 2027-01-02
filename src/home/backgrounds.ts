import { createContext, useContext, useEffect, useSyncExternalStore } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useLocation, useSearchParams } from 'react-router'
import type { Look } from '@/app/look'
import { isInPhoneApp } from '@/app/phoneApp'
import { useLook } from '@/app/theme'
import { useNow } from '@/data/useBoatData'
import { isDashboard } from './dashboards'
import type { Background } from './layout'
import { useLayout } from './useLayout'

/** What a photo shows, and so what the boat's conditions are matched against. */
export interface Scene {
  sky: 'clear' | 'cloud' | 'overcast' | 'rain' | 'storm' | 'fog'
  light: 'dawn' | 'day' | 'golden' | 'dusk' | 'night'
  sea: 'glassy' | 'calm' | 'breezy' | 'heavy'
  activity: 'anchored' | 'docked' | 'sailing' | 'motoring' | 'none'
  setting: 'ocean' | 'coast' | 'tropical' | 'highlatitude' | 'harbor' | 'inland'
  moon: 'full' | 'stars' | 'none'
}

export interface Photo extends Scene {
  id: number
  /** How bright the photo is, from 0 for black to 1 for white. */
  brightness: number
  /** The photo's average color, shown until it loads and when it can't. */
  color: string
  by: string
  url: string
  /** The boat already has the photo, so it shows without the internet. */
  kept?: boolean
}

/** What the boat knows about where it is and what it is in. Anything it doesn't know is left out. */
export type Conditions = Partial<Scene>

// How much each part of a scene counts. The sky and the light are what a glance out of the hatch shows.
const WEIGHTS: Record<keyof Scene, number> = { sky: 4, light: 4, sea: 2, activity: 2, setting: 1, moon: 1 }

// Scenes close enough to pass for one another, for half the credit.
const NEAR: { [Key in keyof Scene]?: [Scene[Key], Scene[Key]][] } = {
  sky: [
    ['clear', 'cloud'],
    ['cloud', 'overcast'],
    ['overcast', 'fog'],
    ['overcast', 'rain'],
    ['rain', 'storm']
  ],
  light: [
    ['dawn', 'golden'],
    ['golden', 'dusk'],
    ['dawn', 'dusk'],
    ['dusk', 'night']
  ],
  sea: [
    ['glassy', 'calm'],
    ['calm', 'breezy'],
    ['breezy', 'heavy']
  ],
  activity: [
    ['anchored', 'docked'],
    ['sailing', 'motoring']
  ],
  setting: [
    ['ocean', 'coast'],
    ['coast', 'harbor'],
    ['coast', 'tropical'],
    ['coast', 'highlatitude']
  ]
}

/** How well a photo fits the conditions. Only what the boat knows is counted. */
export function fit(photo: Scene, conditions: Conditions) {
  let score = 0
  for (const key of Object.keys(WEIGHTS) as (keyof Scene)[]) {
    const wanted = conditions[key]
    if (wanted === undefined) continue
    const pairs = (NEAR[key] ?? []) as [string, string][]
    if (photo[key] === wanted) score += WEIGHTS[key]
    else if (pairs.some(([a, b]) => (a === wanted && b === photo[key]) || (b === wanted && a === photo[key])))
      score += WEIGHTS[key] / 2
  }
  return score
}

// As bright as a photo may be after dark, as a share of full white.
const NIGHT_LIMIT = 0.2
// Photos this close to the best fit take turns with it, so a steady week isn't one photo.
const CLOSE = 1.5

/** A steady shuffle, so photos that fit equally well don't come in the order they were found. */
const shuffled = (id: number) => (Math.imul(id, 2654435761) >>> 0) / 2 ** 32

/**
 * One photo for the conditions, the same all day and another tomorrow, from those that fit best. After dark only
 * photos under the brightness limit are shown, when there are any. Each skip moves on to the next.
 */
export function pick(photos: Photo[], conditions: Conditions, now = Date.now(), skipped = 0): Photo | undefined {
  const dim = photos.filter((photo) => photo.brightness <= NIGHT_LIMIT)
  const from = conditions.light === 'night' && dim.length ? dim : photos
  const best = Math.max(...from.map((photo) => fit(photo, conditions)))
  const fitting = from
    .filter((photo) => fit(photo, conditions) >= best - CLOSE)
    .sort((a, b) => shuffled(a.id) - shuffled(b.id))
  // A day by the device's clock, so the photo changes overnight wherever the boat is.
  const day = Math.floor((now - new Date(now).getTimezoneOffset() * 60_000) / 86_400_000)
  const turn = (day + skipped) % fitting.length
  return fitting[turn < 0 ? turn + fitting.length : turn]
}

/**
 * The photo for what someone chose: none, the one they picked, or one to suit the conditions. A picked photo that is
 * no longer in the list gives way to one that suits the conditions. A boat that can't fetch photos chooses among
 * those it has kept.
 */
export function photoFor(
  photos: Photo[],
  choice: Background,
  conditions: Conditions,
  now = Date.now(),
  skipped = 0,
  canFetch = true
): { photo: Photo; isChosen: boolean } | undefined {
  if (choice.kind === 'none') return undefined
  const chosen = choice.kind === 'photo' ? photos.find((photo) => photo.id === choice.id) : undefined
  if (chosen) return { photo: chosen, isChosen: true }
  const photo = pick(canFetch ? photos : photos.filter((each) => each.kept), conditions, now, skipped)
  return photo && { photo, isChosen: false }
}

/** How much black to lay over a photo after dark to bring it down to the limit, from 0 to 1. */
export const dimFor = (photo: Pick<Photo, 'brightness'>) => Math.max(0, 1 - NIGHT_LIMIT / photo.brightness)

/** One step of a forecast, as the server's weather API gives it. */
export interface Forecast {
  date: string
  /** The weather in words, such as "Rain" or "overcast clouds", where a provider gives them. */
  description?: string
  outside?: { precipitationType?: string; pressure?: number; cloudCover?: number }
  wind?: { speedTrue?: number; gust?: number }
}

export interface Warning {
  startTime: string
  endTime?: string
}

/** What the boat has heard about itself and the weather. Every part can be missing. */
export interface Readings {
  /** `environment.sun`: dawn, sunrise, day, sunset, dusk or night. */
  sun?: unknown
  /** `environment.mode`: day or night. */
  mode?: unknown
  /** `navigation.state`. */
  state?: unknown
  /** The boat's own barometer, in pascals. */
  pressure?: number
  /** True wind, or apparent where that is all there is, in meters a second. */
  wind?: number
  /** Significant wave height, in meters. */
  waves?: number
  /** Water temperature, in kelvin. */
  water?: number
  /** How much of the moon is lit, from 0 to 1. */
  moon?: number
  /** The weather now, as the boat publishes it. */
  outlook?: Omit<Forecast, 'date'>
  /** The steps of a weather provider's forecast. */
  forecast?: Forecast[]
  warnings?: Warning[]
}

// Below this a low is close or overhead. Standard pressure is 101,325 Pa.
const LOW_PA = 100_500
// A near gale, force 7, in meters a second.
const STRONG_WIND = 13.9
// How far ahead foul weather already sets the scene.
const AHEAD_MS = 12 * 3_600_000

const skyOf = ({ description = '', outside, wind }: Omit<Forecast, 'date'>): Scene['sky'] | undefined => {
  const words = `${description} ${outside?.precipitationType ?? ''}`.toLowerCase()
  if (/\b(thunder|squall|tornado)/.test(words)) return 'storm'
  if ((wind?.speedTrue ?? 0) >= STRONG_WIND || (wind?.gust ?? 0) >= STRONG_WIND) return 'storm'
  if ((outside?.pressure ?? Infinity) < LOW_PA) return 'storm'
  if (/\b(rain|drizzle|snow|ice|sleet|shower)/.test(words)) return 'rain'
  if (/\b(fog|mist|haze)/.test(words)) return 'fog'
  const cover = outside?.cloudCover
  if (/\bovercast/.test(words) || (cover !== undefined && cover > 0.85)) return 'overcast'
  if (/\bcloud/.test(words) || (cover !== undefined && cover > 0.3)) return 'cloud'
  if (/\b(clear|sun)/.test(words) || cover !== undefined) return 'clear'
  return undefined
}

// The worst weather wins: a clear hour now doesn't hide the squall due this afternoon.
const WORST: Scene['sky'][] = ['storm', 'rain', 'fog', 'overcast', 'cloud', 'clear']

const HOUR_MS = 3_600_000

/**
 * When each step that has a time applies: from its time until the next step's. The last lasts as long as the steps are
 * apart, by the narrowest gap between them, or an hour when it is the only one.
 */
function spansOf(forecast: Forecast[]) {
  const steps = forecast
    .map((step) => ({ step, from: Date.parse(step.date) }))
    .filter(({ from }) => !Number.isNaN(from))
  const times = [...new Set(steps.map(({ from }) => from))].sort((a, b) => a - b)
  const gap = times.length > 1 ? Math.min(...times.slice(1).map((time, i) => time - times[i]!)) : HOUR_MS
  return {
    gap,
    steps: steps.map(({ step, from }) => ({ step, from, to: times.find((time) => time > from) ?? from + gap }))
  }
}

function skyFor({ pressure, outlook, forecast = [], warnings = [] }: Readings, now: number): Scene['sky'] | undefined {
  // A time that can't be read is never soon.
  const isSoon = (from: number, to: number) => from <= now + AHEAD_MS && to >= now
  // A warning that doesn't say when it ends counts for the moment it starts.
  const span = ({ startTime, endTime }: Warning) => [Date.parse(startTime), Date.parse(endTime ?? startTime)] as const
  if (warnings.some((warning) => isSoon(...span(warning)))) return 'storm'
  const { steps, gap } = spansOf(forecast)
  const published = outlook && skyOf(outlook)
  const coming = new Set([
    published,
    ...steps.filter(({ from, to }) => from <= now + AHEAD_MS && to > now).map(({ step }) => skyOf(step))
  ])
  const foul = WORST.slice(0, 3).find((sky) => coming.has(sky))
  if (foul) return foul
  if (pressure !== undefined && pressure < LOW_PA) return 'storm'
  // Fair weather is the sky now: what the boat publishes, then a step that applies now, then the next step when it
  // starts within a step from now. A forecast that ended, or has yet to start, says nothing of it.
  const current = steps.filter(({ from, to }) => from <= now && to > now)
  const next = steps.filter(({ from }) => from > now).sort((a, b) => a.from - b.from)[0]
  const isNear = next && next.from <= now + Math.min(gap, AHEAD_MS)
  return published ?? [...current, ...(isNear ? [next] : [])].map(({ step }) => skyOf(step)).find((sky) => sky)
}

const LIGHTS: Record<string, Scene['light']> = {
  dawn: 'dawn',
  sunrise: 'golden',
  day: 'day',
  sunset: 'golden',
  dusk: 'dusk',
  night: 'night'
}

const ACTIVITIES: Record<string, Scene['activity']> = {
  anchored: 'anchored',
  moored: 'docked',
  sailing: 'sailing',
  motoring: 'motoring'
}

function seaFor({ waves, wind }: Readings): Scene['sea'] | undefined {
  if (waves !== undefined) return waves < 0.1 ? 'glassy' : waves < 0.5 ? 'calm' : waves < 2 ? 'breezy' : 'heavy'
  // Without waves, the wind that raises them: under 3 knots, under a moderate breeze, under a near gale.
  if (wind !== undefined) return wind < 1.5 ? 'glassy' : wind < 5.5 ? 'calm' : wind < STRONG_WIND ? 'breezy' : 'heavy'
  return undefined
}

/** The scene outside, as far as the boat's data tells it. */
export function conditionsFor(readings: Readings, now = Date.now()): Conditions {
  const { sun, mode, state, water, moon } = readings
  const light = typeof sun === 'string' ? LIGHTS[sun] : mode === 'day' || mode === 'night' ? mode : undefined
  return {
    sky: skyFor(readings, now),
    light,
    sea: seaFor(readings),
    activity: typeof state === 'string' ? ACTIVITIES[state.toLowerCase()] : undefined,
    // Warm water is the tropics and cold water the high latitudes, wherever on the chart the boat is.
    setting: water === undefined ? undefined : water >= 297 ? 'tropical' : water <= 283 ? 'highlatitude' : undefined,
    moon: light !== 'night' || moon === undefined ? undefined : moon >= 0.9 ? 'full' : moon <= 0.15 ? 'stars' : 'none'
  }
}

/**
 * Dark outside, as the boat tells it. A boat that says nothing leaves it to the look, which follows the display's own
 * mode and then what the device prefers.
 */
export function isDark(light: Scene['light'] | undefined, look: Look) {
  return light ? light === 'night' || light === 'dusk' || light === 'dawn' : look !== 'light'
}

export const photoSrc = (id: number, size: 'full' | 'small' = 'full') =>
  `/signalk-ui/backgrounds/${id}${size === 'small' ? '.small' : ''}.jpg`

/**
 * The plugin serves the list and the photos. A server without it has no backgrounds, and answers with a page that
 * isn't found. Any other failure is one to ask again after, such as a server that is restarting.
 */
const list = async (): Promise<Photo[]> => {
  const response = await fetch('/signalk-ui/backgrounds', { credentials: 'same-origin' })
  if (response.status >= 500) throw new Error(`The server answered ${response.status}`)
  if (!response.ok || !response.headers.get('content-type')?.includes('json')) return []
  return ((await response.json()) as { photos: Photo[] }).photos
}

/** A reading or an answer from the server, or nothing when it has none. */
const ask = async <T>(path: string): Promise<T | null> => {
  const response = await fetch(path, { credentials: 'same-origin' }).catch(() => undefined)
  return response?.ok ? ((await response.json().catch(() => null)) as T | null) : null
}

const SELF = '/signalk/v1/api/vessels/self'

interface Leaf {
  value?: unknown
}
/** The boat's `environment` data, as far as it is read here. */
interface Environment {
  sun?: Leaf
  mode?: Leaf
  outside?: { pressure?: Leaf }
  wind?: { speedTrue?: Leaf; speedOverGround?: Leaf; speedApparent?: Leaf }
  water?: { temperature?: Leaf; waveSignificantHeight?: Leaf }
  moon?: { fraction?: Leaf }
  /** A forecast for where the boat is now, as the OpenWeather plugin publishes it. */
  forecast?: { weather?: Leaf; description?: Leaf; pressure?: Leaf; wind?: { speed?: Leaf; gust?: Leaf } }
}

const number = (leaf?: Leaf) => (typeof leaf?.value === 'number' ? leaf.value : undefined)
const text = (leaf?: Leaf) => (typeof leaf?.value === 'string' ? leaf.value : '')

/** What the boat's server answers about itself and the weather. Each part is missing when it has none. */
export interface Answers {
  environment?: Environment | null
  /** `navigation.state`. */
  state?: unknown
  forecast?: unknown
  warnings?: unknown
}

export function readingsFrom({ environment, state, forecast, warnings }: Answers): Readings {
  const outlook = environment?.forecast
  const published: Readings['outlook'] = outlook && {
    description: `${text(outlook.weather)} ${text(outlook.description)}`,
    outside: { pressure: number(outlook.pressure) },
    wind: { speedTrue: number(outlook.wind?.speed), gust: number(outlook.wind?.gust) }
  }
  const wind = environment?.wind
  return {
    sun: environment?.sun?.value,
    mode: environment?.mode?.value,
    state,
    pressure: number(environment?.outside?.pressure),
    wind: number(wind?.speedTrue) ?? number(wind?.speedOverGround) ?? number(wind?.speedApparent),
    waves: number(environment?.water?.waveSignificantHeight),
    water: number(environment?.water?.temperature),
    moon: number(environment?.moon?.fraction),
    outlook: published,
    forecast: Array.isArray(forecast) ? (forecast as Forecast[]) : undefined,
    warnings: Array.isArray(warnings) ? (warnings as Warning[]) : undefined
  }
}

/**
 * Everything the boat knows that sets the photo. The forecast and warnings from the server's weather API need a weather
 * plugin, and a boat without one answers with an error, read as nothing.
 */
const readings = async (): Promise<Readings> => {
  const [environment, state, at] = await Promise.all([
    ask<Environment>(`${SELF}/environment`),
    ask<unknown>(`${SELF}/navigation/state/value`),
    ask<{ latitude: number; longitude: number }>(`${SELF}/navigation/position/value`)
  ])
  const where = at ? `lat=${at.latitude}&lon=${at.longitude}` : undefined
  const [forecast, warnings] = await Promise.all([
    where ? ask(`/signalk/v2/api/weather/forecasts/point?${where}&count=12`) : null,
    where ? ask(`/signalk/v2/api/weather/warnings?${where}`) : null
  ])
  return readingsFrom({ environment, state, forecast, warnings })
}

// How many photos this browser has skipped past, kept so the choice holds after a reload.
const SKIPPED = 'signalk-ui.background.skipped'
let skipped = 0
try {
  skipped = Number(localStorage.getItem(SKIPPED)) || 0
} catch {
  // A browser that keeps nothing starts from the first photo.
}
// Photos the boat couldn't fetch, most likely because it is offline, and when the last of them failed.
let missing: readonly number[] = []
let failedAt = 0
// Photos left out though the boat can be reached, and until when: for good when Pexels no longer has them, and for
// a while when the boat has the photo and the browser still couldn't show it.
let left: readonly { id: number; until: number }[] = []
// How long the boat is taken to be offline after a photo fails. After it, every photo is tried again.
const RETRY_MS = 3_600_000
const watching = new Set<() => void>()
const watch = (changed: () => void) => {
  watching.add(changed)
  return () => void watching.delete(changed)
}
const changed = () => {
  for (const each of watching) each()
}

/** Shows the next photo for the conditions. */
export function nextPhoto() {
  skipped += 1
  try {
    localStorage.setItem(SKIPPED, String(skipped))
  } catch {
    // A browser that keeps nothing still moves on until the page is reloaded.
  }
  changed()
}

/**
 * Leaves a photo out that wouldn't load. An image says nothing about why, so the boat is asked again: only a photo
 * the boat couldn't reach Pexels for says it is offline, and then one it has kept is shown in its place.
 */
export async function photoFailed(id: number) {
  // A photo that failed over an hour ago was tried again, so this is news.
  const isKnown = () =>
    left.some((each) => each.id === id && each.until > Date.now()) ||
    (missing.includes(id) && Date.now() - failedAt < RETRY_MS)
  if (isKnown()) return
  const status = await fetch(photoSrc(id), { method: 'HEAD', credentials: 'same-origin' }).then(
    (response) => response.status,
    () => 0
  )
  if (isKnown()) return
  const now = Date.now()
  if (status === 404) left = [...left.filter((each) => each.id !== id), { id, until: Infinity }]
  else if (status === 200) left = [...left.filter((each) => each.id !== id), { id, until: now + RETRY_MS }]
  else {
    missing = now - failedAt >= RETRY_MS ? [id] : [...missing, id]
    failedAt = now
  }
  changed()
}

const TEN_MINUTES = 600_000
const AXES = Object.keys(WEIGHTS) as (keyof Scene)[]
const LIST = ['backgrounds', 'list']

const useList = () => useQuery({ queryKey: LIST, queryFn: list, staleTime: Infinity })
/** Every photo there is to choose from. */
export const usePhotos = () => useList().data

type Shown = Photo & { isChosen: boolean; src: string; dim: number }
const ShownBackground = createContext<Shown | undefined>(undefined)
/** Hands the photo behind the page to it, so a dashboard's credit names the photo the shell is showing. */
export const BackgroundProvider = ShownBackground.Provider
export const useShownBackground = () => useContext(ShownBackground)

/**
 * Whether there is likely to be a photo that can't be told yet, since the list of them hasn't come. A dashboard waits for the
 * choice itself, and one that can't be read means no photo.
 */
export function useIsPhotoComing(): boolean {
  const look = useLook()
  const { own, boat, isBoatKnown } = useLayout().background
  const { isPending } = useList()
  const isWanted = (!!own || isBoatKnown) && (own ?? boat)?.kind !== 'none'
  return isPending && isWanted && !isInPhoneApp() && look !== 'night'
}

/** The photo behind every page, or none in the Night look, where a picture would cost night vision. */
export function useBackground(isShown: boolean): Shown | undefined {
  const look = useLook()
  // `?sky=storm&light=night&sea=heavy` and the like on a dashboard show a scene whatever it is outside, to try one out.
  // In Settings `setting` is the one to go to.
  const isOnDashboard = isDashboard(useLocation().pathname)
  const [asked] = useSearchParams()
  const now = useNow(TEN_MINUTES)
  const skips = useSyncExternalStore(watch, () => skipped)
  const failed = useSyncExternalStore(watch, () => missing)
  const lastFailed = useSyncExternalStore(watch, () => failedAt)
  const lost = useSyncExternalStore(watch, () => left)
  const client = useQueryClient()
  // Which photos the boat has kept is worth asking again once one of them can't be fetched.
  useEffect(() => {
    if (lastFailed) void client.invalidateQueries({ queryKey: LIST })
  }, [client, lastFailed])
  const photos = usePhotos()
  const layout = useLayout()
  const known = useQuery({
    queryKey: ['backgrounds', 'readings'],
    queryFn: () => readings(),
    enabled: isShown,
    staleTime: TEN_MINUTES,
    refetchInterval: TEN_MINUTES
  }).data
  // Without the saved choice, a photo could be one this person turned off.
  const isUnknown = layout.isPending || !!layout.error || !(layout.background.own || layout.background.isBoatKnown)
  if (!isShown || look === 'night' || !photos?.length || isUnknown) return undefined
  const isOffline = lastFailed > 0 && now - lastFailed < RETRY_MS
  const conditions: Record<string, string | undefined> = conditionsFor(known ?? {}, now)
  for (const axis of AXES) conditions[axis] = (isOnDashboard && asked.get(axis)) || conditions[axis]
  const found = photoFor(
    photos.filter(
      (each) => !lost.some((one) => one.id === each.id && one.until > now) && !(isOffline && failed.includes(each.id))
    ),
    layout.background.own ?? layout.background.boat ?? { kind: 'auto' },
    conditions as Conditions,
    now,
    skips,
    !isOffline
  )
  if (!found) return undefined
  const { photo, isChosen } = found
  const isAfterDark = isDark(conditions.light as Scene['light'] | undefined, look)
  return { ...photo, isChosen, src: photoSrc(photo.id), dim: isAfterDark ? dimFor(photo) : 0 }
}
