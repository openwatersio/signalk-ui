# Home

Home is the first page the UI opens, and the one the crew uses most. It holds the boat's apps and widgets that show what the boat reports. In the stock admin UI, apps are on the Webapps page and the first page shows how busy the server is.

This page covers what Home does today. The [spec](../specs/home.md) has the design in full and what comes next.

## Apps and widgets

Apps and widgets share one grid, headed by the boat's name and what it is doing. A Home nobody has changed starts with speed, course, wind and depth, for a boat that reports them, followed by every installed app. An app opens inside the UI, with the main menu still in reach.

<img src="../screenshots/home.png" alt="Home in dark colors, with widgets for an engine, a battery, solar, tanks, speed, wind, depth and course, beside two apps" width="800">

To change it, hold an app or a widget, or choose Edit Home from the More menu. Things can be dragged, or moved and removed from a menu when the screen is wet. Each person has their own Home, kept on the server so it follows them between devices. For someone who can only read, it stays in the browser. An admin can also save theirs for everyone, as the one people start from.

## Choosing a widget

Each kind of widget is shown with sample values, so you can see what you're adding. Some show a single value, and others show the main readings of one device, such as a battery or an engine. A larger size has room for more of them, and a reading in an alarm zone takes the place of one that isn't. A widget takes its name, unit, range and alarm colors from the value itself, so a change made in [Data](data.md) shows here too. Where Signal K has no range for a common value, such as how far a rudder turns, the widget starts from a usual one.

An angle to one side of the boat, such as the wind or the rudder, points to port or starboard with a chevron in place of a minus sign. A gauge draws an angle at its real size, with a dot where it points: the wind goes all the way around, and a rudder has a short arc at the stern. The range, where zero is, and whether an angle shows port and starboard can each be changed for one widget, under Advanced in its settings.

<img src="../screenshots/home-widgets.png" alt="The list of widgets, each drawn with sample values: a number, a level, a gauge and a battery" width="800">

The widgets are the ones that come with the UI. A plugin can't add its own yet. The [widget format](../specs/widgets.md) is the draft for that.

## Dashboards

Home is the first dashboard, and someone can add more, to swipe between or choose by name. The app calls them "pages" for now. A dashboard can be empty, or a ready-made one that looks at what the boat reports and lays it out: Electrical, Tanks, Engines or Sailing. Only the ones with something to show are offered. A battery added to the boat later appears on the dashboard by itself.

<img src="../screenshots/home-electrical.png" alt="The ready-made Electrical dashboard, with batteries, solar and a charger" width="800">

## Background

The background can be plain, a photo you choose, or a photo that suits the weather, the light and what the boat is doing. An admin can choose one for the boat, and each person can still pick their own. The Night colors show no photo, to protect night vision. There are pictures of it in the [README](../../README.md#dashboards-and-widgets).

The photos come from Pexels. The boat fetches each one the first time it's needed and keeps it, so it shows without the internet after that.
