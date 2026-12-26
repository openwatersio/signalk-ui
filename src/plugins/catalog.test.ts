import { describe, expect, it } from 'vitest'
import { entry, plugin, store } from '@/test/samples'
import { browse } from './catalog'
import { buildPlugins } from './model'
import { createSearch } from './search'
import { CATEGORIES, parseStarterSet, STARTER_ENTRIES } from './starterSet'
import { CATEGORY_ICONS } from './PluginIcon'

const metrics = (downloadsPerWeek: number, stars = 0) => ({ indicators: { rawMetrics: { downloadsPerWeek, stars } } })
const ids = (plugins: { id: string }[]) => plugins.map((e) => e.id)

describe('popular', () => {
  it('counts recommendations as well as downloads, and skips what is installed or abandoned', () => {
    const plugins = buildPlugins({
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
    expect(ids(browse(plugins).popular).slice(0, 2)).toEqual(['recommended', 'downloaded'])
    expect(ids(browse(plugins).popular)).not.toContain('abandoned')
  })
})

describe('search', () => {
  const plugins = buildPlugins({
    store: store({
      available: [
        entry('signalk-node-red', { displayName: 'Node-RED' }),
        entry('hoekens-anchor-alarm'),
        entry('a', { displayName: 'Battery Guard', description: 'Watches voltage' })
      ]
    })
  })
  const search = createSearch(plugins)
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

describe('starter-set.md', () => {
  it('is read in full', () => {
    expect(CATEGORIES).toHaveLength(CATEGORY_ICONS.length)
    expect(STARTER_ENTRIES.size).toBe(100)
  })
  it('keeps short lines short', () => {
    expect([...STARTER_ENTRIES.values()].filter((e) => e.line.length > 50)).toEqual([])
  })
  it('ignores rows that are not plugins', () => {
    expect(parseStarterSet('## A\n| Plugin | Name | Short line |\n| --- | --- | --- |').entries.size).toBe(0)
  })
})
