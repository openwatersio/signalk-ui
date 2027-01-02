# Dashboard templates: research and proposal

What ready-made dashboards do marine displays ship, and what belongs on one for each situation? A template is a ready-made dashboard. The code and specs say "preset".

- **Examined:** makers' manuals and source, the Signal K schema, and [one cruising boat](#the-boat-that-was-read) over its Signal K server, on 2026-12-27. Where sun, moon and battery power come from was read by 2026-12-28.
- **Versions:** signalk-server 2.37.0 on the boat, and this UI at `263e3b5d`. The commits of the branches with the Switch and the Graph weren't recorded.
- **Informs:** [the widget spec's open decisions](../../specs/widgets.md#open-decisions)

**How to read the claims.** "Read" means it was read in a manual, in source, in the Signal K schema or on the boat. "Inferred" marks a judgment. Template names are placeholders: each is the plain word for the activity. "The boat" and "this boat" are the one that was read.

## Summary

- **15 templates**, one for each situation. A boat is offered only those it has data for.
- **The makers agree on the shape.** One large instrument or number, three to nine smaller ones around it, and a separate page for each activity. Raymarine loads a different set of pages for sailing, cruising and fishing.
- **One new instrument matters most:** a compass that carries heading, course, wind, target and current. Every maker whose sailing pages were read builds them around one.
- **Four templates need no new kind of widget** once templates can place things: Docking, Tanks and a plainer Home, and a smaller Fishing, which uses the Graph.
- **On this boat today** Home, Underway, Docking, Fishing, Power and Tanks have nearly all their data. Engines and Start line have none. Sailing, Racing and Weather each miss one thing that matters: true wind, polars, a barometer.

### Order to build

Inferred, from what each needs and how many boats have the data.

| Step | Templates | Waits for |
| --- | --- | --- |
| 1 | Docking, Tanks, Home, Underway | Templates that place things. Underway keeps numbers until the compass exists |
| 2 | At anchor, Away, Fishing, Power without its diagram | Graph, text, time, phone sizes |
| 3 | Sailing, Night watch, Motoring | Compass |
| 4 | Weather, Power with its diagram, Engines with more on each | Content, flow |
| 5 | Racing, Start line | Race plugins, buttons |

## What exists today

Read at `263e3b5d`, and on the branches that added the Switch and the Graph.

- **Widgets at `263e3b5d`:** Number, Level, Gauge, Battery, Tank, Engine, Solar charger, Charger, Alternator. An app is an icon or a pane.
- **Widgets on the branches:** Switch and Graph.
- **Fields:** a widget at `263e3b5d` can show `number`, `level` and `gauge`. The spec also names `graph`, `state`, `text`, `light`, `switch`, `slider`, `choice`, `button` and `drawing`.
- **Grid:** 24 by 16, smallest widget three by three, a pane at least six by five. A phone has four columns and sizes from `1x1` to `2x2`. A dashboard with a pane fills a phone with it and puts the rest in a panel.

| Template today | Has | There at first |
| --- | --- | --- |
| Home | Speed, course, wind speed, depth, all as numbers, then every app | Yes |
| Underway | A chart pane, then speed, depth, wind speed and course as numbers | Yes |
| Electrical | A widget for each battery, solar charger, charger and alternator | When reported |
| Tanks | A widget for each tank, fuel first | When reported |
| Engines | A widget for each engine | When reported |
| Sailing | Up to twelve numbers of one size: wind, speed, heading, progress to windward, depth | Offered |

What this means for the proposal:

- **Nothing on Sailing is bigger than anything else,** and no wind angle has a dial. It is the template furthest from what the makers ship.
- **Templates give an order and not places,** so they are packed.
- **Depth prefers `belowTransducer`.** Below the keel is the number that keeps a boat off the bottom, so it should come first where it is reported.
- **There is no inverter widget,** though the home spec lists inverters under Electrical.

## Signal K's data

Read in the [schema](https://github.com/SignalK/specification/tree/master/schemas/groups). Counts are of values found by walking each group, with nested objects counted once. How common a value is on real boats is inferred, from what sensors and gateways usually send and from this boat.

| Group | Values | Common | Sometimes | Rare |
| --- | --- | --- | --- | --- |
| `navigation` | 70 | `position`, `speedOverGround` (m/s), `courseOverGroundTrue` (rad), `headingMagnetic`, `datetime`, `gnss.*` | `headingTrue`, `speedThroughWater`, `log`, `trip.log`, `attitude`, `rateOfTurn`, `courseRhumbline.*`, `anchor.*` and `state` with a plugin | `racing.*`, `closestApproach`, `leewayAngle`, `maneuver`, `destination` |
| `environment` | 53 | `depth.belowTransducer` (m), `wind.angleApparent` (rad), `wind.speedApparent` (m/s), `water.temperature` (K) | `depth.belowKeel`, `wind.speedTrue`, `wind.angleTrueWater`, `wind.directionTrue`, `outside.pressure` (Pa), `outside.temperature`, `inside.*`, `tide.*`, `current` | `heave`, `water.salinity`, `outside.illuminance`, `airDensity` |
| `electrical` | 148 | `batteries.*.voltage`, `.current` | `batteries.*.capacity.stateOfCharge` (ratio), `.timeRemaining` (s), `solar.*.panelPower` (W), `.yieldToday` (J), `chargers.*`, `inverters.*` | `ac.*.phase.*`, `alternators.*`, `batteries.*.capacity.stateOfHealth`, warning limits |
| `propulsion` | 29 | `revolutions` (Hz) where an engine is connected | `coolantTemperature`, `oilPressure`, `alternatorVoltage`, `runTime`, `fuel.rate` (m³/s), `transmission.gear`, `engineLoad` | `exhaustTemperature`, `boostPressure`, `drive.*`, `engineTorque` |
| `tanks` | 81, nine fluids | `fuel.*.currentLevel`, `freshWater.*.currentLevel` (ratio) | `capacity` (m³), `wasteWater`, `blackWater` | `currentVolume`, `pressure`, `temperature`, `liveWell`, `baitWell`, `ballast`, `gas` |
| `steering` | 15 | `rudderAngle` (rad) with an autopilot | `autopilot.state`, `.target.*` | gain, limits, dead zone |
| `performance` | 24 | none | `velocityMadeGood`, `velocityMadeGoodToWaypoint` | `polarSpeed`, `polarSpeedRatio`, `targetAngle`, `beatAngle`, `gybeAngle`, all from a polar plugin |
| `sails` | 13 | none | none | `inventory.*`, `area.*`, typed in by hand |
| `design` | 12 | `length`, `beam`, `draft`, `airHeight` | | `keel`, `displacement`, `rigging` |
| `communication`, `sensors` | 8, 6 | `callsignVhf` | antenna offsets | the rest. None belongs on a dashboard |
| `notifications` | one shape | Alarms from zones and plugins | Man overboard, anchor | |

**Metadata.** Every value can carry `units`, `displayName`, `shortName`, `zones`, `displayScale` and `timeout` ([metadata](https://github.com/SignalK/specification/blob/master/mdbook/src/data_model_metadata.md)). Zones have six states: nominal, normal, alert, warn, alarm, emergency. A template cannot count on either zones or a range, and this boat shows why: two of its 525 paths have zones and none has a `displayScale`.

**Values a template needs that a plugin works out:**

- True wind, depth below keel, current, progress to windward: [signalk-derived-data](https://github.com/SignalK/signalk-derived-data).
- Time to go, distance, cross track error, arrival: [course-provider](https://www.npmjs.com/package/@signalk/course-provider), under `navigation.course.calcValues`.
- Targets from polars: [signalk-polar-performance-plugin](https://www.npmjs.com/package/signalk-polar-performance-plugin), or another.
- Start timer, line, time to burn: [signalk-racer](https://github.com/gregw/signalk-racer).
- Times of sunrise and sunset, and the moon, under `environment.sunlight.times` and `environment.moon`: [signalk-derived-data](https://github.com/SignalK/signalk-derived-data). The schema has neither.
- Closest approach: [collision-alerts](https://www.npmjs.com/package/@signalk/collision-alerts), as notifications.
- Past values: the [History API](https://github.com/SignalK/signalk-server/blob/master/docs/develop/rest-api/history_api.md). Forecasts: the [Weather API](https://github.com/SignalK/signalk-server/blob/master/docs/develop/rest-api/weather_api.md).

### What Signal K lacks

- **Shore power.** No path says whether it is connected. `electrical.ac.*` can hold a shore bus, by convention only.
- **Bilge.** No path for water, a pump running, or how often it ran.
- **DC loads and totals.** No path for the whole boat's solar, loads or consumption.
- **Battery power.** The schema has a battery's voltage and current, and no `power`.
- **Energy flow.** `associatedBus` names what a device is wired to and is seldom set (inferred).
- **Time to burn, line bias, boat speed at the line.** The spec's `navigation.racing` stops at distance, time to start and laylines.
- **Range and economy** over the ground. The fuel paths are rates of flow.

## The boat that was read

Read with GET requests on port 3000, server 2.37.0. 525 paths, of which about 160 are AIS receiver statistics.

| Area | Has | Lacks |
| --- | --- | --- |
| Navigation | Speed over ground and through water, course, heading, attitude, rate of turn, rudder, autopilot state and target, trip log, two GPS receivers | An active route when read |
| Wind | Apparent angle and speed, direction, wind over ground | True wind speed and angle. Last recorded 2026-05-07 |
| Depth | Below transducer, surface and chart datum, draft | Below keel, never recorded this year |
| Power | House battery with charge and time left, three solar chargers, two inverter chargers, DC loads, two relays, a bank of 28 circuits | A starter battery, a named shore input |
| Tanks | Two fuel, two water, with capacity | Waste, gas |
| Engines | Nothing | Everything under `propulsion` |
| Weather | Sea temperature, tide, current, sun and moon, a forecast | A barometer, air temperature and humidity of its own |
| Safety | Anchor plugins, AIS (50 vessels known) | Bilge, smoke, closest approach |
| History | `signalk-to-influxdb2`, a year back | |

**Zones:** house battery voltage and charge only. So no depth, wind, tank or temperature turns a color on this boat, whatever the template.

**Circuits:** the 28 take no write according to their metadata, and have no names. They cannot be switches or lamps anyone would recognize yet.

## What the makers ship

| Maker | Default pages | Biggest on each | Forms used |
| --- | --- | --- | --- |
| Raymarine Axiom | Engines, Electric propulsion, Sailing, Race start, Navigation, Rolling road, Fuel, Tanks, Bidata, Single data. Sailing and Race start only for a sailing boat ([Axiom default pages](https://docs.raymarine.com/81406/en-US/latest/DefaultDataPages-C4F61261.html)) | A dial that cannot be removed: engine, compass ([Axiom engine page](https://docs.raymarine.com/81406/en-US/latest/EnginePage-C4F6746E.html), [Axiom navigation page](https://docs.raymarine.com/81406/en-US/latest/NavigationPage-C4F64734.html)). Numbers at the sides | Dials, a track view, a fuel dial, tank pictures with a percent, two or one large numbers |
| Raymarine Alpha | Set by activity. Sailing: zoomed wind, wind plus data, pre-start, SailPoint, compass, engine, true wind graph. Fishing: navigation, multi-data, compass, power, engine ([Alpha default pages](https://docs.raymarine.com/81415/en-US/latest/DefaultDataPages-4D0958C0.html)) | One enlarged widget with three to nine others ([Alpha sailing presets](https://docs.raymarine.com/81415/en-US/latest/SailingPreset-1E12ED3F.html), [Alpha fishing presets](https://docs.raymarine.com/81415/en-US/latest/FishingPreset-1E12EF9F.html), [Alpha navigation presets](https://docs.raymarine.com/81415/en-US/latest/NavigationPreset-1E12EB56.html)) | Zoomed wind dial, 3D compass, crosshair steering, graphs, digits |
| B&G H5000 | Sail Steer, Speed and depth, Wind plot, Start line, Depth history, Highway, Tide, Autopilot ([H5000 manual](https://defender.ca/assets/pdf/b-g/h5000_om_en_988-10630-003_w.pdf)) | One composite, or two stacked numbers | Wind and course around the boat, histograms, a line drawing, a highway, speed trend bar |
| B&G Zeus 3S | SailSteer, Race, Time plot, Wind plot, and Vessel, Navigation and Angler dashboards ([Zeus 3S manual](https://cozicotyxmabvebwegjc.supabase.co/storage/v1/object/public/product-downloads/zeus3s/zeus-s-operator-manual-cf26a2.pdf)) | SailSteer: everything relative to the bow | Laylines, wind mark that turns green on target, line with a red or green favored end, plots with a mean |
| B&G Nemesis | Upwind, Reaching, Downwind and Pre-start, chosen by point of sail ([Nemesis launch release](https://panbo.com/bg-launches-new-nemesis-sailing-display/)) | Not verified. The manual was not reached | Gauges, SailSteer, tanks, histograms, cameras (a press release) |
| Garmin GPSMAP | Gauges: Vessel, Engines, Fuel, Wind, Trip. SmartModes such as Cruising, Docking and Sail Racing ([GPSMAP x3 manual](https://www8.garmin.com/manuals/webhelp/GUID-3E67C80C-0812-4EEC-BC60-699751B9CF6F/EN-US/GPSMAP_x3_OM_EN-US.pdf)) | Start guidance and timer lead Sail Racing | Dials, a close-hauled gauge with two scales, graphs of 10 minutes by default, a wind rose on the chart |
| Garmin GNX 20, 120 | Profiles. Powerboat: speed, course, depth, waypoint, sea temperature. Sail cruise: true wind, speed, course, waypoint, depth. Sail race: speed, true wind, heading, waypoint ([GNX 20/21 manual](https://static.garmin.com/pumac/GNX_20_21_OM_EN.pdf)) | One to three numbers on a page | Numbers and small graphs |
| Simrad | Ready-made dashboards that can be cloned and not edited ([Simrad Instruments guide](https://cdn.shopify.com/s/files/1/0829/4822/7352/files/INSTRUMENTS_AG_EN.pdf)) | Not described | Analog, digital and bar gauges |
| Furuno TZtouch3 | A sailing and a cruising display, swiped between ([TZtouch3 guide](https://www.tsourosmarine.gr/img/cms/various/tzt9f_12f_16f_19f_operators_guide.pdf)) | Not described in the text | Graphic and digital, in three sizes |
| Victron | Brief, Overview, Levels, and Boat for electric drive ([Cerbo GX manual](https://www.victronenergy.com/media/pg/Cerbo_GX/en/the-user-interface.html)) | Brief: a ring of levels with charge in the middle. Sources left, loads right | Rings, side arcs, connected tiles, upright tanks |
| Maretron N2KView | Alerts first, always. Then Engines, DC, AC, Navigation, Environment, Tanks, Miscellaneous ([N2KView manual](https://www.maretron.com/support/manuals/N2KView%20User%20Manual%206.3.0.html)) | Not described | Gauges on a grid 16 squares tall |
| Yacht Devices | Course and wind dials with bars; twin engines; position, weather and a depth graph; an empty page; autopilot ([Yacht Devices Web Gauges](https://yachtd.com/products/web_gauges.html)) | Two dials | Dials, text bars, one graph |
| Skip | One page with speed, depth, course, engine, wind steer, fuel, coolant, heel, battery, solar and barometer, and an Environment page of graphs ([Skip default dashboards](https://github.com/halos-org/skip/blob/main/src/default-config/config.blank.dashboard.ts)) | Not checked on screen | Dials, bars, graphs, wind steer |
| KIP | Opens on a tutorial (read in its default configuration) |  | Has wind steer, race timer and start line widgets to add |
| Orca | A bar over the chart. Panels made by hand, with examples for nearshore, approach and racing ([Orca instrument panels](https://getorca.com/blog/instrument-panels/)) | A wind rose, or three numbers for an approach | Rose, numbers, small time plots |

**What to take from it:**

- **Activity decides the page.** Raymarine, Garmin, B&G and Furuno all split sailing from cruising. None asks one page to serve both.
- **One thing is big.** Alpha describes nearly every page as one enlarged widget and a count of others.
- **Wind, heading and course share one dial.** Angles that are read against each other belong on one drawing.
- **Speed and depth are digits,** nearly everywhere. Dials are for revolutions and angles.
- **Graphs are for wind, depth, sea temperature and pressure,** from 5 minutes to an hour for steering. A day or a week is for battery and weather (inferred).
- **Levels are upright pictures with a percent.**
- **Power reads left to right:** in, stored, out.

## Templates

In each table, 1 is biggest, 2 is secondary and 3 is only glanced at. Tablet sketches are drawn on the 24 by 16 grid, three characters to a column and one line to a row, and every one fits it without overlap. Phone sketches are on four columns, and use the larger phone sizes proposed below. "As on Home" for depth means below keel, else below surface, else below transducer.

### 1. Home

**For:** Anyone aboard, on any boat, before anyone has set anything up. On a wall tablet or a phone, in port and under way.

The layout stays the same at the dock and under way. Speed and course read near zero in port, which is why they are in the second row.

| Rank | Value | Paths | Form | Why |
| --- | --- | --- | --- | --- |
| 1 | House battery | `electrical.batteries.*`: `capacity.stateOfCharge`, `capacity.timeRemaining`, `current` | Battery widget, charge biggest | Charge is what the center of Victron's Brief page shows ([Cerbo GX manual](https://www.victronenergy.com/media/pg/Cerbo_GX/en/the-user-interface.html)) |
| 1 | Wind | `environment.wind.speedApparent` | Number | On the starter page of [Yacht Devices Web Gauges](https://yachtd.com/products/web_gauges.html) and in [Skip default dashboards](https://github.com/halos-org/skip/blob/main/src/default-config/config.blank.dashboard.ts) |
| 1 | Depth | `environment.depth.belowKeel`, else `belowSurface`, else `belowTransducer` | Number | Speed and depth are the default pair on the [Axiom bidata page](https://docs.raymarine.com/81406/en-US/latest/BidataAndSingleDataPages-C69994A9.html) |
| 2 | Speed, course | `navigation.speedOverGround`, `courseOverGroundTrue` | Number | Same |
| 2 | Every tank | `tanks.*.*.currentLevel` | One tile with a bar for each tank | Victron puts up to four levels around its Brief ring ([Cerbo GX manual](https://www.victronenergy.com/media/pg/Cerbo_GX/en/the-user-interface.html)) |
| 3 | Apps |  | Icons | What Home does today |

Tablet, landscape:

```
+-----------------------+-----------------------+-----------------------+
| House battery         | Wind                  | Depth                 |
| charge, time left,    | speed                 |                       |
| current               |                       |                       |
|                       |                       |                       |
|                       |                       |                       |
+-----------------+-----+-----------+-----------+-----------------------+
| Speed           | Course          | Tanks                             |
|                 |                 | a bar for each                    |
|                 |                 |                                   |
+-----------------+-----------------+-----------------------------------+
| Apps                                                                  |
|                                                                       |
|                                                                       |
|                                                                       |
|                                                                       |
+-----------------------------------------------------------------------+
```

Phone, portrait:

```
+-------------------+-------------------+
| House battery     | Wind              |
|                   |                   |
|                   +-------------------+
|                   | Depth             |
|                   |                   |
+---------+---------+-------------------+
| Speed   | Course  | Tanks             |
|         |         |                   |
+---------+---------+---------+---------+
| App     | App     | App     | App     |
|         |         |         |         |
+---------+---------+---------+---------+
```

**Missing values:** Nothing is essential. Each missing value gives its place to the next, and a boat that reports nothing shows its apps. A row whose values are all missing goes, and the rows under it move up.

**On this boat today:** All of it. The time left is reported.

### 2. Underway

**For:** Someone steering or navigating with a chart, sail or power.

| Rank | Value | Paths | Form | Why |
| --- | --- | --- | --- | --- |
| 1 | Chart | An installed chart app | Pane, two thirds | Every plotter maker is chart first. Orca kept instruments to a bar over the chart until users asked for a full page ([Orca instrument panels](https://getorca.com/blog/instrument-panels/)) |
| 1 | Speed | `navigation.speedOverGround` | Number | In all three [GNX 20/21 manual](https://static.garmin.com/pumac/GNX_20_21_OM_EN.pdf) profiles |
| 1 | Depth | as on Home | Number | In the powerboat and cruising profiles of the [GNX 20/21 manual](https://static.garmin.com/pumac/GNX_20_21_OM_EN.pdf) |
| 2 | Wind, heading, course over ground | `environment.wind.angleApparent`, `speedApparent`, `navigation.headingTrue`, `courseOverGroundTrue` | Compass with wind | [Axiom navigation page](https://docs.raymarine.com/81406/en-US/latest/NavigationPage-C4F64734.html) draws heading, COG, wind, tide and rudder on one dial |
| 3 | Time and distance to the next point | `navigation.course.calcValues.timeToGo`, `.distance` | Time and number | ETA and distance are default items on the [Axiom navigation page](https://docs.raymarine.com/81406/en-US/latest/NavigationPage-C4F64734.html) |

Tablet, landscape:

```
+-----------------------------------------------+-----------------------+
| Chart                                         | Speed                 |
| (an app)                                      |                       |
|                                               |                       |
|                                               +-----------------------+
|                                               | Depth                 |
|                                               |                       |
|                                               |                       |
|                                               +-----------------------+
|                                               | Compass               |
|                                               | heading, course, wind |
|                                               |                       |
|                                               |                       |
|                                               +-----------------------+
|                                               | To next point         |
|                                               | time, distance        |
+-----------------------------------------------+-----------------------+
```

Phone, portrait:

```
+---------------------------------------+
|                                       |
|                                       |
|                                       |
|                                       |
| Chart (an app)                        |
|                                       |
|                                       |
|                                       |
|                                       |
+=======================================+
| Closed panel: Speed, Depth            |
| Compass: heading, course, wind        |
| To next point                         |
+---------------------------------------+
```

**Missing values:** The chart and speed are essential. With no chart app the compass takes the pane's place. With no route the last tile is trip distance (`navigation.trip.log`), or it goes.

**On this boat today:** Chart, speed, depth, heading, course and apparent wind. No route was active when read. Time and distance have been recorded on 15 days this year, so they come with a route.

### 3. Sailing

**For:** A cruising sailor on watch who sails by the instruments, in the cockpit or below.

| Rank | Value | Paths | Form | Why |
| --- | --- | --- | --- | --- |
| 1 | Apparent wind angle and speed | `environment.wind.angleApparent`, `speedApparent` | Compass with wind, boat upright in the middle | SailSteer puts all of it around the bow ([Zeus 3S manual](https://cozicotyxmabvebwegjc.supabase.co/storage/v1/object/public/product-downloads/zeus3s/zeus-s-operator-manual-cf26a2.pdf)). Wind gauge plus data is a default page ([Alpha default pages](https://docs.raymarine.com/81415/en-US/latest/DefaultDataPages-4D0958C0.html)) |
| 1 | Speed | `navigation.speedThroughWater`, else `speedOverGround` | Number | [H5000 manual](https://defender.ca/assets/pdf/b-g/h5000_om_en_988-10630-003_w.pdf) pairs speed and depth |
| 2 | Depth | as on Home | Number | Same |
| 2 | True wind speed | `environment.wind.speedTrue` | Number | First in the cruising profile of the [GNX 20/21 manual](https://static.garmin.com/pumac/GNX_20_21_OM_EN.pdf) |
| 2 | True wind over the last hour | `environment.wind.speedTrue`: average and max | Graph, two lines | Wind plot is a default page on the [H5000 manual](https://defender.ca/assets/pdf/b-g/h5000_om_en_988-10630-003_w.pdf). Average plus max shows gusts |
| 3 | Heel | `navigation.attitude#/roll` | Dial at its own size | Skip ships one ([Skip default dashboards](https://github.com/halos-org/skip/blob/main/src/default-config/config.blank.dashboard.ts)) |
| 3 | Rudder, current | `steering.rudderAngle`, `environment.current.setTrue`, `.drift` | On the compass | SailSteer shows both ([Zeus 3S manual](https://cozicotyxmabvebwegjc.supabase.co/storage/v1/object/public/product-downloads/zeus3s/zeus-s-operator-manual-cf26a2.pdf)) |

Tablet, landscape:

```
+-----------------------------------------+-----------------------------+
| Compass with wind                       | Speed                       |
| heading at the top, apparent and true   |                             |
| wind, course over ground, current,      |                             |
| rudder                                  |                             |
|                                         +-----------------------------+
|                                         | Depth                       |
|                                         |                             |
|                                         |                             |
|                                         +--------------+--------------+
|                                         | True wind    | Heel         |
|                                         |              |              |
|                                         +--------------+--------------+
|                                         | Wind, last hour             |
|                                         | average and max             |
|                                         |                             |
+-----------------------------------------+-----------------------------+
```

Phone, portrait:

```
+---------------------------------------+
| Compass with wind                     |
|                                       |
|                                       |
|                                       |
|                                       |
|                                       |
|                                       |
|                                       |
|                                       |
|                                       |
|                                       |
+-------------------+-------------------+
| Speed             | Depth             |
|                   |                   |
+-------------------+-------------------+
| True wind         | Heel              |
|                   |                   |
+-------------------+-------------------+
| Wind, last hour                       |
|                                       |
|                                       |
|                                       |
|                                       |
+---------------------------------------+
```

**Missing values:** Wind angle is essential. Without it this template is not offered. Without true wind the graph and number use `speedApparent`, and say so in their names. Heel, rudder and current drop out.

**On this boat today:** Compass, apparent wind, heading, course, current, rudder, speed, depth and heel. **True wind is missing.** The boat last recorded `speedTrue`, `angleTrueWater` and `performance.velocityMadeGood` on 2026-05-07. It has the three inputs [signalk-derived-data](https://github.com/SignalK/signalk-derived-data) needs, so this looks like a plugin setting (inferred).

### 4. Racing

**For:** A crew sailing the boat to its numbers, upwind and downwind. Often a display at the mast.

Upwind and downwind are one template. The values are the same, and the zoom follows the wind angle. Nemesis changes the whole dashboard by point of sail ([Nemesis launch release](https://panbo.com/bg-launches-new-nemesis-sailing-display/)), and that needs a dashboard that changes on its own, which is a later feature.

| Rank | Value | Paths | Form | Why |
| --- | --- | --- | --- | --- |
| 1 | Speed through the water | `navigation.speedThroughWater` | Number, as large as it goes | Boat speed leads the [H5000 manual](https://defender.ca/assets/pdf/b-g/h5000_om_en_988-10630-003_w.pdf) speed page |
| 1 | Speed against target | `performance.polarSpeedRatio`, `targetSpeed` | Number with a bar | SailPoint shows target speed and performance against the polar ([Alpha SailPoint](https://docs.raymarine.com/81415/en-US/latest/SailingCrosshair-2670BAC0.html)) |
| 1 | True wind angle against target | `environment.wind.angleTrueWater`, `performance.targetAngle` (`beatAngle`, `gybeAngle`) | Compass, zoomed to the angle in use, with a mark at the target | Zoomed wind is the first sailing default ([Alpha default pages](https://docs.raymarine.com/81415/en-US/latest/DefaultDataPages-4D0958C0.html)). Garmin has a close-hauled gauge with an upwind and a downwind scale ([GPSMAP x3 manual](https://www8.garmin.com/manuals/webhelp/GUID-3E67C80C-0812-4EEC-BC60-699751B9CF6F/EN-US/GPSMAP_x3_OM_EN-US.pdf)). SailSteer turns green on target ([Zeus 3S manual](https://cozicotyxmabvebwegjc.supabase.co/storage/v1/object/public/product-downloads/zeus3s/zeus-s-operator-manual-cf26a2.pdf)) |
| 2 | Progress to windward | `performance.velocityMadeGood` | Number | The target notches on Raymarine's dial exist to maximize it ([Axiom race start page](https://docs.raymarine.com/81406/en-US/latest/RaceStartPage-C5153A35.html)) |
| 2 | Wind direction over time | `environment.wind.directionTrue` | Graph with its mean, 5 to 60 minutes | Shows shifts. [H5000 manual](https://defender.ca/assets/pdf/b-g/h5000_om_en_988-10630-003_w.pdf) and [Zeus 3S manual](https://cozicotyxmabvebwegjc.supabase.co/storage/v1/object/public/product-downloads/zeus3s/zeus-s-operator-manual-cf26a2.pdf) both do this |
| 3 | Laylines | `navigation.racing.layline.*`, or from the target angles | On the compass | SailSteer, Garmin and Raymarine all draw them |
| 3 | Heel | `navigation.attitude#/roll` | Number |  |

Tablet, landscape:

```
+-----------------------------------+-----------------+-----------------+
| Compass, zoomed                   | Boat speed      | Percent of      |
| wind angle, target angle,         |                 | target speed    |
| laylines                          |                 |                 |
|                                   |                 |                 |
|                                   |                 |                 |
|                                   +-----------------+-----------------+
|                                   | True wind angle | Progress to     |
|                                   |                 | windward        |
|                                   |                 |                 |
|                                   |                 |                 |
|                                   |                 |                 |
+-----------------------------------+-----------------+-----------------+
| Wind direction, last 30 minutes, with its mean                        |
|                                                                       |
|                                                                       |
+-----------------------------------------------------------------------+
```

Phone, portrait:

```
+---------------------------------------+
| Compass, zoomed                       |
|                                       |
|                                       |
|                                       |
|                                       |
|                                       |
|                                       |
|                                       |
|                                       |
|                                       |
|                                       |
+-------------------+-------------------+
| Boat speed        | Percent of target |
|                   |                   |
|                   |                   |
|                   |                   |
|                   |                   |
+-------------------+-------------------+
| True wind angle   | To windward       |
|                   |                   |
+-------------------+-------------------+
| Wind direction                        |
|                                       |
|                                       |
|                                       |
|                                       |
+---------------------------------------+
```

**Missing values:** Speed through water and wind angle are essential. Without polars, percent of target drops out and the target mark uses fixed angles, as Raymarine does when sail performance is not set ([Axiom race start page](https://docs.raymarine.com/81406/en-US/latest/RaceStartPage-C5153A35.html)). Without true wind the compass shows apparent.

**On this boat today:** Little of it. Boat speed, apparent wind and heel work. True wind, targets and polars are absent, and no polar or race plugin was in the paths. Wind direction is reported and can be graphed, but it probably comes from wind over the ground, since true wind is missing (inferred).

### 5. Start line

**For:** The same crew, for ten minutes before the gun.

| Rank | Value | Paths | Form | Why |
| --- | --- | --- | --- | --- |
| 1 | Time to the start | `navigation.racing.timeToStart` | Countdown, biggest thing on the screen | The race timer is the enlarged widget on the Alpha pre-start page ([Alpha sailing presets](https://docs.raymarine.com/81415/en-US/latest/SailingPreset-1E12ED3F.html)) |
| 1 | Distance to the line | `navigation.racing.distanceStartline` | Number | On [H5000 manual](https://defender.ca/assets/pdf/b-g/h5000_om_en_988-10630-003_w.pdf), [Zeus 3S manual](https://cozicotyxmabvebwegjc.supabase.co/storage/v1/object/public/product-downloads/zeus3s/zeus-s-operator-manual-cf26a2.pdf) and [Axiom race start page](https://docs.raymarine.com/81406/en-US/latest/RaceStartPage-C5153A35.html) |
| 1 | Time to burn | `navigation.racing.timeToBurn` (plugin path) | Time | [Axiom race start page](https://docs.raymarine.com/81406/en-US/latest/RaceStartPage-C5153A35.html) |
| 2 | The line, its favored end and the boat | `navigation.racing.startLinePort`, `startLineStb`, `stbLineBias` (plugin path) | Drawing of the line | All four makers draw it. [H5000 manual](https://defender.ca/assets/pdf/b-g/h5000_om_en_988-10630-003_w.pdf) adds distance to each end, and Garmin draws where the boat will be at the gun ([GPSMAP x3 manual](https://www8.garmin.com/manuals/webhelp/GUID-3E67C80C-0812-4EEC-BC60-699751B9CF6F/EN-US/GPSMAP_x3_OM_EN-US.pdf)) |
| 3 | Speed, wind direction | `navigation.speedOverGround`, `environment.wind.directionTrue` | Number |  |

Tablet, landscape:

```
+-----------------------------------+-----------------------------------+
| Time to the start                 | Distance to the line              |
|                                   |                                   |
|                                   |                                   |
|                                   |                                   |
|                                   |                                   |
+-----------------------------------+-----------+-----------------------+
| The line                                      | Time to burn          |
| both ends, favored end, boat, wind            |                       |
|                                               |                       |
|                                               +-----------------------+
|                                               | Speed                 |
|                                               |                       |
|                                               +-----------------------+
|                                               | Wind direction        |
|                                               |                       |
+-----------------------------------------------+-----------------------+
```

Phone, portrait:

```
+---------------------------------------+
| Time to the start                     |
|                                       |
|                                       |
|                                       |
|                                       |
+-------------------+-------------------+
| Distance to line  | Time to burn      |
|                   |                   |
+-------------------+-------------------+
| The line                              |
|                                       |
|                                       |
|                                       |
|                                       |
|                                       |
|                                       |
|                                       |
+-------------------+-------------------+
| Speed             | Wind direction    |
|                   |                   |
+-------------------+-------------------+
```

**Missing values:** A race plugin such as [signalk-racer](https://github.com/gregw/signalk-racer) is essential, because the line and timer live there. Without it the template is not offered.

**On this boat today:** None of it. The boat reports no `navigation.racing` path.

### 6. Motoring

**For:** The helm of a trawler, motor cruiser or sailboat under engine.

| Rank | Value | Paths | Form | Why |
| --- | --- | --- | --- | --- |
| 1 | Speed | `navigation.speedOverGround` | Number | In the powerboat profile of the [GNX 20/21 manual](https://static.garmin.com/pumac/GNX_20_21_OM_EN.pdf) |
| 1 | Depth | as on Home | Number | Same |
| 1 | Each engine | `propulsion.*`: `revolutions`, `coolantTemperature`, `oilPressure`, `transmission.gear` | Engine widget, dial biggest | The [Axiom engine page](https://docs.raymarine.com/81406/en-US/latest/EnginePage-C4F6746E.html) centers the dial and adds SOG and fuel. The [Alpha engine presets](https://docs.raymarine.com/81415/en-US/latest/EnginePagePreset-1E12F494.html) do the same |
| 2 | Steering to the next point | `navigation.course.calcValues.crossTrackError`, `.bearingTrue`, `navigation.courseOverGroundTrue` | Track line with the boat on it | The [Axiom rolling road](https://docs.raymarine.com/81406/en-US/latest/RollingRoadPage-C4F655AA.html) is a default page, and so is Highway on the [H5000 manual](https://defender.ca/assets/pdf/b-g/h5000_om_en_988-10630-003_w.pdf) |
| 2 | Fuel | `tanks.fuel.*.currentLevel` | Bars | [Axiom fuel page](https://docs.raymarine.com/81406/en-US/latest/FuelPage-C6997650.html) |
| 2 | Fuel burned, and distance it allows | `propulsion.*.fuel.rate`, with speed and fuel left | Number | Flow, distance to empty and economy are what the [Axiom fuel page](https://docs.raymarine.com/81406/en-US/latest/FuelPage-C6997650.html) shows |
| 3 | Time to the next point, rudder | `navigation.course.calcValues.timeToGo`, `steering.rudderAngle` | Time, dial | [Axiom navigation page](https://docs.raymarine.com/81406/en-US/latest/NavigationPage-C4F64734.html) |

Tablet, landscape:

```
+-----------------+-----------------+-----------------------------------+
| Port engine     | Starboard       | Speed                             |
| dial, coolant,  | engine          |                                   |
| oil, gear       | dial, coolant,  |                                   |
|                 | oil, gear       |                                   |
|                 |                 +-----------------------------------+
|                 |                 | Depth                             |
|                 |                 |                                   |
|                 |                 |                                   |
|                 |                 |                                   |
+-----------------+-----------------+-----------------+-----------------+
| Track to the next point           | Fuel            | Time to go      |
| off track, bearing, distance      | a bar for each  | fuel rate       |
|                                   | tank            |                 |
|                                   |                 |                 |
|                                   |                 |                 |
+-----------------------------------+-----------------+-----------------+
```

Phone, portrait:

```
+-------------------+-------------------+
| Speed             | Depth             |
|                   |                   |
|                   |                   |
|                   |                   |
|                   |                   |
+-------------------+-------------------+
| Port engine       | Starboard engine  |
|                   |                   |
|                   |                   |
|                   |                   |
|                   |                   |
+-------------------+-------------------+
| Track to next point                   |
|                                       |
|                                       |
|                                       |
|                                       |
+-------------------+-------------------+
| Fuel              | Time to go        |
|                   |                   |
+-------------------+-------------------+
```

**Missing values:** Speed is essential. One engine takes the room of two. Without engine data the compass takes its place. Without a route the track gives way to rudder and heading.

**On this boat today:** Speed, depth, rudder, heading, both fuel tanks. No engine reports to Signal K, so the engine half would be the compass.

### 7. Docking

**For:** Anyone coming into a harbor or a berth. On screen for five minutes, read from the wheel at a glance.

Garmin ships a Docking layout among its SmartModes, and can open it when the boat crosses a boundary around the marina ([GPSMAP x3 manual](https://www8.garmin.com/manuals/webhelp/GUID-3E67C80C-0812-4EEC-BC60-699751B9CF6F/EN-US/GPSMAP_x3_OM_EN-US.pdf)).

| Rank | Value | Paths | Form | Why |
| --- | --- | --- | --- | --- |
| 1 | Depth | as on Home | Number, half the screen | Orca's users pair rudder, depth and speed for approaches ([Orca instrument panels](https://getorca.com/blog/instrument-panels/)) |
| 1 | Speed | `navigation.speedOverGround`, one decimal | Number | Same. Over ground, because a paddle wheel reads poorly this slowly (inferred) |
| 2 | Rudder | `steering.rudderAngle` | Dial at its own size | Same |
| 2 | Wind on the boat | `environment.wind.angleApparent`, `speedApparent` | Dial with speed | Decides which way the bow blows (inferred) |

Tablet, landscape:

```
+-----------------------------------+-----------------------------------+
| Depth                             | Speed                             |
|                                   |                                   |
|                                   |                                   |
|                                   |                                   |
|                                   |                                   |
|                                   |                                   |
|                                   |                                   |
|                                   |                                   |
|                                   |                                   |
+-----------------------------------+-----------------------------------+
| Rudder                            | Wind angle and speed              |
|                                   |                                   |
|                                   |                                   |
|                                   |                                   |
|                                   |                                   |
+-----------------------------------+-----------------------------------+
```

Phone, portrait:

```
+---------------------------------------+
| Depth                                 |
|                                       |
|                                       |
|                                       |
|                                       |
+---------------------------------------+
| Speed                                 |
|                                       |
|                                       |
|                                       |
|                                       |
+-------------------+-------------------+
| Rudder            | Wind              |
|                   |                   |
|                   |                   |
|                   |                   |
|                   |                   |
+-------------------+-------------------+
```

**Missing values:** Depth or speed is essential. With one of them it takes the whole top.

**On this boat today:** All of it, today, with widgets that exist.

### 8. Fishing

**For:** Trolling, drifting or anchored over a mark.

A sonar picture is not in Signal K. A boat with one watches its own fishfinder.

| Rank | Value | Paths | Form | Why |
| --- | --- | --- | --- | --- |
| 1 | Sea temperature over time | `environment.water.temperature` | Graph with the number large | It is the enlarged widget in three of the four [Alpha fishing presets](https://docs.raymarine.com/81415/en-US/latest/FishingPreset-1E12EF9F.html) |
| 1 | Depth over time | as on Home | Graph, deeper is lower | Depth history is a default page on the [H5000 manual](https://defender.ca/assets/pdf/b-g/h5000_om_en_988-10630-003_w.pdf) |
| 1 | Speed | `navigation.speedOverGround`, one decimal | Number | Trolling speed |
| 2 | Heading and drift | `navigation.headingTrue`, `courseOverGroundTrue`, `environment.current.*` | Compass | Compass and data is the fourth of the [Alpha fishing presets](https://docs.raymarine.com/81415/en-US/latest/FishingPreset-1E12EF9F.html) |
| 2 | Wind | `environment.wind.speedApparent`, `angleApparent` | Number | Sets the drift |
| 3 | Tide, sunrise and sunset | `environment.tide.*`, `environment.sunlight.times.*` | Next event and its time | Feeding times (inferred). Garmin opens a tide graph from its fishing chart ([GPSMAP x3 manual](https://www8.garmin.com/manuals/webhelp/GUID-3E67C80C-0812-4EEC-BC60-699751B9CF6F/EN-US/GPSMAP_x3_OM_EN-US.pdf)) |

Tablet, landscape:

```
+-----------------------------------------------+-----------------------+
| Sea temperature, last 6 hours                 | Speed                 |
|                                               |                       |
|                                               |                       |
|                                               |                       |
|                                               +-----------------------+
+-----------------------------------------------+ Compass               |
| Depth, last hour                              | heading, course,      |
|                                               | current               |
|                                               |                       |
|                                               |                       |
|                                               |                       |
+-----------------+-----------------+-----------+-----+-----------------+
| Current         | Wind            | Tide            | Sun             |
| set and drift   |                 | next high or    | next rise or    |
|                 |                 | low             | set             |
+-----------------+-----------------+-----------------+-----------------+
```

Phone, portrait:

```
+---------------------------------------+
| Sea temperature                       |
|                                       |
|                                       |
|                                       |
|                                       |
+---------------------------------------+
| Depth                                 |
|                                       |
|                                       |
|                                       |
|                                       |
+-------------------+-------------------+
| Speed             | Wind              |
|                   |                   |
+-------------------+-------------------+
| Compass                               |
|                                       |
|                                       |
|                                       |
|                                       |
|                                       |
|                                       |
|                                       |
|                                       |
|                                       |
|                                       |
+-------------------+-------------------+
| Tide              | Sun               |
|                   |                   |
+-------------------+-------------------+
```

**Missing values:** Depth or sea temperature is essential. With one, it takes the room of both. The bottom row closes up.

**On this boat today:** Everything on it has a value, including history for both graphs.

### 9. At anchor

**For:** The crew aboard overnight. On a tablet by the companionway and a phone in a bunk.

The anchor plugin has an address that hides its panels, `?embedded=true` ([anchor alarm README](https://github.com/hoeken/hoekens-anchor-alarm)). A pane opens the app's plain address today.

| Rank | Value | Paths | Form | Why |
| --- | --- | --- | --- | --- |
| 1 | The boat around its anchor | `navigation.anchor.position`, `.maxRadius`, `navigation.position` | Pane with the anchor app | [Axiom anchor mode](https://docs.raymarine.com/81406/en-US/latest/AnchorMode-D6926C39.html) records the track and the drag limit. [Orca Guard Mode](https://help.getorca.com/en/articles/10260789-how-do-i-activate-guard-mode) is a map with a drawn area |
| 1 | Distance from the anchor | `navigation.anchor.currentRadius` of `.maxRadius` | Number with a bar | Same limit the alarm uses |
| 1 | Depth, and since when | as on Home | Number over a graph of 12 hours | One owner's anchor page is depth, time, battery, pitch, heel, heading and position in large tiles ([a month with Orca](https://getorca.com/community/sailing-with-orca/)) |
| 1 | Wind, and its gusts | `environment.wind.speedApparent`: average and max | Number over a graph of 12 hours | Guard Mode pairs depth with the most wind in the next 12 hours ([Orca Guard Mode](https://help.getorca.com/en/articles/10260789-how-do-i-activate-guard-mode)) |
| 2 | Tide | `environment.tide.heightNow`, `.timeHigh`, `.timeLow`, `.heightHigh` | Next event and its time | Changes the scope |
| 2 | House battery | `electrical.batteries.*` | Battery widget | [a month with Orca](https://getorca.com/community/sailing-with-orca/) |
| 3 | Heading | `navigation.headingTrue` | Number | To notice a swing ([a month with Orca](https://getorca.com/community/sailing-with-orca/)) |
| 3 | Roll | `navigation.attitude#/roll` | Dial |  |

Tablet, landscape:

```
+-----------------------------------------+-----------------------------+
| Anchor map                              | From the anchor             |
| (an app)                                | distance of the limit, as a |
|                                         | bar                         |
|                                         +-----------------------------+
|                                         | Depth, last 12 hours        |
|                                         |                             |
|                                         |                             |
|                                         +-----------------------------+
|                                         | Wind, last 12 hours         |
|                                         | average and max             |
|                                         |                             |
|                                         +--------------+--------------+
|                                         | Tide         | House        |
|                                         |              | battery      |
|                                         |              |              |
+-----------------------------------------+--------------+--------------+
```

Phone, portrait:

```
+---------------------------------------+
|                                       |
|                                       |
|                                       |
|                                       |
| Anchor map (an app)                   |
|                                       |
|                                       |
|                                       |
|                                       |
+=======================================+
| Closed panel: From the anchor, Depth  |
| Wind, last 12 hours                   |
| Tide, battery                         |
+---------------------------------------+
```

**Missing values:** Depth or wind is essential. With no anchor app the graphs take the whole width. Before the anchor is down, distance shows a dash and keeps its place, because its place matters when it comes.

**On this boat today:** Everything except the anchor distance while the anchor is up. Three anchor apps are installed. `navigation.anchor` has values on one day this year, so it needs a test at anchor.

### 10. Away

**For:** The owner at home, with the boat in a marina, on a mooring or on the hard. A phone first.

| Rank | Value | Paths | Form | Why |
| --- | --- | --- | --- | --- |
| 1 | Anything wrong | `notifications.*` | List of what is wrong, or one line that nothing is | N2KView's alert screen is always first and cannot be removed ([N2KView manual](https://www.maretron.com/support/manuals/N2KView%20User%20Manual%206.3.0.html)) |
| 1 | House battery, and its week | `electrical.batteries.*.capacity.stateOfCharge`, `.voltage` | Number over a graph of 7 days | Voltage and its history lead the monitoring apps ([Vanemar app](https://apps.apple.com/app/id1532895745)) |
| 1 | Shore power | Not standard. See [what Signal K lacks](#what-signal-k-lacks) | Lamp with a word | [Vanemar app](https://apps.apple.com/app/id1532895745) alerts when it is lost |
| 1 | Bilge | Not standard | Lamp, and how often the pump ran today | [Vanemar app](https://apps.apple.com/app/id1532895745) watches water level |
| 2 | Solar today | `electrical.solar.*.yieldToday` | Number, added up over the chargers |  |
| 2 | Cabin temperature | `environment.inside.*.temperature` | Number with its low for the day | Frost and heat |
| 2 | Wind and its gusts | `environment.wind.speedApparent` | Number and max for the day |  |
| 3 | What the boat is doing, and when it last reported | `navigation.state`, the newest timestamp | Words | Guard Mode tells people when the boat has not been heard for 15 minutes ([Orca Guard Mode](https://help.getorca.com/en/articles/10260789-how-do-i-activate-guard-mode)) |

Tablet, landscape:

```
+-----------------------------------+-----------------------------------+
| What is wrong                     | House battery, last 7 days        |
|                                   |                                   |
|                                   |                                   |
|                                   |                                   |
|                                   |                                   |
+-----------------+-----------------+-----------------+-----------------+
| Shore power     | Bilge           | Solar today     | Cabin           |
|                 |                 |                 | temperature     |
|                 |                 |                 |                 |
|                 |                 |                 |                 |
+-----------------+-----------------+-----------------+-----------------+
| Moored                            | Wind, last 24 hours               |
| last heard 1 minute ago           | average and max                   |
|                                   |                                   |
|                                   |                                   |
+-----------------------------------+-----------------------------------+
```

Phone, portrait:

```
+---------------------------------------+
| What is wrong                         |
|                                       |
+---------------------------------------+
| House battery, last 7 days            |
|                                       |
|                                       |
|                                       |
|                                       |
+-------------------+-------------------+
| Shore power       | Bilge             |
|                   |                   |
+-------------------+-------------------+
| Solar today       | Cabin temperature |
|                   |                   |
+-------------------+-------------------+
| Wind, last 24 hours                   |
|                                       |
|                                       |
|                                       |
|                                       |
+---------------------------------------+
| Moored, last heard 1 minute ago       |
|                                       |
+---------------------------------------+
```

**Missing values:** A battery or an alarm is essential. **A missing bilge or shore sensor must not look like a dry bilge or a good connection.** The tile is left out, not shown as fine.

**On this boat today:** Alarms, battery with history, solar, wind and state. The boat reports shore input through its inverter (`electrical.inverters.*.acin`, not a standard path). It has no bilge or cabin sensor. Its state reads moored.

### 11. Power

**For:** Anyone living on batteries. In port, at anchor and on passage.

The boat's preferred units give solar energy in BTU, and the widget follows them. Watt-hours take a change to the boat's units, or a setting someone makes on that widget.

| Rank | Value | Paths | Form | Why |
| --- | --- | --- | --- | --- |
| 1 | Where power comes from and where it goes | Solar `electrical.solar.*.panelPower`, shore and inverter `electrical.inverters.*`, alternator `electrical.alternators.*`, battery `electrical.batteries.*.power` where a plugin publishes it, else `voltage` times `current`, loads | Flow diagram: sources on the left, battery in the middle, loads on the right | That is the order of both Brief and Overview ([Cerbo GX manual](https://www.victronenergy.com/media/pg/Cerbo_GX/en/the-user-interface.html)) |
| 1 | Charge and time left | `electrical.batteries.*.capacity.stateOfCharge`, `.timeRemaining` | Large number in a ring or bar | The center of Brief ([Cerbo GX manual](https://www.victronenergy.com/media/pg/Cerbo_GX/en/the-user-interface.html)) |
| 2 | Charge and solar over the day | the same, `span` a day | Graph | Shows whether today will refill it (inferred) |
| 2 | Solar today | `electrical.solar.*.yieldToday` | Number, added up |  |
| 3 | Each charger, inverter and battery | `electrical.chargers.*`, `.inverters.*`, `.solar.*` | One widget each, on a second row or dashboard | What Electrical makes today |
| 3 | Mode of the inverter and charger | `inverterMode`, `chargingMode` | Words |  |

Tablet, landscape:

```
+-----------------------------------------------------------------------+
| Flow                                                                  |
| solar, shore, alternator > battery, charge, time left > AC loads, DC  |
| loads                                                                 |
|                                                                       |
|                                                                       |
|                                                                       |
|                                                                       |
|                                                                       |
+-----------------------+-----------------------------+-----------------+
| House battery         | Charge and solar, last 24   | Solar today     |
| voltage, current      | hours                       |                 |
|                       |                             |                 |
|                       |                             +-----------------+
|                       |                             | Inverter        |
|                       |                             | mode, power     |
+-----------------------+-----------------------------+-----------------+
```

Phone, portrait:

```
+---------------------------------------+
| Flow                                  |
|                                       |
|                                       |
|                                       |
|                                       |
|                                       |
|                                       |
|                                       |
+-------------------+-------------------+
| House battery     | Solar today       |
|                   |                   |
|                   +-------------------+
|                   | Inverter          |
|                   |                   |
+-------------------+-------------------+
| Charge and solar, last 24 hours       |
|                                       |
|                                       |
|                                       |
|                                       |
+---------------------------------------+
```

**Missing values:** A battery is essential. The diagram draws only what is reported, and with one battery and nothing else it is the battery widget, large. Loads that nobody measures are not drawn as zero.

**On this boat today:** The richest template on this boat: a house battery with time left, three solar chargers, two inverter chargers, AC in and out, DC loads. DC loads and AC input are on paths of the Venus plugin's own.

### 12. Engines

**For:** The owner checking an engine at start, or an engineer below.

| Rank | Value | Paths | Form | Why |
| --- | --- | --- | --- | --- |
| 1 | Each engine's revolutions | `propulsion.*.revolutions` | Dial | The center of the [Axiom engine page](https://docs.raymarine.com/81406/en-US/latest/EnginePage-C4F6746E.html), [Alpha engine presets](https://docs.raymarine.com/81415/en-US/latest/EnginePagePreset-1E12F494.html) and the second page of [Yacht Devices Web Gauges](https://yachtd.com/products/web_gauges.html) |
| 1 | Coolant temperature, oil pressure | `propulsion.*.coolantTemperature`, `.oilPressure` | Small dial or bar with its zone | Drawn as gauges on the [Axiom engine page](https://docs.raymarine.com/81406/en-US/latest/EnginePage-C4F6746E.html) |
| 2 | Coolant temperature over the last hour | same | Graph, one line for each engine | A slow climb is the first sign of a blocked intake (inferred) |
| 2 | Alternator or engine battery voltage | `propulsion.*.alternatorVoltage`, `electrical.batteries.*.voltage` | Number | On the [Axiom engine page](https://docs.raymarine.com/81406/en-US/latest/EnginePage-C4F6746E.html) |
| 3 | Gear, hours, fuel rate, exhaust temperature, load | `propulsion.*.transmission.gear`, `.runTime`, `.fuel.rate`, `.exhaustTemperature`, `.engineLoad` | Words and numbers |  |
| 3 | Fuel | `tanks.fuel.*` | Bars | [Axiom engine page](https://docs.raymarine.com/81406/en-US/latest/EnginePage-C4F6746E.html) |

Tablet, landscape:

```
+-----------------------------------+-----------------------------------+
| Port engine                       | Starboard engine                  |
| revolutions; coolant, oil, volts; | revolutions; coolant, oil, volts; |
| gear, hours                       | gear, hours                       |
|                                   |                                   |
|                                   |                                   |
|                                   |                                   |
|                                   |                                   |
|                                   |                                   |
|                                   |                                   |
|                                   |                                   |
+-----------------------+-----------+-----------------------------------+
| Fuel                  | Coolant, last hour                            |
| a bar for each tank   | a line for each engine                        |
|                       |                                               |
|                       |                                               |
+-----------------------+-----------------------------------------------+
```

Phone, portrait:

```
+-------------------+-------------------+
| Port engine       | Starboard engine  |
|                   |                   |
|                   |                   |
|                   |                   |
|                   |                   |
+-------------------+-------------------+
| Coolant, last hour                    |
|                                       |
|                                       |
|                                       |
|                                       |
+---------------------------------------+
| Fuel                                  |
|                                       |
+---------------------------------------+
```

**Missing values:** One path under `propulsion` is essential. The template belongs on a boat whose engine is off too, since many engines report only while the key is on. It should be offered once any engine has been seen.

**On this boat today:** None of it. Nothing under `propulsion` is reported now or in the recorded paths.

### 13. Tanks

**For:** Anyone aboard, before a passage and at the pump.

| Rank | Value | Paths | Form | Why |
| --- | --- | --- | --- | --- |
| 1 | Each tank | `tanks.*.*.currentLevel` | Upright bar, one color for each fluid | The [Axiom tanks page](https://docs.raymarine.com/81406/en-US/latest/TanksPage-C6998256.html) pairs a picture with a percent for each tank. Victron does the same and merges a fluid's tanks when there are too many ([Victron tank page source](https://github.com/victronenergy/gui-v2/blob/main/pages/TanksTab.qml)) |
| 2 | How much is in it | `tanks.*.*.currentVolume`, else level times `capacity` | Number of the whole | The figure someone needs at the pump |
| 3 | Total for each fluid | sum | Number | Merged gauge in [Victron tank page source](https://github.com/victronenergy/gui-v2/blob/main/pages/TanksTab.qml) |
| 3 | Days left at this rate | from history | Time | No maker ships it in what was read |

Tablet, landscape:

```
+-----------------+-----------------+-----------------+-----------------+
| Fuel, port      | Fuel, starboard | Water, port     | Water,          |
| 68%             |                 |                 | starboard       |
| volume of       |                 |                 |                 |
| capacity        |                 |                 |                 |
|                 |                 |                 |                 |
|                 |                 |                 |                 |
|                 |                 |                 |                 |
|                 |                 |                 |                 |
|                 |                 |                 |                 |
|                 |                 |                 |                 |
|                 |                 |                 |                 |
+-----------------+-----------------+-----------------+-----------------+
| Fuel in all                       | Water in all                      |
|                                   |                                   |
|                                   |                                   |
+-----------------------------------+-----------------------------------+
```

Phone, portrait:

```
+---------+---------+---------+---------+
| Fuel,   | Fuel,   | Water,  | Water,  |
| port    | stbd    | port    | stbd    |
|         |         |         |         |
|         |         |         |         |
|         |         |         |         |
+---------+---------+---------+---------+
| Fuel in all       | Water in all      |
|                   |                   |
+-------------------+-------------------+
```

**Missing values:** One level is essential. A tank with a level and no capacity shows its percent alone. Waste tanks fill the other way, so theirs is the high end that needs a zone.

**On this boat today:** Four tanks, each with level and capacity. The volume is on `remaining`, which is not a standard path, so the tank widget cannot show it. Level times capacity gives the same number.

### 14. Weather

**For:** Planning tomorrow, or deciding whether to stay.

| Rank | Value | Paths | Form | Why |
| --- | --- | --- | --- | --- |
| 1 | What is coming | The Weather API: `/signalk/v2/api/weather/forecasts/point` | A row of hours: wind arrow, speed, gust, sky | Orca puts the most wind in the next 12 hours on its anchor map ([Orca Guard Mode](https://help.getorca.com/en/articles/10260789-how-do-i-activate-guard-mode)) |
| 1 | Barometer over a day | `environment.outside.pressure` | Graph with the change in 3 hours | Third page of [Yacht Devices Web Gauges](https://yachtd.com/products/web_gauges.html). Skip graphs it too ([Skip default dashboards](https://github.com/halos-org/skip/blob/main/src/default-config/config.blank.dashboard.ts)) |
| 1 | Wind over a day | `environment.wind.speedTrue`, else `environment.wind.speedOverGround`: average and max | Graph | [GPSMAP x3 manual](https://www8.garmin.com/manuals/webhelp/GUID-3E67C80C-0812-4EEC-BC60-699751B9CF6F/EN-US/GPSMAP_x3_OM_EN-US.pdf) has wind, depth and temperature graphs |
| 2 | Tide | `environment.tide.*` | Curve with the next high and low | [GPSMAP x3 manual](https://www8.garmin.com/manuals/webhelp/GUID-3E67C80C-0812-4EEC-BC60-699751B9CF6F/EN-US/GPSMAP_x3_OM_EN-US.pdf) draws a graph for a tide station |
| 2 | Air and sea temperature | `environment.outside.temperature`, `environment.water.temperature` | Number | [Yacht Devices Web Gauges](https://yachtd.com/products/web_gauges.html) |
| 3 | Sunset, moon | `environment.sunlight.times.*`, `environment.moon.*` | Time, picture | [Zeus 3S manual](https://cozicotyxmabvebwegjc.supabase.co/storage/v1/object/public/product-downloads/zeus3s/zeus-s-operator-manual-cf26a2.pdf) has a sun and moon tool |

Tablet, landscape:

```
+-----------------------------------------------------------------------+
| Forecast                                                              |
| next 24 hours: wind, gusts, sky                                       |
|                                                                       |
|                                                                       |
+-----------------------------------+-----------------------------------+
| Barometer, last 24 hours          | Wind, last 24 hours               |
|                                   | average and max                   |
|                                   |                                   |
|                                   |                                   |
|                                   |                                   |
+-----------------------------------+-----------+-----------+-----------+
| Tide                              | Air       | Sea       | Sunset    |
| curve, next high and low          |           |           |           |
|                                   |           |           |           |
|                                   |           |           |           |
+-----------------------------------+-----------+-----------+-----------+
```

Phone, portrait:

```
+---------------------------------------+
| Forecast                              |
|                                       |
|                                       |
|                                       |
|                                       |
+---------------------------------------+
| Barometer                             |
|                                       |
|                                       |
|                                       |
|                                       |
+---------------------------------------+
| Wind, last 24 hours                   |
|                                       |
|                                       |
|                                       |
|                                       |
+---------------------------------------+
| Tide                                  |
|                                       |
|                                       |
|                                       |
|                                       |
+---------+---------+-------------------+
| Air     | Sea     | Sunset            |
|         |         |                   |
+---------+---------+-------------------+
```

**Missing values:** A pressure or wind reading is essential. Without a weather provider the forecast row goes. **A forecast's pressure must not be shown as the boat's barometer.**

**On this boat today:** Wind, sea temperature, tide and sunset. The boat has no barometer: `environment.outside.pressure` has no value this year, and the barograph plugin's paths are empty. A forecast is there as plain paths from OpenWeather, and no Weather API provider is registered.

### 15. Night watch

**For:** One person awake on a passage, with a dark screen, for hours.

Few large things, because brightness is the cost of every tile. The Night colors do the rest.

| Rank | Value | Paths | Form | Why |
| --- | --- | --- | --- | --- |
| 1 | Course to hold | `navigation.headingTrue` against `steering.autopilot.target.headingTrue`, or `.target.windAngleApparent` | Compass with a mark at the target | [H5000 manual](https://defender.ca/assets/pdf/b-g/h5000_om_en_988-10630-003_w.pdf) has an autopilot page with heading, mode and rudder |
| 1 | The nearest ships | `navigation.closestApproach` of other vessels | List by time to closest approach | No maker has one on an instrument page in what was read (inferred need) |
| 1 | Depth | as on Home | Number |  |
| 1 | Speed, wind | as in Sailing | Number | [Orca pages](https://getorca.com/blog/new_instruments_boat_navigation): on a long passage arrival time and fuel matter more |
| 2 | Time to go, arrival | `navigation.course.calcValues.timeToGo`, `.estimatedTimeOfArrival` | Time | [Orca pages](https://getorca.com/blog/new_instruments_boat_navigation) |
| 2 | House battery | `electrical.batteries.*` | Bar | Autopilot and radar run on it |
| 3 | Sunrise | `environment.sunlight.times.sunrise` | Time |  |

Tablet, landscape:

```
+-----------------------+-----------------------+-----------------------+
| Depth                 | Speed                 | Wind                  |
|                       |                       |                       |
|                       |                       |                       |
|                       |                       |                       |
+-----------------------+-----------+-----------+-----------------------+
| Compass                           | Nearest ships                     |
| heading, target, rudder           | time and distance at closest      |
|                                   |                                   |
|                                   |                                   |
|                                   |                                   |
|                                   +-----------+-----------+-----------+
|                                   | Time to   | House     | Sunrise   |
|                                   | go        | battery   |           |
|                                   | arrival   |           |           |
|                                   |           |           |           |
+-----------------------------------+-----------+-----------+-----------+
```

Phone, portrait:

```
+---------------------------------------+
| Nearest ships                         |
|                                       |
|                                       |
|                                       |
|                                       |
+-------------------+-------------------+
| Depth             | Speed             |
|                   |                   |
+-------------------+-------------------+
| Wind              | Time to go        |
|                   |                   |
+-------------------+-------------------+
| Compass                               |
|                                       |
|                                       |
|                                       |
|                                       |
|                                       |
|                                       |
|                                       |
|                                       |
|                                       |
|                                       |
+-------------------+-------------------+
| House battery     | Sunrise           |
|                   |                   |
+-------------------+-------------------+
```

**Missing values:** Heading or course is essential. Without AIS the ship list goes and says nothing. It must never read as an empty sea.

**On this boat today:** All but the ships. The server knew 50 vessels when read, and nothing works out closest approach for them.

## What to build

Ranked by how many of the 15 templates use each. "Specified" means the widget spec has it and the code does not.

| Item | Kind | Templates | Used by | Notes |
| --- | --- | --- | --- | --- |
| **Templates that place what they make** | Layout | 15 | All | A template that sets each widget's cells and says what takes the room of what is missing. The grid is built, and today's templates only give an order |
| **Phone sizes `4x2`, `4x3` and `4x4`** | Layout | 11 | Sailing, Racing, Start line, Motoring, Docking, Fishing, Away, Power, Engines, Weather, Night watch | A compass, graph or flow diagram needs the phone's whole width. The largest is `2x2` today. The widget spec already names `4x2` and `4x4` |
| **Time** | New `show: time` | 9 | Home, Underway, Start line, Motoring, Fishing, At anchor, Power, Weather, Night watch | A countdown, a time of day, a time left ("27 h"), or a time since. An open decision in the widget spec |
| **Graph** | `show: graph` | 8 | Sailing, Racing, Fishing, At anchor, Away, Power, Engines, Weather | Written, on `origin/bkeepers/graph-widget`, not on `main`. It has 1 hour, 6 hours, a day and a week, up to four lines, and average, least or most. Missing for templates: 12 hours, an axis that points down for depth |
| **Compass** | New `show: compass` | 6 | Underway, Sailing, Racing, Motoring, Fishing, Night watch | One round instrument with parts a widget turns on: heading, course over ground, apparent and true wind, target, laylines, current, rudder, next point. A zoom for sailing to an angle. One drawing, so web, iOS and Android each write it once |
| **Text** | `show: text` | 4 | Motoring, Away, Power, Engines | Mode, gear, state. Specified, not built |
| **Several levels in one tile** | Panel (`equal: true`) with `level` | 3 | Home, Motoring, Engines | A bar for each tank of a kind. Specified as a panel, not built. The list comes from what the boat has |
| **Total** | A sum over `*` | 3 | Away, Power, Tanks | Solar over three chargers, water over two tanks. The widget spec says such figures come from the server, so a plugin should publish them, or the rule needs an exception for a plain sum |
| **Part of a value in a dial** | `#/roll` | 3 | Sailing, Racing, At anchor | Heel and pitch. The format names it, and no dial uses it yet |
| **Content from a plugin** | `content` | 1 | Weather | Forecast row and tide curve. Specified, not built. The Weather API answers with a series the host could draw without a plugin's help |
| **Inverter widget** | Device | 1 | Power | Power in and out, and mode. Named in the home spec, and not among the widgets built |
| **Power flow** | New `show: flow` | 1 | Power | Sources, battery, loads, with an arrow for direction. Victron's Overview is the model |
| **What is wrong** | New `show: alarms` | 1 | Away | A short list from Notifications, with their shapes |
| **Lamp** | `show: light` | 1 | Away | On or off. Specified, not built |
| **Track to the next point** | New `show: track` | 1 | Motoring | The boat on a line between two edges |
| **Nearest ships** | New `show: vessels` | 1 | Night watch | Reads other vessels, which no widget does. Needs closest approach from the server |
| **Start line** | New `show: startline`, or a drawing | 1 | Start line | Line, ends, favored end, boat |
| **Buttons** | `show: button` | 1 | Start line | Ping an end, start and sync the timer. Specified, not built |
| **Graph of an angle** | Graph option | 1 | Racing | Wind direction crosses north without a jump from 359° to 0°, and shows its mean |
| **A range from another path** | Field option | 1 | At anchor | Anchor distance against `maxRadius`. `of` does this for a number, not for a bar |
| **An address for an app in a pane** | Pane setting | 1 | At anchor | Opens the anchor app without its panels |
| **More of an engine** | Engine widget | 1 | Engines | Hours, gear, load, fuel rate and exhaust, and coolant and oil as small dials |

### Layout

- **Rows that close up.** When every widget in a row is missing, the rows under it grow.
- **Substitutes.** A place names a second choice, as in "engine, else compass".
- **Repeat for each device,** within a set area: two engines share what one would fill.
- **A template's own choices of span, and of decimals where none are stored,** such as one decimal for docking speed. The unit is always the boat's.
- **What is essential,** so a template is offered only when it would be useful.
- **Later: a dashboard that comes forward on its own,** at the dock, at anchor, or by point of sail. The home spec lists it as later. Garmin does it by boundary and B&G by point of sail.

### Data to work out

The widget spec says a figure that has to be worked out comes from the server, so every app sees the same one. By that rule:

| Figure | Comes from | State |
| --- | --- | --- |
| True wind | [signalk-derived-data](https://github.com/SignalK/signalk-derived-data) | Exists. The template can say what is missing |
| Depth below keel | [signalk-derived-data](https://github.com/SignalK/signalk-derived-data), with draft | Exists. This boat has a draft and no result |
| Time to go, off track | [course-provider](https://www.npmjs.com/package/@signalk/course-provider) | Exists, with a route |
| Tank volume, battery power | Level times capacity, voltage times current | The inputs are standard. Needs a plugin, or an exception to the rule |
| Total solar, total of a fluid | Nothing standard | Needs a plugin, or an exception to the rule |
| Fuel range | [signalk-derived-data](https://github.com/SignalK/signalk-derived-data) has economy, not range | Needs a plugin |
| Low, high and change over a day | History API | The Graph can ask for average, least and most |
| Closest approach for a list | collision-alerts raises notifications | A path for each vessel is not confirmed |

### What to ask of Signal K

- A standard path for shore power, and one for a bilge pump and high water.
- Totals for solar, AC loads and DC loads. The Venus plugin already has its own.
- `timeToBurn` and line bias in `navigation.racing`.
- Default zones or ranges for depth and tanks, so a new boat has some color.

## Open questions

1. **Which templates are there at first?** Proposed: Home and Underway, plus Power, Tanks and Engines when the boat reports them, as today. The rest wait under "Add a dashboard". The other choice is to add At anchor to the first set.
2. **Is one compass right,** with parts turned on, or should wind and heading be separate instruments? Proposed: one.
3. **May a widget add up a plain sum,** such as three solar chargers, or must a plugin publish it? Proposed: allow a sum over devices of one kind.
4. **Should Home be the same at the dock and under way?** Proposed: yes. Changing with `navigation.state` would put the right thing first, and move things nobody touched.
5. **When a boat lacks something a template is built on,** such as true wind, should the template name the plugin that supplies it, or only leave the value out? Proposed: name it to admins, when the template is added.

## What was not verified

- **B&G Triton2 and Nemesis manuals, the full Furuno manual and Garmin GMI 20** were not reached. ManualsLib asks for a browser check, and B&G's and Furuno's sites refused or answered with a web page. Triton2 is left out of the table for that reason.
- **Humminbird, Lowrance, Actisense and Navionics** were not studied. No useful manual page for their default screens turned up.
- **Pictures.** Manuals were read as text, so sizes come from words such as "enlarged" and from the numbered lists, not from measuring screens.
- **No template was tried on a screen.** Cell sizes come from the home spec, which says they are not tried on a real tablet either.
- **The boat was read once, moored.** What it reports under way comes from its recorded history.
