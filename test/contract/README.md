# Contract cases

What the web UI and the native apps have to agree on, as inputs and expected results. Each file covers one module, and its `about` says how to read it.

| File                  | Web                                                                                                                            | iOS and Android                   |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------ | --------------------------------- |
| `units.json`          | [src/data/units.ts](../../src/data/units.ts)                                                                                   | `Units`                           |
| `look.json`           | [src/app/look.ts](../../src/app/look.ts)                                                                                       | `Look`                            |
| `backgrounds.json`    | [src/home/backgrounds.ts](../../src/home/backgrounds.ts)                                                                       | `PhotoScene` or `Scene`, `Photos` |
| `data.json`           | [src/data/model.ts](../../src/data/model.ts)                                                                                   | `BoatData`                        |
| `notifications.json`  | [src/notifications/model.ts](../../src/notifications/model.ts)                                                                 | `BoatNotification`                |
| `ladder.json`         | [src/notifications/ladder.ts](../../src/notifications/ladder.ts)                                                               | `Attempt` and `Climbs`            |
| `home.json`           | [src/home](../../src/home)                                                                                                     | `Home`                            |
| `templates.json`      | [src/home/templates.ts](../../src/home/templates.ts)                                                                           | `Template`                        |
| `housekeeping.json`   | [src/notifications/notices.ts](../../src/notifications/notices.ts) and [src/plugins](../../src/plugins)                        | `Housekeeping`                    |
| `settings.json`       | [src/settings/pages.ts](../../src/settings/pages.ts)                                                                           | `BoatSettings`                    |
| `connections.json`    | [src/settings/connections.ts](../../src/settings/connections.ts) and [src/data/sources.ts](../../src/data/sources.ts)          | `BoatConnection` and `Sources`    |
| `servers.json`        | None. The web UI belongs to one server                                                                                         | `Address`, `Access`               |
| `settings-forms.json` | [src/settings/binding.ts](../../src/settings/binding.ts), with the pages in [src/settings/forms](../../src/settings/forms)     | `SettingsFile`                    |
| `widgets.json`        | [src/widgets/fields.ts](../../src/widgets/fields.ts), with the definitions in [src/widgets/builtin](../../src/widgets/builtin) | `WidgetFile`                      |

Change a rule by changing its case here first. The web's tests run these files as they are, except `servers.json`, which only the apps have a use for. Each app runs the copy in its `contract/` folder, which holds the cases from the web commit the app matches, so a new case here doesn't break an app that hasn't caught up. The short names in [src/data/abbreviations.json](../../src/data/abbreviations.json) go with them. So do the built-in widgets in [src/widgets/builtin](../../src/widgets/builtin) and [their schema](../../src/widgets/widget.schema.json), which an app has in `contract/widgets` with `widgets.json` as `cases.json`. They are apart from the rest because an app's tests run every case in `contract`, and an app runs these once it draws widgets from the definitions, as both do. The pages of settings in [src/settings/forms](../../src/settings/forms) go the same way, into `contract/settings` with `settings-forms.json` as `cases.json`, which each app runs, except the ones for a file with `convert`.

`home.json` also says where a page’s things go and what a widget says. The web’s side of those is in [src/test/home.test.tsx](../../src/test/home.test.tsx), and in [test/e2e/grid.spec.ts](../e2e/grid.spec.ts) for the places, which only a browser works out.

## What the web saves

The files in [saved](saved) are about what the web UI saves on the server and the apps read back, or save there themselves. Nothing copies them: the web's tests and both apps' core tests run each file where it is, so a change to one has to pass in all three before it merges. CI runs both apps' core tests when one of these files changes. Each of the three fails for a file or a list in the folder that it doesn't run.

| File                      | Web                                                                  | iOS and Android                                    |
| ------------------------- | -------------------------------------------------------------------- | -------------------------------------------------- |
| `saved/dashboards.json`   | [src/home/saved.test.ts](../../src/home/saved.test.ts)               | `SavedDashboardsTests` and `SavedDashboardsTest`   |
| `saved/unit-presets.json` | [src/data/savedPresets.test.ts](../../src/data/savedPresets.test.ts) | `SavedUnitPresetsTests` and `SavedUnitPresetsTest` |

`unit-presets.json` is about the server's unit presets, which the web UI and both apps change: the ID a new one is saved under, a name another preset has, the kinds of value a preset shows with the units to choose from, what saving sends, what deleting says it does, which files are a preset, and where a preset from a file goes. `WRITE_SAVED=1 npx vitest run src/data/savedPresets.test.ts` writes what the web's code answers into the file. Run `npm run format` after it.

The `dashboards` cases hold each dashboard as the apps show it, with its name, icon and things, and the `bar` cases what a bar along the bottom has room for, which the web has on a phone and the iPad in a narrow window. A `saves` case runs the web's own code for a change to a dashboard and holds what that returns, so a change to what is written shows up as a change to this file. `WRITE_SAVED=1 npx vitest run src/home/saved.test.ts` writes what the code returns into the file; run `npm run format` after it. The cases cover `setPlaces`, which arranges a dashboard, and `putApp`, which puts an app on one. The page gives a new thing a place before it saves, which no case has. An `edits` case adds, names, moves and removes dashboards with the steps the page takes, `withIds` and `pagesToSave` among them, and holds what is saved. No case has a dashboard whose template has been filled in from the boat, which the web does before someone edits it and the apps don't.

A `places` case holds where the web puts each thing on a dashboard, on the wide grid and the upright one. Both apps work that out with `Arrangement` in their core, a copy of the rules in [src/home/places.ts](../../src/home/places.ts), [grids.ts](../../src/home/grids.ts) and [arrange.ts](../../src/home/arrange.ts), and of how `readSaved` in [layout.ts](../../src/home/layout.ts) reads the dashboards, so a change to those rules fails here until the apps follow. A dashboard that version 0.1 or 0.2 saved from a template is the exception: the web adds the widgets the template finds on the boat before it places anything, and the apps don't. Each app still has its own copy of the widget kinds and their sizes, so the cases use numbers at 1x1 and 2x1 and a kind nobody has, and one engine for the smallest a kind comes in.

Keep a test in TypeScript when it is about the web's code rather than a rule, such as whether the same object comes back.
