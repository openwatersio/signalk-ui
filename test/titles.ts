/**
 * Every address the UI has, with one to open and the name its tab then has, or the
 * whole title where that already names Signal K. The name is left out where it depends on
 * what a test before this one left on the server, such as the boat's name. src/app/titles.test.ts checks that no address is missing, and
 * test/e2e/layout.spec.ts opens each one.
 */
export const TITLES: Record<string, { address: string; name?: string; title?: string | RegExp; signedOut?: boolean }> =
  {
    '': { address: '#/' },
    'dashboard/:name': { address: '#/dashboard/home' },
    'apps/:id': { address: '#/apps/%40signalk%2Ffreeboard-sk', name: 'Freeboard-SK' },
    notifications: { address: '#/notifications', name: 'Notifications' },
    plugins: { address: '#/plugins', name: 'Plugins' },
    'plugins/add': { address: '#/plugins/add', name: 'Install a plugin' },
    'plugins/add/all': { address: '#/plugins/add/all', name: 'All plugins' },
    'plugins/add/category/:index': { address: '#/plugins/add/category/2', name: 'AIS and radar' },
    'plugins/updates': { address: '#/plugins/updates', name: 'Updates' },
    'plugins/:id': { address: '#/plugins/%40signalk%2Fudp-nmea-plugin', name: 'UDP NMEA0183 Sender' },
    'plugins/:id/about': { address: '#/plugins/%40signalk%2Fudp-nmea-plugin/about', name: 'UDP NMEA0183 Sender' },
    'plugins/:id/readme': { address: '#/plugins/%40signalk%2Fudp-nmea-plugin/readme', name: 'UDP NMEA0183 Sender' },
    'plugins/:id/versions': {
      address: '#/plugins/%40signalk%2Fudp-nmea-plugin/versions',
      name: 'Versions · UDP NMEA0183 Sender'
    },
    'plugins/:id/changes': {
      address: '#/plugins/%40signalk%2Fudp-nmea-plugin/changes',
      name: 'What’s new · UDP NMEA0183 Sender'
    },
    'plugins/:id/checks': {
      address: '#/plugins/%40signalk%2Fudp-nmea-plugin/checks',
      name: 'Checks · UDP NMEA0183 Sender'
    },
    'plugins/:id/log': { address: '#/plugins/%40signalk%2Fudp-nmea-plugin/log', name: 'UDP NMEA0183 Sender log' },
    'data/*': { address: '#/data/navigation/speedOverGround', name: 'Speed over ground' },
    settings: { address: '#/settings', name: 'Settings' },
    'settings/server': { address: '#/settings/server', title: /Signal K$/ },
    'settings/boat': { address: '#/settings/boat', name: 'Boat' },
    'settings/antennas': { address: '#/settings/antennas', name: 'GPS antennas' },
    'settings/background': { address: '#/settings/background', name: 'Background' },
    'settings/photos': { address: '#/settings/photos', name: 'Photos' },
    'settings/users': { address: '#/settings/users', name: 'Users' },
    'settings/users/new': { address: '#/settings/users/new', name: 'Add user' },
    'settings/users/:id': { address: '#/settings/users/admin', name: 'admin' },
    'settings/devices': { address: '#/settings/devices', name: 'Devices' },
    'settings/devices/:id': { address: '#/settings/devices/none', name: 'Device' },
    'settings/security': { address: '#/settings/security', name: 'Security' },
    'settings/network': { address: '#/settings/network', name: 'Network' },
    'settings/features': { address: '#/settings/features', name: 'Server features' },
    'settings/server-log': { address: '#/settings/server-log', name: 'Server log' },
    'settings/server-log/detail': { address: '#/settings/server-log/detail', name: 'Debug logging' },
    'settings/data-logs': { address: '#/settings/data-logs', name: 'Data logs' },
    'settings/backups': { address: '#/settings/backups', name: 'Backups' },
    'settings/priority': { address: '#/settings/priority', name: 'Source priority' },
    'settings/timeouts': { address: '#/settings/timeouts', name: 'Data timeouts' },
    'settings/connections': { address: '#/settings/connections', name: 'Connections' },
    'settings/connections/new': { address: '#/settings/connections/new', name: 'Add connection' },
    'settings/connections/:id': { address: '#/settings/connections/none', name: 'none' },
    'settings/connections/:id/devices/:device': { address: '#/settings/connections/none/devices/none', name: 'none' },
    'settings/history': { address: '#/settings/history', name: 'History' },
    'settings/units': { address: '#/settings/units', name: 'Units' },
    'settings/units/:id': { address: '#/settings/units/nautical-metric', name: 'Nautical (Metric)' },
    'sign-in': { address: '#/sign-in', title: 'Sign in to Signal K', signedOut: true }
  }
