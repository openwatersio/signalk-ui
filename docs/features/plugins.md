# Plugins

The Plugins page has everything from the store: plugins, and webapps such as KIP. The ones with a screen are apps on [Home](home.md), where people open them.

In the stock admin UI, installing one, setting it up and reading its log happen in the store, the plugin configuration page and the server log. Here each plugin has one page for all of it.

## One page for each plugin

An installed plugin's page has its switch, its data, its log and its settings. A WebAssembly plugin on a server where WebAssembly is disabled can't run, so its page says so and has no switch. Signal K keeps a data log for Node.js plugins only, so a WebAssembly plugin's log has no "Keep a data log". A webapp with no plugin of its own has nothing to enable or set up, so its page has only About. The settings are a form made from what the plugin declares, with a search box when it's long. [A survey of the 100 most used plugins](../research/plugins-and-settings/plugin-settings-survey.md) says how the form handles their settings. [The plugin report](../../scripts/plugin-report/README.md) checks it again against the plugins as published. A plugin that needs setting up can be saved and enabled in one step. Open, on a plugin that is also an app, shows the app beside the main menu, as it does from [Home](home.md). It asks first when the form has settings that aren't saved yet. A settings screen that a plugin brings itself can't say so, and what was typed there is lost. Saving with a mistake goes to the first setting that needs fixing, and opens the list item it's in if that was closed.

<img src="../screenshots/plugin.png" alt="A plugin's page in dark colors, with its switch, data, log and settings" width="800">

The boat's page in [Settings](settings.md#the-boat) lists the installed plugins too, and [its search](settings.md#finding-a-setting) finds their settings. Both open the plugin's page here.

Installing, updating or uninstalling a plugin takes effect when Signal K restarts. A bar on every page says so, with the button for it. See [Restarting](settings.md#restarting).

## Finding one

There are about 760 plugins. The rest of this page is how people find one among them, and the reasons are in [app stores and the Signal K catalog](../research/plugins-and-settings/app-stores.md).

<img src="../screenshots/plugins-catalog.png" alt="Popular plugins and the categories to browse" width="800">

## Where the good content comes from

Our own names, short lines and categories override the catalog's for the plugins people are most likely to want. They are in the [starter set](../../src/plugins/starter-set.md), which the UI is built from.

## The pages

Pages for finding plugins use the full width of the window. Lists go from one column on a phone to six on a very wide screen, and the page for one plugin puts its details beside the screenshots when there's room. An installed plugin's own page is settings, so it is one column of rows like the rest of them, with the switch, status and links first.

**First page.** Search, then four things:

1. **Popular:** the top plugins by the rule below, six on most screens and up to twelve on very wide ones.
2. **Categories:** the ten from the starter set.
3. **Recently updated:** the same number, from the starter set that have an icon, install and start in the registry's tests, and aren't marked beta or experimental. The catalog records when something was last updated, not when it first appeared, so there's no "New".
4. **All plugins:** everything, by name.

**A line under a name** says what the plugin does. One whose description is only its name has none.

**Search** covers the whole catalog: names, short lines, descriptions, keywords and authors. Word order doesn't matter, "nodered" finds Node-RED, and one wrong letter is forgiven when nothing matches exactly.

**A category** lists starter set plugins first, then others whose catalog category clearly matches, most popular first. It has its own search, which looks only inside that category and offers the whole catalog when it finds nothing. Plugins with no useful category show up only in search and All plugins. That's about half of them.

**A plugin its author has given up on** is left out of Popular and Recently updated. Everywhere else it is listed, including among the installed ones, its row carries the same warning mark as a plugin with any other problem, in gray because nobody can act on it, it counts as a problem in the installed list's filter, and its page says it is no longer maintained.

**One plugin** shows its icon, name, short line and Install, then screenshots, the author's description, and a few facts.

**A plugin without an icon** gets its category's icon on a plain background.

## What counts as popular

Plugins already on the boat are left out. The rest are scored on three numbers from the catalog, with equal weight: weekly downloads, GitHub stars, and how many other plugins recommend them. Each is put on a log scale and compared with the highest, so one huge number can't decide it alone.

Downloads can't be used alone because only 96 plugins have them, and the ones that ship with the server get downloaded with it.

On 2026-12-20 the top six are Derived Data, Charts Provider Simple, Victron Venus, Anchor Alarm, Tracks and InfluxDB 2.
