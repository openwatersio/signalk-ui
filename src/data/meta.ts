import type { Meta, Zone } from './model'
import { decimalsOf, type DisplayUnits } from './units'

/** Alarm levels from least to most urgent, as Signal K names them. */
export const LEVELS = ['nominal', 'alert', 'warn', 'alarm', 'emergency'] as const
export type Level = (typeof LEVELS)[number]

export const LEVEL_NAMES: Record<Level, string> = {
  nominal: 'Normal',
  alert: 'Alert',
  warn: 'Warning',
  alarm: 'Alarm',
  emergency: 'Emergency'
}

export const SCALES = ['linear', 'logarithmic', 'squareroot', 'power'] as const

export interface ZoneForm {
  /** As typed, in the units the value is shown in. Empty is open-ended. */
  lower: string
  upper: string
  level: Level
  message: string
  /** Seconds to wait before alerting. */
  delay: string
  /** What it was filled in from, or nothing for a new one. */
  from?: Zone
}

/** Everything in a value's settings, as the form holds it: text as typed, numbers in the units the value is shown in. */
export interface MetaForm {
  displayName: string
  shortName: string
  longName: string
  description: string
  /** The SI unit it's stored in, or empty when not set. */
  units: string
  /** The unit it's shown in, or empty for the server's preference. */
  shownIn: string
  /** Decimal places, or empty for the server's preference. */
  decimals: string
  zones: ZoneForm[]
  /** How each level alerts. */
  methods: Record<Level, { sound: boolean; visual: boolean }>
  scaleLower: string
  scaleUpper: string
  scaleType: string
  scalePower: string
  /** Periodic, event, or empty for what Signal K ships. */
  updates: string
  timeout: '' | 'auto' | 'never' | 'seconds'
  timeoutSeconds: string
  /** What it was filled in from, so saving keeps what the form doesn't show and the exact numbers nobody changed. */
  from: Meta
}

/** Turns numbers between how Signal K stores them and how the form shows them. */
export interface Conversion {
  toShown: (value: number) => number
  toStored: (value: number) => number
}

const NO_CONVERSION: Conversion = { toShown: (v) => v, toStored: (v) => v }

/** What the server's unit preferences would choose for this value, so the form can tell an override from the default. */
export interface Preference {
  category?: string
  targetUnit?: string
  displayFormat?: string
  /** A conversion stored for this value alone, which is lost unless it is saved again with the rest. */
  custom?: DisplayUnits
}

const placesOf = (format?: string) => String(decimalsOf(format) ?? '')

const formatOf = (decimals: string) => (decimals === '0' ? '0' : `0.${'0'.repeat(Number(decimals))}`)

/** Rounds away the noise a unit conversion leaves, such as 9.999999 for 10. */
const shown = (value: number | undefined, { toShown }: Conversion) =>
  value === undefined || value === null ? '' : String(Number(toShown(value).toPrecision(10)))

/** Signal K has two names for a healthy range, and a limit from elsewhere can have a level this doesn't know. */
const levelOf = ({ state }: Zone): Level =>
  state === 'normal' ? 'nominal' : (LEVELS.find((level) => level === state) ?? 'alert')

export const methodsOf = (meta: Meta = {}) =>
  Object.fromEntries(
    LEVELS.map((level) => {
      const methods = meta[`${level}Method`]
      // The server puts a level nobody has set on screen only, and one set to null nowhere.
      const list = Array.isArray(methods) ? methods : methods === undefined ? ['visual'] : []
      return [level, { sound: list.includes('sound'), visual: list.includes('visual') }]
    })
  ) as MetaForm['methods']

/** Whether a limit makes no sound when it alerts. An emergency always does, and being back to normal never alerts. */
export function isSilent(zone: Zone, meta?: Meta) {
  const level = levelOf(zone)
  return level !== 'emergency' && level !== 'nominal' && !methodsOf(meta)[level].sound
}

/**
 * How a level alerts when a limit first uses it. A level that has been set, or that a limit already uses, stays as it
 * is, since it is shared by every limit at that level. Being back to normal needs no sound.
 */
export function startingMethods(level: Level, meta: Meta = {}): MetaForm['methods'][Level] {
  const isUsed = meta.zones?.some((zone) => levelOf(zone) === level)
  if (isUsed || meta[`${level}Method`] !== undefined || level === 'nominal') return methodsOf(meta)[level]
  return { sound: true, visual: true }
}

export function toForm(meta: Meta = {}, conversion = NO_CONVERSION, preference: Preference = {}): MetaForm {
  const scale = meta.displayScale
  const timeout = meta.timeout
  const { override, targetUnit, displayFormat } = meta.displayUnits ?? {}
  // A server that can't say what is stored for the value leaves only a difference from the preference to go by.
  const isUnitStored = override ? !!override.targetUnit : targetUnit !== preference.targetUnit
  const isFormatStored = override
    ? !!override.displayFormat
    : placesOf(displayFormat) !== placesOf(preference.displayFormat)
  return {
    displayName: meta.displayName ?? '',
    shortName: meta.shortName ?? '',
    longName: meta.longName ?? '',
    description: meta.description ?? '',
    units: meta.units ?? '',
    shownIn: (isUnitStored && targetUnit) || '',
    decimals: isFormatStored ? placesOf(displayFormat) : '',
    zones: (meta.zones ?? []).map((zone) => ({
      lower: shown(zone.lower, conversion),
      upper: shown(zone.upper, conversion),
      level: levelOf(zone),
      message: zone.message ?? '',
      delay: zone.delay === undefined ? '' : String(zone.delay),
      from: zone
    })),
    methods: methodsOf(meta),
    scaleLower: shown(scale?.lower, conversion),
    scaleUpper: shown(scale?.upper, conversion),
    scaleType: scale?.type ?? '',
    scalePower: scale?.power === undefined ? '' : String(scale.power),
    updates: meta.updateContract === 'periodic' || meta.updateContract === 'event' ? meta.updateContract : '',
    timeout: timeout === undefined ? '' : timeout === 'auto' ? 'auto' : timeout === 0 ? 'never' : 'seconds',
    timeoutSeconds: typeof timeout === 'number' && timeout > 0 ? String(timeout) : '',
    from: meta
  }
}

const number = (text: string) => (text.trim() === '' ? undefined : Number(text))
const isNumber = (text: string) => text.trim() === '' || Number.isFinite(Number(text))

/** What stops the form from being saved, in words, or nothing when it can be. */
export function problemWith(form: MetaForm): string | undefined {
  for (const zone of form.zones) {
    if (!isNumber(zone.lower) || !isNumber(zone.upper)) return 'Alarm limits need numbers'
    const lower = number(zone.lower)
    const upper = number(zone.upper)
    if (lower !== undefined && upper !== undefined && lower > upper) return 'An alarm limit starts above where it ends'
    if (!isNumber(zone.delay) || (number(zone.delay) ?? 0) < 0) return 'The delay needs a number of seconds'
  }
  if (!isNumber(form.scaleLower) || !isNumber(form.scaleUpper)) return 'The gauge range needs numbers'
  if (form.scaleType === 'power' && !(Number(form.scalePower) > 0)) return 'A power scale needs a power above 0'
  if (form.timeout === 'seconds' && !(Number(form.timeoutSeconds) > 0))
    return 'The timeout needs to be more than 0 seconds'
  return undefined
}

const conversionOf = ({ targetUnit, formula, inverseFormula, symbol }: DisplayUnits) => ({
  targetUnit,
  formula,
  inverseFormula,
  symbol
})

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const text = (value: string) => value.trim() || undefined

/**
 * The fields to save, comparing the form with how it started. A field set to undefined goes back to Signal K's default.
 * Fields nobody touched are left out, so nothing else gets pinned as an override.
 */
export function changesBetween(
  before: MetaForm,
  after: MetaForm,
  conversion = NO_CONVERSION,
  preference: Preference = {}
): Record<string, unknown> {
  const changes: Record<string, unknown> = {}
  const stored = (value: string) => {
    const n = number(value)
    return n === undefined ? undefined : conversion.toStored(n)
  }
  /** An end of a range. One nobody changed keeps its exact number, which converting there and back can move. */
  const end = (was: string | undefined, now: string, from: number | undefined) =>
    was === now ? (from ?? undefined) : stored(now)
  for (const key of ['displayName', 'shortName', 'longName', 'description', 'units'] as const) {
    if (before[key] !== after[key]) changes[key] = text(after[key])
  }
  if (before.shownIn !== after.shownIn || before.decimals !== after.decimals) {
    changes.displayUnits =
      !after.shownIn && !after.decimals
        ? undefined
        : {
            ...(preference.custom && before.shownIn === after.shownIn && conversionOf(preference.custom)),
            category: preference.category,
            ...(after.shownIn && { targetUnit: after.shownIn }),
            ...(after.decimals && { displayFormat: formatOf(after.decimals) })
          }
  }
  // Each field is saved on its own. Sound goes on before the limits change and off after, so a save that fails halfway
  // never leaves a limit without the sound it had or was meant to have.
  const setMethods = (withSound: boolean) => {
    for (const level of LEVELS) {
      const { sound, visual } = after.methods[level]
      if (sound !== withSound || same(before.methods[level], after.methods[level])) continue
      changes[`${level}Method`] = [sound && 'sound', visual && 'visual'].filter(Boolean)
    }
  }
  setMethods(true)
  if (!same(before.zones, after.zones)) {
    changes.zones = after.zones.length
      ? after.zones.map((zone) => {
          // By what it came from, since two different limits can read the same in the form.
          const was = zone.from && before.zones.find(({ from }) => from === zone.from)
          const { delay, ...from }: Zone = zone.from ?? {}
          return {
            ...from,
            lower: end(was?.lower, zone.lower, from.lower),
            upper: end(was?.upper, zone.upper, from.upper),
            state: was?.level === zone.level ? from.state : zone.level,
            message: was?.message === zone.message ? from.message : zone.message.trim(),
            ...(zone.delay.trim() && { delay: was?.delay === zone.delay ? delay : Number(zone.delay) })
          }
        })
      : undefined
  }
  setMethods(false)
  const scale = ['scaleLower', 'scaleUpper', 'scaleType', 'scalePower'] as const
  if (scale.some((key) => before[key] !== after[key])) {
    const { power, ...from } = before.from.displayScale ?? {}
    const lower = end(before.scaleLower, after.scaleLower, from.lower)
    const upper = end(before.scaleUpper, after.scaleUpper, from.upper)
    changes.displayScale =
      lower === undefined && upper === undefined && !after.scaleType
        ? undefined
        : {
            ...from,
            lower,
            upper,
            type: after.scaleType || 'linear',
            ...(after.scaleType === 'power' && {
              power: before.scalePower === after.scalePower ? power : Number(after.scalePower)
            })
          }
  }
  if (before.updates !== after.updates) changes.updateContract = after.updates || undefined
  if (before.timeout !== after.timeout || before.timeoutSeconds !== after.timeoutSeconds) {
    changes.timeout =
      after.timeout === ''
        ? undefined
        : after.timeout === 'auto'
          ? 'auto'
          : after.timeout === 'never'
            ? 0
            : Number(after.timeoutSeconds)
  }
  return changes
}
