# What the dashboards in KIP, Skip and Freeboard-SK do

What can each widget in these apps do, what do the apps have around their widgets, and how does Freeboard-SK behave inside another app's frame?

- **Examined:** the source of each app, and their open issues and pull requests, on 2026-12-24. The widget counts and most of the lines linked here were checked again, at the same commits, on 2027-01-01. Nothing was run.
- **Versions:** Skip 1.6.1 (`df5a4f3`), KIP 5.0.0-alpha.1 (`2a9f586`) and Freeboard-SK 3.6.0 (`dda7365`)
- **Informs:** [the widget spec](../../specs/widgets.md) and [the Home spec](../../specs/home.md)

Statements marked **Inference** are judgments. How each app saves a widget is in [Widget formats](widget-formats.md), and who the apps are for and how they are extended is in [Signal K UI ecosystem](../signal-k/signalk-ui-ecosystem.md).

## Summary

- **Skip has 39 widgets and KIP 36.** Most are numbers, bars, dials and lists of equipment. The rest are controls, wind and compass instruments, racing, AIS, video and pages from elsewhere.
- **Controls go beyond a switch.** There are sliders, choices, indicator lights, buttons that repeat while held, and panels of many of them alike.
- **Each screen keeps its own choice of dashboards.** Skip has named profiles on one login, and a device remembers which one it shows.
- **Much of what surrounds the widgets is for a screen nobody touches:** automatic page changes, control from another screen, hidden toolbars, a locked layout and a dimmed night mode.
- **Freeboard-SK already lets a page that frames it control the map.** Two of them on one page would overwrite each other's settings, and its `kiosk` mode also turns off its alarms.
- **Color is the choice people would miss first.** 29 of the 43 widgets on Skip's default pages have a color other than the neutral one.

## Widgets

Skip's list, by what each one needs from a host. KIP's is the same without Sea Horizon, Steel Compass, Video and the picture of the start line, and with Tutorial, which is help text.

| Widgets | What they show or do |
| --- | --- |
| Numeric | A value, with the lowest and highest since the page loaded and a small graph behind it, both optional |
| Text, Static Label, Date & Time, Position | A word from the boat, fixed text, a date in a chosen format and timezone, and a latitude and longitude |
| Linear, Radial, Classic Steel | A bar or a dial, with ticks, needle, orientation and frame as options |
| Compass, Steel Compass | A card that turns under a fixed pointer, or a needle that turns |
| Level Gauge, Pitch & Roll, Sea Horizon | Heel on two scales at once, ±5° and ±40°, or a horizon. Each can be inverted, and Sea Horizon is damped |
| Battery Monitor, Solar Charger, AC/DC Charger, Alternator, Inverter, AC Monitor | Every device of the kind that the boat has, in one widget. A battery monitor adds named banks |
| Windsteer, Autopilot Head, Racesteer | Instruments of their own, described below |
| Switch Panel, Multi-State Switch, Slider, Zones State Panel | Controls, and rows of states |
| Data Graph, Wind Trends | One value over time. Wind Trends has direction and speed on two axes |
| AIS Radar | Other vessels around the boat, with range, filters, course lines and details on a tap |
| Start line setup, start line picture, start timer, countdown | Racing, with sounds |
| Freeboard-SK, two anchor alarms, Embed Webpage, Video | Pages and cameras in a frame. Video has pan, tilt and zoom, and snapshots |

### Controls

| Control | How it behaves |
| --- | --- |
| [Slider](https://github.com/halos-org/skip/blob/df5a4f3656072c8b196b936eb200b0e28810610f/src/app/widgets/widget-slider/widget-slider.component.ts#L125-L144) | Sends a value 200 ms after the finger stops, and goes to the end of the range within 1% of it |
| [Choice](https://github.com/halos-org/skip/blob/df5a4f3656072c8b196b936eb200b0e28810610f/src/app/widgets/widget-multi-state-switch/widget-multi-state-switch.component.ts#L97-L117) | Its options come from `possibleValues` in the path's metadata |
| [Push button](https://github.com/halos-org/skip/blob/df5a4f3656072c8b196b936eb200b0e28810610f/src/app/widgets/svg-boolean-button/svg-boolean-button.component.ts#L55-L90) | Sends on press and every 100 ms while held. Letting go stops the repeat and sends nothing, so the equipment has to stop by itself |
| [Switch](https://github.com/halos-org/skip/blob/df5a4f3656072c8b196b936eb200b0e28810610f/src/app/widgets/widget-boolean-switch/widget-boolean-switch.component.ts#L155-L165) | Writes true and false, or 1 and 0 for a path that holds a number |
| Light | Shows an on or off value that can't be pressed |

**Inference:** a panel of eight switches has no main one, so a layout that leaves out the last ones on a small tile is wrong for it.

### Instruments

- **Wind.** [Windsteer](https://github.com/halos-org/skip/blob/df5a4f3656072c8b196b936eb200b0e28810610f/src/app/widgets/widget-windsteer/widget-windsteer.component.ts) has heading, apparent and true wind, course, waypoint, set and drift, and rudder on one dial. It adds traces of recent wind shifts, close-hauled lines and a polar. It converts between true and magnetic through the variation.
- **Autopilot.** The [Autopilot Head](https://github.com/halos-org/skip/blob/df5a4f3656072c8b196b936eb200b0e28810610f/src/app/widgets/widget-autopilot/widget-autopilot.component.ts#L1000-L1020) uses `PUT` for the first autopilot API, and `POST`, `PUT` and `DELETE` for the second. Which buttons there are depends on the mode. Tacking and going to the next waypoint ask for [a second press of the same key](https://github.com/halos-org/skip/blob/df5a4f3656072c8b196b936eb200b0e28810610f/src/app/widgets/widget-autopilot/widget-autopilot.component.ts#L1114-L1134).
- **Graph.** [Its options](https://github.com/halos-org/skip/blob/df5a4f3656072c8b196b936eb200b0e28810610f/src/app/widgets/widget-data-graph/widget-data-graph.component.ts#L84-L113) are the average, lowest and highest lines, a fixed or suggested scale, starting at zero, upside down for depth, and standing upright.
- **Battery banks.** [Totals are worked out in the browser](https://github.com/halos-org/skip/blob/df5a4f3656072c8b196b936eb200b0e28810610f/src/app/widgets/widget-bms/widget-bms.component.ts#L607-L655). Batteries in parallel add up their current and average their time remaining. In series the current is averaged and the shortest time counts.
- **History on hold.** In Skip, holding a widget that has a number [opens its graph](https://github.com/halos-org/skip/blob/df5a4f3656072c8b196b936eb200b0e28810610f/src/app/core/components/widget-host2/widget-host2.component.ts#L383-L427), with nothing to set up. It shows 15 minutes, or 1, 8 or 24 hours.

### What happens to an old value

Both apps leave the time limit off for most widgets, so an old value stays. Skip's limit is [5 seconds, or two updates if that is longer](https://github.com/halos-org/skip/blob/df5a4f3656072c8b196b936eb200b0e28810610f/src/app/core/directives/widget-streams.directive.ts#L12-L20).

Some paths are sent once and hold until they change. Skip [leaves the race timer out of the limit](https://github.com/halos-org/skip/blob/df5a4f3656072c8b196b936eb200b0e28810610f/src/app/widgets/widget-racer-timer/widget-racer-timer.component.ts#L70-L82), because its start time would be blank five seconds after it was set. **Inference:** one limit for every path is wrong, and the rule has to be per path.

### What people change

Skip's default pages have 43 widgets, on four pages. They are what its makers chose, and not what people do with it.

| On the default pages | Widgets |
| --- | --- |
| Have a color set | 39, and 29 of those aren't the neutral one |
| Are a Numeric | 15, of which 7 have the small graph |
| Are a graph of one value | 6 |
| Are a wind dial | 2 |
| Are a switch or a slider | None |

## Around the widgets

| | Skip | KIP |
| --- | --- | --- |
| Grid | [24 by 24](https://github.com/halos-org/skip/blob/df5a4f3656072c8b196b936eb200b0e28810610f/src/app/core/components/dashboard/dashboard.component.ts#L109-L127), and it fills the screen. Any rectangle over a widget's minimum | The same |
| Phone | No other grid was found, so the same 24 columns get narrow | The same |
| Groups | A titled box with a grid of its own inside | The same |
| A chart beside the pages | A widget on a page | [One chart stays while the pages change](https://github.com/SK-Addons/Kip/blob/2a9f586f9b273061d0e1b760812c995c7e93e4d8/src/app/core/components/split-shell/split-shell.component.ts#L23-L35), on a side and at a width that people choose. A page can fold it away |
| Copies | [Duplicate a page](https://github.com/halos-org/skip/blob/df5a4f3656072c8b196b936eb200b0e28810610f/src/app/core/services/dashboard.service.ts#L321-L356), and duplicate, cut, copy and paste a widget | The same |
| Changing page | Swipe, wheel, arrow keys and icons | Swipe and keys |
| Swiping over a framed page | [A script put into the frame](https://github.com/halos-org/skip/blob/df5a4f3656072c8b196b936eb200b0e28810610f/src/app/core/utils/iframe-inputs-inject.utils.ts#L16-L26) tells a fast 230 px swipe from a drag | It has the same script |
| A page that opens by itself | A path and a value for each page | None |
| Control from another screen | [Lists its pages and takes a page change](https://github.com/halos-org/skip/blob/df5a4f3656072c8b196b936eb200b0e28810610f/src/app/core/services/remote-dashboards.service.ts#L52-L62) under `self.skip.remote` | The same under `self.kip.remote`, and [its plugin answers the writes](https://github.com/SK-Addons/Kip/blob/2a9f586f9b273061d0e1b760812c995c7e93e4d8/kip-plugin/src/index.ts#L1070-L1091) |
| Toolbar | [Hides after 4 seconds](https://github.com/halos-org/skip/blob/df5a4f3656072c8b196b936eb200b0e28810610f/src/app/core/services/chrome-visibility.service.ts#L7-L8), and can be pinned | Menus at the sides |
| Keeping the screen on | A setting | [On in full screen](https://github.com/SK-Addons/Kip/blob/2a9f586f9b273061d0e1b760812c995c7e93e4d8/src/app/core/services/uiEvent.service.ts#L108-L131) |
| Night | [Follows `environment.mode`](https://github.com/halos-org/skip/blob/df5a4f3656072c8b196b936eb200b0e28810610f/src/app/core/services/app-service.ts#L126-L145). Red, or dimmed by an amount. The dimming covers framed apps | The same |
| Several setups | Named profiles, one remembered by each device. `?profile=` picks one | Named configurations, or a login for each device |
| To and from a file | Yes. [Importing makes a new profile](https://github.com/halos-org/skip/blob/df5a4f3656072c8b196b936eb200b0e28810610f/src/app/core/services/profile.service.ts#L121-L133) | Yes |
| In another app | `?embed` [hides everything around the page](https://github.com/halos-org/skip/blob/df5a4f3656072c8b196b936eb200b0e28810610f/src/app/core/services/embed-mode.service.ts#L46-L55) and allows no changes. A widget has an address of its own | None found |
| History | Read from the server's History API | Its plugin [records it](https://github.com/SK-Addons/Kip/blob/2a9f586f9b273061d0e1b760812c995c7e93e4d8/kip-plugin/src/index.ts#L83-L93), on by default, and answers the History API |

### A page that opens by itself

Skip's [rules](https://github.com/halos-org/skip/blob/df5a4f3656072c8b196b936eb200b0e28810610f/src/app/core/services/page-switch.service.ts#L60-L174) took care of the ways this goes wrong:

- A value that is already there when the app opens picks the page at once.
- After that a change has to hold for 2.5 seconds.
- It waits while someone edits or drags.
- It names the page it went to, for four seconds.
- It never undoes a page that someone turned to by hand, until the value changes again.

### What belongs to a screen

**Inference:** the dashboards shown, the first page, the lock, staying awake, brightness, volume, its name and control from elsewhere all belong to one display and not to a person. Skip keeps its profile and its remote name on the device for this reason.

A display with no keyboard also has to recover by itself from a server restart, an expired login, and a browser that plays no sound until it is touched.

### Bringing a dashboard over

Skip saves to `applicationData/user/skip/11/<profile>` and KIP to `user/kip/11/<config>`, so the server has both and no file is needed.

- **Comes across:** page names, order and icons, paths, source, unit, label, decimals, range, and whether alarm zones count.
- **Has to be given up, or given a place:** groups, colors, pages that open by themselves, update intervals, and every profile but one.
- **Positions don't fit a coarser grid.** Skip's own pages use widgets 3, 5, 7, 11 and 13 rows or columns long, so halving the grid already moves most of them.
- **Versions.** Skip's format was at 25 and KIP's at 12. Skip [brings anything from version 11 up to date](https://github.com/halos-org/skip/blob/df5a4f3656072c8b196b936eb200b0e28810610f/src/app/core/utils/config-migration.util.ts#L360-L404). Its range bounds need care, because one step turns them into SI units and resets those it can't convert.

## Freeboard-SK in a frame

### What a host can do

Freeboard-SK answers a page that frames it, if both come from the same server. Its specification calls this an [embedding host](https://github.com/SignalK/freeboard-sk/blob/dda7365fdd2e83365baa2934b53819335b3454f7/docs/api/plotter-extensions-api.md#embedding-hosts), and [the code](https://github.com/SignalK/freeboard-sk/blob/dda7365fdd2e83365baa2934b53819335b3454f7/src/app/modules/plotterext/plotterext.service.ts#L3499-L3529) opens the connection only inside a frame.

| A host can | A host can't |
| --- | --- |
| Read, center and fit the map, and hear when it moves | Add overlays or actions, which belong to an extension's own manifest |
| Ask someone to pick a place on the map | Hear that someone selected a vessel or a waypoint |
| List, show and change routes, and show charts and resources | Open a vessel's details |
| Turn night mode on and off | Set light or dark. It can only read which one it is |
| Read units, publish events and keep state | Keep state apart for two frames. They [share one scope](https://github.com/SignalK/freeboard-sk/blob/dda7365fdd2e83365baa2934b53819335b3454f7/src/app/modules/plotterext/plotterext.service.ts#L3495-L3498) |

An older message, [`nightModeEnable`](https://github.com/SignalK/freeboard-sk/blob/dda7365fdd2e83365baa2934b53819335b3454f7/src/app/app.facade.ts#L548-L576), also dims it.

A native app gets none of this from a web view that isn't inside a frame.

### What gets in the way

- **Settings are shared.** All of its settings, the place and zoom included, are [one entry in the browser](https://github.com/SignalK/freeboard-sk/blob/dda7365fdd2e83365baa2934b53819335b3454f7/src/app/lib/services/state.service.ts#L78-L102) and one document for each person on the server. No listener for a change made in another frame was found. **Inference:** two frames start on the same view, and the last one to save wins, for the chart someone opens alone too.
- **Alarms sound twice.** Freeboard-SK shows and sounds alarms itself, and a host would too. No message says which of them does it.
- **`kiosk` is not a mode for a pane.** It hides the toolbars, and [all the alarm cards](https://github.com/SignalK/freeboard-sk/blob/dda7365fdd2e83365baa2934b53819335b3454f7/src/app/app.component.html#L804) with them.
- **Going to the next waypoint runs in an alarm card.** The [countdown is a button on the card](https://github.com/SignalK/freeboard-sk/blob/dda7365fdd2e83365baa2934b53819335b3454f7/src/app/modules/alarms/components/alert.component.ts#L170-L205), so hiding the card stops it.
- **Small frames.** Under 760 px wide, details open as dialogs. It sees the width of the frame, and not of the screen.
- **Each frame is a whole app.** It has its own stream, asks to [keep the screen on](https://github.com/SignalK/freeboard-sk/blob/dda7365fdd2e83365baa2934b53819335b3454f7/src/app/app.component.ts#L477-L481), and runs every extension's background code again.

**Inference:** a good pane needs an id in its address that keeps its settings apart, and a message that says what the host takes care of. What no host claims should stay on, and a claim should lapse when the host stops answering, so that an alarm always has someone to sound it.

### Its own widgets

| Part | Without a map |
| --- | --- |
| Bearing, distance, time and cross-track error to a waypoint | Ordinary values |
| Course, autopilot and anchor controls | Calls to the server's or a plugin's API, with a body. Changing a path isn't enough |
| A list of AIS targets | A list that grows, sorted by closest approach. A tap has to reach the chart |
| Weather | A forecast, which is a series over hours |
| Man overboard | A button that always has to be there. A call that fails is kept in that browser only |
| Routes, waypoints, drawing, measuring, radar and layers | Part of the chart |

Widgets from extensions are web pages. They can show in any frame, as long as they don't need the map.

## Where the projects are heading

- **Skip agreed to widgets from plugins** that draw themselves, in [issue 744](https://github.com/halos-org/skip/issues/744). [Signal K UI ecosystem](../signal-k/signalk-ui-ecosystem.md#skip) has the details.
- **Freeboard-SK is adding to its dashboard side.** A button opens [a side panel with pages of widgets](https://github.com/SignalK/freeboard-sk/pull/1416), merged on 2026-12-01, where its Instruments panel used to open. [A second chart beside the first](https://github.com/SignalK/freeboard-sk/pull/1025) was merged on 2026-10-16.
- **KIP is planning one way to show an old value,** the same in every widget, from the server's own detection of stale data. [Its plan](https://github.com/SK-Addons/Kip/issues/1279) grays the widget and says how long ago it last had data.
- **A Signal K maintainer suggested dashboards made of webapps.** On a request about KIP's chart, tkurki asked whether ["window manager" functionality](https://github.com/SK-Addons/Kip/issues/1039#issuecomment-4180184889) should be part of the admin UI: "Like a dashboard, but the widgets are webapps i guess."

## Not checked

- Nothing was run. Two frames that overwrite each other, double alarms, and sound or a screen kept on inside a frame are read from the code.
- No real person's dashboards were read. The counts are from Skip's default pages.
- Skip was read more closely than KIP. The insides of AIS Radar, Video, Racesteer, the start line picture and the electrical widgets were only skimmed, and so were Freeboard-SK's radar controls, dialogs and settings.
- Skip writes to `self.skip.remote` and its repository has nothing that answers. A separate package may.
- How many people use Freeboard-SK's extension widgets, and how any of the three does on an old tablet.
