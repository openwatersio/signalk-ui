# Settings schemas for the form's test

Each file is a settings schema as a plugin gives it to the server, with settings a boat could have stored for it. [The form's test](../../src/settings/pluginSchemas.test.tsx) opens every one and checks what saving would send.

The schemas are written for this test. They hold what the schemas of published plugins were found to need, by [the survey of plugin settings](../../docs/research/plugins-and-settings/plugin-settings-survey.md) and [the plugin report](../../scripts/plugin-report/README.md). When the report finds a fault, the part of the plugin's schema that shows it is rewritten here in a schema of our own, so that no plugin's schema is copied.

| Field                | What it is                                                                                                         |
| -------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `schema`, `uiSchema` | What a plugin gives the server                                                                                     |
| `stored`             | Sets of stored settings to open the form with. Every file has `never set up`, with no `configuration`, and `empty` |
| `stored[].saved`     | Exactly what a save sends for that set                                                                             |
| `stored[].saves`     | `false` for a set the form won't save as it is, such as one without a setting the schema requires                  |
