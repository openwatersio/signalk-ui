# Charts and map plugins: what they offer and what they use

What do the chart apps for Signal K offer, what do plugins use from them, and how do charting apps outside Signal K connect?

- **Examined:** the published code and READMEs of 778 npm packages that carry a Signal K plugin or webapp keyword, the Freeboard-SK repository and its open issues, and the files that say which links open an app, on 2026-12-25. Nothing was installed or run, so features are as each project documents them.
- **Versions:** Freeboard-SK 3.6.1 (`97b0b37`), and the version of each package that was latest on npm that day
- **Informs:** [the Home spec](../../specs/home.md)

Statements marked **Inference** are judgments. [How it was counted](#how-it-was-counted) gives the limits of each figure. How the extension mechanisms work and compare is in [Signal K UI ecosystem](signalk-ui-ecosystem.md), and what Freeboard-SK's widgets do is in [What the dashboards in KIP, Skip and Freeboard-SK do](../widgets-and-dashboards/signal-k-dashboards.md).

## Summary

- Freeboard-SK documents 49 features, from official charts to radar and autopilot. Many of them need another plugin to supply the data or do the work.
- Seven other packages offer a chart or a live map view as their main screen. They differ most in what they were built for: touch, offline use, speed, old chart plotter browsers, or a 3D view.
- 44 plugins extend a chart app through the draft Plotter Extensions API. 40 of them ask for web panels and 12 ask to draw on the map. 23 ask for nothing to do with the map.
- Many more plugins supply map data (charts, notes, regions, waypoints, routes) through Signal K's Resources API, with no code in the chart app.
- At least 61 packages carry a map library of their own, most often Leaflet.
- Plugins already exchange positions, routes or waypoints with Navionics, OpenCPN, TimeZero, Orca and Navico chart plotters.

## Freeboard-SK

[Freeboard-SK](https://github.com/SignalK/freeboard-sk) comes with the server. Its [feature guide](https://github.com/SignalK/freeboard-sk/tree/master/features) has 49 pages, grouped here:

| Area | Features |
| --- | --- |
| **Charts** | Raster and vector tiles, PMTiles, WMS, WMTS, TileJSON and Mapbox styles. S-57 charts with S-52 symbols, and S-100 charts (S-101, S-102 depths, S-104 water levels). Order, opacity, brightness and contrast, zoom limits, auto-refresh, and charts that change over time, with playback |
| **View** | Following the vessel with an offset, split view, a position bar, vessel icon and display choices, custom symbols, units, saved settings |
| **Routes and places** | Drawing and following routes, route styles, waypoints, structured waypoints with templates and filters, notes, regions, a feature browser, GPX and GeoJSON import, GPX export |
| **Tracks** | The vessel's trail, imported tracks, and playback of past movement |
| **Traffic and safety** | AIS vessel list, buddies, collision display, anchor watch, person overboard, alerts |
| **Radar** | Overlay on the chart, guard zones, and targets from radar or cameras |
| **Weather** | Forecast for a point, wind barbs from stations, and wind, current and tide overlays |
| **Tools** | Bearing and distance, time of arrival at the cursor, autopilot console |
| **Extension** | Widgets, a widget panel, panels, windows, map layers and menu commands from plugins, and an action button that can hold one of them |

### What it gets from other plugins

| Feature | Supplied by |
| --- | --- |
| Anchor watch | `signalk-anchoralarm-plugin` or `hoekens-anchor-alarm` |
| Collision display | A plugin that raises closest-approach alarms, such as `@signalk/collision-alerts` |
| Radar overlay and guard zones | MaYaRa (`@marineyachtradar/signalk-plugin`) |
| Autopilot console | The server's autopilot plugin |
| Buddies | `signalk-buddylist-plugin` |
| S-57 and S-100 charts | A chart plugin. The guide names `signalk-charts-provider-simple` |
| Your own waypoint templates | `signalk-resource-template-manager` |

Its `package.json` recommends 16 plugins to the app store, covering charts, tracks, weather, widgets, places, radar, anchor and collision alarms.

### Open issues with the map

- [#716](https://github.com/SignalK/freeboard-sk/issues/716): handling a map move can stall for 10 to 12 seconds while following the vessel.
- [#1504](https://github.com/SignalK/freeboard-sk/issues/1504): S-101 drawing on a Raspberry Pi 4 needs measuring, and large chart sets can freeze the display.
- [#1465](https://github.com/SignalK/freeboard-sk/issues/1465): S-57 charts turn black when the browser loses its GPU context, and don't recover by themselves.
- [#1015](https://github.com/SignalK/freeboard-sk/issues/1015): asks for a review of layer order, so that safety layers sit above routes and waypoints.
- [#1601](https://github.com/SignalK/freeboard-sk/issues/1601): expired AIS targets can stay on the map until the page is reloaded.

## Other chart apps

Downloads are npm's for the last month. They include automated installs, so they don't show how many boats use an app. Freeboard-SK's 30,880 mostly follow server installs.

| App | Downloads | Built for | What stands out |
| --- | --- | --- | --- |
| [OnaPlotter](https://github.com/msallin/ona-plotter) | 6,680 | Touch, on a helm screen, tablet or phone | AIS collision alarms that classify the crossing under COLREGS, anchor watch, person overboard, routes, GPX, instruments, track replay, three night modes |
| [GaladrielMap](https://github.com/VladimirKalachikhin/GaladrielMapSK) | 1,097 | Any device with a browser | Vector charts, terrain tiles, collision highlighting and GPX logging with companion plugins |
| [Binnacle](https://github.com/NearlCrews/signalk-binnacle) | 1,056 | Low bandwidth and offline use on a Raspberry Pi | Saved chart areas (with Chart Locker), passage planning, radar, tides, weather, autopilot, profiles, a graded badge for how good the chart in view is. Its README says it has not been field-tested at any scale |
| [Winga](https://github.com/daniel-freiermuth/winga-chart-plotter) | 801 | Speed | WebGL with heavy work in WebAssembly, flat or globe, several rotation modes, widgets from plugins. Marked experimental |
| [Ocearo](https://github.com/laborima/ocearo-ui) | 792 | A 3D picture of the boat and what is around it | Traffic colored by who gives way, sail trim, laylines, seabed in relief, zooming out to a globe |
| [sailkick](https://github.com/lauchat/sailkick-boat) | 724 | The same app aboard and ashore | Charts and data cached aboard and synced to a cloud account. Alpha, and invite-only |
| [Caveman](https://github.com/hoeken/caveman-chartplotter) | 379 | The old browsers in Navico chart plotters | Course vectors, look-ahead, routes, tracks, boat icons at true size. Deliberately simple |

Two more packages don't fit the table:

- [signalk-opencpn](https://github.com/dirkwa/signalk-opencpn) runs the desktop app OpenCPN in a container and shows it in a browser.
- `tuktuk-chart-plotter` is still on npm, but its last version is from 2018.

Winga's author gives a reason for starting another one: on their tablet, Freeboard-SK gets laggy with more than 30 AIS targets, chart layers, waypoints or routes.

## Plugins that extend a chart app

44 packages publish a manifest for the [Plotter Extensions API](https://github.com/SignalK/signalk-server/pull/2773), which is still an open proposal to the server. Two chart apps host them: Freeboard-SK, and Winga for widgets only. Binnacle [hosted them and then stopped](signalk-ui-ecosystem.md#winga-and-binnacle-the-two-other-hosts-to-learn-from).

### What they ask for

A manifest lists what the plugin requires, and what it uses if the host has it. This counts both.

| Asks for | Plugins (of 44) |
| --- | --- |
| Web panels | 40 |
| Toolbar buttons | 27 |
| Night mode | 23 |
| Widgets | 22 |
| Live Signal K data | 18 |
| A hidden page that runs in the background | 17 |
| Floating windows | 15 |
| The map's position and view | 12 |
| Drawing on the map | 12 |
| Commands in the map's menu | 9 |
| Units | 9 |
| Display information | 9 |
| Publishing events | 7 |
| Routes | 5 |
| Commands on things the plugin drew | 5 |
| Sending values to Signal K | 5 |
| Badges and colors on buttons | 5 |
| The list of charts | 4 |
| Asking the user to pick a point | 4 |
| Notes, waypoints and other resources | 3 |
| Split view | 2 |

**23 of the 44 ask for nothing to do with the map:** not its view, layers, charts, routes or resources. They include instrument and tide widgets, logbooks, an autopilot keypad, cameras, boat status and a page that opens other web apps.

### What they draw

| Plugin | Draws | Sent as |
| --- | --- | --- |
| `signalk-underkeel` | Grounding risk ahead | Data |
| `signalk-vaarweginformatie-blocked` | Blocked waterways, locks and bridges in the Netherlands | Data |
| `signalk-ais-statistics` | AIS reception coverage | Data |
| `@meri-imperiumi/signalk-dead-reckoning` | Dead-reckoned position and fixes | Data |
| `signalk-routeiq` | Planned routes | Data |
| `signalk-camera-tracker` | The camera's field of view | Data |
| `signalk-tablet-camera-timelapse` | Where photos were taken | Data |
| `signalk-anchor-mapper` | Where other vessels are anchored, and their swing | Data |
| `signalk-mivport` | Harbors, anchorages and services | Data and an image |
| `signalk-pirate-chart` | A decorative chart | Image |
| `signalk-livedepth-plugin` | Depths from the boat's own soundings | Image |
| `signalk-wind-flow` | Moving wind | Animation and an image |

- With "data", the plugin sends shapes and styles and the chart app draws them. Most are plain fills, lines and circles.
- `signalk-mivport` sends its icons as an image because, its README says, Freeboard-SK 3.5.0 can't draw icons in a data layer.
- 11 of the 12 also ask for a hidden background page, and five of those require one. The exception is `signalk-routeiq`.

## Plugins that supply map data

83 packages refer to registering a resource provider, the server's way for a plugin to supply charts, notes, regions, waypoints, routes or other shared data. Any app that reads the Resources API can show what they supply. Examples:

| Supplies | Plugins |
| --- | --- |
| **Charts** | `signalk-charts-provider-simple` (7,872 downloads a month), `@signalk/charts-plugin`, `signalk-chart-locker`, `signalk-noaa-sonar-charts`, `signalk-rainviewer-charts` |
| **Places and hazards** | `signalk-crows-nest` (Garmin ActiveCaptain, OpenSeaMap, US Coast Guard, NOAA and others), `signalk-activecaptain-structured`, `signalk-dive-sites`, `signalk-euris-resources` |
| **Warnings and restrictions** | `signalk-navwarnings`, `signalk-neptun-warnings`, `signalk-avurnav`, `signalk-restricted-areas` |
| **Routes and waypoints** | `signalk-opencpn-sync`, `signalk-timezero-sync`, `signalk-navico-routes`, `@meri-imperiumi/signalk-orca-route-provider`, `signalk-aquamap-provider` |

## Plugins with a map of their own

At least 61 packages carry a map library, counting the chart apps that use one:

| Library | Packages |
| --- | --- |
| Leaflet | 47 |
| MapLibre | 15 |
| OpenLayers | 5 |
| Cesium | 1 |

Some carry more than one. 55 packages refer directly to OpenStreetMap or OpenSeaMap tiles.

Outside the chart apps, the maps mostly do one of these jobs:

- **Set and watch an anchor:** `signalk-anchoralarm-plugin`, `hoekens-anchor-alarm`, `y2k-anchor-alarm`, `@sailingrotevista/anchorguard`
- **Show where the boat has been:** logbooks and track viewers, such as `signalk-chiplog`, `@meri-imperiumi/signalk-logbook`, `signalk-trackviewer`, `signalk-cruisereport`
- **Pick a place or an area:** `signalk-grib-downloader`, `signalk-pirate-chart`, and `@signalk/charts-plugin` for downloads
- **Show weather or currents:** `signalk-weather-map`, `signalk-windy-plugin`, `signalk-tidal-currents`
- **Show other vessels:** `@signalk/vesselpositions`, `signalk-ais-target-prioritizer`
- **Plan or race:** `signalk-weather-routing`, `signalk-race-control`, `signalk-sailrace-gandul`

**Inference:** most of these need a small map with one job (a point, a circle, a track or an area), not a chart plotter.

## Links to charting apps outside Signal K

### Sharing data

| Plugin | Other side | What moves |
| --- | --- | --- |
| [signalk-to-boating](https://github.com/OpenFairWind/signalk-to-boating) | Garmin and Navionics Boating | Position, depth and AIS, to the app |
| [signalk-ais-navionics-converter](https://github.com/formifan2002/signalk-ais-navionics-converter) | Navionics and other NMEA 0183 apps | AIS, to the app |
| [signalk-navionics](https://github.com/night199uk/signalk-navionics) | Navionics Boating | Routes and markers, to Signal K, read-only. Needs a real Navionics SD card |
| [signalk-opencpn-sync](https://github.com/Colug0/signalk-opencpn-sync) | OpenCPN | Routes and waypoints, both ways |
| [signalk-timezero-sync](https://github.com/dirkwa/signalk-timezero-sync) | TimeZero | Routes, waypoints, areas, the active route, person overboard and the anchor watch, both ways |
| [signalk-navico-routes](https://github.com/hoeken/signalk-navico-routes) | B&G, Simrad and Lowrance chart plotters | Routes and waypoints to Signal K, and routes back |
| [signalk-orca-route-provider](https://github.com/meri-imperiumi/signalk-orca-route-provider) | Orca Core | The active route, to Signal K |

### Showing one app inside another

- [signalk-navico-embedder](https://github.com/lukeescude/signalk-navico-embedder) and [signalk-mfd-plugin](https://github.com/htool/signalk-mfd-plugin) put Signal K web apps on Navico chart plotters.
- [signalk-ext-companion-apps](https://github.com/joelkoz/signalk-ext-companion-apps) opens any web app or web page in a window or side panel over the chart.

### Opening a phone or tablet app from a link

An app's maker can register web addresses that open the app when it is installed: [universal links](https://developer.apple.com/documentation/xcode/supporting-associated-domains) on iOS and [App Links](https://developer.android.com/training/app-links) on Android. Each site publishes a file for each platform that says which apps can open its addresses. These sites name an app in both:

| App | Site |
| --- | --- |
| Navionics Boating | `marine.garmin.com`, under `/apps/boating/` on iOS |
| C-MAP | `appchart.c-map.com` |
| Savvy Navvy | `app.savvy-navvy.com` |
| Windy | `www.windy.com` |
| PredictWind | `forecast.predictwind.com`, with many addresses left out on iOS, its front page among them |
| MarineTraffic | `www.marinetraffic.com` |
| noforeignland | `www.noforeignland.com` |

- **No link was opened on a phone,** so whether each one starts its app is untested. No Garmin documentation for the Navionics address was found. Without the app, the two Navionics addresses tried lead to Garmin's product page.
- No such file was found for Aqua Map or Orca at the addresses tried.
- An iOS app can't list the apps installed on the device. It can only [ask about ones it names in advance](https://developer.apple.com/documentation/uikit/uiapplication/canopenurl(_:)). An Android app can [list the apps that can be launched](https://developer.android.com/training/package-visibility/declaring) if it declares that it needs to.
- A link's path and query reach the app, so a link can carry data, such as a position, if the app defines how to read it. Whether any of these apps does was not checked. The plugins under [Sharing data](#sharing-data) share live data separately.

## How it was counted

- **Packages.** The npm registry's search by Signal K keyword returned 778. The latest published version of each was read, so code that is in a repository and not yet released is missing. Crowd Depth's map layer is one example.
- **Extensions.** A package counts when its published code has a Plotter Extensions manifest. Chart apps that host extensions are left out. The count is higher than the 33 in [Signal K UI ecosystem](signalk-ui-ecosystem.md), which searched 51 packages.
- **What extensions ask for.** This comes from the `requires` and `optional` lists in each manifest. A plugin can list something it doesn't use yet.
- **Resource providers.** 83 is the number of packages whose code refers to registering one. Which kinds each supplies was read for the examples only.
- **Map libraries.** Packages were matched on names that each library leaves in published code. OnaPlotter and Ocearo draw with their own WebGL or 3D code and don't match, so 61 is a minimum.

## Not checked

- How people use any of this on a boat. Downloads don't show it, and nobody was asked.
- How the apps feel, how fast they are, or whether features work as documented.
- What Navionics, Orca, OpenCPN, TimeZero and other charting apps offer themselves.
- Chart licensing.
