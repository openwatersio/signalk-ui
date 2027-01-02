import { describe, expect, it } from 'vitest'
import { createSchemaUtils, type RJSFSchema } from '@rjsf/utils'
import { customizeValidator } from '@rjsf/validator-ajv8'
import contract from '../../test/contract/connections.json'
import settings from '../../test/contract/connection-settings.json'
import type { Connection, Status } from '@/server/types'
import { filled, noted } from '@/test/emptied'
import {
  connectionSchema,
  describeFound,
  explainErrors,
  foundForm,
  healthOf,
  notAdded,
  toForm,
  toServer,
  typeTitle
} from './connections'
import kinds from './connection-kinds.json'
import { asObject } from './defaults'
import { explainRest } from './schema'

describe('connections', () => {
  it.each(contract.titles)('says that $type with $kind is $expected', ({ type, kind, expected }) => {
    expect(typeTitle({ type, options: kind ? { type: kind } : undefined })).toBe(expected)
  })

  it.each(contract.health)('$name', ({ connection, statuses, rate, expected }) => {
    expect(healthOf(connection as Connection, statuses as Status[] | undefined, rate)).toEqual(expected)
  })
})

/** What a form is made for. A case leaves out what there is none of. */
interface Given {
  name: string
  connection?: Connection
  ports?: string[]
  hasCanboat?: boolean
}

// As the form checks what it holds.
const validator = customizeValidator({ suppressDuplicateFiltering: 'all' })

const schemaOf = ({ connection, ports = [], hasCanboat }: Given) =>
  asObject(connectionSchema(ports, connection, hasCanboat))

/** The settings that show once a type and a way of connecting are chosen. */
function shownIn(schema: RJSFSchema, chosen: { type?: string; kind?: string }) {
  const { properties, required } = createSchemaUtils(validator, schema).retrieveSchema(schema, chosen)
  return { shows: properties as Record<string, RJSFSchema>, required }
}

const sent = (value: unknown): unknown => JSON.parse(JSON.stringify(value))

describe('the form', () => {
  // Nothing else would say that the file has a name wrong: the form would show a setting without a title.
  it('is made of settings that are there', () => {
    type Way = { fields: string[]; optional?: string[]; defaults?: object }
    const ways: Way[] = Object.values(kinds.types).flatMap((type) => Object.values<Way>(type.kinds))
    const shown = [
      ...[...ways, kinds.playback as Way].flatMap(({ fields, optional = [], defaults = {} }) => [
        ...fields,
        ...optional,
        ...Object.keys(defaults)
      ]),
      ...kinds.required,
      ...kinds.requiredWithoutDefault
    ]
    expect(shown.filter((name) => !(name in kinds.fields))).toEqual([])
    const { pattern, required } = kinds.errors
    const places = Object.keys({ ...kinds.common, ...kinds.fields })
    expect(places).toEqual(expect.arrayContaining(Object.keys(required)))
    expect(places.map((name) => `.${name}`)).toEqual(expect.arrayContaining(Object.keys(pattern)))
  })

  type Choices = Given & { type?: string; kind?: string; setting: string; expected: unknown }
  it.each(settings.choices as Choices[])('$name', ({ type, kind, setting, expected, ...given }) => {
    expect(shownIn(schemaOf(given), { type, kind }).shows[setting]!.oneOf).toEqual(expected)
  })

  type Fields = Given & { type: string; kind?: string; expected: object }
  it.each(settings.fields as Fields[])('$name', ({ type, kind, expected, ...given }) => {
    const { shows, required } = shownIn(schemaOf(given), { type, kind })
    const all = Object.entries(shows)
    // The type and the way of connecting start as their first choice, which `choices` has.
    const fields = all.filter(([name]) => name !== 'type' && name !== 'kind')
    const having = (key: 'default' | 'examples') =>
      Object.fromEntries(
        fields.filter(([, field]) => field[key] !== undefined).map(([name, field]) => [name, field[key]])
      )
    expect({
      shows: all.map(([name]) => name),
      required,
      defaults: having('default'),
      suggestions: having('examples')
    }).toEqual({ suggestions: {}, ...expected })
  })

  it('has a case for the fields of every way of connecting', () => {
    const ways = Object.entries(kinds.types).flatMap(([type, { kinds }]) =>
      Object.keys(kinds).map((kind) => [type, kind].join(' '))
    )
    const cases = (settings.fields as Fields[]).map(({ type, kind }) => [type, kind].join(' ').trim())
    expect(cases).toEqual(expect.arrayContaining([...ways, kinds.playback.type]))
  })

  type Errors = Given & { form: Record<string, unknown>; expected: object }
  it.each(settings.errors as Errors[])('$name', ({ form, expected, ...given }) => {
    const schema = schemaOf(given)
    const { errors } = validator.validateFormData(filled(form), schema, undefined, (found) =>
      explainErrors(explainRest(found))
    )
    expect(Object.fromEntries(errors.map(({ property, message }) => [property!.replace('.', ''), message]))).toEqual(
      expected
    )
  })
})

describe('reading and saving', () => {
  it.each(settings.toForm)('$name', ({ connection, expected }) => {
    expect(noted(toForm(connection))).toEqual(expected)
  })

  type Save = { name: string; connection?: Connection; form: Record<string, unknown>; expected: object }
  it.each(settings.toServer as Save[])('$name', ({ connection, form, expected }) => {
    expect(sent(toServer(filled(form), connection))).toEqual(expected)
  })
})

describe('what Signal K found on the network', () => {
  it.each(settings.found)('$name', ({ connection, existing, expected }) => {
    const others = existing.map((id) => ({ id, type: 'NMEA0183' }))
    expect(noted(foundForm(connection, others))).toEqual(expected)
  })

  it.each(settings.notAdded)('$name', ({ found, existing, expected }) => {
    expect(notAdded(found, existing).map(({ id }) => id)).toEqual(expected)
  })

  it.each(settings.describeFound)('$name', ({ found, expected }) => {
    expect(describeFound(found).map(({ name, line }) => ({ name, line }))).toEqual(expected)
  })
})
