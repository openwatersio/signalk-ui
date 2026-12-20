# Stock Signal K admin UI audit

This is an inventory and critique of `@signalk/server-admin-ui`, the interface bundled with Signal K Server. It is input for a replacement that has to serve two audiences: owners, installers and engineers who administer the system ("admin" below), and captain and crew who use apps and data ("crew").

The short version: the stock UI has 27 distinct pages, and nearly all of them are for administrators. The capabilities are good and often deep. The trouble is that the interface is organized around server internals, shows success when things have failed, and gives crew nothing but a throughput dashboard and a grid of links.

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

`src/routes.ts` lists only `/`, `/dashboard` and `/webapps` and nothing imports it, so it is not a usable source of truth. There is no catch-all route: an unknown URL renders an empty page inside the frame with no message ([screenshot](screenshots/admin-ui/unknown-route.png)).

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

"Read-only" means anonymous visitors get in when the server allows read-only access. "Login" means the route checks for a logged-in user but **not for admin level**, so a read-only crew account that types or bookmarks an admin URL gets the page (see [Crew](#opening-an-app-as-crew)).

Redirects: `/` to `/dashboard`; `/databrowser` to `/data/browser`; `/data/units` to `/data/preferences`; `/serverConfiguration/datafiddler` to `/data/fiddler`; `/appstore`, `/appstore/*` and `/appstore/plugin/:name` to their `/apps/store` equivalents; `/serverConfiguration/plugins/:pluginid` to `/apps/configuration/:pluginid`.

Separately, the server itself redirects `/` to `settings.landingPage`, or to a webapp whose display name equals the hostname, or else to `/admin/` (`src/serverroutes.ts`). No control for `landingPage` exists in the Settings page.

### What every page loads

On start the app makes about 19 requests (`services/dataFetching.ts`), whatever page is open: `S/loginStatus`, `S/plugins`, `S/webapps`, `S/addons`, `S/appstore/available`, `S/security/access/requests`, `S/security/devices`, `S/nodeInfo`, `S/priorities`, `S/sourceAliases`, `S/ignoredInstanceConflicts`, `S/n2kDeviceStatus`, `S/livePreferredSources`, `S/multiSourcePaths`, `S/reconciledGroups`, `S/positionSources`, `/signalk`, `/signalk/v1/api/sources` and the v2 GNSS sensor list.

It also opens one WebSocket, `/signalk/v1/stream?serverevents=all&subscribe=none&sendMeta=all`, which carries typed server events: statistics, provider status, log lines, access requests, discovery, priorities, source aliases, N2K device status, restore progress, store and plugin changes. This push channel is one of the best parts of the current design.

### Dashboard

![Dashboard on a fresh install](screenshots/admin-ui/firstrun-dashboard.png)

- **Where:** Dashboard, `/dashboard`. Also the landing page for everyone.
- **Jobs:** see whether data flows (admin); find a failing connection or plugin (admin). It has no crew job.
- **Controls:** throughput, path count, WebSocket client count, uptime; activity bars per connection and plugin; a status table with last error; a list of WebSocket clients. Names link to configuration.
- **Data:** WebSocket statistics and provider status; `S/websocketClients`.
- **States:** a disconnected server replaces everything with "Not connected to the server" ([screenshot](screenshots/admin-ui/server-disconnected.png)).
- **Problems:** The headline number is "Total server Signal K throughput (deltas/second)". Boat state, such as position, wind, depth, battery and alarms, is nowhere. The status table, the only place connection errors surface, sits below the fold and prints raw text such as `connect ECONNREFUSED 127.0.0.1:1457`. Plugin status text is always green unless the plugin reports an error: on the demo server an underkeel plugin reports "Monitoring: alarm — shoal under the vessel" in the same green as "Started".

### Webapps

![Webapps on the demo server](screenshots/admin-ui/demo-webapps.png)

- **Where:** Webapps, `/webapps`.
- **Jobs:** open an app (crew, admin); arrange apps (crew).
- **Controls:** card grid; sort A to Z, custom drag order or last used; an "Addons" card for embedded panels.
- **Data:** `S/webapps`, `S/addons`, and sort order in `/signalk/v1/applicationData/user/webapp-sort/1.0.0`.
- **Problems:** Cards range from finished apps to developer tools with no distinction. The demo has 26 and a real boat server had 21. There is no search, category or favorite. The "Addons" card shows even when empty. Most apps replace the admin UI in the same tab, with no route back. See [Opening an app](#opening-an-app-as-crew).

### Embedded webapp

![An embedded app, with the restart banner over its tab bar](screenshots/admin-ui/embedded-app.png)

- **Where:** `/e/:moduleId`, reached from a Webapps card.
- **Jobs:** use an app without leaving the shell.
- **Mechanism:** packages with the keyword `signalk-embeddable-webapp` expose `./AppPanel` through module federation and receive an `adminUI` object with `hideSideBar`, get and set application user data, `openWebsocket`, `get` and a `Login` component.
- **States:** a failed load shows "Error loading component".
- **Problems:** The restart banner covers the app's own top controls. Few apps use this path, so in practice there are two kinds of webapp that behave differently and look the same in the grid.

### Data Browser

![Data Browser](screenshots/admin-ui/data-browser.png)

- **Where:** Data > Browser, `/data/browser`.
- **Jobs:** see whether a value exists, what it is and where it comes from (admin); check a reading (crew, for want of anything better).
- **Controls:** vessel context; By Path or By Source; Priority filtered or All sources; As Value or As Raw; Pause; search across path, source and PGN where a space means OR; copy buttons; rename a source; rename a path.
- **Data:** `/signalk/v1/api/sources`, granular WebSocket subscriptions for visible paths, PUT to `.../meta/displayName`, `S/sourceAliases`.
- **States:** "No data available. Waiting for data..." for both an empty server and a search with no match (from source).
- **Problems:** A value's age shows only as a green bar beside the timestamp that fades over 15 seconds after each update (`VirtualTable.css`). After that, a value that stopped looks the same as one that rarely changes, unless the server's timeout enforcement is on, which adds a "Stale" label. Values appear in SI units first with the preferred unit in parentheses: `0.56 rad (32.01°)`. Timestamps show time or month and day without a year, so a 2014 replay reads as "08/15 15:01:59" with no remark. Raw nulls and quoted strings sit beside readings. The demo's 353 paths make a page 16,504 px tall on desktop and 62,030 px on a phone. No history or trend is available from a row.

### Metadata

![Editing metadata and zones](screenshots/admin-ui/metadata-edit.png)

- **Where:** Data > Metadata, `/data/meta`.
- **Jobs:** set a display name, units category, timeout and alarm zones for a path (admin).
- **Data:** PUT to each path's `meta`; `/signalk/v1/unitpreferences/categories`.
- **Problems:** This is where an owner sets a low-battery or shallow-water alarm, and nothing in the name suggests it. Zones are entered as lower and upper numbers with a state, with no picture of the resulting bands. In the screenshot the zone unit picker reads "mm" beside a button labeled "Add Zone (m)" ([#2547](https://github.com/SignalK/signalk-server/issues/2547)). Each row fetches the units categories for itself (`views/DataBrowser/Meta.tsx`), so on the demo one visit sends **308 identical requests**. The demo page is 55,421 px tall.

### Connections

![Connections](screenshots/admin-ui/data-connections.png)

- **Where:** Data > Connections, `/data/connections/:providerId`.
- **Jobs:** add, edit, disable or delete a data source (admin).
- **Controls:** table, Add, and a form that appears below the table. Types are NMEA 2000, NMEA 0183, Signal K, SeaTalk and file playback. The fields change with type and source.
- **Data:** `S/providers` (GET, POST, PUT, DELETE), `S/runDiscovery`, `S/serialports`, `S/hasAnalyzer`, `S/n2kManufacturers`, and for Signal K servers `S/testSignalKConnection`, `S/requestAccess` and `S/checkAccessRequest`.
- **Problems:** The table shows ID, data type, Enabled and Data Logging but not whether the connection works. Delete has no confirmation (observed). Delete also appears on the form for a connection that has not been created. Rows can't be reached by keyboard. See [Adding an NMEA 2000 gateway](#adding-an-nmea-2000-gateway).

### NMEA Discovery

![NMEA Discovery](screenshots/admin-ui/data-nmea-discovery.png)

- **Where:** Data > NMEA Discovery, `/data/sources`. The server documentation calls it Source Discovery.
- **Jobs:** see every device on the bus; spot instance conflicts; change a device or data instance; remove a stale source (admin).
- **Data:** `S/n2kDiscoverDevices`, `S/n2kDiscoverInstances`, `S/n2kConfigDevice`, `S/n2kDeviceStatus`, `S/n2kRemoveSource`, `S/resetN2kDevices`, `S/ignoredInstanceConflicts`.
- **Problems:** This is the closest thing to a list of the equipment on the boat and it presents as a protocol tool, with manufacturer codes, CAN names and PGN lists. The same devices appear under other identities in Data Browser, Priorities, Preferences and BLE Manager. The table is wide and clips on phones. The component is 2,581 lines.

### Priorities

![Source priorities](screenshots/admin-ui/priorities-expanded.png)

- **Where:** Data > Priorities, `/data/priorities`.
- **Jobs:** choose which source wins when several report the same value (admin).
- **Controls:** groups of sources that share paths, drag to rank, fallback delay, overrides per path, reset, and a help panel.
- **Data:** `S/priorities`, `S/priorityGroups`, `S/priorityOverrides`, `S/priorityDefaults`, `S/deviceIdentities`, `S/removeSource`.
- **Problems:** See [Resolving two sources for one value](#resolving-two-sources-for-one-value).

### Preferences

![Preferences](screenshots/admin-ui/data-preferences.png)

- **Where:** Data > Preferences, `/data/preferences`.
- **Jobs:** set GNSS antenna offsets (admin); choose units (both).
- **Data:** GNSS sensor API, `S/vessel`, `/signalk/v1/unitpreferences/*`, custom preset upload and delete.
- **Problems:** The page called Preferences opens with a hull diagram and antenna offsets. Units come second. Finding units means looking under Data. From source, a signed-in user's choice is stored for that user and falls back to the server default, which suits both audiences and is worth keeping.

### Fiddler

![Fiddler](screenshots/admin-ui/data-fiddler.png)

- **Where:** Data > Fiddler, `/data/fiddler`.
- **Jobs:** paste NMEA or Signal K input, see how the server decodes it, and optionally send it (developer).
- **Controls:** input box; tabs for Deltas, Paths, N2K JSON, PUT results and lint errors. Data goes to `S/inputTest`.
- **Problems:** A developer tool at the same level as Connections. The name explains nothing.

### BLE Manager

![BLE Manager on the demo server](screenshots/admin-ui/demo-ble-manager.png)

- **Where:** Data > BLE Manager, `/data/blemanager`.
- **Jobs:** check Bluetooth gateways, the plugins that consume them and the devices heard (admin).
- **Data:** `/signalk/v2/api/ble` and `/signalk/v2/api/vessels/self/ble`.
- **Problems:** A fourth separate device list. Devices show as MAC addresses and RSSI. The switch that turns Bluetooth on is on another page, Server > Settings. Visible to anonymous visitors on the demo.

### Store

![Store](screenshots/admin-ui/apps-store.png)

- **Where:** Apps & Plugins > Store, `/apps/store`, with detail at `/apps/store/plugin/:name`.
- **Jobs:** find, judge, install, update and remove plugins and webapps (admin).
- **Controls:** All, Installed, Updates, and pending tabs; 13 category chips plus All; sort; grid or list; search. The detail page has Install with versions, README, Changelog and Indicators tabs, a screenshot viewer, dependencies, and companion suggestions. Dialogs cover versions, removal with an option to delete data, and the install log.
- **Data:** `S/appstore/available`, `S/appstore/plugin/:name`, install, install-with-deps, remove, datasize and installLog routes. The Versions dialog fetches registry.npmjs.org straight from the browser, so it depends on the tablet having internet rather than the server.
- **States:** "OFFLINE" badge when the registry can't be reached. The installed list is then unavailable too ([#1771](https://github.com/SignalK/signalk-server/issues/1771)).
- **Problems:** The catalog has about 760 packages, opened on "Recently updated", with package names as titles (`@altarceyhun/pypilot-to-st6002`). Search matches one substring only: "derived data" returns a blank area with no message, while "derived-data" finds the plugin ([screenshot](screenshots/admin-ui/store-search-two-words.png)). Nothing recommends a starting set ([#2036](https://github.com/SignalK/signalk-server/issues/2036)).

![Store detail](screenshots/admin-ui/apps-store-detail.png)

### Plugin Configuration

![Plugin configuration](screenshots/admin-ui/apps-configuration.png)

- **Where:** Apps & Plugins > Configuration, `/apps/configuration/:pluginid`.
- **Jobs:** enable, disable and configure a plugin; choose the default history provider (admin).
- **Controls:** filterable table beside a form generated from the plugin's JSON Schema, or a panel the plugin supplies through `./PluginConfigurationPanel`.
- **Data:** `S/plugins`, `S/plugins/:id/config`, `/signalk/v2/api/history/_providers`.
- **Problems:** See [Installing, configuring and enabling a plugin](#installing-configuring-and-enabling-a-plugin).

### Server Settings

![Server settings](screenshots/admin-ui/server-settings.png)

- **Where:** Server > Settings, `/serverConfiguration/settings`.
- **Jobs:** describe the vessel; turn server features on or off; enable Bluetooth; download data logs (admin).
- **Data:** `S/vessel`, `S/settings`, `S/security/config`, BLE settings, `S/logfiles`, `S/ziplogs`.
- **Problems:** Four unrelated cards on a 2,751 px page with three Save buttons that each save only their own card. Vessel identity and dimensions, which other apps need, are filed as a server setting. Some options are raw keys such as `mdns`, `wsCompression`, `wsPingInterval` and `trustProxy`. The one setting that marks dead sensors as stale, "Enforce Data Timeouts", is at the bottom and off. In 2.38.0 an unset ship type displays as "Wing In Ground" because the list has no empty option; master adds "Not set".

### Server Logs

![Server logs](screenshots/admin-ui/server-logs.png)

- **Where:** Server > Server Logs, `/serverConfiguration/log`.
- **Jobs:** watch the log; turn on debug output; download or clear logs (admin).
- **Data:** WebSocket log events, `S/debugKeys`, `S/debug`, `S/rememberDebug`, `S/logfiles`.
- **Problems:** The log is dominated by the UI's own HTTP requests, so the one line that matters, a refused connection, is buried. There is no level filter, search or per-plugin view. Anonymous visitors see "Not Authorized" with all the controls still displayed ([screenshot](screenshots/admin-ui/demo-server-logs.png)).

### Update

![Update](screenshots/admin-ui/server-update.png)

- **Where:** Server > Update, `/serverConfiguration/update`.
- **Jobs:** update the server (admin).
- **Data:** `S/appstore/available`, `S/appstore/install/signalk-server/:version`.
- **States:** "This installation is not updatable from the admin user interface" here; Docker installs get a `docker pull` command (from source).
- **Problems:** The dead-end message doesn't say how to update instead. Sponsorship text shares the page.

### Backup/Restore

![Backup and restore](screenshots/admin-ui/server-backup.png)

- **Where:** Server > Backup/Restore, `/serverConfiguration/backuprestore`.
- **Jobs:** download a backup, optionally with plugins; restore one (admin).
- **Data:** `S/backup`, `S/validateBackup`, `S/restore`, restore progress over WebSocket.
- **Problems:** Manual only. No schedule, reminder or record of the last backup.

### Security pages

![Security settings](screenshots/admin-ui/security-settings.png)

- **Where:** Security > Settings, Users, Devices, Access Requests. Also `/login` and `/register`.
- **Jobs:** enable or disable security; allow anonymous reading; set up single sign-on; manage people; approve and revoke devices (admin); sign in or ask for an account (crew).
- **Data:** `S/enableSecurity`, `S/disableSecurity`, `S/security/config`, `S/security/oidc`, `S/security/users`, `S/security/devices`, `S/security/access/requests/:id/:status`, `/signalk/v1/access/requests`, `/signalk/v1/auth/login`.
- **States:** before security is on, Settings and Users show the form that creates the first admin. Devices and Access Requests drop out of the menu when requests are turned off.
- **Problems:** People and devices are tables keyed by ID. Devices have a description but no last-seen time or type. Token management is limited ([#1861](https://github.com/SignalK/signalk-server/issues/1861), [#1993](https://github.com/SignalK/signalk-server/issues/1993)). Screens: [users](screenshots/admin-ui/security-users.png), [add user](screenshots/admin-ui/security-users-add.png), [devices](screenshots/admin-ui/security-devices.png), [device](screenshots/admin-ui/security-device-detail.png), [requests](screenshots/admin-ui/security-access-requests.png), [OIDC](screenshots/admin-ui/security-settings-oidc.png), [disable dialog](screenshots/admin-ui/security-disable-modal.png), [register](screenshots/admin-ui/register.png).

### Reference pages

- **Documentation**, `/documentation/*`: the server docs in an iframe, with the sidebar hidden ([screenshot](screenshots/admin-ui/documentation.png)).
- **Path Reference**, `/documentation/paths`: searchable list of Signal K paths from `S/paths` ([screenshot](screenshots/admin-ui/path-reference.png)).
- **AsyncApi**, `/asyncapi`, and **OpenApi**, external: API references ([screenshot](screenshots/admin-ui/asyncapi.png)).

All four are for developers, take a permanent top-level slot, and are visible to crew. Few pages link to the documentation that explains them: in source, only Fiddler, Path Reference and two options in Server Settings do.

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

### First run

1. Open the server. The Dashboard shows deltas per second and a list of plugins. There is no welcome, checklist or next step ([#881](https://github.com/SignalK/signalk-server/issues/881)).
2. A yellow "1" already sits on Data. Following it leads to Preferences and a GNSS antenna position, which is a strange first task.
3. Security is off and 2.38.2 says nothing about it. Opening `#/login` shows an ordinary sign-in form though no users exist ([screenshot](screenshots/admin-ui/firstrun-enable-security.png), [#1047](https://github.com/SignalK/signalk-server/issues/1047)). The form that creates an admin is under Security > Settings. Upstream master adds an "Enable Security" link to the header.
4. That form takes a username and one password field, with no confirmation and no guidance on remote access.
5. The result is a page containing only red text, "Security has been enabled, please restart the server". **There is no restart button**, because Restart appears only for a logged-in admin.
6. After a restart, requests from new users and new devices are both allowed by default.
7. The vessel is still a UUID in the footer until the owner finds Server > Settings.

![The end of enabling security](screenshots/admin-ui/security-enabled-restart.png)

Every step works on its own. Nothing connects them, and one ends in a dead end that needs a shell or the power switch.

### Adding an NMEA 2000 gateway

Tested with a Yacht Devices TCP gateway entry pointed at a port that refuses connections.

1. Data > Connections > Add. The form opens under the table.
2. Pick from 14 sources named by protocol and parser library, for example "Yacht Devices RAW TCP (canboatjs)" and "Actisense NGT-1 (canboat)". Some are disabled when a separate program is missing. There are no pictures, product groups or hints about which to choose.
3. Fill in host and port. The placeholders are "localhost" and "4123". About 16 fields show, including "Quirks" with a value like `gps-rollover=4,1851:491603`, "CamelCase Compat" and "Can NAME".
4. Scroll a 2,243 px page to Apply. A blank ID gives the browser alert "Please enter a provider ID", though the page calls it a connection.
5. The ID "N2K gateway" is saved as "N2Kgateway" without notice.
6. The table returns and says **Enabled: Yes**. The connection has been refused, and this page doesn't say so.
7. The failure is on the Dashboard, at the bottom, as `connect ECONNREFUSED`.

![The N2K connection form](screenshots/admin-ui/connections-add-n2k-gateway.png)

![Connections reports "Enabled" for a connection that is failing](screenshots/admin-ui/connections-after-apply.png)

![The failure appears only on the Dashboard](screenshots/admin-ui/connections-n2k-error-dashboard.png)

There is no test button for NMEA connections, although the Signal K type has one. Two lifecycle faults were also observed: a deleted connection's error stays on the Dashboard for the rest of the session, and setting a file playback connection to disabled left its data flowing until the server restarted. Whether hardware connections behave the same way was not tested.

### Installing, configuring and enabling a plugin

1. Apps & Plugins > Store, search. A two-word search fails silently, as described above.
2. Open the detail page and install. Progress and the result are clear, and this is the best-designed part of the flow.
3. A notice says to restart. It has no button, and on a server without security there is no restart button anywhere in the UI. Until the restart, the plugin is absent from Configuration.
4. After the restart, go to Configuration and find the plugin under its display name, which can differ from the store's package name.
5. Fill in the form and save. Installed plugins start as "Unconfigured"; after the test installs, 7 of 18 were in that state.

Anchor Alarm shows how this fails. The panel says "Save configuration to enable this plugin". Saving the defaults breaks validation with "must have required property 'radius'" and "must have required property 'active'". Those messages render at the **top** of the form while the Save button is at the **bottom**, so the user presses Save and nothing seems to happen. The plugin stays Unconfigured.

![After pressing Save: the errors are above the visible area](screenshots/admin-ui/plugin-config-saved.png)

Generated forms also scale badly. Signal K to NMEA 2000 produces a page **24,313 px tall with 241 inputs** ([screenshot](screenshots/admin-ui/plugin-config-long.png)). When a plugin has a webapp, its configuration page doesn't link to it.

### Finding a missing value or a stale sensor

A simulated masthead wind sensor sent data and then went silent for 40 seconds with its TCP connection still open, which is how a failed sensor behind a gateway looks.

![Wind that stopped 40 seconds ago, shown as normal](screenshots/admin-ui/diagnose-stopped-sensor.png)

- Data Browser still showed **12.50 kn as a normal value**. The only clue was a timestamp that no longer changed.
- The Dashboard status stayed **green**, "Connected", and the connection's rate disappeared without comment.
- No badge, banner or notification appeared.

The server can mark values as stale ("Enforce Data Timeouts"), but it is off by default and sits at the bottom of Server Settings. **This is the most serious finding for a marine product: the UI presents dead data as live.**

A value that never arrived is harder still. Nothing lists it as missing. The evidence is spread over Dashboard, Connections, NMEA Discovery, Data Browser, Priorities and Server Logs, none of which link to each other around a specific value or device.

### Resolving two sources for one value

1. Data Browser shows both rows with a small red "⚠ 1/2" link. The "Priority filtered" view still shows both while no ranking exists.
2. Priorities shows one group, "4 sources · 8 shared paths", tagged both Unranked and Unsaved, with Save enabled before the user has done anything.
3. Sources appear as `n2k-sample.115` and `nmea0183-sample-data.GP`, with "wins 0/4" below. There are no product names or live values, so the user can't see which reading is right.
4. Drag to rank. The source also registers keyboard dragging, which was not tested; there are no up and down buttons.
5. Save.

Because sources that overlap anywhere are lumped together, wind, depth and GPS share a single ranking by default. Preferring one device for position and another for wind requires the separate idea of a path override. The fallback delay is in milliseconds. The help panel runs to about 650 px of text with a timeline diagram ([screenshot](screenshots/admin-ui/priorities-help.png)), which is careful work, but suggests the model is too complex to show directly. Sources left out of a ranking are dropped without notice ([#2927](https://github.com/SignalK/signalk-server/issues/2927)).

### Approving a device

1. The device asks for access. A green "1" appears on Security > Access Requests. If Security is collapsed, or the admin is in another app, nothing else announces it.
2. Open the request and choose a permission. The token timeout defaults to NEVER.
3. Approve. The list empties, with no confirmation and no link to the new device.

![Access request](screenshots/admin-ui/security-access-request-detail.png)

This is short for an admin who is already signed in and looking. A pairing flow usually happens with the device in hand, and a push to the admin's phone would suit it better.

### Updating the server

The test install can't be updated from the UI, so this flow is from source: a badge on Server, then Update, a `confirm()`, a redirect to the Store, and a "please restart" message. Users report updates that aren't offered ([#2138](https://github.com/SignalK/signalk-server/issues/2138)) and failures over sudo ([#1889](https://github.com/SignalK/signalk-server/issues/1889)). The page links to the release notes on GitHub. No backup prompt or rollback was found.

Restarting was tested. The Restart button asks with `confirm()` and the server was back in 7.1 seconds on a Mac. Meanwhile the Dashboard showed only "Not connected to the server", the same message as a real outage.

### Opening an app as crew

![What a crew member sees after signing in](screenshots/admin-ui/crew-first-screen.png)

1. Sign in with a read-only account. The first screen is the same throughput Dashboard the administrator gets.
2. The sidebar still offers Metadata, BLE Manager, Store, Path Reference, OpenApi and AsyncApi.
3. Webapps, then a card. The app replaces the page. KIP, for example, opens with no link back ([screenshot](screenshots/admin-ui/app-open-kip.png)).

Admin routes are hidden from crew, not closed. Visiting `/data/connections/-` as a read-only user shows an empty Connections table with a working Add button, and throws an uncaught error because the server's plain-text refusal is parsed as JSON ([screenshot](screenshots/admin-ui/crew-admin-route.png)). The server does refuse the request, so this is a UI fault and not a security hole as far as was seen.

## Cross-cutting problems, ranked

### Critical

**1. Failure looks like success.** Dead wind data displays as live, a refused connection reads "Enabled: Yes", a plugin alarm prints in the green used for "Started", and a failed plugin save shows nothing. Each was observed. On a boat, people act on these.

**2. There is no experience for captain and crew.** Every user lands on a throughput monitor. No boat state, alarms or home screen exist, and opening an app means leaving the UI.

**3. Restart handling is broken.** Restart shows only to logged-in admins, yet enabling security and installing plugins both demand one when no one is logged in. On an unsecured server, saving Server Settings gave **no feedback and no restart banner** ([screenshot](screenshots/admin-ui/settings-saved-no-feedback.png)). The banner is client memory, set only by the Settings and GNSS pages, so a reload forgets it and another admin never sees it. Related: [#545](https://github.com/SignalK/signalk-server/issues/545), [#1615](https://github.com/SignalK/signalk-server/issues/1615), [#2589](https://github.com/SignalK/signalk-server/issues/2589).

### High

**4. The structure follows the server's internals.** Equipment is split over Connections, NMEA Discovery, BLE Manager, Priorities, Preferences and Devices. Alarm limits live in Metadata, vessel identity in Server Settings, and units under Data behind antenna offsets. Two pages are called Settings. Developer tools share the top level with Webapps.

**5. One thing has many names** ([#608](https://github.com/SignalK/signalk-server/issues/608)).

| Concept | Names in use |
| --- | --- |
| Data input | connection, provider, source |
| Equipment list | NMEA Discovery, Source Discovery, `/data/sources` |
| Extension | app, webapp, addon, plugin, package |
| Catalog | Store, Apps & Plugins, App Store |
| Commit a form | Save, Apply, Save Configuration, Save all changes |
| Value | path, with raw identifiers such as `environment.wind.speedApparent` |

**6. Night use isn't supported.** The content area is white and light gray. The styles contain no dark theme, no `prefers-color-scheme` and no red or dim mode. [#1698](https://github.com/SignalK/signalk-server/issues/1698) is open, with [PR #2838](https://github.com/SignalK/signalk-server/pull/2838).

**7. Accessibility failures are on every page.** An axe-core run (WCAG 2 A and AA) over 13 pages found:

| Finding | Evidence |
| --- | --- |
| Unnamed sidebar collapse button and logo link, 10 list structure errors | every page |
| White on green status badges | 2.09:1 at 10.5 px, against a 4.5:1 requirement |
| Green values in Data Browser | 2.81:1, 68 failures |
| Error text | 2.56:1 |
| Path names in Path Reference | 3.81:1, 973 failures |
| Unlabeled fields | 3 selects in Data Browser, inputs in Logs |
| Rows that act as links but take no keyboard focus | 3 of 3 in Connections, 18 of 18 in plugins |

Low contrast is also a sunlight problem, so this affects every user on deck.

**8. The UI is expensive for the server.** `S/appstore/available` is requested on **every page load** whatever the page. It is 1.6 to 1.7 MB of JSON (about 155 KB compressed) and took 0.7 to 0.8 seconds on a Mac. Users report event-loop stalls on a Pi 4 ([#3463](https://github.com/SignalK/signalk-server/issues/3463), [PR #3466](https://github.com/SignalK/signalk-server/pull/3466)) and about 40 MB of registry traffic per load ([#3295](https://github.com/SignalK/signalk-server/issues/3295)).

### Medium

**9. The client is heavy for what it shows.** A cold Dashboard transfers about 410 KB of compressed JavaScript in 32 to 35 files, 39 KB of CSS and 170 to 188 KB of API data. The largest script is a math library at 145 KB, for unit conversion formulas (inferred). The Data Browser kept the main thread busy for about 1.2 seconds in every 10 at 94 messages a second on a Mac. On the demo it holds 11,400 DOM nodes: `VirtualizedDataTable.tsx` renders every row and relies on CSS `content-visibility` to skip painting. It keeps streaming in background tabs ([#3318](https://github.com/SignalK/signalk-server/issues/3318)).

**10. Touch works only by shrinking.** Pages don't overflow sideways at 390 px, which is good. But 130 of 156 targets in Data Browser, 40 of 66 in Settings and 19 of 45 on the Dashboard are under 44 px. Wide tables scroll inside themselves with no hint. Phones show two similar menu icons, and the right one opens a nearly empty menu on an unsecured server. On the tablet the sidebar stays fixed, and once groups are expanded it is taller than the screen.

| Data Browser | Connections | Navigation |
| --- | --- | --- |
| ![Data Browser on a phone](screenshots/admin-ui/phone-data-browser.png) | ![Connections on a phone](screenshots/admin-ui/phone-data-connections.png) | ![Navigation on a phone](screenshots/admin-ui/phone-nav-open.png) |

![Dashboard on a tablet](screenshots/admin-ui/tablet-dashboard.png)

**11. Destructive actions are guarded unevenly.** Deleting a connection is immediate (compare [#1028](https://github.com/SignalK/signalk-server/issues/1028)), restarting asks, and removing a plugin opens a considered dialog.

**12. It doesn't scale to a well-equipped boat.** The demo's Dashboard is 3,689 px tall with 34 status rows.

![The demo Dashboard, full page](screenshots/admin-ui/demo-dashboard-full.png)

### Low

**13. Visual consistency.** Bootstrap 5.3 is layered over CoreUI 1.0.6 from 2017, with two icon sets, 116 distinct hex colors and 369 inline styles. Store and Priorities look like different products from Settings and Connections. Screens use whatever space the table or form needs, with no shared hierarchy.

**14. Maintainability.** About 36,700 lines of TypeScript and 6,100 of CSS, with single components of 2,581 (`SourceDiscovery.tsx`), 2,357 (`BasicProvider.tsx`) and 1,622 (`Meta.tsx`) lines.

## What is worth keeping

The server side of most of these features is sound. These ideas should survive even where the screens don't:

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
| Connection health and errors | must | Today's main gap |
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
| Notifications and alarms | must | Absent today, needed by crew |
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

Issues were read through GitHub and match what the audit saw. All are open unless noted.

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

A local, untracked draft in the signalk-server checkout, `docs/admin-ui-modernization-plan.md`, covers five technical phases: removing webpack, React 18, React Router 6, Bootstrap 5, and replacing tables with list groups. Upstream master already runs React 19, Router 6 and Bootstrap 5.3 on Vite, so the first four are done. The draft doesn't address structure, tasks or crew use.

## What could not be checked

- Real NMEA 2000 hardware: serial and CAN adapters, live device discovery, changing instances, and whether disabling a hardware connection stops its data.
- A server update from the UI, and the Docker variant.
- Restoring a backup, OIDC sign-in, and submitting a self-registration.
- Performance on a Raspberry Pi. Timings are from a Mac and headless Chromium.
- Screen readers, physical touch devices, and reading screens in sunlight or at night. Contrast and target sizes are measured, not user tested.
- Admin pages on a tricked-out server. The demo was viewed anonymously, so the overload evidence covers read-only pages.
- User research. Friction comes from walk-throughs and issue reports, not from watching boat owners.

All screenshots are in [screenshots/admin-ui](screenshots/admin-ui/). Desktop is 1440 by 900, tablet 1180 by 820 (`tablet-` prefix) and phone 390 by 844 (`phone-` prefix). `demo-` marks the public demo server. The duplicate `nmea0183-sample-data` row in some Connections screenshots is an artifact of the test setup.
