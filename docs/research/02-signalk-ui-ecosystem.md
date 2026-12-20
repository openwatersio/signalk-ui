# Signal K UI ecosystem: extensible UIs, extension mechanisms and app census

Snapshot date for all statistics: 2026-12-20, unless a figure carries its own date. Sources are the demo server (signalk-server 2.38.0, anonymous read-only), the app store listing (760 packages), published npm tarballs, and GitHub. Statements marked **Inference** are judgments; everything else was read in source, returned by an API, or seen on screen. Screenshots are in [screenshots/signalk-apps/](screenshots/signalk-apps/).

## Summary

- A working cross-plugin UI extension contract already exists: the **Plotter Extensions API** (`plotterExtensions`), defined in Freeboard-SK and marked draft. A plugin publishes a JSON manifest as a Signal K resource, and the host loads its widgets, panels, buttons and background runtimes in iframes that speak JSON-RPC over `postMessage`. At least 33 packages provide one, and two chartplotters host them.
- Skip is designing a second contract: plugin-provided dashboard widgets as **custom elements** with a typed host API and published CSS tokens ([skip#744](https://github.com/halos-org/skip/issues/744)). Its maintainer approved the first two steps on 2026-12-07. It is not shipped.
- The server's own mechanism, module federation into the stock admin UI, has 21 embeddable webapps and 44 configurators. It ties every plugin to the host's React major version.
- None of these shares navigation, theme, units, sign-in and night mode across a whole boat. Of 24 published webapps on the demo, 7 mention `environment.mode` and 9 mention the server's unit preferences.
- App switchers (five in the store), seven browser chartplotters and about 20 instrument displays show people assembling a shell by hand.
- **Inference:** the open position is the shell and shared services (launch, navigation, theme, night, units, alerts, identity, per-device layout), not another dashboard or chartplotter. Hosting existing extensions gives it content on the first day.

## 1. Deep dives

### At a glance

Downloads are for the npm week 2026-12-13 to 2026-12-19. KIP, Freeboard-SK, App Dock and Instrumentpanel are `optionalDependencies` of signalk-server (which had 8,048 downloads that week), so their downloads mostly track server installs and **do not measure use**.

| Project | Kind | Stack | License | Stars | Downloads/week | Latest release | Main committers, last 12 months |
| --- | --- | --- | --- | --- | --- | --- | --- |
| [KIP](https://github.com/SK-Addons/Kip) | Dashboard, bundled | Angular 22 on main, Material, Gridstack | MIT text plus a clause (see below) | 131 | 6,959 | 4.8.5, 2026-07-07 | godind (215) |
| [Skip](https://github.com/halos-org/skip) | Dashboard | Angular 21, Material, Gridstack | MIT text plus the same clause | 19 | 190 | 1.6.0 on the demo, 1.6.1 in the repo | mairas (1,285), godind (158), dillan (132) |
| [Freeboard-SK](https://github.com/SignalK/freeboard-sk) | Chartplotter, bundled | Angular 21, Material, OpenLayers | Apache-2.0 | 71 | 7,038 | 3.6.0, 2026-12-19 | joelkoz (521), dirkwa (264), panaaj (57) |
| [App Dock](https://github.com/SignalK/app-dock) | App switcher, bundled | TypeScript dock, React configurator | Apache-2.0 | 2 | 4,160 | 1.9.0, 2026-11-19 | dirkwa (151), tkurki (11) |
| [Instrumentpanel](https://github.com/SignalK/instrumentpanel) | Dashboard, bundled | React 16, react-grid-layout | Apache-2.0 | 47 | 4,364 | 0.26.0, 2024-09-18 | tkurki (2) |
| [Binnacle](https://github.com/NearlCrews/signalk-binnacle) | Chartplotter | Svelte 5, MapLibre | Apache-2.0 | 9 | 418 | 0.24.1, 2026-10-19 | NearlCrews (1,249) |
| [Alert Center](https://github.com/arodus/signalk-alert-center) | Alerts | Static JS webapp, React configurator | MIT | 0 | 320 | 0.11.2, 2026-11-30 | arodus (163) |
| [espOS HMI Designer](https://github.com/signalk-espOS/signalk-espos-hmi-designer) | Panel designer | React 19, LVGL in WebAssembly | Apache-2.0 | 2 | 481 | 0.15.0 | dirkwa (237) |
| [signalk-node-red](https://github.com/SignalK/signalk-node-red) | Flow engine | Node-RED embedded | Apache-2.0 | 12 | 532 | 4.4.0, 2026-05-20 | sbender9 (11) |

Commit counts come from the GitHub commits API (author login, since 2025-12-20) and measure activity, not importance.

### KIP

![KIP demo dashboard on a tablet](screenshots/signalk-apps/kip-demo-dashboard-tablet.png)

**What and for whom.** An instrument panel and MFD for captain and crew, on tablets, helm screens, mast displays and phones. The README calls it the most popular Signal K MFD; that is the project's claim.

**Information architecture.** Full-screen dashboards. Swipe up and down changes dashboard, swipe left opens actions, swipe right opens notifications. Settings has tabs for Connectivity, Display, Notifications & Audio, Units and Configurations. Chartplotter mode keeps Freeboard-SK beside the dashboards.

**Customization.** Unlock, add a widget from a categorized list, drag on a grid, then set paths and display options. Configurations are stored by name, and one KIP can change the dashboard shown on another through `self.kip.remote.*` paths ([source](https://github.com/SK-Addons/Kip/blob/2a9f586/src/app/core/services/remote-dashboards.service.ts)).

**Extension model.** There is no runtime widget API. A widget is an Angular component compiled into KIP, scaffolded with `create-host2-widget` and registered in `WidgetService` ([schematic](https://github.com/SK-Addons/Kip/blob/2a9f586/docs/widget-schematic.md)). The only open door is the embed widget: a URL in an iframe, with `widgetUrl` and `allowInput`. KIP injects a gesture script into same-origin frames and listens for `{gesture, eventData: {instanceId}}` and `{type: "keydown", keyEventData}` messages, so swipes still change dashboards ([source](https://github.com/SK-Addons/Kip/blob/2a9f586/src/app/widgets/widget-iframe/widget-iframe.component.ts)). It passes no data, theme, units or configuration to the page. The README says KIP is deliberately not "a universal external web-app embedding or mash-up framework".

**Storage, auth, units.** Configuration goes in `applicationData` when signed in, otherwise in `localStorage`. KIP manages its own token (`authorization_token` in `localStorage`) and does not use an existing server session. [Kip#1000](https://github.com/SK-Addons/Kip/issues/1000) is open on this, and Skip's author calls it a blocker under single sign-on there. Units are set inside KIP. Night mode can follow `environment.mode`.

**License.** The [license file](https://github.com/SK-Addons/Kip/blob/2a9f586/LICENSE) is MIT plus a sentence that bars use of the repository to train machine-learning models without permission. GitHub reports it as "Other". Skip's license carries the same sentence. Get a legal reading before copying code from either, or before using AI tools on it.

**Maintenance.** The repository was pushed to on the snapshot date, and main is at 5.0.0-alpha.1. A [server pull request](https://github.com/SignalK/signalk-server/pull/2931) from August 2026 describes KIP as "no longer actively maintained"; the commit history contradicts that.

**Strengths:** large legible values, a wide widget set (electrical, racing, AIS, autopilot), wide distribution. **Weaknesses:** closed widget set, separate sign-in and units, hidden gestures. The first screen a new visitor sees is a gesture table and sign-in instructions, partly covered by an audio warning ([tablet](screenshots/signalk-apps/mxtommy_kip-tablet.png), [phone](screenshots/signalk-apps/mxtommy_kip-phone.png)).

### Skip

![Skip switches page on a tablet](screenshots/signalk-apps/skip-switches-tablet.png)

**Relation to KIP.** Skip is a hard fork of KIP, branched at 4.8.0 and first released in July 2026 by Matti Airas of Hat Labs for the HaLOS project. His [announcement](https://www.answeroverflow.com/m/1529580940425433241) says the changes he wanted were "not feasible" inside the KIP organization and that KIP is no longer upstream. He names account-bound layouts as one of the deal-breakers. Both can be installed together because Skip uses its own storage namespace.

**What differs.** It uses the server session, takes units only from the server's unit preferences, stores no history itself, has profiles separate from accounts (each device remembers its own), and replaces hidden side menus with an auto-hiding toolbar. It requires server 2.26.0 or later.

**Extension model today.** Widgets are compiled in, as in KIP. Skip also exposes single widgets at `/@halos-org/skip/?embed=1#/widget/<type>` with configuration at `#/widget-config/<type>`. A companion plugin, [skip-freeboard-panel](https://github.com/halos-org/skip-freeboard-panel), publishes these to Freeboard-SK as plotter extensions. The embedded widget route rendered on the demo without signing in ([screenshot](screenshots/signalk-apps/skip-embedded-wind-widget.png)).

**Extension model proposed.** [skip#744](https://github.com/halos-org/skip/issues/744), by gregw, has a plugin declare widgets in `package.json`:

```jsonc
"signalk": { "skip": { "apiVersion": 1, "widgets": [{
  "type": "line-view", "name": "Racer Line View", "category": "Racing",
  "module": "skip/widgets.js", "element": "racer-line-view",
  "sizes": { "minW": 2, "minH": 2, "defaultW": 4, "defaultH": 4 },
  "paths": { }, "options": { /* JSON Schema */ }, "colorOption": true
}] } }
```

The host sets `config`, `theme` and `api` on the element and calls `onData(key, sample)` and `onTheme(theme)`. `api` offers `put`, `formatUnit`, `unitSymbol`, `playTone`, `onResize` and `locked`. Saved widgets are typed `ext:<package>/<type>` and show a "not available" placeholder when the plugin is missing. Custom elements were chosen so that plugins are not tied to Skip's Angular version. The stated trade-off is no crash isolation. Mairas replied on 2026-12-07: "I'm in favour of this and would like to see it go forward."

**Theme tokens.** [theme-tokens.md](https://github.com/halos-org/skip/blob/df5a4f3/docs/theme-tokens.md) documents `--skip-*` properties with stable and provisional tiers, paired ink colors, zone colors, port and starboard, and values for dark, light and red night. It is the most complete written theming contract found in this ecosystem.

**Strengths:** the closest fit to server services, documented tokens, good power and switch pages. **Weaknesses:** young; development is concentrated in one person; the store of widgets is closed until #744 ships; an audio-permission warning covers the top of every page until dismissed.

### SKipper (native, unrelated to Skip)

![SKipper, project screenshot](screenshots/signalk-apps/skipper-native-app.png)

[SKipper](https://www.skipperapp.net/) is a separate product: a native dashboard built with .NET 9 and Avalonia UI, for iOS, Android, Windows, macOS, Linux and Raspberry Pi, including running without a desktop through DRM or framebuffer ([docs](https://docs.skipperapp.net/)). Users compose a home screen and pages from layouts and controls, send PUT requests, and drive custom SVG drawings with Signal K data. Its documentation says a browser version delivered as a Signal K plugin is planned. No source repository was found; the public GitHub organization holds only a [support tracker](https://github.com/SKipperDevelopers/support). No third-party control API was found in its documentation index, which was searched but not read in full.

**Inference:** it proves demand for native apps, kiosk display and brightness control, and its requests (Android home-screen widgets, page carousel, reconnect after split screen) are a useful list for a native phase.

### Freeboard-SK

![Freeboard-SK on a tablet with extension widgets](screenshots/signalk-apps/signalk_freeboard-sk-tablet.png)

**What and for whom.** The official web chartplotter, for navigation by captain and crew. In the screenshot, the tide, tank, battery, polar, wind-history, depth and sail-plan tiles all come from other plugins.

**Information architecture.** A full-screen chart with a left and a right column of icon buttons, a route bar, drawers for resources and settings, and widget areas at corners and edges. Widget layouts can differ per device ([#1346](https://github.com/SignalK/freeboard-sk/issues/1346)).

**Storage and auth.** Settings are stored in `applicationData`, with an admin-written `global` document as the default. It uses the server's login status and cookie.

**Plotter Extensions API.** Proposed on 2026-06-01 ([#389](https://github.com/SignalK/freeboard-sk/issues/389)) and merged on 2026-06-26 for release 3.0.0. The [specification](https://github.com/SignalK/freeboard-sk/blob/2698ca2/docs/api/plotter-extensions-api.md) says status draft, API version 1.

- *Discovery.* The plugin registers a resource provider of type `plotterExtensions`. Hosts read `/signalk/v2/api/resources/plotterExtensions`. The store keyword is `signalk-category-plotter-extensions` (server 2.36.0 and later).
- *Manifest.* `name`, `description`, `version`, `apiVersion: "1"`, `requires[]`, `optional[]`, plus `widgets[]`, `panels[]`, `buttons[]`, `actions[]`, `background[]` and `overlays[]`. Hosts ignore unknown sections and hide an extension whose `requires` they cannot meet.
- *Widgets.* `{id, title, type: "iframe", url, size, configPanel?, lifecycle?}`, sized `1x1`, `2x1`, `1x2` or `2x2`. The user always decides placement. Each placement gets a stable instance id.
- *Transport.* `{"bus": "plotterExt/1", "msg": {"jsonrpc": "2.0", ...}}` over `postMessage`. The frame repeats `bus.ready` until the host answers `bus.handshake` with host name, capabilities and context. The [wire format, not the library](https://github.com/joelkoz/signalk-plotterext-bus), is the contract.
- *General host methods.* `events.*`, `state.get/set` (scope `instance` or `extension`, storage `user` or `device`), `signalk.subscribe/put`, `units.get`, `nightMode.get/set`, `display.get`, `ui.openPanel`, `ui.openWindow`, `ui.reload`, `resources.*`.
- *Chart-only host methods.* `map.*`, `route.*`, `chart.*`, `overlay.*`.
- *Reverse embedding.* Another same-origin app can embed the plotter and call the same API.
- *Trust.* The iframe sandbox is `allow-scripts allow-same-origin allow-forms`. The document calls this fault containment, not a security boundary, because the user already installed server code. Assets must come from a route that is not admin-only.

**Strengths:** capability negotiation, framework neutrality, instance state, night mode and units in the contract, a real community. **Weaknesses:** a vocabulary that leans toward charts, four fixed widget sizes, one iframe per tile, no shared look, and a specification that lives in one app's repository. A crowded chart also shows what happens without layout rules: tiles, route bar and buttons compete for the same edge, and on [a phone](screenshots/signalk-apps/signalk_freeboard-sk-phone.png) two columns of buttons flank a narrow strip of chart.

### Winga and Binnacle: the two other hosts to learn from

[Winga Chart Plotter](https://github.com/daniel-freiermuth/winga-chart-plotter) fetches the same `plotterExtensions` collection and carries the same bus in its 0.22.0 bundle, so the contract has a second host. How much of the API it supports was not tested.

![Binnacle, project screenshot](screenshots/signalk-apps/binnacle-chart-project-screenshot.png)

Binnacle is a WebGL chartplotter with one status bar, named profiles in `applicationData`, a one-tap night mode, offline areas, and radar, tides, anchor watch and MOB. Its README warns that it has not been field-tested at scale. It is not on the demo, so its screenshot is the project's own.

Binnacle **hosted plotter extensions and then removed them** in 0.9.0 (2026-06-22). The [changelog](https://github.com/NearlCrews/signalk-binnacle/blob/main/CHANGELOG.md) says the injected UI "did not match the app's design and duplicated built-in features". This is the clearest evidence found that an extension contract without shared design rules can lose a host. Binnacle keeps plugin *data*: notes, routes, charts and symbols.

### App Dock

![App Dock on first open](screenshots/signalk-apps/signalk_app-dock-tablet.png)

The official switcher, and the landing page of the demo. A double-tap opens a macOS-style dock over full-page apps held in iframes. An admin picks apps, order, autostart and position in a plugin configurator, and the list is the same for every visitor. Frames are destroyed on switching by default or kept alive by option.

It has no manifest for apps beyond `displayName` and `appIcon`. It listens inside same-origin frames for double-taps. Apps on another origin must post `{type: "signalk-app-dock:pointerdown", x, y, t}` to the top window. Its night button writes `environment.mode`, and apps decide whether to follow. [app-dock#51](https://github.com/SignalK/app-dock/issues/51) records the result: the button appeared to do nothing in Freeboard-SK, because Freeboard's default was to follow the browser. Apps have also had to adapt to it: KIP hides its full-screen button inside the dock ([Kip#1062](https://github.com/SK-Addons/Kip/issues/1062)).

**Strengths:** it works with any webapp and is installable. **Weaknesses:** the dock is invisible until double-tapped, there is no shared status bar or alert area, and each app keeps its own chrome.

### HaLOS and Hat Labs

![HaLOS dashboard, project screenshot](screenshots/signalk-apps/halos-homarr-project-screenshot.jpg)

[HaLOS](https://github.com/halos-org/halos) is a container-based Raspberry Pi distribution, marked work in progress. Its UI is assembled from existing parts: Homarr as the start page (tiles found through `homarr.*` container labels), Cockpit for system administration, Authelia for single sign-on and Traefik as the proxy ([SSO design](https://github.com/halos-org/docs/blob/main/docs/architecture/sso.md)). Signal K is one tile. Hat Labs also publishes [signalk-alert-console](https://github.com/hatlabs/signalk-alert-console), a Lit reference UI for a core alerts API that the server does not have yet: the pull requests it cites were closed on 2026-12-07 in favor of [#3439](https://github.com/SignalK/signalk-server/pull/3439), which is open.

**Inference:** HaLOS solves the layer above this project (operating system, containers, identity). It is a natural partner, and its OIDC setup is a hard test: any UI that asks for its own password fails there. HaLOS was not run for this report.

### Instrumentpanel

The original official panel (2014), still bundled. Widgets sit on a grid with numbered pages, a lock and day and night color schemes; layouts save locally or to `applicationData`. Widgets are compiled in, with an iframe widget as the only opening. It runs React 16, has not released since 2024-09-18, and opens on the demo with a two-year-old changelog dialog, then a long column of automatically generated tiles ([screenshot](screenshots/signalk-apps/instrumentpanel-default-tablet.png)). **Inference:** generating a tile for every path is a poor first run, and bundling keeps an idle app in front of new users.

### Node-RED dashboards

signalk-node-red embeds Node-RED with its editor at `/plugins/signalk-node-red/redAdmin/`. If the user installs Node-RED Dashboard, it appears at `/plugins/signalk-node-red/redApi/ui/`. The extension model is Node-RED's own nodes; nothing in the Signal K plugin shares theme, units or navigation. It suits owners who want custom logic and do not mind building screens from flows. It was not on the demo, so it was not seen running.

### Alert Center

![Alert Center](screenshots/signalk-apps/signalk-alert-center-tablet.png)

An alert inbox with history, offline delivery to ntfy, PagerDuty, Discord, Telegram and Pushover, snooze and quiet hours. Tabs are Alerts, Alert history and Deliveries. It offers no UI extension points. It mirrors the admin UI's look by hand, follows `environment.mode` and links back to the admin UI, so it is one of the better integrated apps. On the demo, its list is dominated by 46 known alerts, most of them normal. At least four alert UIs exist or are in progress: this one, Hat Labs' alert manager and alert console, and the panels built into KIP, Skip and Freeboard-SK. **Inference:** alerts belong to the shell, built on the Notifications API that ships today and able to move to the proposed Alerts API ([#3439](https://github.com/SignalK/signalk-server/pull/3439)) if it merges.

### espOS HMI Designer

![espOS HMI Designer](screenshots/signalk-apps/signalk-espos-hmi-designer-tablet.png)

A drag-and-drop designer for screens on ESP32 panels. A layout is versioned JSON with about 28 widget kinds (`value`, `toggle`, `tank`, `battery`, `wind`, `autopilot`, `chart` and more), each with `x, y, w, h, bind, label, display`, and zone colors from metadata ([schema](https://github.com/signalk-espOS/signalk-espos-hmi-designer/blob/main/webapp/src/schema.ts)). A target device answers `GET /hello` with its catalog and size, and accepts `POST /layout`. [signalk-espos-hmi](https://github.com/signalk-espOS/signalk-espos-hmi) draws the same layouts in a browser and as plotter-extension tiles.

**Why it matters here:** it is a declarative widget contract, so the same definition renders on a microcontroller and in a browser. **Inference:** that is the property a native app needs, and neither iframes nor custom elements have it. The catalog is fixed; third parties cannot add a kind.

### Others worth knowing

- [signalk-ext-companion-apps](https://github.com/joelkoz/signalk-ext-companion-apps) puts any webapp in a floating window or side panel of a chartplotter.
- [signalk-app-launcher](https://github.com/Colug0/signalk-app-launcher) is a phone start page with groups and a layout per device.
- [signalk-status-tiles](https://github.com/meri-imperiumi/signalk-status-tiles) reduces many paths to tiles that answer "does this need attention?", gated by context such as "at anchor". Other plugins can ship example tiles. License is EUPL-1.2.
- [signalk-navico-embedder](https://github.com/lukeescude/signalk-navico-embedder) and [signalk-mfd-plugin](https://github.com/htool/signalk-mfd-plugin) put webapps on B&G and Navico displays.

## 2. Extension mechanisms compared

Counts come from the 760-package app store listing unless noted.

| Mechanism | Declared by | Can do | Isolation | Versioning risk | Shared theme / nav / auth | Used by |
| --- | --- | --- | --- | --- | --- | --- |
| Standalone webapp | keyword `signalk-webapp` | A full page at `/<package>/` | Full page, same origin | Low | No / no / cookie if the app uses it | 275 |
| Embeddable webapp | keyword `signalk-embeddable-webapp`, exposes `./AppPanel` | React component inside the admin UI with `loginStatus` and `adminUI` props (`openWebsocket`, `get`, user data, `Login`, `hideSideBar`) | None; an error boundary only | High: must use the host's React 19 | Bootstrap CSS / yes / yes | 21 |
| Plugin configurator | keyword `signalk-plugin-configurator`, exposes `./PluginConfigurationPanel` | Replaces the generated settings form; props `configuration`, `save` | Same as above | High | CSS / yes / yes | 44 |
| Add-on component | keyword `signalk-node-server-addon`, exposes `./AddonPanel` | A component in the Addons list on the Webapps page | Same as above | High | CSS / yes / yes | 0 |
| Custom value renderer | `meta.renderer = {module, name, options}` plus a federated module | Draws one path's value in the Data Browser | Same as above | High | CSS / n/a / n/a | 0 packages carry the documented keyword |
| Generated settings form | plugin `schema` | Forms with no UI code | Full: data only | Low | Yes / yes / yes | Not counted |
| Plotter extensions | resource type `plotterExtensions` | Widgets, panels, buttons, windows, overlays, background runtimes | Iframe, same origin | Low: capability negotiation | Night, scheme and units by message; no visual kit / host chrome / session | 26 by keyword, at least 33 by code |
| KIP or Skip embed widget | user enters a URL | Any page as a tile | Iframe | Low, but gestures rely on injected script | No / gestures only / cookie on the same origin | Set by users, not countable |
| Skip single-widget route | `?embed=1#/widget/<type>` | One Skip widget in a frame | Iframe | Medium: type ids are the contract | Skip's own | Skip's companion plugin |
| Skip plugin widgets (proposed) | `package.json` `signalk.skip.widgets` | Custom element in the dashboard | None | Medium: versioned API and tokens | Tokens / host / session | Not shipped |
| espOS layout JSON | `/hello` and `/layout` | Fixed widget kinds bound to paths | Full: data only | Low: schema version | Host draws everything | espOS family |

Sources: [webapps.md](https://github.com/SignalK/signalk-server/blob/master/docs/develop/webapps.md), [custom_renderers.md](https://github.com/SignalK/signalk-server/blob/master/docs/develop/plugins/custom_renderers.md), [Embedded.tsx](https://github.com/SignalK/signalk-server/blob/master/packages/server-admin-ui/src/views/Webapps/Embedded.tsx), and the specifications linked above.

Details that affect a new host:

- **Federated panels assume the stock admin UI.** They need React 19 on `window.__SK_REACT__` and related globals or in the share scope, Bootstrap styles from the host, and `remoteEntry.js` script tags that the server injects into the admin page. The move to React 19 forced a compatibility layer for React 16 remotes that is still in place ([#2451](https://github.com/SignalK/signalk-server/issues/2451)), and the admin UI now shows a "may need to be updated for React 19" error for panels that fail.
- **The server documents its own embedding as "rudimentary" and under development.**
- **The documented way to inherit admin styling does not work on the demo.** `GET /admin/.vite/manifest.json` returns 404 there on server 2.38.0, although the published admin UI package contains the file. Polar Management depends on it and renders unstyled, with blue links on black ([screenshot](screenshots/signalk-apps/signalk-polar-management-tablet.png)). The cause was not established; a static-file rule that skips dot-directories is a plausible explanation.
- **Installed apps are discoverable without a sign-in on the demo.** `GET /signalk/v1/apps/list` returns name, description and location; `GET /skServer/webapps` adds keywords, `displayName` and `appIcon`; `GET /signalk/v2/features` lists server APIs and plugins.
- **Same-origin frames are not a security boundary.** Every mechanism trusts installed code fully.

## 3. Ecosystem census

**How it was counted.** Input was the `available` array of the store listing, 760 packages. Kinds were counted twice: from the raw `signalk-*` keywords and from the store's own `isPlugin`, `isWebapp` and `isEmbeddableWebapp` flags. Webapp and embeddable flags agreed with the keywords for all 760 packages. The npm registry's keyword search, as a third check, returned 727 plugins, 276 webapps, 21 embeddable webapps, 44 configurators and 26 plotter extensions, against 727, 275, 21, 44 and 26 in the listing.

| Kind | Packages |
| --- | --- |
| Any UI keyword (webapp, embeddable or configurator) | 315 (41%) |
| Webapp, no plugin keyword | 31 |
| Plugin and webapp | 220 |
| Plugin, webapp and configurator | 21 |
| Plugin and configurator | 22 |
| Plugin and embeddable webapp | 15 |
| Plugin, webapp and embeddable | 3 |
| Plugin, embeddable and configurator | 1 |
| Embeddable webapp only | 2 |
| No UI keyword | 445 |
| **Total** | **760** |

Webapp pages of either sort total 293. The 445 packages with no UI keyword can still have a UI: plotter-extension-only plugins such as signalk-instrument-widgets are among them.

**By category** (a package can be in several; 5 entries have a null category): Utility 239, Hardware Support 101, Instruments 66, Weather 59, Chart Plotters 54, Notifications 53, AIS 47, Cloud 45, NMEA 2000 37, Plotter Extensions 26, Digital Switching 25, NMEA 0183 21, Database & History 10, Deprecated 2. Utility holds nearly a third, so the store's categories say little about what a plugin is for.

**Plotter extensions.** 26 packages carry the category keyword. Searching 51 tarballs, chosen by keyword, by mention of Freeboard or plotter extensions, and from the demo, found 33 packages that refer to the resource type as providers. Some carry the keyword without providing a manifest (signalk-symbol-manager) and some provide one without the keyword (signalk-tides, signalk-sailplan-ui). The remaining packages were not searched, so 33 is a minimum. Seven providers are active on the demo. That is roughly six months after release; the 21 embeddable webapps have had at least six years ([#1195](https://github.com/SignalK/signalk-server/issues/1195), from 2020, already discusses them).

**Activity.** 307 of 760 packages were updated since 2026-09-21, and 502 since 2025-12-20. For UI packages, 185 of 315 were updated since 2026-09-21.

**Downloads.** The listing carries weekly downloads for only 96 packages. npm's last-month counts were fetched for 312 of 324 UI packages (the 315 plus extension-only ones); 12 failed on rate limiting, including Instrumentpanel and Skip. The median is 409 a month. npm counts include mirrors, bots and automated tests, so small numbers mean little.

| Package | Downloads, last month | Note |
| --- | --- | --- |
| @signalk/freeboard-sk | 29,805 | Bundled with the server |
| @mxtommy/kip | 25,069 | Bundled |
| @signalk/signalk-to-nmea0183 | 21,240 | Bundled; configurator only |
| @signalk/app-dock | 20,266 | Bundled |
| signalk-charts-provider-simple | 8,456 | Highest UI package that is not bundled |
| signalk-pypilot-newui | 6,463 | |
| signalk-onaplotter | 5,351 | Chartplotter |
| signalk-openrouter-companion | 4,188 | Configurator |
| signalk-mareas-ihm | 4,089 | Tides |
| signalk-container | 3,634 | Configurator |

**Overlap.** Keyword searches over names and descriptions gave candidates, then read by hand. Descriptions vary, so these are approximate.

| Job | Count | Examples |
| --- | --- | --- |
| Instrument displays and dashboards | about 20 | KIP, Skip, Instrumentpanel, two Rotevista apps, four e-ink dashboards, Paloma, Oroboro, status tiles, espOS HMI |
| Browser chartplotters | 7 | Freeboard-SK, Binnacle, ONA Plotter, GaladrielMap, Winga, Caveman, Tuktuk |
| Dedicated anchor alarms | at least 4 | Hoeken's, signalk-anchoralarm-plugin, its headless variant, y2k; also built into Binnacle, ONA, Paloma and Ocearo |
| App switchers and launchers | 5 | App Dock, App Launcher, simple-switcher, appswitcher, Companion Apps |
| Logbooks | about 9 | signalk-logbook, loggbok, chiplog, noon-log, SeaLogs, PostgSail |
| Alert or notification packages | 60 matches | Mostly delivery channels |

## 4. Inconsistency across the demo's webapps

26 webapps were opened anonymously at 1440×900, 1024×768 and 390×844, with a light browser preference; 14 were opened again with a dark preference. Contact sheets: [desktop 1](screenshots/signalk-apps/contact-sheet-desktop-1.png), [desktop 2](screenshots/signalk-apps/contact-sheet-desktop-2.png), [desktop 3](screenshots/signalk-apps/contact-sheet-desktop-3.png), [phone](screenshots/signalk-apps/contact-sheet-phone.png), [dark preference 1](screenshots/signalk-apps/contact-sheet-dark-preference-1.png), [dark preference 2](screenshots/signalk-apps/contact-sheet-dark-preference-2.png).

![All webapps at phone size](screenshots/signalk-apps/contact-sheet-phone.png)

Support for shared services was checked by text search in the 24 published packages (the two demo-only apps are not on npm). A match means the code mentions the service, not that it works by default.

| Shared service | Packages of 24 that mention it |
| --- | --- |
| `environment.mode` (boat-wide day/night) | 7: KIP, Skip, Freeboard-SK, App Dock, Instrumentpanel, Alert Center, Wiring |
| `prefers-color-scheme` | 12 |
| Neither | 10, including the admin UI |
| Server unit preferences or `displayUnits` | 9 |
| `loginStatus` | 12 |
| Own call to `auth/login` | 6 |

- **Navigation.** Only Alert Center shows a visible way back to the admin UI ("Back to Signal K"). Hoeken's has a home icon whose destination was not tested. The rest rely on the browser's back button. Chrome varies: icon columns (Freeboard-SK), tabs (Rules, Wiring, Charts, Parquet), a hidden toolbar (Skip), gestures (KIP), a toolbar of unlabeled icons (Instrumentpanel), nothing (Sails Configuration).
- **Theme.** With a light browser preference, about half are dark anyway: KIP, Skip, Charts, Rules, Tides, Boat Systems, Sail Plan and Victron BLE. With a dark preference, the admin UI, Parquet, Instrumentpanel and Freeboard-SK's chart and controls stay light. Wiring turns red, as a night theme would, so "dark" means a different thing there. The HMI Designer goes dark around a white canvas.
- **Accent and type.** Accents include navy (Alert Center, HMI Designer), cyan (Rules, Charts), purple and green (Parquet), orange (Freeboard-SK) and burnt orange (Instrumentpanel borders). The tablet run returned 15 different body backgrounds, counting transparent as one, and 17 font stacks; three pages render in the browser's default Times, two of them bare error pages.
- **Units.** The server's active preset is Nautical (Metric): knots and meters. Freeboard-SK, KIP and Hoeken's showed wind in knots; Instrumentpanel's default tile showed m/s.
- **Position format.** Instrumentpanel shows decimal degrees, KIP degrees and decimal minutes.
- **Sign-in.** Seven patterns appeared for the same anonymous visitor: a Login button (Hoeken's), a read-only banner with a link (Charts), disabled buttons with a link (RPI Manager), setup instructions (KIP), a raw text page that shows the HTML of its own link (MaYaRa, Tidal Currents), "Offline · HTTP 401" (Victron BLE), and "Network error: Unexpected token 'Y', "You do not"... is not valid JSON" (Parquet).
- **Phone layout.** Tables run off the right edge in Tracks and Zigbee; Parquet's location button spills out of its card; Charts turns six tabs into a full-height stack. Skip, Boat Systems, RPI Manager, Rules and espOS Manager adapt well.
- **Touch targets.** On the tablet run, 704 of 894 visible buttons and links were under 44 px in at least one dimension. The count includes inline text links, and the 415-control Tracks page supplies over half of it, so treat it as a rough signal.
- **Names.** Sails Configuration's page title is "Change_me"; HMI Designer's is "LVGL Simulator".

![Sign-in failure in Parquet](screenshots/signalk-apps/signalk-parquet-tablet.png)

## 5. Lessons

### What people evidently want

Evidence is issues, forks and packages, which overrepresent active developers. No user survey was found.

- **Plugins that add UI without forking the host.** Freeboard-SK [#389](https://github.com/SignalK/freeboard-sk/issues/389) asked for it, at least 33 packages followed, and [skip#744](https://github.com/halos-org/skip/issues/744) asks for the same in dashboards because each plugin change needs two releases and two copies of the drawing code.
- **Night mode everywhere.** Requests run from 2019 ([instrumentpanel#109](https://github.com/SignalK/instrumentpanel/issues/109)) through the admin UI ([#1698](https://github.com/SignalK/signalk-server/issues/1698), open since 2024-03), KIP ([#136](https://github.com/SK-Addons/Kip/issues/136)) and Freeboard-SK ([#239](https://github.com/SignalK/freeboard-sk/issues/239), [#294](https://github.com/SignalK/freeboard-sk/issues/294)).
- **One set of units.** [#2362](https://github.com/SignalK/signalk-server/issues/2362) tracks adoption across eight apps, and every box is unchecked, although Freeboard-SK and Skip use the preferences.
- **Layouts per display, not per login.** Reasons given for the Skip fork; Freeboard-SK [#1346](https://github.com/SignalK/freeboard-sk/issues/1346); the server's [Device Manager RFC](https://github.com/SignalK/signalk-server/issues/2508), which proposes device names and device-scoped `applicationData` ([#2524](https://github.com/SignalK/signalk-server/pull/2524), open).
- **One sign-in.** [Kip#1000](https://github.com/SK-Addons/Kip/issues/1000), [freeboard-sk#671](https://github.com/SignalK/freeboard-sk/issues/671).
- **Moving between apps.** Five switchers, and [#3460](https://github.com/SignalK/signalk-server/issues/3460), because opening a webapp replaces the admin UI.
- **Replaceable parts.** [freeboard-sk#1390](https://github.com/SignalK/freeboard-sk/issues/1390) asks to switch off the built-in autopilot panel so an extension can take over.

**Shared design has little written demand.** Searches of the SignalK organization for "design system" returned one result, [a suggestion to adopt OpenBridge](https://github.com/SignalK/freeboard-sk/issues/225), closed after the maintainers said they were using some of its icons and watching it. Binnacle's removal of extensions and Skip's token work are stronger signs of need than any request. **Inference:** expect authors to adopt a UI kit because it saves them work, not because they asked for consistency.

### What stalled, and why

- **Add-on components.** Documented, zero packages. The page they appear on is the bottom of the Webapps list. **Inference:** an extension point in a place nobody looks gets no adopters.
- **Embeddable webapps.** 21 packages after years, against 275 standalone. They need a federation build and the host's React. The official [skeleton](https://github.com/SignalK/embedded-webapp-skeleton/issues/2) is outdated enough that archiving it was suggested on 2026-12-17.
- **Configurators do better (44)** because they replace something users must open.
- **Custom renderers.** Good idea, but assignment means editing path metadata, and reach is limited to the Data Browser.
- **Instrumentpanel.** Still bundled, effectively idle.
- **KIP as the shared dashboard.** It split over architecture and governance. A proposal to bundle Skip instead closed unmerged on 2026-08-16 after review found that Skip then required sign-in and so was unusable on the demo. Skip now works there, and App Dock's default apps list Skip rather than KIP.
- **Night mode as a convention.** A shared path exists but each app picks its own default, so a shared button seems broken. A convention needs a default, not only a path.

### Contracts to support or learn from

1. **Host plotter extensions.** Support `widgets`, `panels.iframe`, `buttons`, `state`, `state.storage`, `signalk.stream`, `signalk.put`, `units`, `nightMode`, `display`, `ui` and perhaps `windows`. Leave out `map`, `routes`, `charts` and `overlays`; extensions that require them will hide themselves, as the specification intends. How many of the 33 would run in a host without a map was not tested. Of the seven manifests on the demo, none lists a map, route, chart or overlay capability under `requires`, though some optional features need them.
2. **Run standalone webapps** in the shell by `displayName` and `appIcon`, and add an optional manifest for night, title, badge and links. This is the only way to reach 275 apps.
3. **Render generated settings forms and the 44 configurators.** Configurators need React 19 globals, Bootstrap styles scoped to them, and `configuration` and `save`. Without this, admins keep returning to the old UI.
4. **Work with Skip on one widget element contract** before `signalk.skip` becomes fixed. A neutral key and token prefix would serve both hosts.
5. **Borrow the declarative binding** from espOS for common tiles, so a native app can draw them.
6. **Use server services, never copies:** session cookie and OIDC, unit preferences, `environment.mode`, zones, Notifications API (Alerts API when it lands), History API, `applicationData`.

### Partners and overlap

| Who | Maintains | Relation |
| --- | --- | --- |
| Joel Kozikowski (joelkoz) | Plotter Extensions specification and bus, widgets, Companion Apps; lead committer on Freeboard-SK this year | Most important partner: a shell that hosts his contract gives it a purpose beyond charts |
| Matti Airas (mairas), Hat Labs | Skip, HaLOS, alert manager and console | Partner on widgets, tokens and alerts; overlaps if the shell grows dashboards |
| gregw | signalk-racer, author of skip#744 | Partner as the first external widget author |
| Dirk Wahrheit (dirkwa) | App Dock, espOS, charts provider, container, much of the admin UI's React 19 work | Partner with high overlap: App Dock occupies the shell position and is bundled |
| Teppo Kurki (tkurki) | signalk-server, reviewer | Gatekeeper for bundling; asks whether a feature is app-specific or generic, and expects new webapps to work read-only and signed out |
| David Godin (godind) | KIP | Overlaps on dashboards; KIP states it does not want to be an embedding framework, which leaves room |
| NearlCrews | Binnacle | Overlap with a useful dissent on injected UI |
| SKipper team | SKipper | Overlaps on native dashboards; closed source as far as was found |

Names other than GitHub logins come from package metadata, commit history or public posts. Nobody was contacted.

### Risks

- **A third contract.** Adding one beside plotter extensions and Skip widgets divides a small group of authors.
- **The specifications move quickly.** Plotter Extensions is a draft that gained windows, overlays, actions and button decorations within six months. Pin a subset.
- **Few maintainers.** Almost every project above depends on one person.
- **Cost of frames.** Each iframe tile is a page. Skip found that each embedded copy subscribed to the whole server stream ([skip#725](https://github.com/halos-org/skip/issues/725), closed). No load test was run for this report, and Raspberry Pi behavior is the open question.
- **Crowding.** Extensions compete for edges and buttons. Placement rules and limits belong in the first version.
- **Bundling decides reach.** The top packages by downloads are the ones the server installs.

## Not checked

- Anything that needs a sign-in: saving layouts, plugin configurators, embeddable webapps with data, MaYaRa and Tidal Currents. The demo publishes a demo login, which was not used.
- Real touch hardware, Raspberry Pi performance, sunlight or night use, Safari or Firefox. Screenshots are headless Chromium with software rendering.
- Binnacle, HaLOS, SKipper, Node-RED Dashboard and Winga running; they are described from source, documentation or project images.
- Behavior of `environment.mode`: the demo does not publish the path, so day and night switching was read in code only.
- Every one of the 760 packages' source. The plotter-extension count covers 51 tarballs.
- Discord history, where much discussion happens, beyond one public mirror page; and the number of real installations, which no source reports.
