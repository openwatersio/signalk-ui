import { describe, expect, it } from 'vitest'
import { entry, plugin, store } from '@/test/samples'
import { buildExtensions, hasUpdate, nameFromPackage, shorten, withoutPrefix } from './model'

const only = (sources: Parameters<typeof buildExtensions>[0]) => buildExtensions(sources)[0]!

describe('buildExtensions', () => {
  it('works from the installed plugins alone, without the catalog', () => {
    const e = only({ plugins: [plugin('signalk-tides')] })
    expect(e).toMatchObject({ id: 'signalk-tides', name: 'Tides', inStarterSet: true, installed: { version: '1.0.0' } })
  })

  it('combines a plugin, its webapp and its catalog entry into one', () => {
    const all = buildExtensions({
      plugins: [plugin('some-app', { id: 'app' })],
      webapps: [{ name: 'some-app', keywords: ['signalk-webapp'], signalk: { displayName: 'Some App' } }],
      store: store({
        available: [entry('some-app', { version: '2.0.0' })],
        updates: [entry('some-app', { version: '2.0.0' })]
      })
    })
    expect(all).toHaveLength(1)
    expect(all[0]).toMatchObject({
      name: 'Some App',
      installed: { open: '/some-app/', update: '2.0.0', version: '1.0.0' }
    })
  })

  it("can't open a webapp whose plugin is off", () => {
    const e = only({
      plugins: [plugin('a', { data: { enabled: false } })],
      webapps: [{ name: 'a', keywords: ['signalk-webapp'] }]
    })
    expect(e.installed?.open).toBeUndefined()
  })

  it('opens webapps made for the standard admin UI inside it', () => {
    const e = only({ webapps: [{ name: '@a/b-c', version: '1.0.0', keywords: ['signalk-embeddable-webapp'] }] })
    expect(e.installed?.open).toBe('/admin/#/e/_a_b_c')
  })

  it('leaves out the standard admin UI', () => {
    expect(buildExtensions({ webapps: [{ name: '@signalk/server-admin-ui', version: '1.0.0' }] })).toEqual([])
  })

  it.each([
    [{ isWaiting: true }, { step: 'waiting', kind: 'install' }],
    [{ isInstalling: true }, { step: 'working', kind: 'install' }],
    [{}, { step: 'done', kind: 'install' }],
    [{ installFailed: true }, { step: 'failed', kind: 'install' }],
    [{ isRemoving: true }, { step: 'working', kind: 'uninstall' }],
    [{ isRemove: true }, { step: 'done', kind: 'uninstall' }]
  ])('reads %o as %o', (flags, change) => {
    expect(only({ store: store({ installing: [entry('a', flags)] }) }).change).toEqual(change)
  })

  it('calls installing over an installed version an update', () => {
    const sources = { plugins: [plugin('a')], store: store({ installing: [entry('a', { isInstalling: true })] }) }
    expect(only(sources).change).toEqual({ step: 'working', kind: 'update' })
  })

  it('prefers the live status over the one fetched with the plugin', () => {
    const e = only({
      plugins: [plugin('a', { statusMessage: 'Started' })],
      statuses: [{ id: 'a', message: 'No GPS', type: 'error', statusType: 'plugin' }]
    })
    expect(e.installed?.status).toMatchObject({ message: 'No GPS', type: 'error' })
  })
})

it('drops the Signal K prefix only when a name is left', () => {
  expect(withoutPrefix('Signal K Tides')).toBe('Tides')
  expect(withoutPrefix('SignalK to SeaTalk')).toBe('SignalK to SeaTalk')
})

it('makes a name from a package name', () => {
  expect(nameFromPackage('@signalk/tracks-plugin')).toBe('Tracks')
  expect(nameFromPackage('signalk-to-influxdb-v2-buffering')).toBe('To influxdb v2 buffering')
})

it('shortens a description only when a sentence is left', () => {
  expect(shorten('Signal K plugin that logs trips')).toBe('Logs trips')
  expect(shorten('A plugin and webapp for racing')).toBe('A plugin and webapp for racing')
})

it.each([
  ['an update', {}, true],
  ['one on its way', { installing: [entry('a', { isInstalling: true })] }, false],
  ['one waiting for a restart', { installing: [entry('a')] }, false],
  ['one that failed', { installing: [entry('a', { installFailed: true })] }, true]
])('knows whether to offer %s', (_name, more, expected) => {
  const updates = [entry('a', { version: '2.0.0' })]
  expect(hasUpdate(only({ plugins: [plugin('a')], store: store({ updates, ...more }) }))).toBe(expected)
})
