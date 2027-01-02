import { describe, expect, it } from 'vitest'
import { entry, plugin, store } from '@/test/samples'
import type { Store, StoreEntry } from '@/server/types'
import { versionsOf } from './PluginList'
import {
  buildPlugins,
  hasProblem,
  hasUpdate,
  listPlugins,
  needsAttention,
  nameFromPackage,
  shorten,
  withoutPrefix,
  withStatuses
} from './model'

const only = (sources: Parameters<typeof buildPlugins>[0]) => buildPlugins(sources)[0]!

describe('buildPlugins', () => {
  it('works from the installed plugins alone, without the catalog', () => {
    const e = only({ plugins: [plugin('signalk-tides')] })
    expect(e).toMatchObject({ id: 'signalk-tides', name: 'Tides', inStarterSet: true, installed: { version: '1.0.0' } })
  })

  it('has no line for a plugin whose description is only its name', () => {
    expect(only({ plugins: [plugin('udp-nmea', { name: 'UDP Sender', description: 'UDP sender' })] }).line).toBe('')
    expect(only({ plugins: [plugin('udp-nmea', { name: 'UDP-Sender', description: 'UDP sender.' })] }).line).toBe('')
    expect(only({ plugins: [plugin('udp-nmea', { name: 'UDP Sender', description: 'Sends over UDP' })] }).line).toBe(
      'Sends over UDP'
    )
  })

  it('combines a plugin, its webapp and its catalog entry into one', () => {
    const all = buildPlugins({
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

  it('has no way to open this UI from itself', () => {
    const e = only({ webapps: [{ name: 'signalk-ui', version: '1.0.0', keywords: ['signalk-webapp'] }] })
    expect(e.installed?.open).toBeUndefined()
  })

  it('leaves out the standard admin UI', () => {
    expect(buildPlugins({ webapps: [{ name: '@signalk/server-admin-ui', version: '1.0.0' }] })).toEqual([])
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

  it('says where an update goes, during it and until the restart after it', () => {
    const line = (more: Partial<StoreEntry>) =>
      versionsOf(only({ plugins: [plugin('a')], store: store({ installing: [entry('a', more)] }) }))
    expect(line({ isInstalling: true, pendingVersion: '2.0.0' })).toBe('1.0.0 to 2.0.0')
    expect(line({ pendingVersion: '2.0.0' })).toBe('1.0.0 to 2.0.0')
    expect(line({})).toBeUndefined()
    // An older version than the newest, chosen on its page, is what it goes to.
    expect(line({ version: '2.0.0', isInstalling: true, pendingVersion: '1.5.0' })).toBe('1.0.0 to 1.5.0')
    // One that failed is offered the newest again, which Signal K then lists only as still on offer.
    const failed = entry('a', {
      version: '2.0.0',
      installedVersion: '1.0.0',
      installFailed: true,
      pendingVersion: '1.5.0'
    })
    const lists = store({ available: [failed], installing: [failed] })
    expect(versionsOf(only({ plugins: [plugin('a')], store: lists }))).toBe('1.0.0 to 2.0.0')
  })

  // What Signal K sends of a plugin whose change failed: among what is changing and what is on offer, and neither
  // among the updates nor what is installed.
  const afterFailing = (more: Partial<StoreEntry>) => {
    const failed = entry('a', { installedVersion: '1.0.0', installFailed: true, ...more })
    return only({ plugins: [plugin('a')], store: store({ available: [failed], installing: [failed] }) })
  }

  it('offers the update again after it failed', () => {
    const e = afterFailing({ version: '2.0.0', pendingVersion: '2.0.0' })
    expect(e.installed).toMatchObject({ version: '1.0.0', update: '2.0.0' })
    expect(e.change).toEqual({ step: 'failed', kind: 'update', version: '2.0.0' })
    expect(hasUpdate(e)).toBe(true)
  })

  // Without the internet Signal K's lists come from what is installed: the failed one has the installed version as
  // its own, or is among what is changing alone, and still names the version that failed.
  it('offers the version that failed when the store offers nothing', () => {
    const offline = (more: Partial<StoreEntry>) => {
      const failed = entry('a', { version: '1.0.0', installedVersion: '1.0.0', installFailed: true, ...more })
      return only({ plugins: [plugin('a')], store: store({ storeAvailable: false, installing: [failed] }) })
    }
    const e = offline({ pendingVersion: '2.0.0' })
    expect(e.installed).toMatchObject({ version: '1.0.0', update: '2.0.0' })
    expect(hasUpdate(e)).toBe(true)
    // A version that is no newer is no update, nor is one Signal K doesn't name or a removal.
    expect(offline({ pendingVersion: '1.0.0' }).installed?.update).toBeUndefined()
    expect(offline({}).installed?.update).toBeUndefined()
    expect(offline({ pendingVersion: '2.0.0', isRemove: true }).installed?.update).toBeUndefined()
    // A test version was someone's choice from Versions, and isn't an update for Update all to put in.
    expect(offline({ pendingVersion: '2.0.0-beta.1' }).installed?.update).toBeUndefined()
    // What follows a + says how a release was built, and a - there doesn't make it a test version.
    expect(offline({ pendingVersion: '2.0.0+build-7' }).installed?.update).toBe('2.0.0+build-7')
    expect(offline({ pendingVersion: '2.0.0-beta.1+build-7' }).installed?.update).toBeUndefined()
    // With the internet only what the store offers is: the version that failed may be one someone chose from Versions.
    expect(afterFailing({ version: '1.0.0', pendingVersion: '2.0.0-beta.1' }).installed?.update).toBeUndefined()
    expect(afterFailing({ version: '3.0.0', pendingVersion: '2.0.0' }).installed?.update).toBe('3.0.0')
  })

  // Signal K says that updates of a plugin are disabled only among the updates, where a failed one isn't. Nothing in
  // this UI updates such a plugin, but it can be removed, so a removal that failed says nothing of its update.
  it('offers no update after a removal failed', () => {
    const e = afterFailing({ version: '2.0.0', isRemove: true })
    expect(e.change).toMatchObject({ step: 'failed', kind: 'uninstall' })
    expect(e.installed?.update).toBeUndefined()
    expect(hasUpdate(e)).toBe(false)
  })

  it('knows what is installed from the failed change alone', () => {
    const failed = entry('a', { version: '2.0.0', installedVersion: '1.0.0', installFailed: true })
    const e = only({ store: store({ available: [failed], installing: [failed] }) })
    expect(e.installed).toMatchObject({ version: '1.0.0', update: '2.0.0' })
    expect(e.change).toMatchObject({ step: 'failed', kind: 'update' })
  })

  it('offers no update after Signal K’s own update failed', () => {
    const failed = entry('signalk-server', { version: '9.0.0', installedVersion: '2.0.0', installFailed: true })
    const e = only({ store: store({ installing: [failed] }) })
    expect(e.installed?.update).toBeUndefined()
  })

  it.each([
    ['v2.0.0', '1.0.0'],
    ['1.0.0', 'v2.0.0'],
    ['1.0', '2.0.0'],
    ['local', '2.0.0']
  ])('offers no update from %s to %s, which can’t be compared', (installedVersion, version) => {
    const failed = entry('a', { version, installedVersion, installFailed: true })
    const lists = store({ available: [failed], installing: [failed] })
    const e = only({ plugins: [plugin('a', { version: installedVersion })], store: lists })
    expect(e.installed?.update).toBeUndefined()
  })

  it.each(['1.0.0', '0.9.0', '1.0.0-beta.1'])('offers no update to %s after a change failed', (version) => {
    const e = afterFailing({ version })
    expect(e.installed?.update).toBeUndefined()
    expect(hasUpdate(e)).toBe(false)
  })

  it('offers no update of one that isn’t installed, after installing it failed', () => {
    const failed = entry('a', { version: '2.0.0', installFailed: true })
    const e = only({ store: store({ available: [failed], installing: [failed] }) })
    expect(e.installed).toBeUndefined()
    expect(e.change).toMatchObject({ step: 'failed', kind: 'install' })
  })

  // What Signal K sends of a change that waits its turn: `isWaiting`, with the version only when one is installed.
  it('tells a removal that waits from an update that waits by the version', () => {
    const waiting = (more: Partial<StoreEntry>, plugins = [plugin('a')], server: string | undefined = '2.39.0') => {
      const queued = entry('a', { isWaiting: true, ...more })
      return only({ plugins, store: store({ available: [queued], installing: [queued] }), server })
    }
    const removal = waiting({ installedVersion: '1.0.0' })
    expect(removal.change).toEqual({ step: 'waiting', kind: 'uninstall' })
    expect(hasUpdate(removal)).toBe(false)
    expect(waiting({ installedVersion: '1.0.0', pendingVersion: '2.0.0' }).change).toEqual({
      step: 'waiting',
      kind: 'update',
      version: '2.0.0'
    })
    expect(waiting({ pendingVersion: '2.0.0' }, []).change).toEqual({
      step: 'waiting',
      kind: 'install',
      version: '2.0.0'
    })
    // Signal K before 2.31 names no version for an update that waits, so there, and until the version is known, it
    // goes as an update.
    for (const server of ['2.30.0', '2.28.0', ''])
      expect(waiting({ installedVersion: '1.0.0' }, [plugin('a')], server).change).toEqual({
        step: 'waiting',
        kind: 'update'
      })
    expect(waiting({ installedVersion: '1.0.0' }, [plugin('a')], '2.31.0-beta.1').change?.kind).toBe('uninstall')
    const queued = entry('a', { isWaiting: true, installedVersion: '1.0.0' })
    const unknown = only({ plugins: [plugin('a')], store: store({ available: [queued], installing: [queued] }) })
    expect(unknown.change?.kind).toBe('update')
    // Signal K's own update waits without a version too, and isn't installed as a plugin is.
    const itself = entry('signalk-server', { isWaiting: true })
    expect(only({ store: store({ installing: [itself] }), server: '2.39.0' }).change).toEqual({
      step: 'waiting',
      kind: 'install'
    })
  })

  it('calls installing over an installed version an update', () => {
    const sources = { plugins: [plugin('a')], store: store({ installing: [entry('a', { isInstalling: true })] }) }
    expect(only(sources).change).toEqual({ step: 'working', kind: 'update' })
  })

  it('changes only the plugins that have a new status', () => {
    const list = listPlugins({ plugins: [plugin('a'), plugin('b', { statusMessage: 'Started' })] })
    const [a, b] = withStatuses(list, [
      { id: 'a', message: 'No GPS', type: 'error', statusType: 'plugin' },
      // A connection can have a plugin's ID.
      { id: 'b', message: 'Connected', statusType: 'provider' }
    ])
    expect(a!.installed?.status).toMatchObject({ message: 'No GPS' })
    expect(list[0]!.installed?.status).toBeUndefined()
    expect(b).toBe(list[1])
  })

  it('prefers the live status over the one fetched with the plugin', () => {
    const e = only({
      plugins: [plugin('a', { statusMessage: 'Started' })],
      statuses: [{ id: 'a', message: 'No GPS', type: 'error', statusType: 'plugin' }]
    })
    expect(e.installed?.status).toMatchObject({ message: 'No GPS', type: 'error' })
  })

  const settings = { type: 'object' as const, properties: { port: { type: 'string' as const } } }
  it.each([
    ['on', { data: { enabled: true } }, 'on'],
    ['off once it has been set up', { schema: settings, data: { enabled: false, configuration: {} } }, 'off'],
    ['in need of setup when its settings were never saved', { schema: settings, data: null }, 'setup'],
    ['off when it has no settings to save', { data: null }, 'off'],
    ['off when it came with the server', { schema: settings, data: null, bundled: true }, 'off']
  ])('calls a plugin %s', (_name, more, state) => {
    expect(only({ plugins: [plugin('a', more)] }).installed?.state).toBe(state)
  })

  it('gives a webapp nothing to turn on', () => {
    expect(only({ webapps: [{ name: 'a', version: '1.0.0' }] }).installed?.state).toBeUndefined()
  })

  it("knows a WebAssembly plugin can't run when the server didn't load it", () => {
    expect(only({ plugins: [plugin('a', { type: 'wasm' })] }).installed?.cantRun).toBe(false)
    const e = only({ plugins: [plugin('a', { type: 'wasm', state: 'disabled' })] })
    expect(e.installed?.cantRun).toBe(true)
    expect(hasProblem(e)).toBe(true)
    expect(needsAttention(e)).toBe(true)
  })

  it('counts an abandoned plugin as a problem, but not one to act on', () => {
    const e = only({ store: store({ available: [entry('a', { deprecated: true })] }) })
    expect(hasProblem(e)).toBe(true)
    expect(needsAttention(e)).toBe(false)
  })

  it('says what kind of thing it is, from what is installed or what the catalog says', () => {
    expect(only({ plugins: [plugin('a')] }).kind).toBe('plugin')
    expect(only({ plugins: [plugin('a', { type: 'wasm' })] })).toMatchObject({ kind: 'plugin', isWasm: true })
    expect(only({ plugins: [plugin('a')], webapps: [{ name: 'a' }] }).kind).toBe('both')
    expect(only({ store: store({ available: [entry('a', { isWebapp: true })] }) }).kind).toBe('app')
    expect(only({ store: store({ available: [entry('a')] }) }).kind).toBeUndefined()
  })

  it('links to npm only for a package the catalog found there', () => {
    const npmUrl = 'https://www.npmjs.com/package/a'
    expect(
      only({ store: store({ available: [entry('a', { npmUrl, categories: ['AIS', 'Utility'] })] }) })
    ).toMatchObject({ npm: npmUrl, categories: ['AIS', 'Utility'] })
    expect(only({ plugins: [plugin('a')] })).toMatchObject({ npm: undefined, categories: [] })
    // An author can put anything in a package's addresses.
    const unsafe = entry('a', { npmUrl: 'javascript:alert(1)', githubUrl: 'javascript:alert(2)' })
    expect(only({ store: store({ available: [unsafe] }) })).toMatchObject({ npm: undefined, website: undefined })
  })

  it('keeps an update the server has turned off apart from ones it offers', () => {
    const updates = [entry('a', { version: '2.0.0', updateDisabled: true })]
    const e = only({ plugins: [plugin('a')], store: store({ updates }) })
    expect(e.installed).toMatchObject({ blockedUpdate: '2.0.0' })
    expect(hasUpdate(e)).toBe(false)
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
])('knows whether to offer %s', (_name, more: Partial<Store>, expected) => {
  const newer = { version: '2.0.0', installedVersion: '1.0.0' }
  // Signal K lists one that is being changed there alone, and not among the updates as well.
  const changing = more.installing?.map((each) => ({ ...each, ...newer }))
  const lists = changing
    ? { installing: changing, available: changing.filter((each) => each.installFailed) }
    : { updates: [entry('a', newer)] }
  expect(hasUpdate(only({ plugins: [plugin('a')], store: store(lists) }))).toBe(expected)
})
