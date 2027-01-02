import { expect, it } from 'vitest'
import contract from '../../test/contract/templates.json'
import type { Item } from '@/data/model'
import { chartFor } from './chart'
import { pageIds, readSaved } from './layout'
import { buildApps, type LayoutPage } from './model'
import { asOrdinary, startPages } from './templates'

const itemsOf = (reports: object): Item[] =>
  Object.entries(reports).map(([path, value]) => ({ path, value: value as unknown, values: {} }))

it.each(contract.starts)('a Home nobody has arranged $name', ({ reports, apps, lastUsed, expected }) => {
  const installed = buildApps(apps.map((name) => ({ name })))
  expect(startPages(itemsOf(reports), chartFor(installed, lastUsed))).toEqual(expected)
})

it.each(contract.found)('a dashboard saved by its template’s name $name', ({ reports, pages, expected }) => {
  const saved = readSaved({ pages }).pages as LayoutPage[]
  const ids = pageIds(saved)
  expect(saved.map((page, index) => asOrdinary(page, itemsOf(reports), ids[index]))).toEqual(expected)
})
