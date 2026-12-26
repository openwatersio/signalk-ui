import { describe, expect, it } from 'vitest'
import { compareVersions, listVersions } from './versions'

describe('compareVersions', () => {
  it('orders by number, not by text', () => {
    expect(compareVersions('1.10.0', '1.9.0')).toBeGreaterThan(0)
    expect(compareVersions('2.0.0', '10.0.0')).toBeLessThan(0)
    expect(compareVersions('1.2.3', '1.2.3')).toBe(0)
  })

  it('puts a test version before its release, and orders test versions among themselves', () => {
    expect(compareVersions('2.0.0-beta.1', '2.0.0')).toBeLessThan(0)
    expect(compareVersions('2.0.0-beta.2', '2.0.0-beta.10')).toBeLessThan(0)
    expect(compareVersions('2.0.0-alpha', '2.0.0-beta')).toBeLessThan(0)
    expect(compareVersions('2.0.0-beta', '2.0.0-beta.1')).toBeLessThan(0)
    expect(compareVersions('2.0.0-1', '2.0.0-beta')).toBeLessThan(0)
  })
})

describe('listVersions', () => {
  const versions = Object.fromEntries(
    ['1.0.0', '1.1.0', '1.2.0', '1.3.0', '1.4.0', '1.4.0-beta.1', '1.5.0', '2.0.0-beta.1', '2.0.0-beta.2'].map((v) => [
      v,
      {}
    ])
  )

  it('shows the last few releases, and only the test versions newer than them', () => {
    const { recent, all } = listVersions({ versions })
    expect(recent).toEqual(['2.0.0-beta.2', '2.0.0-beta.1', '1.5.0', '1.4.0', '1.3.0', '1.2.0', '1.1.0'])
    expect(all).toContain('1.4.0-beta.1')
    expect(all.at(-1)).toBe('1.0.0')
  })

  it('leaves out versions the author has withdrawn', () => {
    const { all } = listVersions({ versions: { ...versions, '1.5.0': { deprecated: 'broken' } } })
    expect(all).not.toContain('1.5.0')
  })

  it('names the versions the author tagged, other than the newest', () => {
    const { tags, newest } = listVersions({ versions, 'dist-tags': { latest: '1.5.0', beta: '2.0.0-beta.2' } })
    expect(tags).toEqual({ '2.0.0-beta.2': ['beta'] })
    expect(newest).toBe('1.5.0')
    expect(listVersions({ versions }).newest).toBe('1.5.0')
  })

  it('shows what there is when nothing has been released yet', () => {
    expect(listVersions({ versions: { '0.1.0-beta.1': {} } }).recent).toEqual(['0.1.0-beta.1'])
    expect(listVersions({}).all).toEqual([])
  })
})
