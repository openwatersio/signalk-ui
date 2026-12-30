import { expect, it } from 'vitest'
import { canChooseHistory } from '@/plugins/useHistoryProviders'
import { buildPlugins, type Plugin } from '@/plugins/model'
import type { ServerSettings } from '@/server/types'
import { plugin } from '@/test/samples'
import contract from '../../test/contract/settings.json'
import { createSettingsSearch, settingsGroups } from './pages'

const server = { options: {}, courseApi: {}, interfaces: { rest: true, 'my-part': true } } as unknown as ServerSettings
const situation = { isSecure: true, canChooseHistory: true, hasPhotos: true, security: {}, server }
const find = (query: string, more: Partial<typeof situation> & { plugins?: Plugin[] } = {}) =>
  createSettingsSearch(settingsGroups({ ...situation, ...more }))(query).map((f) => f.to)

it.each(contract.groups)('lists the settings $name', ({ isSecure, version, expected, ...more }) => {
  const named = ('plugins' in more && more.plugins) || []
  const plugins = named.map(({ id, name }) => ({ id, name, line: '', installed: { plugin: plugin(id) } }) as Plugin)
  const groups = settingsGroups({
    ...situation,
    isSecure,
    canChooseHistory: canChooseHistory(version ?? undefined),
    plugins
  })
  expect(
    groups.map(({ title, hasVersion, pages }) => ({
      ...(title && { title }),
      ...(hasVersion && { hasVersion }),
      pages: pages.map(({ title, to }) => ({ title, to }))
    }))
  ).toEqual(expected)
})

it('finds one setting, and where it is', () => {
  const [port] = createSettingsSearch(settingsGroups(situation))('port')
  expect(port).toMatchObject({ title: 'Port', line: 'Network', to: '/settings/network?setting=port' })
})

it.each([
  ['mmsi', '/settings/boat?setting=mmsi'],
  ['catamaran', '/settings/boat?setting=hullType'],
  ['network https', '/settings/network?setting=ssl'],
  ['https port', '/settings/network?setting=sslport'],
  ['cors', '/settings/security?setting=allowedCorsOrigins'],
  ['request access', '/settings/security?setting=allowDeviceAccessRequests'],
  ['request accounts', '/settings/security?setting=allowNewUserRegistration'],
  ['session expiration', '/settings/security?setting=expiration'],
  ['network discovery', '/settings/network?setting=mdns'],
  ['debug', '/settings/server-log'],
  ['my-part', '/settings/features?setting=tools_my-part'],
  ['forget', '/settings/timeouts'],
  ['boats', '/settings/timeouts'],
  ['other vessels timeout', '/settings/timeouts?setting=otherBoats_pruneContextsMinutes'],
  ['files to keep', '/settings/data-logs?setting=logCountToKeep'],
  ['log each request', '/settings/server-log?setting=accessLogging'],
  ['courses', '/settings/priority?setting=apiOnly'],
  ['nmea 2000', '/settings/connections'],
  ['access requests', '/settings/devices'],
  ['restore', '/settings/backups'],
  ['conections', '/settings/connections'],
  ['units', '/settings?setting=units'],
  ['upgrade', '/settings/server?setting=version'],
  ['restart', '/settings/server?setting=restart'],
  ['background', '/settings?setting=background'],
  ['dark mode', '/settings?setting=colors'],
  ['volume', '/settings?setting=sound'],
  ['preferences', '/settings?setting=units']
])('finds %s', (query, to) => expect(find(query)).toContain(to))

it('finds a page by its name without everything on it', () => {
  expect(find('network')[0]).toBe('/settings/network')
  expect(find('network')).not.toContain('/settings/network?setting=port')
})

it('leaves out settings that can’t be changed', () => {
  expect(find('websites', { isSecure: false })).toEqual([])
  expect(find('websites', { security: { immutableConfig: true } as object })).toEqual([])
  expect(find('https port', { server: { ...server, runFromSystemd: true } as ServerSettings })).not.toContain(
    '/settings/network?setting=sslport'
  )
})

it('finds a setting that another one hides only while it shows', () => {
  const hidden = { ...server, keepMostRecentLogsOnly: false } as ServerSettings
  const found = find('files to keep', { server: hidden })
  expect(found).not.toContain('/settings/data-logs?setting=logCountToKeep')
  expect(find('newest files', { server: hidden })).toContain('/settings/data-logs?setting=keepMostRecentLogsOnly')
})

it('finds Restart only where Signal K can restart itself', () =>
  expect(find('restart signal', { isSecure: false })).not.toContain('/settings/server?setting=restart'))

it('gives every setting an address of its own', () => {
  const all = find('')
  expect(new Set(all).size).toBe(all.length)
})

it.each(['security off', 'security disabled'])('finds Security by “%s” while it is disabled', (query) => {
  expect(find(query, { isSecure: false })).toEqual(['/settings/security'])
})

it('finds the Home background only when there are photos', () => {
  expect(find('background')).toContain('/settings?setting=background')
  expect(find('background', { hasPhotos: false })).not.toContain('/settings?setting=background')
})

it('finds the default for the Home background only when the boat can have one', () => {
  expect(find('background')).toContain('/settings/background')
  expect(find('background', { isSecure: false })).not.toContain('/settings/background')
  expect(find('background', { hasPhotos: false })).not.toContain('/settings/background')
})

const course = plugin('@signalk/course-provider', {
  id: 'course-provider',
  name: 'Course Data provider (built-in)',
  schema: {
    type: 'object',
    properties: {
      heading: { type: 'null', title: 'Arrival' },
      notifications: {
        type: 'object',
        title: 'Notifications',
        properties: {
          sound: { type: 'boolean', title: 'Enable sound' },
          secret: { type: 'string', title: 'Secret' }
        }
      },
      method: { type: 'string', description: 'How it is worked out. See https://example.com/great-circle' },
      destinations: { type: 'array', title: 'Destinations', items: { type: 'string' } }
    }
  },
  uiSchema: { method: { 'ui:title': 'Calculation method' }, notifications: { secret: { 'ui:widget': 'hidden' } } }
})
const dock = plugin('signalk-app-dock', {
  keywords: ['signalk-plugin-configurator'],
  schema: { type: 'object', properties: { position: { type: 'string', title: 'Dock position' } } }
})
const plugins = buildPlugins({
  plugins: [course, dock, plugin('signalk-quiet')],
  webapps: [{ name: 'only-a-webapp', version: '1.0.0', keywords: ['signalk-webapp'] }]
})
const COURSE = '/plugins/%40signalk%2Fcourse-provider'

it('lists the plugins last, each with its own page, and leaves out a webapp that has no plugin', () => {
  const groups = settingsGroups({ ...situation, plugins })
  expect(groups.at(-1)).toMatchObject({
    title: 'Plugins',
    pages: [{ to: COURSE }, { to: '/plugins/signalk-app-dock' }, { to: '/plugins/signalk-quiet' }]
  })
  expect(groups.at(-1)!.pages.map((p) => p.plugin?.id)).toEqual([
    '@signalk/course-provider',
    'signalk-app-dock',
    'signalk-quiet'
  ])
})

it('has no group for plugins when there are none', () => {
  expect(settingsGroups(situation).map((g) => g.title)).not.toContain('Plugins')
  const webappOnly = plugins.filter((e) => !e.installed?.plugin)
  expect(webappOnly).toHaveLength(1)
  expect(settingsGroups({ ...situation, plugins: webappOnly }).map((g) => g.title)).not.toContain('Plugins')
})

it('finds a plugin’s setting, and says which plugin and group it is in', () => {
  const [sound] = createSettingsSearch(settingsGroups({ ...situation, plugins }))('enable sound')
  expect(sound).toMatchObject({
    title: 'Enable sound',
    line: 'Course Provider · Notifications',
    to: `${COURSE}?setting=notifications_sound`
  })
})

it.each([
  ['course provider', COURSE],
  // What the server and npm call it.
  ['course data provider', COURSE],
  ['built-in', COURSE],
  // The title the form shows, which the plugin gives apart from its settings.
  ['calculation method', `${COURSE}?setting=method`],
  ['worked out', `${COURSE}?setting=method`],
  ['app dock', '/plugins/signalk-app-dock'],
  ['quiet', '/plugins/signalk-quiet']
])('finds %s among the plugins', (query, to) => expect(find(query, { plugins })).toContain(to))

it('finds a plugin by its name without everything on its page', () => {
  expect(find('course provider', { plugins })).toEqual([COURSE])
})

it.each([
  ['a heading that is no setting', 'arrival'],
  ['a setting the form hides', 'secret'],
  ['a list', 'destinations'],
  ['the address of a link in a description', 'great circle'],
  ['the settings of a plugin with a screen of its own', 'dock position']
])('leaves out %s', (_, query) => expect(find(query, { plugins })).toEqual([]))
