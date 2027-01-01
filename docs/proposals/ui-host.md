# Signal K UI Host

A **UI host** is an app that shows what a boat's plugins have to offer: this UI, a chart plotter such as Freeboard-SK, a dashboard, or a phone app. This page says what a host does so that plugins don't have to, and how a plugin tells a host what it has.

**Status: a proposal, as of 2026-12-30.** No host does all of this. [Where this UI stands](#where-this-ui-stands) says what was built here that day.

**Whether widgets are declared in `plotterExtensions` is open and undecided.** What this page says about widgets in a manifest shows how that would look, and doesn't recommend it. [Open decisions](#open-decisions) has the case for and against.

Each part is marked with where it comes from:

| Mark | Means |
| --- | --- |
| **Signal K** | Released servers have it |
| **Plotter Extensions** | In version 1 of the [Plotter Extensions API](https://github.com/SignalK/freeboard-sk/blob/7105f5e5a3f28e7ee08af8cc407a9e47ccb2073a/docs/api/plotter-extensions-api.md), itself a draft that changes quickly. This page takes it as it was on 2026-12-30, which its links lead to |
| **Proposed** | New here. Its names and shapes can change |

## The idea

A plugin knows something or does something: it reads a sensor, fetches a forecast, watches an anchor. How that looks at night, where its settings go and what happens when the Wi-Fi drops are the same work for every plugin. A host does that work once.

1. **Declare it, don't draw it.** A plugin says what it has to show, as data. The host draws it.
2. **Any host, any plugin.** A plugin names no host. A host says what it can do, and leaves out what it can't.
3. **Signal K holds the facts.** Units, alarm limits, notifications and permissions live in the server, so every host agrees.
4. **A frame is the last resort.** A plugin's own web page works only where there is a browser to run it, and the plugin takes back much of the host's work.
5. **The person decides.** A plugin offers. People choose what goes on their screens, where, and in what look.

## Who does what

### The plugin

- Publishes its data as Signal K paths, with metadata: a name, a unit, a range and alarm zones.
- Raises [notifications](#notifications) with an honest priority.
- Answers requests for data that isn't in a path, such as a tide curve.
- Carries out what a control asks for, and enforces its own limits. A host's checks help people, and they protect nothing.
- Lists what it has for a screen in its [manifest](#the-manifest).

### The host

This is what a plugin shouldn't have to build. The reasons and the evidence for several of these are in the [philosophy](../philosophy.md#what-a-plugin-shouldnt-have-to-build).

| Job | The host | The plugin gives | From |
| --- | --- | --- | --- |
| **Colors** | Chooses light, dark or night, and draws in it | Nothing. A drawing names color roles, never colors | [Widgets](../specs/widgets.md#rules-for-a-drawing) |
| **Units and decimals** | Converts to what the person or the boat prefers | Values in SI, with a unit | Signal K |
| **Layout and size** | Fits each screen, from a phone's home screen to a helm display | What matters most, first | [Widgets](../specs/widgets.md#layout-belongs-to-the-host) |
| **Placing things** | Has the list to add from, the grid, moving, removing and saving | A name, a description and an icon | [Home](../specs/home.md) |
| **Choosing what to show** | Asks which battery, path or source, and keeps the answer | What kind of device or value it is about | [Widgets](../specs/widgets.md#a-widget-on-a-dashboard) |
| **Live data** | Holds one connection for everything on screen, and follows source priorities | Paths | [Widgets](../specs/widgets.md#values-and-units) |
| **Old and missing data** | Shows that a value has gone quiet, that the boat can't be reached, and when it is back | Nothing | [Widgets](../specs/widgets.md#values-and-units), [research](../research/alarms-and-connection/disconnected-clients.md) |
| **Alarm colors** | Marks a value that is in an alarm zone, never by color alone | Zones in the metadata | [Widgets](../specs/widgets.md#alarm-colors) |
| **Notifications** | Has the list, the banner and the sound, and tries harder when nobody answers | The notification | [Notifications](../specs/notifications.md) |
| **Controls** | Draws the switch, asks first where that is needed, shows a write that is waiting or failed, and turns it off for someone who can't write | The path or address, and what to ask | [Widgets](../specs/widgets.md#controls) |
| **Settings** | Makes the form, checks it, saves it and says when a restart is needed | A schema | Signal K, with [additions](#settings) |
| **Preferences** | Keeps each person's or each screen's choices | A schema that says whose choice it is | [Proposed](#preferences) |
| **Signing in** | Signs people in, and knows what they may do | Nothing | Signal K |
| **Asking for access** | Shows the request to an admin, to approve or deny in one place | What it needs, and why | [Not designed](#not-designed) |
| **Getting around** | Has the menu, Back, addresses and search | A name | [The main menu](../specs/navigation.md) |
| **Installing and updating** | Installs, updates, shows status and log, for the plugin and for a program it runs in a container | Its status | [Plugins](../features/plugins.md). Containers are [not designed](#not-designed) |
| **Accessibility** | Text size, contrast, screen readers and keyboards | Words for what it shows | Each host's own platform |
| **Other languages** | Shows the plugin's words in the person's language | Translations | [Not designed](#not-designed) |

A plugin gets all of this for what it declares. For a page of its own in a [frame](#frames) it gets only part.

## The manifest

*Plotter Extensions. The additions are marked.*

A plugin publishes one manifest, by registering a read-only provider for the Signal K resource type `plotterExtensions`. A host reads every plugin's at once from `/signalk/v2/api/resources/plotterExtensions`. It works on released servers, for any plugin that is running.

The name says plotter because chart plotters came first. Nothing in the manifest needs a chart, so other hosts read the same resource, and a plugin registers once.

```json
{
  "signalk-watermaker": {
    "name": "Watermaker",
    "description": "Runs the watermaker and tracks what it makes.",
    "version": "1.4.0",
    "apiVersion": "1",
    "optional": ["widgets", "widgets.fields", "panels.iframe", "actions", "actions.notification"],
    "widgets": [
      {
        "id": "production",
        "title": "Watermaker",
        "type": "iframe",
        "url": "/signalk-watermaker/widget.html",
        "size": "2x1",
        "definition": {
          "widgets": 1,
          "id": "production",
          "name": "Watermaker",
          "description": "How much water is being made, and how salty it is.",
          "category": "Devices",
          "fields": [
            { "id": "rate", "show": "number", "path": "watermaker.main.productFlow", "main": true },
            { "id": "salinity", "show": "level", "path": "watermaker.main.salinity" }
          ]
        }
      }
    ],
    "panels": [
      { "id": "history", "title": "Water made", "type": "iframe", "url": "/signalk-watermaker/" }
    ],
    "actions": [
      {
        "id": "flush",
        "title": "Flush the membrane",
        "targets": [{ "kind": "notification", "path": "watermaker.main.*" }],
        "confirm": "Flush the membrane now?",
        "action": { "type": "call", "call": "/plugins/signalk-watermaker/flush", "method": "POST" }
      }
    ]
  }
}
```

| Section | Holds | From |
| --- | --- | --- |
| `name`, `description`, `version`, `apiVersion`, `requires`, `optional` | What it is, and what it needs from a host | Plotter Extensions |
| `widgets` | [Widgets](#widgets), as a definition, a frame or both | Plotter Extensions. `definition` and the type `fields` are proposed, and whether widgets go here is [undecided](#open-decisions) |
| `panels` | [Pages of its own](#frames) | Plotter Extensions |
| `actions` | Things to do about [a notification](#notifications), or something on a chart | Plotter Extensions. The target `notification` and the type `call` are proposed |
| `preferences` | [Choices](#preferences) for a person or a screen | Proposed |
| `buttons`, `background`, `overlays` | Chart plotter toolbars, code that runs unseen, and layers on a chart | Plotter Extensions. See [charts](#charts) |

Rules for a host:

- **It ignores what it doesn't know:** a section, a field, a capability in `optional`, or a kind of target. Those are Plotter Extensions' rules. **Proposed:** it also skips an entry whose `type` it doesn't know, and keeps the rest.
- **One bad manifest affects only its own plugin.** The host shows the others, and tells admins what is wrong with it on the plugin's page.
- **Being listed means being enabled.** Plotter Extensions rules out a second switch for each extension. The host offers what it finds, and people choose what to add.
- **What someone placed outlives the plugin.** When a manifest is gone, because the plugin is off or was removed, its widgets stay in place with a note naming the plugin, and work again when it is back.
- **It reads the manifests again** after a connection is lost and found, and when a plugin is enabled or disabled. **Proposed**

Anyone who may view the boat can read a manifest, so it holds no secrets.

### Capabilities

A host has a list of what it can do. A plugin sorts what it uses into `requires`, for what it can't work without at all, and `optional`. A host doesn't offer anything from a plugin that requires what it lacks.

| Capability | The host | From |
| --- | --- | --- |
| `widgets.fields` | Draws widget definitions | Proposed |
| `actions.notification` | Offers actions on notifications | Proposed |
| `preferences` | Shows and keeps preferences | Proposed |
| `widgets` | Shows widgets that are web pages in frames | Plotter Extensions |
| `panels.iframe` | Opens pages in frames | Plotter Extensions |
| `actions` | Offers actions on what it shows | Plotter Extensions |
| `display`, `units`, `signalk.stream`, `signalk.put`, `state.storage`, `ui` and others | Answers a frame's [calls](#what-a-host-tells-a-frame) | Plotter Extensions |

**A widget that has both a frame and a definition keeps `widgets` and `widgets.fields` in `optional`.** `requires` covers the whole manifest, so a plugin that requires `widgets` isn't offered by a host that draws only definitions.

## Widgets

A widget is a list of fields that the host lays out. [Widgets](../specs/widgets.md) has the format. Whether it goes into a `plotterExtensions` manifest is [open and undecided](#open-decisions). This is how it would, if that is the way chosen.

| The entry has | A host that draws definitions | A host that has only frames |
| --- | --- | --- |
| `"type": "iframe"`, `url` and `definition` | Draws the definition, and never loads the frame | Shows the frame |
| `"type": "fields"` and `definition` | Draws the definition | Leaves it out, by the [rule proposed above](#the-manifest). See [which hosts do](#open-decisions) |
| `"type": "iframe"` and `url` | Leaves it out, unless it has frames too | Shows the frame |

- **The first row is how a plugin moves over.** It adds one property, and hosts that don't know it carry on as they are, since they ignore fields they don't know.
- **The definition stands on its own.** It has its own `id`, the same as the entry's, and its own version in `widgets`, apart from `apiVersion`. It can be checked, copied and drawn without the manifest around it.
- **`size` is for the frame.** A definition has none, because the host works out its sizes.
- **A definition for a newer version of the format** is drawn as far as the host knows it. A host that has frames too can show the entry's frame instead.
- **It holds no code,** on any host. That is what lets a phone app and a phone's home screen draw it.

## Notifications

*Raising one is Signal K's. Actions are proposed.*

A plugin raises a notification in Signal K and is done. It has no list, banner, badge or sound of its own, because every host has them, and an answer given on one reaches the rest. [Notifications](../specs/notifications.md) says how loud each priority is and how it grows.

A plugin can offer something to do about a notification, as an [action](https://github.com/SignalK/freeboard-sk/blob/7105f5e5a3f28e7ee08af8cc407a9e47ccb2073a/docs/api/plotter-extensions-api.md#actions) in its manifest. Its target is a kind of its own:

```json
{ "kind": "notification", "path": "navigation.anchor.*", "states": ["alarm", "emergency"] }
```

`path` is the path the notification is about, with `*` for one part of it and without `notifications.` in front. `states` is left out for all of them. A host that doesn't know this kind of target leaves the action out, by Plotter Extensions' own rules.

| `action` | Does | From |
| --- | --- | --- |
| `{ "type": "call", "call": …, "method": …, "body": … }` | Calls the server as the person signed in. Needs no code in the host, so a phone's notification can offer it | Proposed |
| `{ "type": "openPanel", "panel": … }` | Opens one of the plugin's pages | Plotter Extensions |

- **Silence and acknowledge are the host's,** always come first, and can't be replaced.
- **A call has the keys of a [widget button's](../specs/widgets.md#what-a-button-does),** with the `type` that every action in a manifest has. `method` is `POST`, `PUT` or `DELETE`. `confirm` sits beside the action, as it does on a widget's control, and a host can ask first without one.
- **A call goes only to the boat's own server:** to one of Signal K's APIs under `/signalk/`, or to the plugin's own `/plugins/<id>/`. The server opens the second only to admins until the plugin says who else may use it, with [`router.access('readwrite')`](https://github.com/SignalK/signalk-server/blob/master/docs/develop/plugins/README.md). A plugin's own address belongs there, so that the server checks who is calling.

## Settings

*The form is Signal K's. The additions are proposed.*

A plugin's settings are for the boat, and only admins see them. They stay in the plugin's `schema` and `uiSchema`, where every plugin has them today, and not in the manifest, which everyone aboard can read.

44 packages replace the generated form with a screen of their own. A [survey of all of them](../research/plugins-and-settings/plugin-settings-screens.md) found that 37 wouldn't need to if a form could say more. Three additions would be used the most, and go in `uiSchema`:

```json
{
  "x-status": { "get": "/plugins/signalk-watermaker/status" },
  "x-actions": [
    { "id": "test", "title": "Test the connection", "action": { "type": "call", "call": "/plugins/signalk-watermaker/test", "method": "POST" } }
  ],
  "port": { "x-choices": { "get": "/plugins/signalk-watermaker/ports" } }
}
```

| Addition | The host | The plugin answers |
| --- | --- | --- |
| **Status** | Shows it above the form, and asks again while the page is open | `{ "state": "ok", "message": "Connected", "values": [{ "title": "Firmware", "value": "2.1" }] }`. `state` is `ok`, `warning` or `error` |
| **Actions** | Draws a button, asks first when there is a `confirm`, shows that it is working, and says how it went | A success or an error, with a `message` |
| **Choices** | Offers them, and keeps a saved one that is no longer offered | `[{ "const": "/dev/ttyUSB0", "title": "USB 1" }]` |

- **An action is the same `call`** as on a notification, with the same rules for its address.
- **An action uses what is saved.** Testing what is typed and not yet saved is [open](#open-decisions).
- **The rest from the survey** follow once these have proved themselves: picking a path or source, lists of found items, a program in a container, tables, and files. The 37 need some of these too.
- **A tool is not a setting.** A migration console or a container manager deserves a page of its own.

A host that is only for the crew needn't show settings at all.

## Preferences

*Proposed, and not scheduled: no plugin is known to be waiting for it.*

A preference is a choice each person or each screen makes, such as which view to show first. [Issue 236](https://github.com/openwatersio/signalk-ui/issues/236) has the format: a `schema` and `uiSchema` like a plugin's settings, where each property has a `scope` of `device` or `user`.

The manifest's `preferences` section can hold that document. It fits what the issue asks for: everyone aboard can read it, it comes from the running plugin so its choices can follow what is on the boat, and a host learns of it with everything else.

A preference is never for something the host already decides. Colors, units and sound are the person's choices for the whole host, and a plugin doesn't ask about them again.

## Frames

*Plotter Extensions, but for what is marked.*

A plugin that has to draw for itself brings a web page, and the host shows it in a frame. That suits a chart, a race start line or a migration console. It doesn't suit a number, a gauge or a form.

A frame works only where there is a browser. It can't go on a phone's home screen, each one is a whole page for the device to run, and the plugin has to do its own layout, text sizes and accessibility.

- **A host needn't show frames** to be a UI host. One that does chooses which kinds: whole pages (`panels.iframe`), or widgets too (`widgets`).
- **The host keeps its own frame around it:** Back, the name, and what to do when the page doesn't load.
- **An alarm shows over it, always.** A page that went full screen leaves it.
- **A frame is not a security boundary.** The page comes from the boat's server and is signed in as the same person.

### What a host tells a frame

A frame and its host talk by the Plotter Extensions [message bus](https://github.com/SignalK/freeboard-sk/blob/7105f5e5a3f28e7ee08af8cc407a9e47ccb2073a/docs/api/plotter-extensions-api.md#communication): the page says it is ready, and the host answers with its name, its capabilities and what the frame is for. The page then asks for what it needs.

| The page wants to know | It uses | From |
| --- | --- | --- |
| Light or dark, now and when it changes | `display.get`, `display.changed` | Plotter Extensions |
| The person's units | `units.get` | Plotter Extensions |
| Live values, over the host's one connection | `signalk.subscribe` | Plotter Extensions |
| To write a value | `signalk.put` | Plotter Extensions |
| To keep something, for the person or this screen | `state.get`, `state.set` | Plotter Extensions |
| To open or close one of its pages | `ui.openPanel`, `ui.closePanel` | Plotter Extensions |

That leaves a page to work out for itself several things the host already knows. These are the gaps, each a proposal still without a shape:

| Gap | Why it matters |
| --- | --- |
| **Which colors to use** | `display` says light or dark and gives no colors, so a page still brings its own, and red night colors come out as plain dark. The host could send its color roles, the ones a [drawing](../specs/widgets.md#rules-for-a-drawing) uses |
| **That the host has notifications in hand** | A page with an alarm sound of its own would sound twice. The [notifications design](../specs/notifications.md#showing-notifications) has a library that would tell it |
| **Whether the person may write** | A page can turn its controls off before a write is refused |
| **Whether the boat can be reached** | A page can show its values as old |
| **That something isn't saved,** from the page to the host | Leaving can then ask first, as it does for the host's own forms |
| **Units beyond five kinds** | `units.get` has speed, distance, depth, length and temperature. Signal K's own preferences have more |

`nightMode` also lets a page change the host's night colors. That is the person's choice, so a host can leave the capability out and give the look through `display` alone.

### Webapps

*Proposed.*

A plugin's webapp has the same needs when a host opens it in a frame. It can use the same bus: the host answers it as it would a panel, with `app` as the kind in its context. With no answer, the webapp is on its own in a tab and does what it does without a host.

## Charts

Routes, chart layers, overlays, picking a place on the map, and buttons on a plotter's toolbar are for hosts that show a chart. The [Plotter Extensions API](https://github.com/SignalK/freeboard-sk/blob/7105f5e5a3f28e7ee08af8cc407a9e47ccb2073a/docs/api/plotter-extensions-api.md) defines them, and this page adds nothing. A host without a chart doesn't list those capabilities, and a plugin that requires one isn't offered there.

One of them follows the same idea as this page: a [data overlay](https://github.com/SignalK/freeboard-sk/blob/7105f5e5a3f28e7ee08af8cc407a9e47ccb2073a/docs/api/plotter-extensions-api.md#data-overlays) is a style the plugin declares and the chart draws.

## Being a host

The least a host does is read the manifests and draw or offer one kind of thing from them. Each part below stands alone.

| Part | A host that has it |
| --- | --- |
| **Widgets** | Draws definitions, and passes [the shared cases](../specs/widgets.md#on-the-web-ios-and-android) |
| **Notifications** | Shows and answers Signal K's notifications, by [the same ladder](../specs/notifications.md), and offers actions |
| **Settings** | Makes the form from a plugin's schema, with the additions |
| **Preferences** | Shows them and keeps the choices |
| **Frames** | Shows a plugin's pages, and answers the bus |
| **Chart** | Whatever Plotter Extensions says |

Every host, whatever it has:

- does the jobs in [Who does what](#the-host) for each thing it shows
- works for someone who isn't signed in, where the boat allows viewing
- writes to the boat only when someone touches a control, and as the person signed in
- lets people remove anything a plugin added to their screen

## Where this UI stands

| Part | State |
| --- | --- |
| **Manifests** | Not read |
| **Widgets** | The format is built for our own eleven. A plugin can't add one |
| **Notifications** | The list, banner, sound and answers are built. Actions are not |
| **Settings** | Forms from a plugin's schema are built. The additions are not. A plugin's own settings screen is still loaded where it ships one |
| **Preferences** | Not built |
| **Frames** | A webapp opens in a frame, with Back and its name above it, or in place on a dashboard. It is told nothing |
| **Chart** | Not planned. A chart plotter is an app this UI opens |

**This UI would list** `actions.notification` first, and `widgets.fields` too if widgets are declared in `plotterExtensions`. `panels.iframe` and `display` can follow, so that a plugin's page takes the right colors. It wouldn't list `widgets`, because [a plugin's widget here is never a frame](../specs/widgets.md#what-is-decided).

An order that proves each step before the next. The first two wait for the decision on where widgets are declared, and are written as if it is `plotterExtensions`:

1. **Read the manifests and draw a plugin's widget,** with only paths and the fields that are built. That tests the manifest and nothing else.
2. **Move `signalk-tides` over.** It has a frame widget today. Its curve needs a `graph` fed by [content](../specs/widgets.md#content-from-a-plugin), and a graph is drawn only from paths today.
3. **Status, actions and choices** in settings, with one plugin that has a screen of its own today.
4. **Colors for pages in frames.**
5. **Actions on notifications.**

## Not designed

Each of these is the host's job, with plugins doing it for themselves today. The [philosophy](../philosophy.md#what-a-plugin-shouldnt-have-to-build) has the evidence.

- **A program in a container:** its status, its version and its updates, on the plugin's page. 10 packages build this.
- **Asking for access:** a token or a permission the plugin needs, approved where every other request is. 4 packages build this.
- **Translation:** of settings first, then of anything else a plugin has words for. 4 packages build this.

## Open decisions

| Decision | Proposal |
| --- | --- |
| Whether widgets are declared in `plotterExtensions` | **Open and undecided.** The [other ways](../specs/widgets.md#from-a-plugin) are a file in `package.json`, or a resource type of its own. Against this one: it was made for web pages in frames on a chart plotter, and the widget spec doubts that it suits widgets a host draws. For it: a `definition` needs neither a frame nor a chart, plugins already use the resource, its author [has offered to add the format](https://github.com/openwatersio/signalk-ui/issues/91), and one more place to declare things would split a small group of authors |
| Whether the resource type gets a name without "plotter" | Not now. Every plugin and host would have to move. The document can have a neutral name while the address stays |
| Where this is written down once hosts agree | With Signal K's own documentation, with the chart's part as a document of its own. Until then this page is a proposal, and the Plotter Extensions API is the contract |
| What a plugin's widget is called in a saved dashboard | The widget format has `ext:<package>/<id>`. A manifest is listed under the plugin's ID, which can differ from its package's name, so one of the two has to change |
| Whether anything can be offered before the plugin runs | No. A manifest exists only while the plugin runs, so the store can't show its widgets. A copy in `package.json` could come later |
| Which addresses a widget's button and content may use | The same as a notification's action. The widget spec allows only `/signalk/`, which leaves out the plugin's own `/plugins/<id>/` |
| How an action in settings tests what isn't saved yet | Not settled. Sending the form's values with the call is one way |
| How a long job reports progress | Not settled |
| How a host hears that a manifest changed | Not settled. Reading them again is enough to begin with |
| Whether existing hosts skip a widget of a type they don't know | Freeboard-SK's list of widgets to add does, read in its source on 2026-12-30. Winga is not checked. The rule isn't in the API's text, and should be |

## Not checked

- Nothing here has been run. What Plotter Extensions does is from its specification and Freeboard-SK's source, on 2026-12-30.
- Whether the standard admin UI ignores the additions to `uiSchema`, as it has to for a plugin to use them safely.
- Whether the bus's client library accepts a context of a kind it doesn't know, such as `app`.
