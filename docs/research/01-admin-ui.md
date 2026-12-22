# Signal K's admin UI, and what a new one can add

This is an inventory of `@signalk/server-admin-ui`, the interface bundled with Signal K Server, and the ideas it gives for a UI that serves two audiences: owners, installers and engineers who administer the system ("admin" below), and captain and crew who use apps and data ("crew").

The short version: the stock UI has 27 distinct pages, and nearly all of them are for administrators. It covers a great deal, often in depth, and years of work by the community is behind it. This UI builds on that work. It aims to arrange the same capabilities around what people are trying to do, make the state of the boat clear at a glance, and give captain and crew a home of their own.

## How to read this

Findings are marked where it matters:

- **Observed** means seen in a running server or measured with a script.
- **From source** means read in the code and not exercised.
- **Inferred** means a conclusion drawn from the two above.

Unmarked statements about what a page contains are observed. Source paths are relative to the [signalk-server](https://github.com/SignalK/signalk-server) repository. Paths beginning `views/`, `components/`, `containers/`, `services/` or `store/` are under `packages/server-admin-ui/src/`. `S/` in an endpoint stands for `/skServer/`.

Evidence comes from a disposable Signal K Server 2.38.2 (admin UI 2.38.0) with sample NMEA 0183 and NMEA 2000 data and about a dozen installed plugins, plus the public demo at demo.signalk.org (admin UI 2.38.0) viewed anonymously. Source was read from upstream master, which is slightly ahead of 2.38.0; differences that matter are called out. The installed server ran on a Mac, so absolute timings are better than a Raspberry Pi would give. The last section lists what could not be checked.

## Page inventory

### Navigation tree

As defined in `components/Sidebar/Sidebar.tsx`. "Admin" items are hidden from users who are logged in without admin rights and from anonymous visitors.

```
Dashboard
Webapps
Data                         [warning badge, admin]
  Browser
  Metadata
  Connections                admin
  NMEA Discovery             admin, badge: instance conflicts
  Priorities                 admin, badge: unranked groups
  Preferences                badge: GNSS antennas without a position
  Fiddler                    admin
  BLE Manager
Apps & Plugins               [badges: updates, deprecated, unconfigured; OFFLINE]
  Store
  Configuration              admin, badge: unconfigured plugins
Server                       admin [badge: server update available]
  Settings
  Server Logs
  Update
  Backup/Restore
Security                     admin
  Settings
  Users
  Devices                    only if device access requests are allowed
  Access Requests            only if user or device requests are allowed, badge: pending
Documentation
Path Reference
OpenApi                      external, opens /doc/openapi in a new tab
AsyncApi
```

Reachable but absent from the sidebar: an embedded webapp (`/e/:moduleId`), a store detail page (`/apps/store/plugin/:name`), `/login` and `/register`.

The header holds the logo, a sidebar toggle, Restart (logged-in admins only) and Login or Logout. On phones the right-hand items collapse into a second menu. The footer shows server, Node and npm versions, a sponsor link, the logged-in user and the vessel name, or the raw vessel UUID if no name is set. Two banners can appear: "restart required" and a backpressure warning.

### Route count

`containers/Full/Full.tsx` declares **36 routes: 28 render a page and 8 redirect**. One of the 28, `/serverConfiguration/connections/:providerId`, renders the same component as `/data/connections/:providerId`, which leaves **27 distinct pages**. All 36 `<Route>` elements were checked against the sidebar and the table below.

`src/routes.ts` lists only `/`, `/dashboard` and `/webapps` and nothing imports it. An unknown URL renders an empty page inside the frame ([screenshot](screenshots/admin-ui/unknown-route.png)).

| Route (after `/admin/#`) | Page | In nav | Access |
| --- | --- | --- | --- |
| `/dashboard` | Dashboard | yes | read-only |
| `/webapps` | Webapps | yes | read-only |
| `/e/:moduleId` | Embedded webapp | no | read-only |
| `/data/browser` | Data Browser | yes | read-only |
| `/data/meta` | Metadata | yes | read-only |
| `/data/connections/:providerId` | Connections | yes | login |
| `/serverConfiguration/connections/:providerId` | Connections (duplicate, used by Dashboard links) | no | login |
| `/data/sources` | NMEA Discovery | yes | login |
| `/data/priorities` | Priorities | yes | login |
| `/data/preferences` | Preferences | yes | read-only |
| `/data/fiddler` | Fiddler | yes | read-only |
| `/data/blemanager` | BLE Manager | yes | read-only |
| `/apps/store/*` | Store | yes | read-only |
| `/apps/store/plugin/:name` | Store detail | no | read-only |
| `/apps/configuration/:pluginid` | Plugin Configuration | yes | login |
| `/serverConfiguration/settings` | Server Settings | yes | login |
| `/serverConfiguration/log` | Server Logs | yes | read-only |
| `/serverConfiguration/update` | Update | yes | login |
| `/serverConfiguration/backuprestore` | Backup/Restore | yes | login |
| `/security/settings` | Security Settings | yes | login |
| `/security/users` | Users | yes | login |
| `/security/devices` | Devices | conditional | login |
| `/security/access/requests` | Access Requests | conditional | login |
| `/documentation/*` | Documentation | yes | open |
| `/documentation/paths` | Path Reference | yes | read-only |
| `/asyncapi` | AsyncApi | yes | open |
| `/login` | Login | header | open |
| `/register` | Register | login page link | open |

"Read-only" means anonymous visitors get in when the server allows read-only access. "Login" means the route checks for a logged-in user but **not for admin level**, so a read-only crew account that types or bookmarks an admin URL gets the page (see [what a new UI can aim for](#what-a-new-ui-can-aim-for)).

Redirects: `/` to `/dashboard`; `/databrowser` to `/data/browser`; `/data/units` to `/data/preferences`; `/serverConfiguration/datafiddler` to `/data/fiddler`; `/appstore`, `/appstore/*` and `/appstore/plugin/:name` to their `/apps/store` equivalents; `/serverConfiguration/plugins/:pluginid` to `/apps/configuration/:pluginid`.

Separately, the server itself redirects `/` to `settings.landingPage`, or to a webapp whose display name equals the hostname, or else to `/admin/` (`src/serverroutes.ts`). No control for `landingPage` exists in the Settings page.

### What every page loads

On start the app makes about 19 requests (`services/dataFetching.ts`), whatever page is open: `S/loginStatus`, `S/plugins`, `S/webapps`, `S/addons`, `S/appstore/available`, `S/security/access/requests`, `S/security/devices`, `S/nodeInfo`, `S/priorities`, `S/sourceAliases`, `S/ignoredInstanceConflicts`, `S/n2kDeviceStatus`, `S/livePreferredSources`, `S/multiSourcePaths`, `S/reconciledGroups`, `S/positionSources`, `/signalk`, `/signalk/v1/api/sources` and the v2 GNSS sensor list.

It also opens one WebSocket, `/signalk/v1/stream?serverevents=all&subscribe=none&sendMeta=all`, which carries typed server events: statistics, provider status, log lines, access requests, discovery, priorities, source aliases, N2K device status, restore progress, store and plugin changes. This push channel is one of the best parts of the current design.

### Dashboard

![Dashboard on a fresh install](screenshots/admin-ui/firstrun-dashboard.png)

- **Where:** Dashboard, `/dashboard`. Also the landing page for everyone.
- **Jobs:** see whether data flows (admin); find a failing connection or plugin (admin).
- **Controls:** throughput, path count, WebSocket client count, uptime; activity bars per connection and plugin; a status table with last error; a list of WebSocket clients. Names link to configuration.
- **Data:** WebSocket statistics and provider status; `S/websocketClients`.
- **States:** a disconnected server replaces everything with "Not connected to the server" ([screenshot](screenshots/admin-ui/server-disconnected.png)).
- **Ideas:** Lead with the state of the boat: position, wind, depth, battery and alarms. The headline number today is server throughput. Show a connection's health with the connection, in plain words. Today it is in the status table, as text such as `connect ECONNREFUSED 127.0.0.1:1457`. Let a plugin's status carry its own severity, so an alarm it reports stands out.

### Webapps

![Webapps on the demo server](screenshots/admin-ui/demo-webapps.png)

- **Where:** Webapps, `/webapps`.
- **Jobs:** open an app (crew, admin); arrange apps (crew).
- **Controls:** card grid; sort A to Z, custom drag order or last used; an "Addons" card for embedded panels.
- **Data:** `S/webapps`, `S/addons`, and sort order in `/signalk/v1/applicationData/user/webapp-sort/1.0.0`.
- **Ideas:** Search, favorites and an arrangement of your own would help with this many apps: the demo has 26 and a real boat server had 21. Opening an app inside the UI would keep the way back in reach. See [what a new UI can aim for](#what-a-new-ui-can-aim-for).

### Embedded webapp

![An embedded app, with the restart banner over its tab bar](screenshots/admin-ui/embedded-app.png)

- **Where:** `/e/:moduleId`, reached from a Webapps card.
- **Jobs:** use an app without leaving the shell.
- **Mechanism:** packages with the keyword `signalk-embeddable-webapp` expose `./AppPanel` through module federation and receive an `adminUI` object with `hideSideBar`, get and set application user data, `openWebsocket`, `get` and a `Login` component.
- **States:** a failed load shows "Error loading component".
- **Ideas:** Open every app the same way, whichever kind it is, with notices kept clear of the app's own controls.

### Data Browser

![Data Browser](screenshots/admin-ui/data-browser.png)

- **Where:** Data > Browser, `/data/browser`.
- **Jobs:** see whether a value exists, what it is and where it comes from (admin); check a reading (crew).
- **Controls:** vessel context; By Path or By Source; Priority filtered or All sources; As Value or As Raw; Pause; search across path, source and PGN where a space means OR; copy buttons; rename a source; rename a path.
- **Data:** `/signalk/v1/api/sources`, granular WebSocket subscriptions for visible paths, PUT to `.../meta/displayName`, `S/sourceAliases`.
- **States:** "No data available. Waiting for data..." for both an empty server and a search with no match (from source).
- **Ideas:** A value's age shows only as a green bar beside the timestamp that fades over 15 seconds after each update (`VirtualTable.css`). A clear way to tell a value that stopped from one that rarely changes would help, unless the server's timeout enforcement is on, which adds a "Stale" label. Values appear in SI units first with the preferred unit in parentheses: `0.56 rad (32.01°)`. Timestamps show time or month and day without a year, so a 2014 replay reads as "08/15 15:01:59" with no remark. The demo's 353 paths make a page 16,504 px tall on desktop and 62,030 px on a phone. No history or trend is available from a row.

### Metadata

![Editing metadata and zones](screenshots/admin-ui/metadata-edit.png)

- **Where:** Data > Metadata, `/data/meta`.
- **Jobs:** set a display name, units category, timeout and alarm zones for a path (admin).
- **Data:** PUT to each path's `meta`; `/signalk/v1/unitpreferences/categories`.
- **Ideas:** This is where an owner sets a low-battery or shallow-water alarm, so putting it with the value, under the name "alarm", would make it easier to find. A picture of the bands would help too. In the screenshot the zone unit picker reads "mm" beside a button labeled "Add Zone (m)" ([#2547](https://github.com/SignalK/signalk-server/issues/2547)). Each row fetches the units categories for itself (`views/DataBrowser/Meta.tsx`), so on the demo one visit sends **308 identical requests**. The demo page is 55,421 px tall.

### Connections

![Connections](screenshots/admin-ui/data-connections.png)

- **Where:** Data > Connections, `/data/connections/:providerId`.
- **Jobs:** add, edit, disable or delete a data source (admin).
- **Controls:** table, Add, and a form that appears below the table. Types are NMEA 2000, NMEA 0183, Signal K, SeaTalk and file playback. The fields change with type and source.
- **Data:** `S/providers` (GET, POST, PUT, DELETE), `S/runDiscovery`, `S/serialports`, `S/hasAnalyzer`, `S/n2kManufacturers`, and for Signal K servers `S/testSignalKConnection`, `S/requestAccess` and `S/checkAccessRequest`.
- **Ideas:** Show in the list whether each connection works, confirm before deleting, and make every row reachable by keyboard. See [what a new UI can aim for](#what-a-new-ui-can-aim-for).

### NMEA Discovery

![NMEA Discovery](screenshots/admin-ui/data-nmea-discovery.png)

- **Where:** Data > NMEA Discovery, `/data/sources`. The server documentation calls it Source Discovery.
- **Jobs:** see every device on the bus; spot instance conflicts; change a device or data instance; remove a stale source (admin).
- **Data:** `S/n2kDiscoverDevices`, `S/n2kDiscoverInstances`, `S/n2kConfigDevice`, `S/n2kDeviceStatus`, `S/n2kRemoveSource`, `S/resetN2kDevices`, `S/ignoredInstanceConflicts`.
- **Ideas:** This is the closest thing to a list of the equipment on the boat. One friendly name for each device, used everywhere it appears, would make it that list, with manufacturer codes, CAN names and PGN lists a step further in. It needs a layout for phones.

### Priorities

![Source priorities](screenshots/admin-ui/priorities-expanded.png)

- **Where:** Data > Priorities, `/data/priorities`.
- **Jobs:** choose which source wins when several report the same value (admin).
- **Controls:** groups of sources that share paths, drag to rank, fallback delay, overrides per path, reset, and a help panel.
- **Data:** `S/priorities`, `S/priorityGroups`, `S/priorityOverrides`, `S/priorityDefaults`, `S/deviceIdentities`, `S/removeSource`.
- **Ideas:** See [what a new UI can aim for](#what-a-new-ui-can-aim-for).

### Preferences

![Preferences](screenshots/admin-ui/data-preferences.png)

- **Where:** Data > Preferences, `/data/preferences`.
- **Jobs:** set GNSS antenna offsets (admin); choose units (both).
- **Data:** GNSS sensor API, `S/vessel`, `/signalk/v1/unitpreferences/*`, custom preset upload and delete.
- **Ideas:** Units would be easier to find under each person's own preferences, and antenna offsets with the boat's details. From source, a signed-in user's choice is stored for that user and falls back to the server default, which suits both audiences and is worth keeping.

### Fiddler

![Fiddler](screenshots/admin-ui/data-fiddler.png)

- **Where:** Data > Fiddler, `/data/fiddler`.
- **Jobs:** paste NMEA or Signal K input, see how the server decodes it, and optionally send it (developer).
- **Controls:** input box; tabs for Deltas, Paths, N2K JSON, PUT results and lint errors. Data goes to `S/inputTest`.
- **Ideas:** It fits best with other developer tools, under a name that says what it does.

### BLE Manager

![BLE Manager on the demo server](screenshots/admin-ui/demo-ble-manager.png)

- **Where:** Data > BLE Manager, `/data/blemanager`.
- **Jobs:** check Bluetooth gateways, the plugins that consume them and the devices heard (admin).
- **Data:** `/signalk/v2/api/ble` and `/signalk/v2/api/vessels/self/ble`.
- **Ideas:** Bring Bluetooth devices into the same list as other equipment, by name, with the switch that turns Bluetooth on beside them.

### Store

![Store](screenshots/admin-ui/apps-store.png)

- **Where:** Apps & Plugins > Store, `/apps/store`, with detail at `/apps/store/plugin/:name`.
- **Jobs:** find, judge, install, update and remove plugins and webapps (admin).
- **Controls:** All, Installed, Updates, and pending tabs; 13 category chips plus All; sort; grid or list; search. The detail page has Install with versions, README, Changelog and Indicators tabs, a screenshot viewer, dependencies, and companion suggestions. Dialogs cover versions, removal with an option to delete data, and the install log.
- **Data:** `S/appstore/available`, `S/appstore/plugin/:name`, install, install-with-deps, remove, datasize and installLog routes. The Versions dialog fetches registry.npmjs.org straight from the browser, so it depends on the tablet having internet rather than the server.
- **States:** "OFFLINE" badge when the registry can't be reached. The installed list is then unavailable too ([#1771](https://github.com/SignalK/signalk-server/issues/1771)).
- **Ideas:** With about 760 packages, the catalog has outgrown a single list. Readable names, a search that takes words in any order ("derived data" as well as "derived-data", [screenshot](screenshots/admin-ui/store-search-two-words.png)) and a recommended starting set would help people choose ([#2036](https://github.com/SignalK/signalk-server/issues/2036)).

![Store detail](screenshots/admin-ui/apps-store-detail.png)

### Plugin Configuration

![Plugin configuration](screenshots/admin-ui/apps-configuration.png)

- **Where:** Apps & Plugins > Configuration, `/apps/configuration/:pluginid`.
- **Jobs:** enable, disable and configure a plugin; choose the default history provider (admin).
- **Controls:** filterable table beside a form generated from the plugin's JSON Schema, or a panel the plugin supplies through `./PluginConfigurationPanel`.
- **Data:** `S/plugins`, `S/plugins/:id/config`, `/signalk/v2/api/history/_providers`.
- **Ideas:** See [what a new UI can aim for](#what-a-new-ui-can-aim-for).

### Server Settings

![Server settings](screenshots/admin-ui/server-settings.png)

- **Where:** Server > Settings, `/serverConfiguration/settings`.
- **Jobs:** describe the vessel; turn server features on or off; enable Bluetooth; download data logs (admin).
- **Data:** `S/vessel`, `S/settings`, `S/security/config`, BLE settings, `S/logfiles`, `S/ziplogs`.
- **Ideas:** Give the boat's identity and dimensions a page of their own, since other apps rely on them, and put each server option with the thing it affects. Describe in plain words the options now shown as `mdns`, `wsCompression`, `wsPingInterval` and `trustProxy`. "Enforce Data Timeouts", which marks sensors that have stopped, deserves a prominent place. In 2.38.0 an unset ship type displays as "Wing In Ground" because the list has no empty option; master adds "Not set".

### Server Logs

![Server logs](screenshots/admin-ui/server-logs.png)

- **Where:** Server > Server Logs, `/serverConfiguration/log`.
- **Jobs:** watch the log; turn on debug output; download or clear logs (admin).
- **Data:** WebSocket log events, `S/debugKeys`, `S/debug`, `S/rememberDebug`, `S/logfiles`.
- **Ideas:** Search, a filter by level, and a view for one add-on or connection would bring out the lines that matter, such as a refused connection.

### Update

![Update](screenshots/admin-ui/server-update.png)

- **Where:** Server > Update, `/serverConfiguration/update`.
- **Jobs:** update the server (admin).
- **Data:** `S/appstore/available`, `S/appstore/install/signalk-server/:version`.
- **States:** "This installation is not updatable from the admin user interface" here; Docker installs get a `docker pull` command (from source).
- **Ideas:** When an installation can't be updated from here, show the steps for that setup.

### Backup/Restore

![Backup and restore](screenshots/admin-ui/server-backup.png)

- **Where:** Server > Backup/Restore, `/serverConfiguration/backuprestore`.
- **Jobs:** download a backup, optionally with plugins; restore one (admin).
- **Data:** `S/backup`, `S/validateBackup`, `S/restore`, restore progress over WebSocket.
- **Ideas:** Show when the last backup was made, and later offer a schedule.

### Security pages

![Security settings](screenshots/admin-ui/security-settings.png)

- **Where:** Security > Settings, Users, Devices, Access Requests. Also `/login` and `/register`.
- **Jobs:** enable or disable security; allow anonymous reading; set up single sign-on; manage people; approve and revoke devices (admin); sign in or ask for an account (crew).
- **Data:** `S/enableSecurity`, `S/disableSecurity`, `S/security/config`, `S/security/oidc`, `S/security/users`, `S/security/devices`, `S/security/access/requests/:id/:status`, `/signalk/v1/access/requests`, `/signalk/v1/auth/login`.
- **States:** before security is on, Settings and Users show the form that creates the first admin. Devices and Access Requests drop out of the menu when requests are turned off.
- **Ideas:** Show people and devices by name, with a device's type and when it was last seen, and more control over tokens ([#1861](https://github.com/SignalK/signalk-server/issues/1861), [#1993](https://github.com/SignalK/signalk-server/issues/1993)). Screens: [users](screenshots/admin-ui/security-users.png), [add user](screenshots/admin-ui/security-users-add.png), [devices](screenshots/admin-ui/security-devices.png), [device](screenshots/admin-ui/security-device-detail.png), [requests](screenshots/admin-ui/security-access-requests.png), [OIDC](screenshots/admin-ui/security-settings-oidc.png), [disable dialog](screenshots/admin-ui/security-disable-modal.png), [register](screenshots/admin-ui/register.png).

### Reference pages

- **Documentation**, `/documentation/*`: the server docs in an iframe, with the sidebar hidden ([screenshot](screenshots/admin-ui/documentation.png)).
- **Path Reference**, `/documentation/paths`: searchable list of Signal K paths from `S/paths` ([screenshot](screenshots/admin-ui/path-reference.png)).
- **AsyncApi**, `/asyncapi`, and **OpenApi**, external: API references ([screenshot](screenshots/admin-ui/asyncapi.png)).

These could sit together as developer tools, with each page linking to the part of the documentation that explains it.

### Dialogs and transient states

- Native browser `alert()` and `confirm()`: about 31 calls, covering restart, server update, errors and even success ("Vessel changed").
- React dialogs: disable security, store versions, store removal, install log, screenshot viewer.
- [Restart required banner](screenshots/admin-ui/restart-required-banner.png), [server restarting](screenshots/admin-ui/server-restarting.png), [login error](screenshots/admin-ui/login-error.png).

## Jobs and how many steps they take

Steps count clicks and form submissions from the Dashboard, assuming the user already knows where to go.

| Job | Audience | Today | Pages |
| --- | --- | --- | --- |
| See boat state at a glance | crew | not possible in the admin UI; install an app | none |
| See active alarms | crew | not possible ([#1263](https://github.com/SignalK/signalk-server/issues/1263)) | none |
| Open an app | crew | 2 clicks | 1, then leaves the UI |
| Get back from an app | crew | browser Back, or retype the URL | none |
| Check one reading | crew | 3 steps, needs path vocabulary | 1 |
| Change units | crew | 3 to 4 | 1 |
| Switch to night mode | crew | not possible ([#1698](https://github.com/SignalK/signalk-server/issues/1698)) | none |
| Name the vessel and set dimensions | admin | 4, plus a browser alert | 1 |
| Turn on security | admin | 5, then a manual restart and login | 2 |
| Add a gateway | admin | 4 clicks plus at least 4 fields, then check the Dashboard | 2 |
| Install, set up and enable a plugin | admin | about 9, including a restart | 3 to 4 |
| Find out why a value is missing | admin | open-ended | up to 6 |
| Pick the winning source | admin | 4 or more | 1 to 2 |
| Approve a device | admin | 4, if you notice the badge | 1 |
| Set an alarm on a value | admin | 6 or more | 1 |
| Update plugins | admin | 3 plus a restart | 1 |
| Back up | admin | 3 | 1 |
| Read logs | admin | 2 | 1 |
| Decode a sentence | developer | 3 | 1 |

## What a new UI can aim for

Each aim comes from walking through a job in the stock UI, with what was observed there.

**1. Show the real state of things.** A connection, sensor or add-on that needs attention says so where people are looking, in plain words. In the test, a refused connection was reported on the Dashboard while Connections showed it as enabled ([screenshot](screenshots/admin-ui/connections-after-apply.png)). A wind sensor that had been silent for 40 seconds still showed its last value ([screenshot](screenshots/admin-ui/diagnose-stopped-sensor.png)), because "Enforce Data Timeouts" is off by default. On a boat, people act on these.

**2. Give captain and crew a home.** The first screen shows the boat: its readings, its alarms and its apps. Signing in as crew opens the same Dashboard an administrator gets ([screenshot](screenshots/admin-ui/crew-first-screen.png)). An app opens inside the UI, with a way back.

**3. Make restarts easy.** Every change that needs a restart says so in the same place, on every device, with a button that does it. Today the button is for signed-in admins, and turning on security or installing an add-on can call for a restart when nobody is signed in. The server needs to remember that a restart is due for this to work everywhere. Related: [#545](https://github.com/SignalK/signalk-server/issues/545), [#1615](https://github.com/SignalK/signalk-server/issues/1615), [#2589](https://github.com/SignalK/signalk-server/issues/2589).

**4. Guide the first run.** A new boat gets a name, an admin account and its first connection in one path ([#881](https://github.com/SignalK/signalk-server/issues/881)). Each of those steps works well on its own today.

**5. Organize by what people do.** Equipment, alarms, units and the boat's details each have one obvious place. They are now spread over several pages that follow how the server is built, which suits the people who build it.

**6. Use one word for one thing** ([#608](https://github.com/SignalK/signalk-server/issues/608)). For example, the UI says connection throughout, where connection, provider and source are all in use, and add-on, where app, webapp, addon, plugin and package are.

**7. Do a job in one place.** Installing, setting up and turning on an add-on takes about nine steps over three or four pages. It can be one page. Errors show next to their field, and long forms can be searched: one add-on has 241 fields ([screenshot](screenshots/admin-ui/plugin-config-long.png)).

**8. Help people choose between sources.** The priority engine is capable, with timed fallback and overrides for each path. Showing each source's product name and live value lets someone see which reading is right.

**9. Work at night and in sunlight.** Light, dark and red night colors, with readable contrast in each. [#1698](https://github.com/SignalK/signalk-server/issues/1698) asks for this, with [PR #2838](https://github.com/SignalK/signalk-server/pull/2838).

**10. Work for everyone, by touch and keyboard.** Controls are at least 44 px, everything can be reached by keyboard, and text meets WCAG AA. An axe-core run over 13 pages of the stock UI gives a baseline: green values in Data Browser are 2.81:1 and white on green badges 2.09:1, against a 4.5:1 requirement.

**11. Stay light on a Raspberry Pi.** Ask the server only for what a page shows. The catalog, 1.6 to 1.7 MB of JSON, is requested on every page load today, and people report stalls on a Pi 4 ([#3463](https://github.com/SignalK/signalk-server/issues/3463), [PR #3466](https://github.com/SignalK/signalk-server/pull/3466), [#3295](https://github.com/SignalK/signalk-server/issues/3295)).

**12. Scale to a well-equipped boat.** Long lists can be searched and filtered, and what needs attention comes first. The demo's Dashboard has 34 status rows ([screenshot](screenshots/admin-ui/demo-dashboard-full.png)).

**13. Confirm what can't be undone,** the same way everywhere, as removing a plugin already does.

## What to carry forward

This UI depends on the server features behind these screens, and on ideas the screens worked out first:

- The typed WebSocket event stream. It makes live status cheap.
- Data Browser's reach: search by path, source or PGN, copy buttons and source aliases.
- NMEA 2000 discovery and instance conflict detection, which would otherwise take vendor tools.
- The priority engine with timed fallback.
- The store detail page, with changelog, quality indicators, dependencies, versions and install log.
- Removal that offers to keep or delete the plugin's data.
- Badges that point at work to do, if reserved for things that matter.
- Extension through module federation (`./AppPanel`, `./AddonPanel`, `./PluginConfigurationPanel`) and forms generated from JSON Schema. Existing plugins depend on both.
- Unit choice per user, with a server default.
- Redirects from old URLs.
- The phone card layout of Data Browser.

### Parity

| Feature | Level | Reason |
| --- | --- | --- |
| Sign in, sign out, anonymous read-only | must | Every server needs it |
| Enable security, create first admin | must | Belongs in first run |
| Users, devices, access requests | must | Displays can't connect without approval |
| Connections: list, add, edit, disable, delete | must | The core installer job |
| Connection health and errors | must | Shows what needs attention |
| Store: search, install, update, remove | must | Also how this UI is installed |
| Plugin configuration from JSON Schema | must | Compatibility with existing plugins |
| Plugin-supplied configuration panels | must | Same |
| Opening all existing webapps | must | Boats rely on them |
| Data Browser | must | The main diagnostic tool |
| Restart and restart-required state | must | Many changes need it |
| Vessel identity and dimensions | must | Used by other apps |
| Units | must | Both audiences |
| Priorities | must | Common on boats with two GPS sources |
| Logs with debug switches | must | Support depends on it |
| Notifications and alarms | must | Needed by crew |
| NMEA 2000 devices and instance conflicts | should | High value, mainly installers |
| Metadata and zones | should | Recast as alarm limits |
| Backup and restore | should | Can link to the stock UI at first |
| Server update | should | Same |
| GNSS antenna positions | should | Belongs on the device |
| BLE gateways and devices | should | Merge into one equipment list |
| Embedded webapps and addons | should | Support the contract, then offer a better one |
| Webapp ordering | should | Becomes home screen arrangement |
| OIDC | should | Small audience; link out at first |
| Default history provider | should | One setting |
| Data log download | should | Support and replay |
| Path Reference, OpenApi, AsyncApi, Documentation | should | As help and developer links, not primary navigation |
| Fiddler | drop | Developer tool; link to the stock page |
| Throughput as the home screen | drop | Keep the figures under diagnostics |
| Sponsorship on the Update page | drop | Belongs on an About page |
| Legacy redirects inside the new UI | drop | The stock UI keeps its own URLs |

"Drop" is affordable because the stock UI remains installed alongside the new one.

## Known issues and existing plans

Issues were read through GitHub and match what was seen here. All are open unless noted.

| Theme | Issues |
| --- | --- |
| First run and login | [#881](https://github.com/SignalK/signalk-server/issues/881) initial setup, [#1047](https://github.com/SignalK/signalk-server/issues/1047) wrong login page |
| Restart | [#545](https://github.com/SignalK/signalk-server/issues/545), [#1615](https://github.com/SignalK/signalk-server/issues/1615), [#2589](https://github.com/SignalK/signalk-server/issues/2589), [#2618](https://github.com/SignalK/signalk-server/issues/2618) (closed, 33 comments) |
| Crew experience | [#1263](https://github.com/SignalK/signalk-server/issues/1263) notifications, [#1698](https://github.com/SignalK/signalk-server/issues/1698) dark mode, [#1574](https://github.com/SignalK/signalk-server/issues/1574) webapp listings, [#531](https://github.com/SignalK/signalk-server/issues/531) webapp at the root, [#3460](https://github.com/SignalK/signalk-server/issues/3460) open in a new tab |
| Devices and data | [#2508](https://github.com/SignalK/signalk-server/issues/2508) Device Manager proposal, [#2547](https://github.com/SignalK/signalk-server/issues/2547) zone editing, [#2927](https://github.com/SignalK/signalk-server/issues/2927) discarded sources, [#3447](https://github.com/SignalK/signalk-server/issues/3447) setting values |
| Store and plugins | [#3334](https://github.com/SignalK/signalk-server/issues/3334) store rewrite plan, [#2036](https://github.com/SignalK/signalk-server/issues/2036) recommended apps, [#1771](https://github.com/SignalK/signalk-server/issues/1771) offline list, [#2932](https://github.com/SignalK/signalk-server/issues/2932) unknown config keys |
| Performance | [#3463](https://github.com/SignalK/signalk-server/issues/3463), [#3295](https://github.com/SignalK/signalk-server/issues/3295), [#3318](https://github.com/SignalK/signalk-server/issues/3318) |
| Extending the UI | [#1154](https://github.com/SignalK/signalk-server/issues/1154) (closed) |

The server repository has Discussions turned off. The [SignalK/signalk discussions](https://github.com/SignalK/signalk/discussions) include recurring questions on starting KIP automatically, signing in, two sources for pressure, and updates asking for a sudo password. Only the titles were skimmed.

The Device Manager proposal (#2508) and the store rewrite (#3334) overlap with this project and are worth reading, and discussing with their authors, before design starts.

## What could not be checked

- Real NMEA 2000 hardware: serial and CAN adapters, live device discovery, changing instances, and whether disabling a hardware connection stops its data.
- A server update from the UI, and the Docker variant.
- Restoring a backup, OIDC sign-in, and submitting a self-registration.
- Performance on a Raspberry Pi. Timings are from a Mac and headless Chromium.
- Screen readers, physical touch devices, and reading screens in sunlight or at night. Contrast and target sizes are measured, not user tested.
- Admin pages on a server with many add-ons. The demo was viewed anonymously, so only its read-only pages were seen.
- User research. These ideas come from walk-throughs and issue reports, not from watching boat owners.

All screenshots are in [screenshots/admin-ui](screenshots/admin-ui/). Desktop is 1440 by 900, tablet 1180 by 820 (`tablet-` prefix) and phone 390 by 844 (`phone-` prefix). `demo-` marks the public demo server. The duplicate `nmea0183-sample-data` row in some Connections screenshots is an artifact of the test setup.
