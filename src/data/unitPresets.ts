import { useSyncExternalStore } from 'react'
import { queryOptions, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { NOT_AN_ANSWER, request, ServerError } from '@/server/http'
import type { PreferredUnits } from './model'
import type { DisplayUnits } from './units'
import { queries, useAdminQuery, useIsAdmin, useLogin } from '@/server/queries'
import type { UnitDefinition, UnitPreference } from '@/server/types'

/**
 * Unit preferences come in presets, such as Nautical (metric), each choosing a unit for every category of value. The
 * boat has one that everyone sees unless they've picked their own. The server works out each value's display unit
 * from the preset of whoever is asking, so changing one only means fetching the boat's data again.
 */

export interface PresetSummary {
  /** The ID, such as `nautical-metric`. */
  name: string
  displayName?: string
  description?: string
}

export interface Preset {
  /** The format's version, which the server requires, such as "1.0.0". */
  version?: string
  /** What people see, such as "Nautical (Metric)". */
  name?: string
  description?: string
  categories?: Record<string, UnitPreference>
}

/** Names for the server's categories, most familiar first. Others, such as one an admin adds, use their own name. */
const CATEGORY_NAMES: Record<string, string> = {
  speed: 'Speed',
  depth: 'Depth',
  distance: 'Distance',
  length: 'Length',
  temperature: 'Temperature',
  pressure: 'Pressure',
  angle: 'Angle',
  angleDegrees: 'Angle given in degrees',
  angularVelocity: 'Rate of turn',
  volume: 'Volume',
  volumeRate: 'Flow',
  voltage: 'Voltage',
  current: 'Current',
  power: 'Power',
  energy: 'Energy',
  charge: 'Charge',
  percentage: 'Ratio',
  frequency: 'Frequency',
  time: 'Duration',
  mass: 'Weight',
  area: 'Area',
  dataSize: 'Data size',
  dateTime: 'Date and time',
  epoch: 'Time since 1970',
  boolean: 'On or off',
  unitless: 'Without a unit'
}

export const categoryName = (category: string) =>
  CATEGORY_NAMES[category] ?? category.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase())

/** Puts the categories people change most often first. */
export const byFamiliarity = (a: string, b: string) => {
  const order = Object.keys(CATEGORY_NAMES)
  const rank = (c: string) => (order.includes(c) ? order.indexOf(c) : order.length)
  return rank(a) - rank(b) || categoryName(a).localeCompare(categoryName(b))
}

/** The units a category can be shown in, as [unit, label]: the stored unit itself and each conversion. */
export function unitChoices(
  baseUnit: string,
  definitions?: Record<string, UnitDefinition>,
  current?: string
): [string, string][] {
  const definition = definitions?.[baseUnit]
  const choices: [string, string][] = definition ? known(baseUnit, definition) : [[baseUnit, baseUnit]]
  // A unit the server doesn't define, such as one from another boat's file, still shows as it is.
  return current && !choices.some(([unit]) => unit === current) ? [...choices, [current, current]] : choices
}

function known(baseUnit: string, definition: UnitDefinition): [string, string][] {
  const label = (unit: string, longName?: string, symbol?: string) => {
    const shown = symbol || unit
    return longName && longName !== shown ? `${longName} (${shown})` : shown
  }
  const choices = Object.entries(definition.conversions).map(([unit, c]): [string, string] => [
    unit,
    label(unit, c.longName, c.symbol)
  ])
  return choices.some(([unit]) => unit === baseUnit)
    ? choices
    : [[baseUnit, label(baseUnit, definition.longName, baseUnit)], ...choices]
}

/** Decimal places as a display format, such as "0.0" for one. Other formats, such as a time layout, aren't counted. */
export const DECIMALS = ['0', '0.0', '0.00', '0.000']

/** What the server keeps for one person: their preset, and settings this UI doesn't change but keeps. */
type OwnUnits = { activePreset?: string } & Record<string, unknown>

/** Used when nothing has been chosen, as the server does. */
export const DEFAULT_PRESET = 'nautical-metric'

const BASE = '/signalk/v1/unitpreferences'
const OWN = '/signalk/v1/applicationData/user/unitpreferences/1.0.0'

export const unitQueries = {
  presets: queryOptions({
    queryKey: ['unitPresets'],
    queryFn: async () => {
      const list = await request<PresetList>(`${BASE}/presets`)
      // The server sends both even when there are none. Without them every ID and name would look free.
      if (!Array.isArray(list?.builtIn) || !Array.isArray(list?.custom)) throw new ServerError(0, NOT_AN_ANSWER)
      return list
    }
  }),
  preset: (name: string) =>
    queryOptions({
      queryKey: ['unitPreset', name],
      queryFn: () => request<Preset>(`${BASE}/presets/${encodeURIComponent(name)}`)
    }),
  /** The boat's preset, among other settings. Admins only. */
  config: queryOptions({
    queryKey: ['unitConfig'],
    queryFn: () => request<{ activePreset?: string } & Record<string, unknown>>(`${BASE}/config`)
  }),
  /** `who` keeps one person's choice from being shown to the next. */
  own: (who?: string) =>
    queryOptions({ queryKey: ['ownUnits', who], retry: false, queryFn: () => request<OwnUnits>(OWN) })
}

/** The symbol a preset's unit shows with, such as "kn", from the server's definitions. */
export const symbolOf = (preference: UnitPreference | undefined, definitions?: Record<string, UnitDefinition>) =>
  preference?.symbol ??
  (preference?.baseUnit && preference.targetUnit
    ? (definitions?.[preference.baseUnit]?.conversions[preference.targetUnit]?.symbol ?? preference.targetUnit)
    : undefined)

/**
 * The presets, which one the boat uses, which one you've picked, and whether you can pick one or set the boat's. With
 * security off there are no people, so the boat's is the only choice, and anyone can make it.
 */
export function useUnitChoice() {
  const { data: login } = useLogin()
  const isAdmin = useIsAdmin()
  const who = login?.status === 'loggedIn' ? login.username : undefined
  // An account that has since been made read-only keeps what it chose, and the server still shows it those units.
  const hasOwn = !!login?.authenticationRequired && !!who
  const canChooseOwn = hasOwn && (login.userLevel === 'admin' || login.userLevel === 'readwrite')
  const presetsQuery = useQuery(unitQueries.presets)
  const configQuery = useAdminQuery(unitQueries.config)
  const config = configQuery.data
  const active = useQuery(queries.activeUnits).data as Preset | undefined
  const ownQuery = useQuery({ ...unitQueries.own(who), enabled: hasOwn })
  const presets = [...(presetsQuery.data?.builtIn ?? []), ...(presetsQuery.data?.custom ?? [])]
  // Only admins can read the boat's setting. Anyone can see the preset it leads to, which carries its display name.
  const boat =
    config?.activePreset ??
    presets.find((p) => active?.name && p.displayName === active.name)?.name ??
    (isAdmin ? DEFAULT_PRESET : undefined)
  const saved = hasOwn ? ownQuery.data?.activePreset : undefined
  // A preset that has gone, such as a deleted custom one, leaves the server using the boat's.
  const own = saved && (!presetsQuery.isSuccess || presets.some((p) => p.name === saved)) ? saved : undefined
  return {
    presets,
    // Until the boat's setting loads, an admin would see the default in its place, and choosing it would do nothing.
    isPending: presetsQuery.isPending || configQuery.isPending || (hasOwn && ownQuery.isPending),
    boat,
    own,
    /** False while your own choice loads, and when it couldn't be read. */
    isOwnKnown: !hasOwn || ownQuery.isSuccess,
    isOwnPending: hasOwn && ownQuery.isPending,
    canChooseOwn,
    canSetBoat: isAdmin,
    who
  }
}

/** What a change of preset affects here. The values' own units come over the connection, which the server updates. */
function useRefresh() {
  const client = useQueryClient()
  return () =>
    Promise.all(
      [['activeUnits'], ['ownUnits'], ['unitConfig']].map((queryKey) => client.invalidateQueries({ queryKey }))
    )
}

/** Picks your own preset, or with none, goes back to the boat's. */
export function useChooseOwnUnits() {
  const client = useQueryClient()
  const refresh = useRefresh()
  const { data: login } = useLogin()
  return useMutation({
    mutationFn: async (preset: string | undefined) => {
      // A patch changes only the preset, so other settings kept in the same place, and a save from another device, stay.
      if (preset) return request(OWN, { method: 'POST', body: [{ op: 'add', path: '/activePreset', value: preset }] })
      const read = () => client.fetchQuery({ ...unitQueries.own(login?.username), staleTime: 0 })
      if (!(await read()).activePreset) return
      // Removing one another device has just removed fails, though the result is what was asked for.
      await request(OWN, { method: 'POST', body: [{ op: 'remove', path: '/activePreset' }] }).catch(async (error) => {
        if ((await read()).activePreset) throw error
      })
    },
    onSuccess: refresh
  })
}

/** Sets the preset for everyone who hasn't picked their own. */
export function useSetBoatUnits() {
  const client = useQueryClient()
  const refresh = useRefresh()
  return useMutation({
    mutationFn: async (preset: string) => {
      // Saving replaces the whole file, which can hold more than the preset.
      const current = await client.fetchQuery({ ...unitQueries.config, staleTime: 0 })
      await request(`${BASE}/config`, { method: 'PUT', body: { ...current, activePreset: preset } })
    },
    onSuccess: () => {
      // Changing it sends everyone their units, and there is a default again.
      mayNameDeleted = undefined
      setUnfinished(undefined)
      return refresh()
    }
  })
}

/** IDs longer than this make awkward file names, and nothing needs one. */
const MAX_ID_LENGTH = 64

/** What the server allows in a preset ID. */
const VALID_ID = /^[a-zA-Z0-9_-]+$/

/** A preset ID the server accepts, such as `nautical-metric-feet`, made from what people call it. */
export function presetId(displayName: string, taken: string[]) {
  const base =
    displayName
      .normalize('NFKD')
      // Accents come apart from their letters, and go.
      .replace(/\p{M}/gu, '')
      .replace(/[^a-zA-Z0-9]+/g, '-')
      .toLowerCase()
      .slice(0, MAX_ID_LENGTH)
      .replace(/^-|-$/g, '') || 'preset'
  // The server stops a custom preset from replacing only some built-in ones, and one with the same ID hides the other.
  // IDs are file names, which may not tell case apart, so case doesn't make an ID free.
  const used = new Set(taken.map((id) => id.toLowerCase()))
  let id = base.slice(0, MAX_ID_LENGTH)
  for (let n = 2; used.has(id); n++) {
    const suffix = `-${n}`
    id = base.slice(0, MAX_ID_LENGTH - suffix.length).replace(/-$/, '') + suffix
  }
  return id
}

/**
 * A name no other preset has, such as "Nautical (Metric) copy 2". Names have to differ, because anyone who can't read
 * the boat's setting finds the boat's preset by its name.
 */
export function uniqueName(name: string, names: string[]) {
  let unique = name
  for (let n = 2; names.includes(unique); n++) unique = `${name} ${n}`
  return unique
}

/** The presets there are, by ID and by name. */
export interface PresetList {
  builtIn?: PresetSummary[]
  custom?: PresetSummary[]
}

const namesIn = (list: PresetList, except?: string) =>
  [...(list.builtIn ?? []), ...(list.custom ?? [])]
    .filter((p) => p.name !== except)
    .map((p) => (p.displayName ?? p.name).trim())

/**
 * Where a preset from a file goes. The file's name gives the ID, as the server's own upload does, so exporting and
 * importing a preset again replaces it. A built-in preset's ID gets a new one, since a custom preset would hide it.
 */
export function importTarget(fileName: string, preset: Preset & { name: string }, list: PresetList) {
  const builtIn = (list.builtIn ?? []).map((p) => p.name)
  const custom = (list.custom ?? []).map((p) => p.name)
  const stem = fileName.replace(/\.json$/i, '')
  // IDs are file names on the server, which may or may not tell case apart, so case doesn't make a new one.
  const same = (a: string) => (b: string) => a.toLowerCase() === b.toLowerCase()
  const existing = custom.find((c) => c === stem) ?? custom.find(same(stem))
  const named =
    existing ??
    (VALID_ID.test(stem) && stem.length <= MAX_ID_LENGTH
      ? stem
      : presetId(stem || preset.name, [...builtIn, ...custom]))
  const id = builtIn.some(same(named)) ? presetId(named, [...builtIn, ...custom]) : named
  const replaces = custom.includes(id)
  return {
    id,
    replaces,
    preset: { ...preset, version: preset.version ?? '1.0.0', name: uniqueName(preset.name.trim(), namesIn(list, id)) }
  }
}

/** What a name that another preset has is refused with, while it is typed and when it is saved. */
export const NAME_TAKEN = 'Another preset has this name'

/** Another preset's name, which a preset can't share. */
export const isNameTaken = (name: string, id: string, list: PresetList) => namesIn(list, id).includes(name.trim())

/** The categories worth showing: the ones with more than one unit to choose from. */
export function shownCategories(preset: Preset, definitions?: Record<string, UnitDefinition>) {
  return Object.entries(preset.categories ?? {})
    .filter(([, p]) => p.baseUnit && (!definitions || unitChoices(p.baseUnit, definitions).length > 1))
    .sort(([a], [b]) => byFamiliarity(a, b))
}

/** Whether a category's format is a number of decimal places. Another, such as a time layout, stays as it is. */
export const hasDecimals = (preference: UnitPreference) =>
  !preference.displayFormat || DECIMALS.includes(preference.displayFormat)

/** A custom preset with a new name and units. Whatever else it holds stays. */
export const changedPreset = (preset: Preset, name: string, categories: Record<string, UnitPreference>) => ({
  ...preset,
  version: preset.version ?? '1.0.0',
  name,
  categories
})

/** A new preset made from one that can't change, which `title` names. */
export const copiedPreset = (
  preset: Preset,
  title: string,
  name: string,
  categories: Record<string, UnitPreference>
) => ({ ...changedPreset(preset, name, categories), description: `Started from ${title}.` })

/** What deleting a preset does to the people who use it, for the question that asks first. */
export const whatDeletingDoes = (id: string, boat: string | undefined, list?: PresetList) =>
  boat === id
    ? `It’s the default, so ${list?.builtIn?.find((p) => p.name === DEFAULT_PRESET)?.displayName ?? DEFAULT_PRESET} becomes the default. Anyone who chose it goes back to the default too.`
    : 'Anyone who chose it goes back to the default.'

/** The server refuses a preset without these, and a category without a stored unit and a unit to show it in. */
const isPreset = (value: unknown): value is Preset & { name: string } => {
  if (!value || typeof value !== 'object') return false
  const { name, categories } = value as Preset
  return (
    typeof name === 'string' &&
    !!name.trim() &&
    !!categories &&
    typeof categories === 'object' &&
    !Array.isArray(categories) &&
    Object.keys(categories).length > 0 &&
    Object.values(categories).every(
      (c) => !!c && typeof c === 'object' && typeof c.baseUnit === 'string' && typeof c.targetUnit === 'string'
    )
  )
}

/** The preset in a file's text, or nothing when the text isn't one. */
export function presetIn(text: string) {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return undefined
  }
  return isPreset(value) ? value : undefined
}

/** Reads a preset someone has saved to a file, such as one exported from another boat. */
export async function readPresetFile(file: File) {
  const preset = presetIn(await file.text())
  if (!preset) throw new Error('This file isn’t a unit preset.')
  return preset
}

/** How long a download needs its file to stay, since some browsers start it after the click returns. */
const DOWNLOAD_GRACE_MS = 60_000

/** Downloads a preset as a file another boat can import. */
export function exportPreset(id: string, preset: Preset) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([JSON.stringify(preset, null, 2)], { type: 'application/json' }))
  link.download = `${id}.json`
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), DOWNLOAD_GRACE_MS)
}

/** Shown when a preset was saved or deleted, but open pages weren't told. */
const NOT_RESENT = 'Pages already open may show the old units until they reload.'

const STILL_NAMED = 'If it was the default, choose another in Settings › Units.'
/** Said while the boat's setting may still name a deleted preset. Only finding that it doesn't ends it. */
let mayNameDeleted: string | undefined

/**
 * Saving or deleting a preset doesn't tell open pages, which keep the units they were sent (see
 * docs/server-issues.md). Saving the boat's setting again makes the server send every page its units afresh. The
 * change is made either way, so a failure here only means a warning.
 */
async function resendUnits(client: QueryClient) {
  let wasSent = false
  try {
    const current = await client.fetchQuery({ ...unitQueries.config, staleTime: 0 })
    await request(`${BASE}/config`, { method: 'PUT', body: current })
    wasSent = true
    if (mayNameDeleted && current.activePreset) {
      const { builtIn = [], custom = [] } = await client.fetchQuery({ ...unitQueries.presets, staleTime: 0 })
      if (![...builtIn, ...custom].some(({ name }) => name === current.activePreset)) return mayNameDeleted
    }
    mayNameDeleted = undefined
    return undefined
  } catch {
    return [mayNameDeleted, !wasSent && NOT_RESENT].filter(Boolean).join(' ') || undefined
  }
}

/** What the last change left undone, until a later one puts it right or this page reloads. */
let unfinished: string | undefined
const watchers = new Set<() => void>()
const watchUnfinished = (notify: () => void) => {
  watchers.add(notify)
  return () => watchers.delete(notify)
}
const setUnfinished = (warning: string | undefined) => {
  unfinished = warning
  for (const notify of watchers) notify()
}
export const useUnitsWarning = () => useSyncExternalStore(watchUnfinished, () => unfinished)

/** A preset and the ID to save it under. */
interface Placed {
  id: string
  preset: Preset
}

/** Where a change to a custom preset goes. One that was deleted isn't made again. */
export function changedPlace(id: string, preset: Preset & { name: string }, list: PresetList): Placed {
  if (!list.custom?.some((p) => p.name === id)) throw new ServerError(404, 'There’s no such preset')
  if (isNameTaken(preset.name, id, list)) throw new ServerError(409, NAME_TAKEN)
  return { id, preset }
}

/** Where a new preset goes: under an ID that nothing has. */
export function newPlace(preset: Preset & { name: string }, list: PresetList): Placed {
  if (isNameTaken(preset.name, '', list)) throw new ServerError(409, NAME_TAKEN)
  const taken = [...(list.builtIn ?? []), ...(list.custom ?? [])].map((p) => p.name)
  return { id: presetId(preset.name, taken), preset }
}

/**
 * Saves a custom preset where `place` says, given the presets there are right before, since another admin may have made,
 * renamed or deleted one since the page opened. Nothing is saved when it throws or gives no place. The server can't be
 * told to save only if nothing changed (docs/server-issues.md), so the moment between isn't covered. Answers with the
 * ID, and a warning if open pages weren't told. Admins only.
 *
 * `onError` is called even when the page has changed to say that the preset is gone.
 */
export function useSavePreset(onError: (error: Error) => void) {
  const client = useQueryClient()
  const refresh = useRefresh()
  return useMutation({
    mutationFn: async (place: (list: PresetList) => Placed | undefined) => {
      // A read that is already on its way would be joined, and may be older than the save.
      await client.cancelQueries({ queryKey: unitQueries.presets.queryKey })
      const placed = place(await client.fetchQuery({ ...unitQueries.presets, staleTime: 0 }))
      if (!placed) return undefined
      const { id, preset } = placed
      try {
        await request(`${BASE}/presets/custom/${encodeURIComponent(id)}`, { method: 'PUT', body: preset })
        const warning = await resendUnits(client)
        setUnfinished(warning)
        return { id, warning }
      } finally {
        // Even a failed save may have been stored, if only its answer was lost.
        await Promise.all([
          refresh(),
          client.invalidateQueries({ queryKey: unitQueries.presets.queryKey }),
          client.invalidateQueries({ queryKey: unitQueries.preset(id).queryKey })
        ])
      }
    },
    onError
  })
}

/**
 * Deletes a custom preset. Anyone who chose it goes back to the boat's. If the boat used it, the boat goes back to the
 * default, rather than keep naming a preset that's gone. Answers with a warning if that or telling open pages failed.
 * Admins only.
 */
export function useDeletePreset() {
  const client = useQueryClient()
  const refresh = useRefresh()
  return useMutation({
    mutationFn: async (id: string) => {
      await request(`${BASE}/presets/custom/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch((error) => {
        // Already gone, as asked.
        if (!(error instanceof ServerError && error.status === 404)) throw error
      })
      const stillNamed = (problem: string) => {
        mayNameDeleted = `${problem} ${STILL_NAMED}`
        return `${mayNameDeleted} ${NOT_RESENT}`
      }
      let config
      try {
        config = await client.fetchQuery({ ...unitQueries.config, staleTime: 0 })
      } catch {
        return stillNamed('Couldn’t check the default units.')
      }
      if (config.activePreset !== id) return resendUnits(client)
      // Changing the boat's setting sends everyone their units, as resending would.
      return request(`${BASE}/config`, { method: 'PUT', body: { ...config, activePreset: DEFAULT_PRESET } }).then(
        () => {
          mayNameDeleted = undefined
          return undefined
        },
        () => stillNamed('Couldn’t change the default units.')
      )
    },
    onSuccess: setUnfinished,
    onSettled: () => Promise.all([refresh(), client.invalidateQueries({ queryKey: unitQueries.presets.queryKey })])
  })
}

/**
 * The unit each category shows in for you: your own preset if you've picked one, otherwise the boat's. Value settings
 * use it to tell a value's own unit from the one it would have anyway.
 */
export function useActiveUnits() {
  const { own, isOwnPending } = useUnitChoice()
  const boatQuery = useQuery(queries.activeUnits)
  const ownPresetQuery = useQuery({ ...unitQueries.preset(own ?? ''), enabled: !!own })
  const definitions = useQuery(queries.unitDefinitions).data
  // A preset that has gone, such as a deleted custom one, leaves the server using the boat's.
  const isGone = ownPresetQuery.error instanceof ServerError && ownPresetQuery.error.status === 404
  const preset = own && !isGone ? ownPresetQuery.data : (boatQuery.data as Preset | undefined)
  const categories = Object.fromEntries(
    Object.entries(preset?.categories ?? {}).map(([category, preference]) => [
      category,
      { ...preference, symbol: symbolOf(preference, definitions) }
    ])
  )
  return {
    categories,
    isFetched: boatQuery.isFetched && !isOwnPending && (!own || ownPresetQuery.isFetched)
  }
}

/**
 * How a preset shows a stored unit, for a part of a value, which the server gives no display units. Where several kinds
 * of value share a unit, `primary` says which is meant, and without it the first the server lists is.
 */
export function preferredUnits(
  units: string,
  preset: Record<string, UnitPreference>,
  baseUnits: Record<string, string> = {},
  definitions: Record<string, UnitDefinition> = {},
  primary: Record<string, string> = {}
): DisplayUnits | undefined {
  const category = primary[units] ?? Object.keys(baseUnits).find((each) => baseUnits[each] === units)
  const { targetUnit, displayFormat } = (category && preset[category]) || {}
  if (!targetUnit) return undefined
  // Nothing can be stored for a part, so the decimals are only ever the preset's.
  const shown = { category, targetUnit, displayFormat, override: {} }
  if (targetUnit === units) return { ...shown, formula: 'value', symbol: units }
  const conversion = definitions[units]?.conversions[targetUnit]
  return conversion && { ...shown, formula: conversion.formula, symbol: conversion.symbol ?? targetUnit }
}

/** How your own preset, or the boat's, shows a stored unit. */
export function usePreferredUnits(): PreferredUnits {
  const { categories } = useActiveUnits()
  const definitions = useQuery(queries.unitDefinitions).data
  const baseUnits = useQuery(queries.unitCategories).data?.categoryToBaseUnit
  const primary = useQuery(queries.primaryCategories).data?.effectivePrimary
  return (units) => preferredUnits(units, categories, baseUnits, definitions, primary)
}
