import { describe, expect, it } from 'vitest'
import type { Item } from '@/data/model'
import contract from '../../test/contract/home.json'
import { status } from './readings'

describe('status', () => {
  it.each(contract.status)('$name', ({ items, expected }) => {
    expect(status(items.map((item) => ({ ...item, values: {} }) as Item)) ?? null).toBe(expected)
  })
})
