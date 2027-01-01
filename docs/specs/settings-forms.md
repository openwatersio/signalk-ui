# Settings pages as files

**Status: built on the web for seven pages, and in the apps for four.** Boat, GPS antennas, Network, Data timeouts, Data logs, Server features and Security read their form from a file. The iOS and Android apps draw Boat, Data timeouts, Network and Server features from the files, and open the rest in the web UI.

A page of settings is a file in [src/settings/forms](../../src/settings/forms). It holds the page's form as a [JSON Schema](https://json-schema.org), and how the form's values map to what Signal K keeps. The files are written for the web UI and both apps to read, so that a setting has one title, one help text and one set of limits everywhere. [The cases](../../test/contract/settings-forms.json) say what a file means for a given answer from the server. The web's tests run them, and so do each app's, except the ones for a file with `convert`, on the copy in `contract/settings` from the web commit the app is pinned to.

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
| `confirm` | The question to ask before saving with a setting turned off that has `x-loss`. Under it goes what each one loses, after its title when there are several |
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

## In the apps

Each app has two parts, which mirror [binding.ts](../../src/settings/binding.ts) and the web's form:

- `SettingsFile` reads a file: the form for a server's answer, the values it starts with, what a save sends, the restart it waits for and the question to ask first. The cases check it.
- `SchemaForm` is a form made from any schema: what to draw for the values someone has entered, what its defaults fill in, and what is wrong, in the web's words. It knows nothing about pages of settings, so it can draw other schemas too.

The page around them loads, saves, asks before leaving with changes, and puts what is wrong under its setting. It is [SettingsFormPage.swift](../../ios/SignalK/SettingsFormPage.swift) on iOS, with the rows in [SchemaFormView.swift](../../ios/SignalK/SchemaFormView.swift). On Android it is [SettingsFormPage.kt](../../android/app/src/main/kotlin/io/openwaters/signalk/pages/SettingsFormPage.kt), with the rows in [SchemaFormRows.kt](../../android/app/src/main/kotlin/io/openwaters/signalk/SchemaFormRows.kt).

The apps draw text, numbers, switches and one choice from several, in groups. They don't draw lists yet. A choice nobody made stays empty, and isn't sent. Server features leaves out Live data over WebSocket, which the apps reach a boat over: `SettingsFile` takes it out of the server's answer, so it is neither shown nor sent. The MMSI on Boat can be read and not changed, because a new one makes the boat another one to the app.

## What stays in code

- **GPS antennas** maps a side and a distance to a signed number and names new antennas, so its file has `convert`, and its case holds what that code gives. Whether its save waits for a restart is in the server's reply. Its sources come from live data, through `x-choices`.
- **The way back** that Server features names before plugins or web apps are disabled.
- **What an app leaves alone.** The MMSI on Boat can be read in the apps and not changed, and Server features leaves out Live data over WebSocket, by rules in each app's `SettingsFile`.
- **The words for a limit**, such as "Must be <= 65535", which come from the web's validator.
