# Platform constraints for a new Signal K UI

What can a UI that ships as an ordinary Signal K plugin do on a released server, and what stops it?

- **Examined:** a running server by experiment, its source, and outside documentation. The day of the first look wasn't recorded. The note was written on 2026-12-20, and what it says about subscriptions was tried again by 2026-12-31.
- **Versions:** signalk-server 2.38.2 on Node 24 for the experiments, and a snapshot of upstream `master`, ahead of 2.38.0, for the source
- **Informs:** [the plan for the native apps](../../native/PLAN.md)

A new UI can cover almost everything the stock admin UI does. It cannot replace the stock UI outright, and it does not need to: `/admin/` is the recovery path. The main limits are three fixed permission levels, HTTPS on boat networks, undocumented admin endpoints, and the lack of a standard way for plugins to describe UI contributions.

## Evidence labels

- **[V]** Verified by experiment, against signalk-server 2.38.2 on Node 24 (macOS) with sample NMEA 0183 data, in Chromium where a browser was involved.
- **[S]** Read in source. Paths and lines are relative to a signalk-server upstream master snapshot whose `package.json` says 2.38.0. The snapshot contains features that release 2.38.2 lacks, such as `/skServer/websocketClients`, so it is ahead of that release.
- **[I]** Inferred from source, documentation or general web platform behavior, and not tested.
- **[E]** External source, linked.

`/signalk/...` is the public namespace. `/skServer/...` is the internal namespace of the admin UI. "Documented" means that the server's OpenAPI documents cover it.

## Summary of capabilities

| Question | Answer |
| --- | --- |
| Can a plugin ship a complete alternative UI? | Yes. A same-origin webapp shares the login cookie and can call every admin endpoint. [V] |
| Can it become the page people land on? | Yes, through the `landingPage` setting, which has no API. A plugin can set it by mutating server settings in memory, which is unsupported. [V] |
| Can it remove or replace `/admin/`? | No supported way. [V] |
| Can it use clean URLs? | Yes, if the plugin registers its own fallback route. Static webapps have none. [V] |
| Can it be an installable, offline-capable PWA? | Only in a secure context, which plain HTTP on a LAN is not. [I] |
| Can it host existing embedded webapps and config panels? | Yes for React 19 panels. Panels that use React 16 need a bridge. [V] |
| Can plugins declare contributions to it today? | Yes for packages with a webapp keyword, through `package.json`, and for any running plugin through a custom resource type. [V] |
| Can it model crew, guest and kiosk roles? | Partly. Only readonly, readwrite and admin carry permissions. [V] |

## API map

"Reader" means any signed-in user or device, or anonymous when `allow_readonly` is on. "Writer" means readwrite or admin. With security disabled, almost everything is open to everyone, except per-user data, which is unavailable. A same-origin webapp with the user's cookie can use every row below at the listed permission.

### Server administration

| Capability | Endpoint | Status | Permission | Notes |
| --- | --- | --- | --- | --- |
| Server settings | `GET/PUT /skServer/settings` | Internal | Admin | `src/serverroutes.ts:944,1257-1392`. Neither returns nor accepts `landingPage`; a PUT with it answers "Settings changed" and ignores it. [V] The PUT body is poorly validated ([#2769](https://github.com/SignalK/signalk-server/issues/2769)). |
| Vessel identity and dimensions | `GET/PUT /skServer/vessel` | Internal | Reader / Admin | `src/serverroutes.ts:1397,1541` |
| Connections | `/skServer/providers`, `/skServer/runDiscovery` | Internal | Admin | `src/interfaces/providers.ts:208-262`. Discovery results arrive as the `DISCOVERY_CHANGED` server event. The provider types and their forms are hard-coded in the admin UI, not served as schemas. Providers contributed by plugins are an open topic ([#3091](https://github.com/SignalK/signalk-server/issues/3091)). |
| Remote Signal K connection | `testSignalKConnection`, `requestAccess`, `checkAccessRequest` under `/skServer` | Internal | Admin | `src/serverroutes.ts:2712-2850` |
| Serial ports | `GET /skServer/serialports` | Internal | Admin | |
| Restart | `PUT /skServer/restart` | Internal | Admin | The process exits and relies on a supervisor to start it again. `src/serverroutes.ts:549`. Without a supervisor the server stays down. |
| Backup and restore | `GET /skServer/backup`, `POST /skServer/validateBackup`, `POST /skServer/restore` | Internal | Admin | `src/serverroutes.ts:2476-2684`. Restore progress arrives as a server event. |
| Logs | `GET /skServer/logfiles` and download routes; live log over WebSocket | Internal | Admin | `src/interfaces/logfiles.js`. Live log: subscribe to the `log` event stream; other roles are refused. [V] |
| Debug keys | `GET /skServer/debugKeys`, debug and remember-debug writes | Internal | Reader / Admin | `src/serverroutes.ts:2349-2383` |
| Server status and statistics | WebSocket with `serverevents=all` | Internal | Reader | `SERVERSTATISTICS`, `PROVIDERSTATUS`, `VESSEL_INFO`. [V] |
| WebSocket clients | `GET /skServer/websocketClients` | Internal | Admin | Master only, not in 2.38.2. [V] |
| Send test input | `POST /skServer/inputTest` | Internal | Admin | `src/interfaces/playground.js:104` |

### Plugins, webapps and the app store

| Capability | Endpoint | Status | Permission | Notes |
| --- | --- | --- | --- | --- |
| Plugin list, schema, status | `GET /skServer/plugins` | `/plugins` documented | Admin | Returns id, name, packageName, keywords, version, description, schema, uiSchema, statusMessage, state, data, type, bundled. It omits the package's `signalk` key. [V] `src/interfaces/plugins.ts:429-501` |
| Plugin config and enable | `GET/POST /plugins/<id>/config` | Documented | Admin | Body is `{enabled, configuration, ...}`. A save restarts that plugin. Enabling and configuring are one document, so a client has to preserve fields it does not know. `plugins.ts:1442-1466` |
| Installed webapps | `GET /skServer/webapps` | Internal | Reader | Returns the whole `package.json` of each enabled webapp and embeddable webapp. [V] |
| Installed webapps, short | `GET /signalk/v1/apps/list` | Documented | Public | Name, version, description, location, license and author only. [V] |
| Add-ons | `GET /skServer/addons` | Internal | Public, even with security on | Whole `package.json`. [V] `src/interfaces/webapps.ts:123` |
| Enabled features | `GET /signalk/v2/features` | Documented | Public, even with security on | API list plus plugin id, name, version and enabled state. [V] The right endpoint for feature detection. |
| App store list | `GET /skServer/appstore/available`, plus plugin detail and icon | Internal | Reader | Can stall the event loop for seconds on a Pi 4 ([#3463](https://github.com/SignalK/signalk-server/issues/3463)), and each page load of the stock UI can fetch about 40 MB from unpkg ([#3295](https://github.com/SignalK/signalk-server/issues/3295)). Load it lazily. |
| Install, update, remove | `POST /skServer/appstore/install/:name/:version`, `remove`, `install-with-deps`, `refresh` | Internal | Admin | `src/interfaces/appstore.js`. Progress arrives as `APP_STORE_CHANGED`. Server updates use the same route. New webapps and plugins need a server restart, because mounting happens only at startup. [S] |

### Security

| Capability | Endpoint | Status | Permission | Notes |
| --- | --- | --- | --- | --- |
| Login, logout | `POST /signalk/v1/auth/login`, `PUT /signalk/v1/auth/logout` | Documented | Public | Login limited to 100 attempts per 10 minutes. |
| Login status | `GET /skServer/loginStatus` | Documented | Public | Status, user level, `readOnlyAccess`, OIDC settings. [PR 2973](https://github.com/SignalK/signalk-server/pull/2973) would replace the `oidc*` fields with `authProviders`. |
| Enable, disable security | `POST /skServer/enableSecurity`, `disableSecurity` | Internal | Open until enabled / Admin | `src/serverroutes.ts:1003-1181`. Both need a restart, except enabling on a server that started with security on and no users. From an internet address the first admin needs a setup code, since 2.39.0. |
| Security config and ACLs | `GET/PUT /skServer/security/config` | Internal | Admin | The stock UI has no ACL editor. [S] |
| Users, devices | `/skServer/security/users`, `/skServer/security/devices` | Internal | Admin | `src/serverroutes.ts:702-837` |
| Access requests | `POST /signalk/v1/access/requests`, `GET /signalk/v1/requests/:id` | Documented | Public | Approval: `PUT /skServer/security/access/requests/:id/:status`, admin. [V] |
| OIDC | `/signalk/v1/auth/oidc/login`, `/skServer/security/oidc` | Partly | Public / Admin | Login accepts `?redirect=` with safe same-origin destinations. |

### Data, units and sources

| Capability | Endpoint | Status | Permission | Notes |
| --- | --- | --- | --- | --- |
| Full data model | `GET /signalk/v1/api/*`, stream `/signalk/v1/stream` | Documented | Reader | |
| Set values and actions | `PUT /signalk/v1/api/vessels/self/*` or PUT over WebSocket | Documented | Writer | 405 when no handler is registered. [V] |
| Metadata and zones | `PUT .../meta` on a v1 path | Public | Writer | `src/put.ts:216-420`. Readwrite users can edit metadata. [V] |
| Unit preferences | `/signalk/v1/unitpreferences/*` | Undocumented | Presets public, config Reader, writes vary | `src/interfaces/unitpreferences-api.js:174-720`. Per-user choices live in `applicationData/user/unitpreferences/1.0.0`. |
| Path list | `GET /skServer/availablePaths`, `GET /skServer/paths` | Internal | Reader | |
| Source priorities and aliases | `/skServer/priorities`, `sourceAliases`, `priorityGroups`, `priorityOverrides`, `priorityDefaults`, `multiSourcePaths` and related | Internal | Admin | `src/serverroutes.ts:1698-2300`. Changes also arrive as server events. |
| NMEA 2000 devices | `n2kDeviceStatus`, `n2kDiscoverInstances`, `n2kConfigDevice`, `n2kChannelLabel`, `n2kRemoveSource`, `resetN2kDevices` under `/skServer` | Internal | Admin | `src/interfaces/n2k-discovery.ts` |
| Application data | `/signalk/v1/applicationData/{user,global}/<app>/<version>/<path>` | Documented, not in OpenAPI | User: reader reads, writer writes. Global: Admin writes | Absent when security is off: a POST answers 405. [V] `src/interfaces/applicationData.js:40-125` |

### Operational APIs

All of these are public, documented v2 APIs. Reads need Reader and writes need Writer, subject to ACLs.

| Capability | Endpoint | Notes |
| --- | --- | --- |
| Notifications and alarms | `/signalk/v2/api/notifications` | List, raise, MOB, silence, acknowledge, silence all, acknowledge all. v1 notifications are `notifications.*` paths in the data model. [PR 3439](https://github.com/SignalK/signalk-server/pull/3439) proposes a separate alerts API. |
| Course | `/signalk/v2/api/vessels/self/navigation/course` | Destination, active route, arrival circle. |
| Resources | `/signalk/v2/api/resources/<type>` | Routes, waypoints, notes, regions, charts and custom types. Each type needs a provider plugin. |
| Autopilot | `/signalk/v2/api/vessels/self/autopilots` | Needs a provider plugin. |
| Weather | `/signalk/v2/api/weather` | Observations, forecasts, warnings. Needs a provider. |
| History | `/signalk/v2/api/history` | Values, contexts, paths. Needs a provider. |
| Tracks | `/signalk/v2/api/tracks` | Needs a provider. |
| Radar | `/signalk/v2/api/vessels/self/radars` | Binary spokes over `/signalk/v2/api/streams/...`. Needs a provider. |
| BLE | `/signalk/v2/api/vessels/self/ble`, `/signalk/v2/api/ble/gateways` | Device list, GATT, settings, advertisement stream. |

### Capabilities without a usable API

- **Landing page.** Documented only as a hand edit of `settings.json` (`docs/setup/configuration.md`). [V]
- **Connection forms.** Field definitions per connection type exist only in admin UI code. A new UI has to reimplement and track them. [S]
- **Custom roles or groups.** See "Auth and roles".
- **Saved preferences** for readonly users, anonymous users, and any user when security is off. Those need browser storage. [V]
- **Plugin manifest** for plugins that have no webapp keyword. The server never sends their `package.json` to a client. [V]
- **A supported contract for `/skServer`.** It is stable in practice because the admin UI uses it, but nothing promises that it stays so.

Two behaviors exist only in the admin UI: the React 16 bridge for older panels, and the loading of `remoteEntry.js` scripts into its page (`src/serverroutes.ts:481-520`). A new host has to provide both.

## Delivery

**Mounting.** A package with one of four keywords is mounted at `/<package-name>/`, from its `public/` folder if there is one and from the package root if not (`src/interfaces/webapps.ts:39-113`). The keywords are `signalk-webapp`, `signalk-embeddable-webapp`, `signalk-plugin-configurator` and `signalk-node-server-addon`. A package without a `public/` folder exposes its whole root. [S] The server serves precompressed `.br` and `.gz` sidecar files. [S]

**Short path.** A plugin can call `app.use('/ui', ...)` and serve from any unclaimed top-level path, so the URL does not have to be the package name. [V] The plugin has to bring its own `express`, because the server's copy is not always reachable from the plugin. [V]

**Deep links.** `/<package-name>/a/b` is a 404 for a static webapp. A plugin that registers a wildcard GET route in `start()` gets working client-side routing. [V] The route syntax changes if the server moves to Express 5 ([#3190](https://github.com/SignalK/signalk-server/issues/3190)).

**Landing page.** `/` redirects to `settings.landingPage`, or to a webapp whose `signalk.displayName` equals the first host name label, or to `/admin/` (`src/serverroutes.ts:524-543`). So `http://helm.local` can open a webapp with the display name "helm". [V] A plugin can set `app.config.settings.landingPage` at runtime. It takes effect at once, and the next settings save writes it to disk. [V] This is an undocumented mutation, and [PR 2999](https://github.com/SignalK/signalk-server/pull/2999) changes how settings are saved. A plugin's own `app.get('/')` never wins. [V] A value without a leading slash makes the server exit at startup (`src/config/config.ts:422-428`), so validate it.

**Disable and removal.** Disabling the plugin drops it from the webapp list, but its static files and its routes keep answering until a restart, and `/` still redirects to it. [V] An installed plugin that was never enabled also serves its static files and its `registerWithRouter` routes ([#702](https://github.com/SignalK/signalk-server/issues/702)). [V] If the package is removed while `landingPage` points to it, `/` leads to a 404. [I] The plugin should therefore clear `landingPage` in `stop()` when the stop reason is `disable`, and show a permanent link to `/admin/`. Uninstall also stops the plugin first (`src/interfaces/appstore.js:1686`).

**Coexistence with the stock UI.** Nothing supported hides or replaces `/admin/`. A plugin can add routes under `/admin/` only where no stock file exists. [V] Keep `/admin/` as the fallback when the new UI breaks. `--no-webapps` disables all plugin webapps and leaves the admin UI. [S]

**Headers.** There is no Content-Security-Policy and no X-Frame-Options, so a webapp can frame others and be framed. [V] (`src/index.ts:156-170`; the table in `docs/security.md:173` says SAMEORIGIN, which is not what the server sends.) The server sends HSTS even over plain HTTP, where browsers ignore it. [V] A new UI can set its own CSP through a `<meta>` tag or on routes it serves itself.

**Service worker and PWA.** A worker registers within the webapp's own path. Scope `/` is refused for a static file, and works when a plugin route sends `Service-Worker-Allowed: /`. [V] Stay within the UI's own path: a root worker would also intercept the stock UI. Browsers allow service workers and PWA installation only on HTTPS or localhost, so `http://signalk.local:3000` gets neither. [I] The server supports SSL, but a self-signed certificate brings warnings or a manual trust step on every device. The baseline has to work without a service worker, and a native app avoids the problem.

**Navico displays.** The server advertises one tile over UDP multicast, and it points at `/` (`src/interfaces/mfd_webapp.ts:12-45`). `landingPage` therefore also controls what a Navico display opens.

## Existing extension mechanisms

| Mechanism | Declared by | Loaded as | Contract |
| --- | --- | --- | --- |
| Webapp | `signalk-webapp` | Full page at `/<name>/` | None beyond HTTP and the cookie. `signalk.displayName` and `signalk.appIcon` set the tile. |
| Embedded webapp | `signalk-embeddable-webapp` | Federated module `./AppPanel` | Props `loginStatus` and `adminUI` |
| Plugin config panel | `signalk-plugin-configurator` | `./PluginConfigurationPanel` | Props `configuration` and `save(configuration)` |
| Add-on panel | `signalk-node-server-addon` | `./AddonPanel` | Props `webapps` and `addons` |
| Data Browser renderer | `meta.renderer {module, name, options}` | Named export of a federated module | `packages/server-admin-ui/src/views/DataBrowser/ValueRenderers.tsx:625-642` |
| Config form | Plugin `schema` and `uiSchema` | rjsf 5 with ajv8 and custom templates | JSON Schema. Both can be functions, evaluated by the server. |

`adminUI` offers `hideSideBar`, `getApplicationUserData`, `setApplicationUserData`, `openWebsocket`, `get` and a `Login` component (`packages/server-admin-ui/src/views/Webapps/Embedded.tsx:105-117`).

**Loading.** The admin page adds one `<script>` for every installed panel's `remoteEntry.js`, as a module when the package has `"type": "module"` and as a classic script when it does not (`src/serverroutes.ts:495-510`). The container's global name is the package name with `-`, `@` and `/` replaced by `_`. The host shares React 19.2 through the federation share scope and through `window.__SK_REACT__`, `__SK_REACT_DOM__`, `__SK_REACT_DOM_CLIENT__` and `__SK_REACT_JSX_RUNTIME__`. It also sets `window.serverRoutesPrefix`. Panels that need React 16 go through a bridge that loads a separate React 16 (`packages/server-admin-ui/src/views/Webapps/dynamicutilities.ts:235-346`).

**Hosting test.** A minimal React 19 page outside the admin UI loaded real published panels. [V]

| Package | Format | Result |
| --- | --- | --- |
| @signalk/app-dock 1.9.0 | ES module | Renders |
| signalk-container 1.38.4 | ES module | Renders |
| @signalk/signalk-to-nmea0183 1.19.0 | Classic script | Renders |
| @canboat/visual-analyzer 1.20.3 | Classic script | Renders; its API calls failed because its server part was not running |
| @signalk/calibration 1.3.3 | Classic script, React 16 | Fails without the bridge |
| signalk-shelly2 2.2.0 | Classic script, React 16 | Fails without the bridge |

"Renders" does not include saving: no save callback was exercised. Panels assume Bootstrap 5 and Font Awesome classes, so they look unstyled unless the host loads that CSS.

**Ecosystem size.** npm lists 64 packages with the embeddable webapp or plugin configurator keyword. A text scan of their latest `remoteEntry.js` files finds an explicit React 16 registration in 6 and React 19 in 22. The scan cannot classify the rest, so 6 is a lower bound for packages that need the bridge. Two publish no `remoteEntry.js`. One exposes `./AddonPanel` (@signalk/vesselpositions). Add-on support can be dropped at little cost.

**Hosting existing panels.** Load them lazily, one at a time, when the user opens that plugin. Render them on a separate legacy host page in an iframe that supplies React 19, the React 16 bridge, the globals, and Bootstrap and Font Awesome. The new UI then keeps its own framework, styles and React version. The iframe is same-origin, so it limits style and version conflicts but gives no security isolation.

## Extension discovery

### What reaches the client today

| Source | Content | Reach |
| --- | --- | --- |
| `package.json` of a webapp | Everything, including nested keys under `signalk` and unknown top-level keys | `/skServer/webapps`, Reader, enabled plugins only [V] |
| `package.json` of a configurator-only or plain plugin | Nothing beyond the fixed fields of the plugin list | Admin only [V] |
| PropertyValues (`emitPropertyValue`, `onPropertyValues`) | Any value, between plugins on the server | No client route; the UI plugin has to publish it [V] |
| Custom resource type through `registerResourceProvider` | Any JSON, live, with ACLs | `/signalk/v2/api/resources/<type>`, Reader. Returns 404 when the provider is disabled. [V] |
| Plugin routes | Anything | `/plugins/<id>/...`. Use `router.access('readonly')` to open them to non-admins. Routes outside `/plugins`, `/skServer` and `/signalk` have no protection at all. [V] |

The plugin API's `app.webapps` was undefined in a plugin, so a plugin cannot get the webapp list in process. [V] It has to call the HTTP endpoint or read the installed modules itself.

### Candidate mechanisms

**A. Static manifest in `package.json`.** A versioned `signalk.ui` object lists contributions: pages, tiles, settings sections, actions, required data paths. It works today for packages with a webapp keyword. It needs no code at runtime, can be shown before install, and can be validated in the app store. It cannot express anything that depends on configuration or state.

**B. Live registry through a resource type.** The UI plugin owns a custom resource type, for example `uiContributions`. Other plugins emit contributions through PropertyValues, and the UI plugin collects them. Contributions can change at runtime and follow ACLs. Plugins take no hard dependency on the new UI, because PropertyValues does nothing when no one listens. This works today with no upstream change. The cost is that contributions exist only while the plugin runs.

**C. Plotter Extensions alignment.** [PR 2773](https://github.com/SignalK/signalk-server/pull/2773) proposes an API with the same shape: a `plotterExtensions` resource type, iframes, JSON-RPC 2.0 over `postMessage`, and capability negotiation with required and optional capabilities. It has a library, `signalk-plotterext-bus`, and support from a Freeboard-SK maintainer. Aligning with it gives one extension model across the boat's apps. It is still a draft and covers chart plotters only, so general pages, settings and tiles would be additions.

**D. Federated modules or ES module remotes as the main contract.** This is what the stock UI does. Integration is tight and lightweight. It also ties every extension to the host's framework version, gives extensions the user's full session, and does not transfer to a native app. The React 16 bridge shows what a framework upgrade costs ([#2451](https://github.com/SignalK/signalk-server/issues/2451)).

### Isolation options

| Option | Isolation | Works in a native app | Framework coupling |
| --- | --- | --- | --- |
| Declarative schema | Complete: no extension code in the client | Yes, as native components | None |
| Iframe, `sandbox="allow-scripts"`, message bus | Strong: opaque origin, no cookie, API answers 401 [V] | Yes, in a web view | None |
| Iframe without sandbox, or with `allow-same-origin` added | Style and script only: full session, and the sandbox can be escaped [V] | Yes, in a web view | None |
| Web components | None: same page, same session | Web view only | Low |
| Module federation or ES module remote | None | Web view only | High |

In a fully sandboxed iframe all data has to come through the host's message bus. That is useful, because the host can then limit each extension to the paths and actions it declared.

Sandboxing protects the user's session, not the server. Server plugins run in process with full Node access, so a user who installs a plugin already trusts it. [S] The gain is containment of mistakes, limits on what a crew member's screen can do, and compatibility with native apps.

### Native app and store rules

Apple's [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/) set the limits: [E]

- 2.5.2: apps "should be self-contained in their bundles" and may not "download, install, or execute code which introduces or changes features or functionality of the app".
- 4.7 allows "HTML5 and JavaScript mini apps" and plug-ins that are not in the binary, with the developer responsible for them.
- 4.7.2: the app "may not extend or expose native platform APIs or technologies to the software without prior permission from Apple".
- 4.7.3 to 4.7.5 require consent before sharing data with such software, an index of it with universal links, and age rating controls.
- 4.2 asks for more than "a repackaged website".

[Google Play](https://support.google.com/googleplay/android-developer/answer/9888379) bars downloaded dex, JAR and `.so` files, and excepts interpreted code such as JavaScript in a web view. [E]

Applied here: [I]

- Declarative contributions are data, and fit on both platforms. They are the only kind that looks and behaves natively.
- Custom extension UI in a web view is defensible under 4.7 and as content from the user's own server. A bridge that exposes native features such as Bluetooth or push to extensions would fall under 4.7.2.
- Loading extension JavaScript into a React Native runtime is the pattern that 2.5.2 targets. It rules out D for native.
- The native shell should render core screens natively. Wrapping the web UI alone risks rejection under 4.2.

App review outcomes are not predictable from the text alone, and no precedent was checked.

### Recommended mechanism

Use one versioned contribution format, published two ways (A for static, B for dynamic), with three rendering tiers:

1. **Declarative.** Tiles, settings forms, actions, alarm handling and simple pages, described as data that refers to Signal K paths. The host renders them on web and native. This is the default, and it reuses the JSON Schema that plugins already have.
2. **Sandboxed iframe plus message bus.** For UI that needs its own code. Align the bus with Plotter Extensions: JSON-RPC 2.0, capability negotiation, required and optional capabilities. Native apps show it in a web view.
3. **Legacy host.** Existing webapps, embedded webapps and config panels, unchanged, web only, trusted.

Every contribution names its format version and the capabilities it needs, so an older host can skip what it does not support. Existing plugins appear in the new UI through tier 3 and their JSON Schema, with no work by their authors.

## Auth and roles

**Sessions.** Login sets an HttpOnly, SameSite=Strict cookie and also returns the token. [V] Web clients should rely on the cookie. HTTP requests accept the cookie or an `Authorization: Bearer` header; a `?token=` query works only on WebSockets. [V] Web pages on other origins and native web views can use a bearer token, because CORS allows any origin by default, but cookies do not cross origins unless `allowedCorsOrigins` lists the origin. [V] Tokens renew on a sliding schedule (`src/tokensecurity.ts:1802-1820`).

**Device access.** A native app or kiosk can `POST /signalk/v1/access/requests`, wait for an admin to approve with a permission level and expiry, and poll for its token. [V] This suits a native app well: no password on the device, and an admin can revoke it. The poll response that contains the token needs no authentication, so the request id has to be treated as a secret. [V]

**Permission levels.** The server has three: readonly, readwrite and admin. In practice: [V]

- readonly reads data but cannot save its own `applicationData`, so it cannot keep server-side preferences.
- readwrite can operate the boat (course, notifications, PUT actions), and can also edit path metadata.
- admin does everything, including all `/skServer` writes.

A user can be created with any string as its type. A user of type `crew` gets `userLevel: "crew"` from `loginStatus` and behaves as readonly. [V] The server does not validate this (`src/tokensecurity.ts:1177-1245`), so it may be tightened. Do not build on it.

ACLs give finer control per path, for named users or "any", with read, write and put rights. They apply to REST, WebSocket deltas and v2 writes. [V] They have no groups, and the stock UI cannot edit them.

| Persona | How to model it today | Gap |
| --- | --- | --- |
| Owner or installer | admin | None |
| Captain or crew | readwrite, with the UI hiding configuration | Can still edit metadata through the API |
| Guest | readonly user, or `allow_readonly` for anonymous access | No saved preferences |
| Kiosk or helm display | Device token with readwrite or readonly, plus UI configuration held by the UI plugin | Device-specific storage ([PR 2524](https://github.com/SignalK/signalk-server/pull/2524)) |

Hiding a page is presentation, not security. Real enforcement below readwrite needs ACLs or an upstream change. The UI plugin can store role and layout assignments in its own data and serve them from its own routes, which also works with security off.

**OIDC.** Supported by the server, and transparent to the UI: send the user to the login route and return to `?redirect=`. Build the login page from `loginStatus` so that a provider list can replace the single OIDC option.

## Real-time data

**Connecting.** `/signalk/v1/stream` takes `subscribe`, `sendMeta`, `sendCachedValues`, `serverevents`, `sourcePolicy` (`preferred` or `all`) and `displayUnitsOverride` in the query. The default subscription is every value of the own vessel. Connect with `subscribe=none` and subscribe to what is on screen. The server limits connections per IP address, to 30 by default (`src/interfaces/ws.ts:356`), so multiple iframes should share the host's connection.

**Subscriptions.** Each takes a path, an optional minimum interval and a policy. `minPeriod: 2000` cut 39 updates in 8 seconds to 5. [V] It applies to each path on its own, so a subscription to `*` keeps every path, and it drops the last readings of a burst: 1, 2 and 3 sent 100 ms apart arrived as 1 alone. [V] `policy: 'fixed'` with a `period` sends each source's newest reading of the period at its end and nothing for a path with no new reading, but it drops a reading that is followed within the period by metadata for the same path from the same source. [V] The same row sent twice doubles what comes. [V] A subscribe message with `announceNewPaths: true` also gets every cached value once and the first thing sent for each path reported later, which is its metadata alone when that comes before the first reading. [V] Only `instant` and `fixed` work; `ideal` gets an error as a bare string, not JSON. [V] On 2.38.2 any unsubscribe other than "unsubscribe all" closes the connection. [V] Master supports unsubscribing by subscription id. [S]

**Metadata and units.** `sendMeta=all` sends metadata before values, with the user's unit choice resolved into `displayUnits`: target unit, symbol, formula and display format. [V] Clients do not need their own unit tables.

**Backpressure.** When a client's buffer passes 512 KiB the server starts merging updates and marks messages with `$backpressure`. A client that stays above 2 MiB for 30 seconds is disconnected (`src/BackpressureManager.ts:11-13`). Show the indicator as "connection slow".

**Staleness.** Off by default. When on, an expired value becomes `null` with `state.timedOut` and `state.lastValue` (`docs/setup/staleness.md`). Until every server has it, the client has to judge age from timestamps. A frozen depth that looks live is a safety problem. [PR 2957](https://github.com/SignalK/signalk-server/pull/2957) would turn it on for new installations.

**Writes.** A PUT over WebSocket answers with `requestId` and state `PENDING` or `COMPLETED` plus a status code. [V] Handlers time out with 504 after 60 seconds, and request records are kept for an hour. [S] The UI needs pending, succeeded and failed states for every control, and should confirm a change from the data stream and not from the response alone.

**Admin events.** With `serverevents=all`, readers receive server statistics, provider status and login status. Admins also receive plugin changes, logs, priorities, sources and discovery. [V] Use these instead of polling.

### Shared client layer

One client layer, owned by the host and offered to extensions through the message bus, has to:

- hold one connection, merge subscriptions by path, and use the fastest interval any consumer needs
- reconnect with backoff, resubscribe, and detect a server restart from `serverStartId` in the hello message
- cache the latest value, metadata and source for each path, and expose age and staleness
- track PUT requests through to completion
- hide version differences: unsubscribe behavior, v1 and v2 notifications, a later alerts API
- batch updates to the display's frame rate and pause in background tabs

### Client libraries

| Package | State | Fit |
| --- | --- | --- |
| [@signalk/client](https://www.npmjs.com/package/@signalk/client) 2.4.0 | Plain JavaScript, no types, last release July 2025. Handles login, reconnect and streams. No v2 API or server event support found. | Useful as a reference. Not a base. |
| [@signalk/server-api](https://www.npmjs.com/package/@signalk/server-api) 2.38.0 | Types and TypeBox schemas, maintained with the server | Good source of types. Server-side dependencies, so import types only. |
| @signalk/path-metadata 1.2.0 | Path descriptions and units | Good |
| signalk-client-angular 2.1.0 | Maintained, Angular only | No |

No React Native library was found. Write a small TypeScript client with no DOM dependency. `WebSocket` and `fetch` exist in browsers and in React Native, so one package can serve both. [I]

## Constraints

**Hardware.** The server runs on 64-bit Raspberry Pi 3, 4 and 5, and the docs recommend a Pi 4B or 5. armv7 is not supported. [S] The Victron Cerbo GX MK1 and MK2 have a 32-bit dual-core processor and 1 GB of memory, and the [MK3](https://panbo.com/victron-unveils-faster-cerbo-gx-mk3-and-emergency-reverse-charging-for-orion-xs/) has a 64-bit quad-core processor and 1 GB. [E] Users report [MK3 reboots](https://community.victronenergy.com/t/cerbo-gx-mk3-system-reboots-when-opening-or-updating-signal-k-apps-while-node-red-is-running/63345) when they open or update apps. [E] Keep server-side work in the UI plugin minimal: no server rendering, no polling, no scanning on request. The browser may run on the same Pi as the server.

**Node.** 22.12 or later is required, 24 is recommended, and 22, 24 and 26 are tested (`src/version.ts:5-7`).

**Display browsers.** Recent Navico displays (B&G Zeus 3 and 3S, Simrad NSS evo3S) report Chromium 69 according to [signalk-navico-embedder](https://github.com/joabakk/signalk-navico-embedder). [E] That engine lacks `??`, `?.`, flexbox `gap`, container queries and ES module import maps. A modern build does not load there. Either ship a separate reduced build for these displays or exclude them from the first release. The displays also need plain HTTP, which the server can offer next to HTTPS through `httpAlongsideSsl` (`docs/security.md:164`).

**Offline.** Server documentation requires webapps to work without internet (`docs/develop/README.md:43`). Bundle every font, icon and script. Map tiles, the app store and release notes need visible offline states.

**Bundle size.** The stock UI's first bundle is 492 KB (128 KB with Brotli) plus 351 KB of CSS (39 KB with Brotli), measured from its published files. [V] Unpacked npm packages range from 5.4 MB for the stock UI to 8.8 MB for KIP and 32.6 MB for Freeboard-SK. [E] The server enforces no limit on webapp packages. Ship `.br` and `.gz` files. Browsers accept Brotli only on secure origins, so gzip size is the number that counts on most boats.

## Upstream direction

| Item | Effect |
| --- | --- |
| [PR 2773](https://github.com/SignalK/signalk-server/pull/2773) Plotter Extensions API | Helps. Closest match to the recommended mechanism. Align with it and contribute. |
| [PR 3140](https://github.com/SignalK/signalk-server/pull/3140) multiple webapps per plugin | Helps plugins ship sandboxed pages without extra packages. |
| [PR 3459](https://github.com/SignalK/signalk-server/pull/3459) undeclared plugin routes are admin-only | Helps. Extensions have to declare `access()`. |
| [PR 2524](https://github.com/SignalK/signalk-server/pull/2524) and [RFC 2508](https://github.com/SignalK/signalk-server/issues/2508) device manager | Helps. Device-scoped storage and tokens suit helm displays and native apps. |
| [PR 3439](https://github.com/SignalK/signalk-server/pull/3439) and [plan 2993](https://github.com/SignalK/signalk-server/issues/2993) alerts API | Mixed. Better model, but changes where alarms come from. Put alarms behind an adapter. |
| [PR 2973](https://github.com/SignalK/signalk-server/pull/2973) passport authentication | Mixed. More login options, and a changed `loginStatus`. |
| [PR 2999](https://github.com/SignalK/signalk-server/pull/2999) settings API | Mixed. Could break the landing page workaround, and is the natural place for a supported one. |
| [PR 3462](https://github.com/SignalK/signalk-server/pull/3462) sandbox API responses | Neutral for webapps and `/plugins`. Breaks HTML served under `/signalk` or `/skServer`. |
| [PR 2957](https://github.com/SignalK/signalk-server/pull/2957) staleness on by default | Helps. |
| [#3334](https://github.com/SignalK/signalk-server/issues/3334) app store rewrite plan | Low risk. The plan keeps the HTTP contract. |
| [#2451](https://github.com/SignalK/signalk-server/issues/2451) remove the React 16 bridge | Neutral. The new host needs its own copy for as long as it supports those panels. |
| [PR 2838](https://github.com/SignalK/signalk-server/pull/2838) dark mode, [PR 3304](https://github.com/SignalK/signalk-server/pull/3304) guided setup | Overlap with a new UI. Share the setup flow's server endpoints if any appear. |

No proposal to remove React or module federation from the admin UI was found.

## Upstream changes to ask for

Ordered by value:

1. A supported `landingPage` setting in `PUT /skServer/settings` or a plugin API, with a fallback to `/admin/` when the target is missing.
2. The `signalk` key of `package.json`, or a manifest field, in `/skServer/plugins` and in an endpoint that crew can read.
3. `applicationData/user` writes for readonly users, and some per-device storage when security is off.
4. Named roles or capability grants, at least "operate the boat" separate from "edit metadata".
5. Routes and webapps that stop answering when their plugin is disabled ([#702](https://github.com/SignalK/signalk-server/issues/702)).
6. Documentation and stability promises for the `/skServer` endpoints that a second admin client needs.
7. Connection type definitions served as schemas.

None of these blocks a first release. Items 1, 3 and 4 limit how finished the crew experience can be.

## Not verified

- Service worker and PWA behavior over a LAN address, with or without a self-signed certificate.
- Any behavior on a Raspberry Pi, a Cerbo GX or a real marine display.
- The Node and Signal K versions that ship on current Venus OS.
- Saving through a hosted configurator panel, and React 16 panels through a copied bridge.
- React Native compatibility of any library.
- OIDC against a real identity provider.
- v2 APIs with real providers for autopilot, radar, weather, history and BLE. Only reachability and permissions were checked.
