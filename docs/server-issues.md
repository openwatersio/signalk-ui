# Server issues

Problems in Signal K server that this UI runs into, each with where it is, how it shows, what the UI does about it, and whether a fix is upstream yet. Each one is meant to become an issue or pull request on [SignalK/signalk-server](https://github.com/SignalK/signalk-server). Features the server lacks are in [PLAN.md](PLAN.md#server-changes-to-propose-later).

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
- **In this UI:** not reached. Data reads `/vessels/self`.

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
- **Custom presets too:** `PUT /presets/custom/:name` replaces the whole preset with no version check, so two admins editing one preset at once lose whichever save lands first.

## Only the REST tree says which source is in use

- **Where:** the stream (`sourcePolicy=preferred` or `all`) and `/skServer/livePreferredSources`.
- **What happens:** a delta doesn't say whether its source is the one the server prefers. `livePreferredSources` does, but it is admin-only and empty without priorities. For everyone else the REST tree's `$source` is the only answer, and reading the tree sets off the sticking units above.
- **In this UI:** Data still loads the tree for values and sources.

## The symbol for feet is "foot"

- **Where:** the server's unit definitions give the foot conversion the symbol `foot`.
- **What happens:** depth reads "5.4 foot" where "5.4 ft" is usual. Preset samples read "kn · foot · °F · inHg".
- **In this UI:** shows the server's symbol as it is.

## Saving or deleting a preset doesn't update open pages

- **Where:** `src/interfaces/unitpreferences-api.js`. `PUT` and `DELETE` on `/presets/custom/:name` clear the server's preset cache but don't emit `unitpreferencesChanged`, unlike saving the boat's preset, custom units or a person's own choice.
- **What happens:** a page connected with `sendMeta=all` keeps the display units it was sent, so it shows the old units until it reconnects. REST answers do use the change.
- **Evidence:** with Data open on depth under a custom preset, a `PUT` that changes depth from fathoms to feet left the page on fathoms for the four seconds we watched. The same change saved through this UI showed feet within a second.
- **In this UI:** after saving or deleting a preset, it saves the boat's setting again unchanged, which makes the server send every connection its units afresh. That rewrite of `config.json` has the risk described above.

## A custom preset can hide a built-in one

- **Where:** `PUT /signalk/v1/unitpreferences/presets/custom/:name` refuses only `metric`, `imperial-us` and `imperial-uk`. The server has six built-in presets, and it looks a name up among custom presets first.
- **What happens:** a custom preset saved as `nautical-metric` takes the built-in one's place for everyone, and the presets list shows both under one name. Upload refuses every built-in name, so only `PUT` lets it through.
- **Evidence:** found by reading the code, not yet reproduced.
- **In this UI:** a copy gets an ID no preset uses. An imported file replaces the custom preset it's named after, once asked, and one named after a built-in preset gets an ID of its own. Both wait for the list of presets, so they know which IDs are taken.

## Only admins can change one kind of value

- **Where:** custom presets are admin-only (`addAdminMiddleware` on `/presets/custom/:name`) and shared by everyone. A person's own file, `applicationData/user/unitpreferences`, holds only `activePreset` and `primaryCategories`.
- **What happens:** someone who isn't an admin can choose a preset but can't change one kind of value for themselves, such as showing depth in feet while keeping the rest. They need an admin to make a preset for them, which everyone else can then also see and choose.
- **In this UI:** admins copy a built-in preset and change it. Everyone else can see what each preset shows, kind by kind, before choosing. A fix would let a person's own file override single categories on top of their preset.

## A deleted preset stays chosen

- **Where:** `DELETE /signalk/v1/unitpreferences/presets/custom/:name` removes the file. Each person's own `activePreset` still names it.
- **What happens:** the server falls back to the boat's preset while the name is missing. A later preset with the same ID, such as a second copy of the same built-in, silently becomes the choice of everyone who had picked the deleted one.
- **In this UI:** shows anyone whose choice is missing as using the boat's. It can't clear other people's files, since only their owner can read them.
