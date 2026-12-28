import { expect, it } from 'vitest'
import { newPage } from './layout'
import { spacingOf } from './spacing'
import { startPages } from './templates'

it('is loose where none is saved, as in a dashboard from before there was a choice', () => {
  expect(spacingOf({ items: [], spacing: 'none' })).toBe('none')
  expect(spacingOf({ items: [] })).toBe('loose')
  expect(spacingOf({ items: [], spacing: 'roomy' })).toBe('loose')
  expect(spacingOf(undefined)).toBe('loose')
})

it('is tight for a new dashboard, and for a Home nobody has arranged', () => {
  expect(spacingOf(newPage([]))).toBe('tight')
  expect(spacingOf(startPages([])[0])).toBe('tight')
})
