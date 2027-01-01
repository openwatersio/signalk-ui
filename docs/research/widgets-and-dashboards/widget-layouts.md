# Layouts for composing a widget

How could a widget be put together from parts? It asks how widgets nest in one another, which layouts to offer beside the one that exists, how a layout that stacks parts from the center outward works, and whether a compass is the first widget built with it.

- **Examined:** this repository, official documentation and source code, on 2026-12-28. Nothing was run.
- **Versions:** this UI's `main` of that day, and the pull requests named in [section 1](#1-what-exists-here). For other products, the page or file that is linked.
- **Informs:** [the widget spec's open decisions](../../specs/widgets.md#open-decisions)

Sections 1 and 2 say what was read, except where a sentence is marked **Inference**. Everything from section 3 on is a design that follows from the [decisions](#decisions), and none of it was built on 2026-12-28. [Section 12](#12-not-verified) lists what could not be checked. How other dashboards implement widgets is in [Widget platforms](widget-platforms.md) and isn't repeated here.

## Summary

- **A widget shows one thing, or it arranges others.** Its `fields` can hold a value, another widget, or a group with a `layout` of its own, so a row of tanks can end in a column of switches.
- **A layout is a name from a closed list.** The host still decides every size, color, position and direction.
- **Four layouts in a tile:** `default`, which is today's and is what a widget without `layout` has; `stacked`, from the center outward; `overlay`, a number over a graph; and `equal`, the panel that the spec already describes and the one that widgets and groups nest in.
- **A dashboard is the same thing with a fifth, `grid`,** where a person places each part. What is saved for a dashboard already has that shape and doesn't change.
- **A group can need a large tile.** Nothing in one is dropped, so its smallest size comes from its parts. On a phone, a group of widgets mostly takes the full width.
- **Two new kinds of field:** `compass`, a scale that turns with the heading, and `pointer`, a mark at an angle. With `gauge` and `number`, which exist, they make a wind instrument, a steering compass and Victron's rings.
- **The ten built-in widgets don't change.** Their files, their 55 contract cases and how they look stay as they are.
- **An older host has something to fall back to.** The parts are a list in order of importance, so one that doesn't know a layout can lay out the values in it as `default`.
- **The compass is the first widget to build with it,** since it needs both new kinds of field and is one of the instruments the spec leaves [open](../../specs/widgets.md#open-decisions).

![The slots of the stacked layout: a number in the center, a compass around it, a pointer outside that, and a place beside the circle](widget-layouts/stacked-slots.svg)

## 1. What exists here

Read on `main` on 2026-12-28, except where a pull request is named.

- **A widget is a flat list of fields,** most important first. [`layOut`](../../../src/widgets/fields.ts) turns the list, a size, what the boat doesn't report and what is in an alarm zone into a tree of parts, and each host draws the parts.
- **One arrangement exists.** The main field leads, one to four others follow by size, and numbers with no main one among them are equals.
- **A `gauge` is one arc.** It is 7 wide at a radius of 40 in a box of 100, with alarm zones as a thin band outside it. An angle is a dot on an arc of its own size. Only the main field is drawn as a gauge, and any other is a number.
- **The spec expects this step.** It says the first thing to loosen "is a hint such as "side by side", still laid out by the host". A named layout is that hint.
- **The spec has a panel that isn't built:** `"equal": true`, where every field has the same room and none is left out.
- **Phones have sizes up to `2x2`.** The spec names `4x2` and `4x4`, and no host has them yet.
- **Three things were read in their pull requests:** the graph ([#197](https://github.com/openwatersio/signalk-ui/pull/197)), and drawing every widget on [iOS](https://github.com/openwatersio/signalk-ui/pull/209) and [Android](https://github.com/openwatersio/signalk-ui/pull/211). Both native ones draw a gauge with their toolkit's own arcs.

What a host does today with a field it doesn't know matters for [compatibility](#9-versions-and-compatibility), and the hosts differ:

| | A field it doesn't know | A later version |
| --- | --- | --- |
| The spec | Left out, and the tile says that it needs a newer app | Draws what it can, and says so |
| Web, on `main` | Drawn as a number, or as a number over a bar when it leads | Not looked at |
| iOS and Android, in their pull requests | The whole widget is refused | The whole widget is refused |

No host can load a definition from outside yet, so nobody has met this.

## 2. What others do

### Apple Watch and WidgetKit

- **ClockKit was a small set of named templates with typed slots.** It "organizes complications into families based on their size and style, and provides a variety of templates for each family" ([ClockKit](https://developer.apple.com/documentation/clockkit)). An app filled slots and drew nothing:

  | Template | Slots |
  | --- | --- |
  | [Open gauge with range](https://developer.apple.com/documentation/clockkit/clkcomplicationtemplategraphiccircularopengaugerangetext) | gauge, center text, leading text, trailing text |
  | [Closed gauge](https://developer.apple.com/documentation/clockkit/clkcomplicationtemplategraphiccircularclosedgaugetext) | gauge, center text |
  | [Stack text](https://developer.apple.com/documentation/clockkit/clkcomplicationtemplategraphiccircularstacktext) | line 1, line 2 |
  | [Corner gauge](https://developer.apple.com/documentation/clockkit/clkcomplicationtemplategraphiccornergaugetext) | gauge, outer text, and optional leading and trailing text |
  | [Bezel](https://developer.apple.com/documentation/clockkit/clkcomplicationtemplategraphicbezelcirculartext) | another circular template, and optional text around it |
  | [Extra large open gauge](https://developer.apple.com/documentation/clockkit/clkcomplicationtemplategraphicextralargecircularopengaugerangetext) | the same four as the small one |

- **One template goes at two sizes.** The extra large open gauge has the small one's slots.
- **WidgetKit replaced templates with SwiftUI views,** in four accessory families: circular, corner, rectangular and inline ([WidgetFamily](https://developer.apple.com/documentation/widgetkit/widgetfamily)). **Inference:** Apple could do that because only its own toolkit draws them. With three toolkits, the templates are the part to copy.
- **The system still places some of it.** A label given to a corner or circular complication is laid out by WidgetKit, which "can even render text and gauges along a curve", and "If it can't, it ignores the label" ([widgetLabel](https://developer.apple.com/documentation/swiftui/view/widgetlabel(label:))).
- **Open and closed arcs mean different things.** The closed one is for "a percentage of a whole, such as for a battery gauge", and the open one for when "the minimum and maximum values are arbitrary" ([complications](https://developer.apple.com/design/human-interface-guidelines/complications)).
- **Thin lines are lost.** "generally use line widths of two points or greater", from the same page.
- **Color is taken away.** In the accented mode the system replaces each view's color and keeps its opacity, in two groups ([accented](https://developer.apple.com/documentation/widgetkit/widgetrenderingmode/accented)). On the Lock Screen it is one desaturated color ([vibrant](https://developer.apple.com/documentation/widgetkit/widgetrenderingmode/vibrant)). An iPhone in StandBy tints widgets red in low light ([widgets](https://developer.apple.com/design/human-interface-guidelines/widgets)), which is close to our Night.
- **The background is separate from the content,** so the system can remove it ([background](https://developer.apple.com/documentation/widgetkit/displaying-the-right-widget-background)). Our tile's frame already belongs to the host.
- **A Live Activity has named regions too:** leading, trailing, center and bottom when expanded ([positions](https://developer.apple.com/documentation/widgetkit/dynamicislandexpandedregionposition)).

### Wear OS

- **Data and drawing are split.** A provider sends a type, and the watch face draws it. The types include `SHORT_TEXT`, `RANGED_VALUE`, `GOAL_PROGRESS` and `WEIGHTED_ELEMENTS`, each with its own values, text, title and image ([Complication](https://developer.android.com/training/wearables/wff/complication/complication)).
- **A ranged value needs a minimum, a maximum and a value.** Text, title and icon are optional, "and the watch face may choose which of these fields to display, if any" ([RangedValueComplicationData](https://developer.android.com/reference/androidx/wear/watchface/complications/data/RangedValueComplicationData)). Text is expected to be seven characters at most.
- **A slot lists the types it takes.** `ComplicationSlot` has `supportedTypes`, and must hold a drawing for each ([ComplicationSlot](https://developer.android.com/training/wearables/wff/complication/complication-slot)).
- **The Watch Face Format draws rings in XML.** An `Arc` has a start and end angle, 0 at 12 o'clock, a direction, and a `Transform` that binds an angle to a value ([Arc](https://developer.android.com/reference/wear-os/wff/group/part/draw/shape/arc), [Transform](https://developer.android.com/training/wearables/wff/common/transform/transform)). It also has explicit coordinates and sizes. **Inference:** that suits a round screen of a known size, and not a tile that can be any rectangle.
- **A Tile's layout is three slots:** an optional title, a required main one and an optional bottom one. The library sets the margins ([Android Developers Blog](https://android-developers.googleblog.com/2025/08/create-delightful-wear-os-widgets-using-sample-tile-layouts.html)).

### Garmin Connect IQ

- **`SimpleDataField` is a label and a value** that the system lays out. [Widget platforms](widget-platforms.md#8-formats-drawn-natively-by-several-clients) has the details.
- **`DataField` is a view the app draws,** with "a significant amount of flexibility regarding the way the information is displayed". It can ask which of its edges the screen hides ([DataField](https://developer.garmin.com/connect-iq/api-docs/Toybox/WatchUi/DataField.html)).

### Dashboards and card formats

| Platform | What someone composes | What is fixed |
| --- | --- | --- |
| Adaptive Cards | A container has `layouts`: `Layout.Stack`, the default, `Layout.Flow`, or `Layout.AreaGrid`, which has named areas that an element joins with `grid.area`. Each can be for some widths only ([container layouts](https://learn.microsoft.com/en-us/microsoftteams/platform/task-modules-and-cards/container-layouts)) | The list of layouts |
| Home Assistant stack cards | Whole cards side by side or in a column ([horizontal stack](https://www.home-assistant.io/dashboards/horizontal-stack/)) | Each card's inside |
| Home Assistant features | Small controls in a host card, a bar gauge and a trend graph among them ([features](https://www.home-assistant.io/dashboards/features/)) | Which cards take them, and whether they are at the bottom or inline |
| Home Assistant picture elements | Labels, icons and images at percentages over an image, styled with CSS ([picture elements](https://www.home-assistant.io/dashboards/picture-elements/)) | Almost nothing |
| Grafana gauge | A circle or an arc, a band of thresholds outside it, a sparkline inside it, and a neutral value that it fills from ([gauge](https://grafana.com/docs/grafana/latest/visualizations/panels-visualizations/visualizations/gauge/)) | One value in each gauge, and where each part is |
| Grafana stat | A value with a sparkline behind it, "automatically hidden if the panel becomes too small" ([stat](https://grafana.com/docs/grafana/latest/visualizations/panels-visualizations/visualizations/stat/)) | The arrangement |

- **Adaptive Cards is the nearest precedent:** a container that declares a layout from a closed list, with a plain stack when it names none.
- **Grafana's neutral value is worth taking.** Its example is a battery's power from -2.5 to 2.5 kW, which is hard to read when it fills from the least value and plain when it fills from zero.
- **All three toolkits have a layer container:** SwiftUI's [ZStack](https://developer.apple.com/documentation/swiftui/zstack), Compose's `Box`, which Glance has too ([Glance](https://developer.android.com/develop/ui/compose/glance/build-ui)), and CSS. A layer says what is on top. It says nothing about radius or angle.
- **Material's canonical layouts** are three arrangements of a whole app window: list and detail, supporting pane, and feed ([canonical layouts](https://developer.android.com/develop/adaptive-apps/guides/canonical-layouts)). They are another case of a short named list, and don't bear on a tile.

### Marine

- **Victron's rings are one fixed layout.** Each arc starts at the top and runs 270°. Each ring inward is smaller by the same step, and the words are in the open quarter, one beside the start of each arc ([CircularMultiGauge.qml](https://github.com/victronenergy/gui-v2/blob/main/components/CircularMultiGauge.qml)). The center shows full details only when there is one ring ([BriefPage_Landscape.qml](https://github.com/victronenergy/gui-v2/blob/main/pages/BriefPage_Landscape.qml)). The owner chooses up to four levels and what is in the center ([Cerbo GX manual](https://www.victronenergy.com/media/pg/Cerbo_GX/en/the-user-interface.html)).
- **Raymarine's navigation page is one dial** with heading, course, tide, apparent and true wind, and rudder. "The navigation dial cannot be removed or hidden", and only the rudder bar can be left out ([navigation page](https://docs.raymarine.com/81406/en-US/latest/NavigationPage-C4F64734.html)).
- **B&G's SailSteer** puts heading, course, wind, laylines, bearing, rudder and tide in one panel, with a few data fields the owner chooses. [Marine displays](../comparable-products/marine-displays.md) has the source.
- **KIP's Windsteer** is one widget with nine paths and a switch for each part: course, waypoint, drift, laylines, wind sectors, and true and apparent wind ([source](https://github.com/SK-Addons/Kip/blob/master/src/app/widgets/widget-windsteer/widget-windsteer.component.ts)).

**Inference:** on every one of these the circular instruments share one structure, and it is always closed. The owner turns parts on and off, and can't add one the maker left out.

### What to copy

1. A short list of named layouts with typed slots, from ClockKit.
2. A container that declares its layout and has a plain one when it doesn't, from Adaptive Cards.
3. Required and optional slots, with the renderer free to leave out an optional one, from Wear OS.
4. The rings, the open quarter for words, and a center that says less as rings are added, from Victron.
5. Filling from zero, from Grafana.

## 3. The model

**A widget shows one thing, or it arranges others.** What it arranges can be widgets again, so a row of tanks can end in a column of switches. How they are arranged is always a name from a short, closed list.

| Word | Is |
| --- | --- |
| **Layout** | The name of an arrangement. The host owns its geometry |
| **Part** | One entry in a widget's `fields`: a value, a widget or a group |
| **Group** | A part that has a `layout` and `fields` of its own |
| **Slot** | A named place in a layout, with the kinds of part it takes and how many at each size |

| A part is | Written as | Is today |
| --- | --- | --- |
| **A value** | `show`, with a `path` | A field |
| **A widget** | `widget`, the id of a definition, with the `root`, `paths` and `options` that a dashboard saves for one | On a dashboard only |
| **A group** | `layout` and `fields` | Not there |

```json
{
  "widgets": 1,
  "id": "tanks-and-switches",
  "name": "Tanks and switches",
  "layout": "equal",
  "fields": [
    { "id": "fuel", "widget": "tank", "root": "tanks.fuel.0" },
    { "id": "water", "widget": "tank", "root": "tanks.freshWater.0" },
    { "id": "holding", "widget": "tank", "root": "tanks.blackWater.0" },
    {
      "id": "switches",
      "layout": "equal",
      "fields": [
        { "id": "pump", "show": "switch", "path": "electrical.switches.pump.state" },
        { "id": "lights", "show": "switch", "path": "electrical.switches.lights.state" },
        { "id": "fan", "show": "switch", "path": "electrical.switches.fan.state" }
      ]
    }
  ]
}
```

- **`layout` is a name and nothing else.** There are no sizes, radii, alignments, directions or colors in it. `equal` doesn't say whether it is a row or a column, because the same widget is a row in a wide tile and two by two in a square one.
- **A part finds its own slot** from what it is. `in` is for the few that could go in more than one, and most widgets never have it.
- **The list keeps its one order.** First is most important. In `stacked` it is also the innermost.
- **Changing a layout loses no value.** Where a slot can't draw a value as it is, the value is a number, which is what happens to a second gauge in a battery today.
- **What can't go in a slot isn't squeezed in.** `stacked` has no slot for a widget, a group, a control, a graph or a drawing. The check for authors refuses one there. A host that meets one leaves it out and says so.

### What nests in what

| Layout | Takes values | Takes widgets and groups | Who decides how much room a part gets |
| --- | --- | --- | --- |
| `default` | Yes | No | The host. The main field leads |
| `stacked` | Yes | No | The host, from the center outward |
| `overlay` | Yes | No | The host |
| `equal` | Yes | Yes | The host. Every part gets the same |
| `grid` | No. A value on its own is a widget with one field | Yes, and apps | The person, who places each one |

- **Only two layouts hold widgets.** A tank inside a compass can't be read, so the instruments stay closed. A compass can be a part of an `equal` group.
- **`grid` is the outermost only.** See [A dashboard is a widget](#a-dashboard-is-a-widget).
- **Three layouts deep in one tile is the limit:** a group, a group in it, and a widget in that. A host needs some limit, since a definition can come from anyone, and a tile runs out of room before three.
- **A widget can't contain itself,** by way of others either. The check for authors refuses it, and a host draws the inner one as a placeholder.

### How a group behaves

- **It is one tile with one frame.** Its parts have no background, border or corners of their own. The space between them tells them apart.
- **Each part has its own name,** alarm color and mark, over it or beside it. A group's own name is its `title`, and is left out unless it has one.
- **Each part has its own tap.** A tank opens the tank, a value opens in Data, and a switch turns something on. The space between the parts does nothing, so a near miss on a switch opens nothing.
- **Each part goes stale by itself.** One tank that isn't heard doesn't fade the others.
- **A part the boat doesn't report keeps its place** in `equal`, with its name and a dash, so a switch is always where the hand expects it.
- **A screen reader hears the group's name,** then each part in the order of the list.

### Sizes come from the inside out

Each part knows the least room it can be read or touched in. A group's least room is what its parts need together, and that decides the smallest tile it can have.

| Part | The least it needs on a phone, in points |
| --- | --- |
| A number with its name | 60 by 40 |
| A level that stands up, with its name | 60 by 90 |
| A switch with its name over it | 64 by 48, all of which takes the touch |
| A compass | 100 by 100 |

These are estimates to start from. They go in the contract, so that all three hosts say the same about which sizes fit.

- **A widget in a group is drawn at the offered size nearest to its room,** by the spec's rule for a tile of any size. A tank in a quarter of a `4x2` is a `1x2`.
- **Nothing in `equal` is dropped.** A size that doesn't fit all of it isn't offered. Adding a part to a full group makes the tile larger or asks for a larger place.
- **On a phone this is the cost.** The example needs a `4x2`, the full width of the screen, and phones offer no more than `2x2` today. A group of values alone, such as four switches, fits a `2x2`.
- **A dashboard arranged on a tablet** is redrawn on a phone in four columns. A group there takes the smallest size that fits it, up to the full width, and as many rows as it needs.

### A dashboard is a widget

A dashboard is what the model calls a group, with `grid` as its layout. What is saved for one already has this shape: a list of items, each a widget's id with the choices made for it.

| Saved for a dashboard today | In this model |
| --- | --- |
| `items` | `fields` |
| An item of `type: "widget"` | A part that is a widget |
| An item with its own `definition` | A part that is a group, or a widget made by hand |
| `place` | What `grid` reads, and no other layout does |
| An item of `type: "app"` or `"frame"` | A part only `grid` takes. An app in a frame is a web page, which can't be drawn in a phone's home screen or by another app |
| `name`, `icon`, `spacing`, and the background | Not the layout's. They belong to the page around it |

- **What makes `grid` different is who decides.** A person puts each part where they want it, at the size they want. In every other layout the parts share a fixed room and the host decides.
- **Nothing saved has to change.** A host reads `items` as the parts of a `grid`. Writing dashboards in the new words would break the versions that boats already run, for no gain to anyone.
- **`grid` doesn't go in a tile.** Its places are for a whole screen, and a phone turns them into a list that scrolls. In a tile that is a second thing that scrolls inside the first, or parts too small to touch.

What it gives:

- **Several widgets can become one.** Someone picks a few on a dashboard and groups them, then moves, copies or shares them together. Ungrouping puts them back.
- **A plugin can ship a whole panel** in the same format as one widget.
- **One drawing path in each app.** What draws a part draws it in a tile, in a group and on a phone's home screen.
- **Touching a group's name can open it larger,** as a page of its own with the same parts. That is the spec's [`expand`](../../specs/widgets.md#tapping) with nothing new to write.

### New vocabulary

This is all of it. Everything else in the examples exists in the spec.

| Where | New | Means |
| --- | --- | --- |
| Widget or group | `layout` | `default`, `stacked`, `overlay` or `equal`. Left out, it is `default`. `grid` is a dashboard's, and nobody writes it in a definition |
| Part | `widget`, `root`, `paths`, `options` | A widget, in the words a dashboard saves |
| Part | `fields` | What a group holds |
| Part | `in` | The slot, where the usual one for its kind isn't right |
| Part | `show: "compass"` | A scale of a full turn that turns so the heading is at the top |
| Part | `show: "pointer"` | A mark at an angle |
| `pointer` | `reference` | `bow` or `north`: what the angle is measured from. Required |
| `pointer` | `points` | `in` for where something comes from, such as wind, and `out` for where it goes, such as a course or a current. Left out, it is `out` |

`"layout": "equal"` takes the place of the spec's `"equal": true`, which no host has built. A widget then has one way to say how it is arranged.

### The slots

| Layout | Slot | Takes | How many |
| --- | --- | --- | --- |
| `default` | The main field, then the rest | Any value | As in the [spec](../../specs/widgets.md#layout-belongs-to-the-host) |
| `stacked` | `center` | `number`, `text`, `state` | One |
| | `ring` | `gauge`, `level`, `compass`, `pointer` | By size |
| | `beside` | `number`, `text`, `state` | By size |
| `overlay` | `behind` | `graph`, and later `drawing` | One |
| | `front` | `number`, `text`, `state` | By size |
| `equal` | The parts | Any value but `graph` and `drawing`, a widget, or a group | All |

In `stacked`, the first number goes in the center and later ones beside it.

## 4. The layouts

The sizes in points here and in the pictures come from the iOS app's grid: a cell is about 80 by 96 on a phone 390 points wide, with 12 between cells. The pictures are sketches of structure. They aren't a visual design, and their font is a stand-in where Barlow isn't installed.

### `default`

![A battery in the default layout at 1x1, 2x1 and 2x2, light and Night](widget-layouts/default.svg)

This is the arrangement that exists, with its rules for sizes, for what is missing and for alarms. Naming it changes nothing. `4x2` and `4x4` are as the spec has them: a graph at full width, or more fields.

A `compass` or a `pointer` that leads a widget in this layout is drawn as today's dial for an angle, and as a number anywhere else in it.

### `stacked`

![A number inside a compass inside a wind arrow at 1x1, 2x1 and 2x2, light and Night](widget-layouts/stacked-wind.svg)

![Three gauges around a center value at 1x1, 2x1 and 2x2, light and Night](widget-layouts/stacked-gauges.svg)

| Size | Center | Rings | Pointers | Beside |
| --- | --- | --- | --- | --- |
| `1x1` | The number, inside | 1 | 1 | None |
| `2x1` | The number, large, next to the circle | 2 | 1 | 1 more |
| `1x2` | The number, inside | 1 | 1 | 2, under the circle |
| `2x2` | The number, inside | 3, or 2 with something beside | 3 | 2, under the circle |
| `4x2` | The number, inside | 3 | 3 | 4, next to the circle |
| `4x4` | The number, inside | 5 | 5 | 4, under the circle |

At `2x1` the circle is about 60 points across. A number inside it would be about 19 points tall, and next to it there is room for twice that.

[Section 5](#5-the-stacked-layout-in-detail) has the rest.

### `overlay`

![A number over a graph at 1x1, 2x1 and 2x2, light and Night](widget-layouts/overlay.svg)

| Size | In front | Behind |
| --- | --- | --- |
| `1x1` | The number | The line |
| `2x1`, `1x2` | The number, and one more in a `1x2` | The line |
| `2x2` | The number, and one more beside it | The line, with its times |
| `4x2` | The number, and two more | The line, times, and the least and most |
| `4x4` | The number, and up to four more | The same, with alarm zones as bands |

- **The line never crosses the number.** The graph's shading has the whole width, and its line is kept to the part of the tile below the number. That is the difference from a picture behind text, which can't be relied on in sunlight.
- **With no past to draw** it is the number alone, as in `default`, and larger. A line that starts later than the span starts where it starts.
- **When the number is missing,** the next field in front takes its place. With none it is a graph alone.
- **In an alarm,** the number has the color of its zone, and the widget has its mark. A field that doesn't fit replaces one that isn't in an alarm zone, as in `default`.

### `equal`

![A panel of switches at 1x1, 2x1 and 2x2, light and Night](widget-layouts/equal.svg)

This is the spec's [panel](../../specs/widgets.md#panels), with its rules: every part has the same room, none is left out, and one the boat doesn't report keeps its place with a dash. It is also the layout that widgets and groups go in.

![Three tanks and a column of switches in one tile, as a row at 4x2 and two by two at 4x4, light and Night](widget-layouts/nested.svg)

The host picks the arrangement from the shape of the room: one row where it is wide, one column where it is tall, and an even grid otherwise. Where the parts don't fit that way, it takes the first that they do fit. A group in a group does the same with the room it was given, which is why the switches above are a column in both.

For values alone:

| Size | Fits |
| --- | --- |
| `1x1` | 1 |
| `2x1` | 3, in columns |
| `1x2` | 3, in rows |
| `2x2` | 4 in rows, or 6 in two columns |
| `4x2` | 8 |
| `4x4` | 16 |

- **A widget with more than fits isn't offered at that size.** That already is the spec's rule for a panel. With widgets or groups among the parts, [their least room](#sizes-come-from-the-inside-out) decides in place of this table.
- **An alarm changes a field's color and never its place.**
- **It covers "side by side" too.** Two engines are a panel of two engine widgets.
- **Room is always equal.** One large part beside a few small ones, such as a compass beside a column of switches, needs a layout where one part leads. See [Later](#later).

The numbers in this table are a first guess and need trying with real names.

## 5. The stacked layout in detail

### Order and size

- **The list runs from the center outward.** `number, compass, pointer` is a number in the middle, a compass around it and an arrow outside that.
- **The host sizes rings from the outside in.** Each kind has a fixed width, and the center gets what is left. These are to start from, as a share of the circle's width:

  | Ring | Width | Then a gap of |
  | --- | --- | --- |
  | Arc, up to three rings | 7 | 4, which its alarm zones are drawn in |
  | Arc, four or five rings | 5 | 3 |
  | Compass with letters | 12.6 | None, since the center starts inside its letters |
  | Compass of ticks alone | 5 | 1 |
  | Pointers | 9 | 1.5 |

- **What that comes to on a phone,** worked out and not measured: a center number is about 19 points at `1x1`, 23 inside three arcs at `2x2`, 29 inside a compass and pointer at `2x2`, and 30 inside five arcs at `4x4`.
- **Rings are dropped from the outside.** Where a size has room for one ring, it is the first in the list. The `main` field stays wherever it is in the list.
- **A compass with letters counts as two rings.** Where there is room for only one or two rings it is ticks alone and counts as one.
- **Pointers next to each other in the list share one track,** which doesn't count as a ring. Where they would overlap, the first in the list is on top.

### What can be a ring

| A ring | Is | How it is declared |
| --- | --- | --- |
| **Arc gauge** | A track that fills, with alarm zones as a thin band outside it | `gauge`, or `level`, which is the same thing here |
| **Full dial** | A full circle with a dot at the value | `gauge` with an angle, as today |
| **Compass** | A scale of ten degrees with N, E, S and W, which turns, and a fixed mark at the top | `compass`, with the heading's path |
| **Pointer or arrow** | A mark at an angle, on its own track | `pointer` |
| **Alarm zones** | A band on the ring they are about | Nothing. They come from the path's metadata |
| **Scale of ticks** | Part of a compass or a full dial, where there is room | Nothing. The host draws it |
| **Words** | A ring's name and value | Nothing. They are the field's `label`, else its short name |
| **A band between two angles,** such as laylines, a wind sector or a no-go zone | A colored part of a circle that moves | Not in the first version. See [Later](#later) |

### Several gauges on one circle

- **One arc is the dial we have,** open at the bottom.
- **Two or more start at the top** and run three quarters of the way around, clockwise. All have the same start and the same length, so they can be compared.
- **The quarter left open holds the words,** each beside the start of its own ring, as on Victron's screen. "Fuel 62%" gets shorter to "Fuel" where it doesn't fit.
- **In a wide tile the words are beside the circle** as readings, outermost first, after any field the widget puts there.
- **A range with zero inside it fills from zero.** Power from -1200 to 1200 W fills to the left while the battery is being used and to the right while it charges. When any arc in the stack does this, all of them are open at the bottom so that zero is at the top, and their words go under the circle. A `gauge` outside `stacked` stays as it is.

![A battery with its charge and its power as two rings, discharging and charging, light and Night](widget-layouts/stacked-flow.svg)

### Angles

- **Angles are radians in the data,** as in Signal K, and clockwise from the top on the screen.
- **`reference: "bow"`** is for angles measured from the boat: wind angles, negative to port, and a rudder. The bow is at the top, so it is drawn at its own angle.
- **`reference: "north"`** is for directions: a course, a bearing, the set of a current. It is drawn at its value less the heading, which is the `path` of the `compass` in the same stack. In a stack that has no compass, north is at the top.
- **The author says which.** A path from a plugin can't be told apart by its name, and drawing a bearing as if it were from the bow would be wrong and look right.
- **True and magnetic have to match.** A true course on a magnetic compass is off by the variation. The settings offer paths that match the compass first, and the check for authors warns when one path ends in `True` and the other in `Magnetic`.
- **A turn goes the short way,** from 359° to 1° through north. Someone who asked for less motion sees it jump.

### Ranges and zones

- **An arc's range is a gauge's:** what the person chose, then the path's `displayScale`, then 0 to 1 for a ratio, then our own defaults.
- **A gauge with no range isn't drawn as a ring.** Its value goes beside the circle as a number.
- **Zones are the path's,** unless the person turned them off on the widget. Bands under two points wide are left out, which at `1x1` is all of them, and the ring's own color says the state.

### Missing values and alarms

![A stacked widget with a value that isn't reported, one no longer heard, one in an alarm zone, and a compass without a heading, light and Night](widget-layouts/stacked-states.svg)

| When | The widget |
| --- | --- |
| **The boat doesn't report a ring's value** | Leaves the ring out. The next one takes its place |
| **It doesn't report the center's** | Puts the first `beside` number there, else the value of the main ring, else of the first |
| **There is no number at all in the list** | Does the same, so three gauges alone still have a value in the middle |
| **The server stopped hearing a ring's value** | Keeps the empty track, with a dash for the value |
| **It stopped hearing a pointer's** | Takes the mark away. An old angle would read as a live one |
| **There is no heading,** or it stopped being heard | Draws the compass with no letters and no mark at the top, and takes away every pointer measured from north. Those from the bow stay |
| **A value is in an alarm zone** | Has the zone's color on its ring or mark and its words, and the widget has the zone's mark in its corner |
| **The ring in alarm doesn't fit** | Puts it in place of the outermost ring that isn't in one. At `1x1` it doesn't, because no words there say which ring it is. The mark in the corner still shows |

The heading's row is the one to get right. A compass that keeps its letters without a heading shows a direction the boat doesn't have.

### Staying legible

- **An arc is never under four points wide,** and a line never under two, except a compass's ticks. A ring that would be is dropped.
- **Nothing is told by color alone.** Rings are told apart by place and by words, and pointers by shape: solid, open and heavier outlines, given in the order of the list. A pointer's `label` of one or two letters, such as T, goes inside its mark where there is room.
- **In Night** every ring is the same red, so the gaps between them do the work. A warning and an alarm band look alike there, as they do on today's gauge, and the mark in the corner is what tells them apart.
- **A screen reader hears the fields** in the order of the list, each with its name, value and state. The drawing itself is hidden from it.

![The wind compass at 4x2 and 4x4, light and Night](widget-layouts/stacked-wind-large.svg)

![Stacked gauges at 4x2 and 4x4, light and Night](widget-layouts/stacked-gauges-large.svg)

## 6. Examples

`name` and `description` in these are placeholders. `preview` is left out for length.

### Today's battery

Nothing is new. The built-in file has no `layout`, so it has `default`. Its `sizes`, `device.sample` and `preview` are left out here.

```json
{
  "widgets": 1,
  "id": "battery",
  "name": "Battery",
  "description": "One battery: its charge, voltage and current.",
  "category": "Devices",
  "device": { "title": "Battery", "each": "electrical.batteries.*", "noun": "battery" },
  "fields": [
    { "id": "charge", "show": "level", "path": "capacity.stateOfCharge", "title": "Charge", "kind": "ratio", "main": true },
    { "id": "voltage", "show": "number", "path": "voltage" },
    { "id": "current", "show": "number", "path": "current" },
    { "id": "power", "show": "number", "path": "power" },
    { "id": "temperature", "show": "number", "path": "temperature" }
  ]
}
```

### A number inside a compass inside a wind arrow

New: `layout`, `compass`, `pointer`, `reference` and `points`.

```json
{
  "widgets": 1,
  "id": "compass",
  "name": "Compass",
  "description": "Heading, with the apparent wind around it.",
  "category": "Basics",
  "layout": "stacked",
  "fields": [
    { "id": "speed", "show": "number", "path": "environment.wind.speedApparent", "main": true },
    { "id": "heading", "show": "compass", "path": "navigation.headingTrue" },
    { "id": "wind", "show": "pointer", "path": "environment.wind.angleApparent", "reference": "bow", "points": "in" }
  ]
}
```

A sailing compass is the same file with more lines. The boat that lacks one draws the rest.

```json
[
  { "id": "trueWind", "show": "pointer", "path": "environment.wind.angleTrueWater", "reference": "bow", "points": "in", "label": "T" },
  { "id": "course", "show": "pointer", "path": "navigation.courseOverGroundTrue", "reference": "north", "points": "out" },
  { "id": "current", "show": "pointer", "path": "environment.current.setTrue", "reference": "north", "points": "out" },
  { "id": "boatSpeed", "show": "number", "path": "navigation.speedOverGround", "label": "SOG" }
]
```

### Three gauges around a center value

New: `layout` alone. The first gauge is the main one, so its value is in the center. The person picks each path.

```json
{
  "widgets": 1,
  "id": "levels",
  "name": "Levels",
  "description": "Up to three levels, one around another.",
  "category": "Basics",
  "layout": "stacked",
  "fields": [
    { "id": "first", "show": "gauge", "kind": "ratio", "main": true, "required": true, "suggest": "electrical.batteries.*.capacity.stateOfCharge" },
    { "id": "second", "show": "gauge", "kind": "ratio", "suggest": "tanks.fuel.*.currentLevel" },
    { "id": "third", "show": "gauge", "kind": "ratio", "suggest": "tanks.freshWater.*.currentLevel" }
  ]
}
```

To put another value in the center, a `number` goes first in the list.

### A battery with its flow

New: `layout`. `power` has no usual range, so the person sets one, and until then it is a number under the circle.

```json
{
  "widgets": 1,
  "id": "battery-flow",
  "name": "Battery",
  "description": "One battery: its charge, and the power in or out.",
  "category": "Devices",
  "device": { "title": "Battery", "each": "electrical.batteries.*", "noun": "battery" },
  "layout": "stacked",
  "fields": [
    { "id": "charge", "show": "gauge", "path": "capacity.stateOfCharge", "title": "Charge", "kind": "ratio", "main": true },
    { "id": "power", "show": "gauge", "path": "power" }
  ]
}
```

### A number over a graph

New: `layout`. `graph` and `span` are in the spec, and are built in [#197](https://github.com/openwatersio/signalk-ui/pull/197).

```json
{
  "widgets": 1,
  "id": "depth-history",
  "name": "Depth",
  "description": "Depth now, over the last hour.",
  "category": "Basics",
  "layout": "overlay",
  "fields": [
    { "id": "now", "show": "number", "path": "environment.depth.belowTransducer", "main": true },
    { "id": "past", "show": "graph", "path": "environment.depth.belowTransducer", "span": 3600 }
  ]
}
```

### What these layouts can and can't say

| Instrument | Declared with |
| --- | --- |
| Compass with course, target and current | `stacked`: a `compass` and `pointer`s |
| Wind instrument | The same, with the wind first |
| Victron's rings | `stacked`: up to five `gauge`s |
| Tank | `default`, which already stands it upright |
| Battery with flow | `stacked`: a ring for charge and one for power |
| Number over a graph | `overlay` |
| Two engines side by side | `equal`, with two `engine` widgets |
| Tanks beside a column of switches | `equal`, with a group in it |
| A large compass beside a column of switches | Two tiles on a dashboard for now. See [Later](#later) |
| Laylines, wind sectors, and the boat's outline in the middle | Not yet. See [Later](#later) |
| Victron's arcs at the left and right of the rings | Not in one widget. They are gauges beside it on the dashboard |
| Power flowing from sources through a battery to loads | Not by any of these. It needs a layout of its own, with a slot for each |

## 7. Who composes one

### By hand

This is the spec's ["New widget"](../../specs/widgets.md#making-one-by-hand) with one step in front.

A group can also start from a dashboard: pick a few widgets there and group them. The tile takes their place, and "New widget" isn't needed.

1. **Choose an arrangement from pictures,** each drawn with sample values, since the design rules ask for pictures where things look different.
2. **Add parts.** Each is a value and a way to show it, or in `equal` a widget from the list people add from. The list offers what the layout has a place for first, and a value in radians is offered a pointer.
3. **For a pointer,** say whether it is measured from the bow or from north, and whether it shows where something comes from or goes to. The values Signal K defines have an answer already.
4. **Put them in order.** In a stack the top of the list is the center.
5. **See it at every size** as it is built, as the settings do today.

Changing the arrangement later keeps the parts. What is saved is the same definition, in the dashboard's `definition`. In a group made by hand, the choices for a widget are saved in its part, as they are for one on a dashboard. For a part of a plugin's group they are saved beside the definition, in `paths`, by the ids that lead to it: `fuel/level`.

### From a plugin

A plugin ships the same JSON, whichever way its definitions reach the host. The design needs nothing from that decision: no code, no file beside the definition, and nothing that depends on the host asking the plugin. Fields filled by a plugin's [`content`](../../specs/widgets.md#content-from-a-plugin) work in any slot. A `compass` and a `pointer` take a plain `value` in radians there.

## 8. What each host builds

`layOut` stays one function from fields to a tree, with a branch for each layout. For `equal` it calls itself for each part, with the room that part has. All three hosts draw a tree already, so nesting is new in the layout and not in the drawing. The new nodes are few:

| Node | Holds | Used by |
| --- | --- | --- |
| `inner` | A widget or a group in a tile: its name, state and tap, with no frame | `equal` |
| `rings` | A center, and rings from the inside out | `stacked` |
| `arc` | A value's share of its range, its zones, and where it fills from | A ring |
| `compass` | The heading, or none, and whether it has letters | A ring |
| `pointers` | Marks, each with an angle on the screen, in or out, and its state | A ring |
| `layers` | One part behind another | `overlay` |

`equal` is rows and columns of what exists, with `inner` around a part that is a widget or a group. Subscriptions, choices and stale states are worked out for a whole tile today, and have to be worked out for each part.

| | Web | iOS | Android |
| --- | --- | --- | --- |
| **Rings, compass and pointers** | One SVG with a `viewBox` of 100, extending `arc` and `pointAt` in [Body.tsx](../../../src/widgets/Body.tsx) | `Path` in a `ZStack`, as the gauge in #209 | `Canvas` with [`drawArc`](https://developer.android.com/reference/kotlin/androidx/compose/ui/graphics/drawscope/DrawScope), as in #211. Its 0 is at 3 o'clock, so angles are less 90° |
| **Turning** | A `transform` on a group | `rotationEffect`, or angles worked out | [`rotate`](https://developer.android.com/develop/ui/compose/graphics/draw/overview) in the drawing |
| **Center and words** | HTML over the SVG, as the gauge's number is | `Text` over the paths | `Text` over the canvas |
| **Screen reader** | The SVG is hidden, and the text is read | The same. A SwiftUI [`Canvas`](https://developer.apple.com/documentation/swiftui/canvas) "doesn't offer interactivity or accessibility for individual elements" | The same |
| **A phone's home screen** | | `Path`, `ZStack` and `Canvas` are all [allowed in a widget](https://developer.apple.com/documentation/widgetkit/swiftui-views). Rings are the accent group | Glance has the limits of `RemoteViews`, so the circle is drawn to an image first (**inference**) |

- **Text stays text on every host,** so it follows the person's text size and Roboto Flex's tabular digits.
- **The numbers in [section 4](#4-the-layouts) and [section 5](#5-the-stacked-layout-in-detail) go in one data file** in the contract, for all three hosts to read: how many of each slot fit at each size, and the widths of the rings. Written three times, they would drift apart.

### Contract cases

Today's 55 cases say which values are drawn, in order, and which leads. They stay as they are. A case for a new layout names a definition of its own and also says where each value went and at what angle:

```json
{
  "name": "Compass at 2x2, heading 350° and course 010°, has the course 20° to the right of the top",
  "widget": "sailing-compass",
  "size": "2x2",
  "values": {
    "speed": 7.3,
    "heading": 6.108652381980153,
    "wind": -0.6981317007977318,
    "course": 0.17453292519943295
  },
  "center": "speed",
  "rings": ["heading"],
  "pointers": [
    { "id": "wind", "at": 320, "points": "in" },
    { "id": "course", "at": 20, "points": "out" }
  ],
  "beside": []
}
```

The cases to write first:

- each definition in [section 6](#6-examples) at each size, with everything reported
- a heading that is missing, and one that is no longer heard
- angles across north, both ways, and a wind of -180° and 180°
- a ring that isn't reported, one no longer heard, and a center that isn't reported
- a ring in an alarm zone that doesn't fit, at `2x2` and at `1x1`
- a range that crosses zero: the shares the arc runs between
- a gauge with no range
- a layout and a `show` that no host knows
- a group in a group at each size: how many rows and columns, and the sizes that aren't offered
- a widget in a group that isn't reported, one whose definition is missing, and one that contains itself

They check places, angles and shares, and not how a mark looks.

## 9. Versions and compatibility

- **`layout` and `in` need no new version.** They are fixed names and can't be bound to a value, which is what the spec's rule is about. The schema already says that a host passes over a property it doesn't know, and the list alone still makes a sensible widget.
- **A part that is a widget or a group does.** A host that expects a `show` in every field has nothing to draw for one.
- **So do `compass` and `pointer`, by the rule as it is written:** "A new `show` or a new property that can be bound raises the version."
- **Decided: `"widgets": 1` stays until a host first accepts a definition from outside.** No plugin or person can hand a host a definition today, so nobody has written one against version 1. The schema already describes less than the spec, and the graph is joining version 1 the same way. From the first definition that comes from outside, the rule holds and the next new `show` makes it 2.
- **What a host must do has to be right before then.** The three hosts differ today, as the table in [section 1](#1-what-exists-here) says. This is the rule to give them:

  | The host meets | It |
  | --- | --- |
  | A `layout` it doesn't know | Draws the fields in `default`, and says on the tile that it needs a newer version |
  | A `show` it doesn't know | Leaves the field out, and says so |
  | A widget or a group, where it can't draw one | Leaves it out, and says so |
  | An `in` it doesn't know, or one that slot can't take | Puts the field where its kind usually goes |
  | Nothing left to draw | Shows the widget's name and that it needs a newer version |

- **What that gives for the compass** on such a host is the wind speed as a number: less, but true. It never draws a direction it doesn't understand.
- **No written fallback is needed.** Adaptive Cards has authors write one beside each newer element. Here the list is the fallback.

## 10. Alternatives

- **A flat list of fields in every widget,** with no groups. It is less to build, and an older host can always draw the list. It can't put tanks and switches in one tile, a person can't group what is on a dashboard, and a dashboard stays a second format.
- **Containers with rows, columns, weights and alignment,** as in SwiftUI, or the host's own [tree](../../specs/widgets.md#a-tree-of-primitives) opened to authors. It says anything, and makes every author responsible for every size. It has no answer when a value is missing, or for which part to drop at `1x1`. Nesting only named layouts keeps those with the host.
- **`grid` inside a tile,** so that a person places the parts of a group freely. It would do what `equal` can't, at the cost of a second editor inside the first and places that suit one size of tile.
- **One compass instrument with parts turned on,** as KIP and Raymarine have. It is quicker for the first compass. Each new part is then a new option in every host, a plugin can't add a mark of its own, and Victron's rings need a second instrument. The parts proposed here are the same drawing code, cut where a person would cut it.
- **Angles, radii and layers written by the author,** as in the Watch Face Format or Home Assistant's picture elements. It gives the most freedom, for one size of tile. The same instrument would look different in every plugin, which goes against the first goal in the spec. A [`drawing`](../../specs/widgets.md#drawings) field is already the way out for a shape nobody else has.

## 11. Build order

Each step can ship on its own.

1. **The rule for what a host doesn't know,** on all three, with contract cases. No widget looks different. For iOS and Android it follows #209 and #211.
2. **The compass on the web.** `layout`, the `stacked` layout with one compass and one track of pointers, up to `2x2`, and a built-in compass with heading, apparent wind and course. The table of slots and widths goes in the contract with it.
3. **The compass on iOS and Android,** against the same cases.
4. **Rings on all three.** Several arcs, their words in the open quarter, zones, and filling from zero. A built-in widget of levels shows them.
5. **"New widget" by hand,** with `default` and `stacked` to choose from.
6. **`overlay`,** once the graph is in.
7. **`equal`,** with a panel of switches.
8. **`4x2` and `4x4` on phones,** with more pointers and more beside the circle.
9. **Widgets and groups in `equal`,** on all three, with the least room of each part in the contract. It needs steps 7 and 8.
10. **Grouping on a dashboard:** pick a few widgets, group them, and ungroup them.

Steps 6, 7 and 8 don't depend on each other, and steps 7 to 10 don't need the compass. If the native pull requests take longer, steps 2 and 4 can go ahead on the web.

### Later

- **A layout where one part leads,** for a large widget or group with smaller ones beside it. It is `default` with widgets in it, and has to say what is dropped when the tile is small.
- **`show: "band"`,** a part of a circle between two angles, for laylines, wind sectors and a range to sail in.
- **The boat's outline** in the center, for a wind instrument whose numbers are beside it.
- **A dial zoomed to part of a turn,** for sailing close to the wind.
- **North at the top,** as something a person sets.
- **A layout for power flow,** with a slot each for sources, battery and loads.

## Decisions

| Question | Decided |
| --- | --- |
| How is a widget put together from parts? | Values, widgets and groups nest, in named layouts from a closed list. A dashboard is the outermost one, with `grid` |
| Which layouts in a tile hold widgets and groups at first? | Only `equal`. One where a part leads comes [later](#later) |
| Can someone say that `equal` is a row or a column? | No. The host picks from the shape of the tile |
| Is a group one tile, or separate tiles that move together? | One tile with one frame |
| Is a compass a ring that other fields go around, or one instrument with parts turned on? | A ring, with each arrow a field of its own. The compass is the first widget built this way, and a wind instrument is the same file with other fields |
| In a stack, does one list order mean both "nearest the center" and "most important"? | Yes, with `main` for the exception. Victron's order, battery outermost, needs `main` on the battery to keep it at small sizes |
| Does `"layout": "equal"` replace the spec's `"equal": true`? | Yes |
| Does version 1 stay open until the first definition from a plugin or a person? | Yes, and it closes on that day |
| Is a compass always heading up at first? | Yes. North up can be added as a person's setting |
| What happens to a control, a graph or a drawing in a layout with no slot for it, such as a switch in `stacked`? | The check for authors refuses it. A host that meets one leaves the field out and says so, as it does with a `show` it doesn't know |

## 12. Not verified

- **Nothing was drawn by a real host.** The counts at each size, the widths of rings and the sizes of numbers are worked out from the grid and the width of Barlow's digits, and widgets are set in Roboto Flex. They need a trial on a phone, in sunlight and at night.
- **The least room of each part** is an estimate. Whether three switches in a quarter of a `4x2` can be told apart and touched on a moving boat needs a trial.
- **How saved versions 0.1 to 0.3 show a group** on a dashboard wasn't tried. By the spec, a widget whose definition is missing keeps its place and shows a placeholder.
- **The tile's inner size is assumed:** 10 points of padding and 26 for the name.
- **B&G's SailSteer** is described from this repository's own notes. The manual page that was tried refused the request.
- **Garmin's layouts page** could not be read in full, because it needs scripts to show its text.
- **KIP's Windsteer** was read in source on its `master` branch, which may not be the newest version.
- **ClockKit's pictures** of its templates were not looked at. The slots come from each template's initializer and properties.
- **That Glance has to draw a circle to an image** follows from the limits it documents. Nobody was found saying so.
- **Smoothness** with several live pointers on an old tablet wasn't measured.
- **Whether two pointers that overlap can be told apart,** in Night most of all, needs people to look at it.
