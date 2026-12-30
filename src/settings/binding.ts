import type { RJSFSchema } from '@rjsf/utils'
import { explain } from './schema'

/*
 * A page of settings as a file: its form as a schema, and how the form's values map to what the server keeps. The
 * files are for the native apps to read too, and test/contract/settings-forms.json holds what all three have to agree on.
 * docs/specs/settings-forms.md describes the format.
 */

type Json = unknown
type Fields = Record<string, unknown>

/** Whether a setting shows, by the server's answer: "present" asks for a value where the setting is kept. */
type When = 'present' | { at: string; is?: Json; not?: Json; type?: string[] }

export interface FormFile {
  address: string
  title: string
  /** What the page says above the form. */
  lead?: string
  /** Where the server's answer comes from. */
  load: string
  save: {
    method: string
    to: string
    /** What is sent whatever the form holds. */
    with?: Fields
    /** Parts of the server's answer that go back with the form's values. An empty one is the whole answer. */
    keep?: string[]
    /** Parts that never go back. */
    drop?: string[]
    /** Leaves out everything empty, except these. */
    dropEmpty?: { except: string[] }
  }
  /** Names the settings where a restart is asked for, when every save waits for one. */
  restart?: string
  /** Asks before saving with a setting that has `x-loss` turned off. */
  confirm?: { one: string; many: string; action: string }
  /** Code that maps the values, for a form that pointers can't describe. */
  convert?: string
  errors?: { pattern?: Record<string, string>; required?: Record<string, string> }
  schema: RJSFSchema
}

/** A setting's own keywords. `x-at` points into the server's answer, as "/options/ssl". */
type Setting = RJSFSchema & {
  'x-at'?: string
  'x-when'?: When
  /** What is sent when the setting is empty. Without it, an empty setting isn't sent. */
  'x-empty'?: Json
  /** Names the setting where a restart is asked for, when only a change to it waits for one. */
  'x-restart'?: string
  /** What is lost when it is turned off, which is asked about first. */
  'x-loss'?: string
  /** The title of a saved value that isn't one of the choices, which stays a choice. */
  'x-other'?: string
  /** Names the list that the choices come from. */
  'x-choices'?: string
  /** For a group: a switch for every value kept here that no setting is for. */
  'x-others'?: string
}

export const asFile = (file: unknown) => file as FormFile

const isObject = (value: unknown): value is Fields => !!value && typeof value === 'object' && !Array.isArray(value)
const isEmpty = (value: unknown) => value === undefined || value === null || value === ''
/** The steps of a JSON Pointer, where a name's own "/" is written "~1" and its "~" is "~0". */
const steps = (pointer: string) =>
  pointer
    .split('/')
    .slice(1)
    .map((step) => step.replace(/~1/g, '/').replace(/~0/g, '~'))
const pointerTo = (path: string[]) => path.map((step) => `/${step.replace(/~/g, '~0').replace(/\//g, '~1')}`).join('')

export function read(from: unknown, pointer: string): unknown {
  return steps(pointer).reduce<unknown>((value, step) => (isObject(value) ? value[step] : undefined), from)
}

function write(into: Fields, pointer: string, value: unknown) {
  const path = steps(pointer)
  const last = path.pop()!
  let at = into
  for (const step of path) at = (isObject(at[step]) ? at[step] : (at[step] = {})) as Fields
  if (value === undefined) delete at[last]
  else at[last] = value
}

function shows(when: When | undefined, kept: string | undefined, loaded: unknown) {
  if (!when) return true
  if (when === 'present') return kept !== undefined && read(loaded, kept) !== undefined
  const value = read(loaded, when.at)
  if (when.type) return when.type.includes(value === undefined ? 'absent' : value === null ? 'null' : typeof value)
  return 'not' in when ? value !== when.not : value === when.is
}

/**
 * What a setting holds as the form has it: a number, even when the server keeps it as text, and nothing for empty text.
 * A setting with a default keeps a value the server has as empty, or the form would fill in the default and save it.
 */
function asField(setting: Setting, value: unknown) {
  if (isEmpty(value)) return 'default' in setting ? value : undefined
  if (setting.type === 'number' || setting.type === 'integer') {
    const number = Number(value)
    return Number.isFinite(number) ? number : undefined
  }
  return value
}

interface Found {
  /** Where its value is in the form. */
  path: string[]
  setting: Setting
  /** For one that only shows after a choice: where the choice is in the form, and what it has to be. */
  after?: { path: string[]; is: unknown }
}

/** Whether the form has the choice that brings a setting up. */
const isChosen = ({ after }: Found, form: Fields) => !after || read(form, pointerTo(after.path)) === after.is

/** The settings that have a place in the server's answer, with those that only show after a choice. */
function settingsIn(schema: RJSFSchema, path: string[] = []): Found[] {
  const branches = Object.entries(schema.dependencies ?? {}).flatMap(([choice, d]) =>
    isObject(d) && Array.isArray(d.oneOf)
      ? (d.oneOf as RJSFSchema[]).map((part) => ({
          part,
          after: { path: [...path, choice], is: (part.properties?.[choice] as RJSFSchema | undefined)?.const }
        }))
      : []
  )
  return [{ part: schema, after: undefined }, ...branches].flatMap(({ part, after }) =>
    Object.entries(part.properties ?? {}).flatMap(([name, child]): Found[] => {
      if (!isObject(child)) return []
      const setting = child as Setting
      if (setting.properties) return settingsIn(setting, [...path, name])
      return setting['x-at'] === undefined ? [] : [{ path: [...path, name], setting, ...(after && { after }) }]
    })
  )
}

const withoutKeywords = (schema: RJSFSchema): RJSFSchema =>
  Object.fromEntries(Object.entries(schema).filter(([key]) => !key.startsWith('x-')))

/**
 * The form for one server's answer: without the settings that don't show for it, and with the ones the answer brings.
 * `choices` has each named list that a setting chooses from.
 */
export function schemaFor(file: FormFile, loaded: unknown, choices: Record<string, string[]> = {}): RJSFSchema {
  const named = new Set(settingsIn(file.schema).map(({ setting }) => setting['x-at']))
  const fit = (schema: RJSFSchema, isChosenLater = false): RJSFSchema => {
    const properties = Object.entries(schema.properties ?? {}).flatMap(([name, child]): [string, RJSFSchema][] => {
      if (!isObject(child)) return []
      const setting = child as Setting
      if (setting.properties) {
        const group = fit(setting)
        // A group with nothing in it has no heading either.
        return Object.keys(group.properties ?? {}).length ? [[name, group]] : []
      }
      if (!shows(setting['x-when'], setting['x-at'], loaded)) return []
      const saved = setting['x-at'] === undefined ? undefined : asField(setting, read(loaded, setting['x-at']))
      const isListed = (setting.oneOf ?? []).some((choice) => isObject(choice) && choice.const === saved)
      const list = setting['x-choices']
      return [
        [
          name,
          {
            ...withoutKeywords(setting),
            // The form drops a setting it hides, so the default brings back what was saved.
            ...(isChosenLater && saved !== undefined && { default: saved }),
            ...(setting['x-other'] &&
              typeof saved === 'string' &&
              saved !== '' &&
              !isListed && {
                oneOf: [
                  ...(setting.oneOf ?? []),
                  { const: saved, title: setting['x-other'].replace('{value}', String(saved)) }
                ]
              }),
            ...(list && { enum: choices[list] ?? [] }),
            ...(isObject(setting.items) && { items: fit(setting.items as RJSFSchema) })
          } as RJSFSchema
        ]
      ]
    })
    const others = (schema as Setting)['x-others']
    const kept = others === undefined ? undefined : read(loaded, others)
    const more = isObject(kept)
      ? Object.keys(kept)
          .filter((name) => !named.has(`${others}${pointerTo([name])}`))
          .map((name): [string, RJSFSchema] => [name, { type: 'boolean', title: name }])
      : []
    const dependencies = Object.fromEntries(
      Object.entries(schema.dependencies ?? {}).map(([name, d]) => [
        name,
        isObject(d) && Array.isArray(d.oneOf) ? { ...d, oneOf: (d.oneOf as RJSFSchema[]).map((o) => fit(o, true)) } : d
      ])
    )
    return {
      ...withoutKeywords(schema),
      ...(schema.items && isObject(schema.items) && { items: fit(schema.items as RJSFSchema) }),
      ...((schema.properties || more.length > 0) && { properties: Object.fromEntries([...properties, ...more]) }),
      ...(schema.dependencies && { dependencies })
    }
  }
  return fit(file.schema)
}

/** Every setting the form has for this answer, with the switches the answer brings. */
function settingsFor(file: FormFile, loaded: unknown): Found[] {
  const listed = settingsIn(file.schema).filter(({ setting }) => shows(setting['x-when'], setting['x-at'], loaded))
  const named = new Set(settingsIn(file.schema).map(({ setting }) => setting['x-at']))
  const others = (schema: RJSFSchema, path: string[] = []): Found[] => {
    const at = (schema as Setting)['x-others']
    const kept = at === undefined ? undefined : read(loaded, at)
    const more = isObject(kept)
      ? Object.keys(kept)
          .map((key) => ({ key, kept: `${at}${pointerTo([key])}` }))
          .filter(({ kept }) => !named.has(kept))
          .map(({ key, kept }): Found => ({ path: [...path, key], setting: { type: 'boolean', 'x-at': kept } }))
      : []
    const groups = Object.entries(schema.properties ?? {}).flatMap(([name, child]) =>
      isObject(child) && (child as Setting).properties ? others(child as RJSFSchema, [...path, name]) : []
    )
    return [...more, ...groups]
  }
  return [...listed, ...others(file.schema)]
}

/** The server's answer as the form's values. A setting the answer doesn't have is left out, for its default. */
export function toForm(file: FormFile, loaded: unknown): Fields {
  const form: Fields = {}
  for (const { path, setting } of settingsFor(file, loaded)) {
    const value = asField(setting, read(loaded, setting['x-at']!))
    if (value !== undefined) write(form, pointerTo(path), value)
  }
  return form
}

/**
 * What to send. A setting that is empty and was empty isn't touched, so what the server had stays as it was. One that
 * was emptied is left out, or sent as its `x-empty`. One that only shows after a choice is sent while it shows.
 */
export function toServer(file: FormFile, loaded: unknown, form: Fields): Fields {
  const { with: always = {}, keep = [], drop = [], dropEmpty } = file.save
  let body = structuredClone(always)
  for (const pointer of keep) {
    const kept = read(loaded, pointer)
    if (kept === undefined) continue
    if (pointer === '') body = { ...body, ...structuredClone(kept as Fields) }
    else write(body, pointer, structuredClone(kept))
  }
  for (const pointer of drop) write(body, pointer, undefined)
  for (const found of settingsFor(file, loaded)) {
    const { path, setting } = found
    // One that the form has hidden keeps what the server has.
    if (!isChosen(found, form)) continue
    const at = setting['x-at']!
    const value = read(form, pointerTo(path))
    if (!isEmpty(value)) write(body, at, value)
    else if ('x-empty' in setting) write(body, at, setting['x-empty'])
    else if (!isEmpty(read(loaded, at))) write(body, at, undefined)
  }
  if (dropEmpty)
    for (const [name, value] of Object.entries(body))
      if (isEmpty(value) && !dropEmpty.except.includes(`/${name}`)) delete body[name]
  return body
}

/** What a restart is asked for after this save, or nothing. */
export function restartFor(file: FormFile, loaded: unknown, form: Fields): string | undefined {
  if (file.restart) return file.restart
  return settingsFor(file, loaded).find(
    ({ path, setting }) =>
      setting['x-restart'] &&
      (read(form, pointerTo(path)) ?? '') !== (asField(setting, read(loaded, setting['x-at']!)) ?? '')
  )?.setting['x-restart']
}

/** What turning settings off would lose, for the ones that say. */
export function lossesOf(file: FormFile, loaded: unknown, form: Fields) {
  return settingsFor(file, loaded).flatMap(({ path, setting }) =>
    setting['x-loss'] && read(loaded, setting['x-at']!) && !read(form, pointerTo(path))
      ? [{ title: setting.title ?? path.at(-1)!, loss: setting['x-loss'] }]
      : []
  )
}

/** The question before saving, in the file's words. */
export function questionFor(file: FormFile, losses: { title: string }[]) {
  if (!file.confirm || !losses.length) return undefined
  const { one, many, action } = file.confirm
  const title =
    losses.length === 1 ? one.replace('{title}', losses[0]!.title) : many.replace('{count}', String(losses.length))
  return { title, action }
}

/** Says what is wrong in the file's words. */
export const explainFor = ({ errors = {} }: FormFile) => explain(errors.pattern ?? {}, errors.required ?? {})
