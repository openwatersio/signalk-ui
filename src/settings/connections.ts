import type { RJSFSchema } from '@rjsf/utils'
import type { Connection } from '@/server/types'
import { explain } from './schema'

type Field =
  'device' | 'baudrate' | 'host' | 'port' | 'interface' | 'selfHandling' | 'selfsignedcert' | 'gpio' | 'gpioInvert'

interface Kind {
  title: string
  fields: Field[]
  /** Defaults for a new connection of this kind. */
  defaults?: Record<string, unknown>
  /** What a new connection of this kind is saved with that isn't on the form. */
  hidden?: Record<string, unknown>
}

/**
 * Makes Signal K a device on the bus. A Yacht Devices connection with this unset only receives: the server's driver sends
 * nothing until it is either true or false.
 */
const AS_DEVICE = { createDevice: true }

/** How each type of connection can reach its data, and what that needs. These follow what the server's streams accept. */
const KINDS: Record<string, { title: string; kinds: Record<string, Kind> }> = {
  NMEA2000: {
    title: 'NMEA 2000',
    kinds: {
      'ngt-1-canboatjs': {
        title: 'Actisense NGT-1, over USB',
        fields: ['device', 'baudrate'],
        defaults: { baudrate: 115200 }
      },
      'ikonvert-canboatjs': { title: 'Digital Yacht iKonvert, over USB', fields: ['device'] },
      'ydwg02-usb-canboatjs': {
        title: 'Yacht Devices YDNU-02 or YDWG-02, over USB',
        fields: ['device'],
        hidden: AS_DEVICE
      },
      'ydwg02-canboatjs': {
        title: 'Yacht Devices YDWG-02 or YDEN-02, over TCP',
        fields: ['host', 'port'],
        hidden: AS_DEVICE
      },
      'ydwg02-udp-canboatjs': {
        title: 'Yacht Devices YDWG-02 or YDEN-02, over UDP',
        fields: ['host', 'port'],
        hidden: AS_DEVICE
      },
      'navlink2-tcp-canboatjs': { title: 'Digital Yacht NavLink 2, over TCP', fields: ['host', 'port'] },
      'w2k-1-n2k-ascii-canboatjs': { title: 'Actisense W2K-1, N2K ASCII', fields: ['host', 'port'] },
      'w2k-1-n2k-actisense-canboatjs': { title: 'Actisense W2K-1, Actisense format', fields: ['host', 'port'] },
      'canbus-canboatjs': {
        title: 'CAN bus on Signal K’s computer (SocketCAN)',
        fields: ['interface'],
        defaults: { interface: 'can0' }
      }
    }
  },
  NMEA0183: {
    title: 'NMEA 0183',
    kinds: {
      serial: { title: 'Serial port or USB', fields: ['device', 'baudrate'], defaults: { baudrate: 4800 } },
      tcp: { title: 'TCP, from another device', fields: ['host', 'port'], defaults: { port: 10110 } },
      udp: { title: 'UDP', fields: ['port'], defaults: { port: 10110 } },
      gpsd: { title: 'gpsd', fields: ['host', 'port'], defaults: { host: 'localhost', port: 2947 } }
    }
  },
  SignalK: {
    title: 'Signal K',
    kinds: {
      ws: { title: 'WebSocket', fields: ['host', 'port', 'selfHandling'], defaults: { port: 3000 } },
      wss: {
        title: 'Secure WebSocket',
        fields: ['host', 'port', 'selfHandling', 'selfsignedcert'],
        defaults: { port: 3443 }
      },
      tcp: { title: 'TCP', fields: ['host', 'port', 'selfHandling'], defaults: { port: 8375 } },
      udp: { title: 'UDP', fields: ['port', 'selfHandling'] }
    }
  },
  Seatalk: {
    title: 'SeaTalk 1, through GPIO',
    kinds: {
      gpiod: { title: 'gpiod', fields: ['gpio', 'gpioInvert'] },
      pigpio: { title: 'pigpio', fields: ['gpio', 'gpioInvert'] }
    }
  }
}

/**
 * What a new connection of each type is saved with that isn't on the form, as the standard admin UI saves it. The server
 * does something else without them, and a saved connection keeps what it has.
 */
const HIDDEN: Record<string, Record<string, unknown>> = {
  // Tells devices apart by the name each one keeps, rather than its address on the bus, which can change.
  NMEA2000: { useCanName: true },
  FileStream: { useCanName: true },
  // The byte order that ShipModul multiplexers send NMEA 2000 in.
  NMEA0183: { mxpgnBusOrder: false }
}

/** Older names the server still reads for these. */
const OLDER: Record<string, string[]> = { NMEA0183: ['littleEndianMXPGN'] }

const FILE_TYPES = [
  { const: 'NMEA0183', title: 'NMEA 0183' },
  { const: 'NMEA2000JS', title: 'NMEA 2000, canboat JSON' },
  { const: 'NMEA2000YD', title: 'NMEA 2000, Yacht Devices' },
  { const: 'NMEA2000IK', title: 'NMEA 2000, iKonvert' },
  { const: 'SignalK', title: 'Signal K' },
  { const: 'Multiplexed', title: 'Multiplexed' }
]

export const typeTitle = (c: Pick<Connection, 'type' | 'options'>) => {
  if (c.type === 'FileStream') return 'Playback from a file'
  const type = KINDS[c.type]
  const kind = type?.kinds[String(c.options?.type)]
  return [type?.title ?? c.type, kind?.title].filter(Boolean).join(' · ')
}

const SELF_HANDLING = [
  { const: 'useRemoteSelf', title: 'Same as this boat' },
  { const: 'noSelf', title: 'Another boat' }
]

const fieldSchemas = (ports: string[], current?: Connection): Record<Field, RJSFSchema> => ({
  device: {
    type: 'string',
    title: 'Port',
    ...(ports.length && { examples: ports }),
    description: 'Such as /dev/ttyUSB0. Names under /dev/serial/by-id stay the same after a restart.'
  },
  baudrate: { type: 'integer', title: 'Baud rate' },
  host: { type: 'string', title: 'Address', description: 'Its IP address or name on the network.' },
  port: { type: 'integer', title: 'Network port', minimum: 1, maximum: 65535 },
  interface: { type: 'string', title: 'Interface', description: 'Such as can0.' },
  selfHandling: {
    type: 'string',
    title: 'Remote boat',
    description: 'The boat the other Signal K server is on.',
    default: 'useRemoteSelf',
    oneOf: withCurrent(SELF_HANDLING, current?.options?.selfHandling, { manualSelf: 'Set by hand' })
  },
  selfsignedcert: { type: 'boolean', title: 'Accept a self-signed certificate' },
  gpio: { type: 'string', title: 'GPIO pin', description: 'Such as GPIO4.' },
  gpioInvert: { type: 'boolean', title: 'Invert the signal' }
})

/** A value the server has that isn't one of the choices stays one, so saving doesn't change it. */
function withCurrent(choices: { const: string; title: string }[], value: unknown, titles: Record<string, string> = {}) {
  if (typeof value !== 'string' || !value || choices.some((c) => c.const === value)) return choices
  return [...choices, { const: value, title: titles[value] ?? value }]
}

/** Dots would split its data's source, and "new" is the address of the page that adds one. */
const ID_PATTERN = '^(?!new$)[^.\\s]+$'
export const explainErrors = explain(
  { '.id': 'Use a name other than “new”, without spaces or dots' },
  {
    id: 'Enter a name',
    device: 'Enter a port',
    host: 'Enter an address',
    interface: 'Enter an interface',
    gpio: 'Enter a pin',
    filename: 'Enter the path of a file'
  }
)

/**
 * One form for every type: choosing a type, then how it connects, brings up the fields that need. A current setting this
 * form doesn't know stays a choice, so opening and saving changes nothing.
 */
export function connectionSchema(ports: string[], current?: Connection): RJSFSchema {
  const fields = fieldSchemas(ports, current)
  const known = { ...KINDS }
  if (
    current &&
    current.type in KINDS &&
    current.options?.type &&
    !(String(current.options.type) in KINDS[current.type]!.kinds)
  )
    known[current.type] = {
      ...KINDS[current.type]!,
      kinds: {
        ...KINDS[current.type]!.kinds,
        [String(current.options.type)]: { title: String(current.options.type), fields: [] }
      }
    }
  const types = [
    ...Object.entries(known).map(([value, t]): RJSFSchema => ({ const: value, title: t.title })),
    { const: 'FileStream', title: 'Playback from a file' }
  ]
  return {
    type: 'object',
    required: ['id', 'type'],
    properties: {
      id: {
        type: 'string',
        title: 'Name',
        description: 'No spaces or dots. Its sources’ names start with it.',
        // One made elsewhere keeps its name.
        ...((!current || new RegExp(ID_PATTERN).test(current.id)) && { pattern: ID_PATTERN })
      },
      enabled: { type: 'boolean', title: 'Turned on', default: true },
      logging: {
        type: 'boolean',
        title: 'Keep a data log',
        description: 'Records what it receives, in Settings › Data logs.',
        default: false
      },
      type: { type: 'string', title: 'Type', oneOf: types }
    },
    dependencies: {
      type: {
        oneOf: [
          ...Object.entries(known).map(([value, t]): RJSFSchema => ({
            properties: {
              type: { const: value },
              kind: {
                type: 'string',
                title: 'Connection method',
                oneOf: Object.entries(t.kinds).map(([k, kind]) => ({ const: k, title: kind.title }))
              }
            },
            required: ['kind'],
            dependencies: {
              kind: {
                oneOf: Object.entries(t.kinds).map(([k, kind]): RJSFSchema => ({
                  properties: {
                    kind: { const: k },
                    ...Object.fromEntries(
                      kind.fields.map((f) => [
                        f,
                        { ...fields[f], ...(kind.defaults?.[f] !== undefined && { default: kind.defaults[f] }) }
                      ])
                    )
                  },
                  required: kind.fields.filter(
                    (f) => f === 'device' || f === 'host' || f === 'interface' || f === 'gpio'
                  )
                }))
              }
            }
          })),
          {
            properties: {
              type: { const: 'FileStream' },
              dataType: { type: 'string', title: 'Format', default: 'NMEA0183', oneOf: FILE_TYPES },
              filename: {
                type: 'string',
                title: 'File',
                description: 'Its full path on the computer Signal K runs on.'
              }
            },
            required: ['dataType', 'filename']
          }
        ]
      }
    }
  }
}

export type ConnectionForm = {
  id?: string
  enabled?: boolean
  logging?: boolean
  type?: string
  kind?: string
} & Record<string, unknown>

export function toForm(c: Connection): ConnectionForm {
  const { type: kind, ...options } = c.options ?? {}
  return {
    ...options,
    id: c.id,
    enabled: c.enabled,
    logging: c.logging,
    type: c.type,
    kind: kind as string | undefined
  }
}

/** The fields a type and kind shows, so a value typed for another kind isn't sent. */
function shownFields(type?: string, kind?: string): string[] {
  if (type === 'FileStream') return ['dataType', 'filename']
  return KINDS[type ?? '']?.kinds[kind ?? '']?.fields ?? []
}

/**
 * What to save besides the fields. A connection that only changes how it connects still has the same devices, so it
 * keeps what it has, set or not. What its old way of connecting never had starts as it does for a new connection.
 */
function hiddenOptions(type: string, kind?: string, original?: Connection): Record<string, unknown> {
  const ofKind = KINDS[type]?.kinds[kind ?? '']?.hidden
  if (original?.type !== type) return { ...HIDDEN[type], ...ofKind }
  const before = original.options ?? {}
  const had = KINDS[type]?.kinds[String(before.type)]?.hidden ?? {}
  const names = [...Object.keys({ ...HIDDEN[type], ...ofKind }), ...(OLDER[type] ?? [])]
  return {
    ...Object.fromEntries(Object.entries(ofKind ?? {}).filter(([name]) => !(name in had))),
    ...Object.fromEntries(Object.entries(before).filter(([name]) => names.includes(name)))
  }
}

/**
 * The server merges options into what it has, and drops all of them when the kind changes. Lists it keeps whole, such as
 * talker groups, go back as they were.
 */
export function toServer(form: ConnectionForm, original?: Connection): Connection {
  const { id = '', enabled = true, logging = false, type = '', kind } = form
  const sameKind = original && original.type === type && original.options?.type === kind
  const defaults = KINDS[type]?.kinds[kind ?? '']?.defaults ?? {}
  const shown = Object.fromEntries(shownFields(type, kind).map((f) => [f, form[f] ?? defaults[f]]))
  // Set by hand means the boat it names, which the form doesn't show.
  if (shown.selfHandling === 'manualSelf' && form.remoteSelf !== undefined) shown.remoteSelf = form.remoteSelf
  return {
    id,
    enabled,
    logging,
    type,
    options: {
      ...(sameKind ? original.options : hiddenOptions(type, kind, original)),
      ...(kind !== undefined && { type: kind }),
      ...shown
    },
    ...(original && { originalId: original.id })
  }
}
