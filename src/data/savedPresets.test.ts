import { writeFileSync } from 'node:fs'
import { afterAll, describe, expect, it } from 'vitest'
import contract from '../../test/contract/saved/unit-presets.json'
import {
  categoryName,
  changedPlace,
  changedPreset,
  copiedPreset,
  hasDecimals,
  importTarget,
  isNameTaken,
  newPlace,
  presetId,
  presetIn,
  shownCategories,
  unitChoices,
  whatDeletingDoes,
  type Preset,
  type PresetList
} from './unitPresets'
import type { UnitDefinition, UnitPreference } from '@/server/types'

const FILE = new URL('../../test/contract/saved/unit-presets.json', import.meta.url)
const LISTS = ['ids', 'names', 'shown', 'saves', 'deletes', 'files', 'imports'] as const

type Case = { name: string; expected?: unknown }
const check = (each: Case, got: unknown) => {
  if (process.env.WRITE_SAVED) each.expected = got
  expect(got).toEqual(each.expected)
}

afterAll(() => {
  if (process.env.WRITE_SAVED) writeFileSync(FILE, JSON.stringify(contract, null, 2) + '\n')
})

it('runs every list about unit presets', () => {
  expect(Object.keys(contract)).toEqual(['about', ...LISTS])
  for (const list of LISTS) expect(contract[list].length, list).toBeGreaterThan(0)
})

describe('the ID a preset is saved under', () => {
  it.each(contract.ids)('$name', (each) => check(each, presetId(each.displayName, each.taken)))
})

describe('a name another preset has', () => {
  it.each(contract.names)('$name', (each) => check(each, isNameTaken(each.typed, each.id, each.list)))
})

describe('the kinds of value a preset shows', () => {
  it.each(contract.shown as unknown as (Case & { preset: Preset; definitions?: Record<string, UnitDefinition> })[])(
    '$name',
    (each) =>
      check(
        each,
        shownCategories(each.preset, each.definitions).map(([category, p]) => ({
          category,
          title: categoryName(category),
          units: unitChoices(p.baseUnit!, each.definitions, p.targetUnit),
          hasDecimals: hasDecimals(p)
        }))
      )
  )
})

describe('what saving a preset sends', () => {
  type Save = Case & {
    id?: string
    from?: string
    preset: Preset
    typed: string
    change: Record<string, Record<string, string | null>>
    list: PresetList
  }
  it.each(contract.saves as unknown as Save[])('$name', (each) => {
    const categories: Record<string, UnitPreference> = { ...each.preset.categories }
    for (const [category, change] of Object.entries(each.change)) {
      const next: Record<string, unknown> = { ...categories[category] }
      for (const [key, value] of Object.entries(change)) next[key] = value ?? undefined
      categories[category] = next
    }
    const name = each.typed.trim()
    const sent = each.from
      ? newPlace(copiedPreset(each.preset, each.from, name, categories), each.list)
      : changedPlace(each.id!, changedPreset(each.preset, name, categories), each.list)
    // As it goes over the wire, where a setting that was taken away isn't there.
    check(each, JSON.parse(JSON.stringify(sent)))
  })
})

describe('where a preset is saved, given what the boat has now', () => {
  const named = (name: string) => changedPreset({}, name, {})
  const now = {
    builtIn: [{ name: 'metric', displayName: 'Metric System' }],
    custom: [
      { name: 'ours', displayName: 'Ours' },
      { name: 'summer', displayName: 'Summer' }
    ]
  }
  it('keeps a changed one where it is, under its own name or a free one', () => {
    expect(changedPlace('ours', named('Ours'), now).id).toBe('ours')
    expect(changedPlace('ours', named('Winter'), now).id).toBe('ours')
  })
  it('doesn’t make a deleted one again', () => {
    expect(() => changedPlace('winter', named('Winter'), now)).toThrow('There’s no such preset')
  })
  it('refuses another’s name', () => {
    expect(() => changedPlace('ours', named('Summer'), now)).toThrow('Another preset has this name')
    expect(() => changedPlace('ours', named('Metric System'), now)).toThrow('Another preset has this name')
    expect(() => newPlace(named('Summer'), now)).toThrow('Another preset has this name')
  })
  it('gives a new one an ID that nothing has', () => {
    expect(newPlace(named('Metric'), now).id).toBe('metric-2')
    expect(newPlace(named('Ours!'), now).id).toBe('ours-2')
  })
})

describe('what deleting a preset does', () => {
  it.each(contract.deletes as unknown as (Case & { id: string; boat?: string; list: PresetList })[])('$name', (each) =>
    check(each, whatDeletingDoes(each.id, each.boat, each.list))
  )
})

describe('a file that is a unit preset', () => {
  it.each(contract.files as Case[] as (Case & { text: string })[])('$name', (each) =>
    check(each, presetIn(each.text) !== undefined)
  )
})

describe('where a preset from a file goes', () => {
  type Import = Case & { file: string; preset: Preset & { name: string }; list: PresetList }
  it.each(contract.imports as unknown as Import[])('$name', (each) =>
    check(each, importTarget(each.file, each.preset, each.list))
  )
})
