# One Settings for the server, plugins and preferences

Research for [Settings](../../features/settings.md) and [where things live](../../structure.md). It reviews three ideas, and says what was decided and what comes first:

1. Plugin configuration moves into Settings, beside the server's own settings.
2. A plugin can declare a setting as a user preference instead of a server setting. This UI's own preferences, such as Appearance, Units, Sound and the Home background, are declared the same way.
3. The server describes its settings with the same schema that plugins use.

Researched 2026-12-28. "This UI" is what was on `main` on 2026-12-29. The server is Signal K 2.38.2 unless another version is named. Everything said about code was read in the file that is linked or named. Nothing was run for this note.

## Summary

- **Reaching plugins from Settings comes first.** Settings lists the plugins, and each opens the page it has today. It is mostly a change of navigation.
- **"Preference or server setting" is really three places.** A value can belong to this device, to a signed-in person on every device, or to the boat. This UI already uses all three. Colors and Sound stay on the device, Units and the Home background follow the person, and both of those have a default for the boat.
- **Preferences that plugins declare are deferred,** and so is describing this UI's own preferences as data. No plugin was found that is waiting for them. The proposed format is in [an issue](https://github.com/openwatersio/signalk-ui/issues/236).
- **This UI already draws its server settings from JSON Schema,** through the same form as plugins. The schemas are TypeScript, so the iOS and Android apps can't use them. Making them data is useful even if the server never adopts them.

## Decisions

1. **Each preference says whether it belongs to the device or to the person.** Colors and Sound stay on the device, and Units and the Home background stay with the person.
2. **Settings lists the plugins, and each opens its own page.** This is option A in [where plugin configuration goes](#where-plugin-configuration-goes). Moving all of Plugins into Settings, option B, might make sense later.
3. **Plugins have to be able to define preferences while they run.** A file named in `package.json` works only for preferences that never change. It is a possible first step.
4. **As much of the server's settings as possible becomes schemas that all three interfaces draw.** What doesn't fit is dealt with later. [Settings pages as schemas](settings-as-schemas.md) goes through every page.
5. **A list can be put in order by dragging,** where the `uiSchema` says that it can be reordered.

## Where settings live today

### Preferences in this UI

| Setting | Belongs to | Where it is kept | Who can change it |
| --- | --- | --- | --- |
| Colors, under Appearance | This device | The browser, `signalk-ui.theme` ([theme.ts](../../../src/app/theme.ts)). iOS keeps `appearance` in its user defaults ([SettingsView.swift](../../../ios/SignalK/SettingsView.swift)), and Android in its `device` preferences ([Appearance.kt](../../../android/app/src/main/kotlin/io/openwaters/signalk/Appearance.kt)) | Anyone at the screen |
| Sound and its volume | This device | The browser, `signalk-ui.sound` ([sounder.ts](../../../src/notifications/sounder.ts)). The apps have Alerts instead, kept on the phone | Anyone at the screen |
| Preferred units | The person, over a default for the boat | The person's preset is on the server, at `applicationData/user/unitpreferences/1.0.0`. The boat's is at `/signalk/v1/unitpreferences/config` ([unitPresets.ts](../../../src/data/unitPresets.ts)) | Their own: someone signed in who can write. The boat's: an admin, or anyone while security is disabled |
| Home background | The person, over a default for the boat | On the server, at `applicationData/user/signalk-ui/1.0.0` under `home/background`, with the boat's under `global`. For someone who can't save there, in the browser under `signalk-ui.home` ([useLayout.ts](../../../src/home/useLayout.ts)) | Their own: anyone. The boat's: an admin |
| Whether the side menu is folded | This device | The browser, `signalk-ui.menu` ([menuFold.ts](https://github.com/openwatersio/signalk-ui/blob/c4cd43ebdebcb148827a78c10db620a8a8579ce9/src/app/menuFold.ts)). It isn't in Settings | Anyone at the screen |
| Use as default server landing page | The boat | The configuration of this plugin, from its `schema` ([plugin/index.cjs](../../../plugin/index.cjs)) | An admin |

The Home specification has a group that isn't built, [This screen](../../specs/home.md#this-screen), for what belongs to a display and not to a person: its name, its layout and keeping awake, among others. It lists Colors and Sound there too. All of it is kept on the device.

### Plugin configuration

- **Declaring it.** A plugin has a `schema`, which is JSON Schema, and an optional `uiSchema`, which says how to draw it. Either can be a function, so a plugin can build its choices from what is on the boat ([plugin configuration](https://github.com/SignalK/signalk-server/blob/v2.38.2/docs/develop/plugins/configuration.md)).
- **Reading it.** `GET /skServer/plugins` returns every plugin with its schema, uiSchema, status message and saved configuration. It is for admins only. A plugin can open its own routes to other people, but not the ones for its configuration (`pluginAuthenticationMiddleware` in [tokensecurity.ts](https://github.com/SignalK/signalk-server/blob/v2.38.2/src/tokensecurity.ts)).
- **Saving it.** `POST /skServer/plugins/<id>/config` replaces the whole file for that plugin and restarts the plugin, without checking the values against the schema ([plugins.ts](https://github.com/SignalK/signalk-server/blob/v2.38.2/src/interfaces/plugins.ts)).
- **Drawing it here.** The settings are on the plugin's page under Plugins ([PluginSettings.tsx](../../../src/settings/PluginSettings.tsx)). The form is [react-jsonschema-form](https://github.com/rjsf-team/react-jsonschema-form) with this UI's own rows and controls ([SettingsForm.tsx](../../../src/settings/SettingsForm.tsx)). The library handles nested objects, lists, `oneOf`, `anyOf`, `dependencies`, defaults and validation. This UI replaces the checkbox, select, radio, checkboxes and textarea widgets ([widgets.tsx](../../../src/settings/widgets.tsx)). It has no code for `ui:field` extensions such as `collapsible`, which the server's documentation shows. A form that fails to draw offers the standard admin UI.
- **Screens of their own.** 44 packages bring their own settings screen, which runs in a frame. [Plugin settings screens](plugin-settings-screens.md) found that 37 of them could be a declared form with a few additions.
- **On iOS and Android.** Neither app draws plugin settings. They are the [last stage](../../native/PLAN.md#stages) of the plan for the apps, as a native form for the common shapes and a web view for the rest. The apps also open the boat's own settings in a web view today.

### Server settings

| Settings | Endpoint | How the server describes them |
| --- | --- | --- |
| Ports, HTTPS, discovery, logs, interfaces, course and notification options | `/skServer/settings` | A fixed shape written out by hand. Most of it is saved unchecked |
| Data timeouts | Part of the same | A schema that checks what is saved, not served to clients |
| Boat | `/skServer/vessel` | A fixed shape, with a schema for the hull type alone |
| Source priority, source names, ignored instance conflicts | `/skServer/priorities` and others | Schemas that check what is saved, not served |
| Security, users, devices | `/skServer/security/...` | Fixed shapes, with checks in code |
| Connections | `/skServer/providers` | Free-form options for each type. The forms and defaults are in the admin UI ([server issues](../../server-issues.md#a-connections-defaults-are-in-the-admin-ui)) |
| Units | `/signalk/v1/unitpreferences/...` | Fixed shapes, with checks in code. Presets are files |

The first five rows are from [serverroutes.ts](https://github.com/SignalK/signalk-server/blob/v2.38.2/src/serverroutes.ts), and the other two from `src/interfaces/providers.ts` and `src/interfaces/unitpreferences-api.js`. The server's schemas are written with [TypeBox](https://github.com/sinclairzx81/typebox), which produces JSON Schema. They have limits and types, and no titles.

Only one file in the stock admin UI uses the form library, `PluginConfigurationForm.tsx`. Its forms for server settings are written by hand.

This UI does describe server settings as JSON Schema: the boat, antennas, network, data logs, server features, data timeouts, security, users, devices and connections, in [src/settings](../../../src/settings). They go through the same form as a plugin's, and the search in Settings reads the same schemas ([pages.ts](../../../src/settings/pages.ts)). Plugins' settings [aren't in that search](../../structure.md#search).

## Three places a setting can belong

### What each one can do

| | This device | This person | The boat |
| --- | --- | --- | --- |
| Kept in | The browser, or the app's own storage | The server's `applicationData/user` | Plugin configuration, server settings, or `applicationData/global` |
| Follows someone to another device | No | Yes | Yes |
| Works when nobody is signed in | Yes | No | It can be read where the boat allows viewing |
| Works with security disabled | Yes | No, the server has no `applicationData` then | Plugin and server settings do. `applicationData/global` doesn't |
| Someone who can only read can change it | Yes | No, saving needs write access | No |
| Lost when the browser's data is cleared | Yes | No | No |

The limits are in [applicationData.js](https://github.com/SignalK/signalk-server/blob/v2.38.2/src/interfaces/applicationData.js), and two are described in [server issues](../../server-issues.md#application-data-doesnt-exist-with-security-disabled).

The server has no storage for a device that a person signs in on. A device manager with storage for each device was proposed in [#2508](https://github.com/SignalK/signalk-server/issues/2508) and [#2524](https://github.com/SignalK/signalk-server/pull/2524). Both are closed without being merged. The author says that part may return as a proposal of its own.

A device that was given access through a request is different. The server uses its device ID where a person's username would be, so its `applicationData/user` is its own (`tokensecurity.ts`, read, not tried). A tablet approved as a device with write access therefore already has units of its own, and they survive clearing the app as long as the device keeps its ID. That covers the iOS and Android apps when someone used Request access.

### Which preference belongs where

Each one stays where it is.

| Preference | Belongs to | Why | Alternative |
| --- | --- | --- | --- |
| Colors | This device | A phone in a bunk and a display at the helm have different light at the same moment | The person, with a choice for one device over it |
| Sound | This device | One screen on the boat should sound at night, and the phone beside someone's head may not | None that is worth having |
| Preferred units | The person, over the boat's default | The server works out display units for whoever asks. Another place would mean converting them again here, against [Signal K holds the facts](../../philosophy.md#principles) | This device, by giving the tablet its own account or device access |
| Home background | The person, over the boat's default | It is kept with the person's dashboards | This device, for a display with its own look |

The other reading of the idea is that every preference is per client. That is simpler to explain. It would stop a person's background from following them, would copy what the server already does for units, and would need a migration for people who chose a background in releases 0.1.0 to 0.3.0.

Home Assistant shows that this choice matters. Its themes [belong to the account](https://www.home-assistant.io/docs/configuration/user-configuration/), while other options apply to "the device you are currently using". A user [reports](https://community.home-assistant.io/t/tying-themes-to-profile-rather-than-browser-app-instance-is-a-huge-regression/984373) that themes were per browser until release 2026.2, and calls the change a regression because their displays need different themes. One reply prefers it, and says both ways have their advantages.

### Cases that don't fit neatly

- **A tablet the crew shares.** It is signed in as one person, so that person's units and background are everyone's on it. An account for the boat, or device access, avoids this today.
- **Nobody signed in.** A personal preference has nowhere to go. The background falls back to the browser. Units of their own can't be chosen, and the boat's only when security is disabled, as below. A declared preference should fall back to the device unless the server owns the value, as it does for units.
- **Security disabled.** Choosing units on the first page of Settings changes them for the whole boat. The page says "How values are shown on this boat." The same control then has another scope, so the page has to say where a choice goes and can't assume it from the declaration.
- **Night on one screen only.** This works because Colors belongs to the device. It would break if Colors followed the person.
- **A person and a device at once.** Someone may want feet everywhere except on one display. That needs a device value over a personal one. Nothing here proposes it until someone asks.

## How a plugin would declare a preference

A preference can't be declared in the plugin's existing `schema`. Only admins can read that, and its values are saved once for everyone. It needs a second declaration that crew can read. [Let plugins offer preferences in Settings](https://github.com/openwatersio/signalk-ui/issues/236) has the proposed format, the ways a plugin could declare it, where the values are kept and what is still open.

## Where plugin configuration goes

### What changes hands

People asking "where do I change this?" shouldn't have to know whether the server or a plugin does the job. That matters more as server functions move into plugins. History is an example today: Settings has a [History](../../features/settings.md) page that chooses a plugin, and that plugin's own settings are elsewhere.

There is a real cost. In the stock admin UI, installing a plugin, configuring it and reading its log are in three places. This UI's answer is [one page for each plugin](../../features/plugins.md#one-page-for-each-plugin). Moving only the form into Settings would split that page again, and the design guidelines say that [a thing has one home](../../design/README.md).

### Options

| Option | For | Against |
| --- | --- | --- |
| **A. Two ways to one page.** Settings lists the plugins, and each row opens the page the plugin has today. The search in Settings finds plugins' settings too | Nothing is split, no address changes, and it can be undone | Plugins is still a place of its own in the menu |
| **B. All of Plugins moves into Settings,** with the store, updates and status | One place for admins. It frees one of the five places on a phone, and the apps need no new tab | The store is not a setting. It becomes harder to find, and a large boat's list of plugins fills Settings |
| **C. Only the form moves.** Settings has the configuration, Plugins has the rest | Closest to the idea as stated | Two pages for each plugin, and a log and a status far from the settings they explain |

**A comes first.** B can be decided on once people have used A. Home Assistant does B, and keeps its [integrations inside Settings](https://www.home-assistant.io/getting-started/integration/).

In option A the boat's page gets a group after Data and before Server. "Plugins" is the word this UI uses for the page and for anything from the store, so it can be the group's title. With many plugins, one row that leads to the installed list is better than a long group.

### Putting a plugin's settings beside the server's by subject

The strongest form of the idea has no list of plugins at all. A tide plugin's station would be under Data, beside timeouts and units. That is attractive and premature. Nothing in a plugin's schema says which group it belongs to, and the plugin's own category is about finding it in the store. It is worth trying by hand for one case, History, where the server already treats plugins as interchangeable providers.

## The server describing its own settings

### What is realistic

Most of the server's settings are switches, numbers and short text, and this UI already describes them as schemas. The gap is where those schemas are. They are inside this UI, so each new server setting has to be added by hand here. One is waiting now: the server's `master` branch has an option named `httpAlongsideSsl` in `/skServer/settings` that isn't in 2.38.2, and nothing in this UI's source mentions it.

The server is already moving in this direction for another reason. [#2551](https://github.com/SignalK/signalk-server/issues/2551) asks for checks on what `/skServer/settings` saves, and a contributor there says that the settings "should get TypeBox schemas". [#3368](https://github.com/SignalK/signalk-server/pull/3368), merged after 2.38.2, adds the first part. Add titles and descriptions to a schema that checks a setting, and it can also draw it.

### What stays bespoke, and why

[Settings pages as schemas](settings-as-schemas.md#page-by-page) says for every page what doesn't fit a schema and what would have to change. In short:

- **Forms already:** Boat, data timeouts, network, security options, server features, GPS antennas, and each connection, user and device. They need a description of how they load and save, conditions, and choices from the server.
- **Lists of things:** users, devices, connections, data logs and unit presets. They need a format for a list, and for what is live in it.
- **Not forms:** enabling and disabling security, finding connections on the network, access to another server, the live log, restoring a backup, editing a unit preset and choosing a photo. Each platform draws its own.
- **Waiting for the server:** source priority, and the rules for saving a connection.

A settings schema would also need one thing plugins don't: whether a change waits for a restart. The server doesn't say so today, and this UI [keeps its own list](../../server-issues.md#nothing-says-that-saved-settings-wait-for-a-restart). A keyword on the property would fix that for every client.

### Is it premature?

As a request to the server, yes. As work inside this UI, no. The iOS and Android apps need these schemas as data in order to draw the boat's settings themselves. If this UI ships them as files that all three read, the server can adopt the files later or not at all.

What would justify proposing it upstream: the files have drawn the same pages on three platforms, the server's own schemas cover all of `/skServer/settings`, and a maintainer wants clients to read them. Until then this UI's titles can lie over the server's keys without overriding what is stored.

## Other platforms

- **VS Code** is the closest model: one schema format, a scope for each setting, and one Settings editor for the program and its extensions. Its scopes are about machines, windows and folders. Settings with a `machine` scope [aren't synchronized](https://code.visualstudio.com/api/references/contribution-points#contributes.configuration), which is the same split as device and person.
- **Home Assistant** configures integrations inside Settings and keeps a person's own options on their profile, in parts for the account and for the device ([documentation](https://www.home-assistant.io/docs/configuration/user-configuration/)).
- **Grafana** has a theme, home dashboard and time zone for the server, the organization, the team and the person, and [the lowest level wins](https://grafana.com/docs/grafana/latest/administration/organization-preferences/). It is the model for a boat's default under a person's choice.
- **Homebridge** makes plugin forms from a `config.schema.json` file in the package, so they can be read without running the plugin ([comparable platforms](../comparable-products/comparable-platforms.md)).

## Plan

### First: reach plugins from Settings

- **What people see:** admins find plugins on the boat's page, and searching Settings finds a plugin's settings. Both open the plugin's page.
- **In this UI:** option A above. The search reads each plugin's schema as it reads the server's. A plugin with a screen of its own is found by its name, since that screen can't be searched. The apps list the plugins with their own controls, and the settings behind each row open in a web view.
- **Server change:** none.
- **Migration:** none. `/plugins` and every address under it stay, as do the `/addons` addresses that already redirect.
- **Risk:** low. Schemas made by a function can be slow or change, so the search uses what `/skServer/plugins` last answered.
- **Unblocks:** the choice between A and B, with something to look at.

### Next: the server's settings as data

- **What people see:** on the web, lists that can be put in order are dragged. On iOS and Android, pages such as Boat and Data timeouts become native instead of opening in a web view.
- **In this UI:** the schemas in `src/settings` become JSON files, each with a description of how the page loads and saves. The apps get them by the route the built-in widgets take, as files in `contract`. Conditions on the server's answer and choices from the server come next, which covers most of the pages that are forms already. GPS antennas, Server features and saving a connection need more, which is [listed page by page](settings-as-schemas.md#page-by-page). [What to add to the format](settings-as-schemas.md#what-to-add-to-the-format) has the order. What doesn't fit keeps its own page, and opens in a web view in the apps until it has one there.
- **Server change:** none.
- **Migration:** none. The stored settings and the addresses are the same.
- **Risk:** medium. A bug here can save a wrong server setting, so each file is checked by loading and saving real settings unchanged. The native form is the larger job, and plugins' forms need it anyway.
- **Unblocks:** drawing plugin settings in the apps, and a concrete proposal for the server.

### Later: propose the settings schemas to Signal K

- **What people see:** settings from a newer server show up without an update to this UI.
- **In this UI:** it prefers what the server describes, and uses its own files for older servers.
- **Server change:** yes, a read-only address for the settings schemas, with titles and whether each setting waits for a restart.
- **Migration:** none.
- **Risk:** high, because it depends on other people and lasts. Nothing before it needs it.
- **Start when:** the files have shipped on all three platforms. The proposal can build on [#2551](https://github.com/SignalK/signalk-server/issues/2551).

### Deferred: preferences as data

Describing this UI's own preferences in one file, and showing a plugin's preferences to everyone in Settings, wait for a plugin that needs them. [The issue](https://github.com/openwatersio/signalk-ui/issues/236) covers both.

## Not verified

- That a device approved with write access can save its own units. It follows from the code and wasn't tried.
- Whether any published plugin would use declared preferences. No plugin author was asked, and plugins weren't surveyed for settings that differ by person or screen.
- The date and scope of Home Assistant's change to themes rest on a forum post. The documentation confirms only where themes belong now.
