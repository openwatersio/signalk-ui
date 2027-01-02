# The settings of the 100 most used plugins, through the form

How well does the form this UI makes from a plugin's schema handle the schemas plugins really have: does it draw them, and does saving keep what was stored?

- **Examined:** the published source of the 100 most used plugins, and every schema in it put through the form in a test, on 2026-12-30. No plugin was installed or run.
- **Versions:** this UI's `main` of that day, with RJSF 6, and the stock admin UI on the `master` branch of signalk-server, which uses RJSF 5.24
- **Informs:** [Plugins](../../features/plugins.md) and [server issues](../../server-issues.md)

## Summary

Of the 100 plugins, 15 declare no settings. The form handled 62 of the other 85 with nothing to fix, and got 23 wrong in three ways. All three came from this UI using a newer version of the form library, [RJSF](https://rjsf-team.github.io/react-jsonschema-form/), than the stock admin UI does:

| What was wrong | Plugins | Why |
| --- | --- | --- |
| A menu showed its choices' values and not their names | 17 | Plugins name choices with `enumNames` in the schema. RJSF 5, which the stock admin UI uses, shows them. RJSF 6 reads names from the uiSchema only. |
| A setting with `default: null` was filled in as `null` | 4 | RJSF 5 takes a default of `null` as no default. RJSF 6 fills it in. For three plugins that saved headings as settings, and for one it left a number that could never be saved. |
| A menu showed "Unsupported field" | 3 | TypeBox writes a menu as `anyOf` constants with no `type`. RJSF 5 draws a picker for it. RJSF 6 has no field for it. |

One plugin, signalk-watch-schedule, is in two rows. All three are fixed, and [the form's tests](../../../src/settings/SettingsForm.test.tsx) have a case for each, cut down from the schema that showed it.

Nothing else was found:

- No schema stopped the form from being drawn.
- No form opened with something to save.
- No save dropped or altered a setting that was stored. That includes a heading the stock admin UI stored: it is kept.

## Checked against the plugins as published

The survey read each schema from source. [The plugin report](../../../scripts/plugin-report/README.md) gets them the sure way: it loads the same 100 plugins, at the same versions, in a Signal K server on a CI runner and asks the server for each schema.

In [a run on 2026-12-30](https://github.com/openwatersio/signalk-ui/actions/runs/52864765493):

- All 100 installed and loaded without their install scripts.
- The same 15 have no settings.
- The form got none of the other 85 wrong. For 78 every set of settings was opened, and the filled-in and older ones were saved. For 7 the made-up settings from an older version lack something the schema requires, so the form rightly refused them and what saving does to them wasn't seen.

Two things were checked by hand against the schemas of that day and are not part of the workflow:

- **The schemas the survey read.** Of the 85, 73 are exactly what the server gives. The 12 that differ have text or choices that are set as the plugin runs, and @meri-imperiumi/signalk-reticulum has 25 settings where the survey could read 14.
- **Whether the report sees faults.** Run over the same schemas on the form as it was before the fixes, it finds 15 plugins wrong, where the survey found 23. The report looks for a chosen item's name only at the top of a form, so it misses the 8 whose unnamed menus are in a list or a group.

## What "saving unchanged" means here

The form offers Save only once something changes, so stored settings can't be saved untouched. What the survey checks is what a save would send besides the change:

- **Never dropped or altered.** Every stored setting comes back as it was, including settings the schema doesn't describe.
- **Defaults are added.** A setting the stored file lacks is saved with its default, and a list it lacks as an empty list. The stock admin UI does the same, and plugins rely on it: for 60 plugins, settings left by an older version come back with the defaults of what was missing. This stays as it is.
- **A menu's first choice is added.** A menu written as `oneOf` with `const` and `title`, with no default, starts at its first choice and is saved unasked. This is RJSF's `constAsDefaults`, and the stock admin UI's RJSF 5.24 does the same. Seen in signalk-einklabel-plugin: a new device row starts as "All discovered devices" and "When a SignalK path changes".

## How the plugins were chosen

The [Signal K plugin registry](https://signalk.org/signalk-plugin-registry/) lists what the app store does. On 2026-12-30 it had 761 packages with the `signalk-node-server-plugin` keyword. Each was scored much as [Popular](../../features/plugins.md#what-counts-as-popular) scores them: downloads, GitHub stars, and how many other plugins name it, each on a log scale and with equal weight. Two things differ. Downloads are npm's for the last month, because the registry has weekly ones for only 79 packages. And a plugin counts as named when another requires it, as well as when one recommends it. Plugins that come with the server are downloaded with it, which puts @signalk/course-provider and @signalk/resources-provider near the top.

Left out before taking the first 100:

- 9 packages npm marks as deprecated.
- 21 that would have ranked but bring their own settings screen, for which this UI draws no form: signalk-derived-data, signalk-container, signalk-questdb, signalk-navico-embedder, @signalk/signalk-to-nmea0183, signalk-nmea2000-emitter-cannon, signalk-virtual-weather-sensors, bt-sensors-plugin-sk, @marineyachtradar/signalk-plugin, signalk-grib-downloader, signalk-openrouter-companion, @signalk/app-dock, signalk-alert-center, signalk-weather-router-plus, signalk-multihelm, @signalk/calibration, signalk-wyoming, signalk-piper, signalk-grafana, signalk-synthetic-values and signalk-crows-nest. [Plugin settings screens](plugin-settings-screens.md) covers those.

## How each schema was read

A plugin's schema is JavaScript, often a function, so it can't be downloaded as a file. Each package was fetched from npm into a directory of its own and never installed, imported or run.

1. **By a script.** It parses the source and works out `schema` and `uiSchema` from literals, constants, spreads, the package's own helpers and TypeBox's builders, without executing anything. Whatever it couldn't work out, it marked.
2. **By a reader.** Every one of the 100 was then compared with its source by a reviewer. The script's reading stood for 75. For 20 the reviewer filled in what is set when the plugin runs, such as a folder or the devices found, as a new install on a boat with nothing discovered has it. For 4 the script had the wrong schema and the reviewer wrote out the right one: signalk-parquet, signalk-to-nmea2000, @signalk/collision-alerts and @signalk/signalk-autopilot.

One schema is only partly known: @meri-imperiumi/signalk-reticulum builds a list for each network interface from a dependency that wasn't read.

## How each schema was tested

Each schema was given up to five sets of stored settings:

- **Never set up:** nothing stored.
- **Empty:** `{}`.
- **Saved untouched by the stock admin UI:** what its form stores for a new plugin, where it lets that be saved.
- **Filled in:** a value for every setting, and for a menu a choice other than its default.
- **From an older version:** the filled-in settings with a third of them gone and one the schema doesn't have.

Each set went through this UI's form in a unit test, which records whether it draws, whether a title or a chosen menu item's name is missing, whether it opens with something to save, and what a save would send. The same sets went through RJSF 5.24 set up as the stock admin UI's [`PluginConfigurationForm`](https://github.com/SignalK/signalk-server/blob/master/packages/server-admin-ui/src/views/ServerConfig/PluginConfigurationForm.tsx) sets it up, so that what both do could be told from what only this UI does.

Where the form refuses a set, as it should when a required setting has no value, nothing is saved and there is nothing to compare.

The schemas themselves aren't in this repository. They belong to the plugins' authors, under licenses that differ, and they are large.

## What the stock admin UI does differently

- **Headings.** Five plugins make a heading or a status row from a setting of type `null`. The stock admin UI saves one more of them as `null` each time the form is saved. This UI adds none unless the schema requires it, and keeps the ones already stored. Three of the five give their headings `default: null`, which is how this UI came to save them too. The other two, signalk-charts-provider-simple and @signalk/collision-alerts, give no default, and this UI never saved theirs. See [server issues](../../server-issues.md#the-standard-admin-ui-saves-headings-as-settings).
- **Empty menus and settings that aren't described.** Three plugins have a schema the stock admin UI can't save, listed in the table. This UI leaves an empty list of choices out and doesn't require a setting that isn't described.
- **Its next RJSF.** The three faults above are what the stock admin UI's form would do to these 23 plugins if it moved to RJSF 6 as it is.

## What neither UI will save

Nine plugins have a set of settings that both forms refuse. None of them is a fault of either form:

- **A required setting with no default.** A new install of openweather-signalk (`apikey`), signalk-forward-watch (`camera_ip`, `camera_pass`), signalk-postgsail (`token`) and signalk-to-influxdb (`database`) can't be saved until those are typed.
- **A required setting that the older settings lack.** The made-up settings from an older version leave out something required in crowd-depth, @meri-imperiumi/signalk-energy-predictor, @rhizomatics/signalk-bluetti-plugin, signalk-forward-watch, signalk-to-influxdb and @signalk/charts-plugin. A boat whose stored settings predate a required setting meets the same refusal, in both UIs, until it is filled in.
- **Made-up values that the schema rejects.** The filled-in settings for @meri-imperiumi/signalk-reticulum don't match the pattern its node addresses must have.

## The standard admin UI and settings in a default list

@meri-imperiumi/signalk-internet has a list whose default holds items, and those items have settings with defaults of their own. Saved untouched on a new install, the stock admin UI stores the list as the plugin wrote it. After any change it stores the items with their defaults filled in, and so does this UI, which only offers Save after a change. A boat ends up with the same settings from either.

## What plugins build into a form

Three plugins, caveman-chartplotter, hoekens-anchor-alarm and signalk-watch-schedule, add a row to their settings for each Signal K path they need, titled with a tick or a cross for whether the boat has it. It is the plugin's status, drawn with the only thing a schema has. [What a plugin shouldn't have to build](../../philosophy.md#a-settings-screen) covers it under a status block.

## The plugins

In order of the score.

| | Plugin | Version | Result | Notes |
| --- | --- | --- | --- | --- |
| 1 | @signalk/freeboard-sk | 3.6.2 | No settings |  |
| 2 | @signalk/course-provider | 1.5.1 | Fine |  |
| 3 | @signalk/resources-provider | 1.6.0 | Fine |  |
| 4 | signalk-charts-provider-simple | 2.39.0 | Fine | The standard UI saves a heading as `null`, and this UI doesn’t. Parts that are set when the plugin runs were filled in as a new install has them. |
| 5 | @meri-imperiumi/signalk-autostate | 0.6.4 | Fine |  |
| 6 | @meri-imperiumi/signalk-logbook | 0.15.1 | Fine |  |
| 7 | @mxtommy/kip | 4.8.5 | Fine | One default depends on the Node.js version. Parts that are set when the plugin runs were filled in as a new install has them. |
| 8 | signalk-tides | 2.5.0 | Fine | Parts that are set when the plugin runs were filled in as a new install has them. |
| 9 | signalk-venus-plugin | 2.5.0 | Wrong: menu choices without their names | Plugin: one setting in a list has no type. |
| 10 | signalk-polar-performance-plugin | 2.2.0 | No settings |  |
| 11 | signalk-anchoralarm-plugin | 2.0.1 | Wrong: menu choices without their names | Plugin: `required` names `radius` and `active`, which the schema doesn’t describe. The standard UI can’t save the form. This UI doesn’t require them. |
| 12 | @signalk/tracks-plugin | 3.10.0 | Fine |  |
| 13 | signalk-polar-management | 1.7.0 | No settings |  |
| 14 | hoekens-anchor-alarm | 2.13.3 | Wrong: headings saved as settings | The standard UI saves a heading as `null`, and this UI doesn’t. Parts that are set when the plugin runs were filled in as a new install has them. |
| 15 | signalk-racer | 2.1.0 | Fine |  |
| 16 | signalk-to-influxdb | 1.11.0 | Fine |  |
| 17 | @meri-imperiumi/signalk-internet | 0.8.0 | Fine | This UI also saves the defaults inside the items of a default list. The standard UI saves them after the first change. The plugin names choices with `options.enum_titles`, which neither UI reads. |
| 18 | @signalk/collision-alerts | 0.11.1 | Wrong: menu choices without their names | The standard UI saves a heading as `null`, and this UI doesn’t. Parts that are set when the plugin runs were filled in as a new install has them. The schema was written out by a reviewer from the source. |
| 19 | @signalk/signalk-autopilot | 2.6.0 | Wrong: menu choices without their names | Parts that are set when the plugin runs were filled in as a new install has them. The schema was written out by a reviewer from the source. |
| 20 | signalk-to-nmea2000 | 2.24.0 | Fine | Plugin: two conversions use the key `RAYMARINE`, so one replaces the other. The tank settings exist only once the boat has tank data. Parts that are set when the plugin runs were filled in as a new install has them. The schema was written out by a reviewer from the source. |
| 21 | signalk-starlink | 1.1.0 | Fine |  |
| 22 | signalk-to-influxdb2 | 2.3.0 | Fine | Plugin: `resolution` is a number whose default is text. Parts that are set when the plugin runs were filled in as a new install has them. |
| 23 | @signalk/open-meteo-provider | 1.4.1 | Fine | Plugin: the uiSchema has `ui-help` where `ui:help` was meant, so neither UI shows it. |
| 24 | @meri-imperiumi/signalk-meshtastic | 1.8.1 | Fine | Plugin: a menu has an empty `oneOf` until a radio is found, which is not valid JSON Schema. The standard UI can’t save the form then. This UI leaves the empty list out. |
| 25 | @rhizomatics/signalk-einklabel-plugin | 1.3.3 | Fine | Parts that are set when the plugin runs were filled in as a new install has them. |
| 26 | signalk-pypilot-newui | 3.28.0 | Fine |  |
| 27 | signalk-mareas-ihm | 2.20.2 | No settings |  |
| 28 | signalk-n2k-switching | 2.1.0 | Fine |  |
| 29 | @signalk/signalk-node-red | 4.6.0 | Fine | Plugin: one choice of `logging` is spelled `falal`. |
| 30 | @meri-imperiumi/signalk-energy-predictor | 0.14.2 | Fine | Parts that are set when the plugin runs were filled in as a new install has them. |
| 31 | signalk-buddylist-plugin | 1.3.1 | Fine |  |
| 32 | @signalk/charts-plugin | 3.10.0 | Fine | Parts that are set when the plugin runs were filled in as a new install has them. |
| 33 | speedandcurrent | 2.6.0 | No settings |  |
| 34 | sk-ais-status-plugin | 1.0.0 | Fine |  |
| 35 | signalk-espos-hmi-designer | 0.17.2 | No settings |  |
| 36 | signalk-espos-manager | 0.12.1 | Wrong: a menu not drawn |  |
| 37 | signalk-stowage-mgmt | 1.5.1 | Wrong: menu choices without their names |  |
| 38 | signalk-tidal-currents | 0.8.1 | Fine | Parts that are set when the plugin runs were filled in as a new install has them. |
| 39 | signalk-underkeel | 0.18.0 | Wrong: menu choices without their names | Parts that are set when the plugin runs were filled in as a new install has them. |
| 40 | signalk-n2kais-to-nmea0183 | 2.0.3 | Fine |  |
| 41 | signalk-rules | 2.4.0 | Fine |  |
| 42 | @signalk/udp-nmea-plugin | 2.0.0 | Fine | Parts that are set when the plugin runs were filled in as a new install has them. |
| 43 | signalk-aiscast | 0.8.1 | Wrong: menu choices without their names | Parts that are set when the plugin runs were filled in as a new install has them. |
| 44 | signalk-saillogger | 6.1.0 | Fine |  |
| 45 | signalk-parquet | 1.0.1 | Wrong: menu choices without their names | The schema was written out by a reviewer from the source. |
| 46 | signalk-path-mapper | 1.3.2 | Fine |  |
| 47 | signalk-target-fusion | 0.3.1 | Fine |  |
| 48 | pypilot-autopilot-provider | 1.1.5 | Fine |  |
| 49 | signalk-forecast-dataset-provider | 0.4.1 | Fine |  |
| 50 | signalk-watch-schedule | 1.2.0 | Wrong: menu choices without their names, headings saved as settings | The standard UI saves a heading as `null`, and this UI doesn’t. Parts that are set when the plugin runs were filled in as a new install has them. |
| 51 | signalk-onaplotter | 0.20.1 | No settings |  |
| 52 | signalk-flags | 1.2.0 | No settings |  |
| 53 | signalk-grib-weather-provider | 0.8.0 | Fine |  |
| 54 | signalk-lume-ti | 0.16.3 | Fine |  |
| 55 | @signalk/aisreporter | 1.5.0 | Fine |  |
| 56 | signalk-wiring | 0.9.10 | Wrong: menu choices without their names |  |
| 57 | @meri-imperiumi/signalk-passage-briefing | 0.16.3 | Fine | Parts that are set when the plugin runs were filled in as a new install has them. |
| 58 | @signalk/vedirect-serial-usb | 1.9.0 | Fine |  |
| 59 | signalk-victron-ble | 0.1.9 | Fine |  |
| 60 | signalk-starlink-offshore | 0.1.3 | Wrong: menu choices without their names |  |
| 61 | @meri-imperiumi/signalk-teltonika-rutx11 | 0.7.3 | Fine |  |
| 62 | pico2signalk | 0.0.21 | Fine |  |
| 63 | signalk-postgsail | 0.6.1 | Fine |  |
| 64 | signalk-esphelm | 0.8.0 | Fine |  |
| 65 | @sailingrotevista/rotevista-dash | 10.0.0 | Fine |  |
| 66 | @meri-imperiumi/signalk-status-tiles | 0.7.0 | Fine |  |
| 67 | ais-forwarder | 0.5.0 | Fine |  |
| 68 | vhfinfo | 0.0.47 | Fine |  |
| 69 | signalk-garmin-race-timer-plugin | 1.0.12 | No settings |  |
| 70 | @noforeignland/signalk-to-noforeignland | 2.0.0 | Fine | Parts that are set when the plugin runs were filled in as a new install has them. |
| 71 | signalk-onvif-camera | 1.4.1 | Fine |  |
| 72 | @rhizomatics/signalk-bluetti-plugin | 2.3.0 | Wrong: menu choices without their names | Parts that are set when the plugin runs were filled in as a new install has them. |
| 73 | signalk-history-widgets | 0.9.1 | No settings |  |
| 74 | signalk-instrument-widgets | 1.3.0 | Fine |  |
| 75 | @rhizomatics/signalk-ble-sensors-plugin | 1.2.0 | Wrong: menu choices without their names | Parts that are set when the plugin runs were filled in as a new install has them. |
| 76 | signalk-espos-charts | 0.2.0 | Wrong: a menu not drawn |  |
| 77 | @canboat/visual-analyzer | 1.20.3 | No settings |  |
| 78 | signalk-pmtiles-plugin | 1.2.2 | Fine | Parts that are set when the plugin runs were filled in as a new install has them. |
| 79 | signalk-weather-map | 0.5.0 | No settings | The plugin’s schema is `null`. |
| 80 | signalk-anchor-mapper | 0.2.2 | Fine |  |
| 81 | signalk-engine-hours | 1.8.0 | Wrong: menu choices without their names |  |
| 82 | advancedwind | 2.11.0 | No settings |  |
| 83 | caveman-chartplotter | 1.7.0 | Wrong: headings saved as settings | The standard UI saves a heading as `null`, and this UI doesn’t. Parts that are set when the plugin runs were filled in as a new install has them. |
| 84 | signalk-web-tracker | 0.2.2 | Wrong: menu choices without their names |  |
| 85 | signalk-sailboat-simulator | 0.6.0 | Fine |  |
| 86 | @meri-imperiumi/signalk-ships-time | 0.1.0 | Fine |  |
| 87 | signalk-distance-to-shore | 0.3.1 | Fine |  |
| 88 | openweather-signalk | 1.2.3 | Fine | Plugin: the default of `type` is `simple`, which isn’t one of its choices, so both UIs ask for a choice before saving. |
| 89 | @meri-imperiumi/signalk-audio-notifications | 1.0.3 | No settings |  |
| 90 | signalk-cloud | 1.8.0 | Wrong: menu choices without their names |  |
| 91 | signalk-forward-watch | 0.3.0 | Fine |  |
| 92 | signalk-grib-processor | 0.1.3 | No settings |  |
| 93 | @sailingnaturali/signalk-dsc | 0.11.0 | Fine |  |
| 94 | signalk-route-planner | 0.9.0 | Fine |  |
| 95 | @signalk/set-system-time | 1.5.0 | Fine |  |
| 96 | crowd-depth | 1.3.0 | Wrong: menu choices without their names | Plugin: two menus have an empty `enum` until the boat has data, which is not valid JSON Schema. The standard UI can’t save the form then. This UI leaves the empty list out. Parts that are set when the plugin runs were filled in as a new install has them. |
| 97 | @captnoliv/signalk-autopolar | 1.5.0 | Fine |  |
| 98 | @meri-imperiumi/signalk-reticulum | 0.11.1 | Wrong: can’t be saved | Checked in part: the lists for each interface come from a dependency that wasn’t read. Plugin: `format: textarea`, which no validator knows. |
| 99 | @meri-imperiumi/signalk-corridor-tile-downloader | 0.6.1 | Fine |  |
| 100 | signalk-updater | 1.0.1 | Wrong: a menu not drawn |  |

## Limits

- The stored settings are generated, not taken from boats.
- Choices that come from the boat, such as devices found, are tested as a new install has them: mostly empty.
- The test opens no menu and adds nothing to a list. It checks the name of a chosen menu item only for settings at the top of a form.
- The reviewers read the source and ran nothing, so a schema that a plugin changes while it runs may differ from what was tested.
- The survey's own reading can't be run again from this repository: the script that read the schemas and the RJSF 5 comparison aren't in it. The plugin report does the same job with the real schemas.
- The script that read the schemas interprets a package's source. It was not hardened against source written to escape it.
