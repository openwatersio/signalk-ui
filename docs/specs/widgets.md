# Widgets

A widget is a tile on [Home](home.md) that shows or controls something on the boat: a number, a gauge, a tank, a battery, a switch, a tide curve. This page is the one place that says how widgets work: what a widget is made of, how values, units and alarm colors reach it, how it is laid out, what is saved when someone adds one, how the web UI and the iOS and Android apps draw the same one, and how people and plugins make their own.

**Status: draft, built in part.** [What is built](#what-is-built) says which parts of this page exist. The rest is the design they are built toward. [Open decisions](#open-decisions) lists what isn't settled, with the research that frames each.

## What is decided

- **A widget is data that the host draws.** A definition holds no code, so it is no iframe, web component or script, on the web included. That is what lets the iOS and Android apps and a phone's home screen draw it. A plugin that has to draw for itself has its own app, which a dashboard can hold in a frame.
- **An alarm zone shows only on a value that is in it.** The value takes the zone's color, with the bar or dial that shows it, and its widget gets one mark. Where a zone begins is never drawn. The web UI and both apps do the same. See [Alarm colors](#alarm-colors).
- **The boat's units are the widget's.** A widget shows a value in the unit and with the decimals Signal K has for it, and this UI never replaces what is stored. See [Values and units](#values-and-units).
- **A template makes a ready-made dashboard,** and "template" is the only word for it. Templates are described in [home.md](home.md#templates), and work on more of them is parked.
- **Widgets are set in Roboto Flex,** in the web UI and in both apps.
- **How a plugin declares its widgets is open.** Signal K's `plotterExtensions` resource type is one of the options and isn't the chosen one. See [From a plugin](#from-a-plugin).
- **Widgets nest, in named layouts.** What a widget arranges can be values, other widgets, or groups with a layout of their own. The layouts are a short closed list, and the host keeps every size, color, position and direction. See [Layouts](#layouts) and [Widgets in a widget](#widgets-in-a-widget).
- **A compass is a ring that other fields go around,** with each arrow a field of its own. See [Compass and pointers](#compass-and-pointers).
- **Fields alone look good enough for the built-in widgets** so far.
- **A plugin can answer with a series or a drawing.** See [Ways to draw a curve](#ways-to-draw-a-curve).
- **A clock or a countdown is a custom widget.** No field shows time that runs by itself.

## Goals

1. **A widget says what to show, not how it looks.** It is a list of fields. The host lays them out, so a widget by someone with no eye for design still looks like the rest.
2. **One definition, drawn everywhere.** It holds no code that runs in the app, so the web UI, the iOS and Android apps and a phone's own home screen all draw the same one. Another Signal K app can draw it too, in its own way.
3. **One format, whoever makes it.** Our own widgets, a plugin's and one put together by hand are the same data.
4. **Bind to a path and inherit the rest.** A field takes its name, unit, range and alarm zones from the path's metadata, unless the person overrides them.
5. **The host does the work.** Subscriptions, sources, units, stale data, colors, text size and the tile's frame belong to the host.
6. **A drawing is the way out,** for something the fields can't show. It follows rules that keep it readable.

## How it fits together

| Level | Is made of | Made by |
| --- | --- | --- |
| **Field** | One thing to show, and how: a number, a level, a graph | |
| **Widget** | A list of fields, which can be [widgets and groups](#widgets-in-a-widget) too, in a [layout](#layouts) | This UI, a plugin, or a person |
| **Dashboard** | Widgets, apps and app frames, placed on a grid. See [home.md](home.md#dashboards) | A person, or a template |
| **Template** | Code that makes a dashboard from what the boat has. See [home.md](home.md#templates) | This UI |

A widget and a dashboard are saved as plain data. A template is code of this UI's own and is never saved: the dashboard it makes is.

## A widget

```json
{
  "widgets": 1,
  "id": "battery",
  "name": "Battery",
  "description": "One battery: its charge, voltage and current.",
  "icon": "battery",
  "category": "Devices",
  "device": { "title": "Battery", "each": "electrical.batteries.*", "noun": "battery" },
  "fields": [
    { "id": "charge", "show": "level", "path": "capacity.stateOfCharge", "main": true },
    { "id": "voltage", "show": "number", "path": "voltage" },
    { "id": "current", "show": "number", "path": "current" },
    { "id": "history", "show": "graph", "path": "capacity.stateOfCharge", "span": 86400 },
    { "id": "power", "show": "number", "path": "power" },
    { "id": "temperature", "show": "number", "path": "temperature" }
  ],
  "tap": {
    "expand": [
      "charge",
      { "id": "remaining", "show": "number", "path": "capacity.timeRemaining" },
      "history",
      "voltage",
      "current",
      "power",
      "temperature"
    ]
  }
}
```

| Field | Meaning |
| --- | --- |
| `widgets` | The version of this format it is written for |
| `id` | Unique within where it comes from |
| `name`, `description`, `icon`, `category` | For the list people add from. `icon` is one of the host's icon names |
| `device` | For a widget about one device: where such devices are found, with `*` for the parts of the path that tell one from another, and what one is called. The person picks the device, and each field's path is under it |
| `fields` | What it shows, most important first. See [Fields](#fields) |
| `layout` | How its fields are arranged: `default`, `stacked`, `overlay` or `equal`. Left out, it is `default`. See [Layouts](#layouts) |
| `tap` | What touching it does. See [Tapping](#tapping) |
| `content` | An address that answers with what to show, for a widget whose data isn't in paths. See [Content from a plugin](#content-from-a-plugin) |
| `requires` | Plugins or server APIs that must be present for it to be offered |
| `preview` | Sample values for each field, for the picture in the list |

### Widget ids

| Form | Comes from |
| --- | --- |
| `battery` | Built into this UI |
| `ext:<package>/<id>` | A plugin's package. The same naming as [Skip's proposal](https://github.com/halos-org/skip/issues/744) |
| None | Put together by hand. The definition is [saved in the dashboard](#a-widget-on-a-dashboard) |

## Fields

| Field | Meaning |
| --- | --- |
| `id` | Unique in the widget |
| `show` | How it is shown. See below |
| `path` | Where its value comes from. Under the device, when the widget has one. A field inside an object value is named with a JSON Pointer after a `#`: `navigation.attitude#/roll`. Left out, the person picks it |
| `title` | Its name, where the path's own won't do |
| `label` | What the value is, such as "Oil", shown with it. It is for where the unit doesn't say, as with two voltages. When one field of a widget needs a label, all but a main one have one. On a main field drawn as a bar or a dial, only a screen reader says it |
| `main` | The one thing to see at a glance. One field at most. When none says so, numbers [matter alike](#layout-belongs-to-the-host), and a widget with any other kind of field leads with its first |
| `kind` | What it measures, which narrows the paths offered when the person picks one: `speed`, `ratio`, `voltage`, `number`, `text`, `boolean` and so on |
| `suggest` | Paths offered first, with `*` for one part of a path. For a field that leaves the path to the person |
| `required` | Without it the widget shows as not set up |
| `in` | The [slot](#layouts) it goes in, where the usual one for its kind isn't right |

### What a field can show

| `show` | Is | Needs |
| --- | --- | --- |
| `number` | The value as text, with its unit | Any value |
| `level` | A bar that fills, in the color of the alarm zone its value is in | A range. Without one it is only the number, since an empty bar would read as an empty tank |
| `gauge` | A dial, in the color of the alarm zone its value is in, or a number where a dial is too small to read beside another field. An angle has its own kind of dial. See [Angles](#angles) | A range, or an angle |
| `graph` | Lines over time, past or to come. See [Graphs](#graphs) | A path, or a series |
| `compass` | A scale of a full turn that turns so the heading is at the top. See [Compass and pointers](#compass-and-pointers) | A heading |
| `pointer` | A mark at an angle, on a track of its own. See [Compass and pointers](#compass-and-pointers) | An angle, and `reference` |
| `state` | The value's alarm state, as a colored mark and its message | A path with zones |
| `text` | Words from the boat, such as a mode | Text |
| `light` | Whether something is on, as a lamp with its name | A boolean, or a number where 0 is off |
| `switch`, `slider`, `choice` | Something to set. See [Controls](#controls) | A path that can be written, which Signal K marks with `supportsPut` in its metadata |
| `button` | Something to do. See [Controls](#controls) | An action |
| `drawing` | An SVG. See [Drawings](#drawings) | A drawing |

- **The list is closed,** and each host draws a field its own way. A host that doesn't know one leaves it out and marks the widget as needing a newer app.
- **An instrument is made of several fields where they can make it,** as a wind instrument is from a number, a compass and a pointer. One that they can't make is a new entry in this list and not a special widget. Anyone's widget can then use it.

For each field with a path the host works out:

- its text, in the person's own units
- its name, from the person's choice, else `title`, else the path's `displayName`, else a name made from the path
- its range, from the person's choice, else the path's `displayScale`, else 0 to 1 for a ratio, or a full turn for an angle on a gauge. Where Signal K has no `displayScale`, the defaults in [metadata.json](../../src/data/metadata.json) can have one
- its alarm zones, the state it is in now, when it was last heard, and whether it is stale

### Angles

A gauge draws an angle at its own size: a rudder that turns 35° either way is an arc of 70°, and a wind angle is a full circle. Its zero is at the bottom for a rudder, since that is at the stern, and at the top for anything else, unless the person or the `displayScale` says otherwise. Starboard is on the right either way. An angle past the end of its range stays at the end on its own side.

A course, heading or bearing is shown in whole degrees by default. The default is in [metadata.json](../../src/data/metadata.json), by path. Decimals set on the widget come first, then those stored for the value, then a unit preference other than the one decimal Signal K's own presets give every angle. An angle with sides follows the same order.

An angle to one side of the boat shows no sign, and points to the side with a chevron beside the number. Negative is to port, as in Signal K. An angle has a side when its `displayScale` runs either side of zero, unless the person says otherwise.

### Compass and pointers

A compass, a wind instrument and a steering compass are the same few fields in the [`stacked`](#layouts) layout:

```json
{
  "widgets": 1,
  "id": "compass",
  "name": "Compass",
  "layout": "stacked",
  "fields": [
    { "id": "speed", "show": "number", "path": "environment.wind.speedApparent", "main": true },
    { "id": "heading", "show": "compass", "path": "navigation.headingTrue" },
    { "id": "wind", "show": "pointer", "path": "environment.wind.angleApparent", "reference": "bow", "points": "in" }
  ]
}
```

- **A `pointer` says what its angle is measured from.** `"reference": "bow"` is for a wind angle or a rudder, and is drawn at its own angle. `"reference": "north"` is for a course, a bearing or the set of a current, and is drawn at its value less the compass's heading. It is required, because a path doesn't say which it is, and a bearing drawn from the bow would be wrong and look right.
- **`points`** is `in` for where something comes from, such as wind, and `out` for where it goes, such as a course. Left out, it is `out`.
- **A compass is heading up.** In a stack with no compass, north is at the top.
- **True and magnetic have to match.** The settings offer the paths that match the compass first, and the check for authors warns when they don't.
- **An angle turns the short way,** from 359° to 1° through north. Someone who asked for less motion sees it jump.
- **Without a heading, the compass has no letters,** and every pointer measured from north goes. Those from the bow stay. One that kept its letters would show a direction the boat doesn't have.
- **A pointer whose value is no longer heard goes too,** since an old angle would read as a live one.
- **Pointers are told apart by shape,** and not by color alone.

### Graphs

```json
{
  "id": "wind",
  "show": "graph",
  "kind": "speed",
  "span": 3600,
  "lines": [{ "id": "apparent", "suggest": ["environment.wind.speedApparent"] }]
}
```

A graph of a path shows its past. `span` is how far back, in seconds, and an hour when left out. The person can choose 5 or 15 minutes, 1 or 8 hours, a day or a week.

- **Its own line is the one that matters.** It is solid and heaviest, with the least and the most of each stretch of time shaded around it, so the wind and its gusts are one line and not three.
- **It can have two more lines** on the same axis, which are other values and are quiet beside it: `lines` lists them, each with an `id` and, like a field, a `path` or one the person picks. The first is dashed and the second dotted, so none is told by its color. A third could not be told from them in a small tile. A line the boat doesn't report is left out. The lines share the first one's unit, so the settings offer a further line only values stored in that unit.
- **How a line looks is the host's.** A definition can't ask for a look, and a [color](#a-widgets-color) is the person's to choose. While its value is in an alarm zone, the first line has the zone's color, as a bar has. Where the zones begin isn't drawn.
- **The lines glide to each reading** in 200 milliseconds, along with the dots where they end, the scale they are drawn to and the names beside them, and rest until the next. Every number changes at once, the ones at the ends of the axis too, so none is ever a value the boat didn't report. Nothing glides when the graph is first drawn, when its history comes, when a value is heard again, when its settings or its size change, or for someone who asked for less motion.
- **A line is smooth, and never goes past the readings it joins.** It has a point about every 5 pixels, each the average of the stretches it covers, and which stretches go together depends on the time alone, so the line keeps its shape as it moves along. It crosses up to five minutes in which nothing is known, since some sensors report that seldom, but no more than a quarter of its span, and any gap no wider than one of its points. It stops at a longer one. It ends at the number the widget shows.
- **Time runs to the right, or up with now at the top.** The person can choose, and the choice holds at every size. Until they do, it runs up for an angle with sides, so that port is on the left, and in a `1x2`, which is too narrow for time to run across it. Anything else runs to the right.
- **An angle has no edge.** A line through north, or through astern, goes on without a jump. When an angle with sides has been on both sides of the bow or of astern, that is in the middle of the axis with a line through it, and port is on the left where time runs up. One that has been around by more than a turn has the whole circle as its axis, and there the line breaks where the numbers start again.
- **The past comes from the server's History API** where a provider is installed: one question for all the lines, as `GET /signalk/v2/api/history/values?paths=<path>:<method>,…&duration=<span>&resolution=<span / 120>`, asked when the widget comes on screen and again no more than once a minute. It asks for the `average`, `min` and `max` of the first line and the `average` of the others. A line of one `source` asks for `<path>:<method>|<source>`.
- **Without a provider it is what this page has seen** while the graph was on screen, and so it is for a stretch of time the provider has nothing for, and when the provider fails. It is kept for a week at most, in stretches of 30 seconds, and the last hour also in stretches of 2.5 seconds for the shorter spans, and forgotten when the page is closed or someone else signs in. Nothing is noted while the connection is down or for a value the server stopped hearing. Nothing says so on the tile: the line starts where it starts.
- **The server tells only an admin which providers it has.** Anyone else's page asks the History API, and doesn't ask every minute of a server that answers that it has none.
- **What this page has seen of an angle is averaged as a direction,** so 359° and 1° come to 0°. The History API defines the average of a path in radians the same way. The least and the most of an angle say nothing where its numbers start again, so a stretch that crosses there has no range.

A graph of something else, such as a tide to come, gets its values from [content](#content-from-a-plugin). Either way the host draws it: the lines, the axis and the units. A small tile has the lines with no axis, and a key beside the number: a piece of each further line with its name and its number. At `1x1` there is no room for the key. A `2x2` also has the times it runs between. Where time runs to the right and there are several lines, each has its name and number where it ends. Otherwise the axis has the least and the most it holds.

## Values and units

A field names a path, and the host does the rest. Nothing below is in a definition.

- **Values come over the live connection,** for the boat itself. A field shows the value the server's source priorities choose, unless the person picks one source for it.
- **The unit is the one Signal K gives for the value:** what is stored for the path, else the boat's unit preset, or the person's own. The host converts with the formula the server sends and shows the server's symbol, with two exceptions: `deg` is drawn as °, and a length of time in one of the server's duration formats has no symbol. A person can pick another unit for one widget, from those the server has for that kind of value.
- **Decimals follow the same order.** Those set on the widget come first, then those stored for the value, then the unit preset's. Where nobody chose, [metadata.json](../../src/data/metadata.json) has a default for some values. The one decimal that Signal K's own presets give every angle doesn't count as a choice, so a course is in whole degrees. See [Angles](#angles).
- **Name, range and zones come from the path's metadata,** and a change made to a value in Data shows in every widget of it. The person's choice for one widget wins over the metadata, for that widget only. Our own defaults fill only what nobody has set: a usual range for a common value, such as an engine's revolutions, is in [metadata.json](../../src/data/metadata.json), from [what instruments show](../research/widgets-and-dashboards/gauge-ranges.md).
- **A value the server has stopped hearing shows a dash,** since the server sends no value for it. The tile is dimmed once every value it shows has gone quiet. A switch says "Not heard lately" and stays where it last was, as [every control](#every-control) does.
- **A path the boat doesn't report** shows a dash in a widget for one value, and keeps its place for when it comes back. In a widget for a device it is [left out](#layout-belongs-to-the-host).
- **A value worked out from others comes from the server.** A plugin publishes a path with the answer, such as time to empty for a tank, and a field shows it. Every app and every device then sees the same number. A definition has no expressions.

### Alarm colors

- **A value in an alarm zone is drawn in the zone's color,** and so is the bar or dial that shows it. Outside every zone it has the usual color.
- **Its widget has the zone's mark in the top right corner:** the shape Notifications has for that level, so the level isn't told by color alone. A widget with several values has one mark, for the most serious. The mark takes its room from the name, so no number shrinks or moves to make way for it.
- **Where a zone begins is not drawn** on a bar or a dial. A limit is set where someone wants to be told, so a mark that is always there is noise.
- **A part of a whole is colored for whichever is in a zone,** the part or the whole.
- **A screen reader says the level and what the zone says.**
- **The person can turn it off for one value** of one widget, with `ignoreZones`. The value then keeps its usual color and the widget has no mark for it.
- **The closed panel on a phone** has the mark before the value's name.

The same rules are in the [design guidelines](../design/README.md), and the apps' colors for them are in the [native design system](../native/design-system.md).

## Layout belongs to the host

A widget has no rows, columns, alignment, colors or text sizes. It lists its fields in order of importance, can name a [layout](#layouts) for them, and each host decides how they look at each size. That is what lets a phone's home screen and another app draw the same definition. The host fits as many fields as stay readable in the room the tile has, in the order the widget lists them. The main field gets at least as much room as any other. Where they don't all fit, a field in an alarm zone takes the place of one that isn't, the most serious first.

The rest of this section is the `default` layout, except where it says otherwise. The frame, the typeface and the colors are the same in every layout.

A tile can be any rectangle of cells. These are the sizes offered first, and the ones a layout is designed at. Any other gets the nearest of these that fits in it, stretched to fill.

| Size | Shows |
| --- | --- |
| `1x1`, `1x2` | The main field and one more. In a tall one, such as a `1x2`, a level stands upright over its number |
| `2x1` | The main field and two more |
| `4x1`, `1x4` | A strip: the main field, and as many more as fit along it |
| `2x2` | The main field large, and up to four more |
| `4x2`, `4x4` | A graph at full width, or more fields |
| Expanded | Everything |

- **Sizes come from the fields.** Those offered first are where a widget shows more than at the one before. Dragging a corner reaches the rest, down to the smallest the main field can be read at. A widget doesn't list its own, except the built-in ones, which [do for now](#versions).
- **What the boat doesn't report is left out,** and the next field takes its place, the main one's too. A battery with no temperature has no gap where it would be, and one that reports only its voltage shows that large.
- **Numbers with no main one among them are equals,** as a charger's voltage and current are. Each is as large as a main number, side by side where the tile is wide, each centered in its part, and under each other elsewhere, with their digits ending on one line. Two fit at `1x1` and `2x1`, three at `1x2` and four at `2x2`.
- **The tile decides the sizes.** The main number's size follows from the tile's width and height, and not from the widget, so two widgets in tiles of one shape match. A number that is longer than its tile is wide is smaller, and so is one in a dial, which is a little over a quarter of the dial's width. A number alone in its tile is about a third larger.
- **A tile is stacked or wide.** One that is more than 1.6 times as wide as it is tall is wide, if it is at least 140 px wide. Both are measured inside, without the name.
- **Stacked, the main field is on top and centered,** with its bar, dial or graph. The other fields are a row under it, each centered in an equal part of the tile's width, with its label under it. Where a tile is too narrow for four across, they are in two rows of two.
- **Wide, the main field is at the left edge and the others are a stack at the right edge.** Their digits end on one line and their units start on one. Labels are before them, or under each where the tile is too narrow for that. Two fill the main number's height, with the second standing on its line. A bar runs the full width under both. A graph has the place of the stack.
- **A bar always reaches both sides of the tile,** except at a size that has room for one other field, in a tile that is more than 1.4 times as tall as it is wide, and 130 px tall, where it stands up.
- **A dial has its unit under its number,** and the numbers at the ends of its range where it is large enough to read them.
- **The other fields share one text size,** about a third of the main number's, and at least 14 px where that fits. In a row it is also held to what four across leave room for. Where a tile is too short for all of them, the last is left out, and the ones in an alarm zone are left out last. Equals are all drawn, and so are a graph's lines.
- **Numbers keep their place as they change.** Each has the room of the longest it has been in the last minute, and its digits end at a fixed place in it. For a large number that room is at most one digit more than it has now. A number also keeps the most decimals it had in that minute, and zero has no sign. In a row, one that gains a digit moves none of the others. The [design guidelines](../design/README.md#numbers-that-change) have the reasons.
- **Gaps follow from the main number,** and are measured from the digits.
- **A unit grows with its number.** After a main number it is a little under half its size, and after another a quarter of the main one's, as a label is. None is smaller than 12 px, except in a tile too small for that. The name stays 12 px.
- **The iOS and Android apps don't follow these layouts yet.** They size each number to the room it has, draw every unit at 12 px, put a word beside its number, and hold a number's size for half a minute. A tank there also has its capacity.
- **The tile's frame is the host's:** background, corners, padding, the name at the top, and the stale and not-set-up states.
- **Widgets are set in [Roboto Flex](https://fonts.google.com/specimen/Roboto+Flex),** at a heavier weight for values than for names. Its shapes are plain, with a 1 that has no foot and an open 6 and 9. [Typefaces](../research/appearance/typefaces.md) compares it with others. Digits are tabular, so one that changes doesn't move the others. The rest of the UI keeps its own typeface.
- **Colors are the host's,** so a widget follows light, dark and night colors, and a one-color lock screen. A person can [pick one](#a-widgets-color) for a widget on their dashboard.

This is the strict end, on purpose. Loosening it later breaks nothing, and tightening it would break every widget already made. A named layout is as far as it is loosened.

### Layouts

| `layout` | Arranges | Holds |
| --- | --- | --- |
| `default` | The main field large, and the rest beside or under it | Values |
| `stacked` | From the center outward: a number, then rings and pointers around it | Values |
| `overlay` | A number over a graph | Values |
| `equal` | Every part in the same room. See [Panels](#panels) | Values, widgets and groups |
| `grid` | Each part where a person put it. Only a [dashboard](home.md#the-grid) has it, and nobody writes it in a definition | Widgets, groups and apps |

- **A layout is a name and nothing else.** There are no sizes, angles, directions or colors in it.
- **A field finds its own place,** or slot, from what it is. `in` is for the few that could go in more than one.

| Layout | Slot | Takes |
| --- | --- | --- |
| `stacked` | `center` | One `number`, `text` or `state` |
| | `ring` | `gauge`, `level`, `compass` and `pointer` |
| | `beside` | `number`, `text` and `state` |
| `overlay` | `behind` | One `graph` |
| | `front` | `number`, `text` and `state` |
| `equal` | The parts | Any value but `graph` and `drawing`, a widget, or a group |

- **What a layout has no slot for is refused** by the [check for authors](#checking-before-shipping), such as a switch in `stacked`. A host that meets one leaves the field out and says so.
- **In `stacked`, one order says two things:** the first field is nearest the center and the most important. Where those differ, `main` marks the important one, and it is kept at small sizes wherever it is in the list. Victron's rings, with the battery outermost, need it on the battery.
- **Rings are dropped from the outside** where a tile has no room for them, and a field in an alarm zone takes the place of one that isn't, as in `default`.
- **One gauge in a stack is the usual dial. Two or more start at the top** and run three quarters of the way around, so they can be compared. Their names and values are in the quarter left open.
- **Changing a widget's layout loses no value.** Where a slot can't draw a value as it is, the value is a number.

[Layouts for composing a widget](../research/widgets-and-dashboards/widget-layouts.md) has pictures of each, how much fits at each size to start from, and the alternatives.

### Widgets in a widget

A field can be one of three things:

| A field is | Written as |
| --- | --- |
| **A value** | `show`, with a `path` |
| **A widget** | `widget`, the id of a definition, with the `root`, `paths` and `options` that [a dashboard saves](#a-widget-on-a-dashboard) for one |
| **A group** | `layout` and `fields` of its own |

A row of tanks that ends in a column of switches:

```json
{
  "widgets": 1,
  "id": "tanks-and-switches",
  "name": "Tanks and switches",
  "layout": "equal",
  "fields": [
    { "id": "fuel", "widget": "tank", "root": "tanks.fuel.0" },
    { "id": "water", "widget": "tank", "root": "tanks.freshWater.0" },
    {
      "id": "switches",
      "layout": "equal",
      "fields": [
        { "id": "pump", "show": "switch", "path": "electrical.switches.pump.state" },
        { "id": "lights", "show": "switch", "path": "electrical.switches.lights.state" }
      ]
    }
  ]
}
```

- **In a tile, only `equal` holds widgets and groups.** A tank inside a compass can't be read.
- **A group is one tile with one frame.** Its parts have no background, border or corners, and the space between them tells them apart. Each has its own name, alarm color, tap and age. The group's own name is its `title`, and is left out unless it has one.
- **The space between the parts does nothing when touched,** so a near miss on a switch opens nothing.
- **Its smallest size comes from its parts.** Each knows the least room it can be read or touched in, and a size that doesn't fit them all isn't offered. On a phone, a group of widgets mostly takes the full width.
- **Three layouts deep is the limit:** a group, a group in it, and a widget in that.
- **A widget can't contain itself,** by way of others either. The check for authors refuses it, and a host draws the inner one as a placeholder.
- **A dashboard is the outermost widget,** with `grid` as its layout and its `items` as the fields. [What is saved](home.md#what-is-saved) for one already has that shape and doesn't change.

### Panels

A panel of switches has no main field, and leaving out the sixth would be wrong. With `"layout": "equal"`:

- **Every part gets the same room.** The host picks a row, a column or an even grid from the shape of the tile. Nobody else can, because the same widget is a row in a wide tile and two by two in a square one.
- **None is left out.** The smallest size is the one that fits them all, and adding a part to a tile that is full makes it larger, or asks for a larger place.
- **A part the boat doesn't report keeps its place,** with a dash, so a switch is always where the hand expects it.

It suits a list of alarm states and a row of small readings as well as switches.

### A widget's color

People tell tiles apart by color: blue for depth, purple for fuel. A person can give a widget one of the host's colors: blue, teal, green, purple, pink or gray. Left alone it has the usual one.

- **It colors the data,** meaning the main value and its bar, dial or line. The rest of the tile stays as it is.
- **An alarm's color always wins.** Yellow, orange and red aren't offered, since they already mean something.
- **Each has a shade for light and for dark,** picked to be read in sunlight. The Night colors keep only red, so there every widget has the usual one, and a tile's name is what tells it apart.
- **It is the person's to choose.** A definition can't set one.

## Content from a plugin

Some widgets show what isn't in a path: a tide curve, a forecast, a list of what is due for maintenance. The plugin answers for those. The widget names an address on the boat's server, and the host asks it for what to show:

```json
{
  "widgets": 1,
  "id": "tide",
  "name": "Tide",
  "icon": "waves",
  "content": { "get": "/signalk/v2/api/tides/widget" },
  "fields": [
    { "id": "height", "show": "number", "main": true },
    { "id": "next", "show": "text", "title": "Next" },
    { "id": "curve", "show": "graph" }
  ],
  "tap": { "open": "signalk-tides" }
}
```

The answer has something for each field, by its id:

```json
{
  "until": "2026-12-24T18:10:00Z",
  "fields": {
    "height": { "value": 1.24, "units": "m" },
    "next": { "text": "High at 4:52 PM" },
    "curve": {
      "units": "m",
      "series": [["2026-12-24T06:00:00Z", 0.31], ["2026-12-24T06:10:00Z", 0.36]],
      "marks": [{ "at": "2026-12-24T16:52:00Z", "text": "High" }]
    }
  }
}
```

- **The plugin answers with data, a drawing, or both.** A `drawing` field gets `{ "svg": "<svg …>" }`, checked against the [same rules](#rules-for-a-drawing) as one in a package, each time.
- **It can fill any field that only shows something:** `number`, `level`, `gauge`, `graph`, `state`, `text`, `light` and `drawing`. With a `value` can go the `range` a level or gauge is drawn against, as `{ "lower": 0, "upper": 3 }`, and `zones`, in the shape a path's have. A level or gauge without a range is shown as a number, and a `state` without zones shows nothing.
- **A control always has a path or an action of its own** in the definition, so what it can change is known before the widget is added.
- **The host decides when to ask:** when the widget comes on screen, and when `until` has passed. It asks again no more than once a minute.
- **The question carries** the size of the tile and the person's choices, so an answer can fit both. It doesn't carry the colors, because an answer never names one.
- **It is a plain read** from an address under `/signalk/` on the boat's own server, as the person signed in. It changes nothing on the boat.
- **When it fails,** the last answer stays with its age, and with none the widget says that the plugin didn't answer.
- **A field can have a path instead,** so one widget can mix live values with a plugin's answer.

### Ways to draw a curve

| Way | Draws | Follows units, night and text size | On native and a phone's home screen | For the author |
| --- | --- | --- | --- | --- |
| **The plugin answers with a series** and the host draws it | The host | Yes, all | Yes | A list of times and values |
| **The plugin answers with an SVG** | The plugin, on the server | Colors yes. Units and text only as far as the author takes care | Yes, as shapes. Each host needs the same SVG subset | Drawing code, tried at each size and in each look |
| **Code from the plugin draws in the app,** as a script or a web component | The plugin, in the app | Only if handed them | No. A phone's home screen runs no code, and Apple bars downloading code that changes an app | Drawing code, and a sandbox to run it in |

**Decided: the first two, through one address.** A series is the answer for anything over time. An SVG is there for a shape of the plugin's own.

**Decided: a plugin's widget never runs its own code in the app,** as a script or a web component, on the web included. One that did would be missing from the iOS and Android apps and from every phone's home screen. A plugin that needs to draw for itself has its own app, which a dashboard can hold in a frame. A widget that is itself a web page in a frame is a [last resort](#later).

## Drawings

A `drawing` field is for what no other field can show. It comes from one of two places:

- **In the package,** as a fixed drawing whose parts are moved and colored by live values, such as a rudder or a sail plan.
- **From the plugin's [content](#content-from-a-plugin),** drawn on the server for the moment.

A fixed one says what moves:

```json
{
  "id": "rudder",
  "show": "drawing",
  "path": "steering.rudderAngle",
  "src": "rudder.svg",
  "bindings": [
    { "target": "needle", "set": "rotate", "from": [-0.61, 0.61], "to": [-35, 35] },
    { "target": "needle", "set": "fill", "map": "zone" }
  ]
}
```

- **`target`** is the `id` of an element in the drawing.
- **`set`** is one of `text`, `rotate`, `translate-x`, `translate-y`, `scale`, `fill`, `stroke`, `opacity`, `visible` and `dash`, where `dash` draws part of a stroke's length for an arc that fills.
- **`from` and `to`** map the value's range in SI to the property's range. `map: "zone"` gives the color of the zone the value is in, and `map: "scale"` uses the field's own range as `from`. `value` names another field than the drawing's own.
- **`ease`**, in milliseconds, moves to a new value smoothly. The drawing holds no animation of its own.

### Rules for a drawing

The host refuses a drawing that breaks one of these:

- **Elements:** `svg`, `g`, `defs`, `path`, `rect`, `circle`, `ellipse`, `line`, `polyline`, `polygon`, `text`, `tspan`, `linearGradient`, `radialGradient`, `stop`, `clipPath`, and `use` of a local `#id`.
- **Nothing else:** no `script`, `foreignObject`, `style`, event attributes, animation, filters, masks, images, or reference that isn't a local `#id`.
- **Colors are roles,** written as `var(--widget-accent)` and the like, or `currentColor`: `text`, `muted`, `accent`, and the alarm colors `nominal`, `alert`, `warn`, `alarm` and `emergency`. A fixed color is refused, since it would glare at night.
- **A `viewBox`,** and no fixed width or height.

The subset starts from the [SVG Native](https://svgwg.org/specs/svg-native/) profile. The drawing is parsed against this list and built from the result, in the browser and in a native app alike.

### Checking before shipping

Authors get a command that checks a widget as the host would, and draws it at every size in light, dark and night. It also warns about what a rule can't settle:

- text too small to read at the smallest size it shows at
- lines too thin
- an alarm told by color alone
- the main value written into the drawing, where it can't follow the person's text size
- a drawing that a `graph` or `gauge` would do as well

The host refuses only what breaks a rule. A warning is the author's to weigh.

## Tapping

What touching a widget does is set by whoever makes it, and the person who has it on a dashboard can change it.

| `tap` | Does |
| --- | --- |
| `{ "expand": [ … ] }` | Opens a larger view with these fields, by id or written out as in `fields` |
| `{ "expand": "<widget id>" }` | Opens another widget as the larger view |
| `{ "open": "<app>" }` | Opens an app, or a page of one |
| `{ "data": true }` | Opens the main field's value in Data |
| Left out | Opens a larger view of every field the widget has |

- **The larger view opens over the dashboard,** and closing it leaves the dashboard as it was. On a phone it slides up from the bottom.
- **It is drawn like any widget.** It has room for what the tile leaves out, such as graphs.
- **It always links to each value in Data,** and to the plugin's app where there is one, so neither has to be the tap.
- **A [control](#controls) works where it is touched.** The rest of the tile does what `tap` says.

## Controls

A widget changes the boat only through these, which the host draws and carries out:

| `show` | Is | Writes |
| --- | --- | --- |
| `switch` | On or off | `true` and `false`, or the two values in `values`, such as `[0, 1]` |
| `slider` | A level that is dragged, such as a dimmer | A number in the field's range, in steps of `step` |
| `choice` | One of a few, such as Off, On and Auto | The value of the one touched. The list is the path's `possibleValues`, or `choices` in the field |
| `button` | Something that is done once, or for as long as it is held | What its `action` says |

A path that is only read needs no control: `light` shows whether something is on, and can't be touched.

```json
[
  { "id": "cabin", "show": "slider", "path": "electrical.switches.cabin.dimmingLevel", "step": 0.05 },
  { "id": "pump", "show": "choice", "path": "electrical.switches.bilge.mode",
    "choices": [{ "value": "off", "title": "Off" }, { "value": "auto", "title": "Auto" }] },
  { "id": "horn", "show": "button", "title": "Horn",
    "action": { "hold": "electrical.switches.horn.state", "value": true, "release": false } }
]
```

### What a button does

| `action` | Does |
| --- | --- |
| `{ "put": "<path>", "value": … }` | Writes a value once |
| `{ "hold": "<path>", "value": …, "release": … }` | Writes `value` when it is pressed and again every half second while it is held, and `release` when it is let go |
| `{ "call": "<address>", "method": "POST", "body": … }` | Calls one of the server's APIs, or a plugin's, for what isn't a path: skipping to the next waypoint, changing an autopilot's heading by a degree. `method` is `POST`, `PUT` or `DELETE` |
| `{ "open": "<address>" }` | Opens an app or page |

- **A `call` goes only to an address under `/signalk/`** on the boat's own server, as the person signed in, so it can do nothing they couldn't.
- **Letting go always counts.** A finger that slides off, a call that covers the screen or going to another dashboard is the same as letting go.
- **A lost connection can't send the release,** so what is on the other end has to stop by itself when the writes stop coming. A held button works only where the path's metadata says that it does, and how soon. Anywhere else it is drawn as off and says why. Signal K has no field for this, so held buttons wait for [one](#when-the-writes-stop).

### When the writes stop

This is a proposal for Signal K, which has to agree to it and to the field's name before held buttons are built. A path's metadata says how many seconds the equipment runs without another write. The plugin that carries out the writes sets it, and turns the equipment off when that time is up.

Signal K is discussing a related idea in [RFC 3456](https://github.com/SignalK/signalk-server/issues/3456): whoever sends a reading can say how long it stays valid, as a `ttl`. That is about readings, and nothing in it is decided. Three of the rules suggested there fit a held write too:

- **The time is a length, counted from when the write arrives.** Clocks that disagree then don't matter.
- **The end that acts sets the limit.** An app can't ask for longer.
- **A late write must not bring back what is over.** The app has to see to that. The plugin gets only a value, so it can't tell a late repeat from a new press, and can't turn one away. The app sends the writes of one press over one connection, in order, and nothing after the release. Once a write fails or the connection drops, that press is over, and the app sends no more until someone presses again.

A `ttl` can't do the job by itself:

- **On the reading, it stops nothing.** When a reading expires, the server clears the value and marks it stale. The equipment runs on. `timeout` in the metadata is also about the reading.
- **On the write, it doesn't reach the plugin.** The server hands a plugin [only the vessel, the path and the value](https://github.com/SignalK/signalk-server/blob/v2.38.2/src/put.ts). If it passed on a `ttl`, a plugin that doesn't know about it would ignore it and leave the equipment on. An app has to know before the first write that the equipment stops, and the metadata is where it can look.

### Every control

- **It answers a touch at once, and settles on what the boat reports.** A touch moves it straight away, drawn fainter until the path reports what was asked. A write that fails, or one the boat never confirms, puts it back, and a failure says why. A screen reader is told what the boat reports throughout.
- **It can ask first,** with `"confirm": "Raise the anchor?"`. The host can ask on its own as well, and the widget can't turn that off. A held button doesn't ask, since holding it is the deliberate part.
- **It is off when the person can't write.** One whose value is stale still works, and says that it doesn't know what is on, because a pump may have to be stopped when its sensor has gone quiet. Signal K says what a value last was when it stops hearing it, and the switch stays there. Where it doesn't say, the switch is drawn at neither side and a touch turns it off.
- **It keeps its own touches.** Dragging a slider doesn't scroll the dashboard. A slider writes when it is let go, or as it moves with `"live": true`, five times a second at most.
- **A widget from a file or a plugin says what it changes** before it is added: each path and address its controls write to.

## Widgets on Home

Widgets sit in the same grid as the apps, and are added, moved and removed the same way. [home.md](home.md) has the grid, dashboards and what editing does.

- **Adding one.** Add opens a list with a picture of each widget, drawn with sample values at one shared size. The one that is chosen is then given a value from a list of what the boat reports, which can be searched. It joins Home when its settings are saved.
- **An app is a widget too,** to the people who use it: the first in the list, and also found there by its own name. Its settings choose the app, and Icon or Pane in place of a size. A pane is an [app frame](home.md#app-frames). To whoever writes widgets it is not one, since it runs code. It is saved as an item of its own kind, and no plugin can define one.
- **Settings.** The top of the settings shows the widget at every size it comes in, with the chosen one marked, and each follows the other settings as they change. Each widget has a value. Under "Advanced" are its name, its value's source, unit and range, whether an angle shows port and starboard and where its zero is, whether it takes the color and mark of an alarm zone it is in, and decimal places. Anything left alone follows the value's own settings in Data.
- **A level or gauge needs a range to draw against:** the value's own, 0 to 100% for a ratio, the usual one for a common value, a full turn for an angle on a gauge, or one set in the widget. Where there is none, the settings open at Range and say so.
- **A graph has more to set.** "Add value" adds a line, each with a button that removes it, and offers the values in the first one's unit that the graph doesn't have. "Time range" is how far back it goes. "Orientation" shows the widget both ways, to pick the one it is drawn in.
- **Names.** Left alone, a widget's name stays on one line. [A widget on a dashboard](#a-widget-on-a-dashboard) has the rule, under `label`.
- **Sizes.** On a phone a widget is one cell, two wide, two tall or two by two, from the sizes its definition has. Larger screens have [a grid of their own](home.md#the-grid), where a widget is any number of cells.
- **Touching one** opens its value in Data, except on a switch's own switch, which turns the thing on or off. While editing it opens a menu with Settings, the sizes on a phone, and the same moves an app has.

## Making one by hand

"New widget" starts with an empty tile and a list to add fields to: pick a value, pick how to show it, and put the fields in order. The tile is drawn at each size as it is built, and the first field is the main one until another is chosen.

What is made is a definition in the format above. A battery built by hand is the same data as the one that ships with this UI, and either could be a plugin's.

- **A definition made by hand is saved in the dashboard that has it,** so anyone who can change their Home can make one. The boat's own storage can be written only by an admin.
- **It can be copied** to another dashboard, and saved to a file and brought in from one.
- **Any widget can be the starting point.** "Change fields" on a built-in or a plugin's widget copies its definition into the dashboard. It then stops following the original, and says so first.

## A widget on a dashboard

```json
{
  "type": "widget",
  "id": "9ff7ae6b",
  "places": { "8x6": [6, 0, 2, 3] },
  "size": "2x2",
  "widget": "battery",
  "root": "electrical.batteries.house",
  "paths": { "voltage": { "path": "electrical.batteries.house.voltage", "unit": "V" } },
  "options": { "label": "House" }
}
```

| Field | Meaning |
| --- | --- |
| `id` | Unique on the boat |
| `places`, `size` | Where it is on the dashboard, and how large it is on a phone. See [what is saved](home.md#what-is-saved) |
| `widget` | The definition's id, for one built in or a plugin's |
| `definition` | The definition itself, for one made by hand, in place of `widget` |
| `root` | The device it is about |
| `paths` | What the person chose for a field, by the field's id: `{ path, source?, unit?, scale?, zero?, sides?, ignoreZones? }` |
| `options` | What else the person changed: `label` and `name`, `decimals`, `color`, and `tap` |

- **Only choices are saved.** Defaults stay with the definition, so a better default reaches every widget that never changed it.
- **Paths are relative to the boat itself,** with no `self.` in front.
- **`source`** is left out to follow the server's priorities, or names one `$source`.
- **`unit`, `scale`, `zero`, `sides` and `ignoreZones`** are left out to follow the path's metadata. `scale` is `{ lower, upper }` in SI. `sides` shows an angle as port and starboard or with its sign. `ignoreZones` leaves the value in its usual color with no mark, whatever zone it is in.
- **`label`** is a name written by hand. `name` is `short` or `full`, and left out the host shows the longest name that fits on one line. A name set to `full` may take a second line. When none does, the short one is cut at the end. A device's name is cut before its last word instead, where that word fits and isn't the kind of device. The short name is the value's `shortName`, then the usual instrument abbreviation, such as AWS.
- **One whose definition is missing** keeps everything it has and shows a placeholder naming it. Nothing is dropped on save.

## From a plugin

A plugin ships its definitions as data, with any drawings they use, and the host reads them from the boat's server. Each is offered in the list people add from, under the plugin's name. None of this is built.

- **The format is the same as ours.** A plugin's widget is a list of fields like any built-in one, with `ext:<package>/<id>` as its [id](#widget-ids).
- **What isn't in a path comes from [content](#content-from-a-plugin):** an address of the plugin's that answers with values, a series or a drawing.
- **It runs no code in the app.** See [what is decided](#what-is-decided).
- **It says what it changes** before it is added: each path and address its controls write to.
- **A definition that breaks the format isn't offered,** and its plugin's page says why.
- **Another Signal K app can draw the same definitions.** Nothing a plugin provides should need this UI.

Where a plugin declares its widgets is not settled. These are the ways there are. The [UI host proposal](../proposals/ui-host.md#widgets) shows how the last would look, with the definition as a property of the widget's entry, and doesn't settle it:

| Way | For | Against |
| --- | --- | --- |
| A file named in the plugin's `package.json` | Read without running the plugin | The server lists and serves only packages that are webapps |
| A resource type of its own, which the plugin registers | Works for any plugin that is turned on, with no change to the server | The plugin has to register it, so it must be running |
| Signal K's `plotterExtensions` resource type, with a kind of widget beside its `iframe` one | A place plugins already declare things for a chart | Made for web pages in frames on a chart plotter. Whether it suits widgets that a host draws is in doubt |

[Widgets](../research/widgets-and-dashboards/widget-formats.md) has how KIP, Skip and Freeboard-SK define theirs, and [widget platforms](../research/widgets-and-dashboards/widget-platforms.md) has how other dashboards let third parties add one and what it cost them.

## On the web, iOS and Android

One definition is drawn by three hosts: the web UI, the iOS app and the Android app. Each draws it with its own code and its platform's own controls, and all three show the same values in the same order.

| What is shared | Where it is | How an app gets it |
| --- | --- | --- |
| The built-in definitions | [src/widgets/builtin](../../src/widgets/builtin), one file each, with [index.json](../../src/widgets/builtin/index.json) for their order | Copied to `contract/widgets` in each app when its pin moves, by `node scripts/native.mjs pin ios` or `pin android`. `npm run tokens` then makes the app's own list from the copy |
| The format | [widget.schema.json](../../src/widgets/widget.schema.json) | Beside them, as `schema.json` |
| Which values a widget draws at a size | [widgets.json](../../test/contract/widgets.json) | Beside them, as `cases.json`. All three run the same cases |
| Colors, the alarm colors among them | [design/tokens.json](../../design/tokens.json) | Copied with the pin as `contract/tokens.json`, from which each app generates its own |
| The typeface | Roboto Flex | Bundled in each app |

- **The cases say which values are drawn, and not how.** Each has a widget, a size, what the boat reports and which alarm zones values are in, and then every value that must be drawn, in order, with the one that leads. How a value looks is each host's.
- **A switch is the platform's own:** the web UI's switch, the system's `Toggle` on iOS, and Material's `Switch` on Android. Everything else in a tile is the app's own drawing.
- **An app pins the web commit it matches** in `upstream.lock.json`, and its copy of the definitions and cases is from that commit. The [native plan](../native/PLAN.md#one-contract) has the rest of what the apps share with the web.
- **The apps show widgets among the apps on Home,** in four columns on a phone at the usual text sizes, fewer at the largest and more on a wider screen. Each dashboard is a place in the menu, and arranging them comes next in the [native plan](../native/PLAN.md#stages).
- **Any other Signal K app can pass the same cases,** and then it draws the format too.

## On a phone's home screen

Every widget can also go on the home screen of an iPhone, iPad or Android device with the app installed. The app has one kind of system widget for each size. Its settings choose the boat and which of the person's widgets to show, because iOS can't be given new kinds without an update to the app.

| | On Home | On a phone's home screen |
| --- | --- | --- |
| **Updates** | Live | When the system allows: iOS reloads a widget that is viewed often about 40 to 70 times a day, and Android's own schedule is at most every 30 minutes, though an app can push more |
| **Reaches the boat** | While the UI is connected | Only where the phone can reach the boat, so aboard, or through a VPN or public address |
| **Shows its age** | When a value is stale | Always |
| **Tap** | What `tap` says | The app opens at the same place |
| **Controls** | Work where they are touched | Through the system's own buttons and switches, with a confirmation where the widget asks for one |
| **Colors** | Light, dark and night | The system's too, down to one color |

- `2x2`, `4x2` and `4x4` are the small, medium and large sizes on iOS. `1x1` and `2x1` go on the lock screen. A widget of another size on a dashboard is drawn at the nearest of these.
- Sliders and held buttons don't work there, because the system allows only a touch. A slider shows its level, and a held button opens the app.
- An old value is drawn as old. A battery that read 82% yesterday must not look like 82% now.
- An app frame can't be a system widget, since it is a web page.

## A tree of primitives

This is how the host's own layouts are written, inside this UI. It isn't part of the format a plugin or a person writes.

A node is `{ "is": "<primitive>", … }`, and a layout can be a list of alternatives, each for some `sizes`, of which the first that matches is drawn.

| Primitive | Shows | Main fields |
| --- | --- | --- |
| `stack` | Children in a column or row | `direction`, `align`, `children` |
| `value` | A number in `figures` | `value`, `label` |
| `figures` | A widget's numbers, with the bar, dial or graph of the first, placed together by [compose.ts](../../src/widgets/compose.ts) | `show` of `number`, `level`, `gauge` or `graph` for the first number, or `alike` when none is the main one, and `children`, each a `value`. For a graph, also what `graph` has, and `hasKeys` |
| `label` | Small text | `text` |
| `icon` | One of the host's icons | `name`, `color` |
| `state` | The slot's zone as a colored mark and its message | `value` |
| `graph` | A slot's past as a line, with other slots' on the same axis | `value`, `lines`, `span`, `direction` |
| `keys` | A piece of each further line of a graph, with its name and its number | `value`, `lines` |

In a stack, a `stack`, `value`, `figures`, `switch` or `graph` shares the room there is, and words and marks take what they need. `grow` sets a node's share. A node whose slot the boat doesn't report isn't drawn, and neither is a stack with nothing left in it but words.

### Operations

A field of a node can hold one of these in place of a value. There is no expression language.

| Operation | Gives |
| --- | --- |
| `{ "slot": "a" }` | The slot's formatted text. With `"raw": true`, its SI value |
| `{ "option": "label" }` | An option's value |
| `{ "slot": "a", "from": [0, 1], "to": [0, 100] }` | The value mapped from one range to another, held to its ends |
| `{ "slot": "a", "map": "zone" }` | The color role of the slot's zone |
| `{ "slot": "a", "above": 5 }`, `below`, `equals` | True or false |
| `{ "when": <true or false>, "then": x, "else": y }` | One of two values |
| `{ "join": [x, " of ", y] }` | Text put together |

**A widget that needs to work something out gets it from the server.** A plugin publishes a path with the answer, such as time to empty for a tank, and a field shows it. Every app and every device then sees the same number.

## Versions

- The format has a version of its own, apart from any app's or any other format's. `widgets` in a definition is the one it needs. A host that is older says so on the tile and draws what it can.
- **Version 1 is open until a host first accepts a definition from a plugin or a person,** and closes on that day. Until then, what is added joins version 1.
- After that, a new `show`, a new property that can be bound or a new kind of field raises the version. A new `layout` doesn't.
- A host that meets a `layout` it doesn't know draws the values in it as `default`. It leaves out a `show`, a widget or a group that it can't draw. Either way the tile says that it needs a newer version.
- The format has a JSON Schema, [widget.schema.json](../../src/widgets/widget.schema.json). It describes version 1 as it is built, which is less than this page sets out: the examples here use `text`, `icon` and `tap`, which no host draws. It lets a definition say more than a version knows, and holds one written for a later version only to what every version has, so an older host doesn't refuse the whole widget.
- A built-in widget also lists its `sizes` and `defaultSize`, which a widget from a plugin or a person doesn't.
- The built-in definitions and the cases every host passes are in [On the web, iOS and Android](#on-the-web-ios-and-android).

## What is built

- **Eleven built-in widgets,** each a file in [src/widgets/builtin](../../src/widgets/builtin): `number`, `bar`, `gauge`, `switch`, `graph`, `battery`, `tank`, `engine`, `solar-charger`, `charger` and `alternator`. Each is a list of `number`, `level`, `gauge`, `switch` and `graph` fields.
- **The layouts for them,** which [fields.ts](../../src/widgets/fields.ts) writes as a [tree](#a-tree-of-primitives), at the sizes `1x1` to `2x2`.
- **Values, units and alarm colors** as [above](#values-and-units).
- **Adding one, its settings and its sizes** on Home. See [Widgets on Home](#widgets-on-home).
- **A tap** opens the first value the widget draws in Data.
- **One control, the `switch`.** It writes `true` and `false` to a path that Signal K marks `supportsPut`, moves at once and is drawn fainter until the path reports what was asked or the write fails. It is off for someone who can't write, or when nothing takes the write. It has no `values` and doesn't ask first.
- **A `graph` of paths,** with up to three lines, from the History API or from what the page has seen. It leads its widget alone, draws nothing from a plugin's content and doesn't take a color.
- **The iOS and Android apps draw all but `graph`** from the same files, and say that a graph isn't available there. See [On the web, iOS and Android](#on-the-web-ios-and-android).
- **An app beside the widgets** of a dashboard, with the [panel](home.md#on-other-screens) on a phone.

The web's code is in [src/widgets](../../src/widgets).

Not built: `compass`, `pointer`, `state`, `text`, `light`, `slider`, `choice`, `button` and `drawing` fields, every `layout` but the default one, widgets in a widget, `tap`, `content`, `requires`, a widget's color, widgets made by hand, widgets from a plugin, and widgets on a phone's home screen.

## Build order

Next is [making a widget by hand](#making-one-by-hand), from the same fields.

What comes after is chosen from these by what people ask for, in no order yet: the larger view and other taps, the rest of the [controls](#controls), the [compass](#compass-and-pointers), [panels](#panels), [widgets in a widget](#widgets-in-a-widget), which come after panels, a widget's color, [plugins](#from-a-plugin) with `signalk-tides` as the first, [drawings](#drawings), a [layout for each screen](home.md#a-layout-for-each-screen), and [a phone's home screen](#on-a-phones-home-screen), which needs a stage in the [native plan](../native/PLAN.md#stages).

KIP and Skip are a good guide to what people want from widgets: gauges, wind, batteries, tanks, switches, trends and night mode.

## Later

- **Import from KIP and Skip,** one way, making the nearest widget here for each of theirs. The [research](../research/widgets-and-dashboards/widget-formats.md) has how each of them saves a dashboard, and [what their dashboards do](../research/widgets-and-dashboards/signal-k-dashboards.md#bringing-a-dashboard-over) has what would come across.
- **Widgets that are web pages in a frame,** such as today's [Plotter Extension](https://github.com/SignalK/freeboard-sk/blob/master/docs/api/plotter-extensions-api.md) widgets. They are a last resort, for what is still missing once fields, content and drawings are built. Each one is a web page to run on the device showing it, needs a web view in the iOS and Android apps, and can't be on a phone's home screen.
- **A group that repeats a widget** for every device that matches a path, such as each battery under `electrical.batteries.*`. What it does when a device goes quiet has to be settled first, so that a dashboard doesn't rearrange itself when an instrument is switched off.
- **A choice of typeface for widgets,** in Settings.
- **A layout where one part leads,** for a large widget or group with smaller ones beside it, such as a compass beside a column of switches.
- **North up on a compass,** as a person's setting.
- **Themes for widgets,** such as a steel dial for a gauge. The host offers them, and a definition can't ask for one.
- **Sharing a widget made by hand with everyone aboard,** in everyone's list. Until then it goes from one person to another [as a file](#making-one-by-hand).

## Open decisions

| Decision | Where it stands | Framed by |
| --- | --- | --- |
| Where a plugin declares its widgets | Not settled. It waits until the widgets here have proved themselves. [From a plugin](#from-a-plugin) has the ways there are, and the [UI host proposal](../proposals/ui-host.md#widgets) shows how one would look | [Widgets](../research/widgets-and-dashboards/widget-formats.md), [widget platforms](../research/widgets-and-dashboards/widget-platforms.md) |
| Sharing the format with Freeboard-SK, Skip and KIP | Once it has proved itself on dashboards here. Where it is written down, and who agrees to a change, aren't settled | [Widget platforms](../research/widgets-and-dashboards/widget-platforms.md), [issue 91](https://github.com/openwatersio/signalk-ui/issues/91) |
| Which instruments need an entry of their own in [what a field can show](#what-a-field-can-show) beyond `compass` and `pointer`, such as a horizon | Not settled. Each one is drawing code in every host | [Dashboard templates](../research/widgets-and-dashboards/dashboard-templates.md#what-to-build) |
| Which templates there are beyond those Home has | Parked | [Dashboard templates](../research/widgets-and-dashboards/dashboard-templates.md#open-questions) |
| What a plugin does for a widget that is a map, such as AIS targets around the boat or an anchor watch | Not settled. Its own app in a frame is the only way | |
