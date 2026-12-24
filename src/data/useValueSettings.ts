import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { request, ServerError } from '@/server/http'
import { connection } from '@/server/connection'
import { useActiveUnits } from '@/data/unitPresets'
import { metaUrl, queries } from '@/server/queries'
import type { Conversion, Preference } from './meta'
import type { Item, Meta } from './model'
import { convert } from './units'
import { SELF } from './vessels'

interface Reply {
  state?: string
  statusCode?: number
  message?: string
  href?: string
}

const SETTLE_TRIES = 50
const SETTLE_WAIT_MS = 100

/** The server answers a metadata change before writing it to disk. Waiting keeps the next change from landing first. */
async function settled(reply: Reply) {
  let current = reply
  for (let tries = 0; current.state === 'PENDING' && current.href; tries++) {
    if (tries === SETTLE_TRIES) throw new ServerError(0, 'Signal K didn’t finish saving.')
    await new Promise((resolve) => setTimeout(resolve, SETTLE_WAIT_MS))
    current = await request<Reply>(current.href)
  }
  if (current.statusCode && current.statusCode >= 400)
    throw new ServerError(current.statusCode, current.message || 'Signal K didn’t save it.')
}

/**
 * Saves a value's settings one field at a time, so only what changed is stored. A field set to undefined goes back to
 * Signal K's default. The value then takes the server's copy of its metadata.
 */
export function useSaveMeta(path: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (changes: Record<string, unknown>) => {
      for (const [field, value] of Object.entries(changes)) {
        const url = `${metaUrl(path)}/${encodeURIComponent(field)}`
        try {
          if (value === undefined) {
            // The server keeps a limit's notification going when its limits are removed, and ends it for an empty list.
            if (field === 'zones') await settled(await request<Reply>(url, { method: 'PUT', body: { value: [] } }))
            await settled(await request<Reply>(url, { method: 'DELETE' }))
          } else await settled(await request<Reply>(url, { method: 'PUT', body: { value } }))
        } catch (error) {
          // Nothing of its own to remove: it was already the default.
          if (value === undefined && error instanceof ServerError && error.status === 404) continue
          throw error
        }
      }
      return request<Meta>(`${metaUrl(path)}?displayUnitsOverride=true`)
    },
    onSuccess: (meta) => {
      connection.feed(SELF).setMeta(path, meta)
    },
    onSettled: () => client.invalidateQueries({ queryKey: queries.valueMeta(path).queryKey }),
    // Some of it may have been saved, and the next try has to start from there.
    onError: async () => {
      // The failure isn't said until this is done, so it can't take long.
      const signal = AbortSignal.timeout(5000)
      const meta = await request<Meta>(`${metaUrl(path)}?displayUnitsOverride=true`, { signal }).catch(() => undefined)
      if (meta) connection.feed(SELF).setMeta(path, meta)
    }
  })
}

const NO_CONVERSION: Conversion = { toShown: (v) => v, toStored: (v) => v }

/**
 * The units a value can be shown in, which of them the server's preferences pick, and how to turn numbers between how
 * it's stored and how it's shown.
 */
export function useUnits(item: Item) {
  const units = item.meta?.units
  const shown = item.meta?.displayUnits
  const definitionsQuery = useQuery(queries.unitDefinitions)
  const active = useActiveUnits()
  const categoriesQuery = useQuery(queries.unitCategories)
  const needsCategory = !!units && !shown?.category
  const fallbackQuery = useQuery({ ...queries.defaultCategory(item.path), enabled: needsCategory })
  const definitions = definitionsQuery.data
  const categories = categoriesQuery.data
  const fallback = fallbackQuery.data
  const category =
    shown?.category ??
    fallback?.category ??
    Object.entries(categories?.categoryToBaseUnit ?? {}).find(([, base]) => base === units)?.[0]
  const chosen = category ? active.categories[category] : undefined
  const preference: Preference = {
    category,
    targetUnit: chosen?.targetUnit,
    displayFormat: chosen?.displayFormat,
    custom: shown?.category === 'custom' ? shown : undefined
  }
  const { formula, inverseFormula } = shown ?? {}
  const conversion: Conversion =
    formula && inverseFormula
      ? { toShown: (v) => convert(v, formula) ?? v, toStored: (v) => convert(v, inverseFormula) ?? v }
      : NO_CONVERSION
  return {
    // A server without unit preferences still gets the form, once it has said so.
    isReady:
      definitionsQuery.isFetched &&
      active.isFetched &&
      categoriesQuery.isFetched &&
      (!needsCategory || fallbackQuery.isFetched),
    conversion,
    preference,
    /** The unit numbers in the form are in. */
    symbol: (formula && inverseFormula ? shown?.symbol : undefined) ?? units,
    choices: units ? (definitions?.[units]?.conversions ?? {}) : {},
    storedIn: Object.keys(definitions ?? {}),
    preferredSymbol: chosen?.symbol
  }
}
