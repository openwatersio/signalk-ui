// A copy of ios/contract/starter-set.md, which StarterSetTests compares with the file. Change it there.

let starterSetSource = #"""
# Starter set

Our own names, short lines and categories for the plugins people are most likely to want: 100 plugins in 10 categories. A draft to check. See [plugins](../../docs/features/plugins.md) for why.

Chosen from the catalog on 2026-12-20, mostly by downloads, GitHub stars and how many other plugins recommend them, plus some for jobs that would otherwise be missing. The short lines come from each project's own description. The plugins haven't been installed or tried.

## Charts and places

| Plugin | Name | Short line |
| --- | --- | --- |
| [@signalk/freeboard-sk](https://github.com/SignalK/freeboard-sk) | Freeboard-SK | Chart plotter for any screen |
| [signalk-binnacle](https://github.com/NearlCrews/signalk-binnacle) | Binnacle | Chart plotter with night themes |
| [caveman-chartplotter](https://github.com/hoeken/caveman-chartplotter) | Caveman Chartplotter | Simple chart plotter for B&G displays |
| [signalk-charts-provider-simple](https://github.com/dirkwa/signalk-charts-provider-simple) | Charts Provider Simple | Download charts and manage them |
| [@signalk/charts-plugin](https://github.com/SignalK/charts-plugin) | Charts | Adds your own charts to chart plotters |
| [signalk-noaa-sonar-charts](https://github.com/joelkoz/signalk-noaa-sonar-charts) | NOAA Sonar Charts | Detailed underwater relief from NOAA |
| [@meri-imperiumi/signalk-corridor-tile-downloader](https://github.com/meri-imperiumi/signalk-corridor-tile-downloader) | Corridor Tile Downloader | Saves charts along your route for offline use |
| [signalk-crows-nest](https://github.com/NearlCrews/signalk-crows-nest) | Crow's Nest | Points of interest from ActiveCaptain and more |
| [signalk-activecaptain-structured](https://github.com/joelkoz/signalk-activecaptain-structured) | ActiveCaptain | ActiveCaptain places on your chart |
| [signalk-dive-sites](https://github.com/joelkoz/signalk-dive-sites) | Dive Sites | Keeps your dive sites and moorings |
| [signalk-restricted-areas](https://github.com/dirkwa/signalk-restricted-areas) | Restricted Areas | Marine restricted areas, with alerts |
| [signalk-vaarweginformatie-blocked](https://github.com/formifan2002/signalk-vaarweginformatie-blocked) | Vaarweginformatie | Blocked waterways in the Netherlands |
| [@signalk/tracks-plugin](https://github.com/SignalK/tracks) | Tracks | Remembers where boats have been |
| [@signalk/course-provider](https://github.com/SignalK/signalk-server) | Course Provider | Provides course data for navigation |

## Anchoring and safety

| Plugin | Name | Short line |
| --- | --- | --- |
| [signalk-anchoralarm-plugin](https://github.com/sbender9/signalk-anchoralarm-plugin) | Anchor Alarm | Watches for a dragging anchor |
| [hoekens-anchor-alarm](https://github.com/hoeken/hoekens-anchor-alarm) | Hoeken's Anchor Alarm | Anchor alarm with a scope calculator |
| [signalk-mareas-ihm](https://github.com/Aitonos/signalk-mareas-ihm) | AnchorWatch Pro | Anchor watch with AIS and tides |
| [signalk-anchor-mapper](https://github.com/BoatHacks/signalk-anchor-mapper) | Anchor Mapper | Estimates where other boats are anchored |
| [signalk-underkeel](https://github.com/KEGustafsson/signalk-underkeel) | Under-Keel Awareness | Looks ahead for shallow water |
| [signalk-forward-watch](https://github.com/SkipperDon/signalk-forward-watch) | Forward Watch | Spots boats and debris with a bow camera |
| [signalk-dead-mans-switch](https://github.com/BoatHacks/signalk-dead-mans-switch) | Dead Man's Switch | Raises an alarm if nobody checks in |
| [@signalk/collision-alerts](https://github.com/SignalK/collision-alerts) | Collision Alerts | Warns about nearby traffic |
| [@sailingnaturali/signalk-ais-distress](https://github.com/sailingnaturali/signalk-ais-distress) | AIS Distress | Alerts you to distress beacons |
| [@sailingnaturali/signalk-dsc](https://github.com/sailingnaturali/signalk-dsc) | DSC | Logs VHF distress calls and alerts you |

## AIS and radar

| Plugin | Name | Short line |
| --- | --- | --- |
| [signalk-aiscast](https://github.com/openwatersio/aiscast) | aiscast | Nearby traffic without an AIS receiver |
| [signalk-aisstream](https://github.com/KEGustafsson/signalk-aisstream) | Aisstream | AIS traffic over the internet |
| [@signalk/aisreporter](https://github.com/SignalK/aisreporter) | AIS Reporter | Shares your position with MarineTraffic and others |
| [signalk-target-fusion](https://github.com/dirkwa/signalk-target-fusion) | Target Fusion | Matches radar and camera targets to AIS |
| [signalk-buddylist-plugin](https://github.com/sbender9/signalk-buddylist-plugin) | Buddy List | Keeps a list of boats you know |
| [@marineyachtradar/signalk-plugin](https://github.com/MarineYachtRadar/mayara-server-signalk-plugin) | MaYaRa Radar | Connects radar through a MaYaRa server |

## Weather and tides

| Plugin | Name | Short line |
| --- | --- | --- |
| [@signalk/open-meteo-provider](https://github.com/SignalK/openmeteo-provider-plugin) | Open-Meteo | Weather forecasts from Open-Meteo |
| [signalk-virtual-weather-sensors](https://github.com/NearlCrews/signalk-virtual-weather-sensors) | Virtual Weather Sensors | Online weather as if from your own sensors |
| [signalk-tides](https://github.com/openwatersio/signalk-tides) | Tides | Tide predictions for where you are |
| [signalk-basic-tide-widgets](https://github.com/joelkoz/signalk-basic-tide-widgets) | Basic Tide Widgets | Tides on your chart plotter |
| [signalk-rainviewer-charts](https://github.com/Tominouu/signalk-rainviewer-charts) | RainViewer | Live rain radar on your chart |
| [signalk-wind-flow](https://github.com/Tominouu/signalk-wind-flow) | Wind Flow | Animated wind over your chart |
| [signalk-weather-map](https://github.com/macjl/signalk-weather-map) | Weather Map | Wind and forecasts on a globe |
| [signalk-grib-downloader](https://github.com/macjl/signalk-grib-downloader) | GRIB Downloader | Downloads GRIB forecasts |
| [signalk-weather-router-plus](https://github.com/motamman/signalk-weather-router-plus) | Weather Router Plus | Plans ocean routes around the weather |
| [signalk-windy-apiv2](https://github.com/Peter-Petrik/signalk-windy-apiv2) | Windy Reporter | Sends your weather readings to Windy.com |

## Instruments and displays

| Plugin | Name | Short line |
| --- | --- | --- |
| [@mxtommy/kip](https://github.com/mxtommy/Kip) | KIP | Build your own instrument screens |
| [@halos-org/skip](https://github.com/halos-org/skip) | Skip | Instrument screens, based on KIP |
| [@signalk/instrumentpanel](https://github.com/SignalK/instrumentpanel) | Instrument Panel | Simple instruments you can arrange |
| [ocearo-ui](https://github.com/laborima/ocearo-ui) | Ocean Robot | 3D view of your boat, the sea and traffic |
| [signalk-instrument-widgets](https://github.com/joelkoz/signalk-instrument-widgets) | Instrument Widgets | Gauges and switches on your chart |
| [signalk-history-widgets](https://github.com/dirkwa/signalk-history-widgets) | History Widgets | History, tanks and depth on your chart plotter |
| [@meri-imperiumi/signalk-status-tiles](https://github.com/meri-imperiumi/signalk-status-tiles) | Status Tiles | A small grid of what matters right now |
| [@signalk/app-dock](https://github.com/SignalK/app-dock) | App Dock | Switch between apps on a touch screen |
| [signalk-app-launcher](https://github.com/Colug0/signalk-app-launcher) | App Launcher | A phone-friendly start page for your apps |
| [signalk-navico-embedder](https://github.com/lukeescude/signalk-navico-embedder) | Navico MFD Embedder | Opens apps on B&G and Navico displays |
| [signalk-espos-manager](https://github.com/signalk-espOS/signalk-espos-manager) | espOS Manager | Sets up and updates espOS displays |
| [signalk-esphelm](https://github.com/batuakan/ESPHelm) | ESPHelm | Sets up small ESP32 displays |
| [@rhizomatics/signalk-einklabel-plugin](https://github.com/rhizomatics/signalk-einklabel-plugin) | eInk Label Displays | Shows boat data on eInk labels |

## Sailing and steering

| Plugin | Name | Short line |
| --- | --- | --- |
| [@signalk/signalk-autopilot](https://github.com/SignalK/signalk-autopilot) | Autopilot | Controls your autopilot |
| [signalk-pypilot-newui](https://github.com/Aitonos/signalk-pypilot-newui) | PyPilot New-UI | Controls a pypilot autopilot |
| [signalk-autopilot-furuno](https://github.com/dirkwa/signalk-autopilot-furuno) | Furuno NavPilot | Controls a Furuno NavPilot autopilot |
| [signalk-polar-management](https://github.com/Asw1n/signalk-polar-management) | Polar Management | Stores your boat's polars |
| [signalk-polar-performance-plugin](https://github.com/htool/signalk-polar-performance-plugin) | Polar Performance | Compares your speed to your polars |
| [@captnoliv/signalk-autopolar](https://github.com/CaptnOliv/signalk-autopolar) | Autopolar | Learns your boat's polars as you sail |
| [advancedwind](https://github.com/Asw1n/advancedwind) | Advanced Wind | True wind, corrected for your boat |
| [signalk-wind-calculations](https://github.com/joabakk/signalk-wind-calculations) | Wind Calculations | True wind, laylines and start line |
| [speedandcurrent](https://github.com/Asw1n/speedandcurrent) | Speed and Current | Corrects boat speed and works out current |
| [signalk-compass-calibrator](https://github.com/macjl/signalk-compass-calibrator) | Compass Calibrator | Learns your compass error and corrects it |

## Power, tanks and engines

| Plugin | Name | Short line |
| --- | --- | --- |
| [@signalk/vedirect-serial-usb](https://github.com/SignalK/vedirect-serial-usb) | Victron VE.Direct | Victron data over a VE.Direct USB cable |
| [signalk-venus-plugin](https://github.com/sbender9/signalk-venus-plugin) | Victron Venus | Connects a Victron GX system |
| [@rhizomatics/signalk-ble-sensors-plugin](https://github.com/rhizomatics/signalk-ble-sensors-plugin) | BLE Sensors | Bluetooth sensors such as RuuviTag |
| [bt-sensors-plugin-sk](https://github.com/naugehyde/bt-sensors-plugin-sk) | Bluetooth Sensors | Connects many kinds of Bluetooth sensor |
| [signalk-rec-bms](https://github.com/ofernander/signalk-rec-bms) | REC BMS | Battery data from a REC BMS |
| [@rhizomatics/signalk-bluetti-plugin](https://github.com/rhizomatics/signalk-bluetti-plugin) | Bluetti | Monitors Bluetti power stations |
| [@meri-imperiumi/signalk-energy-predictor](https://github.com/meri-imperiumi/signalk-energy-predictor) | Energy Predictor | Predicts how your batteries will hold up |
| [signalk-usage](https://github.com/ofernander/signalk-usage) | Usage | Tracks how much power and water you use |
| [signalk-engine-hours](https://github.com/KEGustafsson/signalk-engine-hours) | Engine Hours | Keeps count of engine hours |
| [odb2-to-signalk](https://github.com/OpenFairWind/obd2-to-signalk) | OBD2 | Reads engine data over OBD2 |
| [signalk-alpicool](https://github.com/dennismilton/signalk-alpicool) | Alpicool | Controls an Alpicool portable fridge |
| [signalk-maintenance-tracker](https://github.com/hoeken/signalk-maintenance-tracker) | Maintenance Tracker | Reminds you when maintenance is due |

## Logbook and tracking

| Plugin | Name | Short line |
| --- | --- | --- |
| [@meri-imperiumi/signalk-logbook](https://github.com/meri-imperiumi/signalk-logbook) | Logbook | Semi-automatic logbook |
| [signalk-nmea0183-logger](https://github.com/mendelams/signalk-nmea0183-logger) | Sailing Log & Analysis | Records your voyages and how you sailed |
| [signalk-saillogger](https://github.com/Saillogger/signalk-saillogger) | Saillogger | Automatic logbook and remote monitoring |
| [signalk-postgsail](https://github.com/xbgmsharp/signalk-postgsail) | PostgSail | Logs your sails and watches your boat remotely |
| [signalk-wakelogger](https://github.com/nerdynigel/signalk-wakelogger) | Wake Logger | Live tracking and trip history |
| [@noforeignland/signalk-to-noforeignland](https://github.com/noforeignland/nfl-signalk) | Noforeignland | Shares your track on noforeignland.com |
| [@meri-imperiumi/signalk-autostate](https://github.com/meri-imperiumi/signalk-autostate) | Automatic Vessel State | Knows if you're sailing, motoring or anchored |
| [signalk-watch-schedule](https://github.com/hoeken/signalk-watch-schedule) | Watch Schedule | Plans who's on watch |
| [signalk-stowage-mgmt](https://github.com/BoatHacks/signalk-stowage-mgmt) | Stowage Management | Remembers where everything is stowed |

## Alerts and automation

| Plugin | Name | Short line |
| --- | --- | --- |
| [signalk-alert-center](https://github.com/arodus/signalk-alert-center) | Alert Center | Sends alerts to your phone and keeps a history |
| [signalk-notification-player](https://github.com/davidsanner/signalk-notification-player) | Notification Player | Plays and speaks alerts out loud |
| [signalk-rules](https://github.com/dirkwa/signalk-rules) | Rules | When this happens, do that |
| [signalk-automation-plugin](https://github.com/htool/signalk-automation-plugin) | Automations | Automations like Home Assistant's |
| [@signalk/signalk-node-red](https://github.com/SignalK/signalk-node-red) | Node-RED | Build automations by connecting blocks |
| [signalk-control-panel-plugin](https://github.com/htool/signalk-control-panel-plugin) | Control Panel | A panel of buttons for your switches |
| [signalk-wyoming](https://github.com/hoeken/signalk-wyoming) | Voice | Talk to your boat and hear it answer |
| [@meri-imperiumi/signalk-meshtastic](https://github.com/meri-imperiumi/signalk-meshtastic) | Meshtastic | Connects a Meshtastic radio network |
| [signalk-onvif-camera](https://github.com/KEGustafsson/signalk-onvif-camera) | ONVIF Camera | Connects ONVIF cameras |
| [signalk-unifi-protect](https://github.com/dirkwa/signalk-unifi-protect) | UniFi Protect | Motion alerts from UniFi cameras |

## Connections and tools

| Plugin | Name | Short line |
| --- | --- | --- |
| [signalk-to-influxdb2](https://www.npmjs.com/package/signalk-to-influxdb2) | InfluxDB 2 | Saves boat data to InfluxDB |
| [signalk-to-nmea2000](https://github.com/SignalK/signalk-to-nmea2000) | NMEA 2000 Output | Sends Signal K data to NMEA 2000 |
| [@signalk/signalk-to-nmea0183](https://github.com/SignalK/signalk-to-nmea0183) | NMEA 0183 Output | Sends Signal K data to NMEA 0183 |
| [signalk-to-boating](https://github.com/OpenFairWind/signalk-to-boating) | Garmin Boating | Sends GPS, depth and AIS to Garmin Boating |
| [signalk-derived-data](https://github.com/SignalK/signalk-derived-data) | Derived Data | Calculates values from your data |
| [signalk-questdb](https://github.com/dirkwa/signalk-questdb) | QuestDB | Keeps a history of your boat's data |
"""#
