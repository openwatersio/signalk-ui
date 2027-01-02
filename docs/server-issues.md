# Server issues

What we noticed about Signal K server while building a second interface on it. Much of it is behavior that the stock admin UI never runs into, and some of it may be on purpose. Each entry says where it is, what happens, and what this UI does about it. **Status** says whether it is reported upstream. An entry without one hasn't been checked.

Each one is meant to become an issue or pull request on [SignalK/signalk-server](https://github.com/SignalK/signalk-server), and most aren't reported yet. **Evidence** says how sure we are: some were reproduced on a running server, and others only read in the source, so they need a second look first. Corrections are welcome. Features we would like are in [the roadmap](ROADMAP.md#server-changes-to-propose).

These would help other clients the most:

- [A connection's defaults are in the admin UI](#a-connections-defaults-are-in-the-admin-ui), so one added by anything else can name devices by an address that changes, or never send to the bus.
- [Nothing says that saved settings wait for a restart](#nothing-says-that-saved-settings-wait-for-a-restart), so each browser has to remember it.
- [The message for a limit without one is in stored units](#the-message-for-a-limit-without-one-is-in-stored-units), so the text of an alarm can be in radians or kelvin.
- [Standard paths have no gauge range](#standard-paths-have-no-gauge-range) and [no short name](#standard-paths-have-no-short-name), so each app makes up its own.
- [Removing a value's limits leaves its notification going](#removing-a-values-limits-leaves-its-notification-going) until the server restarts or limits are set again.
- [A change to metadata doesn't say whether it is all of it](#a-change-to-metadata-doesnt-say-whether-it-is-all-of-it), so a client can keep a name that was removed.

## Display units stick in the REST tree

- **Where:** `src/interfaces/rest.js`, `enhanceTreeMetadata`. It came in with [#2436](https://github.com/SignalK/signalk-server/pull/2436) in v2.25.0. [#2580](https://github.com/SignalK/signalk-server/pull/2580) in v2.26.0 cloned each `meta` but still assigned the clone back.
- **What happens:** on a server without ACLs, `GET /signalk/v1/api/vessels/self`, or any part of the tree under it, resolves display units on the live data model and writes them back. The resolved `targetUnit` then reads as a path-specific override. Until a restart, REST ignores a change of the boat's preset and every user's own.
- **Evidence:** a test on a clean server: no override, then one GET, then `{targetUnit: "m"}` on every path.
- **In this UI:** Data takes display units from the live connection, so it isn't affected. Its tree request still pins units for other apps that read REST.
- **Status:** fixed by [#3475](https://github.com/SignalK/signalk-server/pull/3475), which is open.

## The root and vessels listings resolve units with the wrong path

- **Where:** `src/interfaces/rest.js`, `sendResult`. For `GET /signalk/v1/api/` and `GET /signalk/v1/api/vessels`, the path passed to unit resolution keeps the `vessels.<id>` prefix.
- **What happens:** the lookup of each path's listed category misses, so units fall back to the unit's primary category. Depth comes out in the distance unit, which is nautical miles under the default preset. Contexts other than vessels (aircraft, atons, sar, shore) are never resolved.
- **Evidence:** found by reading the code, not yet reproduced.
- **In this UI:** not reached for vessels, which Data reads one at a time. For the others, units come from the live connection.

## Some metadata endpoints serve units resolved for someone else

- **Where:** `src/interfaces/rest.js`, the `…/meta/<field>` branch and the snapshot handler.
- **What happens:** `GET …/meta/displayUnits` returns the stored field as it is. After a metadata PUT that holds the resolution made at PUT time, for the user who saved it, with its `override` field, whatever preset the reader has. The snapshot endpoint returns metadata without resolving it at all.
- **Evidence:** found by reading the code, not yet reproduced.
- **In this UI:** not used. Value settings read `…/meta`, which resolves for the reader.

## A metadata save sends one user's units to everyone

- **What happens:** see [#2998](https://github.com/SignalK/signalk-server/issues/2998). The meta delta from a metadata PUT carries the saving user's resolved display units to every client.
- **In this UI:** saving a value's settings can briefly show other people the saver's units, until their connection's next units update.
- **Status:** open upstream.

## The boat's unit preset can only be saved as a whole file

- **Where:** `PUT /signalk/v1/unitpreferences/config` replaces `config.json`. There is no field update or patch, unlike application data.
- **What happens:** a client has to read the file, change the preset and write it all back. Two admins saving at once lose whichever change lands first, along with anything else in the file.
- **In this UI:** it reads and writes back, and stops if the read fails. Each person's own preset is saved as a JSON Patch on application data, which the server applies under a file lock.
- **Custom presets too:** `PUT /presets/custom/:name` replaces the whole preset with no version check, so two admins editing one preset at once lose whichever save lands first. Saving one that another admin deleted makes it again. The web UI reads the list of presets right before it saves, and stops if the preset is gone or if another has its name. A change in the moment between those two requests isn't noticed, and neither is one to the preset's units while someone edits it.

## A connection can only be saved whole

- **Where:** `src/interfaces/providers.ts`, `PUT /skServer/providers/:id`. It applies every setting it is sent to the connection, and doesn't check what the sender last read.
- **What happens:** enabling or disabling a connection means sending all of it. A client that sends an older copy puts back whatever has changed since, such as an address someone corrected on another screen. Nothing tells a client that a connection changed, so a list left open is older than it looks.
- **Evidence:** reproduced on the 2.38.2 server the browser tests run against: a connection's address was changed, and disabling it from a list read before that put the old address back.
- **In this UI:** the switch on Connections reads the connection again and sends that copy with only "enabled" changed. A change that lands between that read and the save is still lost.
- **What would need to change:** a way to enable or disable a connection alone, or a save that is refused when the connection has changed since it was read.
- **Status:** not reported upstream.

## Source priorities can only be saved whole

- **Where:** `src/serverroutes.ts`, `PUT /skServer/priorities`. It replaces every group, every value's own order and the defaults with what it is sent, and doesn't check what the sender last read.
- **What happens:** changing one group's order or the delay means sending all of it. A client that sends an older copy undoes whatever another admin saved since, such as a value's own order set in the standard admin UI. `GET /skServer/reconciledGroups` also lists a saved group with the sources that turned up since it was saved, so a client that sends back what it shows puts those in the saved order.
- **Evidence:** read in the 2.38.2 server's `dist/serverroutes.js` and `dist/deltacache.js`.
- **In this UI:** the native apps read the priorities again right before they save, change only the groups someone edited, and send every other saved group back as it was saved. A change that lands between that read and the save is still lost, and so is someone else's change to a group that was also edited here, whenever it was made.
- **What would need to change:** a save that is refused when the priorities have changed since they were read.
- **Status:** not reported upstream.

## A plugin's settings can only be saved whole

- **Where:** `src/interfaces/plugins.ts`, `POST /skServer/plugins/:id/config`. It replaces everything saved for the plugin, which is whether it is enabled, its logging switches and its configuration, with what it is sent, and doesn't check what the sender last read.
- **What happens:** enabling or disabling a plugin means sending its whole configuration back. A client that sends an older copy undoes whatever another admin, or the plugin itself through `savePluginOptions`, saved since.
- **Evidence:** read in the 2.39.0 server's `dist/interfaces/plugins.js`.
- **In this UI:** the iOS app reads the plugin again right before it enables or disables it, and sends nothing when the server's answer isn't a list with that plugin in it. A change that lands between that read and the save is still lost.
- **What would need to change:** a way to enable or disable a plugin without sending its configuration, or a save that is refused when the settings have changed since they were read.
- **Status:** not reported upstream.

## Only the REST tree says which source is in use

- **Where:** the stream (`sourcePolicy=preferred` or `all`) and `/skServer/livePreferredSources`.
- **What happens:** a delta doesn't say whether its source is the one the server prefers. `livePreferredSources` does, but it is admin-only and empty without priorities. For everyone else the REST tree's `$source` is the only answer, and reading the tree sets off the sticking units above.
- **In this UI:** Data still loads the tree for values and sources.

## Escaped characters in a REST path aren't decoded

- **Where:** `src/interfaces/rest.js`, the handler for `/signalk/v1/api/*`, which splits `req.path` as it arrives.
- **What happens:** `GET /signalk/v1/api/vessels/urn%3Amrn%3Aimo%3Ammsi%3A230000001` answers 404, while the same address with plain colons works. Clients that escape each part of a path, as `encodeURIComponent` does, can't read any vessel by its ID.
- **Evidence:** seen on 2.38.2 while building this UI.
- **In this UI:** it leaves the colons as they are.

## One subscription can't be ended alone

- **Where:** `src/subscriptionmanager.ts` in 2.38.2.
- **What happens:** the only unsubscribe it accepts ends every subscription, and any other closes the connection.
- **In this UI:** a vessel's updates go on until no page is reading any data.
- **Status:** fixed by [#3288](https://github.com/SignalK/signalk-server/pull/3288), which isn't released yet.

## A subscription that sends fewer updates can leave out the last reading

- **Where:** `src/subscriptionmanager.ts`, `handleSubscribeRow()`.
- **What happens:**
  - **With `minPeriod`:** the row goes through `debounceImmediate`, which passes the first reading and drops what follows within the period. When a value changes several times and then holds, the subscriber keeps one of the earlier readings until the value changes again. A switch turned on and off within the period can stay shown as on.
  - **With `policy: 'fixed'` and a `period`:** the row keeps the newest of what came in the period for each context, source and path, and a change to a path's metadata counts as one of those. A reading followed within the period by metadata for the same path from the same source is dropped, and so is metadata followed by a reading.
- **Evidence:** tried on 2.38.2. Readings 1, 2 and 3 sent 100 ms apart under `minPeriod: 500` arrived as 1 alone, and nothing more in the next three seconds. Under `policy: 'fixed', period: 500` they arrived as 3, half a second later, but a reading of 11 followed at once by metadata from the same connection arrived as the metadata alone. Under `policy: 'instant'` both arrived.
- **In this UI:** every subscription is `instant`. Home asks only for the paths of the dashboard in view, which is where its saving comes from.
- **What would need to change:** with `minPeriod`, the newest reading held back would be sent when the period ends. With a fixed period, metadata and readings would be kept apart.
- **Status:** not reported upstream.

## A path asked for twice is sent twice

- **Where:** `src/subscriptionmanager.ts`. Each subscribe message adds listeners, and nothing looks for one the connection already has.
- **What happens:** a second subscribe for a path the connection already follows doubles every delta for it. Together with [one subscription can't be ended alone](#one-subscription-cant-be-ended-alone), a client that changes what it follows has to remember each path it asked for, or end everything and start over.
- **Evidence:** tried on 2.38.2. One path at `period: 500` came 4 times a second from its two sources, and 8 times after the same row was sent again.
- **In this UI:** the connection keeps the paths it has asked for and asks only for new ones. Paths Home no longer shows keep coming until Home is left or a sheet that lists every value is opened.
- **What would need to change:** a row equal to one the connection has would replace it.
- **Status:** not reported upstream.

## New paths are announced by their metadata alone

- **Where:** `src/subscriptionmanager.ts`, the `announceNewPaths` part of `subscribe()`. It takes the first thing sent for a new path, which is its metadata when a plugin sends that before the first reading.
- **What happens:** a subscriber that asked to hear of new paths gets the metadata of such a path and never a reading, so it can't tell that the path now has a value.
- **Evidence:** tried on 2.38.2. Metadata for a new path, then a reading of 12.5 a third of a second later, arrived as the metadata alone.
- **In this UI:** `announceNewPaths` isn't used. While a page keeps only some paths current, the boat's whole tree is read again every half minute, which is how a value the boat starts to report is found.
- **What would need to change:** the announcement would be the first reading.
- **Status:** not reported upstream.

## Many unit symbols are the unit's name

- **Where:** `unitpreferences/standard-units-definitions.json`. Many conversions have their own key as the symbol: `foot`, `gallon`, `liter`, `hour`, `pound`, `kilogram`, `horsepower`, `hertz` and about fifty more. The server has no unit with the symbol "ft" or "gal", so no choice in a preset reads better.
- **What happens:** depth reads "5.4 foot" where "5.4 ft" is usual, a tank reads "of 75.0 gallon", and a time reads "0.5 hour". Preset samples read "kn · foot · °F · inHg".
- **Evidence:** read in the definitions on the master branch of signalk-server, and seen on a boat running 2.37.0 with the Nautical Imperial (US) preset.
- **In this UI:** shows the server's symbol as it is.
- **What would need to change:** the symbols in the definitions file. Presets and stored metadata name a unit by its key, so they would be unaffected.
- **For now on a boat:** a custom unit with the same formula and the symbol wanted, chosen in a custom preset.

## Saving or deleting a preset doesn't update open pages

- **Where:** `src/interfaces/unitpreferences-api.js`. `PUT` and `DELETE` on `/presets/custom/:name` clear the server's preset cache but don't emit `unitpreferencesChanged`, unlike saving the boat's preset, custom units or a person's own choice.
- **What happens:** a page connected with `sendMeta=all` keeps the display units it was sent, so it shows the old units until it reconnects. REST answers do use the change.
- **Evidence:** with Data open on depth under a custom preset, a `PUT` that changes depth from fathoms to feet left the page on fathoms for the four seconds we watched. The same change saved through this UI showed feet within a second.
- **In this UI:** after saving or deleting a preset, it saves the boat's setting again unchanged, which makes the server send every connection its units afresh. That rewrite of `config.json` has the risk described above.

## A custom preset can hide a built-in one

- **Where:** `PUT /signalk/v1/unitpreferences/presets/custom/:name` refuses only `metric`, `imperial-us` and `imperial-uk`. The server has six built-in presets, and it looks a name up among custom presets first.
- **What happens:** a custom preset saved as `nautical-metric` takes the built-in one's place for everyone, and the presets list shows both under one name. Upload refuses every built-in name, so only `PUT` lets it through.
- **Evidence:** found by reading the code, not yet reproduced.
- **In this UI:** a copy gets an ID no preset uses. An imported file replaces the custom preset it's named after, once asked, and one named after a built-in preset gets an ID of its own. Both read the list of presets right before they save, so they know which IDs are taken.

## Only admins can change one kind of value

- **Where:** custom presets are admin-only (`addAdminMiddleware` on `/presets/custom/:name`) and shared by everyone. A person's own file, `applicationData/user/unitpreferences`, holds only `activePreset` and `primaryCategories`.
- **What happens:** someone who isn't an admin can choose a preset but can't change one kind of value for themselves, such as showing depth in feet while keeping the rest. They need an admin to make a preset for them, which everyone else can then also see and choose.
- **In this UI:** admins change a built-in preset and save it as a new one. Everyone else sees each preset's sample units in the choice. A fix would let a person's own file override single categories on top of their preset.

## A deleted preset stays chosen

- **Where:** `DELETE /signalk/v1/unitpreferences/presets/custom/:name` removes the file. Each person's own `activePreset` still names it.
- **What happens:** the server falls back to the boat's preset while the name is missing. A later preset with the same ID, such as a second copy of the same built-in, silently becomes the choice of everyone who had picked the deleted one.
- **In this UI:** shows anyone whose choice is missing as using the default. It can't clear other people's files, since only their owner can read them.

## A plugin's last release date is the date it was last tested

- **Where:** `src/interfaces/appstore.js`, where the detail of one package is put together. When the plugin registry knows the package, `indicators.rawMetrics.lastReleaseDate` is set from the registry's `last_tested`.
- **What happens:** the stock UI shows that date as "Last release" on the Indicators tab. The registry tests packages again without a new release, so the date can be later than the newest version's.
- **Evidence:** found by reading the code of 2.38.2, not yet reproduced.
- **In this UI:** not shown. A plugin's About gives the date of its newest version from the catalog's `updated`.
- **Status:** not reported.

## Release notes come from the whole repository

- **Where:** `src/appstore/github-releases.ts`, `parseGithubSlug`. It keeps the owner and repository of a package's GitHub address and drops any folder after them.
- **What happens:** for a package that lives in a folder of a larger repository, the changelog in its detail is every release of that repository, including releases of other packages.
- **Evidence:** found by reading the code of 2.38.2, not yet reproduced.
- **In this UI:** What's new shows them as the plugin's release notes.
- **Status:** not reported.

## A plugin the registry hasn't tested is reported as failing to install

- **Where:** `src/appstore/registry.ts`, `badgesToIndicators`. A registry entry without `badges_stable` gets an empty set of badges, and the `compatible` check is `fail` whenever that badge is missing.
- **What happens:** a plugin the registry lists but has no stable results for is shown with "Plugin failed to install", in the list and in its detail.
- **Evidence:** found by reading the code of 2.38.2, not yet reproduced.
- **In this UI:** such a plugin shows "Problems found" and a failed Installs check.
- **Status:** not reported.

## Removing a value's limits leaves its notification going

- **Where:** `src/zones.ts`. It ends a value's notification when its `zones` are set to `null` or to an empty list. A `DELETE` of `…/meta/zones` reaches it as neither.
- **What happens:** a value past a limit has a notification. Remove the limits with `DELETE /signalk/v1/api/vessels/self/<path>/meta/zones` and the notification stays, at its last level, until the server restarts or limits are set again.
- **Evidence:** reproduced on 2.38.2. After the `DELETE`, `GET /signalk/v2/api/notifications` still lists it and no delta arrives. A `PUT` of `[]` sends `state: normal` at once.
- **In this UI:** removing a value's last limit sets an empty list first, then removes it.

## Changing a value's settings raises its notification again

- **Where:** `src/zones.ts`, `watchForZones`. Each change to a value's metadata carries its `zones`, so the server starts watching them afresh and forgets which one the value was in.
- **What happens:** a value past a limit has a notification. Change anything in the value's settings, such as its name, and the next reading raises the same notification again with a new time, though the value never left the limit.
- **Evidence:** reproduced on 2.38.2. A warning's time stayed the same through a second reading, and moved after a `PUT` of `displayName` and a third.
- **In this UI:** nothing works around it. A device that opens later, or was away for the change, takes the new time for when the notification was raised.
- **What would need to change:** watching again would start from the zone the value was last in, unless the zones themselves changed.
- **Status:** not reported.

## The message for a limit without one is in stored units

- **Where:** `src/zones.ts`, `defaultZoneMessage`. It puts a limit's `lower` and `upper` into the sentence as they are stored. The wording came in with [#3329](https://github.com/SignalK/signalk-server/pull/3329).
- **What happens:** an alarm limit saved without a message raises a notification that gives its range in the SI unit, unrounded and without naming the unit: radians for an angle, kelvin for a temperature, pascals for a pressure. Every client that shows a notification's message shows that. An angle to port also has a minus sign where people say the side.
- **Evidence:** seen on 2.38.2. A limit from -179° to 179° on the apparent wind angle raised "environment.wind.angleApparent between -3.1241393610698505 and 3.1241393610698505".
- **In this UI:** the message is optional when adding a limit. The web UI and the native apps work around it by [writing their own sentence](specs/notifications.md#the-message) from the stored limit, only when the sentence is certainly the server's. The workaround can go once the notification carries the limits as numbers.
- **What would need to change:** the sentence would give the limits rounded, with a unit, in the boat's preferred units. One message goes to everyone, so it can't follow each person's units. For that, the notification would also have to carry the limits as numbers, so each client can write its own sentence.
- **Status:** not reported upstream.

## A limit with an end stored as null never raises its alarm as meant

- **Where:** `src/zones.ts`, `zoneIndexOf`. It takes an end that is missing for an open one, but compares a value with `null`, which JavaScript counts as zero.
- **What happens:** `{ "lower": 2, "upper": null }` never raises anything, and `{ "lower": null, "upper": 2 }` leaves out every value below zero. The server stores both without complaint, and the message says "between 2 and null".
- **Evidence:** read in 2.38.2, and its `zoneIndexOf` gives no zone for 3 and for -1 with those limits.
- **In this UI:** the editor leaves an open end out. A limit that another app stored with a null still shows as open on its value's page and on gauges, while its message is shown as the server wrote it.
- **What would need to change:** `null` would count as missing, or be refused when a limit is saved.
- **Status:** not reported upstream.

## The standard admin UI doesn't open when web apps are off

- **Where:** `src/serverroutes.ts`, `serveIndexWithAddonScripts`. It lists `app.addons`, `app.pluginconfigurators` and `app.embeddablewebapps`, which only the `webapps` interface sets.
- **What happens:** with `interfaces.webapps` set to `false`, `GET /admin/` throws on the unset lists inside a file callback, and the request never gets an answer. Turning the interface back on then takes another client or an edit to `settings.json`.
- **Evidence:** a clean 2.38.2 server with only that interface off. `/admin/` gave no answer in 10 seconds and logged the stack trace. With the interface on, it answers in milliseconds.
- **In this UI:** Server features says so before turning Web apps off, and warns that neither UI will open when Plugins is off too.
- **Status:** not reported upstream.

## Restoring a backup doesn't install plugins

- **Where:** `src/modules.ts`, `restoreModules`, called at the end of `POST /skServer/restore`.
- **What happens:** the last step of a restore, "Installing Plugins", runs `npm --save --ignore-scripts remove` with no package name. npm refuses, and the server says the restore is complete whatever npm answered. A backup made without `includePlugins` puts the list of plugins back but not the plugins.
- **Evidence:** read in 2.38.2. The same command, run by hand with npm 11 in a folder whose `package.json` lists a package that isn't installed, fails with "Must provide a package name to remove" and installs nothing. Not tried through a restore on a clean server.
- **In this UI:** Backups says that including plugins and apps saves reinstalling them.
- **Status:** not reported upstream.

## Source priority isn't restored

- **Where:** `src/serverroutes.ts`, `safeFiles` in `listSafeRestoreFiles`. It lists the files a restore may put back, and `priorities.json` isn't among them.
- **What happens:** the file is in the backup, but the server leaves it out of what it offers to restore, so a restored server keeps its own source order.
- **Evidence:** read in 2.38.2.
- **In this UI:** Backups offers only what the server lists. It has a name ready for the file.
- **Status:** not reported upstream.

## Application data keeps only objects

- **Where:** `POST /signalk/v1/applicationData/<scope>/<app>/<version>/<path>`.
- **What happens:** a body that is a bare string or number is answered as saved and stored as `{}`.
- **Evidence:** reproduced on a dev server by saving a string to a path and reading it back.
- **In this UI:** the background is saved as an object, `{ "kind": "auto" }`, where a string would do.

## Standard paths have no short name

- **Where:** the metadata of any standard path, such as `/signalk/v1/api/vessels/self/navigation/speedOverGround/meta`.
- **What happens:** the specification gives metadata a `shortName`, and the server fills none in. The usual abbreviation appears only inside the description, as "Commonly abbreviated SOG." The schema package ships `dist/i18n/en.json` with a `shortName` for about 200 paths, which the server doesn't serve, and which mixes abbreviations (`SOG`, `DBT`) with full words (`Angle Apparent`) and gives the true wind speed's `TWS` to `environment.wind.speedOverGround`.
- **Evidence:** read from a dev server on signalk-server 2.38.2, where `navigation.speedOverGround`, `environment.wind.angleApparent` and `environment.depth.belowTransducer` each have a description, units and display units, and no names.
- **In this UI:** [src/data/abbreviations.json](../src/data/abbreviations.json) lists the abbreviations sailors know on sight, and the UI reads one from the description for a path it doesn't list. A `shortName` set on the value wins over both.
- **Status:** not reported upstream.

## Standard paths have no gauge range

- **Where:** the metadata of any standard path, such as `/signalk/v1/api/vessels/self/steering/rudderAngle/meta`. The defaults come from the `@signalk/path-metadata` package.
- **What happens:** metadata has a `displayScale` for the range a gauge shows, and the defaults fill it in for nothing. A gauge has nothing to draw against until someone types a range for each value. An angle suffers most: a rudder, a wind angle and a compass heading all have the unit `rad`, and only the wording of a description tells an angle to one side of the boat from a heading.
- **Evidence:** read in `@signalk/path-metadata` 1.2.0, from signalk-server 2.38.2.
- **In this UI:** [src/data/metadata.json](../src/data/metadata.json) has a default `displayScale` for common values, used where Signal K has none. An angle whose range runs either side of zero is shown as port and starboard. An angle from a plugin works the same way once its metadata has a range.
- **What would need to change:** the same ranges in Signal K's own defaults, after which each can be deleted here. Two things have no place in the metadata yet:
  - where zero is on a dial, which the file has as `zero` in `displayScale`, for a rudder at the stern
  - a `displayScale` for the parts of a value, such as the roll in `navigation.attitude`, whose `properties` have only a unit and a description
- **Status:** not reported upstream.

## Parts of a value have no display units

- **Where:** `resolvePathDisplayUnits` in `src/unitpreferences/resolver.ts` and its callers, which work on a path's `displayUnits` and not on the `properties` that describe the parts of a value.
- **What happens:** `environment.current` holds a drift in m/s, and each part has only the unit it is stored in. Nothing says that someone sees speeds in knots.
- **Evidence:** read in the source of 2.38.2.
- **In this UI:** a part is shown in the unit that the person's preset has for that kind of value, worked out from the preset, the categories and the conversions the server serves. A distance and a depth are both stored in meters, and the server's `primary-categories` says which a part in meters is taken for.
- **What would need to change:** `displayUnits` for each of the `properties`, resolved as they are for a path.
- **Status:** not reported upstream.

## A change to metadata doesn't say whether it is all of it

- **Where:** meta deltas on `/signalk/v1/stream`. `src/put.ts` sends all of a path's metadata after a change or a removal, and a plugin's delta passes through with only what it sets.
- **What happens:** when a field is removed, such as a name or the alarm limits, nothing in the delta says so. A client that adds each one to what it had keeps the old name until it reads the data again.
- **Evidence:** read in the source of 2.38.2, where the `DELETE` handler sends what is left and nothing about the field it removed.
- **In this UI:** an update from `defaults`, which is how the server names its own, or from no source replaces what was there. Any other adds to it. Servers before 2.36 leave the preset's display units out of a change, so those are kept unless the value had units of its own.
- **What would need to change:** `null` for a field that was removed.
- **Status:** not reported upstream.

## A name or unit can be stored as something other than text

- **Where:** `src/put.ts`, for `PUT /signalk/v1/api/vessels/self/<path>/meta/<field>`, and meta deltas from plugins.
- **What happens:** the server stores the value it is given for a field of a value's metadata without checking its type, serves it back and sends it to every client. A `displayName` can be a number.
- **Evidence:** reproduced on 2.38.2 for `displayName`: after a `PUT` of `{"value": 23}` to `…/environment/depth/belowTransducer/meta/displayName`, `GET …/meta` returns `"displayName": 23`, which [a browser test](../test/e2e/data.spec.ts) does. Read in the source of 2.38.2 for the other fields, which `put.ts` copies the same way.
- **In this UI:** a `displayName`, `shortName`, `longName`, `description` or `units` that isn't text is left out where metadata is read, for a value and for each part of one. The value then goes by the name made from its path.
- **What would need to change:** the server refusing a value of the wrong type for the fields the specification gives a type.
- **Status:** not reported upstream.

## The built-in presets show units and decimals that nobody reads

- **Where:** the six presets in `unitpreferences/presets`.
- **What happens:** power has two decimals (365.89 W) and so does current (-12.10 A). Energy is in joules or BTU (8423999.7 J). Time is in tenths of an hour, so a wave period of 8 s reads 0.0 hour. Angles have one decimal (247.3°), as do liters, mass and Fahrenheit.
- **Evidence:** read in the presets of 2.38.2, and seen on a boat running 2.37.0.
- **In this UI:** values are shown as the preset says. A course, heading or bearing is the exception, in whole degrees, as the next entry says.
- **What would need to change:** whole watts, amps to one decimal, watt-hours, and whole degrees, liters, kilograms and degrees Fahrenheit. Time needs one of the duration formats, which the stock admin UI's Data Browser can't draw and `convertToDisplayUnits()` can't convert for a plugin, so both would have to learn them first.
- **Status:** [#3503](https://github.com/SignalK/signalk-server/pull/3503), which is open, would fix all of it but time.

## Standard angles have no decimals of their own

- **Where:** the `angle` category of every preset in `unitpreferences/presets`, which has a `displayFormat` of `0.0`. Metadata has no default `displayFormat` for one path.
- **What happens:** a heading reads 216.9°, where people steer by whole degrees. A preset can only set the decimals of every angle at once.
- **Evidence:** read in the presets of signalk-server 2.38.2.
- **In this UI:** [src/data/metadata.json](../src/data/metadata.json) has whole degrees as the default for standard courses, headings and bearings. The UI asks the server for `displayUnits.override`, so decimals stored for a value win over the default. Servers before 2.32 can't say what is stored for a value, so the UI follows the decimals they send, and every angle has one decimal there. A custom preset that sets angles to one decimal can't be told from Signal K's own, so whole degrees win over it.
- **What would need to change:** a default `displayFormat` for these paths in Signal K's own metadata.
- **Status:** not reported upstream.

## A refused npm search looks like an empty or short catalog

- **Where:** `src/modules.ts`, `searchByKeyword` and `findModulesWithKeyword`.
- **What happens:** when npm refuses a page of a search, the server stops there and treats the pages it has as the whole answer. `GET /skServer/appstore/available/` then succeeds with plugins missing, or none at all, and the server keeps that answer for a minute.
- **Evidence:** on signalk-server 2.38.2, with the `signalk:modules:npm` debug log on, several servers searching at once were refused with status 429. The catalog of one of them came back empty.
- **In this UI:** a plugin that isn't in the answer can't be found, as though it didn't exist. One that is being installed and is missing from the answer looks finished, so a restart can be offered too early, and a dismissed problem with an install can come back. After "Check for updates" such an answer reads as a check that worked. The browser tests start several servers, so they share npm's answers through [test/npm-search.mjs](../test/npm-search.mjs).
- **Status:** not reported upstream.

## A refresh of the store can answer from a search made before it

- **Where:** `src/interfaces/appstore.js`, `POST /skServer/appstore/refresh`, and `src/modules.ts`, `modulesByKeyword`, `searchInFlight` and `distTagsCache`.
- **What happens:** the refresh clears the saved catalog and details, but not the searches of npm that the server keeps in memory for a minute, nor one that is still under way. The next `GET /skServer/appstore/available/` can answer from a search made before the refresh, so `storeAvailable` can say that the store was reached after the internet went, or that it wasn't after the internet came back. The newest version of each package, from npm's dist-tags, is kept for a minute in the same way (`distTagsCache`), so a check right after a release can still return the old version.
- **Evidence:** read in 2.39.0. `resetModuleCaches` clears both, and only the server's tests call it.
- **In this UI:** "Check for updates" goes by `storeAvailable` in the answer after the refresh, so within a minute of an earlier search it can say "Checked for updates" without the internet, or "This needs the internet." with it, or say "Checked for updates" and not list an update released in that minute.
- **Status:** not reported upstream.

## Some saves are answered in text that is labeled as a web page

- **Where:** handlers that answer with a bare `res.send('…')`: "Connection added", "Connection updated" and "Connection deleted" in `src/interfaces/providers.ts`, and "Security enabled", "Security disabled, please restart the server" and "Security restored, please restart the server" in `src/serverroutes.ts`. Others in the same file say what they send: "User added", "Settings changed" and "Vessel changed" are `text/plain`.
- **What happens:** Express labels a bare string `text/html`, so these answers have the `Content-Type` of a web page. Reads are answered in JSON. A client can't tell such an answer from a page that something between it and Signal K sent in its place, such as a proxy's sign-in page, without reading the text.
- **Evidence:** the handlers were read in 2.38.2. On a running 2.38.2, reads of the sign-in status, the boat's name and the unit settings came back as `application/json`. The label on a save's answer was not looked at on a running server.
- **In this UI:** a read that isn't labeled JSON is a failed read. A save isn't checked, and the read that follows it is.
- **What would need to change:** every answer would be JSON, or these would say `text/plain` as their neighbors do.
- **Status:** not reported upstream.

## A write takes the path as it is spelled in the address

- **Where:** `src/put.ts`, for `PUT /signalk/v1/api/vessels/self/<path>`. It makes the path from `req.path`, which Express doesn't decode.
- **What happens:** a path with anything escaped in it isn't found, even where the escape stands for the same character. A client library that escapes more than it has to can't write to a path with a hyphen in it.
- **Evidence:** reproduced on the server the tests run against: a `PUT` to `…/electrical/switches/bilge%2Dpump/state` answers 405, "PUT not supported for electrical.switches.bilge%2Dpump.state".
- **In this UI:** the web escapes a path with `encodeURIComponent`, which leaves hyphens alone, and the iOS app escapes only what an address can't hold.
- **What would need to change:** decode each part of the path before looking it up.
- **Status:** not reported upstream.

## A path stays marked as writable after its plugin stops

- **Where:** `src/interfaces/plugins.ts`, `registerPutHandler`, which sends `supportsPut: true` in the path's metadata. `deRegisterActionHandler` in `src/put.ts` sends nothing when the plugin stops. A WASM plugin's handler does send `supportsPut: false` (`src/wasm/bindings/env-imports.ts`).
- **What happens:** after a plugin that takes writes to a path is disabled, the path's metadata still says `supportsPut: true` until the server restarts. A write to it is answered 405, "PUT not supported for" the path.
- **Evidence:** read in 2.38.2, not reproduced.
- **In this UI:** a switch on Home is offered such a path and can be touched, and the touch says "Couldn’t change it" with the server's message.
- **What would need to change:** `supportsPut: false` when the last handler for a path goes, as the WASM handlers send.
- **Status:** not reported upstream.

## A WebAssembly plugin can't keep a data log

- **Where:** [`src/wasm/loader/plugin-routes.ts`, lines 559 to 699](https://github.com/SignalK/signalk-server/blob/v2.39.0/src/wasm/loader/plugin-routes.ts#L559-L699), `POST /skServer/plugins/:id/config` for a WebAssembly plugin. It takes `enabled`, `enableDebug` and `configuration` from the request, and [`plugin-config.ts`, lines 47 to 56](https://github.com/SignalK/signalk-server/blob/v2.39.0/src/wasm/loader/plugin-config.ts#L47-L56), writes only those three to the plugin's file.
- **What happens:** a save with `enableLogging` in it is answered "Saved configuration for plugin", and `enableLogging` isn't saved. One that was already in the file is removed by the next save of anything. Storing it wouldn't be enough: the data log is written by [a wrapper around `handleMessage`](https://github.com/SignalK/signalk-server/blob/v2.39.0/src/interfaces/plugins.ts#L605-L623) that only Node.js plugins are given, and a WebAssembly plugin's data [goes straight to the server](https://github.com/SignalK/signalk-server/blob/v2.39.0/src/wasm/bindings/env-imports.ts#L223-L227).
- **Evidence:** read in 2.39.0, not reproduced.
- **In this UI:** the web leaves "Keep a data log" out of a WebAssembly plugin's log page.
- **What would need to change:** the route would save `enableLogging`, and a WebAssembly plugin's data would pass through the same logging. Until then, an answer that says the option isn't supported.
- **Status:** not reported upstream.

## A WebAssembly plugin can't be saved while WebAssembly is disabled

- **Where:** [`src/interfaces/plugins.ts`, lines 696 to 735](https://github.com/SignalK/signalk-server/blob/v2.39.0/src/interfaces/plugins.ts#L696-L735). With WebAssembly disabled, a WebAssembly plugin gets an entry in the list and the function returns. The routes of a plugin, `/skServer/plugins/:id` and its `config`, are added later, by [`registerWasmPlugin`](https://github.com/SignalK/signalk-server/blob/v2.39.0/src/wasm/loader/plugin-registry.ts#L303-L313) or by [`doRegisterPlugin`](https://github.com/SignalK/signalk-server/blob/v2.39.0/src/interfaces/plugins.ts#L1460-L1494), and neither is reached.
- **What happens:** `GET /skServer/plugins` lists the plugin with its saved options, like any other, and no route takes a change to them. It can't be enabled or disabled, and its settings can't be saved, until WebAssembly is enabled and the server restarts. Its settings form is empty too, since the schema comes from the plugin's own code. Only `type: "wasm"` with `state: "disabled"` tells it from a plugin that can be saved.
- **Evidence:** read in 2.39.0, not reproduced.
- **In this UI:** the plugin's page says that it can't run because WebAssembly is disabled, with a link to Server features. The web and the Android app leave out its switch, and the web its settings.
- **What would need to change:** the same `config` route for these plugins, which saves the options and starts nothing, or an entry in the list that says it can't be saved.
- **Status:** not reported upstream.

## An install that npm's search doesn't return isn't reported

- **Where:** `src/interfaces/appstore.js`, `getModulesInfo`. It marks a package as waiting, installing, removing or failed only while going through the packages that npm's search returned and the ones on disk.
- **What happens:** a plugin that is being installed for the first time, and that the search left out, is in none of the lists of `GET /skServer/appstore/available/` or of the `APP_STORE_CHANGED` event. Nothing in the answer says that npm is at work. With [a refused search](#a-refused-npm-search-looks-like-an-empty-or-short-catalog) that is any plugin on a page npm refused, and the answer still says `storeAvailable: true`.
- **When npm's search can't be reached,** the same is true of every first install. The server [goes through only what is installed](https://github.com/SignalK/signalk-server/blob/v2.39.0/src/interfaces/appstore.js#L337-L366) and answers 200 with `storeAvailable: false`. It also [sends no `APP_STORE_CHANGED` event](https://github.com/SignalK/signalk-server/blob/v2.39.0/src/interfaces/appstore.js#L1786-L1817), so a client isn't told when an install begins or ends. A new install asked for meanwhile is [refused with a 500](https://github.com/SignalK/signalk-server/blob/v2.39.0/src/interfaces/appstore.js#L559-L563) that carries only the error of the failed request. Within a minute of the last search that worked it is accepted instead, and then fails in npm.
- **An install that waits its turn can't be found at all.** `GET /skServer/appstore/installLog/<name>` [answers 404](https://github.com/SignalK/signalk-server/blob/v2.39.0/src/interfaces/appstore.js#L305-L309) until npm begins with the package, which is also what it answers for an install that never arrived. If npm already worked on the package since Signal K started, it [answers with that earlier log and `code`](https://github.com/SignalK/signalk-server/blob/v2.39.0/src/interfaces/appstore.js#L1850-L1856) until npm begins again. Nothing in the log identifies the try it is from: it has the version and no number or time. So a second try at the same version that waits its turn looks like the first one, which is over.
- **Evidence:** read in 2.39.0. Not reproduced on a running server.
- **In this UI:** the answer looks as though no install is on its way, so a restart can be offered while one is, and restarting cuts it off. The web doesn't remember an install that is left out. A client can remember the ones it asked for itself, and npm's log tells it how each ended. What it can't tell is whether one that waits its turn is still coming, so it either holds back a restart that nothing stands in the way of, or lets one through that cuts the install off. It knows nothing of an install that another device asked for.
- **What would need to change:** the answer would list every operation since Signal K started, whether or not the search has its package. `GET /skServer/appstore/installLog/<name>` already answers from that record: no `code` while npm runs, a `code` once it is over, and 404 after a restart. It would also say that an install is waiting, and identify each try, in the log and in the answer to the request that began it.
- **Status:** not reported upstream.

## The store leaves out what a plugin needs, and installs it anyway

- **Where:** `src/interfaces/appstore.js`. npm's search doesn't return the `signalk` part of a package, which holds `requires`. `GET /skServer/appstore/available/` [answers first](https://github.com/SignalK/signalk-server/blob/v2.39.0/src/interfaces/appstore.js#L367-L389) and then [asks npm for it in the background](https://github.com/SignalK/signalk-server/blob/v2.39.0/src/interfaces/appstore.js#L1138-L1167). `POST /skServer/appstore/install-with-deps` [reads it from the plugin's detail](https://github.com/SignalK/signalk-server/blob/v2.39.0/src/interfaces/appstore.js#L524-L541) and installs every requirement that isn't there.
- **What happens:** the list names a plugin, not yet installed, without its `requires`, and the install then brings other plugins that nothing mentioned. This isn't only on a new server. What the background work finds is added to the search results in memory, and those are [kept for 60 seconds](https://github.com/SignalK/signalk-server/blob/v2.39.0/src/modules.ts#L573-L579). The next list after that starts from a new search without them, and the background work runs [at most once every five minutes](https://github.com/SignalK/signalk-server/blob/v2.39.0/src/interfaces/appstore.js#L1175-L1206). So the list has `requires` only when it is asked for again within a minute of a search that the background work has caught up with. An installed plugin is listed with the `requires` of its installed version in the meantime, so an update that adds one doesn't show it.
- **How a client can tell:** it can't from the list, since a plugin that needs nothing has no `requires` either. `GET /skServer/appstore/plugin/:name` always has `requires` when it answers with a plugin, as a list that can be empty, and it is what the install goes by. An empty list can also mean that npm couldn't be asked. That answer can be [saved](https://github.com/SignalK/signalk-server/blob/v2.39.0/src/interfaces/appstore.js#L860-L866) for up to six hours, and the plugin is then installed without what it needs.
- **Evidence:** read in 2.39.0, not reproduced on a running server. A search of npm on January 2, 2027 returned 250 plugins, none with a `signalk` part.
- **In this UI:** "It needs …, which is installed with it" comes from the list, so it is usually left out, and so is "Required plugins" under About. The list is kept for ten minutes, which makes one without `requires` last longer.
- **What would need to change:** the list would take `requires` from what the server has already saved from npm, and say when it doesn't know. The install would say what comes along before it starts, or refuse until the client has agreed to it.
- **Status:** not reported upstream.

## A plugin whose update failed is no longer listed as having one

- **Where:** [`src/interfaces/appstore.js`, lines 1655 to 1699](https://github.com/SignalK/signalk-server/blob/v2.39.0/src/interfaces/appstore.js#L1655-L1699), `getModulesInfo`. A package that npm has worked on since Signal K started goes in `installing`, and only one that hasn't is looked at for `updates` and `installed`. The same lists are in `GET /skServer/appstore/available/` and the `APP_STORE_CHANGED` event.
- **What happens:** after an update fails, the plugin is in `installing` with `installFailed`, and in `available`. It isn't in `updates`, though the newer version is still there to install, or in `installed`, though the old one still runs. A removal that failed does the same. It stays so until another try succeeds or Signal K restarts, because [the record of what npm did](https://github.com/SignalK/signalk-server/blob/v2.39.0/src/interfaces/appstore.js#L1856) is only in memory.
- **How a client can tell:** the plugin's entry in `installing` and `available` has both `version`, the newest, and `installedVersion`, so a client can compare the two. Whether its updates are disabled by `PLUGINS_WITH_UPDATE_DISABLED` is said [only in `updates`](https://github.com/SignalK/signalk-server/blob/v2.39.0/src/interfaces/appstore.js#L1438-L1445).
- **Evidence:** read in 2.39.0, not reproduced.
- **In this UI:** Updates still lists the plugin, with "Update failed" and without "Try again". When no other plugin has an update, the heading over it is "Updated". The plugin's page says "Update failed." and has no Update button. A version can still be installed from Versions in its menu.
- **What would need to change:** a plugin that is installed and has a newer version would be in `updates` and `installed` after a failed update or removal, as well as in `installing`.
- **Status:** not reported upstream.

## Disabling a plugin's updates doesn't stop them

- **Where:** [`src/interfaces/appstore.js`, lines 1438 to 1445](https://github.com/SignalK/signalk-server/blob/v2.39.0/src/interfaces/appstore.js#L1438-L1445), the only place that reads `PLUGINS_WITH_UPDATE_DISABLED`. It marks the plugin's entry in `updates` with `updateDisabled`. Neither [`POST /skServer/appstore/install/:name/:version`](https://github.com/SignalK/signalk-server/blob/v2.39.0/src/interfaces/appstore.js#L171-L218) nor [`POST /skServer/appstore/install-with-deps`](https://github.com/SignalK/signalk-server/blob/v2.39.0/src/interfaces/appstore.js#L497-L565) checks it.
- **What happens:** the server's [documentation](https://github.com/SignalK/signalk-server/blob/v2.39.0/docs/installation/command_line.md) says that the plugins named there will not be updated, but the server installs any version of them that a client asks for. Holding one back is left to each client. After an update or a removal failed, a client can't know to, because the plugin is no longer in `updates`.
- **Evidence:** read in 2.39.0, not reproduced.
- **In this UI:** a plugin marked `updateDisabled` has no Update button and no versions to choose from. Without the mark, its versions can be installed.
- **What would need to change:** both routes would refuse another version of a plugin named there that is installed, and the mark would be on the plugin's entry in every list.
- **Status:** not reported upstream.

## The store takes another package with the same name for the installed one

- **Where:** [`src/interfaces/appstore.js`, lines 1648 to 1653](https://github.com/SignalK/signalk-server/blob/v2.39.0/src/interfaces/appstore.js#L1648-L1653), `getModulesInfo`, and [lines 584 to 593](https://github.com/SignalK/signalk-server/blob/v2.39.0/src/interfaces/appstore.js#L584-L593), `loadPluginDetail`. Both match what is installed to what npm has by name alone. Where the installed copy came from isn't looked at or reported.
- **What happens:** a plugin installed from git or a local link, such as a fork, gets the entry of the published package with its name. When npm's version is higher it is listed in `updates`, and that update replaces the local copy with npm's. `GET /skServer/appstore/plugin/:name` takes its details, such as what it requires, from the published package.
- **A WebAssembly plugin** gets this even when npm's search doesn't return the package. The server [keeps an installed one in the list](https://github.com/SignalK/signalk-server/blob/v2.39.0/src/interfaces/appstore.js#L1249-L1281), offers [npm's latest version of that name](https://github.com/SignalK/signalk-server/blob/v2.39.0/src/appstore/published-version.ts#L25-L43) when it is higher, and fills in its details from npm. The same goes for any plugin whose name npm marks as deprecated. Another Node.js plugin that the search doesn't return is left out of the list.
- **A name that is no longer listed** [gets its saved details](https://github.com/SignalK/signalk-server/blob/v2.39.0/src/interfaces/appstore.js#L588-L591), with nothing to say that they are old. They are kept [for as long as the plugin is installed](https://github.com/SignalK/signalk-server/blob/v2.39.0/src/appstore/cache.ts#L74-L84), and for a limited time otherwise. A name that isn't listed and has no saved details is answered 404.
- **Evidence:** read in 2.39.0, not reproduced.
- **In this UI:** the web can't tell either, so it offers the update and shows details of the published package as the plugin's own.
- **What would need to change:** the list and the details would say when the installed copy didn't come from npm, and such a plugin wouldn't be in `updates`. Saved details would be marked `fromCache`, as they are when npm can't be reached.
- **Status:** not reported upstream.

## Checking for updates without the internet loses what was saved of the store

- **Where:** [`src/interfaces/appstore.js`, lines 477 to 495](https://github.com/SignalK/signalk-server/blob/v2.39.0/src/interfaces/appstore.js#L477-L495), `POST /skServer/appstore/refresh`. It deletes the saved list, the details of every plugin and the store's icons, and answers `ok` without asking npm for anything.
- **What happens:** the saved details are what `GET /skServer/appstore/plugin/:name` [answers with when npm can't be reached](https://github.com/SignalK/signalk-server/blob/v2.39.0/src/interfaces/appstore.js#L424-L449). After a refresh on a boat without the internet it answers 503 until the boat is online again, for installed plugins too, whose details are otherwise kept for as long as they are installed. `GET /skServer/appstore/icon/:name` has no icons to give either.
- **The saved list** makes little difference. When npm's search can't be reached, `GET /skServer/appstore/available/` [answers with what is installed](https://github.com/SignalK/signalk-server/blob/v2.39.0/src/interfaces/appstore.js#L337-L366) and doesn't read it.
- **Evidence:** read in 2.39.0, not reproduced.
- **In this UI:** "Check for updates" asks for this refresh. Without the internet, a plugin's description, pictures and checks can't be loaded afterwards.
- **What would need to change:** keep what is saved until npm has answered, and replace it then.
- **Status:** not reported upstream.

## The saved store list can bring back old installs

- **Where:** [`src/appstore/offline.ts`, lines 71 to 99](https://github.com/SignalK/signalk-server/blob/v2.39.0/src/appstore/offline.ts#L71-L99), `buildOfflineResponse`. It answers with the last saved list, however old, and replaces only `installed` with what is installed now. `installing` and `updates` stay as they were saved.
- **What happens:** an install, update or removal that was over when the list was saved is in `installing` again after Signal K restarts, as though it still needed a restart or had just failed. 2.39.0 [saves the list only while npm has nothing to do](https://github.com/SignalK/signalk-server/blob/v2.39.0/src/interfaces/appstore.js#L374-L381). Earlier versions, such as [2.38.2](https://github.com/SignalK/signalk-server/blob/v2.38.2/src/interfaces/appstore.js#L332-L337), save it at any time, so after an upgrade an entry can also say that npm is at work or that an install is waiting.
- **When:** only if [making the list fails](https://github.com/SignalK/signalk-server/blob/v2.39.0/src/interfaces/appstore.js#L390-L395) for a reason other than npm being out of reach, which [has an answer of its own](https://github.com/SignalK/signalk-server/blob/v2.39.0/src/interfaces/appstore.js#L337-L366). So it should be rare.
- **How a client can tell:** such an answer has `fromCache: true` and a `cacheAge` in milliseconds.
- **Evidence:** read in 2.39.0 and 2.38.2, not reproduced.
- **In this UI:** the web goes by `installing` in such an answer too, so it can show an old change as under way or as waiting for a restart.
- **What would need to change:** `installing` would come from what the server knows now, as `installed` does.
- **Status:** not reported upstream.

## Some refusals are a 403 and others a 401

- **Where:** [`src/api/index.ts`, `Responses.unauthorised`](https://github.com/SignalK/signalk-server/blob/v2.39.0/src/api/index.ts#L43-L47), which the v2 APIs answer a refused change with, and [`src/api/ble/index.ts`, lines 817 to 835](https://github.com/SignalK/signalk-server/blob/v2.39.0/src/api/ble/index.ts#L817-L835) for Bluetooth.
- **What happens:** someone who may not make a change gets 403 from these, with the message "Unauthorised", or "Unauthorized" from Bluetooth. [Elsewhere](#a-refused-request-answers-with-part-of-a-web-page) the same refusal is a 401 with other words. Both words read as though the person weren't signed in, and the answer is the same whether they are signed in without the permission, or not signed in on a boat that lets anyone look.
- **Evidence:** read in 2.39.0, not reproduced.
- **In this UI:** a refused answer to a notification is put in plain words. A refused change of the GPS antennas shows "Unauthorised" on the web, as the server wrote it.
- **What would need to change:** one status for a refusal everywhere, 403 for someone who is signed in and 401 for someone who isn't, and a message that says which.
- **Status:** not reported upstream.

## A device can choose its own permission, whatever the approver picks

- **Where:** `src/tokensecurity.ts`, `setAccessRequestStatus`. It reads `requestedPermissions` from `request.clientRequest`, which for a request over a WebSocket is the message as the device sent it.
- **What happens:** a device that adds `requestedPermissions: true` to its message, next to `accessRequest`, gets the permission it named in `accessRequest.permissions`. The approver's choice is ignored and isn't checked, so a device approved as read only can become an admin. Requests over HTTP aren't affected, because the server puts the body inside `accessRequest`. Neither is a device that only names a permission: the approver's choice counts.
- **Evidence:** read in 2.38.2, and reproduced there and on `master` by the test in the pull request below. On 2.38.2 a device that asked for `readwrite` in the usual way was approved as `admin` and got it.
- **In this UI:** an admin can give more or less than was asked for, and a device that does this gets what it named instead. Devices shows the permission it really has. A browser test approves a device with more than it asked for.
- **What would need to change:** grant only what the approver chose, and always check it.
- **Status:** fixed by [#3497](https://github.com/SignalK/signalk-server/pull/3497), which is open.

## A device's description can be anything

- **Where:** `src/tokensecurity.ts`, `validateAccessRequest` and `setAccessRequestStatus`. The first checks that there is a `description` but not what it is, and the second copies the `description` into the list of devices as it came.
- **What happens:** a device can ask with a number or an object for a description. Once it is approved, every client that expects text gets something else, for as long as the device is listed.
- **Evidence:** reproduced on 2.38.2 with a `description` of 7. `GET /skServer/security/devices` gives back the number.
- **In this UI:** a description that isn't text is left out, and the device goes by its ID, in Devices and in Notifications.
- **What would need to change:** refuse a request whose `description` isn't text.
- **Status:** not reported upstream.

## A device's name can't be taken away

- **Where:** `src/tokensecurity.ts`, `updateDevice`. It changes the `description` only when the new one isn't empty.
- **What happens:** an admin who empties a device's name and saves gets "Device updated", and the device keeps its name.
- **Evidence:** 2.38.2's own code, and the same lines on its main branch.
- **In this UI:** saving an empty name changes nothing, on the web and in the native apps. A device can be given another name, and never none.
- **What would need to change:** take an empty `description` as no description.
- **Status:** not reported upstream.

## A removed device keeps the stream it has open

- **Where:** `src/tokensecurity.ts`, `deleteDevice` and `verifyWS`. Removing a device takes it off the list and closes nothing. An open stream is checked again only once more than 60 seconds have passed since its last check.
- **What happens:** a device that is removed while it is connected keeps receiving the boat's data for up to a minute.
- **Evidence:** 2.38.2's own code.
- **In this UI:** the question before removing a device says "It loses access right away", on the web and in the native apps. That is true of every new request and connection, and not of a stream that is already open.
- **What would need to change:** close a device's streams when it is removed.
- **Status:** not reported upstream.

## Application data doesn't exist with security disabled

- **Where:** `src/interfaces/applicationData.js`. It stops before adding its routes when security is disabled, and answers every save with 405.
- **What happens:** an app has nowhere on the server to keep anything, for a person or for the boat, though anyone may change every other setting.
- **Evidence:** 2.38.2's own code run with security disabled. Reading answers 404, and saving answers 405, "security is not enabled".
- **In this UI:** Home's layout and dismissed plugins stay in the browser, so each device has its own.
- **Status:** not reported upstream.

## Application data splits a path at its dots

- **Where:** `src/interfaces/applicationData.js`. It turns the slashes in the address into dots, then looks up the result with lodash.
- **What happens:** saving to `…/my.plugin` stores `{ "my": { "plugin": … } }`, so a name with a dot in it can't be a key. Nothing tells other clients that the data changed, either.
- **Evidence:** 2.38.2's own code, saved to and read back. A JSON patch sent to the file's own address keeps the name whole.
- **In this UI:** dismissed plugins are saved as patches, and read again every minute while one is failing.
- **Status:** not reported upstream.

## An access request can't be taken back

- **Where:** `src/requestResponse.ts` and `src/tokensecurity.ts`. A request has an address to read how it stands, and none to withdraw it.
- **What happens:** someone who stops waiting, or chooses to sign in with a password instead, leaves the request in the admin's list until the server forgets it, an hour or more later. Asking again adds a second one for the same phone. Approving the first lets nobody in, since the phone no longer asks about it.
- **Evidence:** reproduced on 2.38.2 with the native apps. After going back from a request, it was still listed at `/skServer/security/access/requests`.
- **In this UI:** the native apps stop asking about it and forget it. Each request ends in a short code, so an admin can match it to the one on the phone's screen. On the web, someone who cancels a request for an account and asks for the same username goes back to waiting for the first, as long as they haven't reloaded or left the sign-in page.
- **What would need to change:** `DELETE` on the request's address, from whoever knows it, would withdraw it and send `ACCESS_REQUEST`.
- **Status:** not reported upstream.

## An answer to an access request goes to the first one with the name

- **Where:** `src/tokensecurity.ts`, `setAccessRequestStatus`. It finds the request by `accessIdentifier`, which is a device's `clientId` or a person's user name, and not by `requestId`.
- **What happens:** someone's request for an account can wait beside a device's with the same name, since only a device's request is checked against those waiting. An admin who approves the person's gives that permission to whichever came first. A device can ask as `anna` just before Anna does and get what she was given.
- **Evidence:** reproduced on 2.38.2 by the browser tests, with a tablet and a person asking under one name.
- **In this UI:** the web reads the list again before it approves, and won't approve either of two with the same name. Deny denies as many as the list has with the name. The phone apps do the same. A request that arrives between the reading and the approval can still get it.
- **What would need to change:** take the `requestId` in the address, and refuse a second request with a name that is waiting.
- **Status:** not reported upstream.

## An access request can be from a person and a device at once

- **Where:** `src/tokensecurity.ts`, `validateAccessRequest` and `setAccessRequestStatus`. The first accepts anything with a `userId` and a password. The second makes a device's token whenever there is a `clientId`.
- **What happens:** a request with both looks like a person's to a page that goes by `userId`. Approving it gives a device access, and the admin was never asked when that should end.
- **Evidence:** reproduced on 2.38.2 by a browser test.
- **In this UI:** the web and the phone apps show it as a device's, with its expiration.
- **What would need to change:** refuse a request with both.
- **Status:** not reported upstream.

## Two requests for one username make two accounts

- **Where:** `src/tokensecurity.ts`, `requestAccess` and `setAccessRequestStatus`. A device's second request is refused while its first is waiting. A person's isn't, and approving one doesn't check whether the username has been taken since.
- **What happens:** two people can ask for the same username, each with their own password. An admin sees two requests that look the same, and an answer goes by username, so it lands on the older one whichever was pressed. Approving both keeps two accounts under one name. Deleting that user removes one of them, and the other can still sign in.
- **Evidence:** reproduced on 2.38.2. Two requests for `sam` were both answered 202 and both approved, `/skServer/security/users` listed `sam` twice, and one was left after `DELETE /skServer/security/users/sam`.
- **In this UI:** the sign-in page doesn't ask again for the username it last asked for while that is still waiting. Two people still can, and so can someone who reloads the page, leaves it, or asks for another username in between. The list then shows both requests, and an admin can only deny them. Two approved in the standard admin UI both show in Users.
- **What would need to change:** refuse a request for a username that is already waiting, as for a device, check again on approval, and answer by the request's own ID.
- **Status:** not reported upstream.

## Admins receive the password of whoever requests an account

- **Where:** `src/requestResponse.ts`, `createRequest`, which keeps the request as it was sent, and `src/tokensecurity.ts`, `getAccessRequestsResponse`, which returns it whole.
- **What happens:** the password someone picks is in `clientRequest.accessRequest.password`, as typed, in `/skServer/security/access/requests` and in every `ACCESS_REQUEST` event. Any admin's browser holds it until the request is answered or expires. The hash the account will use is there too.
- **Evidence:** read in 2.38.2.
- **In this UI:** it is never shown.
- **What would need to change:** keep only the hash, and leave both out of what admins are sent.
- **Status:** not reported upstream.

## A forgotten request answers as a server error

- **Where:** `src/serverroutes.ts`, `GET /signalk/v1/requests/:id`.
- **What happens:** an ID the server doesn't know, such as one that expired or was asked for before a restart, answers 500 with "Unable to check request: not found". Only the text tells it from a real failure.
- **Evidence:** reproduced on 2.38.2.
- **In this UI:** the sign-in page takes that text, or a 404, to mean that the request expired. The text can go once the server answers 404.
- **What would need to change:** answer 404.
- **Status:** not reported upstream.

## An access request expires without telling anyone

- **Where:** `src/requestResponse.ts`, `pruneRequests`. It deletes requests older than an hour, every 15 minutes, without sending `ACCESS_REQUEST`.
- **What happens:** a page that is open goes on listing a request that is gone, and approving it fails.
- **Evidence:** read in 2.38.2.
- **In this UI:** the page asks for the list again every 5 minutes, which can go once the server says so.
- **Status:** not reported upstream.

## The first notifications have no end marker

- **Where:** `src/subscriptionmanager.ts`. Subscribing sends what is cached through the same callback as what comes later.
- **What happens:** a client can't tell a notification that was already there from one raised a moment ago.
- **Evidence:** read in 2.38.2. The cached ones are sent before the next message from the client is handled, but once more than 512 KB of anything is waiting to go out (`BACKPRESSURE_ENTER` changes how much), `BackpressureManager` holds them back while an answer to a request goes ahead.
- **In this UI:** the page and the phone apps ask about a request that doesn't exist right after subscribing, and what comes before the 404 was already there. On a boat with very many notifications and a slow link, one that comes after it looks new.
- **Status:** not reported upstream.

## A notification can have a state Signal K doesn't have

- **Where:** the server passes on whatever state it is given. Two of its own neighbors send `warning`, where Signal K's name is `warn`: [signalk-venus-plugin](https://github.com/sbender9/signalk-venus-plugin) up to 2.4.1, in `convertAlarmToNotification`, and `@signalk/n2k-signalk` 4.7.0 for Simrad alarms, in `simrad/130850`.
- **What happens:** an app that goes by the names Signal K has shows nothing. Every warning from a Victron system is missing from it, such as two devices with the same name on a VE.Can network. The server also ranks an unknown state as low as `normal`, so one that was acknowledged, ended and came back can arrive already acknowledged.
- **Evidence:** seen on a boat with 2.37.0, at `notifications.electrical.vecan.vecan0.sameUniqueNameUsed`. The ranking is `syncFromNotificationUpdate` in `src/api/notifications/alarm.ts`, read in 2.38.2.
- **In this UI:** a state it doesn't know counts as a warning. Only `normal`, `nominal` and a missing state show nothing.
- **What would need to change:** n2k-signalk would send `warn`, and the server would refuse, log or rank a state that isn't one of its own.
- **Status:** fixed in signalk-venus-plugin by [#205](https://github.com/sbender9/signalk-venus-plugin/pull/205), in the 2.5.0 beta. The rest isn't reported upstream.

## A plugin's error has no start time

- **Where:** `src/index.ts`, `doSetProviderStatus`.
- **What happens:** a status carries the time it was last set. A plugin that repeats its error moves that time with every repeat, so a client can't tell a new failure from an old one.
- **Evidence:** read in 2.38.2.
- **In this UI:** a failure is timed from when the page first sees it, so it's listed a minute after the page opens however old it is.
- **Status:** not reported upstream.

## A preset without a kind of value leaves its old units on open pages

- **Where:** `src/interfaces/ws.js`, `onUnitPrefsChanged`.
- **What happens:** when the boat's preset changes, the server sends each path its new display units and skips a path that has none. A preset can leave out a kind of value, so an open page isn't told that the units it was sent for that path no longer apply.
- **Evidence:** read in 2.38.0, not yet reproduced.
- **In this UI:** the page keeps the old units until it reloads, and nothing says so.
- **Status:** not reported upstream.

## A finished server update is forgotten without the internet

- **Where:** `src/interfaces/appstore.js`, `sendAppStoreChangedEvent` and the store list.
- **What happens:** when npm can't say which server version is the latest, the server takes it to be `0.0.0`. It lists its own update as installing only when the latest version is newer than the one running, so its update drops out of the list, both while it installs and once it waits for a restart.
- **Evidence:** read in 2.38.0, not yet reproduced.
- **In this UI:** the bar that asks for a restart goes, and Settings says that Signal K is up to date, though it hasn't restarted. While the update installs, the bar can ask for a restart that other changes wait for, and that would cut the update off.
- **Status:** not reported upstream.

## The store names the latest version for an update that installed another

- **Where:** `src/interfaces/appstore.js`, `getAllModuleInfo`.
- **What happens:** once the server has installed its own update, or failed to, the store lists that install with whichever version npm says is the latest now. Someone who installs 2.39.0 and hasn't restarted when 2.40.0 comes out is told that 2.40.0 is installed. The version it did install is in `/skServer/appstore/installLog/signalk-server`.
- **Evidence:** read in 2.38.2, not yet reproduced.
- **In this UI:** Settings, on the web and in the phone apps, names the wrong version until the restart.
- **What would need to change:** list the install with the version it was asked for.
- **Status:** not reported upstream.

## The store doesn't say that nobody looked for a newer Signal K

- **Where:** `src/interfaces/appstore.js`, `getAllModuleInfo`.
- **What happens:** a server that was installed in a way it doesn't recognize, or that runs with `SIGNALK_DISABLE_SERVER_UPDATES`, never compares its version with the latest. Its store then has no `serverUpdate`, the same as one that is up to date.
- **Evidence:** read in 2.38.2, not yet reproduced.
- **In this UI:** Settings says "Up to date", on the web and in the phone apps.
- **What would need to change:** send the latest version whenever it is known, with `canUpdateServer` saying whether the server can install it.
- **Status:** not reported upstream.

## A restart cuts off an install

- **Where:** `src/serverroutes.ts`, `PUT /skServer/restart`, and the queue in `src/interfaces/appstore.js`.
- **What happens:** the server restarts two seconds after it is asked, without looking at what it is installing. An install can also begin in those two seconds. Either is cut off.
- **Evidence:** read in 2.38.2, not yet reproduced.
- **In this UI:** the phone apps read the store just before they ask, and don't ask while something is being installed. One that begins after that answer is still cut off. The web asks without reading it again, so an install it hasn't heard of is cut off too.
- **What would need to change:** refuse a restart while something is being installed, or wait for it, and begin no install once a restart was accepted.
- **Status:** not reported upstream.

## A search of the network gets in the way of itself and of new connections

- **Where:** `src/discovery.ts` and `src/interfaces/providers.ts`, behind `PUT /skServer/runDiscovery`.
- **What happens:** a search listens on UDP ports 2000, 2002 and 2052 for 5 to 10 seconds, and nothing else can. A connection that is added on one of them meanwhile fails with "address already in use" and doesn't try again. A second search meanwhile hears nothing on them. Starting a search empties the server's list without telling anyone, so whoever connects next gets the last search's results. Saving with `wasDiscovered` before any search since a restart fails, because the list doesn't exist yet.
- **Evidence:** read in 2.38.2.
- **In this UI:** Add connection doesn't search again within ten seconds, and leaves out what already is a connection. It doesn't send `wasDiscovered`. Something from an earlier search can show up in the list after the connection to Signal K drops. A connection that is typed in for one of those ports, and added within ten seconds, needs to be disabled and enabled again.
- **What would need to change:** the ports would be shared or let go when a connection needs them, an empty list would be sent when a search starts, and the list would exist from the start.
- **Status:** not reported upstream.

## A search of the network throws when it finds a gateway

- **Where:** `discover` in canboatjs, `lib/discovery.ts`, which `PUT /skServer/runDiscovery` runs.
- **What happens:** when it hears a Yacht Devices gateway on UDP port 2002, it closes its socket. Five seconds later its timer closes the same socket again, and Node throws `ERR_SOCKET_DGRAM_NOT_RUNNING`. The server catches it and goes on, with "Uncaught exception" in its log.
- **Evidence:** read in canboatjs as shipped with 2.38.2. Closing a socket twice was reproduced in Node, not on a server with a gateway.
- **In this UI:** Add connection starts a search each time it opens, as the stock admin UI's Connections page does, so the message can show up in the log.
- **What would need to change:** the timer would close the socket only if nothing was found, as the search for the Maretron IPG100 beside it does.
- **Status:** not reported upstream.

## A request to another server fails without saying why

- **Where:** `src/serverroutes.ts`, `pickAccessRequestReply`, behind `POST /skServer/requestAccess` and `POST /skServer/checkAccessRequest`.
- **What happens:** the reply has only the state, the request's ID, the permission and the token. The other server's status code and message are left out, so "doesn't accept requests from devices" and "already asked" both come back as `COMPLETED` with nothing else. A request that the other server has dropped, after an hour or a restart, comes back as "Could not connect to Signal K server", the same as when it can't be reached. The permission says only `APPROVED`, not what was granted.
- **Evidence:** read in 2.38.2.
- **In this UI:** a request that is turned away at once says "Couldn't request access" without a reason. One that the other server has dropped keeps saying "Waiting for approval" until it is 75 minutes old. What was granted is read with a second request, `POST /skServer/testSignalKConnection`.
- **What would need to change:** the reply would pass on the other server's status code and message, with a state of its own for a request it doesn't know.
- **Status:** not reported upstream.

## Removing a UDP connection throws

- **Where:** `src/udp.ts` and `src/simple.ts` in `@signalk/streams`, and `identifyPluginFromStack` in `src/index.ts`.
- **What happens:** ending a UDP connection closes its socket and ends the rest of its pipeline. The end of the pipeline ends the connection again, which closes the socket a second time, and Node throws `ERR_SOCKET_DGRAM_NOT_RUNNING`. The server catches it and goes on. It then looks for the name of a plugin anywhere in the error's file paths, so a server installed in a folder whose path holds a plugin's name reports the error as that plugin's.
- **Evidence:** seen on 2.38.2 when removing an NMEA 0183 connection over UDP that was on. The server's folder had `signalk-ui` in its path, and `signalk-ui` got the status "Uncaught error: Not running".
- **In this UI:** the connection is removed, and the error is only in the server log unless a path matches.
- **What would need to change:** the connection would close its socket only once, and plugins would be matched by the folder they are installed in.
- **Status:** not reported upstream.

## Nothing says that saved settings wait for a restart

- **Where:** `src/serverroutes.ts`, `PUT /skServer/settings` and `PUT /skServer/security/config`. The first saves the server's features, network, log and timeout settings, and answers "Settings changed". The second saves its security settings, and answers "security config saved".
- **What happens:** most of the first and some of the second, such as the allowed websites, take effect only when the server restarts. The server doesn't say which ones, sends no event when they are saved, and doesn't list what waits. `GET /skServer/settings` gives the saved settings at once, with nothing about what the server started with. Saving GPS antennas is the exception: `src/api/sensors/atomicApply.ts` answers with `restartRequired`, though only to whoever saved.
- **Evidence:** reproduced on 2.38.2. After `wsCompression` was saved, `GET /skServer/settings` gave the new value and a connection listening for every server event got none about it.
- **In this UI:** the bar that asks for a restart is kept in the browser that saved. Another admin sees the new settings and no bar, and so does everyone when the settings were saved in the standard admin UI. A setting that is changed back leaves the bar up, though nothing waits. The UI also has its own list of which settings need a restart.
- **What would need to change:** the server would compare what is saved with what it started with, and send admins the names of the settings that differ, on connecting and after each save. The list would be empty again after a restart, or once a setting is changed back.
- **Status:** [#1615](https://github.com/SignalK/signalk-server/issues/1615) and [#545](https://github.com/SignalK/signalk-server/issues/545) ask for a sign in the admin UI that changes need a restart. Both are open. [#2721](https://github.com/SignalK/signalk-server/pull/2721) added one for the server settings, kept in the browser that saved. That the server doesn't say so isn't reported.

## Only the live connection says how long the server has run

- **Where:** `src/deltastats.ts`, `startDeltaStatistics`. It sends `uptime` in the `SERVERSTATISTICS` event, and no HTTP endpoint gives it.
- **What happens:** with the `ws` interface off there is no live connection, so a client can't tell whether the server has restarted.
- **Evidence:** reproduced on 2.38.2. With `ws` off, `/signalk/v1/stream` answers 404, and `/skServer/settings`, `loginStatus`, `nodeInfo` and `vessel` have no uptime or start time.
- **In this UI:** the first restart after "Live data over WebSocket" is disabled shows by `/signalk/v1/stream` answering 404 once the server is back, with `ws` off in its settings. With live data still disabled, a later one is only known when this UI asked for it. After one done by hand, the bar that asks for a restart stays up.
- **What would need to change:** an HTTP answer, such as `/skServer/loginStatus`, would give the time the server started.
- **Status:** not reported upstream.

## Changing anything about security after disabling it stops the server

- **Where:** `src/serverroutes.ts`, `POST /skServer/disableSecurity`, and what changes security after it: `PUT /skServer/security/config`, adding a user, and answering a request for access.
- **What happens:** disabling security moves `security.json` aside, and the running server keeps the old users until it restarts. Until then, a change reads the missing file and replaces the users in memory with nothing, or with only the user it added. Signal K then answers every request from someone signed in with an error, refuses to sign anyone in and won't restart itself. Someone has to restart it by hand.
- **Evidence:** reproduced on 2.38.2. After `disableSecurity` and then `PUT /skServer/security/config`, `loginStatus` answered 500, signing in 502 and `/skServer/restart` 401. The other two are read in the code.
- **In this UI:** once security is disabled, the Security, Users and Devices pages say that Signal K has to restart, and offer nothing to save. A page that was already open looks at the users before it sends any change to security. Someone who disables security in the moment between that look and the change still causes it.
- **What would need to change:** `disableSecurity` could restart the server itself, or changes to security could be refused until it restarts. A flag in `loginStatus` would tell a client that security is about to go off. Today it can only tell from an empty list of users beside a backup.
- **Status:** not reported upstream.

## An admin's password can be guessed without limit with security disabled

- **Where:** `src/serverroutes.ts`, `POST /skServer/enableSecurity` with `restore`. Signing in is limited to a number of tries, and this isn't.
- **What happens:** with security disabled, anyone on the network can try passwords for an earlier admin as fast as the server answers. The same password works once security is enabled again.
- **Evidence:** reproduced on 2.38.2. 150 wrong passwords in a row each answered 401.
- **In this UI:** nothing.
- **What would need to change:** the limit that signing in has.
- **Status:** not reported upstream.

## The key behind every sign-in can be downloaded with security disabled

- **Where:** `src/serverroutes.ts`, `GET /skServer/backup`. With security disabled it answers anyone, and the backup has the whole configuration folder in it.
- **What happens:** the backup holds `security.json.disabled`, with the users' password hashes, and `security-secret.key`, which signs every session. Enabling security again with the same users keeps the same key. Whoever took a copy can then sign in as anyone.
- **Evidence:** reproduced on 2.38.2. A backup taken with security disabled, by someone who never signed in, had both files in it. That the key is enough to sign in as anyone is read in the code.
- **In this UI:** nothing prevents it. The feature page says that anyone could have copied the accounts. **Start over with a new admin** makes a new key, unless `SECRETKEY` sets one for the server.
- **What would need to change:** leave both files out of a backup made with security disabled, and make a new key when security is enabled again. People and devices would then sign in again.
- **Status:** not reported upstream.

## The first admin's choice to let anyone view data is dropped

- **Where:** `src/serverroutes.ts`, `POST /skServer/enableSecurity`, on a server that started with `--securityenabled` and no users, as the Docker image does.
- **What happens:** `allow_readonly: true` is read only when security is disabled. Otherwise the admin is made, the answer is 200 "Security enabled", and `allow_readonly` stays false.
- **Evidence:** reproduced on 2.39.0. The same request saved `allow_readonly: true` on a server with security disabled, and false on one started with `--securityenabled`. The standard admin UI has the checkbox in both cases.
- **In this UI:** the form leaves the choice out there.
- **What would need to change:** set `allow_readonly` from the request in both cases.
- **Status:** not reported upstream.

## A first admin that couldn't be saved can sign in until a restart

- **Where:** `src/tokensecurity.ts`, `addUser`, which adds the user to the configuration in use before `POST /skServer/enableSecurity` saves it.
- **What happens:** when the save fails, as on a full disk, the answer is 500 "Unable to save security configuration change". The admin can sign in all the same, and is gone after a restart.
- **Evidence:** reproduced on 2.39.0, on a server started with `--securityenabled`, no users and a configuration folder it couldn't write to. The next sign-in answered 200, and there was no `security.json`.
- **In this UI:** the sign-in page shows what Signal K said about the save.
- **What would need to change:** use the new configuration only once it is saved.
- **Status:** not reported upstream.

## Making the first admin depends on how the server started

- **Where:** `POST /skServer/enableSecurity` in `src/serverroutes.ts`, and `noUsers` in `getLoginStatus` in `src/tokensecurity.ts`.
- **What happens:** the same request makes the first admin on a server with security enabled, and enables security on one with it disabled, from the next restart. A client can't say which it means, so a page that was open while that changed can enable security for everyone. The request exists only when there were no users as the server started, and is refused with "Security already enabled" once an admin was made in that run. `loginStatus` doesn't know that. When the last user is removed, it says `noUsers` again, and no admin can be made until a restart.
- **Evidence:** read in the code of 2.25, 2.30, 2.38 and 2.39, not reproduced.
- **In this UI:** the form for the first admin reads `loginStatus` right before it sends, and sends nothing when security is disabled. A restart between the two isn't noticed. The UI doesn't let anyone remove the last admin.
- **What would need to change:** let the request say whether it is to enable security, and look at the users there are now instead of the ones at the start.
- **Status:** not reported upstream.

## Single sign-on can leave a new server without an admin

- **Where:** `src/oidc/oidc-auth.ts`, `findOrCreateOIDCUser`, and `POST /skServer/enableSecurity` in `src/serverroutes.ts`.
- **What happens:** on a server with security enabled, single sign-on set up and no users, the first person to sign in that way gets an account. With the defaults it is read-only, unless a group or `defaultPermission` says otherwise. `enableSecurity` then answers 403 "Security already enabled", so nobody can become an admin without changing the server's settings or files.
- **Evidence:** read in the code of 2.39.0, not reproduced.
- **In this UI:** the form for the first admin has no single sign-on button, and neither has the standard admin UI's. The address `/signalk/v1/auth/oidc/login` still works for anyone who opens it.
- **What would need to change:** refuse to make a user who isn't an admin while there is no admin, or let `enableSecurity` make one for as long as there is none.
- **Status:** not reported upstream.

## The server won't restart itself with security disabled

- **Where:** `src/dummysecurity.ts`, `allowRestart`, which always returns false.
- **What happens:** with security disabled, `PUT /skServer/restart` answers 401 "Restart not allowed" to everyone. The same people can save the server's settings, such as its features and network, and many of those take effect only after a restart. Enabling security needs one too.
- **Evidence:** reproduced on 2.38.2. Saving settings answered 200, and the restart after it 401.
- **In this UI:** the bar has no button when security is disabled, and asks people to restart Signal K themselves.
- **What would need to change:** `allowRestart` would allow it with security disabled, as saving settings is allowed. Anyone on the network could then restart the server, so it may be on purpose. If so, allowing it only while a saved change waits would be enough here.
- **Status:** not reported upstream.

## Every value's units look stored when they are read together

- **Where:** the REST answer for `/signalk/v1/api/vessels/self/meta?displayUnitsOverride=true`.
- **What happens:** `displayUnitsOverride=true` asks which display units are stored for a value, in `displayUnits.override`. Read for one value, it is empty when nothing is stored. Read for all of them at once, it holds a unit and a format for every value, stored or not.
- **Evidence:** seen on 2.38.2, comparing that answer with the one for each value at `/signalk/v1/api/vessels/self/<path>/meta?displayUnitsOverride=true`.
- **In this UI:** nothing uses the answer for all of them. The native apps take it from the stream, the tree and each value's own metadata.
- **What would need to change:** the answer for all of them would leave `override` empty for a value with nothing stored.
- **Status:** not reported.

## A plugin can't offer a landing page

- **Where:** `src/serverroutes.ts`, the `/` route, which goes to `settings.landingPage`, or to a webapp whose display name is the host name, or else to `/admin/`. `writeSettingsFile` in `src/config/config.ts` saves the whole of `app.config.settings`.
- **What happens:** a plugin has no supported way to be the page the server opens. If it sets `app.config.settings.landingPage` while it runs, the next save of anything, such as a server setting or a source's name, writes that to `settings.json`. Once the plugin is uninstalled, the server still redirects there without checking that the page exists, so its own address answers 404 until someone edits the file by hand. `PUT /skServer/settings` ignores `landingPage`, and no page in the standard admin UI has it.
- **Evidence:** reproduced on 2.38.2. After a plugin set it, `PUT /skServer/settings` and `PUT /skServer/sourceAliases` each saved it. With the plugin uninstalled and the server restarted, `/` redirected to a 404.
- **In this UI:** [the plugin](../plugin/landingPage.cjs) leaves the setting alone. It puts a route of its own ahead of the server's in Express's list of routes, which plugins aren't meant to reach. If a later server hides that list, the server's address opens what it would without this plugin. When the server loads the plugin with `/ui/` saved, the plugin removes it with the server's own `writeSettingsFile`, which isn't meant for plugins either. It leaves the file alone, and says so in the log, while the server runs on sample data or on settings it couldn't read. It can't remove it once it is uninstalled.
- **What would need to change:** a plugin could offer a landing page that lasts only while it runs, and this one would then drop its route. The server would open `/admin/` when the page in its settings is gone, and admins could choose the page in the settings.
- **Status:** not reported upstream.

## An app can't say that it is a chart plotter

- **Where:** `src/categories.ts`, where a package's keywords, or a list by package name, put it in a category of the app store. `GET /skServer/webapps` lists the apps with their keywords.
- **What happens:** `signalk-category-chart-plotters` is the only sign that an app shows a chart, and it means anything to do with charts. `@signalk/charts-plugin`, which serves charts to other apps, is in it beside `@signalk/freeboard-sk`. Nothing tells a client which app to open when someone wants a chart to steer by.
- **Evidence:** read in 2.38.2.
- **In this UI:** the Underway dashboard starts with a chart from one of three package names in [src/home/chart.ts](../src/home/chart.ts). A chart plotter that isn't among them has to be put on it by hand, even when it was opened last.
- **What would need to change:** an app could say what it is for in the `signalk` part of its `package.json`, beside `displayName` and `appIcon`, such as `"roles": ["chart-plotter"]`. `/skServer/webapps` already passes that part on, so what is missing is an agreed name. The list here could then go.
- **Status:** not reported upstream.

## A refused request answers with part of a web page

- **Where:** `src/tokensecurity.ts`, `permissionDeniedMessage` and `http_authorize`.
- **What happens:** a request without permission gets `You do not have permission to view this resource, <a href='/admin/#/login'>Please Login</a>` as plain text, or `{"error":"Permission Denied"}` when it asks for JSON alone (`handlePermissionDenied`). One whose session has ended gets `Unauthorized` or `bad auth token`. All of them have status 401, so only the words tell a session that ended from someone who isn't allowed.
- **Evidence:** read in 2.38.2 and 2.39.0, and seen when a session ends during a save.
- **In this UI:** the texts are replaced by plain ones, and on the web a 401 or 403 to a read or a save asks who is signed in again. The 403 that the newer APIs refuse a change with is said as "You don’t have permission." The Android app asks for JSON alone, so it reads the JSON form too.
- **Status:** not reported.

## A connection's defaults are in the admin UI

- **Where:** `src/interfaces/providers.ts`, `applyProviderSettings`, which saves a new connection as it was sent. The defaults are in the admin UI's `ProvidersConfiguration.tsx`.
- **What happens:** a connection added by anything else goes without them, and a missing one doesn't mean what a new connection gets:
  - `useCanName` is on for new connections. Without it, NMEA 2000 devices are named by their address on the bus, which can change, so a saved source priority or name can end up on another device.
  - `createDevice` is on for new Yacht Devices connections, except one over UDP without an address, which would send to every device on the network. That one is left without `createDevice` and gets it along with an address. See [the next entry](#a-yacht-devices-connection-without-createdevice-never-sends).
  - `mxpgnBusOrder` is off for new NMEA 0183 connections. Without it, NMEA 2000 data in `$MXPGN` sentences is read with its bytes the other way around.
- **Evidence:** the missing settings were reproduced on 2.38.2, by adding the same connection in both UIs. What the first and last one change was read in `n2k-signalk.ts` and `nmea0183-signalk.ts`.
- **In this UI:** a new connection is saved with the same settings, and a browser test compares the two for the NMEA 2000 and NMEA 0183 types, Signal K over a serial port, and playback from a file.
- **What would need to change:** the server would fill in what is missing when a connection is added with `POST`. Saved connections would stay as they are.
- **Status:** not reported upstream.

## A Yacht Devices connection without createDevice never sends

- **Where:** `ydgw02.js` in `@canboat/canboatjs`, `cansend` and `_transform`. It is ready to send when `createDevice` is `false`, or once its device has an address when it is `true`.
- **What happens:** when `createDevice` isn't set, neither is ever the case. Data arrives as usual, and what Signal K and its plugins send to the bus is dropped without an error, such as AIS targets, an autopilot's commands and the requests that ask devices who they are. The admin UI shows the setting as off, the same as `false`.
- **Evidence:** reproduced with canboatjs 3.20.0, which comes with 2.38.2, by giving its stream the same message to send with each value. It sent the message with `true` and `false`, and nothing without the setting. Not tried with a gateway.
- **In this UI:** new connections are saved with it on, except one over UDP without an address. Saved ones aren't changed, except that one switched to a Yacht Devices gateway from something else gets it, and so does one over UDP when it gets its first address. It may not be enough over UDP, where the server's own notes say the gateway doesn't pass on what it is sent.
- **What would need to change:** treating a missing `createDevice` as `false` would let these connections send. This UI relies on them not sending when there is no address, so one over UDP would then need an address before it sends.
- **Status:** not reported upstream.

## A connection is saved without the network port it needs

- **Where:** `src/interfaces/providers.ts`, `applyProviderSettings`, which checks no option, and `tcp.ts` and `udp.ts` in `packages/streams`, which pass the port on as it is.
- **What happens:** the answer is "Connection added". Over UDP, Signal K then listens on any free port, another one after each restart, so nothing that is sent to it arrives. Over TCP, connecting throws `ERR_MISSING_ARGS`, which is only in the server's log.
- **Evidence:** reproduced on 2.39.0 by adding a Yacht Devices gateway over UDP, Signal K over UDP, and a Yacht Devices gateway over TCP, each without a port. The server kept running, and started again with all three.
- **In this UI:** the form asks for a port wherever it has no default to send. The standard admin UI doesn't. A connection that was saved without one is asked for it at the next save, and the switch on Connections works without.
- **What would need to change:** the server would refuse a connection that can't work without a port, or say on the connection that it has none.
- **Status:** not reported upstream.

## A Maretron gateway's password can end up in the log

- **Where:** `maretron-ipg.js` in `@canboat/canboatjs`, which passes the whole message it signs in with to its debug log.
- **What happens:** with debug logging on for `canboatjs:n2k-out`, the server log has the gateway's password in plain text.
- **Evidence:** read in canboatjs 3.20.0, which comes with 2.38.2.
- **In this UI:** the password is hidden in its field. The log shows whatever the server writes.
- **What would need to change:** the driver would leave the password out of what it logs.
- **Status:** not reported upstream.

## A Maretron gateway's password with a quotation mark stops it without an error

- **Where:** `buildConnectMessage` in `maretron-ipg.js` in `@canboat/canboatjs`.
- **What happens:** it throws for a password with a double quote, a tab or a line break, after the connection has said it is connected. The server only logs it, and the connection stays "Connected" without any data.
- **Evidence:** read in canboatjs 3.20.0 and in the server's `index.js`.
- **In this UI:** the form doesn't save a password like that.
- **What would need to change:** the driver would report it as the connection's error.
- **Status:** not reported upstream.

## The server says canboat is installed when only part of it is

- **Where:** `src/serverroutes.ts`, `hasAnalyzer`, which looks for `analyzer` alone.
- **What happens:** the connections that canboat reads also need `actisense-serial`, or `candump` and `candump2analyzer`. Without those they can be added, and then fail.
- **Evidence:** read in 2.38.2, in `serverroutes.js` and in `simple.js` of `@signalk/streams`.
- **In this UI:** they are choices when the server finds `analyzer`, as in the admin UI.
- **What would need to change:** the server would say which kinds of connection it can run.
- **Status:** not reported upstream.

## A removed Yacht Devices connection keeps sending

- **Where:** `ydgw02.js` in `@canboat/canboatjs`, whose `end` does nothing, and `simple.js` in `@signalk/streams`, which has every Yacht Devices connection send through the same `ydwg02-out` event.
- **What happens:** with `createDevice` on, a connection's device goes on sending its heartbeat after the connection is removed or disabled, until the server restarts. With another Yacht Devices connection open, its gateway sends them on. Two such connections at once also send each other's messages, so a boat with two buses gets both on each.
- **Evidence:** reproduced with canboatjs 3.20.0 by ending its stream and listening for the event. That both connections listen to it was read in `simple.js`. Not tried with gateways.
- **In this UI:** nothing. The admin UI's connections do the same.
- **What would need to change:** `end` would stop the device, and each connection would have an event of its own.
- **Status:** not reported upstream.

## Notifications come in an order that says nothing

- **Where:** `src/deltacache.ts`, `getCachedDeltasForContexts()`, for a new subscription, and `src/api/notifications/notificationManager.ts`, `list`.
- **What happens:** a client that subscribes to `notifications.*` gets the ones that already exist in the order the server first saw their paths since it started, whether or not they were a problem then. One that is already subscribed gets them as they are raised. So two screens that keep the order they are given list the same notifications differently, and opening a page again can reorder it. Neither order has to do with how urgent or how recent they are. `GET /signalk/v2/api/notifications` lists them by when the server first saw them, too, except that one it has dropped, a minute or two after it ended, goes last when it comes back.
- **Evidence:** tried on 2.38.2 with five notifications, one at a path that had been used and ended before. The open connection got that one fourth, and a new connection and the `GET` had it first. An emergency was third on one and fourth on the other. What happens to one the server has dropped is from reading the code.
- **In this UI:** the list is sorted here: those nobody has acknowledged first, then the most urgent, then the newest.
- **What would need to change:** nothing in the order itself, since each app can sort. A [created time on every notification](specs/notifications.md#what-needs-the-server) would let them all sort by when it was raised.
- **Status:** not reported upstream.

## An emergency can't be silenced

- **Where:** `src/api/notifications/alarm.ts`, `silence()`. Also `notificationManager.ts`, which sets `canSilence` to false for an emergency raised through the API.
- **What happens:** `POST /signalk/v2/api/notifications/:id/silence` answers 400, "Cannot silence Emergency Alarm!". The only way to stop the sound is to acknowledge it, which also says that someone has seen to it. A crew dealing with a man overboard can't quiet the siren to talk and keep the emergency waiting. An emergency that arrives in a delta, such as from an instrument or a limit, still says `canSilence: true`, so a client has to know the rule.
- **Evidence:** tried on 2.38.2, with an emergency that arrived in a delta. What the API sets is from reading the code.
- **In this UI:** an emergency has only Acknowledge, whatever `canSilence` says.
- **What would need to change:** let one be silenced for a short time. The proposed Alerts API ([#3439](https://github.com/SignalK/signalk-server/pull/3439)) uses 30 seconds. Until then, `canSilence` should be false for every emergency.

## A silenced alarm stays silent

- **Where:** `src/api/notifications/alarm.ts`, `silence()` and `syncFromNotificationUpdate()`.
- **What happens:** silence is for every client, with no end and no call to undo it. A second one answers 400, "Alarm already silenced or acknowledged!". So nobody can quiet an alarm for a while, and one that is silenced and forgotten never sounds again while it lasts. What the alarm does next decides whether it stays silenced:
  - The same alarm sent again stays silenced.
  - One that rises, such as from alarm to emergency, sounds again.
  - One that falls to a warning stays silenced, and sounds again if it then rises to an alarm.
  - One that ends and comes back sounds again, so a value that hovers at its limit sounds each time it crosses.
  - One raised through the API sounds again whenever its level is changed, up or down.
- **An answer names only the alarm.** The ID stays the same when it rises, or ends and comes back, so an answer that is slow to arrive can silence the worse one.
- **Evidence:** what each alarm does was tried on 2.38.2, with notifications that arrived in deltas but for the last. The slow answer is from reading the code.
- **In this UI:** Silence is offered as Signal K has it, and a silenced alarm stays over the page until someone acknowledges it.
- **What would need to change:** a time on the silence, after which the sound comes back, or a call that ends it. The proposed Alerts API ([#3439](https://github.com/SignalK/signalk-server/pull/3439)) uses 2 minutes.

## An answered warning can take the sound off the alarm after it

- **Where:** `src/api/notifications/alarm.ts`, `alignAlarmMethod()`.
- **What happens:** the server answers by taking `sound` out of the notification's own `method`, or everything when it is acknowledged. A plugin that raises the next level with the method it finds there then raises it without sound. The Anchor Alarm plugin does, in `getAnchorAlarmDelta`: with its warning enabled, silencing or acknowledging the warning means the alarm for a dragging anchor makes no sound. signalk-venus-plugin does too, in `convertAlarmToNotification`, so a Victron warning that someone answered and that then gets worse makes no sound. The server clears `silenced`, but nothing puts the sound back.
- **Evidence:** a warning silenced on 2.38.2, then an alarm sent with the warning's method: it arrives with `method: ["visual"]` and `silenced: false`. What the Anchor Alarm plugin does is from reading its code. What the Victron plugin does was read in 2.4.1 and its main branch, and running the server's own `Alarm` with the values it sends gives the same silent alarm.
- **In this UI:** that alarm shows and makes no sound, because it looks the same as one an admin turned the sound off for.
- **What would need to change:** leave `method` as it was sent and say what was answered in `status` alone, or keep the original method beside it. The plugins could also stop copying.

## A notification that ended unanswered can't be found afterwards

- **Where:** in 2.38.2, `src/api/notifications/alarm.ts:112-134`, `syncFromNotificationUpdate()`, and `:266-275`, `clear()`; `src/api/notifications/notificationManager.ts:297-315`, `clean()`; `src/zones.ts:150-185`, `getNotificationDelta()`; and `src/deltacache.ts:281`, which keeps the last value of each path and source.
- **What happens:** an alarm that ends before anyone acknowledges it leaves nothing that says so. A device that was asleep while the anchor dragged for ten minutes can't learn of it from Signal K, unless a [history plugin](#what-the-history-api-has-of-notifications) recorded it.
  - **Kept in memory:** the path at `state: normal`, with the time it ended, its ID and its `status`. A new subscriber gets it. `status.acknowledged` stays true for one that was acknowledged.
  - **Lost:** its level and when it was raised. Its words go too unless whatever ends it sends them again: a limit's become "Value is within normal range". One raised through the API keeps its words.
  - **In the API:** `GET /signalk/v2/api/notifications` lists it until `clean()` removes it, one to two minutes after it ended.
  - **On disk:** nothing by default, and a restart forgets all of it.
- **It looks like one that never was.** A value with limits sends the same `state: normal`, not acknowledged, the first time it is read, though it was never past them. So a client that lists every `normal` nobody acknowledged would list values that were fine all along, without a level or a message.
- **Evidence:** tried on 2.38.2 with an alarm sent in a delta, one from a limit and one raised through the API. After they ended, a new subscriber got each as `normal`, two minutes later the `GET` was empty, and after a restart both were. A speed first read within its limit after that restart gave the same value, but for its ID and time, as the one whose alarm had ended. In 2.28.0 `clean()` is the same, and ending an alarm there keeps `acknowledged` too, from reading the code.
- **In this UI:** a notification leaves Notifications when it ends, so one that came and went while nobody was looking isn't seen. The record belongs in the server, where every device finds the same one, so this UI keeps none of its own, and waits for Signal K to keep what ended. It doesn't read the History API for it either, since [the default history plugin records no notifications](#what-the-history-api-has-of-notifications). A server plugin could keep it, since it sees each notification as it is raised.
- **On a boat today:** the [Alert Center](research/signal-k/signalk-ui-ecosystem.md#alert-center) plugin keeps a history of its own.
- **What would need to change:** the least is to keep the last level, message and raised time in the value when a notification goes to `normal` without having been acknowledged, and for `clean()` to leave such a one for a day or until someone acknowledges it. Every client could then show the same list, and one acknowledgment would clear it for all. That is in memory, so a restart would still lose it. It hasn't been tried.
- **Upstream:** the proposed Alerts API ([#3439](https://github.com/SignalK/signalk-server/pull/3439), open) has a state for this, `rtn-unacknowledged`, kept until someone acknowledges it and across restarts, and a history. It is for `alerts.*`, and nothing found in it carries `notifications.*` over, which is where limits, NMEA 2000 and today's plugins raise theirs. Its [data model](https://github.com/SignalK/signalk-server/issues/1857) and [plan](https://github.com/SignalK/signalk-server/issues/2993) are open too. [#2856](https://github.com/SignalK/signalk-server/issues/2856) asked for the same of notifications themselves, "retained until acknowledged", and was closed in favor of [#2868](https://github.com/SignalK/signalk-server/issues/2868), under which a notification needs no answer.
- **Status:** the smaller change isn't reported upstream.

### What the History API has of notifications

`GET /signalk/v2/api/history/values` gives the past values of any path, `notifications.*` included, but only as far as the plugin behind it records them. Signal K itself records nothing.

| Plugin | What it has of a notification, as it comes |
| --- | --- |
| **None** | Nothing. The server answers 501 |
| **KIP** 4.8.5, which comes with Signal K and is the default until another is chosen | Nothing. It records numbers, for its own charts. The answer is an empty list, as for a path that never had a notification |
| **signalk-to-influxdb2** 2.3.0 | All of it: each change, with its level, words, ID and `status`, as JSON in a string |
| **signalk-to-influxdb** 1.11.0 | All of it, as an object |
| **signalk-questdb** 2.7.0 | The level, words and ID, each at a path of its own such as `notifications.mob.state`. It leaves out `status`, so nothing says whether someone acknowledged it |
| **signalk-parquet** 1.0.1 | Nothing until someone adds the path. `notifications.*` is among those it doesn't record by itself |

- **Where everything is recorded, one that ended can be found.** It is a change from a level to `normal` with the same ID and `acknowledged` false in both. A battery warning that lasted 22 seconds was there two days later, with when it began and ended.
- **A client can't tell which of these it has.** Only an admin may list the plugins, and an empty answer can mean that nothing happened or that nothing is recorded.
- **Nothing is asked for by level or by time of change.** A client lists the paths, then asks for each at one value a second, and looks for the changes itself. One that repeats itself all day comes back with every repeat. InfluxDB 2's list has every path it ever recorded, whatever time was asked for.
- **One raised again within the same second as it ended is missed,** since each second gives one value.
- **One that was waiting when Signal K stopped has no end.** That it was raised is recorded, and when it ended isn't.
- **A path with a colon [can't be asked for](#the-history-api-cant-be-asked-for-a-path-with-a-colon),** which leaves out weather alerts and alarms about one ship.
- **Nobody can answer one afterwards.** It is a record, so a list made from it can't be cleared for every device.
- **Evidence:** signalk-to-influxdb2 was tried with a month of a boat's data on 2.37.0, and KIP on a clean 2.38.2. The rest is from reading the server and each plugin's published code. The server's history code is the same in 2.39.0.

## The History API can't be asked for a path with a colon

- **Where:** in 2.38.2, `splitPathExpression()` in `src/api/history/index.ts`. The same in 2.39.0.
- **What happens:** `paths` takes a path and how to sum it up, parted by a colon, as in `navigation.speedOverGround:max`. A path that has colons of its own is cut at the first. `notifications.noaa.urn:oid:2.49:last` is read as the path `notifications.noaa.urn` summed up by `oid`, and the answer is an empty list and not an error. Every notification whose path ends in a URN is affected, which is how a ship and a weather alert are named.
- **Evidence:** on a boat with 2.37.0 and signalk-to-influxdb2, 654 of the 701 notification paths in its list have a colon. One of them, asked for over 90 days, gave nothing, and the answer named the path that was cut short.
- **What would need to change:** take the last part as the way to sum up only when it is one that the API knows, or refuse one it doesn't know. An encoded colon is the same to the server, so a client can't work around it.
- **In this UI:** a graph of such a path starts empty, and nothing else asks for the past.
- **Status:** not reported upstream.

## A notification raised through the API outlives the app that raised it

- **Where:** `src/api/notifications/notificationManager.ts`, `raise()` and `clean()`.
- **What happens:** the server keeps a notification raised with `POST /signalk/v2/api/notifications` until someone sets it back to normal or clears it, or the server restarts. It has no expiry and doesn't record who raised it. An app that is closed, or a phone that sleeps, while its alarm is up leaves the alarm active on every device.
- **Evidence:** a collision alarm from signalk-binnacle 0.24.3 was still active on a 2.37.0 server a day later, long after the other vessel had passed ([signalk-binnacle#107](https://github.com/NearlCrews/signalk-binnacle/issues/107)). That nothing else ends one is from reading 2.38.2.
- **In this UI:** one that was acknowledged has Clear when `status.canClear` is true. On 2.38.2 the server sets it for one raised through the API, and answers 400 to a clear of one that came in a delta.
- **What would need to change:** let whoever raises a notification say how long it lasts without being renewed, and end it after that.
- **Status:** not reported upstream.

## A notification that got worse can be cleared, and keeps the time it was acknowledged

- **Where:** `src/api/notifications/notificationManager.ts`, `update()` and `clear()`.
- **What happens:** `DELETE /signalk/v2/api/notifications/{id}` ends a notification at any level, whether or not anyone acknowledged it. When `PUT` raises its state, `update()` sets `status.acknowledged` back to false and leaves `status.acknowledgedAt` as it was. A client that clears what someone acknowledged can't tell from the time alone that the acknowledgement is for an earlier state.
- **Evidence:** a test on a clean 2.38.2 server: acknowledge one, raise it to an emergency with `PUT`, and `GET` shows `acknowledged: false` with the earlier `acknowledgedAt`. `DELETE` then answers 200.
- **In this UI:** the web UI and the phone apps ask for the notification before they clear it, and clear it only when the server and the live connection both still have it acknowledged, at the time the person saw.
- **What would need to change:** refuse to clear one that isn't acknowledged, or take the acknowledgement that the clear is for, and remove `acknowledgedAt` when the acknowledgement is reset.
- **Status:** not reported upstream.

## A screen that isn't signed in can't silence an alarm

- **Where:** `src/api/notifications/index.ts`, which lets only those who may write to the boat silence or acknowledge.
- **What happens:** on a boat that visitors can view without signing in, a visitor's `POST /signalk/v2/api/notifications/:id/silence` answers 401. A display at the helm that isn't signed in can sound an alarm and can't stop it. By the code, an account that can only view is refused too.
- **Evidence:** the 401 for a visitor was tried on 2.38.2. The rest is from reading the code.
- **In this UI:** someone who can't write has no answers. They can turn sound off for their own device.
- **Status:** asked for in [#2528](https://github.com/SignalK/signalk-server/issues/2528).

## A unit preset can be listed and then refused

- **Where:** `src/interfaces/unitpreferences-api.js`. `GET /signalk/v1/unitpreferences/presets` names every `.json` file in the folder of custom presets. Reading, saving and deleting one take only letters, digits, `_` and `-` in its name.
- **What happens:** a file put there by hand as `my boat.json` is in the list, and `GET /signalk/v1/unitpreferences/presets/my%20boat` answers 400 with "Invalid preset name". It can't be read, changed or deleted through the server.
- **Evidence:** read in 2.38.2. The refusal was reproduced on a running 2.38.2 server, and the list was not.
- **In this UI:** the preset is in the list under Units, and its page says what the server said. Nothing more is built for it, since only a file put there by hand gets such a name.
- **What would need to change:** the list would leave out what can't be read, or say that it can't.
- **Status:** not reported upstream.

## The standard admin UI saves headings as settings

- **Where:** the plugin configuration form in `packages/server-admin-ui`, which draws a setting of type `null` with RJSF's own field for it. Plugins use such a setting as a heading or a status row.
- **What happens:** the field sets itself to `null` when the form opens. Each one does so from the settings as they were, so only one of them lasts. Saving then stores that heading in the plugin's settings, and one more of them each time the form is saved again. A plugin with six headings has six settings it never declared a value for, after six saves.
- **Evidence:** the schemas of five published plugins, drawn with RJSF 5.24.13 set up as `PluginConfigurationForm.tsx` sets it up, in the [survey of plugin settings](research/plugins-and-settings/plugin-settings-survey.md). Not yet seen on a running server.
- **What would need to change:** a field for type `null` that draws the title and stores nothing unless the schema requires the setting.
- **In this UI:** a heading is added only where the schema requires it. One that is already stored is kept.
- **Status:** not reported upstream.

## A setting that was saved can't be cleared

- **Where:** `src/serverroutes.ts`, the handler for `PUT /skServer/settings`. It takes each setting only when the request has a value for it, and writes the rest of `settings.json` back as it was.
- **What happens:** a save that leaves out `port`, `sslport`, `pruneContextsMinutes`, `logCountToKeep`, `staleness.defaultTimeout` or a path's own timeout keeps the value the server had. Once one is saved, the only way back to the server's default is to edit `settings.json`.
- **Evidence:** read in 2.38.2.
- **In this UI:** emptying one of these settings and saving leaves it as it was, and the form shows the old value again.
- **What would need to change:** the handler would take `null` as "back to the default".
- **Status:** not reported upstream.

## A GPS antenna can use a position the server made itself

- **Where:** `src/api/sensors/schemas.ts`, `validateGnssConfigPayload`, and `src/api/gnssOffsetCorrector/index.ts`, `rebuildLookup`. The first checks `PUT /signalk/v2/api/vessels/self/sensors/gnss`, and the second decides which positions are corrected.
- **What happens:** with `correction` set to `both`, the server publishes each corrected position under a source of its own, such as `gnss1.ccrp`. A save that gives an antenna such a source is accepted, because `$source` can be any text. The corrector then skips every antenna whose source ends in `.ccrp`, since it would be correcting its own output. Nothing says that the antenna does nothing.
- **Evidence:** read in 2.39.0. Its validator, run alone, accepted such an antenna, and the corrector had nothing to correct with only that one set up.
- **In this UI:** a corrected position isn't among the sources to choose from. One that is already saved on an antenna stays there.
- **What would need to change:** the save would be refused, with a message that names the source.
- **Status:** not reported upstream.

## Two names for one GPS receiver are taken as two antennas

- **Where:** `src/api/sensors/schemas.ts`, `validateGnssConfigPayload`, and `src/api/gnssOffsetCorrector/index.ts`, `rebuildLookup`.
- **What happens:** a save with the same source twice is refused, but the sources are compared as text. An NMEA 2000 receiver has two names: one with its address, such as `n2k.115`, until the server knows the device, and one with its CAN name after that. An antenna for each is accepted. The corrector turns both into the CAN name, so the later one in the list replaces the earlier, and the position is corrected with its distances.
- **Evidence:** read in 2.39.0. Its validator and corrector, run alone with both names for one receiver, accepted both orders and used the distances of whichever came last.
- **In this UI:** both names can be among the sources to choose from, when one is already set up and the receiver now reports under the other.
- **What would need to change:** the save would compare the sources by the name the corrector uses, and refuse two for one receiver.
- **Status:** not reported upstream.

## A removal that waits its turn isn't marked as one

- **Where:** `src/interfaces/appstore.js`, where `GET /skServer/appstore/available/` adds what is queued to `installing`.
- **What happens:** a change that waits behind another is listed with `isWaiting` and nothing that says whether it installs or removes. `isRemove` and `isRemoving` are set only once the change has started. Since 2.31 an install or update that waits carries `pendingVersion` and a removal carries none, which is the only difference. Before 2.31 neither carries it, so the two can't be told apart.
- **Evidence:** read in 2.30.0, 2.31.0 and 2.39.0.
- **In this UI:** on 2.31 and later, a plugin that is installed and waits with no `pendingVersion` is shown as a removal that waits: it isn't listed under Updates and doesn't offer Uninstall. On an older Signal K it is shown as an update that waits.
- **What would need to change:** `isRemove` on a queued entry, as it is set on one that has started.
- **Status:** not reported upstream.
