import type { Item } from './model'

/**
 * A source reference, as in an item's `$source`, is the connection's ID followed by the device behind it:
 * `venus.com.victronenergy.tank.23` is device `com.victronenergy.tank.23` on connection `venus`, and `can0.115` is
 * NMEA 2000 address 115 on `can0`. A plugin's own data has no device part.
 */
export const connectionOf = (ref: string) => ref.split('.')[0]!

export const deviceOf = (ref: string) => {
  const dot = ref.indexOf('.')
  return dot === -1 ? '' : ref.slice(dot + 1)
}

/**
 * The source a device's address is for. A source with no device goes by its connection's name, and a device can have
 * that name too, so its address says that it is the device.
 */
export const sourceAt = (connection: string, device: string, isDevice: boolean) =>
  device !== connection || isDevice ? `${connection}.${device}` : connection

/** Every source that reports something, by connection, each in order. */
export function connectionsOf(items: Iterable<Item>): Map<string, string[]> {
  const refs = new Set<string>()
  for (const item of items) for (const ref of Object.keys(item.values)) refs.add(ref)
  const connections = new Map<string, string[]>()
  for (const ref of [...refs].sort(byDevice)) {
    const connection = connectionOf(ref)
    connections.set(connection, [...(connections.get(connection) ?? []), ref])
  }
  return new Map([...connections].sort(([a], [b]) => a.localeCompare(b)))
}

/** Devices in natural order, so address 9 comes before 10. */
const byDevice = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true })

/** Whether a reading's source is `ref`, or, when `ref` names a whole connection, one of its devices. */
export const isFrom = (reading: string, ref: string) =>
  reading === ref || (!deviceOf(ref) && connectionOf(reading) === ref)

/**
 * The data one source reports, as if it were the only one: each value is that source's own reading, whichever source
 * Signal K is using. A connection's ID stands for all of its devices. Where more than one of them reports a value, it's
 * the one Signal K is using, or failing that, the one heard last.
 */
export function fromSource(items: Iterable<Item>, ref: string): Item[] {
  const found: Item[] = []
  for (const item of items) {
    const refs = Object.keys(item.values).filter((r) => isFrom(r, ref))
    if (!refs.length) continue
    const values = Object.fromEntries(refs.map((r) => [r, item.values[r]!]))
    const chosen =
      item.$source && refs.includes(item.$source)
        ? item.$source
        : refs.reduce((a, b) => ((values[b]!.heardAt ?? 0) > (values[a]!.heardAt ?? 0) ? b : a))
    const reading = values[chosen]!
    found.push({
      ...item,
      value: reading.value,
      $source: chosen,
      timestamp: reading.timestamp,
      heardAt: reading.heardAt,
      timedOut: reading.timedOut,
      lastTimestamp: reading.lastTimestamp,
      values
    })
  }
  return found
}

/** What the server knows about one device, from /signalk/v1/api/sources. */
export interface DeviceInfo {
  talker?: string
  n2k?: {
    manufacturerCode?: string
    modelId?: string
    deviceInstance?: number
    softwareVersionCode?: string
    modelSerialCode?: string
    [key: string]: unknown
  }
  [key: string]: unknown
}

export type SourcesTree = Record<string, Record<string, unknown> & { type?: string; label?: string }>

export function deviceInfo(tree: SourcesTree | undefined, ref: string): DeviceInfo | undefined {
  const device = tree?.[connectionOf(ref)]?.[deviceOf(ref)]
  return typeof device === 'object' && device !== null ? (device as DeviceInfo) : undefined
}

/** The kinds of equipment behind the NMEA 0183 talker IDs boats see most. */
const TALKERS: Record<string, string> = {
  AG: 'Autopilot',
  AI: 'AIS',
  AP: 'Autopilot',
  BD: 'GPS',
  EC: 'Chart plotter',
  GA: 'GPS',
  GB: 'GPS',
  GL: 'GPS',
  GN: 'GPS',
  GP: 'GPS',
  HC: 'Compass',
  HE: 'Gyro compass',
  II: 'Instruments',
  IN: 'Instruments',
  RA: 'Radar',
  SD: 'Depth sounder',
  VD: 'Speed log',
  VW: 'Speed log',
  WI: 'Weather station',
  YX: 'Transducer'
}

/** What to call a device: the name someone gave it, its model, the kind of equipment its talker ID says, or its ID. */
export function deviceName(ref: string, aliases: Record<string, string> = {}, info?: DeviceInfo) {
  if (aliases[ref]) return aliases[ref]
  const model = info?.n2k?.modelId
  if (model) return model
  const talker = info?.talker ?? (/^[A-Z]{2}$/.test(deviceOf(ref)) ? deviceOf(ref) : undefined)
  if (talker && TALKERS[talker]) return TALKERS[talker]
  return deviceOf(ref) || ref
}

/** A second line for a device: who made it, or its ID when the name hides it. */
export function deviceLine(ref: string, aliases: Record<string, string> = {}, info?: DeviceInfo) {
  const name = deviceName(ref, aliases, info)
  const id = deviceOf(ref) || ref
  const maker = info?.n2k?.manufacturerCode
  const talker = info?.talker ?? (/^[A-Z]{2}$/.test(id) ? id : undefined)
  return (
    [maker !== name && maker, name !== id && (talker ? `Talker ${talker}` : id)].filter(Boolean).join(' · ') ||
    undefined
  )
}

/** What to call a source among its connection's devices. One with no device goes by its given name or its ID. */
export const sourceTitle = (ref: string, aliases: Record<string, string> = {}, info?: DeviceInfo) =>
  deviceOf(ref) ? deviceName(ref, aliases, info) : (aliases[ref] ?? ref)

/** What the server knows about a device, as rows. */
export function deviceDetails(info?: DeviceInfo) {
  const n2k = info?.n2k
  const all: [string, string | number | undefined][] = [
    ['Manufacturer', n2k?.manufacturerCode],
    ['Model', n2k?.modelId],
    ['Instance', n2k?.deviceInstance],
    ['Serial number', n2k?.modelSerialCode],
    ['Software version', n2k?.softwareVersionCode],
    ['Talker ID', info?.talker]
  ]
  return all.flatMap(([title, value]) => (value === undefined || value === '' ? [] : [[title, String(value)] as const]))
}
