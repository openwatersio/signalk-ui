import { describe, expect, it } from 'vitest'
import type { ServerSettings } from '@/server/types'
import { serverSchema, toForm, toServer } from './server'

const settings: ServerSettings = {
  interfaces: { rest: true, ws: true },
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

describe('server settings', () => {
  it('comes back as it went in when nothing changes', () => {
    const sent = toServer(settings, toForm(settings) as Record<string, unknown>)
    expect(sent).toMatchObject({
      options: settings.options,
      port: 3000,
      sslport: 3443,
      pruneContextsMinutes: 60,
      courseApi: { apiOnly: false },
      interfaces: settings.interfaces
    })
  })

  it('leaves the ports alone when a service manager sets them', () => {
    const managed = { ...settings, runFromSystemd: true }
    expect(serverSchema(managed).properties!.network).not.toHaveProperty('properties.port')
    const sent = toServer(managed, toForm(managed) as Record<string, unknown>)
    expect(sent).not.toHaveProperty('port')
    expect(sent.options).not.toHaveProperty('ssl', undefined)
  })

  it('always sends options, which the server needs', () => {
    expect(toServer(settings, {})).toHaveProperty('options.mdns', true)
  })
})
