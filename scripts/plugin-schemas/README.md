# Reading plugins' settings schemas

The tools that made [test/plugin-schemas](../../test/plugin-schemas) for [the survey of plugin settings](../../docs/research/19-plugin-settings-survey.md). They read a plugin's schema from its published source. No plugin is installed, imported or run, and no test needs them: the fixtures are checked in.

Use them to add a plugin, to read a newer version of one, or to read again the plugins whose fixtures can't be checked in. The survey's table names those. What a reviewer filled in for them isn't kept anywhere, so step 3 has to be done again.

Work in a directory outside the repository, here `$W`.

1. **Fetch** a package into a directory of its own. The address is `dist.tarball` in the package's npm manifest.

   ```sh
   scripts/plugin-schemas/fetch.sh $W/packages signalk-tides https://registry.npmjs.org/signalk-tides/-/signalk-tides-2.5.0.tgz
   ```

2. **Read** its schema from the source, and write it to `$W/schemas/signalk-tides.json` as `{ "package", "version", "license", "schema", "uiSchema" }`. The survey used a script that parses the source for this. It isn't here: it interprets code from the package, and it needs hardening before anyone else should run it.

3. **Compare** the result with the source once more. Fill in what is only set when the plugin runs as a new install has it, and list each such part under `assumed`. Where the schema had to be written out by hand, set `verdict` to `wrong`, and the fixture will say so. In the survey a reviewer did this for every plugin, and four schemas had to be written out by hand.

4. **Make** stored settings for it. The last argument is optional: results of the same fixtures through the standard admin UI's form, from which the "saved untouched by the standard admin UI" settings come.

   ```sh
   node scripts/plugin-schemas/gen.mjs . $W/schemas/signalk-tides.json $W/fixtures/signalk-tides.json
   ```

5. **Run** the fixtures through this UI's form, which writes what it found and asserts nothing:

   ```sh
   PLUGIN_SCHEMAS_DIR=$W/fixtures PLUGIN_SCHEMAS_OUT=$W/results.json npx vitest run src/settings/pluginSchemas.test.tsx
   ```

6. **Publish** the ones whose license allows copying, with their notices, and update `FIXTURES` in the test. It writes the whole folder, so `$W/schemas` must hold every plugin that has a fixture, and it stops if one is missing. It marks each set the form refused with `saves: false` and lists them. Check that each is one the plugin's schema really rejects, since the test then expects the refusal.

   ```sh
   node scripts/plugin-schemas/publish.mjs $W/schemas $W/fixtures $W/packages test/plugin-schemas $W/results.json
   ```

The packages are other people's code. Keep each in its own directory, and run nothing from inside one.
