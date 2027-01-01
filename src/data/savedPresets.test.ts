import { writeFileSync } from 'node:fs'
import { afterAll, describe, expect, it } from 'vitest'
import contract from '../../test/contract/saved/unit-presets.json'
import {
  categoryName,
  changedPreset,
  copiedPreset,
  hasDecimals,
  importTarget,
  isNameTaken,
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
    const taken = [...(each.list.builtIn ?? []), ...(each.list.custom ?? [])].map((p) => p.name)
    const sent = each.from
      ? { id: presetId(name, taken), preset: copiedPreset(each.preset, each.from, name, categories) }
      : { id: each.id, preset: changedPreset(each.preset, name, categories) }
    // As it goes over the wire, where a setting that was taken away isn't there.
    check(each, JSON.parse(JSON.stringify(sent)))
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
