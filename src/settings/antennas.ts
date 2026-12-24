import type { RJSFSchema } from '@rjsf/utils'
import type { GnssSensor, GnssSettings } from '@/server/types'
import { explain } from './schema'

export const explainErrors = explain({}, { source: 'Choose a source' })

interface AntennaForm {
  correction: GnssSettings['correction']
  antennas: { id?: string; source?: string; fromBow?: number; side?: 'port' | 'starboard'; fromCenter?: number }[]
}

const meters = (title: string, description?: string): RJSFSchema => ({
  type: 'number',
  title: `${title} (m)`,
  minimum: 0,
  ...(description && { description })
})

export function antennaSchema(sources: string[]): RJSFSchema {
  return {
    type: 'object',
    properties: {
      correction: {
        type: 'string',
        title: 'Reported position',
        description: 'Chart plotters and AIS expect the middle of the boat. This needs the length and beam.',
        default: 'off',
        oneOf: [
          { const: 'off', title: 'Position of the antenna' },
          { const: 'replace', title: 'Position of the middle of the boat' },
          { const: 'both', title: 'Both, as separate sources' }
        ]
      },
      antennas: {
        type: 'array',
        title: 'Antennas',
        items: {
          type: 'object',
          title: 'Antenna',
          required: ['source'],
          properties: {
            source: { type: 'string', title: 'Source', enum: sources },
            fromBow: meters('From the bow'),
            side: {
              type: 'string',
              title: 'Side',
              default: 'starboard',
              oneOf: [
                { const: 'port', title: 'Port' },
                { const: 'starboard', title: 'Starboard' }
              ]
            },
            fromCenter: meters('From the centerline', 'How far to the side. Zero when it is on the centerline.')
          }
        }
      }
    }
  }
}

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

/** Sources that report a position, and any already set up that are quiet right now. */
export const sourcesFor = (reporting: string[], { sensors }: GnssSettings) =>
  [...new Set([...reporting, ...sensors.map((s) => s.$source).filter(Boolean)])].sort()
