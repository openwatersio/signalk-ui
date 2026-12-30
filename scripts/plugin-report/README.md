# The plugin report

Runs the settings of published plugins through the settings form and says which the form gets wrong. It is how a fault in the form shows up before a boat finds it, and each fault it finds becomes a case in [test/plugin-schemas](../../test/plugin-schemas), which the unit tests run on every change.

[plugins.json](plugins.json) pins the plugins, each to a version and the hash npm gives for it, and the version of the Signal K server they are loaded in. A plugin builds its settings schema in code, so the only way to get a published plugin's real schema is to load it:

1. [schemas.mjs](schemas.mjs) installs the pinned plugins into a server, starts it, and writes down the `schema` and `uiSchema` the server lists for each.
2. [stored.mjs](stored.mjs) makes settings a boat could have stored for each schema: none, `{}`, everything filled in, and what an older version might have left.
3. [The form's test](../../src/settings/pluginSchemas.test.tsx) opens each of those in the form and records what it did and what saving would send.
4. [report.mjs](report.mjs) writes the table.

It runs in the [Plugin report](../../.github/workflows/plugin-report.yml) workflow, which can be started by hand. The table is the run's summary, and the schemas and results are its artifact.

Loading a plugin runs its code. The workflow does it in a container that has the work folder and nothing else of the runner, and `schemas.mjs` refuses to start outside CI unless it is passed `--here`. Don't run it on your own machine.

The server and each plugin are checked against their pinned hash before they are installed and again after, and the run stops if anything else is on the disk. What they depend on is not pinned: npm resolves it on each run.

A plugin is "not installed" when npm can't install it or gives another hash than the pinned one, and "not loaded" when the server doesn't list it, which is what a plugin that needs its install scripts looks like.

To move a plugin or the server to a newer version, change its `version` and `integrity` (`npm view <name>@<version> dist.integrity`) and start the workflow.
