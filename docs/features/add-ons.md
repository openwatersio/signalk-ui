# Add-ons

Plugins and webapps are both add-ons here. In the stock admin UI, installing one, setting it up and reading its log happen in the store, the plugin configuration page and the server log. Here each add-on has one page for all of it.

## One page for each add-on

An installed add-on's page has its switch, its data, its log and its settings. The settings are a form made from what the plugin declares, with a search box when it's long. An add-on that needs setting up can be saved and turned on in one step. Saving with a mistake goes to the first setting that needs fixing, and opens the list item it's in if that was closed.

<img src="../screenshots/addon.png" alt="An add-on's page in dark colors, with its switch, data, log and settings" width="800">

Installing, updating or uninstalling an add-on takes effect when Signal K restarts. A bar on every page says so, with the button for it. See [Restarting](settings.md#restarting).

## Finding one

There are about 760 add-ons. The rest of this page is how people find one among them, and the reasons are in [app stores and the Signal K catalog](../research/08-app-stores.md).

<img src="../screenshots/addons-catalog.png" alt="Popular add-ons and the categories to browse" width="800">

## Where the good content comes from

Our own names, short lines and categories override the catalog's for the add-ons people are most likely to want. They are in the [starter set](../../src/addons/starter-set.md), which the UI is built from.

## The pages

Pages for finding add-ons use the full width of the window. Lists go from one column on a phone to six on a very wide screen, and the page for one add-on puts its details beside the screenshots when there's room. An installed add-on's own page is settings, so it is one column of rows like the rest of them, with the switch, status and links first.

**First page.** Search, then four things:

1. **Popular:** the top add-ons by the rule below, six on most screens and up to twelve on very wide ones.
2. **Categories:** the ten from the starter set.
3. **Recently updated:** the same number, from the starter set that have an icon, install and start in the registry's tests, and aren't marked beta or experimental. The catalog records when something was last updated, not when it first appeared, so there's no "New".
4. **All add-ons:** everything, by name.

**Search** covers the whole catalog: names, short lines, descriptions, keywords and authors. Word order doesn't matter, "nodered" finds Node-RED, and one wrong letter is forgiven when nothing matches exactly.

**A category** lists starter set add-ons first, then others whose catalog category clearly matches, most popular first. It has its own search, which looks only inside that category and offers the whole catalog when it finds nothing. Add-ons with no useful category show up only in search and All add-ons. That's about half of them.

**An add-on its author has given up on** is left out of Popular and Recently updated. Everywhere else it is listed, including among the installed ones, its row carries the same warning mark as an add-on with any other problem, in gray because nobody can act on it, it counts as a problem in the installed list's filter, and its page says it is no longer maintained.

**One add-on** shows its icon, name, short line and Install, then screenshots, the author's description, and a few facts.

**An add-on without an icon** gets its category's icon on a plain background.

## What counts as popular

Add-ons already on the boat are left out. The rest are scored on three numbers from the catalog, with equal weight: weekly downloads, GitHub stars, and how many other add-ons recommend them. Each is put on a log scale and compared with the highest, so one huge number can't decide it alone.

Downloads can't be used alone because only 96 add-ons have them, and the ones that ship with the server get downloaded with it.

On 2026-12-20 the top six are Derived Data, Charts Provider Simple, Victron Venus, Anchor Alarm, Tracks and InfluxDB 2.
