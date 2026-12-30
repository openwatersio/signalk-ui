# Plugin settings schemas

Each file is the settings schema of one published Signal K plugin, as the plugin gives it to the server, with settings a boat could have stored for it. [The form's test](../../src/settings/pluginSchemas.test.tsx) draws every one and checks what saving would send. [The survey](../../docs/research/19-plugin-settings-survey.md) says how they were chosen, read and made.

| Field                  | What it is                                                                                                                                                                                                                     |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `package`, `version`   | The npm package the schema is from                                                                                                                                                                                             |
| `license`, `copyright` | The license the schema is copied under, and the copyright line of the package's license file where it has one                                                                                                                  |
| `source`               | The file and line in the package where the schema is set                                                                                                                                                                       |
| `assumed`              | What was filled in for a part that is only known when the plugin runs                                                                                                                                                          |
| `schema`, `uiSchema`   | What the plugin gives the server                                                                                                                                                                                               |
| `stored`               | Sets of stored settings to open the form with. Every file has `never set up`, with no `configuration`, and `empty`. `saves: false` marks a set the form won't save as it is, such as one without a setting the plugin requires |

The schemas belong to each plugin's authors and are copied here under the license each file names: MIT, ISC, BSD-3-Clause or Apache-2.0. [LICENSES.md](LICENSES.md) has the notices those licenses ask for. Only the schema is copied, unchanged apart from what `assumed` lists. Where a schema is put together as the plugin runs, a reviewer wrote it out from the source, and `assumed` says so. A plugin under another license, or with none stated, has no file here.

Don't edit a schema to make a test pass. If a plugin's schema has a mistake, the form has to cope with it, or the survey's table says that it doesn't.
