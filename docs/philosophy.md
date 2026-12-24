# Philosophy

Signal K connects a boat's instruments to each other. This UI connects them to the people aboard. It's meant to be the first screen you open on the boat.

These are the ideas behind it. They guide what gets built here, and what is better left to a plugin, another app or Signal K itself.

## Principles

1. **People first.** Home is for whoever is aboard. Administration is there when it's needed.
2. **Plugins provide, interfaces present.** A tide plugin supplies stations, predictions and a tide widget. The chart shows the stations, and Home shows the next high tide. The plugin doesn't need its own map, webapp or shell.
3. **A few interfaces, each with one job.** A chart is for charting. It draws what plugins know about places, and doesn't need its own widgets or alert system.
4. **Declare it, don't draw it.** A plugin says what it has to show. The interface showing it handles units, night colors, size and layout. Custom pages and iframes are a last resort.
5. **Signal K holds the facts.** Units, alarm limits and acknowledgments live in the server, so every app agrees.
6. **Shared formats, replaceable interfaces.** Another dashboard or chart can use the same widgets and data. Nothing a plugin provides should require this UI.

## Where it stands

This UI is an alpha, and a prototype of these ideas. What it does for the crew and for admins is in the [roadmap](plans/roadmap.md#where-it-stands). This is how far the second and fourth principles have got:

| What a plugin provides | Where it shows | State |
| --- | --- | --- |
| Data | Data | Built |
| Notifications | Notifications | Built. Sound and escalation are not. See the [spec](specs/notifications.md) |
| Settings | Its page in Add-ons, as a form made from its schema | Built |
| Widgets | Home | Not built. Home's own widgets are written in a [draft format](specs/widgets.md) that plugins could use too |
| Things on a map | A chart app | Not designed here |

Home opens every webapp on the boat, and will keep doing so. Some jobs, such as a chart, deserve an app of their own.

## What it asks of Signal K

It runs on a released server as it is. The fifth principle is where the server matters most: a fact that Signal K doesn't hold has to be kept by each app, and then the apps disagree. Ranges for gauges, whether a restart is waiting, and when an alarm was first raised are examples. [Server issues](server-issues.md) has what we ran into, and the roadmap has the [changes we would propose](plans/roadmap.md#server-changes-to-propose).

## Open questions

- How an add-on declares its widgets, in a format that other dashboards can use too. The [widget spec](specs/widgets.md#open-decisions) has a proposal.
- How a plugin adds to a map. Signal K's resources already carry routes, waypoints, notes and charts from plugins to chart apps, which is a place to start.
