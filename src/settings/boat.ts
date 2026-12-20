import type { RJSFSchema, RJSFValidationError } from '@rjsf/utils'
import type { Vessel } from '@/server/types'

/** AIS ship types a boat is likely to be, then the rest. From ITU-R M.1371. */
const SHIP_TYPES: [number, string][] = [
  [36, 'Sailing'],
  [37, 'Pleasure craft'],
  [30, 'Fishing'],
  [31, 'Towing'],
  [32, 'Towing, longer than 200 m or wider than 25 m'],
  [33, 'Dredging or underwater operations'],
  [34, 'Diving operations'],
  [35, 'Military operations'],
  [40, 'High-speed craft'],
  [50, 'Pilot vessel'],
  [51, 'Search and rescue'],
  [52, 'Tug'],
  [53, 'Port tender'],
  [54, 'Anti-pollution'],
  [55, 'Law enforcement'],
  [58, 'Medical transport'],
  [60, 'Passenger'],
  [70, 'Cargo'],
  [80, 'Tanker'],
  [20, 'Wing in ground'],
  [90, 'Other']
]

const LENGTHS = ['length', 'beam', 'draft', 'height'] as const
const meters = (title: string, description?: string): RJSFSchema => ({
  type: 'number',
  title: `${title} (m)`,
  exclusiveMinimum: 0,
  ...(description && { description })
})

export const boatSchema: RJSFSchema = {
  type: 'object',
  properties: {
    name: { type: 'string', title: 'Name' },
    mmsi: {
      type: 'string',
      title: 'MMSI',
      description: 'The nine digits that identify the boat on AIS and DSC radio. Leave it empty if it has none.',
      pattern: '^[0-9]{9}$'
    },
    callsignVhf: { type: 'string', title: 'Call sign' },
    aisShipType: {
      type: 'integer',
      title: 'Ship type',
      description: 'What AIS tells other boats about this one.',
      oneOf: SHIP_TYPES.map(([id, title]) => ({ const: id, title }))
    },
    hullType: {
      type: 'string',
      title: 'Hull',
      oneOf: [
        { const: 'monohull', title: 'Monohull' },
        { const: 'catamaran', title: 'Catamaran' },
        { const: 'trimaran', title: 'Trimaran' }
      ]
    },
    length: meters('Length overall'),
    beam: meters('Beam'),
    draft: meters('Draft', 'The deepest point of the boat below the water.'),
    height: meters('Height', 'From the water to the top of the mast or highest point, for bridges.')
  }
}

/** The server's values as the form expects them. Fields the form doesn't show, such as the UUID, are carried along. */
export function toForm(vessel: Vessel): Record<string, unknown> {
  const form: Record<string, unknown> = { ...vessel }
  for (const name of LENGTHS) form[name] = numberOrNothing(vessel[name])
  form.aisShipType = numberOrNothing(vessel.aisShipType)
  for (const name of ['name', 'mmsi', 'callsignVhf', 'hullType'] as const) form[name] = vessel[name] || undefined
  return form
}

/**
 * What to send back. The server replaces the whole boat, so everything goes, but an empty number has to be left out:
 * the server would save it as zero.
 */
export function toServer(form: Record<string, unknown>): Vessel {
  const vessel = Object.fromEntries(
    Object.entries(form).filter(([, value]) => value !== undefined && value !== null && value !== '')
  ) as Vessel
  // The legacy GPS offsets are sent back even when empty, so the server keeps them as they were.
  if ('gpsFromBow' in form) vessel.gpsFromBow = form.gpsFromBow as number | null
  if ('gpsFromCenter' in form) vessel.gpsFromCenter = form.gpsFromCenter as number | null
  return vessel
}

/** Says what is wrong in words rather than as a rule. */
export const explainErrors = (errors: RJSFValidationError[]) =>
  errors.map((error) =>
    error.name === 'pattern' && error.property === '.mmsi' ? { ...error, message: 'Use nine digits' } : error
  )

function numberOrNothing(value: unknown) {
  if (value === undefined || value === null || value === '') return undefined
  const number = Number(value)
  return Number.isFinite(number) ? number : undefined
}
