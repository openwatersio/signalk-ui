# Widgets on the phones' Home

Someone arranges depth, batteries and the engine on Home in the web UI. On their phone, that Home should show the same things.

The proposed screens are drawings with made-up data. Each question has a recommended answer.

## Today

The phones show only the apps. A Home that nobody has arranged starts with up to four numbers on the web, and those are missing too.

| iPhone | Android | The same Home on the web |
| --- | --- | --- |
| <img src="widgets/iphone-today.png" alt="Home on an iPhone with only Freeboard-SK and KIP" width="200"> | <img src="widgets/android-today.png" alt="Home on Android with only Freeboard-SK and KIP" width="200"> | <img src="widgets/web-phone.png" alt="The same Home in the web UI on a phone, with an engine, a battery, tanks, solar and four numbers above the apps" width="200"> |

On a tablet, the web shows it like this:

<img src="widgets/web-tablet.png" alt="The same Home in the web UI on a tablet, with seven columns" width="620">

## Proposed

| iPhone | Android |
| --- | --- |
| <img src="widgets/iphone-home.png" alt="Home on an iPhone with the same widgets as the web, and dots for four pages" width="260"> | <img src="widgets/android-home.png" alt="Home on Android with the same widgets as the web, and tabs for four pages" width="260"> |

- **Live:** the numbers follow the boat, in the units chosen for it.
- **Tapping a widget** opens its main value in Data, as on the web.
- **Changing Home** still happens on the web, and the phone follows.

### Each size

The battery, the engine and the solar charger, at every size the web offers them in.

| iPhone | Android |
| --- | --- |
| <img src="widgets/iphone-sizes.png" alt="A battery, an engine and a solar charger on an iPhone, each at its sizes" width="260"> | <img src="widgets/android-sizes.png" alt="A battery, an engine and a solar charger on Android, each at its sizes" width="260"> |

1. **Do widgets on the phones use Barlow, as in [the web's change](https://github.com/openwatersio/signalk-ui/pull/103)?** Yes, and the rest of each app keeps the phone's own typeface.

### Fitting a page to a phone

Four columns on every phone. Widgets keep their size and go in the order they have on the web, and a later one moves up into a gap it fits. An app takes one cell.

The web has four columns only on phones at least 408 points wide. Narrower ones, most iPhones among them, get three, so the same Home is laid out differently on them.

2. **Four columns on every phone, on the web too?** Yes. It is what [the design for Home](../../specs/home.md#on-other-screens) says.

### Pages

| iPhone | Android |
| --- | --- |
| <img src="widgets/iphone-electrical.png" alt="The Electrical page on an iPhone, the third of four dots" width="260"> | <img src="widgets/android-electrical.png" alt="The Electrical page on Android, under its own tab" width="260"> |

3. **How do people move between pages?** By swiping on both. The iPhone has dots, like its own home screen, and Android has tabs with the pages' names.

### An alarm

The water is low here, in the Night colors.

| iPhone | Android |
| --- | --- |
| <img src="widgets/iphone-night.png" alt="Home on an iPhone in the Night colors, with a warning mark on Water" width="260"> | <img src="widgets/android-night.png" alt="Home on Android in the Night colors, with a warning mark on Water" width="260"> |

4. **Does a widget in an alarm zone get a mark as well as the color?** Yes, on the web too. On an iPhone the Night colors leave only red, so color alone can't say it.

## Staying the same as the web

The apps read the web's own definitions and pass the same tests, as they do for units and alarms. Each app keeps its copy at the web commit it matches, and CI checks it.

| What the apps need | On main |
| --- | --- |
| The rules for what each size shows | Written, in [fields.ts](../../../src/widgets/fields.ts), and tested only for the web |
| The definitions as a file that isn't code | Missing. They are in [catalog.ts](../../../src/widgets/catalog.ts) |
| A JSON Schema for them | Missing |
| Shared tests: a definition, some data, and which fields each size shows | Missing |
| Shared tests for a page: its items, and where each one goes in four columns | Missing |
| Short names such as SOG, and the usual range of a value | Written, in [abbreviations.ts](../../../src/data/abbreviations.ts) and [metadata.json](../../../src/data/metadata.json). The apps don't copy them yet |
| What the ready-made pages look for | Written, in [presets.ts](../../../src/home/presets.ts), as code |

Three of the nine kinds of widget are made from fields: battery, engine and solar charger. The other six have layouts made by hand:

| Kind | From fields |
| --- | --- |
| Number, level and gauge | Easy. Each is one field |
| Charger and alternator | Easy. Each is two or three numbers |
| Tank | Harder. A level that stands up, with its volume beside it. The drawings here show it as the web does |

5. **What does a phone show for a widget it can't draw yet?** Its name and main number, so nothing on Home goes missing.

## Stages

Each is a pull request that works on its own.

| | What it adds | Needs from the web first | Size |
| --- | --- | --- | --- |
| **1** | Numbers among the apps, in four columns, with alarms. This completes a Home nobody has arranged | Short names, and the tests for a page | Medium |
| **2** | Battery, engine and solar charger, and a level or gauge of any value | The definitions, their schema and their tests | Large |
| **3** | Pages, with the ready-made ones | What the ready-made pages look for, as data | Medium |
| **4** | Tank, charger and alternator | Each of them made from fields | Small |

The web's part of stages 1 and 2 is small, and can start now.

## What it leaves out

- Adding, moving and removing widgets on the phone.
- Widgets on the phone's own home screen and lock screen.
- The photo behind Home, and the line under the boat's name.
- A layout for tablets, which waits for [Home's larger grid](../../specs/home.md#the-grid).
- Larger text sizes, which aren't drawn here.
