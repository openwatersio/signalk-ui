# Home

Home is the first page the UI opens, and the one the crew uses most. It holds the boat's apps and widgets that show what the boat reports. In the stock admin UI, apps are on the Webapps page and the first page shows how busy the server is.

This page covers what Home does today. The [spec](../specs/home.md) has the design in full and what comes next.

## Apps and widgets

Apps and widgets share one grid, headed by the boat's name and what it is doing. A Home nobody has changed starts with speed, course, wind and depth, for a boat that reports them, followed by every installed app. An app opens inside the UI, with every other place still in reach.

<img src="../screenshots/home.png" alt="Home in dark colors, with widgets for an engine, a battery, solar, tanks, speed, wind, depth and course, beside two apps" width="800">

<img src="../screenshots/app.png" alt="Freeboard-SK open under a bar with Back, its name and the More menu" width="800">

The bar over an open app has Back, the app's name, and a menu with Reload and Open in new tab. On a phone the app has the rest of the screen, and that menu also leads to Data, Plugins and Settings. Notifications is the bell beside it.

To change it, hold an app or a widget, or choose Edit from the More menu. On a tablet or a laptop, things go wherever you drag them on the grid, and you make widgets and panes larger or smaller by their edges. An outline shows where something will land, and what is in the way moves aside. Empty space stays empty. When the screen is wet, touch something and use the arrows in its menu instead. Each person has their own Home, kept on the server so it follows them between devices. For someone who can only read, it stays in the browser. An admin can also save theirs for everyone, as the one people start from.

## Choosing a widget

While editing, Add lists the kinds of widget. App is the first of them. Choose an app, and whether it shows as its icon or as a pane, running on the dashboard. Typing an app's name in the search finds it directly. Each dashboard can have one icon of an app, so the same one can be on several.

Each kind of widget is shown with sample values, so you can see what you're adding. Some show a single value, and others show the main readings of one device, such as a battery or an engine. A larger size has room for more of them, and a reading in an alarm zone takes the place of one that isn't. A widget takes its name, unit, range and alarm colors from the value itself, so a change made in [Data](data.md) shows here too. When a value is in an alarm zone, its widget has the mark that alarm has in [Notifications](notifications.md), in the top right corner. Where Signal K has no range for a common value, such as how far a rudder turns, the widget starts from a usual one.

An angle to one side of the boat, such as the wind or the rudder, points to port or starboard with a chevron in place of a minus sign. A gauge draws an angle at its real size, with a dot where it points: the wind goes all the way around, and a rudder has a short arc at the stern. The range, where zero is, and whether an angle shows port and starboard can each be changed for one widget, under Advanced in its settings.

A widget shows its value's whole name where there is room, and a short one such as AWS where there isn't. Under Advanced, Name can be set to always short or always whole, for a widget that shows a single value. To call any widget something else, type a name in the same field. Clear the field and the widget names itself again.

A Graph shows a value over the last hour as a line, with its newest number. The shade around the line is how low and how high the value went, so the gusts show around the wind. Its settings add up to two more values in the same unit, drawn as quiet lines, one dashed and one dotted, and each has its name and number. The graph can go back an hour, six hours, a day or a week. Time runs to the right, or up with now at the top, and the settings show the widget both ways to choose from. An angle to one side of the boat starts with time running up, so port is on the left and starboard on the right, and a line through a tack or a gybe doesn't jump. The past comes from a plugin that keeps history, where the boat has one. On a boat that has none, or for a value the plugin doesn't keep, the line starts when the graph was first on screen. The largest size adds the times, and the names of the lines or the ends of the axis.

A Switch turns something on the boat on or off, such as a light. It can be set to any value that is true or false and that Signal K says takes a write, so a boat with no such value has nothing to choose. A touch moves the switch at once, drawn fainter until the boat reports the change. A write that fails puts it back and says why. Touching the rest of the tile opens the value in Data. A switch can't be used by someone signed in who may only read, or when nothing on the boat takes a write to its value any more. One whose value the server stopped hearing says so and still works, since a pump may have to be stopped when its sensor goes quiet: it stays where it last was, or turns off when the server doesn't say.

<img src="../screenshots/home-widgets.png" alt="The list of widgets, with an app first, then a number, a level and a gauge drawn with sample values" width="800">

The widgets are the ones that come with the UI. A plugin can't add its own yet. The [widget format](../specs/widgets.md) is the draft for that.

## Dashboards

Each dashboard is a place in the menu, with its own icon and name. On a phone the one that shows has its name in the row at the bottom: swipe the name to go to the next one, or touch it to see them all. Data, Plugins and Settings are in the menu at the left of the row, and search is at the right. Everyone starts with Home, and a boat also starts with one called Underway, and with Electrical, Tanks and Engines when it reports them. To change them, choose Edit from the More menu. Touch the name or the icon at the top to change it, and drag a dashboard in the menu, or in the list on a phone, to move it. Add has a Dashboard among its widgets, and the More menu moves or removes the dashboard you are on. Home can be changed like the rest, as long as one dashboard is left. Each dashboard has an address with its name in it, so you can save a link to it or open a helm display on it. Renaming a dashboard changes its address, and a link by the old name opens the first dashboard.

A dashboard you add can be empty, or start from a template: Underway, Electrical, Tanks, Engines or Sailing. Each template is drawn as it would look on your boat. A template fills the dashboard with what the boat reports, and what one dashboard can't hold goes on a second. Until you first change Home, the dashboards follow what the boat has, so they can't be changed until the boat's data has been read. After that they stay as you left them, and you add new equipment yourself. A dashboard you started from a template in version 0.1 or 0.2 follows the boat until you change what is on it.

<img src="../screenshots/home-dashboards.png" alt="Home being edited, with its icon and name to change at the top, and Add, Done and More beside them" width="800">

<img src="../screenshots/home-electrical.png" alt="The Electrical dashboard, with batteries, solar and a charger" width="800">

## Underway

Underway starts with speed, depth, wind and course beside a chart. The chart is the one you opened last of Freeboard-SK, Binnacle and Caveman, or the first of them you have. Without any of them, the dashboard has no chart. It works as it does on its own, and it keeps running while you look at another dashboard.

Any app can be shown on any dashboard this way. While editing a dashboard, choose Add, then App, and choose the app and Pane. For an app whose icon is on the dashboard already, touch the icon and choose Pane. Touch a pane while editing to turn it into its icon, remove it, or open its settings, where another app can take its place. A dashboard has up to four panes.

A pane is moved and resized like a widget, so two can be side by side with a third across the bottom, or one can fill the dashboard. Growing one takes space from what is beside it. Something you add goes in the largest empty space. When there is none, it goes on a new dashboard, and a message says so.

Each dashboard can have more or less space around things. While editing, choose None, Tight or Loose under Spacing in the "…" menu. With none, a chart runs to the edges of the page.

A phone, or any screen as short as a phone on its side, doesn't have room for the layout. It shows the first pane, with the widgets and the icons of the other panes beside it or in a panel. There, Move earlier and Move later in the menu change the order, which leaves larger screens as they were.

<img src="../screenshots/home-panes.png" alt="A dashboard on a tablet with a large chart, two smaller apps down the right side, and four readings along the bottom" width="800">

Each reading starts as the first of a few values the boat reports for it. Depth is below the transducer, or else below the keel or the surface. Until you first change Home, the dashboard follows the boat: when a sensor goes quiet, the next one that still reports takes its place, and the chart changes when you open another chart app. After that each widget shows the value it was saved with, which you can change in its settings.

<img src="../screenshots/home-underway.png" alt="The Underway dashboard on a tablet, with a chart over three quarters of it and speed, depth, wind and course beside it" width="800">

A tablet held upright shows the chart at the top and the readings under it. Move something there, and that arrangement is kept for upright screens alone. On a phone the chart fills the dashboard, and a panel at the bottom shows the four readings in small. A reading in an alarm zone has the same mark there, before its name. Pull the panel up, or touch it, to see the widgets. Pull it down to hide the readings and give the chart their room, which the phone remembers for each dashboard.

<img src="../screenshots/home-underway-phone.png" alt="The Underway dashboard on a phone, with the chart above a closed panel that shows speed, depth, wind and course" width="300">

The maps in these pictures are © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, with sea marks from [OpenSeaMap](https://www.openseamap.org), [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/).

A finger on the chart moves the chart. To go to another dashboard, touch its name in the menu, or swipe the name at the bottom of a phone. The button with two arrows at the top opens the chart app on its own, or lists the apps when there are several.

The chart and the widgets can all be moved, resized and removed, and more can be added.

## Background

The background can be plain, a photo you choose, or a photo that suits the weather, the light and what the boat is doing. An admin can choose one for the boat, and each person can still pick their own. The Night colors show no photo, to protect night vision. The photo is behind every page, and is blurred on those that aren't dashboards so their text stays easy to read. The bottom of a dashboard says who took the photo, with a button for the next one unless you picked one yourself. A dashboard with an app in a pane, like Freeboard, leaves both out. There are pictures of it in the [README](../../README.md#dashboards-and-widgets).

The photos come from Pexels. The boat fetches each one the first time it's needed and keeps it, so it shows without the internet after that.
