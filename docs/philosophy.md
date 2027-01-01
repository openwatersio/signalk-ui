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

This UI is an alpha, and a prototype of these ideas. What it does for the crew and for admins is in the [roadmap](ROADMAP.md#where-it-stands). This is how far the second and fourth principles have got:

| What a plugin provides | Where it shows | State |
| --- | --- | --- |
| Data | Data | Built |
| Notifications | Notifications | Built, with sound that grows more urgent when nobody answers, and then the whole screen. Reaching a phone that is asleep is not. See the [spec](specs/notifications.md) |
| Settings | Its page in Plugins, as a form made from its schema | Built |
| Widgets | Home, and a phone's own home screen | A [draft format](specs/widgets.md). Not built |
| Things on a map | A chart app | Not designed here |

Home opens every webapp on the boat, and will keep doing so. Some jobs, such as a chart, deserve an app of their own.

## What a plugin shouldn't have to build

A plugin exists to know something or do something: read a sensor, fetch a forecast, watch an anchor. Everything around that, such as how it looks at night or where its settings go, is the same job for every plugin, and belongs to the interface showing it. This is the list of those jobs, and it follows from the second and fourth [principles](#principles).

Each entry says what plugins build for themselves today, what the host should give them, and how far that has got. An entry is added whenever a plugin is found building something every plugin needs.

### Light, dark and night colors

- **What plugins build today:** their own color schemes, a switch between them, and sometimes a setting for accent colors. Of 24 webapps on the demo server, 7 read `environment.mode` to follow the boat's day and night setting, and the rest each decide alone. See [the ecosystem research](research/signal-k/signalk-ui-ecosystem.md).
- **Why it's the host's job:** a boat has one answer to "is it night?", and a person has one preference for how the screen looks. A plugin with its own switch is one more place to set it, and one more screen that stays bright at 2 a.m.
- **What the host gives:** anything the host draws, such as a widget, a settings form or a notification, takes the host's colors with no work from the plugin. A plugin drawing its own screen should be told the current look and given the colors to use, so it never asks the person.
- **Where it stands:** forms, widgets and notifications are drawn by this UI and follow its light, dark and night colors. A plugin's own webapp, opened in a frame, is told nothing and keeps its own colors.

### A settings screen

- **What plugins build today:** a custom settings screen that replaces the form the server makes from the plugin's schema. 44 packages in the app store ship one.
- **Why they build it:** mostly not because the generated form was poor. A [survey of all 44](research/plugins-and-settings/plugin-settings-screens.md) found 6 that show only what a schema form would. The rest need something a schema can't say: a button that does something, the plugin's current status, or choices that come from the boat. A custom screen replaces the whole form, so a plugin that needs one button rewrites every field.
- **What the host gives:** a settings schema that can say more. The form made from it gains the three things plugins most often left it to get: a status block the plugin publishes, action buttons, and options fetched from the plugin. With those and a few smaller field kinds, 37 of the 44 would need no screen of their own. The survey lists each addition and how many packages it covers.
- **Where it stands:** this UI makes the form from the schema, and still loads a plugin's own settings screen where it ships one. None of the additions exists.

#### Counter-examples

Three screens do what no declared form could, and each is a tool more than a settings screen: a database migration and repair console, a container manager, and a console for reviewing what an AI agent may do. These are a case for a plugin having a page or app of its own, not for every plugin drawing its settings. Four more are covered in part, and one of them, a ladder of thresholds dragged against the present level, exists purely for how it shows the setting. The survey describes all seven.

### Running a program in a container

- **What plugins build today:** 10 packages run another program in a container, and each has a panel showing its status and version, with buttons to check for an update and apply it. Nine share one helper library for the panel.
- **Why it's the host's job:** installing, updating and watching what runs on the boat is what Plugins is for. A person shouldn't learn a second way to update for each plugin that happens to run in a container.
- **What the host gives:** the plugin's page shows the status and version of what it runs, and updates it, the way it does for the plugin itself.
- **Where it stands:** not designed.

### Requesting access

- **What plugins build today:** 4 packages need a token or a permission from the server, and each builds its own way to request one and have the signed-in admin approve it.
- **Why it's the host's job:** granting access is a security decision, and it should look the same and be reviewed in the same place every time.
- **Where it stands:** not designed.

### Translating its settings

- **What plugins build today:** 4 packages show their settings in more than one language, and each built its own translation, since a schema has no way to carry one.
- **Where it stands:** not designed. This UI is in English only.

## What it asks of Signal K

It runs on a released server as it is. The fifth principle is where the server matters most: a fact that Signal K doesn't hold has to be kept by each app, and then the apps disagree. Ranges for gauges, whether a restart is waiting, and when an alarm was first raised are examples. [Server issues](server-issues.md) has what we ran into, and the roadmap has the [changes we would propose](ROADMAP.md#server-changes-to-propose).

## Open questions

- How a plugin declares its widgets, in a format that other dashboards can use too. The [widget spec](specs/widgets.md#from-a-plugin) has the ways there are, and none is chosen. The [UI host proposal](proposals/ui-host.md#widgets) shows how one of them would look.
- How a plugin adds to a map. Signal K's resources already carry routes, waypoints, notes and charts from plugins to chart apps, which is a place to start.
