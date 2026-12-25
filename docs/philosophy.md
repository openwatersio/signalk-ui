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

| What a plugin provides | Where it shows | State |
| --- | --- | --- |
| Data | Data | Built |
| Notifications | Notifications | Built, with sound that grows more urgent when nobody answers. Taking over the screen is not. See the [spec](specs/notifications.md) |
| Settings | Its page in Add-ons, as a form made from its schema | Built |
| Widgets | Home, and a phone's own home screen | A [draft format](specs/widgets.md). Not built |
| Things on a map | A chart app | Not designed here |

Home opens every webapp on the boat, and will keep doing so. Some jobs, such as a chart, deserve an app of their own.

## Open questions

- How an add-on declares its widgets, in a format that other dashboards can use too. The [widget spec](specs/widgets.md#open-decisions) has a proposal.
- How a plugin adds to a map. Signal K's resources already carry routes, waypoints, notes and charts from plugins to chart apps, which is a place to start.
