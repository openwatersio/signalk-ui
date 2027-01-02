# The plugin report

Runs the settings of published plugins through the settings form and says which the form gets wrong. It is how a fault in the form shows up before a boat finds it, and each fault it finds becomes a case in [test/plugin-schemas](../../test/plugin-schemas), which the unit tests run on every change.

[plugins.json](plugins.json) pins the plugins, each to a version and the hash npm gives for it, and the version of the Signal K server they are loaded in. A plugin builds its settings schema in code, so the only way to get a published plugin's real schema is to load it:

1. [schemas.mjs](schemas.mjs) installs the pinned plugins into a server, starts it, and writes down the `schema` and `uiSchema` the server lists for each.
2. [stored.mjs](stored.mjs) makes settings a boat could have stored for each schema: none, `{}`, everything filled in, and what an older version might have left.
3. [The form's test](../../src/settings/pluginSchemas.test.tsx) opens each of those in the form and records what it did and what saving would send.
4. [report.mjs](report.mjs) writes the table.

It runs in the [Plugin report](../../.github/workflows/plugin-report.yml) workflow, when a pull request changes the form in `src/settings` or the report, once a week on `main`, and when started by hand. A change to what the form is built from, such as a new version of RJSF, is checked by the weekly run and not on its pull request. The table is the run's summary, and the results are its artifact. The schemas are not kept: they belong to the plugins' authors.

The weekly run fails when a plugin is wrong, not checked, not loaded or not installed, so it shows as a failed run on `main`. Its summary starts with those plugins and what was found, unless the run failed before any schema was read. A plugin checked in part doesn't fail it. A weekly run that reports on no plugin fails too. On a pull request, and when started by hand, the run succeeds whatever the table says and only reports.

Loading a plugin runs its code. The workflow does it in a container that has the work folder, whose runner it is, and nothing else of the runner, and `schemas.mjs` refuses to start anywhere but in CI on a GitHub-hosted runner unless it is passed `--here`. The job stops on any runner that isn't GitHub-hosted. Don't run it on your own machine.

The server and each plugin are checked against their pinned hash before they are installed, after, and once more before the server starts, by the hash npm recorded for each, and the run stops if one differs. What they depend on is not pinned: npm resolves it on each run.

What a row can say:

| Result          | What it means                                                                                                                                                                                                                               |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| fine            | Every set of settings opened, and the filled-in and older ones were saved with nothing dropped or altered. A new plugin's settings may be refused where its defaults aren't enough to save, and the row says so                             |
| wrong           | The form did something it shouldn't, named in the row. Refusing settings that the schema accepts with the plugin's defaults filled in is one such thing                                                                                     |
| checked in part | Nothing was wrong, but the form refused the filled-in or the older settings, so what saving does to them wasn't seen. The schema doesn't accept those settings either, once the plugin's defaults are filled in, or it can't be read at all |
| not checked     | The plugin failed to give its schema, no settings could be made up for it, or a set didn't run to its end                                                                                                                                   |
| no settings     | The plugin describes none                                                                                                                                                                                                                   |
| not loaded      | The server didn't list the plugin, or loaded another version of it. A plugin that needs its install scripts looks like this                                                                                                                 |
| not installed   | npm couldn't install it, or offers another hash than the pinned one                                                                                                                                                                         |

The report sees less than a person would. It looks for titles and a chosen item's name only at the top of a form, it opens no menu, and its made-up settings fill in no setting that only an `if`/`then` describes.

To move a plugin or the server to a newer version, change its `version` and `integrity` (`npm view <name>@<version> dist.integrity`) and start the workflow.
