import type { RJSFSchema } from '@rjsf/utils'
import type { Connection, Status } from '@/server/types'
import { isWebSocket } from './remoteAccess'
import { explain } from './schema'

type Field =
  | 'device'
  | 'baudrate'
  | 'host'
  | 'port'
  | 'inputPort'
  | 'format'
  | 'password'
  | 'interface'
  | 'selfHandling'
  | 'selfsignedcert'
  | 'gpio'
  | 'gpioInvert'

interface Kind {
  title: string
  fields: Field[]
  /** What it works without, when it was never set. The server keeps a value that is only left out. */
  optional?: Field[]
  /** Defaults for a new connection of this kind. */
  defaults?: Record<string, unknown>
  /** What a new connection of this kind is saved with that isn't on the form. */
  hidden?: Record<string, unknown>
  /** Signal K runs canboat's own programs for it, which don't come with it. */
  needsCanboat?: boolean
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
        optional: ['host'],
        hidden: AS_DEVICE
      },
      'navlink2-tcp-canboatjs': { title: 'Digital Yacht NavLink 2, over TCP', fields: ['host', 'port'] },
      'w2k-1-n2k-ascii-canboatjs': { title: 'Actisense W2K-1, N2K ASCII', fields: ['host', 'port'] },
      'w2k-1-n2k-actisense-canboatjs': { title: 'Actisense W2K-1, Actisense format', fields: ['host', 'port'] },
      'canbus-canboatjs': {
        title: 'CAN bus on Signal K’s computer (SocketCAN)',
        fields: ['interface'],
        defaults: { interface: 'can0' }
      },
      'maretron-ipg-canboatjs': {
        title: 'Maretron IPG100, over TCP',
        fields: ['host', 'port', 'password'],
        // The name it gives itself on the network.
        defaults: { host: 'ipg100', port: 6543 }
      },
      'n2k-ip-gateway-canboatjs': {
        title: 'Another gateway, over TCP',
        fields: ['host', 'port', 'format'],
        defaults: { port: 2599, format: 'candump3' }
      },
      'canboat-csv-canboatjs': {
        title: 'canboat-pipeline, over TCP',
        fields: ['host', 'port', 'inputPort'],
        defaults: { port: 2603, inputPort: 2600 }
      },
      'ngt-1': {
        title: 'Actisense NGT-1, over USB, read by canboat',
        fields: ['device', 'baudrate'],
        defaults: { baudrate: 115200 },
        needsCanboat: true
      },
      canbus: {
        title: 'CAN bus on Signal K’s computer, read by canboat',
        fields: ['interface'],
        defaults: { interface: 'can0' },
        needsCanboat: true
      }
    }
  },
  NMEA0183: {
    title: 'NMEA 0183',
    kinds: {
      serial: { title: 'Serial port or USB', fields: ['device', 'baudrate'], defaults: { baudrate: 4800 } },
      tcp: { title: 'TCP, from another device', fields: ['host', 'port'], defaults: { port: 10110 } },
      tcpserver: { title: 'TCP, sent to Signal K, usually on port 10110', fields: [] },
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
      udp: { title: 'UDP', fields: ['port', 'selfHandling'] },
      serial: { title: 'Serial port or USB', fields: ['device', 'baudrate'] }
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
/** Signal K reads it with canboat's own program, like the ways of connecting that need canboat. */
const CANBOAT_FILE = { const: 'NMEA2000', title: 'NMEA 2000, read by canboat' }

export const typeTitle = (c: Pick<Connection, 'type' | 'options'>) => {
  if (c.type === 'FileStream') return 'Playback from a file'
  const type = KINDS[c.type]
  const kind = type?.kinds[String(c.options?.type)]
  return [type?.title ?? c.type, kind?.title].filter(Boolean).join(' · ')
}

/** How a connection is doing, from what the server last said about it and how many updates a second it sends. */
export function healthOf(c: Connection, statuses: Status[] | undefined, rate: number | undefined) {
  const status = statuses?.find((s) => s.statusType === 'provider' && s.id === c.id)
  if (c.enabled === false) return { text: 'Disabled', isProblem: false }
  if (status?.type === 'error') return { text: status.message, isProblem: true }
  const flow = rate === undefined ? undefined : rate ? `${Math.round(rate)} updates a second` : 'No data coming in'
  return { text: [flow, status?.message].filter(Boolean).join(' · ') || typeTitle(c), isProblem: rate === 0 }
}

/** What another gateway can send, by the names canboat gives them. */
const FORMATS = [
  { const: 'candump3', title: 'candump3' },
  { const: 'candump2', title: 'candump2' },
  { const: 'candump1', title: 'candump1' },
  { const: 'ydraw', title: 'Yacht Devices RAW' },
  { const: 'actisense', title: 'Actisense, separated by commas' },
  { const: 'actisense-n2k-ascii', title: 'Actisense N2K ASCII' },
  { const: 'pcdin', title: 'PCDIN' }
]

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
  baudrate: { type: 'integer', title: 'Baud rate', minimum: 1 },
  host: { type: 'string', title: 'Address', description: 'Its IP address or name on the network.' },
  port: { type: 'integer', title: 'Network port', minimum: 1, maximum: 65535 },
  inputPort: {
    type: 'integer',
    title: 'Sending port',
    description: 'The network port that takes what Signal K sends.',
    minimum: 1,
    maximum: 65535
  },
  format: { type: 'string', title: 'Format', oneOf: withCurrent(FORMATS, current?.options?.format) },
  password: {
    type: 'string',
    format: 'password',
    title: 'Password',
    description: 'Only if the gateway has one.',
    // The server's driver stops without an error on any other.
    pattern: '^[^"\\t\\r\\n\\0]*$'
  },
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
const ID_PATTERN = '^(?![Nn][Ee][Ww]$)[^.\\s]+$'
export const explainErrors = explain(
  {
    '.id': 'Use a name other than “new”, without spaces or dots',
    '.password': 'Signal K can’t use a password with quotation marks or tabs'
  },
  {
    id: 'Enter a name',
    device: 'Enter a port',
    baudrate: 'Enter a baud rate',
    host: 'Enter an address',
    interface: 'Enter an interface',
    gpio: 'Enter a pin',
    filename: 'Enter the path of a file'
  }
)

/**
 * One form for every type: choosing a type, then how it connects, brings up the fields that need. A current setting this
 * form doesn't know stays a choice, so opening and saving changes nothing. So does one that needs canboat without it.
 */
export function connectionSchema(ports: string[], current?: Connection, hasCanboat = false): RJSFSchema {
  const fields = fieldSchemas(ports, current)
  const isOffered = (type: string, [name, kind]: [string, Kind]) =>
    !kind.needsCanboat || hasCanboat || (current?.type === type && current.options?.type === name)
  const fileTypes = withCurrent(hasCanboat ? [...FILE_TYPES, CANBOAT_FILE] : FILE_TYPES, current?.options?.dataType, {
    NMEA2000: CANBOAT_FILE.title
  })
  const known = Object.fromEntries(
    Object.entries(KINDS).map(([type, t]) => [
      type,
      { ...t, kinds: Object.fromEntries(Object.entries(t.kinds).filter((kind) => isOffered(type, kind))) }
    ])
  )
  if (
    current &&
    current.type in KINDS &&
    current.options?.type &&
    !(String(current.options.type) in KINDS[current.type]!.kinds)
  )
    known[current.type] = {
      ...known[current.type]!,
      kinds: {
        ...known[current.type]!.kinds,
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
      enabled: { type: 'boolean', title: 'Enabled', default: true },
      logging: {
        type: 'boolean',
        title: 'Keep a data log',
        description: 'Records what it receives, in Settings › Data logs.',
        default: false
      },
      // A new connection starts as the first type, and each type as its first method, which the menus show.
      type: { type: 'string', title: 'Type', default: types[0]!.const, oneOf: types }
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
                default: Object.keys(t.kinds)[0],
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
                    (f) =>
                      !(kind.optional?.includes(f) && !current?.options?.[f]) &&
                      (['device', 'host', 'interface', 'gpio'].includes(f) ||
                        (f === 'baudrate' && !kind.defaults?.baudrate))
                  )
                }))
              }
            }
          })),
          {
            properties: {
              type: { const: 'FileStream' },
              dataType: { type: 'string', title: 'Format', default: 'NMEA0183', oneOf: fileTypes },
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

/** Settings that are whole numbers. The standard admin UI saves some of them as text, which is empty when cleared. */
const NUMBERS = ['baudrate', 'port', 'inputPort']

export function toForm(c: Connection): ConnectionForm {
  const { type: kind, ...options } = c.options ?? {}
  return {
    // What was cleared can be kept as empty text, and is as empty as what was never set.
    ...Object.fromEntries(Object.entries(options).filter(([, value]) => value !== '')),
    ...Object.fromEntries(
      NUMBERS.filter((name) => /^\s*\d*\s*$/.test(String(options[name]))).map((name) => [
        name,
        String(options[name]).trim() ? Number(options[name]) : undefined
      ])
    ),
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
  const { hidden: ofKind } = KINDS[type]?.kinds[kind ?? ''] ?? {}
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
  // The server keeps what it has for anything left out.
  if ('password' in shown && sameKind && original.options?.password && !shown.password) shown.password = ''
  // Set by hand means the boat it names, which the form doesn't show.
  if (shown.selfHandling === 'manualSelf' && form.remoteSelf !== undefined) shown.remoteSelf = form.remoteSelf
  // Without it here, the server would keep the one it has.
  if (type === 'SignalK' && isWebSocket(kind) && (form.token || original?.options?.token))
    shown.token = form.token ?? ''
  const hidden: Record<string, unknown> = sameKind ? { ...original.options } : hiddenOptions(type, kind, original)
  // With no address it would send to every device on the network, so it only listens until it has one.
  if (kind === 'ydwg02-udp-canboatjs') {
    if (!shown.host && !sameKind) delete hidden.createDevice
    else if (shown.host && !original?.options?.host) hidden.createDevice ??= true
  }
  return {
    id,
    enabled,
    logging,
    type,
    options: {
      ...hidden,
      ...(kind !== undefined && { type: kind }),
      ...shown
    },
    ...(original && { originalId: original.id })
  }
}

/* What Signal K found on the network */

/** The names of the ones on the list, with the type under each, and how it connects where only that tells two apart. */
export function describeFound(found: Connection[]) {
  const rows = found.map((c) => ({ connection: c, name: foundName(c), line: KINDS[c.type]?.title ?? c.type }))
  const isAlike = (a: (typeof rows)[number]) =>
    rows.some((b) => b !== a && b.name === a.name && b.connection.type === a.connection.type)
  return rows.map((row) => (isAlike(row) ? { ...row, line: typeTitle(row.connection) } : row))
}

/** Signal K names another server by its protocol, host, port and address together. The host is what people know. */
const foundName = ({ id, type, options }: Connection) =>
  (type === 'SignalK' && String(options?.host ?? '').replace(/\.$/, '')) || id

/**
 * The form for one that was found, turned on or off as Signal K offers it: another server is off, since it can be someone
 * else's boat. A name can't have dots or spaces, or be one that another connection has.
 */
export function foundForm(found: Connection, existing: Connection[]): ConnectionForm {
  const name = foundName(found)
    .replace(/\.local$/i, '')
    .replace(/[^\p{L}\p{N}_-]+/gu, '-')
    .replace(/^-+|-+$/g, '')
  const isTaken = (id: string) => id.toLowerCase() === 'new' || existing.some((c) => c.id === id)
  let id = name
  for (let n = 2; isTaken(id); n++) id = `${name}-${n}`
  return { ...toForm(found), id, enabled: found.enabled ?? found.type !== 'SignalK', logging: false }
}

/** Leaves out what is already a connection. The server misses one whose port was saved as a number, or as text. */
export const notAdded = (found: Connection[], existing: Connection[]) =>
  found.filter(({ type, options: f }) =>
    existing.every(
      ({ type: other, options: c }) =>
        type !== other ||
        f?.type !== c?.type ||
        String(f?.port) !== String(c?.port) ||
        // One that sends to everyone has no address to tell it by.
        (!!f?.host && f.host !== c?.host && f.address !== c?.host)
    )
  )
