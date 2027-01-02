import type { RJSFSchema } from '@rjsf/utils'
import type { GnssSensor, GnssSettings } from '@/server/types'
import { asFile, explainFor, schemaFor } from './binding'
import antennasFile from './forms/antennas.json'

export const explainErrors = explainFor(asFile(antennasFile))

interface AntennaForm {
  correction: GnssSettings['correction']
  antennas: { id?: string; source?: string; fromBow?: number; side?: 'port' | 'starboard'; fromCenter?: number }[]
}

const file = asFile(antennasFile)

/** The form, with the sources an antenna can be. */
export const antennaSchema = (sources: string[]): RJSFSchema => schemaFor(file, {}, { positionSources: sources })

export function toForm({ correction, sensors }: GnssSettings): AntennaForm {
  return {
    correction,
    antennas: sensors.map((s) => ({
      id: s.sensorId,
      source: s.$source || undefined,
      fromBow: s.fromBow ?? undefined,
      // Asked as a side and a distance, because some phone keyboards have no minus key.
      side: s.fromCenter !== null && s.fromCenter < 0 ? 'port' : 'starboard',
      fromCenter: s.fromCenter === null ? undefined : Math.abs(s.fromCenter)
    }))
  }
}

export function toServer(form: Record<string, unknown>): GnssSettings {
  const { correction = 'off', antennas = [] } = form as Partial<AntennaForm>
  const taken = new Set(antennas.map((a) => a.id).filter(Boolean))
  let next = 1
  const newId = () => {
    while (taken.has(`gnss${next}`)) next++
    taken.add(`gnss${next}`)
    return `gnss${next}`
  }
  const sensors = antennas.map((a): GnssSensor => ({
    sensorId: a.id ?? newId(),
    $source: a.source ?? '',
    fromBow: a.fromBow ?? null,
    fromCenter: a.fromCenter === undefined ? null : a.side === 'port' && a.fromCenter ? -a.fromCenter : a.fromCenter
  }))
  return { correction, sensors }
}

/** What Signal K adds to an antenna's name for the source of the position it corrected. An antenna with that source does nothing. */
const CORRECTED = '.ccrp'

/** Receivers that report a position, and any already set up that are quiet right now. */
export const sourcesFor = (reporting: string[], { sensors }: GnssSettings) =>
  [
    ...new Set([...reporting.filter((s) => !s.endsWith(CORRECTED)), ...sensors.map((s) => s.$source).filter(Boolean)])
  ].sort()
