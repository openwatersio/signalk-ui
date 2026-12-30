import { describe, expect, it } from 'vitest'
import type { ServerSettings } from '@/server/types'
import { dataLogs, features, lossesFrom, network } from './server'

const settings: ServerSettings = {
  interfaces: { rest: true, plugins: true, webapps: true, playground: false, 'my-part': true },
  options: {
    mdns: true,
    wsCompression: false,
    accessLogging: true,
    enablePluginLogging: true,
    ssl: false,
    wsPingInterval: 30000
  },
  port: 3000,
  sslport: 3443,
  pruneContextsMinutes: 60,
  keepMostRecentLogsOnly: true,
  logCountToKeep: 24,
  runFromSystemd: false,
  courseApi: { apiOnly: false }
}

it('sends each page’s own settings back as they were, and nothing else', () => {
  expect(network.toServer(network.toForm(settings), settings)).toEqual({
    options: { ssl: false, mdns: true, wsCompression: false, trustProxy: undefined },
    port: 3000,
    sslport: 3443
  })
  expect(dataLogs.toServer(dataLogs.toForm(settings), settings)).toEqual({
    options: { enablePluginLogging: true },
    loggingDirectory: '',
    keepMostRecentLogsOnly: true,
    logCountToKeep: 24
  })
  expect(features.toServer(features.toForm(settings), settings)).toEqual({
    options: {},
    interfaces: settings.interfaces
  })
})

it('leaves the ports alone when a service manager sets them', () => {
  const managed = { ...settings, runFromSystemd: true }
  expect(network.schema(managed)).not.toHaveProperty('properties.port')
  const sent: unknown = JSON.parse(JSON.stringify(network.toServer(network.toForm(managed), managed)))
  expect(sent).toEqual({ options: { mdns: true, wsCompression: false } })
})

it('leaves alone a list of proxies the server was started with', () => {
  const listed = { ...settings, options: { ...settings.options, trustProxy: 'loopback' as unknown as boolean } }
  expect(network.schema(listed)).not.toHaveProperty('properties.advanced.properties.trustProxy')
  expect(network.toServer(network.toForm(listed), listed).options).not.toHaveProperty('trustProxy')
})

it('shows a feature it doesn’t know under the server’s name for it', () => {
  expect(features.schema(settings)).toHaveProperty(['properties', 'tools', 'properties', 'my-part', 'title'], 'my-part')
})

describe('turning features off', () => {
  const off = (...names: string[]) =>
    lossesFrom(
      settings,
      features.toForm({
        ...settings,
        interfaces: { ...settings.interfaces, ...Object.fromEntries(names.map((n) => [n, false])) }
      })
    )

  it('warns only about ones this UI needs that were on', () => {
    expect(off().losses).toEqual([])
    expect(off('my-part', 'playground').losses).toEqual([])
    expect(off('rest').losses.map((l) => l.title)).toEqual(['Data over HTTP'])
    expect(off('rest').wayBack).toBeUndefined()
  })

  it('says how to get back when this UI won’t open', () => {
    expect(off('plugins').wayBack).toContain('/admin/')
    expect(off('plugins', 'webapps').wayBack).toContain('settings.json')
    expect(off('webapps').wayBack).toContain('still opens')
  })

  it('says nothing about this UI when Plugins was already off', () => {
    const without = { ...settings, interfaces: { ...settings.interfaces, plugins: false } }
    expect(lossesFrom(without, { all: { ...without.interfaces, rest: false } }).wayBack).toBeUndefined()
    expect(lossesFrom(without, { all: { ...without.interfaces, webapps: false } }).wayBack).toContain('settings.json')
  })
})
