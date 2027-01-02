import type { RJSFSchema } from '@rjsf/utils'
import type { Connection, Status } from '@/server/types'
import file from './connection-kinds.json'
import { isWebSocket } from './remoteAccess'
import { explain } from './schema'

/*
 * The form for a connection. What it is made of is in connection-kinds.json, a file so that the native apps can read it
 * too, and test/contract/connection-settings.json holds what all three have to agree on. docs/specs/settings-forms.md
 * describes both.
 */

/** A way of connecting, with the fields it needs. These follow what the server's streams accept. */
interface Kind {
  title: string
  fields: string[]
  /** What it works without, when it was never set. The server keeps a value that is only left out. */
  optional?: string[]
  /** Defaults for a new connection of this kind. A Maretron's address is the name it gives itself on the network. */
  defaults?: Record<string, unknown>
  /**
   * What a new connection of this kind is saved with that isn't on the form. `createDevice` makes Signal K a device on the
   * bus. A Yacht Devices connection with it unset only receives: the server's driver sends nothing until it is either
   * true or false.
   */
  hidden?: Record<string, unknown>
  /** Signal K runs canboat's own programs for it, which don't come with it. */
  needsCanboat?: boolean
}

interface Type {
  title: string
  /**
   * What a new connection of this type is saved with that isn't on the form, as the standard admin UI saves it. The server
   * does something else without them, and a saved connection keeps what it has. `useCanName` tells devices apart by the
   * name each one keeps, rather than its address on the bus, which can change. `mxpgnBusOrder` is the byte order that
   * ShipModul multiplexers send NMEA 2000 in.
   */
  hidden?: Record<string, unknown>
  /** Older names the server still reads for these. */
  older?: string[]
  kinds: Record<string, Kind>
}

interface Choice {
  const: string
  title: string
}

const {
  types: TYPES,
  playback: PLAYBACK,
  common: COMMON,
  fields: FIELDS,
  ...RULES
} = file as unknown as {
  types: Record<string, Type>
  /** The one type with fields of its own instead of ways of connecting. */
  playback: { type: string; title: string; hidden: Record<string, unknown>; fields: string[] }
  /** What every connection has. */
  common: Record<'id' | 'enabled' | 'logging' | 'type' | 'kind', RJSFSchema>
  /**
   * What a type or a way of connecting can need. The server's driver stops without an error on a password that doesn't
   * fit the pattern. That has its NUL as \u0000 because the native apps' regular expressions don't take \0.
   */
  fields: Record<string, RJSFSchema>
  /** The fields that can't be left empty, and the ones that can only where they have a default. */
  required: string[]
  requiredWithoutDefault: string[]
  /** Signal K reads it with canboat's own program, like the ways of connecting that need canboat. */
  canboatFile: Choice
  /** Only offered to a connection that has it, since the form can't name the boat. */
  manualSelf: Choice
  errors: { pattern: Record<string, string>; required: Record<string, string> }
}

export const typeTitle = (c: Pick<Connection, 'type' | 'options'>) => {
  if (c.type === PLAYBACK.type) return PLAYBACK.title
  const type = TYPES[c.type]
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

/** What each field asks for, with the serial ports there are and the choices this connection can have. */
function fieldSchemas(ports: string[], current: Connection | undefined, hasCanboat: boolean) {
  const { format, selfHandling, dataType } = current?.options ?? {}
  const { canboatFile, manualSelf } = RULES
  const files = FIELDS.dataType!
  return {
    ...FIELDS,
    device: { ...FIELDS.device, ...(ports.length && { examples: ports }) },
    format: withCurrent(FIELDS.format!, format),
    selfHandling: withCurrent(FIELDS.selfHandling!, selfHandling, manualSelf),
    dataType: withCurrent(
      hasCanboat ? { ...files, oneOf: [...files.oneOf!, canboatFile] } : files,
      dataType,
      canboatFile
    )
  } as Record<string, RJSFSchema>
}

/** A value the server has that isn't one of the choices stays one, so saving doesn't change it. */
function withCurrent(field: RJSFSchema, value: unknown, named?: Choice): RJSFSchema {
  const choices = field.oneOf as Choice[]
  if (typeof value !== 'string' || !value || choices.some((c) => c.const === value)) return field
  return { ...field, oneOf: [...choices, { const: value, title: value === named?.const ? named.title : value }] }
}

export const explainErrors = explain(RULES.errors.pattern, RULES.errors.required)

/**
 * One form for every type: choosing a type, then how it connects, brings up the fields that need. A current setting this
 * form doesn't know stays a choice, so opening and saving changes nothing. So does one that needs canboat without it.
 */
export function connectionSchema(ports: string[], current?: Connection, hasCanboat = false): RJSFSchema {
  const fields = fieldSchemas(ports, current, hasCanboat)
  const isOffered = (type: string, [name, kind]: [string, Kind]) =>
    !kind.needsCanboat || hasCanboat || (current?.type === type && current.options?.type === name)
  const known = Object.fromEntries(
    Object.entries(TYPES).map(([type, t]) => [
      type,
      { ...t, kinds: Object.fromEntries(Object.entries(t.kinds).filter((kind) => isOffered(type, kind))) }
    ])
  )
  if (
    current &&
    current.type in TYPES &&
    current.options?.type &&
    !(String(current.options.type) in TYPES[current.type]!.kinds)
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
    { const: PLAYBACK.type, title: PLAYBACK.title }
  ]
  // Execute, which runs a command. Signal K only takes one from here when it was started to, and has no title for it.
  const other = current?.type && !types.some((t) => t.const === current.type) ? current.type : undefined
  if (other) types.push({ const: other, title: other })
  const pattern = COMMON.id.pattern!
  return {
    type: 'object',
    required: ['id', 'type'],
    properties: {
      // Dots would split its data's source, and "new" is the address of the page that adds one. One made elsewhere can
      // keep its name.
      id:
        current && !new RegExp(pattern, 'u').test(current.id)
          ? { ...COMMON.id, pattern: `^${escaped(current.id)}$|${pattern}` }
          : COMMON.id,
      enabled: COMMON.enabled,
      logging: COMMON.logging,
      // A new connection starts as the first type, and each type as its first method, which the menus show.
      type: { ...COMMON.type, default: types[0]!.const, oneOf: types }
    },
    dependencies: {
      type: {
        oneOf: [
          ...Object.entries(known).map(([value, t]): RJSFSchema => ({
            properties: {
              type: { const: value },
              kind: {
                ...COMMON.kind,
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
                      (RULES.required.includes(f) || (RULES.requiredWithoutDefault.includes(f) && !kind.defaults?.[f]))
                  )
                }))
              }
            }
          })),
          {
            properties: {
              type: { const: PLAYBACK.type },
              ...Object.fromEntries(PLAYBACK.fields.map((f) => [f, fields[f]!]))
            },
            required: PLAYBACK.fields.filter((f) => RULES.required.includes(f))
          },
          ...(other ? [{ properties: { type: { const: other } } }] : [])
        ]
      }
    }
  }
}

/** Text for a pattern that matches only that. */
const escaped = (text: string) => text.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&')

export type ConnectionForm = {
  id?: string
  enabled?: boolean
  logging?: boolean
  type?: string
  kind?: string
} & Record<string, unknown>

/** Settings that are whole numbers. The standard admin UI saves some of them as text, which is empty when cleared. */
const NUMBERS = Object.keys(FIELDS).filter((name) => FIELDS[name]!.type === 'integer')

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
  if (type === PLAYBACK.type) return PLAYBACK.fields
  return TYPES[type ?? '']?.kinds[kind ?? '']?.fields ?? []
}

const defaultOf = (name: string, type?: string, kind?: string) =>
  TYPES[type ?? '']?.kinds[kind ?? '']?.defaults?.[name] ?? FIELDS[name]?.default

/**
 * The form once another type or way of connecting is chosen in it, which is all that `after` is read for. What shows both
 * before and after stays, except that a default goes with what it was for. The form's library would empty all of it when
 * the way of connecting changes along with the type.
 */
export function choose(before: ConnectionForm, after: ConnectionForm): ConnectionForm {
  const { type } = after
  if (type === before.type && after.kind === before.kind) return after
  const kinds = Object.keys(TYPES[type ?? '']?.kinds ?? {})
  const isKept = type === before.type || kinds.includes(before.kind ?? '')
  const kind = !isKept ? kinds[0] : type === before.type ? after.kind : before.kind
  const shown = shownFields(before.type, before.kind)
  const shows = shownFields(type, kind)
  const form: ConnectionForm = { ...before, type, ...((kind || 'kind' in before) && { kind }) }
  for (const name of shown) if (name in form && !shows.includes(name)) form[name] = undefined
  for (const name of shows) {
    const wasShown = shown.includes(name)
    // Someone emptied it.
    if (wasShown && name in before && before[name] === undefined) continue
    const old = wasShown ? defaultOf(name, before.type, before.kind) : undefined
    if (before[name] !== undefined && before[name] !== old) continue
    const value = defaultOf(name, type, kind)
    if (value !== undefined) form[name] = value
    // Left out, and not empty, so that it gets a default again where there is one.
    else if (wasShown) delete form[name]
  }
  return form
}

/**
 * What to save besides the fields. A connection that only changes how it connects still has the same devices, so it
 * keeps what it has, set or not. What its old way of connecting never had starts as it does for a new connection.
 */
function hiddenOptions(type: string, kind?: string, original?: Connection): Record<string, unknown> {
  const { hidden: ofKind } = TYPES[type]?.kinds[kind ?? ''] ?? {}
  const ofType = type === PLAYBACK.type ? PLAYBACK.hidden : TYPES[type]?.hidden
  if (original?.type !== type) return { ...ofType, ...ofKind }
  const before = original.options ?? {}
  const had = TYPES[type]?.kinds[String(before.type)]?.hidden ?? {}
  const names = [...Object.keys({ ...ofType, ...ofKind }), ...(TYPES[type]?.older ?? [])]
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
  // Without ways of connecting, all that it has stays.
  const sameKind = original && original.type === type && (!TYPES[type] || original.options?.type === kind)
  const defaults = TYPES[type]?.kinds[kind ?? '']?.defaults ?? {}
  const shown = Object.fromEntries(shownFields(type, kind).map((f) => [f, form[f] ?? defaults[f]]))
  // The server keeps what it has for anything left out.
  if ('password' in shown && sameKind && original.options?.password && !shown.password) shown.password = ''
  // Set by hand means the boat it names, which the form doesn't show.
  if (shown.selfHandling === RULES.manualSelf.const && form.remoteSelf !== undefined) shown.remoteSelf = form.remoteSelf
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
  const rows = found.map((c) => ({ connection: c, name: foundName(c), line: TYPES[c.type]?.title ?? c.type }))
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
