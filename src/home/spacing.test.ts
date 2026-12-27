import { expect, it } from 'vitest'
import { spacingOf } from './spacing'

it('is tight unless someone chose one that is known here', () => {
  expect(spacingOf({ items: [], spacing: 'loose' })).toBe('loose')
  expect(spacingOf({ items: [] })).toBe('tight')
  expect(spacingOf({ items: [], spacing: 'roomy' })).toBe('tight')
  expect(spacingOf(undefined)).toBe('tight')
})
