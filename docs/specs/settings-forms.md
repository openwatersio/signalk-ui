# Settings pages as files

**Status: built on the web for seven pages, and in the apps for three.** Boat, GPS antennas, Network, Data timeouts, Data logs, Server features and Security read their form from a file. The iOS and Android apps draw Boat, GPS antennas and Data timeouts from the files, and open the rest in the web UI.

A page of settings is a file in [src/settings/forms](../../src/settings/forms). It holds the page's form as a [JSON Schema](https://json-schema.org), and how the form's values map to what Signal K keeps. The files are written for the web UI and both apps to read, so that a setting has one title, one help text and one set of limits everywhere. [The cases](../../test/contract/settings-forms.json) say what a file means for a given answer from the server. The web's tests run them, and so do each app's, on the copy in `contract/settings` from the web commit the app is pinned to.

[src/settings/binding.ts](../../src/settings/binding.ts) is the web's reading of a file. The reasons for the format are in [the research](../research/plugins-and-settings/settings-and-plugin-config.md#the-server-describing-its-own-settings).

## The page

| Field | What it is |
| --- | --- |
| `address` | The page's address in the web UI |
| `title` | The page's title |
| `lead` | What the page says above the form |
| `load` | Where the server's answer comes from |
| `save` | Where the form's values go, and with which `method` |
| `restart` | The name a restart is asked for under, when every save waits for one |
| `confirm` | The question to ask before saving with a setting turned off that has `x-loss` |
| `errors` | Words for a pattern that isn't met, by the setting's place in the form, and for a required setting that is empty, by its name |
| `convert` | Names code that maps the values, for a form that pointers can't describe |
| `schema` | The form |

## The form

The schema is an object. Its properties are the settings, in the order they show. A property that is an object with a `title` is a group. `title`, `description`, `default`, `minimum`, `maximum`, `pattern`, `oneOf` with a `const` and `title` for each choice, and `dependencies` for a setting that shows after a choice, where each branch names the choice with `const`, all mean what they mean in a plugin's schema.

A setting has these keywords of its own:

| Keyword | What it does |
| --- | --- |
| `x-at` | Where its value is in the server's answer, as a [JSON Pointer](https://datatracker.ietf.org/doc/html/rfc6901), such as `/options/ssl` |
| `x-when` | Whether it shows, by the server's answer. `"present"` asks for a value at `x-at`. `{ "at": "/runFromSystemd", "not": true }` compares a value, with `is` or `not`. `{ "at": "/options/trustProxy", "type": ["boolean", "absent"] }` asks what kind of value is there |
| `x-empty` | What is sent when it is empty. Without it, an empty setting isn't sent |
| `x-restart` | The name a restart is asked for under, when only a change to this setting waits for one |
| `x-loss` | What is lost when it is turned off, which the page's `confirm` asks about first |
| `x-other` | The title of saved text that isn't one of the choices, which then stays a choice. `{value}` stands for it |
| `x-choices` | Names the list its choices come from, which code provides |

A group can have `x-others`, a pointer. Each value kept there that no setting is for shows as a switch in the group, under the server's name for it.

## Reading and saving

A number shows as a number even when the server keeps it as text. Text that is empty shows as nothing, except for a setting with a `default`, where it shows as it is so that the default doesn't take its place.

A setting with no value starts as its `default`, and as nothing when it has none. A list starts empty, and a setting whose schema allows one value with `const` starts as that value. A menu is no exception: its first choice is no default, so it shows "Not set" until someone chooses, and nothing is sent for it. A required menu has to be chosen before the form saves. This is the rule for these files. A plugin's settings fill in as the stock admin UI fills them, where a menu written as `oneOf` starts at its first choice.

What is sent starts as the page's `save.with`. Each part of the server's answer named in `save.keep` goes into it, where an empty pointer is the whole answer, and each part named in `save.drop` comes out. Then each setting's value goes in at its `x-at`:

- A setting with a value is sent.
- A setting that is empty and was empty isn't touched, so what the server had stays as it was.
- A setting that someone emptied is left out, or sent as its `x-empty`.

`save.dropEmpty` then leaves out everything empty at the top, except the parts it names. A setting that doesn't show isn't sent, and neither is one under `dependencies` while its choice isn't made.

The page's `restart` is asked for after every save. A setting's `x-restart` is asked for only when its value differs from the server's answer.

## The form for a connection

"Add connection" and a connection's settings are one form for every type. Its type brings up a way of connecting, and that brings up the settings it needs, so it isn't a page file with a pointer for each setting. What it is made of is in [connection-kinds.json](../../src/settings/connection-kinds.json):

| Field | What it is |
| --- | --- |
| `types` | Each type, in the order the menu has them, with its `title` and its ways of connecting in `kinds`. `hidden` is what a new connection of the type is saved with that isn't on the form, and `older` names settings the server still reads in place of those |
| `types.*.kinds` | Each way of connecting, with its `title` and the `fields` it shows, in order. `defaults` are its own, `optional` names what it works without when that was never set, and `hidden` is saved as the type's is. One with `needsCanboat` is only offered when Signal K has canboat's programs, or to the connection that uses it |
| `playback` | The type that plays a file, which has `fields` in place of ways of connecting |
| `common` | The settings every connection has: its name, whether it is enabled, whether it keeps a data log, and the two menus |
| `fields` | What each setting asks for, as a JSON Schema |
| `required`, `requiredWithoutDefault` | The settings that can't be empty, and the ones that can only where they have a default |
| `canboatFile` | The format of a file that is offered as `needsCanboat` is |
| `manualSelf` | The title for a boat set by hand in the standard admin UI, which is only a choice for a connection that has it |
| `errors` | Words for a pattern that isn't met and for a required setting that is empty, as in a page's file |

[connections.ts](../../src/settings/connections.ts) makes the form from the file, maps its values to what Signal K keeps, and says why each value that isn't obvious is there. In every menu, a value the connection has that isn't one of the choices stays a choice, so opening and saving changes nothing. A type the form doesn't have shows only what every connection has, and the rest is sent back as it was. That is `Execute`, which runs a command: Signal K takes it from the settings file, and refuses a change to it unless it was started with `ALLOW_EXECUTE_CONNECTIONS`. A connection that Signal K says can't be edited, because someone built it from parts in the settings file, has no form. Its page says "This connection is set up by hand". A name made elsewhere that breaks the pattern can stay, but any other name for that connection has to fit.

Three regular expression engines read the patterns: JavaScript's on the web, ICU's on iOS and on an Android device, and the JVM's in Android's unit tests, so passing those tests doesn't prove a pattern on a device. They have to be written in what all three take. A NUL is `\u0000`, because only JavaScript takes `\0`. A pattern means what JavaScript makes of it with the `u` flag. There `$` is only the end of the text, and `\s` is what Unicode calls white space, with U+FEFF and without U+0085. ICU's `\s` has U+0085 and not U+FEFF, the JVM's is only the ASCII spaces, and both take `$` before a line break at the end too. The `errors` cases below have names and passwords that tell them apart, which hold the apps to JavaScript's reading.

Choosing another type or way of connecting changes the values:

- A type that has the same way of connecting keeps it. Another starts at its first.
- A setting that no longer shows is emptied.
- A setting that didn't show before gets its default, unless it has a value.
- A setting that shows in both keeps its value. One that still equals the old default gets the new one, or is left without a value where there is none. One that someone emptied stays empty.

A setting that is empty when the form is saved is sent as the default its way of connecting has. [The cases](../../test/contract/connection-settings.json) hold all of this. An app has the file and its cases in `contract/connections`, as `kinds.json` and `cases.json`, once it is pinned to a web commit that has them. `npm run tokens` then writes the file into the app's code as `connectionKinds`, and removes that again when the app is pinned to a commit without the file.

Both apps draw a connection's settings from that table with `ConnectionForm`, and run all of the cases. "Add connection" is the same form with nothing filled in, with the devices Signal K finds above it. Requesting access from another Signal K server opens the web UI there. In the apps, "Enabled" is on the connection's own page and not in its settings, and is in the form only when adding. A save reads the connection again first, and sends what it has by then for everything nobody touched in the form.

## In the apps

Each app has two parts, which mirror [binding.ts](../../src/settings/binding.ts) and the web's form:

- `SettingsFile` reads a file: the form for a server's answer, the values it starts with, what a save sends, the restart it waits for and the question to ask first. The cases check it.
- `SchemaForm` is a form made from any schema: what to draw for the values someone has entered, what its defaults fill in, and what is wrong, in the web's words. It knows nothing about pages of settings, so it can draw other schemas too.

The page around them loads, saves, asks before leaving with changes, and puts what is wrong under its setting. It is [SettingsFormPage.swift](../../ios/SignalK/SettingsFormPage.swift) on iOS, with the rows in [SchemaFormView.swift](../../ios/SignalK/SchemaFormView.swift). On Android it is [SettingsFormPage.kt](../../android/app/src/main/kotlin/io/openwaters/signalk/pages/SettingsFormPage.kt), with the form's screen in [SchemaFormPage.kt](../../android/app/src/main/kotlin/io/openwaters/signalk/pages/SchemaFormPage.kt), which plugin settings share, and the rows in [SchemaFormRows.kt](../../android/app/src/main/kotlin/io/openwaters/signalk/SchemaFormRows.kt).

The apps draw text, numbers, switches and one choice from several, in groups. They also draw a list, by one rule for a page of settings and for a plugin's settings: its schema has nothing but `type`, `title`, `description`, `items` and `default`, and each thing in it is one setting that the form draws, other than a switch, or a group of them. A group in a list has no list inside it and no `additionalProperties`. Android draws every such list. The iPhone draws those whose things are groups, and not a list of single values, or a `description` of the list or of the things in it. A plugin with any other list opens in the web UI. So does a page of settings: each app has its own list of the pages it draws, kept by hand, and a file with such a list stays off it.

On both, the list is under a heading of its own, with a row for each thing and one that adds another. A group opens a page of its own, which has what removes it. Android's pages of settings and its plugin settings share one editor, where a single value is changed in its row and a handle moves a row. The iPhone draws no plugin settings, and has no way to move a row. A thing in a list is called by its name or its first text, and never by a secret. A choice from `x-choices` counts as text, since it says which thing of the boat's it is, and a choice written in the schema doesn't. Without a name it is numbered. The web differs: it also takes a choice written in the schema, in these pages and in a plugin's settings.

A choice offers "Not set" only when it is optional and has no `default`. A file with `convert` needs that code in each app too: `Antennas` maps the values in both, and the page asks the server for the list that `x-choices` names. A choice nobody made stays empty, and isn't sent. A new thing in a list starts with its defaults. The MMSI on Boat can be read and not changed, because a new one makes the boat another one to the app.

## What stays in code

- **GPS antennas** maps a side and a distance to a signed number and names new antennas, so its file has `convert`, and its case holds what that code gives. Its save counts only once the server's reply says `"result": "ok"`, which the apps check, and the same reply says whether it waits for a restart. Its sources come from `GET /skServer/positionSources`, through `x-choices`: every receiver heard in the last minute, also one that Signal K doesn't use because another comes first. One that is set up and quiet is added to them. A position that Signal K corrected, whose source ends in `.ccrp`, is left out.
- **The way back** that Server features names before plugins or web apps are disabled.
- **What an app leaves alone.** The MMSI on Boat can be read in the apps and not changed, by a rule in each app's `SettingsFile`.
- **The words for a limit**, such as "Must be <= 65535", which come from the web's validator.
