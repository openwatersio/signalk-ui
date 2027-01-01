# Plugin settings screens: why plugins write their own

Why do plugins write their own settings screens, and could a form made from a schema have done the job? A Signal K plugin can replace the form the server makes from its schema with a screen of its own.

- **Examined:** the source of all 44 npm packages with the keyword `signalk-plugin-configurator`, on 2026-12-22. None was run, and no panel was compared with its plugin's schema field by field.
- **Versions:** each repository's default branch or the published package, as it was that day
- **Informs:** [what a plugin shouldn't have to build](../../philosophy.md#a-settings-screen)

Whether a declared form could cover a panel is a judgment from reading it, not something tried.

## Summary

- **A poor form alone explains few of them.** 6 of the 44 show only the fields a schema form would. The other 38 do something a schema can't say: 21 exist mainly for buttons that do things, 6 for choices that come from live data, 6 for a rich editor, 4 for live status and 1 for fields that depend on other fields.
- **A custom screen replaces the whole form.** A plugin that needs one button has to rewrite every field. So the count of custom screens overstates how much custom work plugins wanted to do.
- **Three additions to a declared form cover most of them:** a status block the plugin publishes (about 31 packages would use it), action buttons (about 26) and options fetched from the plugin (about 22).
- **With those and a few smaller additions, 37 of 44 need no screen of their own.** 3 are covered by a good renderer alone and 34 need the additions. 4 are partly covered. 3 are not.
- **The three that aren't covered are tools, not settings:** a database migration and repair console, a container manager and a permission review console. Each would sit better as a page or app of its own beside a generated form.
- **10 packages build the same panel** for a program they run in a container: its status, its version, and checking for and applying updates. Nine share one helper library for it.

## Why each screen exists

Each panel is sorted by the main thing it does that a plain schema form doesn't.

| Main reason | Packages | What it means |
| --- | --- | --- |
| Actions and flows | 21 | Buttons that do something: test a connection, scan, sign in, update, import, repair |
| A nicer form only | 6 | The fields a schema form would show, regrouped or translated |
| Options from live data | 6 | Choices that come from the boat or the plugin: paths, found devices, model lists |
| A rich editor | 6 | Dragging to order, tables with a chart, a threshold ladder, a review console |
| Live status or preview | 4 | Readings, health and previews beside the settings |
| Dependent fields | 1 | Fields that appear or change with other fields |

## What a declared form would need

Counts overlap, since a panel usually needs several, and are approximate.

| Addition | Packages | Notes |
| --- | --- | --- |
| A status block the plugin publishes | 31 | State, a few named values, links, a QR code, status for each row |
| Action buttons | 26 | With a confirmation, progress and a result |
| Options fetched from the plugin | 22 | Versions, models, voices, webapps, network interfaces |
| A managed-container block | 10 | Status, version, and checking for and applying updates |
| A list of found items | 8 | Scan, add, and a form for each item |
| A Signal K path and source picker | 8 | |
| Dependent fields | 6 | Standard JSON Schema already says this. It only needs a renderer that follows it |
| Lists as tables, with reordering | 6 | |
| Translated titles and descriptions | 4 | JSON Schema has no way to say this, and each of the four built its own |
| An access grant given by the host | 4 | The plugin asks for a token or permission, and the signed-in admin approves |
| Fields that know their unit | 3 | |
| A file upload or a file on the server | 3 | Two packages use the browser's file dialog to guess a path on the server |

## The packages

Downloads are npm's for the last month. `signalk-` is left off most names.

| Package | Downloads | What its screen does | Main reason | Could a declared form cover it |
| --- | --- | --- | --- | --- |
| @signalk/app-dock | 21,573 | Pick and drag webapps into order, with a preview of the dock | Rich editor | With options and a reorderable list. The preview is lost |
| @signalk/signalk-to-nmea0183 | 21,260 | A list of sentences with the paths each needs and their live values | Live status | With status for each row |
| openrouter-companion | 4,078 | Keys, a model list, a test, prompts and past reports | Actions | Partly. The report viewer is app content |
| container | 3,501 | Manages containers, streams logs, runs diagnostics, sets resource limits | Actions | No |
| grib-downloader | 3,017 | Requests a token from a remote server, in French and English | Actions | With an action, status, translation and an access grant |
| multihelm | 2,643 | Approves its own access request, installs apps, shows status | Actions | With an access grant and status |
| route-weather | 2,347 | Two fields, one with a fetched default | Nicer form | With fetched options |
| alert-center | 2,126 | Notification services with fields for each type, and quiet hours | Nicer form | Yes |
| bt-sensors-plugin-sk | 2,005 | Scans, shows a form for each device and its signal strength | Live options | With a found-items list and status |
| questdb | 1,856 | Database migration, repair, export, GPX import, updates | Actions | No |
| czone | 1,835 | Uploads or reads a network configuration, links switches | Actions | With a file, actions, options and status |
| @marineyachtradar/signalk-plugin | 1,599 | Status, choosing a version, updating | Actions | With a container block |
| noaa-space-weather | 1,437 | Three thresholds dragged on a ladder that shows the present level | Rich editor | Partly. Three fields and a status line do the job less clearly |
| home-assistant | 1,338 | A tree of devices and sensors to filter, select and rename | Live options | With a found-items list and a path picker |
| crows-nest | 1,113 | Data source settings and each source's health | Live status | With status and unit fields |
| vaarweginformatie-blocked | 1,096 | Plain fields in German and English, file pickers, a color | Nicer form | With translation and a file field |
| virtual-weather-sensors | 1,024 | Tests an API key, shows usage, orders providers | Actions | With an action, status and a reorderable list |
| ollama | 1,017 | Pulls models, manages connections, updates | Actions | With a container block and actions that show progress |
| grafana | 981 | Sets a password, updates, shows status | Actions | With a container block and an action |
| edge-link | 960 | A form for each connection that changes with its mode | Dependent fields | Yes |
| nmea2000-emitter-cannon | 933 | A catalog of conversions, mapping tables, a wizard, an advisor to approve or reject | Rich editor | Partly. The advisor's review needs code |
| weather-router-plus | 789 | Downloads, rebuilds, a list of meshes, unit fields | Actions | With actions, status, options and unit fields |
| chart-locker | 610 | Rescans, clears a cache, shows usage | Actions | With actions and status |
| synthetic-values | 602 | Paths with several sources, their live sources, tuning for each | Live options | With a found-items list and status |
| mcp | 540 | Reviews and approves discovered operations | Rich editor | No |
| navico-embedder | 527 | Drags webapps between two lists, requests a token | Rich editor | With two reorderable lists, options and an access grant |
| jukebox | 486 | Settings, zones, status, updates | Actions | With a container block |
| alecoair | 379 | Account sign-in, discovery, devices, a data-point inspector | Actions | Partly. The inspector needs code |
| shelly2 | 359 | Found devices, live values, settings for each | Live options | With a found-items list and status |
| opencpn | 282 | Status, a link to open it, updating | Actions | With a container block |
| navico-routes | 247 | A found display address and some switches | Live options | With fetched options |
| venus-matter | 244 | A QR pairing code, resetting pairing, device switches | Live status | With status that holds a QR code, and an action |
| vcan-logplayer | 216 | Plain fields in German and English, a folder picker | Nicer form | With translation and a file field |
| autologin | 208 | Warnings, and setting or clearing this browser's cookie | Actions | With an action and status |
| ais-navionics-converter | 207 | A long plain form in German and English, a list of CAN interfaces | Nicer form | With translation and fetched options |
| @signalk/calibration | 191 | Input and output tables with a chart of the curve | Rich editor | With a table and a chart |
| wyoming | 190 | Services, satellites, voices, status | Actions | With a container block, a found-items list and options |
| webhook-bridge | 189 | A list of paths, a live preview of what is sent, retry | Live status | With a path picker and a preview from the plugin |
| daly-bms-ble | 177 | A Bluetooth scan to add batteries | Live options | With a found-items list |
| victoriametrics-history-provider | 172 | A form in tabs with dependent fields | Nicer form | Yes |
| espos-stream | 171 | Status, making a token, updates | Actions | With a container block and an action |
| openwakeword | 163 | Settings, a list of wake words, updates | Actions | With a container block |
| piper | 136 | Voice settings, updates | Actions | With a container block and options |
| whisper | 136 | Model settings, updates | Actions | With a container block |

## The ones a declared form can't cover

- **[signalk-questdb](https://github.com/dirkwa/signalk-questdb/blob/HEAD/src/configpanel/PluginConfigurationPanel.tsx)** migrates from InfluxDB in steps: it detects the old database, lets the person choose what to bring, previews the paths, and can be resumed, canceled or undone. It also repairs a damaged database, with a choice that loses data, exports date ranges and imports GPX files. These are long jobs with branches.
- **[signalk-container](https://github.com/dirkwa/signalk-container/blob/HEAD/src/configpanel/PluginConfigurationPanel.tsx)** lists containers to start, stop and remove, streams their logs, and runs a diagnostic report that suggests fixes.
- **[signalk-mcp](https://github.com/arodus/signalk-mcp/blob/HEAD/ui/panel.mjs)** is a review console for what an AI agent may do on the boat. It lists the operations it found, marks one for review when its meaning changes, and holds decisions as a draft.

Four are covered in part:

- **[nmea2000-emitter-cannon](https://github.com/NearlCrews/signalk-nmea2000-emitter-cannon/blob/HEAD/src/panel/components/advisor/AdvisorPanel.tsx):** a good table covers its mapping tables. Its advisor proposes changes for the person to approve or reject, and that needs code.
- **alecoair:** its inspector shows the raw values a device reports and lets the person give each a role.
- **noaa-space-weather:** thresholds are dragged on a ladder that redraws what each level means. This is the clearest case of a screen that exists for how it shows the setting, not for what it does.
- **[openrouter-companion](https://github.com/NearlCrews/signalk-openrouter-companion/tree/HEAD/src/configpanel):** its history of past reports is something to read, not a setting.

## Not checked

- How any panel looks or whether it works.
- Whether a panel drops or adds settings compared with its plugin's schema.
- Whether the server still shows the generated form beside a custom screen. One package's comments say it does, and another's say the custom screen replaces it.
