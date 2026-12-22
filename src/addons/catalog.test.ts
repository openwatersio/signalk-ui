import { describe, expect, it } from 'vitest'
import { entry, plugin, store } from '@/test/samples'
import { browse } from './catalog'
import { buildAddons } from './model'
import { createSearch } from './search'
import { CATEGORIES, parseStarterSet, STARTER_ENTRIES } from './starterSet'
import { CATEGORY_ICONS } from './AddonIcon'

const metrics = (downloadsPerWeek: number, stars = 0) => ({ indicators: { rawMetrics: { downloadsPerWeek, stars } } })
const ids = (addons: { id: string }[]) => addons.map((e) => e.id)

describe('popular', () => {
  it('counts recommendations as well as downloads, and skips what is installed or abandoned', () => {
    const addons = buildAddons({
      plugins: [plugin('mine')],
      store: store({
        available: [
          entry('mine', metrics(9000)),
          entry('downloaded', metrics(100)),
          entry('recommended', metrics(90)),
          entry('abandoned', { ...metrics(100), deprecated: true }),
          ...['x', 'y', 'z'].map((name) => entry(name, { recommends: ['recommended'] }))
        ]
      })
    })
    expect(ids(browse(addons).popular).slice(0, 2)).toEqual(['recommended', 'downloaded'])
    expect(ids(browse(addons).popular)).not.toContain('abandoned')
  })
})

describe('search', () => {
  const addons = buildAddons({
    store: store({
      available: [
        entry('signalk-node-red', { displayName: 'Node-RED' }),
        entry('hoekens-anchor-alarm'),
        entry('a', { displayName: 'Battery Guard', description: 'Watches voltage' })
      ]
    })
  })
  const search = createSearch(addons)
  it.each([
    ['nodered', 'signalk-node-red'],
    ['node red', 'signalk-node-red'],
    ['alarm anchor', 'hoekens-anchor-alarm'],
    ['batery', 'a'],
    ['VOLTAGE', 'a']
  ])('finds %s', (query, id) => expect(ids(search(query))).toEqual([id]))
  it('finds nothing for nonsense', () => expect(search('submarine pizza')).toEqual([]))
  it('shows everything when empty', () => expect(search('  ')).toHaveLength(3))
})

describe('docs/starter-set.md', () => {
  it('is read in full', () => {
    expect(CATEGORIES).toHaveLength(CATEGORY_ICONS.length)
    expect(STARTER_ENTRIES.size).toBe(100)
  })
  it('keeps short lines short', () => {
    expect([...STARTER_ENTRIES.values()].filter((e) => e.line.length > 50)).toEqual([])
  })
  it('ignores rows that are not add-ons', () => {
    expect(parseStarterSet('## A\n| Add-on | Name | Short line |\n| --- | --- | --- |').entries.size).toBe(0)
  })
})
