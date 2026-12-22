import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { request, ServerError } from '@/server/http'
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
  /** What people see, such as "Nautical (Metric)". */
  name?: string
  description?: string
  categories?: Record<string, UnitPreference>
}

/** What the server keeps for one person: their preset, and settings this UI doesn't change but keeps. */
type OwnUnits = { activePreset?: string } & Record<string, unknown>

/** Used when nothing has been chosen, as the server does. */
export const DEFAULT_PRESET = 'nautical-metric'

const BASE = '/signalk/v1/unitpreferences'
const OWN = '/signalk/v1/applicationData/user/unitpreferences/1.0.0'

export const unitQueries = {
  presets: queryOptions({
    queryKey: ['unitPresets'],
    queryFn: () => request<{ builtIn?: PresetSummary[]; custom?: PresetSummary[] }>(`${BASE}/presets`)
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
  const canChooseOwn =
    !!login?.authenticationRequired && !!who && (login.userLevel === 'admin' || login.userLevel === 'readwrite')
  const presetsQuery = useQuery(unitQueries.presets)
  const config = useAdminQuery(unitQueries.config).data
  const active = useQuery(queries.activeUnits).data as Preset | undefined
  const ownQuery = useQuery({ ...unitQueries.own(who), enabled: canChooseOwn })
  const presets = [...(presetsQuery.data?.builtIn ?? []), ...(presetsQuery.data?.custom ?? [])]
  // Only admins can read the boat's setting. Anyone can see the preset it leads to, which carries its display name.
  const boat =
    config?.activePreset ??
    presets.find((p) => active?.name && p.displayName === active.name)?.name ??
    (isAdmin ? DEFAULT_PRESET : undefined)
  const saved = canChooseOwn ? ownQuery.data?.activePreset : undefined
  // A preset that has gone, such as a deleted custom one, leaves the server using the boat's.
  const own = saved && (!presetsQuery.isSuccess || presets.some((p) => p.name === saved)) ? saved : undefined
  return {
    presets,
    isPending: presetsQuery.isPending || (canChooseOwn && ownQuery.isPending),
    boat,
    own,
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
    onSuccess: refresh
  })
}

/**
 * The unit each category shows in for you: your own preset if you've picked one, otherwise the boat's. Value settings
 * use it to tell a value's own unit from the one it would have anyway.
 */
export function useActiveUnits() {
  const { own, canChooseOwn, isPending } = useUnitChoice()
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
    isFetched: boatQuery.isFetched && !(canChooseOwn && isPending) && (!own || ownPresetQuery.isFetched)
  }
}
