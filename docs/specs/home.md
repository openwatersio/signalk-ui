# Home

**Status: partly built.** Apps, arranging, the header, the background, several dashboards, an app shown in place on a dashboard, templates and ten kinds of widget are built. [Templates](#templates) says how they differ from what is built.

Home is the landing page for everyday users. Eventually it's the interface to a boat and its data: from it you open apps and see how the boat's systems are doing.

It works like the home screen on a phone or tablet, with apps and widgets on dashboards. Home is the first dashboard, and someone can add more, such as Sailing or Electrical. Each is a place in the [main menu](navigation.md). The [Victron Cerbo GX](../research/05-marine-displays.md) shows the kind of screens it should be able to display.

The grid of apps is where Home starts. Widgets are where it's going, so that what plugins know shows on Home itself. The reasons are in the [philosophy](../philosophy.md).

Where Home sits among the other sections is in [structure.md](../structure.md), and how it looks is in [look.md](../design/look.md).

## Milestones

| Milestone | Delivers |
| --- | --- |
| **1. Apps** | An icon for every installed app, in place of the stock Webapps page |
| **2. Arrange and launch** | Editing and moving the apps, and a launcher that searches and browses every installed app |
| **3. Widgets** | Tiles that show and control the boat's data, beside the apps |
| **4. Dashboards** | Several dashboards, each arranged freely on a grid, with apps shown in place beside widgets, and templates to start from |
| **Later** | An arrangement for each device, and choosing what opens first |

## What the server gives us

- **The app list.** `/skServer/webapps` returns every enabled app with its name, icon and address. Anyone who can read the boat's data can read it, and it needs no internet.
- **Apps can be shown in a frame.** The server sends nothing that stops it, and a frame on the same address shares the sign-in.
- **Somewhere to keep a layout.** The server's application data has a copy for each user and a copy for the whole boat. Users who can write can save their own, and only admins can save the boat's. It doesn't exist when security is disabled, and people who can only read, or who aren't signed in, can't save.
- **Nothing about when an app was last used.** We keep track of that ourselves.

## Milestone 1: Apps

### Everyone can get in

Home is at `/`, and an address that doesn't exist leads there. Plugins and the boat's settings are for admins. On a boat that allows public viewing, Home shows without signing in.

### The apps

Each app is an icon and a name, in alphabetical order. A tile is at least 56 px, and the grid is designed for a phone first, then tablet, laptop and helm display. It works in light, dark and night.

Names and icons come from what the app says about itself, by the same rules Plugins uses for that. Plugins can also draw on the store's listing, which only admins can read, so the two can differ for an app that names itself only there. An app without an icon gets the icon of its category. This UI and the stock admin UI aren't listed.

The list comes from the server's app list alone, so it loads for people who aren't admins and when there is no internet.

### Opening an app

An app opens inside this UI, under a slim bar of ours with Back, the app's name and a menu that holds "Reload" and "Open in new tab". The main menu stays beside the app. On a phone it makes room, and its places are in the app's menu. [The menu's spec](navigation.md#an-open-app) has the details.

Apps made to live inside the stock admin UI open the same way, showing their page there.

An app can't take over the whole tab on its own by accident, because that would leave no way back. This isn't a security boundary: an app is served from the same address as this UI and signed in as the same person, so it's trusted as much as this UI is, as it is in the stock admin UI. A link you touch inside the app still can. App Dock refuses to be shown inside another page, and offers a link that opens it on its own.

An app's own full-screen button hides everything of ours, so an app leaves full screen when an alarm or emergency arrives.

Open questions:

- What to do with apps made for the stock admin UI. Its own menu and header show inside the frame, beside ours.
- Whether an app keeps running after you go back, so returning to it is instant. Every open app is a whole page, which adds up on a slow device.
- Whether the app's own address shows in the address bar, so a page inside an app can be bookmarked.

### When there's nothing to show

| Case | What you see |
| --- | --- |
| No apps installed | A short explanation. Admins also get a link to Plugins |
| The list won't load | What went wrong, and a way to try again |

### What gets stored

The grid is built from a list of dashboards, each a list of items. An item is an app, `{ type: 'app', id }`, or a [widget](#milestone-3-widgets). Once someone changes Home, that list is saved in one of the places under [Saving](#saving).

### Tests

- The app list: names, icons, what's hidden, and the order.
- Home at phone, tablet and laptop sizes, with the other pages.
- Opening an app and coming back.
- Signed in as someone who isn't an admin, and signed out on a boat with public viewing.

## Milestone 2: Arrange and launch

### Editing

Holding an app picks it up and starts editing in the same press, so it can be dragged straight to its new place. "Edit" in the dashboard's menu starts editing too. The apps wiggle, unless the device asks for less motion, and the page bar has Add, Done and the "…" menu, and Cancel once something has changed. While editing, an app follows a finger as soon as it moves, and it all scrolls from the space above and below the apps and widgets or when one is dragged to the edge. The space between two is too narrow for a finger to scroll from. A button on the corner of each icon removes it. Everything a drag does can also be done without one (move earlier, move later, remove), because drags fail on a wet screen.

Nothing is saved until Done, and Cancel leaves Home as it was. Leaving the page with changes asks first. Editing waits until the saved layout has loaded. For an admin, Done asks whether to save for them or for everyone.

Once it has been edited, Home shows the apps someone chose. Removing an app takes it off Home and leaves it installed.

### Launcher

A search button on Home, and a keyboard shortcut, open the launcher. It lists every installed app, by name or by when it was last used, and typing narrows the list. Each app can be opened or added to Home. Everything else is added from [the list of widgets](#milestone-3-widgets).

### Saving

| Who | Where the layout is kept |
| --- | --- |
| A user who can write | Their own layout, on the server, so it follows them between devices |
| An admin | Their own, or with "Save for everyone" the boat's layout, which everyone starts from |
| Someone who can only read, or isn't signed in | In the browser |
| Anyone, with security disabled | In the browser |

When an app was last used is kept with the layout.

When someone's own layout can't be read from the server, Home says so and offers to try again, because showing every app would look like their arrangement was gone. When only the boat's layout can't be read, every app shows, and someone following the boat's layout can't change Home until it loads. The same holds after a later read of either layout fails: the last one read keeps showing, and can't be changed until a read works again.

A layout kept in the browser belongs to that browser, not to a person: everyone who uses it without being able to save on the server shares it, and it shows in place of the boat's layout there.

## The header

Home is headed by the boat's name, or "Home" on a server that hasn't been given one. Beside it are the time and date, and under it a line saying what the boat is doing.

What the boat reports is shown by widgets under the header, which someone can change. A Home nobody has arranged starts with a few: speed, course, wind and depth, each from the first of a few paths the boat reports, and none for what it doesn't report. Every app follows them. They show that Home can be edited, and are removed or changed like any widget.

## Background

A photo shows behind every page and the menu, which turn to glass over it. It is sharp behind a dashboard. Behind every other page it is blurred and darkened, so small text can be read over the brightest one. A photo isn't shown while the saved choice can't be read, since the choice may be to have none. The page for signing in has none. The Night colors show no photo, to keep night vision, and neither do pages that a phone app opens, since the app's own bars are plain.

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

"Background" on the first page of Settings is a list with Default, Automatic, None, the photo someone has chosen, and "Select photo…". That opens all the photos on their own page, where they can be narrowed to a kind of scene. A choice takes effect at once, and a person's own wins over the default.

An admin chooses the default on "Background" on the boat's page. It is Automatic until they do. With security disabled there is no default, since Signal K keeps nothing for the boat's apps then, and the list starts at Automatic.

The choice is kept with the layout, in the same places and for the same people as in [Saving](#saving).

### Where photos come from

The photos are from [Pexels](https://www.pexels.com), chosen by hand and tagged with the scene each shows. Its license doesn't allow handing the files on, so the package holds only the list, in [plugin/backgrounds.json](../../plugin/backgrounds.json). The boat fetches a photo from Pexels the first time a device asks for it, and keeps it in the plugin's data folder, so every device on board gets it from the boat from then on. When the boat can't reach Pexels for a photo, it is taken to be offline for an hour: the UI chooses among the photos already kept, and shows none when there are none. A photo Pexels no longer has is left out, and the next best shows.

Each photo is credited to its photographer, with a link to its page on Pexels. The credit, and the button beside it, are at the bottom of a dashboard. A dashboard with an app shown in place has neither, on any screen, since the app usually covers most of the photo. The same photo is behind the other dashboards, which do credit it. Pages that aren't dashboards don't credit it.

[scripts/backgrounds.mjs](../../scripts/backgrounds.mjs) builds the list. `gather` searches Pexels, which needs `PEXELS_API_KEY`, and lays the candidates out in sheets to review. `build` turns the chosen photos and their tags into the list.

## Milestone 3: Widgets

A widget is a tile on Home that shows or controls something on the boat: a number, a gauge, a tank, a battery, a switch, a trend. Widgets sit in the same grid as the apps, in a few fixed sizes, and are added, moved and removed the same way. The number is the biggest thing in a tile.

The format, the types and the order they are built in are in [widgets.md](widgets.md).

### What Home has

- **Ten kinds.** Three show one value: Number, Level as a bar, and Gauge as a dial. Switch sets one that is on or off. Six show a device: a battery, tank, engine, solar charger, charger or alternator.
- **Adding one.** Add opens a list with a picture of each type, drawn with sample values at one shared size. The one that is chosen is then given a value from a list of what the boat reports, which can be searched. It joins Home when its settings are saved.
- **An app is a widget too,** to the people who use it: the first in the list, and also found there by its own name. Its settings choose the app, and Icon or Pane in place of a size. A pane is an [app frame](#app-frames). To whoever writes widgets it is not one, since it runs code. It is saved as an item of its own kind, and no plugin can define one.
- **Settings.** The top of the settings shows the widget at every size it comes in, with the chosen one marked, and each follows the other settings as they change. Each widget has a value. Under "Advanced" are its name, its value's source, unit and range, whether an angle shows port and starboard and where its zero is, whether it takes the color and mark of an alarm zone it is in, and decimal places. Left alone, a widget's name stays on one line. It is the value's whole name where the tile has room, such as "Apparent wind speed", the short name an instrument would use where it doesn't, such as AWS, and cut only when there is neither. It is cut at the end, except that a device's name keeps its last word where that fits and isn't the kind of device, so two tanks can be told apart as "Fresh wa… 1" and "Fresh wa… 2". The name can also be set to always short, to always whole, which may take a second line, or written by hand. A level or gauge needs a range to draw against: the value's own, 0 to 100% for a ratio, the usual one for a common value such as an engine's revolutions, a full turn for an angle on a gauge, or one set in the widget. Where there is none, the settings open at Range and say so. Anything left alone follows the value's own settings in Data, so a unit or zone changed there changes the widget too.
- **Sizes.** On a phone an app's icon is one cell of the grid, and a widget is one cell, two wide, two tall or two by two, from the sizes its type has. Rows are one height, and later items move up into the gaps a large widget leaves, so what shows can be in a different order from the list that "Move earlier" and the keyboard follow. Larger screens have [a grid of their own](#the-grid), where a widget is any number of cells.
- **Touching one** opens its value in Data, except on a Switch's own switch, which turns the thing on or off. While editing it opens a menu with Settings, the sizes on a phone, and the same moves an app has.
- **States.** A value in an alarm zone is drawn in the zone's color, as are the bar or dial that show it, and its widget has the zone's mark in the top right corner: the shape Notifications has for that level. A widget with several values has one mark, for the most serious. The closed panel on a phone has the mark before the value's name. Where the zones begin is not drawn on a bar or a dial. A mark takes its room from the name, so no number shrinks or moves to make way for it. A screen reader says the level and what the zone says. One the server has stopped hearing shows a dimmed dash, since the server sends no value for it, and a Switch says "Not heard lately" and stays where it last was. A path the boat doesn't report shows a dash, and keeps its place for when it comes back.

Widgets are saved in the layout as items of type `widget`, holding only what the person chose. [widgets.md](widgets.md#a-widget-on-a-dashboard) has the fields.

### What comes next

Widgets that people and plugins make, and a tap that opens a larger view. See the [build order](widgets.md#build-order).

KIP and Skip are a good guide to what people want from widgets: gauges, wind, batteries, tanks, switches, trends and night mode.

## Dashboards

A dashboard is a place in the [main menu](navigation.md): a grid that holds widgets, app icons and app frames, each where someone put it. Home is the one everybody starts with, and it is a dashboard like any other.

```
Underway, on a tablet
+---------------------------------+---------------+
|                                 |  Speed        |
|                                 +-------+-------+
|                                 | Depth | Wind  |
|         Chart                   +-------+-------+
|         (an app frame)          |  Tide         |
|                                 +---------------+
|                                 |  House battery|
+---------------------------------+---------------+
```

Having several is built, as places in the main menu, [arranged there](navigation.md#editing-the-dashboards). The grid is built, with everything on it placed and resized by whoever uses it, and so are app frames, up to four on each dashboard. The button that opens an app full screen is in the page bar, because on a phone Freeboard-SK's own buttons, man overboard among them, reach the corners of the frame. Layouts for each screen, and what "This screen" holds, are not built.

### The grid

- **A dashboard is 9 columns by 6 rows, and fills the screen without scrolling** on a tablet, a laptop or a helm display. On a screen held upright it is [6 by 9](#on-other-screens). The cells stretch to fit, so a bigger screen shows the same dashboard larger, and it can be read from further away. A cell is about square on a tablet and a little wider than tall on a laptop, so a widget keeps nearly the same shape on each.
- **One cell is the smallest widget.** Nothing can be a fraction of a widget out of line with what is beside it, and any two things that touch share an edge. A screen too short for readable rows scrolls, and so does a dashboard with more on it than fits, such as a full one that something was added to on a phone.
- **Things go anywhere,** and empty cells stay empty. While something is dragged the grid shows, with an outline where it will land.
- **Dropping one thing on another** moves the other to the nearest space it fits, which is usually where the first came from, so two trade places. When there is no space, a widget or a frame gets smaller to make way. Something that can't fit anywhere lands where it last could.
- **Sizes are whole cells.** An app's icon is one cell, and can't be resized. A widget is any rectangle [large enough for what it shows](widgets.md#layout-belongs-to-the-host), and an app frame any of at least two by two. Any edge or corner of those is dragged to change a size.
- **Growing something** pushes what is ahead of it while there is space, and otherwise takes from it, so the edge between two things moves for both.
- **What is added** goes in the largest space, at the size its type starts with, where a small one is one cell, and an app frame takes all of it. Nothing else moves. When a dashboard is full, it goes on a new one after it. Only an icon that becomes a frame on a full dashboard makes the others smaller, and when icons leave no room even so, the frame goes on a new one too.
- **A size chosen in a widget's settings** is a change of size like any other. When there is no room for it, the widget keeps the size it had and a message says so.
- **Everything a drag does can be done from a menu,** for a wet screen: up, down, left, right, and, for all but icons, wider, narrower, taller and shorter. The menu stays open for the next step. A step into something trades places with it.

### App frames

An app can be shown in place on a dashboard, running, beside widgets: a chart, a radar, a camera. People add it as a [widget](#milestone-3-widgets) that shows an app, and choose Pane. Its menu and its settings turn it into its icon and back.

- **It has no bar of ours.** A button in the page bar opens the app full screen, and Home leads back.
- **Up to four fit on a dashboard,** such as two side by side with a third across the bottom. Each is a whole web page, so an old tablet may struggle with more than two.
- **The same app can be on a dashboard twice,** such as a chart zoomed in and one zoomed out. Whether each keeps its own settings is up to the app.
- **A frame loads when its dashboard is first shown,** and keeps running while Home is open, so coming back to a chart is instant.
- **It is trusted as an open app is.** See [Opening an app](#opening-an-app).
- **On iOS and Android it is a web view,** as an app opened from Home is there.
- **An app that is gone** leaves its place, with its name and what happened.

### On other screens

The same dashboard can be opened on a laptop, a phone and a helm display. It is arranged once, and Home fits it to the screen that shows it.

| Screen | A dashboard with an app frame | Any other dashboard |
| --- | --- | --- |
| **Tablet,** held either way, laptop, helm | As arranged | As arranged |
| **Phone** | The frame fills the screen. Everything else is in a panel at the bottom | Four columns, or three on a narrow one, as its [spacing](#spacing) says, in reading order, scrolling |

- **An upright tablet** has the same cells turned, 6 columns by 9 rows, so nothing is stretched tall and narrow. Everything keeps its size and goes in reading order, each in the first space it fits, which puts a chart at the top and what was beside it underneath. Once something is moved, resized or added there, it has an arrangement of its own, and the two are changed separately. A phone follows the wide one alone.
- **Several frames:** a phone has room for the first alone, held either way, and so has any screen under 480 points tall. On its side it has everything else beside the frame. The other frames are icons among the widgets, and a touch opens one full screen. Moving one of those never makes it the first. One that was already running when the screen was turned keeps running.
- **The panel** shows the main value of the first few widgets while it is closed, so speed and depth stay in sight over the chart. Pulling it up shows every widget. It never covers the whole chart unless pulled all the way.
- **Reading order** is by row, then from left to right. A phone draws a widget at the size nearest to its place: one or two units each way.
- **A phone's order can differ.** Moving something on a phone changes the order on every phone that shows the layout, and leaves the arrangement on larger screens alone.

A dashboard that has to be different on one screen goes in a [layout of its own](#a-layout-for-each-screen).

### A layout for each screen

A layout is a set of dashboards. Everyone starts with one, and every screen they use shows it. A screen that needs its own dashboards, such as a display at the mast or the phone in a pocket, is given another.

- **A layout has a name,** such as Helm or Mast. A person can have several, and any screen they sign in on can show any of them.
- **The screen remembers which one it shows.** Changing it there changes nothing on another screen. Two screens that show the same layout both follow a change to it.
- **A new layout starts as a copy** of the one showing, or from the [templates](#templates). They have nothing to do with each other after that.
- **They are made and chosen in the dashboard's menu,** under "Layout". Nobody sees more than that until they want a second one.
- **An admin can save one for everyone,** by name. A screen where nobody is signed in can show any of the boat's layouts, so a display at the mast needs no account of its own.
- **The address can name one,** as `?layout=` and its id, beside `?page=`. A display that opens on a fixed address then always shows the same thing, whatever was chosen on it. An address for a layout that is gone shows the usual one and says so.
- **Removing a layout** says which it is and asks first. A screen that was showing it goes back to the person's first.

| Way to suit a screen | For | Against |
| --- | --- | --- |
| **Fitting one layout to every screen** | Set up once, and good on a screen it was never opened on | Someone who wants a phone just so can only change its order |
| **Named layouts, chosen on each screen** | Full control, and a replaced phone gets its layout back | A widget wanted on both is added to both |
| **An arrangement for each size of screen** | Nothing to choose | Two tablets at different stations can't differ, and everything is set up two or three times |
| **An arrangement kept on the device** | Needs nothing from the server | Lost with the device |

The first is what everyone gets, and the second is there when it isn't enough.

### This screen

"This screen" on the first page of Settings holds what belongs to a display and not to a person. All of it is kept on the device.

| Setting | Does |
| --- | --- |
| **Name** | Says which display this is, such as "Helm" |
| **Layout** | Which layout it shows, and the dashboard it opens on |
| **Keep awake** | The screen doesn't sleep while this UI is showing |
| **Hide the menu** | The menu and page bar go away after a few seconds, and a touch at the edge they were on brings them back. An alarm still shows |
| **Lock the layout** | Holding something doesn't start editing, and the dashboard's menu has "Unlock" in place of "Edit". For a display that gets wet or leaned on |
| **Brightness at night** | Dims the page further than the [Night colors](../features/colors.md) do |
| **Colors** | Automatic, Light, Dark or Night |
| **Sound** | Its volume, and whether it makes any. See [notifications](notifications.md) |

- **A lock is against accidents.** Anyone at the screen can unlock it, and widgets that control something still work.
- **Brightness never dims an alarm,** and stops where text can still be read.
- **Keeping awake takes two ways in a browser.** The proper one is offered only over HTTPS, and most boats' servers are reached over plain HTTP. There, a silent video playing out of sight does it on most devices, once someone has touched the screen, which is what Skip relies on. Where neither works, the setting says so and points to the device's own. The iOS and Android apps can always do it.

### Moving between dashboards

- **Each dashboard is a place in the [main menu](navigation.md),** first in the list, with its own icon and name. That is its one way in on every screen: there are no tabs, dots or swiping between them.
- **The first is headed by [the boat's name](#the-header),** with the time and what the boat is doing, unless an app is shown on it, which needs the height. Every other is headed by its own name. The first is called Home and has a house for its icon until someone changes them.
- **On the web, Back returns to the page before,** as it does from any place in the menu. [The menu's spec](navigation.md#what-is-in-it) has the phones.
- **The address holds the dashboard,** as `?page=` and the dashboard's id, so a link to it can be saved, shared or set as what a helm display opens on. The link stays good when the dashboard is renamed or moved. The menu's link to the first dashboard is `/`, which opens whichever is first. An address for one that is gone shows the first.
- **An app frame keeps every touch that starts on it,** so dragging a chart pans the chart. Another dashboard is reached by its name in the menu.
- **The background photo stays put** behind every dashboard.

### Arranging dashboards

- **Adding, naming, ordering and removing a dashboard are part of [editing](#editing) one.** [The menu's spec](navigation.md#editing-the-dashboards) has how each is done.
- **A new dashboard** goes after the last, and is shown at once.
- **Removing a dashboard** that has things added to it asks first, and one that doesn't goes at once. Home can be removed like any other, and the last one left can't.
- **An app or widget is carried to another dashboard** from its menu while editing: "Move to" and the dashboard's name. It goes at the end of that dashboard. The menu still leads to the other dashboards while editing.
- **An app added from the launcher** goes on the dashboard that is showing. An app's icon can be on each dashboard once, and its [frame](#app-frames) on several.
- **Dashboards are saved with the layout,** in the same places and for the same people as in [Saving](#saving). An admin's "Save for everyone" gives the whole boat the same dashboards to start from.
- **Dragging to the next dashboard,** by taking an app or widget to the edge of the screen, is not built.

### What is saved

A layout has an `id`, a `name` and a list of dashboards. The list is called `pages`, as the address has `?page=`, because released versions save and open them by those names. This is a dashboard:

```json
{
  "id": "underway",
  "name": "Underway",
  "icon": "sailboat",
  "items": [
    { "type": "frame", "id": "c41d09ab", "app": "@signalk/freeboard-sk", "places": { "9x6": [0, 0, 6, 6] } },
    { "type": "widget", "id": "9ff7ae6b", "widget": "number", "places": { "9x6": [6, 0, 3, 2] }, "size": "2x1",
      "paths": { "value": { "path": "navigation.speedOverGround" } } }
  ]
}
```

| Field | Meaning |
| --- | --- |
| `id`, `name`, `icon` | The dashboard. `icon` is one of a set of names this UI has pictures for |
| `spacing` | `none`, `tight` or `loose`. A new dashboard is saved as `tight`, or as the full one it continues. Without one, or with one a version doesn't know, it is `loose`. The iOS and Android apps don't read it |
| `items` | What is on it. A [widget](widgets.md#a-widget-on-a-dashboard), an app's icon as `app`, or an [app frame](#app-frames) as `frame` |
| `id` of an item | Its own, for a widget or a frame, so one app can have several frames. An icon has the app's, since it is on a dashboard once. Versions 0.1 and 0.2 keep only the first of an icon that is on several dashboards |
| `app` | The app a frame shows |
| `places` | Where an item is on each grid, `9x6` and, once someone arranges the dashboard on an upright screen, `6x9`: its top left column and row, counted from 0, then its columns and rows. One without it goes in the first space that fits, and so does one in the place of another. A dashboard with no places at all is laid out in the order of its list, with widgets at twice their size while they fit the screen |
| `place` | Where version 0.3 saved it, on a grid of 24 by 16. Each edge goes to the nearest line, so a full screen stays full, or where there are only icons and small widgets in whole steps of an icon, each step is a cell, so they stay even, unless they cover the whole screen with widgets at its edges. Saving a place on `9x6` takes it away. Version 0.3 then lays the dashboard out by its list, and writes a `place` with any change saved there, so an item with both was last saved by 0.3 and `place` counts |
| `size` | A widget's size on a phone, in units of the phone's grid, and what it starts from before it has a place. Released versions and the iOS and Android apps read only this |

The list is the order a phone shows. It follows the reading order when things are moved on a wide screen, until someone changes it on a phone. So the frame a phone runs is the one that is read first. Older versions only change the list, so something moved with one stays where it was on a larger screen.

## Spacing

Each dashboard has its own spacing, chosen in its "…" menu while editing. The dashboard shows a choice as it is made, and Cancel puts it back.

| Spacing | What it does |
| --- | --- |
| **None** | Panes and widgets touch each other and the edges of the page, with a thin line between them. They have no rounded corners, and widgets no surface of their own, except over a photo, where their glass keeps them readable |
| **Tight** | 8 px between panes and widgets, and between them and the edges of the page. A new dashboard starts with it |
| **Loose** | The same with 16 px. A dashboard saved by version 0.1 or 0.2 has it until someone chooses, since those had more space than tight |

- **App icons keep the room around them** at every spacing, since they have no edge of their own to line up.
- **Nothing changes place.** On a tablet and larger the grid has the same cells, only larger or smaller. On a phone, less space can fit another column, so things can be in another row: there are four from 352 points wide with none, 360 with tight and 400 with loose.
- **An app that runs isn't started over** when the spacing changes.
- **On a phone held upright** a pane reaches the edges of the screen at every spacing, and the widgets in the panel over it follow the dashboard's.

## Templates

A template makes a dashboard. It is code that looks at what the boat reports, picks widgets and frames, and places them. What it makes is an ordinary dashboard, saved like any other, and people are expected to change it.

| Template | Makes |
| --- | --- |
| **Home** | Speed, course, wind and depth, and the boat's apps |
| **Underway** | A chart over two thirds, with speed, depth, wind and course beside it |
| **Electrical** | A widget for each battery, solar charger, charger, inverter and alternator |
| **Tanks** | A widget for each tank, by what it holds |
| **Engines** | A widget for each engine |
| **Sailing** | Wind, speed, heading and depth |

- **Dashboards are there from the start.** A new Home has Home and Underway, and Electrical, Tanks and Engines on a boat that reports them. Nobody has to add them.
- **Until someone changes one, they are made afresh each time they open,** so they suit what the boat has by then. The first change saves every dashboard as it stands.
- **After that a dashboard is the person's own,** and nothing changes it for them. A battery fitted next month is added by hand, or by adding Electrical again.
- **"Add a dashboard" offers an empty one, then under "Templates" every template with something to show,** each drawn as it would look on this boat.
- **Underway's chart** is the installed chart app that was used last, and Freeboard-SK, which comes with the server, when none has been.
- **Names come from the boat.** A device is called by the `name` it reports, and failing that by where it is: `electrical.batteries.house` is "House battery". A numbered one is called by its kind, with a number only when there is more than one: "Fuel tank", "Fresh water tank 2".
- **More than a dashboard holds** goes on a second, which is called by its number as any other without a name is.
- **It shares the dashboard among what it found,** in the words of [how widgets are drawn](widgets.md#a-tree-of-primitives). A template is rows and columns, each a `stack` whose children share its room by `grow`. Underway is a row of the chart, which has 2 of 3 parts, and its values. Sailing is a column of wind, then speed and heading, then depth.
- **Several of a kind share their part evenly,** in whole cells and as large as they go, up to three times the size each is by itself. One tank doesn't fill a screen. Where the rows don't come out even, the first are a cell taller.
- **What the boat doesn't report isn't drawn, and the others share its room,** as in a widget. Without a depth sounder, Underway's other values are taller. A value the boat has reported without a number yet has its widget, which shows a dash.
- **On a phone** there are no places. The widgets come in the template's order, each at the size it names, as on [any dashboard](#on-other-screens).

A drawing is the dashboard's own widgets with what the boat reports, laid out as this kind of screen shows them and shrunk. It can't be touched. An app is drawn as its icon, since running one for a picture takes too much.

What is built differs in three ways. Home comes with the first dashboard and isn't offered again. Electrical has nothing for an inverter, which has no widget. Underway's chart is one of Freeboard-SK, Binnacle and Caveman, since Signal K has no way to tell which apps are a chart.

Versions 0.1 and 0.2 saved a dashboard made from a template by the template's id in a field called `preset`, with what someone hid, moved, resized or added. Such a dashboard is still worked out from what the boat reports each time it opens, and is packed in the order someone gave it, without places. It is saved as an ordinary dashboard the first time someone changes what is on it. Naming it, moving it or changing another dashboard leaves it alone, so the engines of a boat at the dock aren't lost from it.

## Later

In the order they'd likely be built:

1. **Equipment fitted later.** Offering it on the dashboard it belongs to ("New battery found. Add it?"), or a [group that repeats a widget](widgets.md#later) for each device it finds.
2. **Changing another screen's dashboard,** such as the mast display's from the cockpit. Each screen's [name](#this-screen) is what it would be picked by.
3. **More templates,** such as a summary of the whole boat and the weather. Victron's Brief screen is the model for the first: every level on board, with power in on one side and out on the other, readable from across a cabin. See [marine displays](../research/05-marine-displays.md).
4. **Opening first.** The server has a setting for the page it opens on, and no way to change it from a UI.
5. **A dashboard that comes forward on its own,** such as Underway when the boat leaves the dock. Skip has a dashboard say which path and value bring it up.

## Open decisions

| Decision | Proposal |
| --- | --- |
| Whether 9 by 6 is the right grid | On an 11 inch tablet with the menu beside it, a cell is about 120 px wide. Not tried on a real tablet or helm display |
| How many frames keep running | Those of the last two dashboards shown. Not measured on an old tablet |
| Whether a plugin can ship a template | Not yet. A template is code, and plugins ship data |
| A layout for the whole boat when security is disabled | Leave it in the browser until someone asks. Keeping it on the server means this UI's plugin stores it |
| What admins land on | Home, like everyone else |
| Chart plotters with old browsers, such as Navico's | Not planned. They can't run the current build |
