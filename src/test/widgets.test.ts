import Ajv from 'ajv/dist/2020'
import { readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import contract from '../../test/contract/widgets.json'
import type { Size } from '@/home/model'
import { TYPES } from '@/widgets/catalog'
import order from '@/widgets/builtin/index.json'
import { MAX_DECIMALS, type Kind } from '@/widgets/types'
import schema from '@/widgets/widget.schema.json'
import { drawn, type FieldsCase } from './widgetFields'

const FOLDER = 'src/widgets/builtin'
/** Every size this UI lays a widget out at. A new one has to be added here to compile. */
const KINDS: Record<Kind, true> = { number: true, ratio: true, boolean: true }
const SIZES: Record<Size, true> = { '1x1': true, '2x1': true, '1x2': true, '2x2': true }
const files = import.meta.glob<object>('@/widgets/builtin/*.json', { eager: true, import: 'default' })
const definitions = Object.entries(files).filter(([file]) => !file.endsWith('/index.json'))
const validate = new Ajv({ allErrors: true }).compile(schema)

describe('the built-in widgets', () => {
  it.each(definitions)('%s is a widget as the schema has one', (_file, definition) => {
    validate(definition)
    expect(validate.errors ?? []).toEqual([])
  })

  it('are each a file named for its id, and listed once in the order they are offered', () => {
    const ids = definitions.map(([file, definition]) => {
      const { id } = definition as { id: string }
      expect(file.endsWith(`/${id}.json`)).toBe(true)
      return id
    })
    expect([...order].sort()).toEqual(ids.sort())
    expect(readdirSync(FOLDER).sort()).toEqual([...ids.map((id) => `${id}.json`), 'index.json'].sort())
    expect(TYPES.map(({ id }) => id)).toEqual(order)
  })

  it.each(TYPES)(
    '$id offers the size a new one has, has one main field at most, and a sample for what it draws',
    (type) => {
      expect(type.sizes).toContain(type.defaultSize)
      // The schema takes any size, and this UI has a layout for these.
      for (const size of type.sizes) expect(Object.keys(SIZES)).toContain(size)
      expect(type.fields!.filter(({ main }) => main).length).toBeLessThanOrEqual(1)
      // A graph's lines are slots beside the fields, so their ids are among the fields' own.
      const ids = type.fields!.flatMap(({ id, lines = [] }) => [id, ...lines.map((line) => line.id)])
      expect(new Set(ids).size).toBe(ids.length)
      // The schema takes any kind, and this UI narrows the paths it offers by these.
      for (const { kind } of type.fields!) if (kind) expect(Object.keys(KINDS)).toContain(kind)
      for (const slot of Object.keys(type.preview)) expect(Object.keys(type.slots)).toContain(slot)
      const { decimals } = type.options?.properties ?? {}
      if (decimals) expect(decimals.maximum).toBe(MAX_DECIMALS)
    }
  )

  it('are refused by the schema when a field is shown in a way this version doesn’t have', () => {
    expect(validate({ ...TYPES[0], fields: [{ id: 'value', show: 'hologram' }] })).toBe(false)
  })

  it('are refused by the schema with more lines on a graph than can be told apart', () => {
    const graph = TYPES.find(({ id }) => id === 'graph')!
    const lines = ['a', 'b', 'c', 'd'].map((id) => ({ id }))
    expect(validate({ ...graph, fields: [{ ...graph.fields![0], lines: lines.slice(0, 3) }] })).toBe(true)
    expect(validate({ ...graph, fields: [{ ...graph.fields![0], lines }] })).toBe(false)
  })

  it('are held only to what every version has when written for a later one', () => {
    expect(validate({ ...TYPES[0], widgets: 2, fields: [{ id: 'value', show: 'hologram' }] })).toBe(true)
    expect(validate({ ...TYPES[0], widgets: 2, fields: [{ id: 'value' }] })).toBe(false)
    const words = { fields: [{ id: 'next', show: 'text' }], preview: { next: { name: 'Next', value: 'High 18:10' } } }
    expect(validate({ ...TYPES[0], widgets: 2, ...words })).toBe(true)
    expect(validate({ ...TYPES[0], preview: words.preview })).toBe(false)
  })

  it('may say more than this version knows, which a host passes over', () => {
    expect(
      validate({ ...TYPES[0], widgets: 2, layout: 'stacked', fields: [{ id: 'value', show: 'number', lines: 2 }] })
    ).toBe(true)
  })
})

describe('which values a widget draws', () => {
  it.each(contract.cases as FieldsCase[])('$name', ({ shows, main, ...given }) => {
    expect(drawn(given)).toEqual({ shows, ...(main && { main }) })
  })

  it('has a case for every built-in widget at every size it is offered in', () => {
    const covered = new Set(contract.cases.map(({ widget, size }) => `${widget} ${size}`))
    for (const type of TYPES) for (const size of type.sizes) expect(covered).toContain(`${type.id} ${size}`)
  })
})
