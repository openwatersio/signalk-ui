# Widgets: existing formats, other platforms and ways to make custom ones

How do other apps and platforms define a widget? It covers the Signal K dashboards, other dashboard platforms and the phone operating systems, which open specifications exist, and how people could make their own widgets without an iframe or arbitrary JavaScript.

- **Examined:** source code, GitHub and official documentation, linked inline, on 2026-12-22. What it says about Home Assistant, KIP's options and who hosts Plotter Extensions was checked again on 2026-12-26. None of the Signal K apps was run.
- **Versions:** KIP 4.8.5 and its 5.0.0-alpha.1 branches, Skip 1.6.1 (main), Freeboard-SK 3.6.0 and signalk-server 2.38.0
- **Informs:** [the widget spec](../../specs/widgets.md)

Statements marked **Inference** are judgments. [Section 7](#7-not-verified) lists what could not be checked.

The apps themselves, their audiences and the wider extension mechanisms are in [Signal K UI ecosystem](../signal-k/signalk-ui-ecosystem.md). Home Assistant as a product is in [Comparable platforms](../comparable-products/comparable-platforms.md). This document is only about widgets.

## Summary

- **No Signal K app has a published widget format.** KIP and Skip share a private shape, `{type, uuid, config}` with named path slots, wrapped in a grid library's node. Both save defaults merged into every widget and mix form flags into the data. KIP's wrapper changes in version 5.
- **The one third-party widget contract that has shipped is Plotter Extensions**, hosted by two chartplotters, Freeboard-SK and [Winga](https://github.com/daniel-freiermuth/winga-chart-plotter). Binnacle hosted it for a few days in June 2026 and [removed it](https://github.com/NearlCrews/signalk-binnacle/blob/main/CHANGELOG.md), because what plugins added didn't match its design. It is an iframe per widget and a message bus.
- **No open standard covers live instrument tiles.** The nearest are card formats (Adaptive Cards), server-driven UI (DivKit) and agent UI (A2UI). None has a gauge.
- **Declarative definitions survive a move to native; code does not.** Home Assistant merged a SwiftUI dashboard renderer into its iOS app on 2026-12-22. It draws the same dashboard configuration and drops custom cards, which are JavaScript.
- **The phone operating systems already define widgets as data plus a declared settings schema**, drawn by the system with no widget code running. Wear OS goes furthest, with typed expressions the renderer evaluates against live values.
- **Custom widgets without iframes are practical in three layers:** composing host primitives through a form, a declarative tree of those primitives, and a restricted SVG with declared bindings. Custom logic belongs in a server plugin that publishes a derived path.
- **Inference:** the format worth writing is small, pure data, bound to Signal K paths and metadata, with a closed set of primitives. It can import from KIP and Skip and can host a Plotter Extension widget as a discouraged last resort.

## 1. Signal K apps

| | KIP 4.8.5 | Skip 1.6.1 | Freeboard-SK 3.6.0 with Plotter Extensions |
| --- | --- | --- | --- |
| Widget instance | `{type, uuid, config}`, named path slots | The same shape. Skip began as a KIP fork and no longer tracks it | `{instanceId, extension, widget, anchor, col, row}`, settings kept apart |
| Layout | GridStack, 24 columns by 24 rows, fills the screen | The same | Areas chosen by the host; sizes `1x1`, `2x1`, `1x2`, `2x2` |
| Stored | applicationData `user/kip/11/<config>` | applicationData `user/skip/11/<profile>` | applicationData `freeboard/1.0.0`, with named layouts per screen |
| Third-party widgets | None. A pull request, or a plain iframe widget | None today. [skip#744](https://github.com/halos-org/skip/issues/744) proposes custom elements and a host API | Shipped: sandboxed iframes and a bus. 28 npm packages carry the keyword |
| Written spec | None | None. A generated catalog file for an MCP server | Yes, marked draft, in the freeboard-sk repository |
| Units | Chosen per path and frozen in the widget | The server's display units, with the stored unit as a fallback | Coarse categories over the bus |
| Stale data | Opt-in per widget in 4; removed in 5, where the server decides | Opt-in per widget or path, fixed at 5 s | Left to the extension |

### KIP

The repository is now [SK-Addons/Kip](https://github.com/SK-Addons/Kip); the npm name is still `@mxtommy/kip`.

A stored widget, from the demo configuration:

```json
{
  "w": 6, "h": 8, "x": 0, "y": 0,
  "id": "339698a7-2cff-4ab9-9b50-d8056f971471",
  "selector": "widget-host2",
  "input": { "widgetProperties": {
    "type": "widget-numeric",
    "uuid": "339698a7-2cff-4ab9-9b50-d8056f971471",
    "config": {
      "displayName": "Depth",
      "paths": { "numericPath": {
        "description": "Numeric Data",
        "path": "self.environment.depth.belowTransducer",
        "source": "default", "pathType": "number",
        "isPathConfigurable": true, "convertUnitTo": "m",
        "sampleTime": 500 } },
      "numDecimal": 1, "showMiniChart": true,
      "color": "blue", "enableTimeout": false, "dataTimeout": 5,
      "ignoreZones": false } } }
}
```

- **One config interface for every type.** `IWidgetSvcConfig` has about 100 optional keys: common ones (`displayName`, `color`, `numDecimal`, `displayScale`, `ignoreZones`), nested bags per kind (`gauge`, `autopilot`, `bms`) and flat keys for wind, charts, iframes and timers.
- **Path slots.** `paths` is an object keyed by slot name for most widgets and an array for switch and zone panels. A slot holds the binding (`path`, `source`, `pathType`, `convertUnitTo`, `sampleTime`) together with flags for the options form (`description`, `isPathConfigurable`, `showPathSkUnitsFilter`).
- **Defaults are saved.** The host merges a type's `DEFAULT_CONFIG` with the saved config and saves the result, so stored widgets contain defaults and not only choices.
- **Catalog.** A hardcoded list of `{name, description, icon, category, requiredPlugins, anyOfPlugins, minWidth, minHeight, defaultWidth, defaultHeight, selector}` in four categories: Core, Gauge, Component, Racing. About 35 types.
- **Metadata.** `displayName` and `displayScale` are copied from Signal K metadata when a path is picked, then frozen. Zones are read live. The alarm color comes from notifications for the path, not from comparing the value to zones.
- **Color** is a token (`contrast`, `blue`, `green`, `pink`, `orange`, `purple`, `yellow`, `grey`), not a hex value.
- **Dashboards** are an ordered array, addressed by index. There are no per-device layouts; the documentation suggests a Signal K user per device.
- **Version 5** renames the node wrapper (`selector` to `component`, `input` to `props`), writes to a new file version 13 and leaves the old file alone, and removes the per-widget timeout. `{type, uuid, config}` is unchanged. On its `modern-ui` branch each widget declares its paths and options as data, in `PATHS` and `OPTIONS`, and the options dialog is built from them. [Widget platforms](widget-platforms.md#signal-k-apps) has an example.
- **Extension.** No runtime mechanism. A closed pull request, [#1072](https://github.com/SK-Addons/Kip/pull/1072), generated a machine-readable catalog; its `bindingKind` of `paths-record`, `paths-array`, `datachart` or `none` is a useful classification. Widget options are being reworked in [#1269](https://github.com/SK-Addons/Kip/issues/1269), which has each widget declare its options for a dialog built from them, and [#1357](https://github.com/SK-Addons/Kip/issues/1357), which redesigns that dialog. How KIP stores and manages whole configurations is a separate rework, in [#1267](https://github.com/SK-Addons/Kip/issues/1267) and [#1268](https://github.com/SK-Addons/Kip/issues/1268).
- **License.** MIT, with an added sentence that the repository may not be used to train AI models without permission.

### Skip

The instance, catalog and grid match KIP's, with these differences:

- **Units come from the server.** Values are stored and delivered in SI, and the display unit is `meta.displayUnits`. A slot's `convertUnitTo` is a fallback until metadata arrives.
- **Fields inside objects** are addressed as `<path>#<JSON pointer>`, such as `self.navigation.attitude#/roll`.
- **Profiles.** A device remembers which named profile it shows. A page can carry a `trigger`, a path and value that bring it to the front.
- **Stale configs.** The code has `restoreFixedPaths()` and `dropRetiredWiring()` to undo defaults frozen into saved widgets, and renaming a component needs a data migration. Both follow from saving merged defaults and using component selectors as type ids.
- **Catalog file.** `skip-dashboard-schema.json` is generated for an MCP server: each type's `bindingKind`, `defaultConfig`, `pathSlots` and `optionUnits`.

**Issue 744** proposes third-party widgets as custom elements. A plugin declares them in `package.json` under `signalk.skip.widgets`: `type`, `name`, `category`, `module`, `element`, `sizes`, `paths` in the built-in shape, `options` as JSON Schema, and `optionUnits`. The stored type is `ext:<package>/<type>`, and a tile whose plugin is missing keeps its config and shows a placeholder. The host sets `config`, `theme` and `api` on the element and calls `onData(key, sample)`; it owns subscriptions, sources, units and timeouts. The maintainer approved the first steps on 2026-12-07. No implementation was found. The issue rejects an iframe per tile on cost.

### Freeboard-SK and Plotter Extensions

Freeboard-SK's older drawer, which showed another webapp in an iframe, was removed in 3.6.0. What replaced it is its role as the reference host for Plotter Extensions.

- **Declaration.** A server plugin registers a read-only resource provider for the type `plotterExtensions`, and hosts read `/signalk/v2/api/resources/plotterExtensions`. No server change is involved. The server pull request, [#2773](https://github.com/SignalK/signalk-server/pull/2773), is documentation only and still open; the current specification is [in the freeboard-sk repository](https://github.com/SignalK/freeboard-sk/blob/master/docs/api/plotter-extensions-api.md).
- **A widget** is `{id, title, type: "iframe", url, size, configPanel?, lifecycle?}`. It has no icon, description, preview or settings schema.
- **Negotiation.** An extension lists the capabilities it `requires`, and a host offers it only when it supports them all.
- **Bus.** JSON-RPC in a `postMessage` envelope: `signalk.subscribe`, `signalk.put`, `state.get` and `state.set` by instance or extension, `units.get` in coarse categories, `display.get` for color scheme, `nightMode`, and `ui.openConfigPanel`.
- **Placement belongs to the host.** A widget is told nothing about where it is. Freeboard-SK stores placement apart from each instance's settings, and keeps layouts per screen with a revision check, on the reasoning that preferences belong to the person and layout to the screen.
- **Settings** are another iframe, written by the extension.
- **Reception.** Skip shipped one widget this way and closed the request for more as not worth the cost, since data, settings and units all have to be carried over the bus again.

The original Freeboard dashboard, [Freeboard/freeboard](https://github.com/Freeboard/freeboard), is a different project. Its widgets are in-page JavaScript with a declared array of typed settings, and a saved widget is `{type, settings}`. It has had no commit to its main branch since 2018, and no Signal K datasource for it was found.

## 2. Dashboard platforms

| Platform | A widget is | Custom widget without JavaScript | Settings form | Size | Renders natively |
| --- | --- | --- | --- | --- | --- |
| Home Assistant, built-in cards | `type` and options | Features inside a card; templates in a few cards | An editor each card writes, or a schema | 12 columns, with default, min and max | Yes, as an experiment on iOS |
| Home Assistant, custom cards | A JavaScript custom element | No | A schema or JavaScript | The same | No |
| openHAB Main UI | A component tree with expressions | Yes | From declared parameters | Breakpoints | Only if the vocabulary were closed |
| Grafana | A JSON panel | The Canvas panel | A builder in the plugin | 24 columns, or an automatic grid | The schema could; plugins could not |
| ThingsBoard SCADA symbols | An SVG with JSON metadata and JavaScript strings | In part | From declared properties | Columns by rows | No |
| Node-RED Dashboard 2 | A node with a Vue component | No | Written by hand | 12 columns | No |
| Homey | A manifest and a web page | No | From a schema | A height or ratio | Webview only |
| Victron gui-v2 | A QML card | No | None found | The host decides | Within Qt |
| openHASP | A list of typed objects | Within its vocabulary | None | Pixels | Yes |

### Home Assistant

```yaml
type: tile
entity: light.bedroom
icon: mdi:lamp
color: yellow
```

- **Binding.** A card names an entity. Name, icon, unit and color default from the entity and can be overridden. The [gauge card](https://www.home-assistant.io/dashboards/gauge/) adds `min`, `max` and `segments: [{from, color}]`.
- **Size.** The sections view has 12 columns per section and rows of 56 px. A card's `getGridOptions()` gives default, minimum and maximum rows and columns, and the person's choice is stored on the card as `grid_options`. Home Assistant [concluded](https://www.home-assistant.io/blog/2024/03/04/dashboard-chapter-1/) that masonry, several screen sizes and drag-and-drop can't coexist: sections reflow, and the columns inside a section stay fixed so people keep their muscle memory.
- **Settings.** [`getConfigForm()`](https://developers.home-assistant.io/docs/frontend/custom-ui/custom-card/) returns a schema of typed selectors such as entity, icon and attribute. Most built-in cards write an editor element with `getConfigElement()` instead. `getStubConfig()` supplies the defaults for the picker.
- **Features** are small controls placed inside a host card, which hands them its entity. They are composition without code.
- **Custom cards** are JavaScript modules that define a custom element and list themselves in `window.customCards`, distributed through the Marketplace, which is built into Home Assistant from 2026.11 and uses the catalog HACS did. They run with the page's privileges and lean on internal elements that Home Assistant does not promise to keep; forum threads report breakage after upgrades.
- **Native.** A ["Native UI" switch](https://github.com/home-assistant/iOS/pull/6475) in the iOS app draws dashboards in SwiftUI with no web view. It parses the same configuration, keeps an unknown card as a placeholder with its raw config, and does not support custom cards. Strategies, which are JavaScript that generates a dashboard, had to be written again in Swift.
- **Home-screen widgets** on iOS and Android are a separate surface, configured separately, refreshing every 15 to 30 minutes at best.

### openHAB Main UI

```yaml
uid: my_widget
props:
  parameters:
    - { name: item, label: Item, type: TEXT, context: item }
component: oh-label-card
config: { title: =props.title, item: =props.item }
```

- A widget is a [tree of components](https://www.openhab.org/docs/ui/building-pages.html) with declared parameters. Strings that start with `=` are [expressions](https://www.openhab.org/docs/ui/widget-expressions-variables.html) over items, parameters and variables.
- People write widgets in the browser with a live preview, and share them as YAML on a forum marketplace.
- The parameters generate the settings sheet, and `context: item` turns a text field into an item picker.
- **The trap:** the vocabulary is the web. Widgets can use any Framework7 component, raw HTML tags and CSS, and expressions have grown to include arrow functions, regular expressions and a date library. Only a browser can render that.
- Its [canvas layout](https://github.com/openhab/openhab-webui/blob/main/bundles/org.openhab.ui/doc/components/oh-canvas-layout.md) embeds a sanitized SVG and publishes item state on marked elements as attributes and a CSS variable, so authors style from state with no script.

### Grafana

- A panel is JSON with `type`, `gridPos` and `fieldConfig`. `fieldConfig.defaults` holds `unit`, `decimals` and `thresholds.steps`, and `overrides` changes them for matched fields.
- The newer dashboard schema keeps panels in `elements` and layouts that refer to them, and an automatic grid takes a maximum column count and a column width in place of x and y.
- Plugins are React. Unsigned ones don't load by default.
- The [Canvas panel](https://grafana.com/docs/grafana/latest/panels-visualizations/visualizations/canvas/) is the no-code option: text, icon and shape elements with colors bound to fields and thresholds.

### ThingsBoard

A [SCADA symbol](https://thingsboard.io/docs/user-guide/scada/scada-symbols-dev-guide/) is one SVG file with JSON metadata inside it. Shapes carry a `tb:tag`. `behavior` declares the named values the person maps to data, and `properties` declares the settings that generate the form. The file is the unit of distribution.

Rendering is not declarative: each tag has a `stateRenderFunction`, a JavaScript string run against the SVG. **Inference:** the tank symbol's fill level is about twenty lines of script that one rule binding height to a value over a range would replace.

### Others

- **Node-RED Dashboard 2.** A gauge node offers `gauge-tile`, `gauge-battery`, `gauge-tank`, `gauge-half` and `gauge-34`, with `segments: [{color, from}]`. Third-party widgets are npm packages with a Vue bundle.
- **Homey.** A widget is a manifest with typed settings and a filter on device capabilities, which is worth copying, and a web page run in a webview, which is the cost to avoid.
- **Victron gui-v2.** A plugin can add a QML card whose values bind by service and path. The host sizes the card and supplies colors and unit labels. The [plugin API](https://github.com/victronenergy/gui-v2/blob/main/.github/gui-plugins.md) is versioned apart from the GUI: the compiler works out the lowest version a plugin needs, and an incompatible GUI skips it and logs why.
- **Garmin Connect IQ.** With [`SimpleDataField`](https://developer.garmin.com/connect-iq/api-docs/Toybox/WatchUi/SimpleDataField.html) the author gives a label and a function returning one value, and the system does all the layout.
- **Chartplotters.** No public format for third-party data bars or dashboard widgets was found. Integration is a whole HTML5 app opened from a tile.
- **openHASP.** Pages for ESP32 panels are lines of JSON naming typed objects: `{"page":1,"id":2,"obj":"btn","x":5,"y":90,"w":50,"h":90,"text":"World"}`. A fixed vocabulary of gauge, arc, bar and switch is enough for a microcontroller. Its pixel positions tie a page to one screen.

## 3. Phone and watch operating systems

### Apple WidgetKit

- **Families.** A widget has a `kind` and lists the families it supports: small, medium, large and extra large on the Home Screen, and circular, rectangular and inline accessories on the Lock Screen and watch.
- **No code runs while a widget shows.** The system archives the views. The only actions are a button and a toggle backed by App Intents.
- **Settings are a schema.** A [configuration intent](https://developer.apple.com/documentation/widgetkit/making-a-configurable-widget) declares typed parameters, and the system builds the edit screen, including pickers whose options come from a query.
- **Timeline.** The widget supplies dated entries ahead of time. A widget that is viewed often is reloaded [about 40 to 70 times a day](https://developer.apple.com/documentation/widgetkit/keeping-a-widget-up-to-date). A push can ask for a reload, on a budget.
- **Rendering modes.** Full color, accented with two tint groups, and vibrant monochrome. The background is marked as removable.
- **Live Activities** run for up to 8 hours with 4 KB of data. **Controls** are a button or toggle in Control Center and on the Lock Screen.

### Android

- **App Widgets** are a restricted set of views drawn in the launcher's process. The provider declares target cells, minimum and maximum sizes and a resize mode. The settings screen is an activity the app writes.
- **Glance** is a Compose-style API over the same thing. With `SizeMode.Responsive` the widget declares a set of sizes and the system picks one.
- **Updates.** The periodic update never fires more often than every 30 minutes; an app can push more.
- **Remote Compose** records a serialized UI document that a player in the host draws and animates. Its Jetpack libraries are alpha.

### Wear OS Tiles

Tiles are the closest existing model to a declarative widget format with data binding, drawn by the platform.

- A tile is a tree of rows, columns, text, arcs, buttons and progress indicators, serialized and drawn by a system renderer that is versioned apart from the app.
- [**Dynamic expressions**](https://developer.android.com/training/wearables/data/dynamic) are typed values, such as a float, string, color or duration, with arithmetic, formatting and animation. The renderer evaluates them again against platform data or app state without asking the app for the tile.
- Every dynamic value needs a static fallback. Anything that affects size needs a constraint, such as the widest string a number can be. Past a limit on expressions per screen, the fallbacks are used.
- Wear OS 7 introduces Wear Widgets as the successor, so Tiles are a design reference and not a target.

### Design guidance both give

- One idea per widget, readable at a glance. A larger size adds information; it doesn't stretch a small layout.
- Color is never the only carrier of meaning, and a widget has to survive monochrome and tint.
- Declared states: placeholder, empty, loading, error and redacted on a lock screen. Show when data was last updated if people look more often than it refreshes.
- Text follows the person's text size and is never drawn into an image.

### What a shared definition can and can't carry

**Inference.** A single definition can carry a kind, size classes with a layout each, a settings schema, declared data dependencies, a layout of semantic primitives with color roles, declared actions and states. It can't carry transport: a web tile subscribes to live data, an iOS widget gets snapshots on a budget and can't hold a connection, and a widget away from the boat needs a relay or shows old data. So a definition describes how to draw from settings and a snapshot of data, and each host decides when to draw. On iOS, new widget kinds can't be added without an app update, so an app ships generic kinds and the person picks which definition each shows.

Toolkits that define a widget once for both systems exist and are young or partial: [Voltra](https://github.com/callstackincubator/voltra) turns React JSX into SwiftUI and Glance, [expo-widgets](https://docs.expo.dev/versions/latest/sdk/widgets/) is complete on iOS only, and Flutter's [home_widget](https://pub.dev/packages/home_widget) bridges data to natively written views.

## 4. Open specifications

| Format | Status | Data binding | Native renderers |
| --- | --- | --- | --- |
| [W3C Packaged Web Apps (Widgets)](https://www.w3.org/TR/widgets/) | Obsolete since 2018 | None; packaging only | None |
| [PWA widgets](https://learn.microsoft.com/en-us/microsoft-edge/progressive-web-apps/how-to/widgets) | Documented; the only host is the Windows 11 Widgets Board | Adaptive Cards templates | Windows |
| [Adaptive Cards](https://github.com/microsoft/AdaptiveCards) | Active, schema 1.6. Hosts lag far behind it | `${}` templates expanded with data into a new card | JavaScript, iOS, Android, .NET |
| [A2UI](https://a2ui.org/specification/v1.0-a2ui/) | 1.0, very active | JSON Pointers into a data model, and named functions | React, Lit, Angular, Flutter, SwiftUI |
| [DivKit](https://github.com/divkit/divkit) | Active | `@{}` expressions and variables | Web, iOS, Android |
| [Flutter Remote Flutter Widgets](https://pub.dev/packages/rfw) | Stable | References into data | Flutter |
| [Wear ProtoLayout](https://developer.android.com/jetpack/androidx/releases/wear-protolayout) | Feature-complete | Typed dynamic expressions | Wear OS |
| [Remote Compose](https://developer.android.com/jetpack/androidx/releases/compose-remote) | Alpha | Serialized documents | Android |
| [MCP Apps](https://github.com/modelcontextprotocol/ext-apps) | Stable | HTML in a sandboxed iframe | None |

- **Adaptive Cards** is the most mature and is built for messages. A template is expanded with data into a new card, so a live tile would expand again on every update. Its templating package was last published in 2022. It has no gauge.
- **Agent UI formats** split in two. MCP Apps and ChatGPT's apps are HTML in an iframe. A2UI, [json-render](https://github.com/vercel-labs/json-render) and [OpenUI](https://github.com/thesysdev/openui) are declarative: the host owns a catalog of components, the document names them and points at data, and no code travels. They change weekly, so the design is worth borrowing and the dependency is not.
- **The web platform** gives packaging and not a contract. Custom elements and Declarative Shadow DOM say nothing about data, settings or size; every host invents that. [Container queries](https://web.dev/baseline/2023) let a web tile adapt to its own size.
- **Settings forms.** JSON Schema with a small UI schema is the common answer, with [JSON Forms](https://github.com/eclipsesource/jsonforms) and [react-jsonschema-form](https://github.com/rjsf-team/react-jsonschema-form) as web renderers. The schema carries to native; those renderers don't.
- **Charts.** [Vega-Lite](https://github.com/vega/vega-lite) is a real declarative spec, about 300 KB with Vega, with no native renderer found.
- **Signal K metadata is the most useful standard here.** [The specification](https://github.com/SignalK/specification/blob/master/mdbook/src/data_model_metadata.md) defines `displayName`, `shortName`, `units`, `timeout`, `displayScale` and `zones`. The server adds [`displayUnits`](https://github.com/SignalK/signalk-server/blob/master/docs/guides/unitpreferences.md) with a category, target unit, conversion formula, symbol and display format. A widget that binds to a path can take its name, unit, range and alarm bands from there.
- **Industry.** OPC UA defines a value's range and engineering units in a similar way and no display. ISA-101 is guidance for control-room screens: muted backgrounds, with color kept for abnormal states. Nothing on display definitions was found in public material about NMEA OneNet.

## 5. Ways to make custom widgets

Ratings are judgments, not measurements.

| Mechanism | How much it can express | Effort for an author | Safety | On a phone | Carries to native | Main risk |
| --- | --- | --- | --- | --- | --- | --- |
| Composing host primitives through a form | Low to medium | Very low | Excellent | Excellent | Yes | It hits a ceiling |
| A declarative tree of host primitives | Medium | Low to medium | High | High | Yes | It grows into a programming language |
| SVG with declared bindings | High, visually | Medium | Good, with an allowlist | Good | Yes, for a subset | The subset drifts between renderers |
| A server plugin publishing a derived path | Any logic, no looks | Medium | High | Free | Yes | It only covers computing a value |
| Rive or dotLottie with data inputs | High, visually | High | Good | Medium | Yes, with a heavy runtime | Runtime weight and opaque files |
| Sandboxed code that emits a host-drawn tree | Very high | High | High, if done well | Medium | Mostly | Cost, and app store rules |
| Trusted custom elements | Unlimited | Medium | Low | Varies | No | Full access to the page |
| An iframe | Unlimited | Low | Contained, not sandboxed | Poor | A webview each | Cost on the device showing it |

### Composing host primitives

The person picks a layout, such as a value, a value with a bar, or a gauge with a value, and fills its slots with paths. Units, range, zones and names come from metadata. Home Assistant's features and Garmin's simple data field work this way. It is the same format as the next mechanism, edited through a form.

### A declarative tree

openHAB proves people will make and share widgets this way. Its mistake to avoid is an open vocabulary. DivKit and A2UI keep the catalog closed and let the host add components. Wear OS shows how far typed expressions can go while the host still does all the drawing.

### SVG with declared bindings

An author draws an instrument in any vector editor, names the parts that move, and declares how values drive them.

```json
{
  "svg": "rudder.svg",
  "bindings": [
    { "target": "needle", "set": "rotate", "value": "angle", "from": [-0.6, 0.6], "to": [-45, 45], "clamp": true },
    { "target": "needle", "set": "fill", "value": "angle", "map": "zone" }
  ]
}
```

- **Precedents.** openHAB's canvas publishes state onto marked SVG elements. ThingsBoard tags shapes and declares values and settings, then spoils it with script. Grafana's Canvas and Home Assistant's picture elements bind color and text to data without code.
- **Bindable properties.** Text, rotation, translation, scale, fill, stroke, opacity, visibility and dash length cover needles, levels, arcs and state colors. A range mapping and a zone color do most of the work with no expression language.
- **The subset.** [SVG Native](https://svgwg.org/specs/svg-native/), an editor's draft, is the right starting profile. It removes script, animation, interactivity, linking, external resources, `style` and masks.
- **Sanitizing.** Parse against an allowlist and build elements from the result, rejecting `script`, `foreignObject`, event attributes, `style`, animation elements, and any reference that isn't a local fragment. A general sanitizer is not enough: DOMPurify had many bypass advisories in 2026. An allowlist parser also gives a native app the same rules.
- **Text.** SVG text scales with the drawing and ignores the person's text size, so the main value, unit and label belong in host text, with SVG text kept for tick labels.
- **Native.** react-native-svg covers the subset. A fully native app would translate the parsed tree to SwiftUI Canvas, Compose Canvas or Skia, which is a modest renderer for a small subset. Animation is declared on a binding and interpolated by each host; SMIL and CSS animation don't carry.

### Expression languages

| Language | State | Size, gzipped | Verdict |
| --- | --- | --- | --- |
| [CEL](https://github.com/cel-expr/cel-spec) | Active; not Turing-complete, linear time | 25 to 43 KB | The best choice if one is needed. Swift support is thin |
| JSONLogic | Dormant in JavaScript; ports to Swift and Kotlin exist | 2 KB | Portable and easy to reimplement, unpleasant to write |
| JSONata | Active | 30 KB | Had critical code-execution advisories in 2026 |
| expr-eval | Abandoned, with an unpatched critical advisory | | Don't use |
| ICU MessageFormat 2 | Stable in CLDR 47 | 8 KB | For text and plurals only |

Libraries that call themselves safe often aren't. Named operations, such as mapping a range, picking a zone color, formatting and comparing, need no evaluator. The server's unit formulas already require every client to evaluate a small arithmetic grammar.

### Sandboxed code

- **Shopify's [Remote DOM](https://github.com/Shopify/remote-dom)** runs an extension in a worker with no DOM, and hosts on web, Kotlin and Swift draw the tree it emits. The sandbox on Android is still a web view.
- **Figma** runs plugins in a JavaScript engine compiled to WebAssembly, after a vulnerability in its first approach. One engine can serve many widgets.
- **[Pixlet](https://github.com/tidbyt/pixlet)** has a Starlark function return a widget tree and a settings schema. It renders to an image, which suits periodic updates and not live needles.
- **ShadowRealm** is not ready, and WebAssembly components ask authors for a compiler toolchain.
- **App stores.** Apple's guideline 2.5.2 bars downloading code that changes what an app does, with conditions under 4.7 for mini apps. Declarative data is much lower risk.

### Rive and Lottie

[Rive](https://rive.app/docs/runtimes/data-binding) and [dotLottie 2](https://dotlottie.io/spec/2.0/) both accept numbers, text and booleans from the host and run on web and native. Their runtimes are 0.5 to 1 MB. They suit a few polished first-party instruments, not widgets people make at tile scale.

## 6. Lessons

All inference.

1. **Store pure data.** A type and options, with no functions. That is what let Home Assistant write a second renderer and what the phone systems require.
2. **Save only what the person changed.** KIP and Skip save merged defaults and now carry code to undo them.
3. **Keep three things apart:** the widget type's definition, an instance's settings, and where it sits. Freeboard-SK and Grafana both separated layout from settings.
4. **Bind to a path and inherit from metadata:** name, unit, range and zones, with overrides on the widget.
5. **Units and stale data are the host's job.** Skip and KIP 5 both moved there.
6. **Use a closed vocabulary of semantic primitives,** such as value, gauge, bar and switch, so each platform draws them its own way. No HTML, CSS or component names from a web framework.
7. **Size in a few named classes,** with default and allowed sizes per type, and a layout that simplifies when small. Never store pixels.
8. **Generate the settings form from typed parameters,** with a path picker filtered by unit or kind. A custom editor is code too.
9. **Prefer named operations to expressions.** If expressions become necessary, specify a small grammar with a conformance suite that two renderers must pass.
10. **Declare actions and let the host carry them out,** with confirmation the widget can't skip. A toggle for a pump or windlass shows pending, then confirmed or failed.
11. **Design for monochrome and tint from the start,** with color roles and alarms that don't depend on red alone.
12. **Version the vocabulary apart from the app,** work out the version a widget needs, and keep an unknown type as a labeled placeholder with its config intact.
13. **Send custom logic to the server.** A plugin that publishes a derived path, shown by a stock widget, needs no client code.
14. **Treat OS home-screen widgets as a separate surface** fed by the same definitions. Their refresh limits rule out live instruments.

## 7. Not verified

- None of KIP, Skip or Freeboard-SK was run, and no real person's saved configuration was read.
- Whether KIP 5's format changes again before release.
- Whether the server maintainers would welcome a Plotter Extensions host that isn't a chartplotter. The API's author does, and says so in [issue 91](https://github.com/openwatersio/signalk-ui/issues/91).
- The cost of iframes or of twenty live SVG tiles on an old tablet. Nothing was measured.
- The 28 Plotter Extensions packages one by one.
- How complete each card is in Home Assistant's iOS native renderer, which is for TestFlight only and doesn't draw custom cards. Its Android app shows dashboards in a web view, and no native renderer for it was found ([widget platforms](widget-platforms.md#native-clients)).
- The text of ISA-101 and of NMEA OneNet, neither of which is public.
- Per-element SVG bindings in Ignition Perspective.
- Swift implementations of CEL and MessageFormat 2 beyond a search.
- Apple's and Google's policies as they would apply to widget definitions downloaded from a boat.
