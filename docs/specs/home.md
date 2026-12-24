# Home

**Status: partly built.** Apps, pages, the header, the background and widgets that show values are built. Widgets that control something or show a trend are not, and neither are the Overview and Weather pages.

Home is the landing page for everyday users. Eventually it's the interface to a boat and its data: from it you open apps and see how the boat's systems are doing.

It works like the home screen on a phone or tablet, with apps and widgets on pages you swipe between. The [Victron Cerbo GX](../research/05-marine-displays.md) shows the kind of screens it should be able to display.

The grid of apps is where Home starts. Widgets are where it's going, so that what plugins know shows on Home itself. The reasons are in the [philosophy](../philosophy.md).

Where Home sits among the other sections is in [structure.md](../structure.md), and how it looks is in [look.md](../look.md).

## Milestones

| Milestone | Delivers |
| --- | --- |
| **1. Apps** | An icon for every installed app, in place of the stock Webapps page |
| **2. Arrange and launch** | Editing and moving the apps, and a launcher that searches and browses every installed app |
| **3. Widgets** | Tiles that show and control the boat's data, beside the apps |
| **4. Pages** | Several pages to swipe between, and ready-made pages that find the boat's devices |
| **Later** | A layout for each device, widgets from add-ons, and choosing what opens first |

## What the server gives us

- **The app list.** `/skServer/webapps` returns every enabled app with its name, icon and address. Anyone who can read the boat's data can read it, and it needs no internet.
- **Apps can be shown in a frame.** The server sends nothing that stops it, and a frame on the same address shares the sign-in.
- **Somewhere to keep a layout.** The server's application data has a copy for each user and a copy for the whole boat. Users who can write can save their own, and only admins can save the boat's. It doesn't exist when security is off, and people who can only read, or who aren't signed in, can't save.
- **Nothing about when an app was last used.** We keep track of that ourselves.

## Milestone 1: Apps

### Everyone can get in

Home is at `/`, and an address that doesn't exist leads there. Add-ons and Settings are for admins, and aren't in the menu for anyone else. On a boat that allows public viewing, Home shows without signing in.

### The grid

Each app is an icon and a name, in alphabetical order. A tile is at least 56 px, and the grid is designed for a phone first, then tablet, laptop and helm display. It works in light, dark and night.

Names and icons come from what the app says about itself, by the same rules Add-ons uses for that. Add-ons can also draw on the store's listing, which only admins can read, so the two can differ for an app that names itself only there. An app without an icon gets the icon of its category. This UI and the stock admin UI aren't listed.

The list comes from the server's app list alone, so it loads for people who aren't admins and when there is no internet.

### Opening an app

An app opens inside this UI, beside the main menu. The way back is probably the menu itself: it collapses to its icons when an app opens, and touching Home again returns to the app list. The app gets the rest of the screen, with no bar of ours above it.

Apps made to live inside the stock admin UI open the same way, showing their page there.

An app can't take over the whole tab on its own by accident, because that would leave no way back. This isn't a security boundary: an app is served from the same address as this UI and signed in as the same person, so it's trusted as much as this UI is, as it is in the stock admin UI. A link you touch inside the app still can. App Dock refuses to be shown inside another page, and offers a link that opens it on its own.

An app's own full-screen button hides everything of ours, so an app leaves full screen when an alarm or emergency arrives. This is [not built yet](notifications.md#toasts).

Open questions:

- What to do with apps made for the stock admin UI. Its own menu and header show inside the frame, beside ours.
- What the menu does on a phone, where it's already a bar of icons along the bottom and takes height from the app.
- Where "Open in new tab" goes, with no page bar to hold a menu.
- Whether an app keeps running after you go back, so returning to it is instant. Every open app is a whole page, which adds up on a slow device.
- Whether the app's own address shows in the address bar, so a page inside an app can be bookmarked.

### When there's nothing to show

| Case | What you see |
| --- | --- |
| No apps installed | A short explanation. Admins also get a link to Add-ons |
| The list won't load | What went wrong, and a way to try again |

### What gets stored

Nothing yet. The grid is built from a list of pages, each a list of items. An item is an app, `{ type: 'app', id }`, or a [widget](#milestone-3-widgets). Milestone 2 saves that list.

### Tests

- The app list: names, icons, what's hidden, and the order.
- Home at phone, tablet and laptop sizes, with the other pages.
- Opening an app and coming back.
- Signed in as someone who isn't an admin, and signed out on a boat with public viewing.

## Milestone 2: Arrange and launch

### Editing

Holding an app picks it up and starts editing in the same press, so it can be dragged straight to its new place. "Edit" in the page's menu starts editing too. The apps wiggle, unless the device asks for less motion, and the page bar shows only Add, a button that removes the page when there is more than one, and Done, and Cancel once something has changed. While editing, an app follows a finger as soon as it moves, and the page scrolls from the space around the apps or when an app is dragged to the edge. A button on the corner of each icon removes it. Everything a drag does can also be done without one (move earlier, move later, remove), because drags fail on a wet screen.

Nothing is saved until Done, and Cancel leaves Home as it was. Leaving the page with changes asks first. Editing waits until the saved layout has loaded. For an admin, Done asks whether to save for them or for everyone.

Once it has been edited, Home shows the apps someone chose. Removing an app takes it off Home and leaves it installed.

### Launcher

A search button on Home, and a keyboard shortcut, open the launcher. It lists every installed app, by name or by when it was last used, and typing narrows the list. Each app can be opened or added to Home.

The launcher is also where everything is added from. For someone who can change Home it lists the kinds of widget beside the apps, with a choice between the two at the top, and one search for both. Add, while editing, opens it.

### Saving

| Who | Where the layout is kept |
| --- | --- |
| A user who can write | Their own layout, on the server, so it follows them between devices |
| An admin | Their own, or with "Save for everyone" the boat's layout, which everyone starts from |
| Someone who can only read, or isn't signed in | In the browser |
| Anyone, with security off | In the browser |

When an app was last used is kept with the layout.

When someone's own layout can't be read from the server, Home says so and offers to try again, because showing every app would look like their arrangement was gone. When only the boat's layout can't be read, every app shows, and someone following the boat's layout can't change Home until it loads. The same holds after a later read of either layout fails: the last one read keeps showing, and can't be changed until a read works again.

A layout kept in the browser belongs to that browser, not to a person: everyone who uses it without being able to save on the server shares it, and it shows in place of the boat's layout there.

## The header

Home is headed by the boat's name, or "Home" on a server that hasn't been given one. Beside it are the time and date, and under it a line saying what the boat is doing.

What the boat reports is shown by widgets under the header, which someone can change. A Home nobody has arranged starts with a few: speed, course, wind and depth, each from the first of a few paths the boat reports, and none for what it doesn't report. Every app follows them. They show that Home can be edited, and are removed or changed like any widget.

## Background

A photo shows behind Home and its menu, and the page and menu turn to glass over it. The Night colors show no photo, to keep night vision.

### Which photo

Until someone chooses, the photo suits what the boat reports:

| Part of the scene | Read from |
| --- | --- |
| Sky | Weather warnings, then the forecast for the next 12 hours, then a low barometer |
| Light | `environment.sun`, then `environment.mode` |
| Sea | Wave height, then wind speed |
| What the boat is doing | `navigation.state` |
| Setting | Water temperature: warm is the tropics and cold the high latitudes |
| Moon | `environment.moon.fraction`, at night |

Foul weather on its way wins over a fair sky now. The photos that fit best take turns, one a day, and a button beside the credit moves on to the next. At night only dim photos are chosen. From dusk to dawn any photo is dimmed to the same limit, and so is one on a boat that doesn't say how light it is, when the colors are Dark.

### Choosing

"Home background" on the Preferences page, which the account menu leads to, offers Automatic, None, or one photo from the list, which can be narrowed to a kind of scene. A choice takes effect at once. An admin can make theirs the background for everyone, and a person's own choice wins over the boat's. The choice is kept with the layout, in the same places and for the same people as in [Saving](#saving).

### Where photos come from

The photos are from [Pexels](https://www.pexels.com), chosen by hand and tagged with the scene each shows. Its license doesn't allow handing the files on, so the package holds only the list, in [plugin/backgrounds.json](../../plugin/backgrounds.json). The boat fetches a photo from Pexels the first time a device asks for it, and keeps it in the plugin's data folder, so every device on board gets it from the boat from then on. When the boat can't reach Pexels for a photo, it is taken to be offline for an hour: Home chooses among the photos already kept, and shows none when there are none. A photo Pexels no longer has is left out, and the next best shows.

Each photo is credited to its photographer, with a link to its page on Pexels.

[scripts/backgrounds.mjs](../../scripts/backgrounds.mjs) builds the list. `gather` searches Pexels, which needs `PEXELS_API_KEY`, and lays the candidates out in sheets to review. `build` turns the chosen photos and their tags into the list.

## Milestone 3: Widgets

A widget is a tile on Home that shows or controls something on the boat: a number, a gauge, a tank, a battery, a switch, a trend. Widgets sit in the same grid as the apps, in a few fixed sizes, and are added, moved and removed the same way. The number is the biggest thing in a tile.

The format, the types and the order they are built in are in [widgets.md](widgets.md).

### What Home has

- **Three types.** Number shows one value. Level shows how full or how far along something is, as a bar. Gauge shows a value on a dial with its alarm zones.
- **Adding one.** Add opens [the launcher](#launcher), which lists widgets beside apps. A widget is chosen from a list with a picture of each type, drawn with sample values at one shared size, then given a value from a list of what the boat reports, which can be searched. It joins Home when its settings are saved.
- **Settings.** The top of the settings shows the widget at every size it comes in, with the chosen one marked, and each follows the other settings as they change. Each widget has a value. Under "Advanced" are its name, its value's source, unit and range, whether an angle shows port and starboard and where its zero is, whether its alarm zones show, and decimal places. Left alone, a widget's name stays on one line. It is the value's whole name where the tile has room, such as "Apparent wind speed", the short name an instrument would use where it doesn't, such as AWS, and cut off only when there is neither. The name can also be set to always short, to always whole, which may take a second line, or written by hand. A level or gauge needs a range to draw against: the value's own, 0 to 100% for a ratio, the usual one for a common value such as an engine's revolutions, a full turn for an angle on a gauge, or one set in the widget. Where there is none, the settings open at Range and say so. Anything left alone follows the value's own settings in Data, so a unit or zone changed there changes the widget too.
- **Sizes.** An app's icon is one cell of the grid. A widget is one cell, two wide, two tall or two by two, from the sizes its type has. Rows are one height, and later items move up into the gaps a large widget leaves, so what shows can be in a different order from the list that "Move earlier" and the keyboard follow.
- **Touching one** opens its value in Data. While editing it opens a menu with Settings, the sizes, and the same moves an app has.
- **States.** A value in an alarm zone is drawn in the zone's color. One the server has stopped hearing shows a dimmed dash, since the server sends no value for it. A path the boat doesn't report shows a dash, and keeps its place for when it comes back.

Widgets are saved in the layout as items of type `widget`, holding only what the person chose. [An instance](widgets.md#an-instance) has the fields.

### What comes next

- Switches and trends, then widgets made from parts, then drawings. See the [build order](widgets.md#build-order).

KIP and Skip are a good guide to what people want from widgets: gauges, wind, batteries, tanks, switches, trends and night mode.

## Milestone 4: Pages

Home has several pages, side by side, as a phone's home screen does. Moving between pages, arranging them and the first [ready-made pages](#ready-made-pages) are built.

### Moving between pages

- Where there is room, each page has a tab in the bar at the top, with its icon and name, and the one showing marked. The first page has a house for its icon until it is given another. A touch on a tab goes to its page, and a row of tabs too long for the bar scrolls sideways. Where there isn't room, as on a phone, a row of dots at the bottom shows how many pages there are and which is showing, and a touch on a dot goes to its page. Home with one page has neither.
- A swipe sideways moves to the next page. The left and right arrow keys do the same, and so does scrolling sideways with a trackpad or wheel. One push across a trackpad turns one page, however long it coasts. Something on the page that scrolls sideways itself keeps the scroll.
- Each page has a name and an icon. Where the pages are tabs, a page's tab holds its name and icon and the page has no heading of its own. Where they are dots, the name and icon head the page. The first page is headed by [the boat's name](#the-header) either way, and is called Home until it is given a name.
- The address holds the page, as `?page=` and the page's id, so a page can be bookmarked or set as what a helm display opens on. The first page has no id in its address. An address for a page that is gone shows the first.
- Turning a page replaces the address, so Back leaves Home in one step however many pages were turned.
- The background photo stays put behind every page.
- A swipe is a finger moving mostly sideways across Home and lifting. One that starts at the very edge of the screen is left to the browser, which uses it to go back. The page comes in from the side it was turned to from, and doesn't follow the finger on the way.

### Arranging pages

- While editing, a plus after the tabs or beside the dots adds a page. The new page goes after the last and is shown at once.
- While editing, a tab is dragged along the row to move its page, or the arrows at either end of the row move the page that is showing, and touching the tab of the page that is showing makes it a field: its name is typed where it stands, and touching its icon opens the icons to choose from. Where the pages are dots, the page's heading is that field, arrows at either end of the dots move the page that is showing earlier or later, and the first page, headed by the boat, has no name to change. In both, a button in the bar removes it. Removing a page that has things added to it asks first, and one that doesn't goes at once. The last page can't be removed.
- An app or widget is carried to another page from its menu while editing: "Move to" and the page's name. It goes at the end of that page. Swiping is off while editing, when a moving finger is carrying something, and the tabs or dots still turn the page.
- An app added from the launcher goes on the page that is showing. An app is on Home once, whichever page that is.
- Pages are saved with the layout, in the same places and for the same people as in [Saving](#saving). An admin's "Save for everyone" gives the whole boat the same pages to start from.
- Dragging an app or widget to the edge of the screen to carry it to the next page is not built.

### Ready-made pages

Adding a page offers an empty page and a list of ready-made ones. A ready-made page looks at what the boat reports and lays out a widget for everything it finds, so nobody has to add a battery at a time.

| Page | Finds | Shows |
| --- | --- | --- |
| **Overview** | Whatever the boat reports of its main systems | A summary across the boat, not a widget for each device: tank and battery levels, power coming in and going out, and anything in alarm. Victron's Brief screen is the model |
| **Electrical** | Batteries, solar chargers, chargers, inverters, alternators and AC under `electrical` | A summary of what is coming in and going out, then each device: a battery's charge, current, voltage and temperature; a solar charger's power and yield today; a charger's output and mode |
| **Tanks** | Everything under `tanks` | A level for each tank, grouped by what it holds, with what is left |
| **Engines** | Everything under `propulsion` | Revolutions, temperatures, oil pressure and hours for each engine |
| **Sailing** | Wind, speed, heading and performance paths | A wind instrument, speeds, and depth |
| **Weather** | `environment` outside the boat, and the weather API's forecast | Barometer with its trend, temperatures, wind and the forecast |

Electrical, Tanks, Engines and Sailing are built, each as far as the widgets there are allow:

- **Electrical** finds batteries, solar chargers, chargers and alternators, and shows a widget for each. It has no summary of power in and out, and nothing for inverters or AC.
- **Tanks** shows a level for each tank with what is left, grouped as fuel, fresh water, waste and other.
- **Engines** shows revolutions, temperatures, oil pressure and alternator voltage for each engine, and not its hours.
- **Sailing** shows a number for each wind, speed, heading and depth value the boat reports. It has no wind instrument.

Overview and Weather wait for a summary widget and for the forecast. The list is a start, and more are expected.

A ready-made page is laid out as a heading for each kind of thing it found, with a grid of widgets under it. A page that found one kind has no headings. What it found isn't dragged: while editing, a widget's menu resizes it, moves it among its kind and hides it, and a button under what it found shows what is hidden again. "Make this my own page" is beside it. Apps and widgets are added to a ready-made page as to any other. They come after what it found, in a grid of their own, and are arranged there as on any page.

- **Only pages with something to show are offered.** A boat with no tanks isn't offered Tanks.
- **Names come from the boat.** A device is called by the `name` it reports, and failing that by where it is: `electrical.batteries.house` is "House battery". A numbered one is called by its kind, and by its number, counted from one, only when there is more than one: "Fuel tank", "Fresh water tank 2". A narrow tile leaves out the kind of thing it is, which its heading says: "Fresh water 2".
- **A page keeps up with the boat.** A battery monitor added next month appears on the Electrical page without anyone editing it, and a device that is gone leaves it.
- **A page can lead with a summary.** Victron's Brief page is the example to learn from: one picture of every level on board, with power in on one side and out on the other, readable from across a cabin. See [marine displays](../research/05-marine-displays.md).
- **Making it your own.** On a ready-made page a person can hide a device, change its order and change a widget's size, and those choices are saved on top of what the page finds. "Make this my own page" turns it into an ordinary page with its widgets as they stand and what was added after them, which then stops keeping up.

A ready-made page is data, like a widget. It is a list of rules, each naming where to look and which widget to make for what is found:

```json
{
  "preset": "electrical",
  "name": "Electrical",
  "icon": "battery",
  "sections": [
    { "title": "Batteries", "each": "electrical.batteries.*", "widget": "battery", "size": "2x1" },
    { "title": "Solar", "each": "electrical.solar.*", "widget": "solar-charger", "size": "2x1" },
    { "title": "Chargers", "each": "electrical.chargers.*", "widget": "charger", "size": "2x1" }
  ]
}
```

- **`each`** is where to look, with `*` for one part of a path. A list looks in several places.
- **`widget`** and **`size`** are the widget made for each thing found.
- **`slot`**, when given, makes the rule about values and not devices: each path in `each` that the boat reports fills that slot of a widget, in the order the rule lists them.

Without `slot`, each match becomes a widget [rooted](widgets.md#an-instance) at the device's path, so one `battery` type serves every battery. A device is a match once it reports something its widget can show. What two rules both find is shown by the first. Each widget is known by where it was found, which is what `hidden`, `order` and `sizes` are kept by.

A page whose `preset` this version doesn't know is one a newer version added. It is kept as it was saved, and shows only what was added to it by hand. An add-on can ship a ready-made page for its own data the same way it ships widget types.

What is saved for a page:

| Field | Meaning |
| --- | --- |
| `id`, `name`, `icon` | The page. A page saved without an id is known by its place. Editing Home gives every page one, saved with the next change made while editing. `icon` is one of a set of names this UI has pictures for |
| `items` | Its apps and widgets, in order. An ordinary page has only these. On a ready-made page they are what was added by hand |
| `preset` | The ready-made page it follows, if any |
| `hidden`, `order`, `sizes` | What the person changed on a ready-made page, by device path |

### Open questions

- Whether a page should follow the finger as it is swiped, as a phone's home screen does.
- Whether a page can come forward on its own, such as Sailing when the boat gets under way. Skip has a page say which path and value bring it up.
- How a ready-made page is laid out on a wide screen: one grid that flows, or a column for each section as an instrument panel has. Each section is its own grid.
- What "everything under `electrical`" misses. Boats name and nest these paths in ways the specification doesn't, and the first version should be tried against several real boats' data.

## Later

In the order they'd likely be built:

1. **A layout for each device**, so a helm display and a phone can differ. The server has nowhere to keep one yet.
2. **Widgets from add-ons.** [widgets.md](widgets.md) has an add-on ship widget types as data. Skip ([skip#744](https://github.com/halos-org/skip/issues/744)) and Plotter Extensions ([#2773](https://github.com/SignalK/signalk-server/pull/2773)) are working on related formats worth sharing.
3. **Opening first.** The server has a setting for the page it opens on, and no way to change it from a UI.

## Open decisions

| Decision | Proposal |
| --- | --- |
| A layout for the whole boat when security is off | Leave it in the browser until someone asks. Keeping it on the server means this UI's plugin stores it |
| What admins land on | Home, like everyone else |
| Chart plotters with old browsers, such as Navico's | Not in milestones 1 or 2. They can't run the current build |
