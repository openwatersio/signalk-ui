# Widgets

A widget is a tile on [Home](home.md) that shows or controls something on the boat: a number, a gauge, a tank, a battery, a switch, a trend. This is the format for widgets: what a widget type declares, what is saved when someone adds one, and how people and add-ons make their own.

**Status: draft.** Home's own widgets are written in it: a number, a level, a gauge, and widgets for devices such as batteries, tanks and engines. Nothing outside this UI can add one yet. [Build order](#build-order) says what exists and what comes next. The research behind the format is in [research/06-widgets.md](../research/06-widgets.md).

## Goals

1. **A widget is data.** A definition holds no code, so the same one can be drawn by this UI in a browser and by a native app.
2. **The host does the work.** Subscriptions, sources, units, stale data, colors, text size and the tile's frame belong to the host. A widget says what to show and the host decides how.
3. **Bind to a path and inherit the rest.** A widget names a Signal K path and takes its name, unit, range and alarm bands from the path's metadata, unless the person overrides them.
4. **People can make their own without writing code**, and add-ons can ship widgets without shipping a web page.
5. **Other apps' widgets can come along.** A KIP or Skip dashboard can be imported, and a Plotter Extension widget can be shown.
6. **An iframe is the last resort.** It costs the phone or tablet showing it, and a native app would need a webview for each one.

## Three things kept apart

| Thing | Holds | Lives in |
| --- | --- | --- |
| **Type** | What a kind of widget is: its slots, options, sizes and how it is drawn | This UI, an add-on's package, or a person's saved widgets |
| **Instance** | One widget on Home: its type, the paths chosen and the options changed | The Home layout, as an item |
| **Placement** | Where the instance sits | The order of items in the Home layout |

## An instance

Home's layout is a list of pages, each a list of items. An app is `{ "type": "app", "id": "…" }`. A widget is another kind of item:

```json
{
  "type": "widget",
  "id": "9ff7ae6b",
  "widget": "gauge",
  "size": "2x2",
  "paths": { "value": { "path": "propulsion.port.revolutions" } },
  "options": { "label": "Port engine" }
}
```

| Field | Meaning |
| --- | --- |
| `id` | Unique on the boat. Settings and history follow it |
| `widget` | The type's id. See [Type ids](#type-ids) |
| `size` | One of the type's sizes. Left out, the type's default |
| `root` | A path every slot's path is under, for a widget about one device: `electrical.batteries.house` |
| `paths` | The slots the person filled, by slot name. Each is `{ path, source?, unit?, scale?, zero?, sides?, ignoreZones? }` |
| `options` | Only the options the person changed |

- **Only choices are saved.** Defaults stay with the type, so a better default reaches every widget that never changed it.
- **Paths are relative to the boat itself.** `navigation.speedOverGround`, with no `self.` or `vessels.self.` in front. A field inside an object value is named with a JSON Pointer after a `#`: `navigation.attitude#/roll`.
- **`source`** is left out to follow the server's priorities, or names one `$source`.
- **`unit`, `scale`, `zero`, `sides` and `ignoreZones`** are the person's changes to one slot, each left out to follow the path's metadata. `unit` is one of the server's unit names for the slot's category. `scale` is `{ lower, upper }` in SI. `zero` is where an angle's gauge has its zero. See [Angles](#angles). `sides` is `true` or `false` to show an angle as port and starboard or with its sign. `ignoreZones` is `true` to draw the slot without its alarm bands.
- **An instance whose type is missing** keeps everything it has and shows a placeholder naming the type. Nothing is dropped on save.

## A type

```json
{
  "widgets": 1,
  "id": "tank",
  "name": "Tank",
  "description": "How full a tank is, with what is left.",
  "icon": "tank",
  "category": "Tanks and batteries",
  "sizes": ["1x1", "1x2", "2x1"],
  "defaultSize": "1x2",
  "slots": {
    "level": { "title": "Level", "kind": "ratio", "required": true, "suggest": "tanks.*.*.currentLevel" },
    "capacity": { "title": "Capacity", "kind": "volume" }
  },
  "options": {
    "type": "object",
    "properties": {
      "label": { "type": "string", "title": "Name" }
    }
  },
  "requires": { "plugins": [], "apis": [] },
  "body": { "is": "bar", "value": "level", "direction": "up" }
}
```

| Field | Meaning |
| --- | --- |
| `widgets` | The version of this format the type is written for |
| `id` | Unique within where it comes from |
| `name`, `description`, `icon`, `category` | For the list people add from. `icon` is one of the host's icon names |
| `sizes`, `defaultSize` | See [Sizes](#sizes) |
| `slots` | The data it needs. See [Slots](#slots) |
| `device` | For a widget about one device, such as a battery: where such devices are found, as a path with `*` for the parts that tell one from another, and what one is called. The person picks the device and the slots with `under` follow |
| `options` | A JSON Schema object, from which the settings form is made. See [Options](#options) |
| `requires` | Plugins or server APIs that must be present for the type to be offered |
| `body` | How it is drawn. See [Body](#body) |
| `preview` | Sample values for each slot, for the picture in the list |

### Type ids

| Form | Comes from |
| --- | --- |
| `gauge` | Built into this UI |
| `my:<id>` | Made on this boat and saved with it |
| `ext:<package>/<id>` | An add-on's package. The same naming as [Skip's proposal](https://github.com/halos-org/skip/issues/744) |
| `plotterext:<extension>/<widget>` | A Plotter Extension widget, shown in an iframe |
| `iframe` | A web address the person typed |

### Sizes

A size is columns by rows of Home's grid: `1x1`, `2x1`, `1x2` and `2x2`, with `4x2` for the widest. An app's icon is `1x1`. These are the sizes Plotter Extensions uses, plus one.

- A type lists the sizes it supports, and the person picks among them. A size is offered only when it shows more, not the same thing larger.
- A body can differ by size. See [By size](#by-size).
- Home decides how many columns a screen has and reflows. No position or pixel is saved.

### Slots

A slot is a named piece of data the widget needs.

| Field | Meaning |
| --- | --- |
| `title` | What the form calls it |
| `kind` | What it measures, which filters the path picker: a unit category such as `speed`, `depth`, `angle`, `ratio`, `volume`, `temperature`, `voltage`, or `number` for any number, `text`, `boolean`, `time`, `position`, `any` |
| `required` | Without it the widget shows as not set up |
| `suggest` | A path, or a pattern with `*` for one part of a path, that the picker offers first. A list gives several |
| `fixed` | A path the person can't change, for widgets tied to one plugin's data |
| `under` | The slot's path below the instance's `root`, such as `capacity.stateOfCharge`. The person picks the device and the slots follow |
| `many` | The slot takes a list of paths, for panels of switches or tanks |
| `write` | The widget changes this path. See [Actions](#actions) |

For each slot the host hands the body:

- `value`, in SI, and `text`, formatted in the person's display unit with its symbol
- `name`, from the options, else the path's `displayName`, else a name made from the path
- `scale`, from the options, else the path's `displayScale`, else 0 to 1 for a ratio, or a full turn for an angle on a gauge. Where Signal K has no `displayScale`, the defaults in [metadata.json](../../src/data/metadata.json) can have one. Zones don't give one
- `zones` and the `state` the value is in now, from the path's `zones` and its notifications
- `at`, when it was last heard, and `stale`, which the server decides from the path's `timeout`

Units follow the server's display units, which each person chooses in Preferences. A widget can override the unit for one slot.

An angle to one side of the boat, such as a wind or rudder angle, also has its `side`. Its `text` has no sign, and the `value` and `gauge` parts point to the side with a chevron beside the number. Negative is to port, as in Signal K. An angle has a side when its `displayScale` runs either side of zero, unless the slot's saved `sides` says otherwise. `value` is as the boat reports it, and `"map": "scale"` finds its place in the scale even when a device counts another way, such as 350° for 10° to port.

### Options

`options` is a JSON Schema object with flat properties: `string`, `number`, `integer`, `boolean`, and `enum`. A property can add:

| Keyword | Meaning |
| --- | --- |
| `format: "color"` | One of the host's color roles, not a hex value |
| `format: "icon"` | One of the host's icons |
| `unit` | The SI unit a number is in, so the form shows and takes the person's own unit |
| `default` | Used until the person changes it |

Every type gets `label` and `name` without declaring them, saved in the instance's `options`. `label` is a name written by hand. `name` is `short` or `full`, and left out the host shows the longest name that fits on one line. The full name is the value's `displayName`, or its path said the way a person would: `environment.wind.speedApparent` is "Apparent wind speed". The short name is the value's `shortName`, then the usual instrument abbreviation for its path, such as AWS, and the full name where there is neither. Every slot gets a unit, a range and "ignore zones" the same way, saved [with the slot](#an-instance). The form is made by the host. A type can't supply its own.

## Body

A body is one of three things.

### A built-in

Types that need real code are built into this UI: a wind instrument, an autopilot head, a chart of history. Their type has no `body`, and each renderer draws them itself. They are still described by a type, so they are listed, set up and saved like the rest.

### A tree of primitives

A node is `{ "is": "<primitive>", … }`. The vocabulary is closed, and each renderer draws a primitive its own way.

| Primitive | Shows | Main fields |
| --- | --- | --- |
| `stack` | Children in a column or row | `direction`, `align`, `children` |
| `value` | A slot's value as large text, with its unit | `value`, `decimals`, `unit` of `inline`, `below` or `none` |
| `label` | Small text | `text` |
| `icon` | One of the host's icons | `name`, `color` |
| `bar` | A level, with zones marked | `value`, `direction` |
| `gauge` | An arc that fills to the value, with zones. An angle is a dot on an arc of its own size. See [Angles](#angles) | `value`, `shape` of `arc`, `dial` or `compass` |
| `trend` | A sparkline of the slot's recent values | `value`, `span` |
| `state` | The slot's zone as a colored mark and its message | `value` |
| `switch` | A toggle that writes a boolean | `value` |
| `button` | A button that carries out an action | `text`, `action` |
| `svg` | A drawing driven by values. See [A drawing](#a-drawing) | `src`, `bindings` |
| `each` | Its child once for every path in a `many` slot | `slot`, `child` |

- **Room.** In a stack, a `stack`, `value`, `bar` or `gauge` shares the room there is, and words and marks take what they need. `grow` on any node sets its share. `align` on a `value` or `label` is `start`, `center` or `end`.
- **What the boat doesn't report is left out.** A node that draws from a slot the widget can do without, and that the boat doesn't report, isn't drawn, and neither is a stack with nothing left in it but words. A battery with no temperature has no gap where it would be.
- **A field that takes text or a number** takes a literal, or `{ "slot": "level" }` for a slot's formatted text, or `{ "option": "label" }`, or one of the [operations](#operations).
- **The tile's frame is the host's:** background, corner, padding, the name at the top, the stale and not-set-up states, and what a tap does.
- **Colors are roles:** `text`, `muted`, `accent`, and the zone colors `nominal`, `alert`, `warn`, `alarm`, `emergency`. A widget never names a color value, so it follows light, dark and night colors, and a monochrome lock-screen widget on a phone.
- **A primitive a renderer doesn't know** is drawn as an empty box, and the widget is marked as needing a newer app.

#### Angles

A gauge draws an angle at its own size: a rudder that turns 35° either way is an arc of 70°, and a wind angle is a full circle. The slot's saved choice can have a `zero` of `top` or `bottom`. Without one it is where the `displayScale` says, which by default is the bottom for a rudder, since that is at the stern, and the top for anything else. Starboard is on the right either way. An angle past the end of its range stays at the end on its own side.

A course, heading or bearing is shown in whole degrees by default. The default is in [metadata.json](../../src/data/metadata.json), by path. Decimals set on the widget come first, then those stored for the value, then a unit preference other than the one decimal Signal K's own presets give every angle. An angle with sides follows the same order.

#### By size

A body can be a list of alternatives, each for some sizes. The first that matches is drawn.

```json
"body": [
  { "sizes": ["1x1"], "is": "value", "value": "speed" },
  { "is": "stack", "children": [
    { "is": "value", "value": "speed" },
    { "is": "trend", "value": "speed", "span": 600 }
  ] }
]
```

### A drawing

An `svg` primitive shows a drawing whose parts are moved and colored by values. It is how someone makes an instrument that looks like nothing in the vocabulary.

```json
{
  "is": "svg",
  "src": "rudder.svg",
  "bindings": [
    { "target": "needle", "set": "rotate", "value": "angle", "from": [-0.61, 0.61], "to": [-35, 35] },
    { "target": "needle", "set": "fill", "value": "angle", "map": "zone" },
    { "target": "port-light", "set": "visible", "when": { "slot": "angle", "below": 0 } }
  ]
}
```

- **`target`** is the `id` of an element in the drawing.
- **`set`** is one of `text`, `rotate`, `translate-x`, `translate-y`, `scale`, `fill`, `stroke`, `opacity`, `visible` and `dash`, where `dash` draws part of a stroke's length for an arc that fills.
- **`value`** names a slot. `from` and `to` map its range in SI to the property's range. `map: "zone"` gives the color of the zone the value is in. `map: "scale"` uses the slot's own scale as `from`.
- **`ease`**, in milliseconds, moves to a new value smoothly. Each renderer animates it; the drawing holds no animation of its own.

**The drawing itself is a subset of SVG**, checked when the widget is saved or its add-on installed, and refused if it fails:

- **Allowed:** `svg`, `g`, `defs`, `path`, `rect`, `circle`, `ellipse`, `line`, `polyline`, `polygon`, `text`, `tspan`, `linearGradient`, `radialGradient`, `stop`, `clipPath`, and `use` of a local `#id`.
- **Not allowed:** `script`, `foreignObject`, `style` elements and attributes, event attributes, animation elements, filters, masks, images, and any reference that isn't a local `#id`.
- **Colors** are a color role written as `var(--widget-accent)` and the like, or `currentColor`. A fixed color is allowed and won't follow the night colors.
- **Text.** The main value, unit and name are host primitives beside the drawing, so they follow the person's text size. Text inside the drawing is for tick labels.

The subset starts from the [SVG Native](https://svgwg.org/specs/svg-native/) profile. The drawing is parsed against this list and built from the result, in the browser and in a native app alike.

### Operations

There is no expression language. A field can use one of these in place of a value:

| Operation | Gives |
| --- | --- |
| `{ "slot": "a" }` | The slot's formatted text. With `"raw": true`, its SI value |
| `{ "option": "label" }` | An option's value |
| `{ "slot": "a", "from": [0, 1], "to": [0, 100] }` | The value mapped from one range to another, held to its ends |
| `{ "slot": "a", "map": "zone" }` | The color role of the slot's zone |
| `{ "slot": "a", "above": 5 }`, `below`, `equals` | True or false |
| `{ "when": <true or false>, "then": x, "else": y }` | One of two values |
| `{ "join": [x, " of ", y] }` | Text put together |

**A widget that needs to work something out gets it from the server.** A plugin publishes a path with the answer, such as time to empty for a tank, and a stock widget shows it. That keeps logic in one place, where every app and every device sees the same number.

## Actions

A widget changes the boat only through an action it declares, which the host carries out.

| Action | Does |
| --- | --- |
| `{ "put": "<slot>", "value": … }` | Writes a value to a slot marked `write` |
| `{ "toggle": "<slot>" }` | Flips a boolean slot |
| `{ "open": "<address>" }` | Opens a page of this UI, an app, or the path in Data |

- An action can ask for `"confirm": "Raise the anchor?"`. The host can ask on its own as well, and the widget can't turn that off.
- A control shows what the boat reports, not what was last pressed: after a write it shows as waiting until the path changes or the write fails.
- The host hides or disables a control when the person can't write.
- A tap anywhere else on a tile opens the first slot's path in Data, unless the type sets `tap` to an `open` action.

## Where types come from

| Source | How |
| --- | --- |
| **Built in** | Ships with this UI |
| **Made here** | "New widget" in Home's editing mode: pick a layout, fill its slots, and it is saved as a `my:` type with the boat's layout, for everyone on board |
| **An add-on** | Its `package.json` names a file of types: `"signalk": { "widgets": "widgets.json" }`. The file, and any drawings beside it, are served from the package's `public` folder |
| **A file** | A type is one JSON file, with its drawings inlined, that can be shared and imported |

The same format is used at every level. Making a widget through the form writes the same JSON an add-on would ship.

## Other apps' widgets

### KIP and Skip

Home can import a KIP or Skip dashboard, one way. It reads their saved configuration, in the old and new wrappers, and for each widget makes an instance of the nearest type here.

| Theirs | Becomes |
| --- | --- |
| `type`, such as `widget-numeric` | The matching built-in type, from a table kept with the importer |
| `config.paths.<slot>.path` and `source` | `paths.<slot>`, with `self.` removed and `default` meaning no source |
| `convertUnitTo` | Dropped for the server's display units, or kept as a unit override when the person asks |
| `displayName`, `numDecimal`, `displayScale`, `ignoreZones`, `color` | `options` |
| `x`, `y`, `w`, `h` on a 24 by 24 grid | An order, top to bottom then left to right, and the nearest size |
| A type with no match | A placeholder that keeps the original JSON |

Nothing is written back to either app.

### Plotter Extensions

A widget from a [Plotter Extension](https://github.com/SignalK/freeboard-sk/blob/master/docs/api/plotter-extensions-api.md) can be added as a `plotterext:` type. It is an iframe, so the [same limits](#an-iframe) apply. Home answers the parts of its bus that aren't about a chart and don't change the boat: `signalk.subscribe`, `state`, `units`, `display` and `nightMode`. An extension that requires a capability Home doesn't have isn't offered, by that specification's own rule.

Home doesn't offer `signalk.put`. That call names any path and value, with no slot declared for the host to check or confirm, so it can't be held to the rules in [Actions](#actions). An extension that lists it as optional shows without its controls.

### An iframe

The `iframe` type shows a web address in a tile. It is the way out when nothing else will do, and it is meant to be used rarely:

- It is last in the list people add from, with a line saying it is slower and won't show in the phone and tablet apps.
- It loads when the tile comes on screen and unloads when it leaves.
- A native app shows a tile that opens the address, in place of the page.
- The host hands it nothing: no data, settings or theme.
- **A page from another address** is sandboxed and, as any page from another origin, can't reach into this UI.
- **A page from the boat's own server** is trusted as an app is. It is signed in as the same person and served from the same address as this UI, so the frame is not a security boundary, as with [opening an app](home.md#opening-an-app). Giving it an origin of its own would sign it out of the server, and it could show nothing. It is sandboxed as an app is, so it can't replace the whole tab.

## Versions

- `widgets` in a type is the version of this format it needs. A renderer that is older says so on the tile and draws what it can.
- A new primitive, operation or bindable property raises the version. A renderer lists the version it supports.
- The format has a JSON Schema, and a set of fixtures: a type, some data, and what must be drawn. Every renderer passes the same fixtures.

## Beyond Home

A definition says how to draw from settings and a snapshot of data, and each host decides when to draw. This UI subscribes and draws live. A phone's home-screen widget is redrawn on the system's schedule, minutes apart, from the same definition, and shows when its data is from. Controls there need the system's own confirmation. None of that is in a type.

## Build order

1. **Instances and built-in types** for a number, a gauge, a bar, a switch and a trend, with the form, sizes and states.
   - Built: instances in Home's layout, the form with its path picker, the sizes `1x1` to `2x2`, the `number`, `bar` and `gauge` types with their `preview` samples, and for each slot its unit, range, source, zones and stale state, with the side and the zero of an [angle](#angles). The code is in [src/widgets](../../src/widgets).
   - Next: `switch` and `trend`, which need [actions](#actions) and history. A slot's `state` follows the path's zones only, and not yet its notifications. The picker knows the kinds `number` and `ratio`.
2. **The tree**, so those built-ins are written in the format they define, and "New widget" composes from the same primitives.
   - Built: the primitives `stack`, `value`, `label`, `icon`, `bar`, `gauge` and `state`, bodies by size, and every [operation](#operations). Every built-in type is a tree. `root`, `under` and `device` are built, with the types `battery`, `tank`, `engine`, `solar-charger`, `charger` and `alternator`, which [ready-made pages](home.md#ready-made-pages) are made of.
   - Next: "New widget", `gauge` shapes other than the arc, and `trend`, `switch`, `button` and `each`.
3. **Drawings**, with the subset check.
4. **Add-on types**, read from installed packages.
5. **Import** from KIP and Skip.
6. **Plotter Extension widgets and the iframe type.**

## Open decisions

| Decision | Proposal |
| --- | --- |
| Where an add-on declares its types | A file named in `package.json`, found through the server's list of webapps. A plugin with no webapp would need the server to list it too, or a resource type of its own as Plotter Extensions has |
| A shared format with Skip and KIP | Propose the type definition here as a neutral one on [skip#744](https://github.com/halos-org/skip/issues/744) before its first implementation |
| History for `trend` | The server's History API where a provider is installed, else what this session has seen |
| Whether a `my:` type belongs to the boat or the person | The boat, since it is something made for the boat. An instance of it is still each person's own |
| Layouts that differ by device | Not in this format. See [Later](home.md#later) |
| Pages, and ready-made pages that find devices | Not in this format. See [Pages](home.md#milestone-4-pages). They lean on `root` and `under` |
| Code in a sandbox that emits a tree | Not planned. Revisit if drawings and server-side paths turn out not to be enough |
